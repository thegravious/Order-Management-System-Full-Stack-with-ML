
import mongoose from 'mongoose';
import crypto from 'crypto';

import Order from '../models/Order.js';
import Dispatch from '../models/Dispatch.js';
import Setting from '../models/Setting.js';
import { logActivity } from '../services/activityLogger.js';

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function getActorLabel(req) {
  return req.user?.name || req.user?.email || 'System';
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeSize(value) {
  return normalizeText(value)
    .replace(/[×✕*]/g, 'x')
    .replace(/\s*x\s*/g, 'x')
    .replace(/\s+/g, '');
}

function normalizeDensity(value) {
  const density = String(value || '')
    .toUpperCase()
    .replace(/\s+/g, '');

  return density.replace(/^0+(\d)/, '$1');
}

function normalizeUnit(value) {
  const unit = normalizeText(value);

  if (['pc', 'pcs', 'piece', 'pieces'].includes(unit)) {
    return 'Piece';
  }

  if (['bd', 'bds', 'bndl', 'bundle', 'bundles'].includes(unit)) {
    return 'Bundle';
  }

  if (['roll', 'rolls'].includes(unit)) {
    return 'Roll';
  }

  if (['box', 'boxes'].includes(unit)) {
    return 'Box';
  }

  return unit ? String(value).trim() : '';
}

function getProductSignature(vendorId, product) {
  const category = normalizeText(product.category);
  const description = normalizeText(product.description);
  const size = normalizeSize(product.size);
  const density = normalizeDensity(product.density);
  const unit = normalizeUnit(product.unit);

  let productIdentity = description;

  // Foam: component word order does not affect grouping.
  if (category.includes('foam')) {
    productIdentity = description
      .split(/[\s,]+/)
      .filter(Boolean)
      .sort()
      .join(' ');
  }

  // Mattress: use the normalized model description.
  // Other categories retain exact normalized descriptions.
  const signature = [
    String(vendorId || '').trim(),
    category,
    productIdentity,
    density,
    size,
    unit,
  ].join('|');

  return signature;
}

function getGroupId(signature) {
  return crypto
    .createHash('sha256')
    .update(signature)
    .digest('hex');
}

function isEligibleOrder(order) {
  return (
    !order.isDeleted &&
    !['Completed', 'Cancelled'].includes(order.status)
  );
}

function getPendingQuantity(product) {
  return Math.max(
    0,
    (Number(product.quantity) || 0) -
      (Number(product.dispatchedQty) || 0)
  );
}

async function getWorkflowSettings() {
  try {
    const doc = await Setting.findOne({ key: 'global' }).lean();

    return {
      defaultOrderStatus: doc?.defaultOrderStatus || 'Received',
      autoMarkDispatchedOnPartial:
        doc?.autoMarkDispatchedOnPartial ?? true,
      autoMarkCompletedOnFullDelivery:
        doc?.autoMarkCompletedOnFullDelivery ?? true,
      overDeliveryRequiresAdminReview:
        doc?.overDeliveryRequiresAdminReview ?? true,
    };
  } catch {
    return {
      defaultOrderStatus: 'Received',
      autoMarkDispatchedOnPartial: true,
      autoMarkCompletedOnFullDelivery: true,
      overDeliveryRequiresAdminReview: true,
    };
  }
}

function evaluateOrderStatus(order, settings) {
  if (order.status === 'Cancelled') return 'Cancelled';

  let totalOrdered = 0;
  let totalDispatched = 0;
  let allItemsFulfilled = order.products.length > 0;
  let hasOverDelivery = false;

  for (const product of order.products) {
    const ordered = Number(product.quantity) || 0;
    const dispatched = Number(product.dispatchedQty) || 0;

    totalOrdered += ordered;
    totalDispatched += dispatched;

    if (dispatched > ordered) hasOverDelivery = true;

    if (ordered > 0 && dispatched < ordered) {
      allItemsFulfilled = false;
    }

    if (dispatched >= ordered && ordered > 0) {
      product.deliveryStatus = 'Delivered';
    } else if (dispatched > 0) {
      product.deliveryStatus = 'Partial';
    } else {
      product.deliveryStatus = 'Not Delivered';
    }
  }

  if (hasOverDelivery && settings.overDeliveryRequiresAdminReview) {
    return 'Under Review';
  }

  if (
    settings.autoMarkCompletedOnFullDelivery &&
    totalOrdered > 0 &&
    allItemsFulfilled &&
    !hasOverDelivery
  ) {
    return 'Completed';
  }

  if (
    settings.autoMarkDispatchedOnPartial &&
    totalDispatched > 0 &&
    totalDispatched < totalOrdered
  ) {
    return 'Dispatched';
  }

  return order.status || settings.defaultOrderStatus;
}

// --------------------------------------------------
// GET GROUPED PENDING PRODUCTS
// --------------------------------------------------

export async function getPendingDispatchProducts(req, res) {
  try {
    const {
      search = '',
      vendorId = '',
      category = '',
    } = req.query;

    const orders = await Order.find({
      isDeleted: { $ne: true },
      status: { $nin: ['Completed', 'Cancelled'] },
    })
      .sort({ orderDate: 1, createdAt: 1 })
      .lean();

    const groups = new Map();

    for (const order of orders) {
      if (!isEligibleOrder(order)) continue;

      for (
        let productIndex = 0;
        productIndex < (order.products || []).length;
        productIndex += 1
      ) {
        const product = order.products[productIndex];
        const pendingQty = getPendingQuantity(product);

        if (pendingQty <= 0) continue;

        if (
          vendorId &&
          String(order.vendorId) !== String(vendorId)
        ) {
          continue;
        }

        if (
          category &&
          normalizeText(product.category) !== normalizeText(category)
        ) {
          continue;
        }

        const signature = getProductSignature(
          order.vendorId,
          product
        );

        const groupId = getGroupId(signature);

        if (!groups.has(groupId)) {
          groups.set(groupId, {
            groupId,
            vendorId: order.vendorId,
            vendorName: order.vendorName,
            category: product.category || 'Other',
            description: product.description || '',
            density: product.density || '',
            size: product.size || '',
            unit: normalizeUnit(product.unit),
            pendingQty: 0,
            orders: [],
          });
        }

        const group = groups.get(groupId);

        group.pendingQty += pendingQty;

        group.orders.push({
          orderRef: order._id,
          orderId: order.orderId,
          orderDate: order.orderDate,
          productIndex,
          orderedQty: Number(product.quantity) || 0,
          dispatchedQty: Number(product.dispatchedQty) || 0,
          pendingQty,
        });
      }
    }

    let result = Array.from(groups.values());

    const trimmedSearch = normalizeText(search);

    if (trimmedSearch) {
      result = result.filter((group) => {
        const searchable = [
          group.vendorName,
          group.vendorId,
          group.description,
          group.density,
          group.size,
          group.category,
        ]
          .map(normalizeText)
          .join(' ');

        return searchable.includes(trimmedSearch);
      });
    }

    result.sort((a, b) => {
      const vendorCompare = a.vendorName.localeCompare(b.vendorName);
      if (vendorCompare !== 0) return vendorCompare;

      return a.description.localeCompare(b.description);
    });

    return res.json({
      items: result,
      total: result.length,
    });
  } catch (err) {
    console.error('PENDING DISPATCH ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to load pending dispatch products',
    });
  }
}

// --------------------------------------------------
// CREATE DISPATCH - FIFO ALLOCATION
// --------------------------------------------------

export async function createDispatch(req, res) {
  const quantity = Number(req.body?.quantity);
  const groupId = String(req.body?.groupId || '').trim();
  const remarks = String(req.body?.remarks || '').trim();

  if (!groupId) {
    return res.status(400).json({
      message: 'Dispatch group is required',
    });
  }

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({
      message: 'Dispatch quantity must be a positive whole number',
    });
  }

  const session = await mongoose.startSession();
  let createdDispatch = null;

  try {
    await session.withTransaction(async () => {
      const orders = await Order.find({
        isDeleted: { $ne: true },
        status: { $nin: ['Completed', 'Cancelled'] },
      })
        .sort({ orderDate: 1, createdAt: 1 })
        .session(session);

      const matchingItems = [];

      for (const order of orders) {
        if (!isEligibleOrder(order)) continue;

        for (
          let productIndex = 0;
          productIndex < order.products.length;
          productIndex += 1
        ) {
          const product = order.products[productIndex];

          if (getPendingQuantity(product) <= 0) continue;

          const signature = getProductSignature(
            order.vendorId,
            product
          );

          if (getGroupId(signature) !== groupId) continue;

          matchingItems.push({
            order,
            product,
            productIndex,
            pendingQty: getPendingQuantity(product),
          });
        }
      }

      if (!matchingItems.length) {
        throw new Error(
          'This product is no longer pending. Refresh the Dispatch page.'
        );
      }

      const totalPending = matchingItems.reduce(
        (sum, item) => sum + item.pendingQty,
        0
      );

      if (quantity > totalPending) {
        throw new Error(
          `Only ${totalPending} unit(s) are currently pending`
        );
      }

      const first = matchingItems[0];
      const allocations = [];
      let remaining = quantity;

      const settings = await getWorkflowSettings();

      for (const item of matchingItems) {
        if (remaining <= 0) break;

        const allocatedQty = Math.min(
          remaining,
          item.pendingQty
        );

        item.product.dispatchedQty =
          (Number(item.product.dispatchedQty) || 0) +
          allocatedQty;

        allocations.push({
          orderId: item.order.orderId,
          orderRef: item.order._id,
          productIndex: item.productIndex,
          quantity: allocatedQty,
        });

        item.order.status = evaluateOrderStatus(
          item.order,
          settings
        );

        remaining -= allocatedQty;
      }

      const affectedOrders = [
        ...new Map(
          matchingItems
            .filter((item) =>
              allocations.some(
                (allocation) =>
                  String(allocation.orderRef) ===
                  String(item.order._id)
              )
            )
            .map((item) => [
              String(item.order._id),
              item.order,
            ])
        ).values(),
      ];

      for (const order of affectedOrders) {
        await order.save({ session });
      }

      const dispatchId = `DSP-${Date.now()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const [dispatch] = await Dispatch.create(
        [
          {
            dispatchId,
            vendorId: first.order.vendorId,
            vendorName: first.order.vendorName,
            category: first.product.category || 'Other',
            description: first.product.description || 'Product',
            density: first.product.density || '',
            size: first.product.size || 'N/A',
            unit: normalizeUnit(first.product.unit),
            quantity,
            allocations,
            dispatchedBy: getActorLabel(req),
            remarks,
          },
        ],
        { session }
      );

      createdDispatch = dispatch;
    });

    try {
      await logActivity({
        action: 'dispatch_created',
        entityType: 'dispatch',
        entityId: createdDispatch.dispatchId,
        title: `Dispatched ${createdDispatch.quantity} unit(s) for ${createdDispatch.vendorName}`,
        details: `Dispatch ${createdDispatch.dispatchId} · By ${getActorLabel(req)}`,
      });
    } catch (activityError) {
      console.error('DISPATCH ACTIVITY LOG ERROR:', activityError);
    }

    return res.status(201).json({
      message: 'Dispatch created successfully',
      dispatch: createdDispatch,
    });
  } catch (err) {
    console.error('CREATE DISPATCH ERROR:', err);

    return res.status(400).json({
      message: err.message || 'Failed to create dispatch',
    });
  } finally {
    await session.endSession();
  }
}
