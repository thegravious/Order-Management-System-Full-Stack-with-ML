import Order from '../models/Order.js';
import Vendor from '../models/Vendor.js';
import Setting from '../models/Setting.js';
import { logActivity } from '../services/activityLogger.js';

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function isAdminUser(req) {
  return req.user?.role === 'admin';
}

function getActorLabel(req) {
  return req.user?.name || req.user?.email || 'System';
}

async function findOrderDoc(idOrOrderId) {
  const raw = String(idOrOrderId || '').trim();

  if (!raw) return null;

  if (/^[0-9a-fA-F]{24}$/.test(raw)) {
    const byId = await Order.findById(raw);

    if (byId) return byId;
  }

  return Order.findOne({ orderId: raw });
}

// --------------------------------------------------
// WORKFLOW SETTINGS
// --------------------------------------------------

async function getWorkflowSettings() {
  try {
    const doc = await Setting.findOne({ key: 'global' }).lean();

    return {
      orderIdPrefix: doc?.orderIdPrefix || 'ORD',
      defaultOrderStatus: doc?.defaultOrderStatus || 'Received',
      autoMarkDispatchedOnPartial:
        doc?.autoMarkDispatchedOnPartial ?? true,
      autoMarkCompletedOnFullDelivery:
        doc?.autoMarkCompletedOnFullDelivery ?? true,
      overDeliveryRequiresAdminReview:
        doc?.overDeliveryRequiresAdminReview ?? true,
      blockDeleteWhenUnderReview:
        doc?.blockDeleteWhenUnderReview ?? true,
    };
  } catch {
    return {
      orderIdPrefix: 'ORD',
      defaultOrderStatus: 'Received',
      autoMarkDispatchedOnPartial: true,
      autoMarkCompletedOnFullDelivery: true,
      overDeliveryRequiresAdminReview: true,
      blockDeleteWhenUnderReview: true,
    };
  }
}

// --------------------------------------------------
// IMAGE & PRODUCT NORMALIZATION
// --------------------------------------------------

function normalizeImages(images = []) {
  if (!Array.isArray(images)) return [];

  return images
    .filter((img) => img && (img.filename || img.fileName || img.name))
    .map((img, idx) => {
      const filename = String(
        img.filename || img.fileName || img.name || ''
      ).trim();
      const fingerprint =
        String(img.fingerprint || '').trim() ||
        `${filename}-${idx}-${Date.now()}`;

      return {
        filename,
        originalName: String(img.originalName || filename).trim(),
        mimeType: String(img.mimeType || 'image/jpeg').trim(),
        sizeBytes: Number(img.sizeBytes ?? img.size) || 0,
        fingerprint,
        uploadedAt: img.uploadedAt ? new Date(img.uploadedAt) : new Date(),
      };
    });
}

function normalizeProducts(products = []) {
  if (!Array.isArray(products)) return [];

  const validDeliveryStatuses = [
    'Not Delivered',
    'Partial',
    'Delivered',
  ];

  return products.map((p = {}) => {
    const quantity =
      p.quantity === '' ||
      p.quantity === null ||
      p.quantity === undefined
        ? 0
        : Number(p.quantity) || 0;

    const dispatchedQty =
      p.dispatchedQty === '' ||
      p.dispatchedQty === null ||
      p.dispatchedQty === undefined
        ? 0
        : Number(p.dispatchedQty) || 0;

    const rate =
      p.rate === '' ||
      p.rate === null ||
      p.rate === undefined
        ? null
        : Number(p.rate);

    const computedTotal =
      p.totalPrice !== undefined &&
      p.totalPrice !== null &&
      p.totalPrice !== ''
        ? Number(p.totalPrice) || 0
        : rate !== null
          ? quantity * rate
          : null;

    let deliveryStatus = String(p.deliveryStatus || '').trim();

    if (!validDeliveryStatuses.includes(deliveryStatus)) {
      deliveryStatus = 'Not Delivered';
    }

    const incomingUnit = String(p.unit || '')
      .trim()
      .toLowerCase();

    let unit = '';

    if (
      ['pc', 'pcs', 'piece', 'pieces'].includes(incomingUnit)
    ) {
      unit = 'Piece';
    } else if (
      ['bd', 'bds', 'bndl', 'bundle', 'bundles'].includes(
        incomingUnit
      )
    ) {
      unit = 'Bundle';
    } else if (
      ['roll', 'rolls'].includes(incomingUnit)
    ) {
      unit = 'Roll';
    }

    const ocr = {
      description: String(p.ocr?.description || ''),
      size: String(p.ocr?.size || ''),
      density: String(p.ocr?.density || ''),
      quantity: String(p.ocr?.quantity || ''),
      unit: String(p.ocr?.unit || ''),
      confidence:
        p.ocr?.confidence === '' ||
        p.ocr?.confidence === null ||
        p.ocr?.confidence === undefined
          ? null
          : Number(p.ocr.confidence),
    };

    return {
      description: String(p.description || '').trim(),
      category: String(p.category || 'Other').trim(),
      size: String(p.size || '').trim(),
      density: String(p.density || '').trim(),

      quantity,
      dispatchedQty,

      deliveryStatus,
      deliveryRemarks: String(p.deliveryRemarks || '').trim(),

      unit,

      rate,
      totalPrice: computedTotal,

      rateSource: [
        'rate-master',
        'manual',
        'none',
      ].includes(p.rateSource)
        ? p.rateSource
        : 'none',

      rateRef: p.rateRef || null,
      imageId: p.imageId || null,

      ocr,
    };
  });
}

// --------------------------------------------------
// ORDER STATUS EVALUATION
// --------------------------------------------------

function evaluateDeliveryStatus(
  products,
  requestedStatus,
  currentStatus,
  settings
) {
  if (
    requestedStatus === 'Cancelled' ||
    currentStatus === 'Cancelled'
  ) {
    return requestedStatus || currentStatus;
  }

  let hasOverDelivery = false;
  let totalOrdered = 0;
  let totalDispatched = 0;

  let allItemsFulfilled = products.length > 0;

  for (const item of products) {
    const ordered = Number(item.quantity) || 0;
    const dispatched = Number(item.dispatchedQty) || 0;

    totalOrdered += ordered;
    totalDispatched += dispatched;

    if (ordered > 0 && dispatched > ordered) {
      hasOverDelivery = true;
    }

    if (ordered > 0 && dispatched < ordered) {
      allItemsFulfilled = false;
    }
  }

  if (
    hasOverDelivery &&
    settings.overDeliveryRequiresAdminReview
  ) {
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

  return (
    requestedStatus ||
    currentStatus ||
    settings.defaultOrderStatus
  );
}

// --------------------------------------------------
// LIST ORDERS
// --------------------------------------------------

export async function listOrders(req, res) {
  try {
    const {
      page = '1',
      limit = '25',
      search = '',
      vendorId = '',
      category = '',
      status = '',
      view = 'all',
      deleted = '',
      from = '',
      to = '',
    } = req.query;

    const filter = {};

    const isBinView =
      view === 'recycle-bin' || deleted === 'true';

    if (isBinView) {
      if (!isAdminUser(req)) {
        return res.status(403).json({
          message: 'Admin access required',
        });
      }

      filter.isDeleted = true;
    } else {
      filter.isDeleted = { $ne: true };
    }

    if (view === 'pending') {
      filter.status = {
        $nin: ['Completed', 'Cancelled'],
      };
    } else if (status) {
      const statuses = String(status)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (statuses.length === 1) {
        filter.status = statuses[0];
      } else if (statuses.length > 1) {
        filter.status = { $in: statuses };
      }
    }

    if (vendorId) {
      filter.vendorId = String(vendorId).trim();
    }

    if (category) {
      filter['products.category'] = String(category).trim();
    }

    if (from || to) {
      filter.orderDate = {};

      if (from) {
        filter.orderDate.$gte = new Date(
          `${from}T00:00:00.000Z`
        );
      }

      if (to) {
        filter.orderDate.$lte = new Date(
          `${to}T23:59:59.999Z`
        );
      }
    }

    const trimmedSearch = String(search || '').trim();

    if (trimmedSearch) {
      const escaped = trimmedSearch.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
      );

      const regex = new RegExp(escaped, 'i');

      filter.$or = [
        { orderId: regex },
        { vendorName: regex },
        { 'products.description': regex },
      ];
    }

    const pageNum = Math.max(Number(page) || 1, 1);

    const limitNum = Math.min(
      Math.max(Number(limit) || 25, 1),
      200
    );

    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),

      Order.countDocuments(filter),
    ]);

    const pages = Math.max(
      Math.ceil(total / limitNum),
      1
    );

    return res.json({
      items,
      total,
      page: pageNum,
      limit: limitNum,
      pages,
      totalPages: pages,
    });
  } catch (err) {
    console.error('LIST ORDERS ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to load orders',
    });
  }
}

// --------------------------------------------------
// GET SINGLE ORDER
// --------------------------------------------------

export async function getOrder(req, res) {
  try {
    const order = await findOrderDoc(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    if (order.isDeleted && !isAdminUser(req)) {
      return res.status(403).json({
        message: 'Admin access required',
      });
    }

    return res.json(order);
  } catch (err) {
    console.error('GET ORDER ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to fetch order',
    });
  }
}

// --------------------------------------------------
// CREATE ORDER
// --------------------------------------------------

export async function createOrder(req, res) {
  try {
    const settings = await getWorkflowSettings();

    const products = normalizeProducts(req.body?.products);

    if (products.length === 0) {
      return res.status(400).json({
        message: 'At least one product line is required',
      });
    }

    const images = normalizeImages(req.body?.images);

    let vendorName = String(
      req.body?.vendorName || ''
    ).trim();

    const vendorId = String(
      req.body?.vendorId || ''
    ).trim();

    if (!vendorName && vendorId) {
      const vendor = await Vendor.findOne({
        vendorId,
      }).lean();

      if (vendor) {
        vendorName = vendor.name;
      }
    }

    if (!vendorName) {
      return res.status(400).json({
        message: 'Vendor name is required',
      });
    }

    if (!vendorId) {
      return res.status(400).json({
        message: 'Vendor ID is required',
      });
    }

    const prefix = settings.orderIdPrefix || 'ORD';

    const orderId =
      String(req.body?.orderId || '').trim() ||
      `${prefix}-${Date.now().toString().slice(-6)}`;

    const status = evaluateDeliveryStatus(
      products,
      req.body?.status || settings.defaultOrderStatus,
      settings.defaultOrderStatus,
      settings
    );

    const created = await Order.create({
      orderId,
      vendorId,
      vendorName,

      orderDate: req.body?.orderDate
        ? new Date(req.body.orderDate)
        : new Date(),

      status,

      notes: String(req.body?.notes || '').trim(),

      images,

      products,

      isDeleted: false,
    });

    await logActivity({
      action: 'order_created',
      entityType: 'order',
      entityId: created.orderId,
      title: `Created order ${created.orderId} for ${created.vendorName}`,
      details: `${products.length} item(s) · By ${getActorLabel(req)}`,
    });

    return res.status(201).json(created);
  } catch (err) {
    console.error('CREATE ORDER ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to create order',
    });
  }
}

// --------------------------------------------------
// UPDATE ORDER
// --------------------------------------------------

export async function updateOrder(req, res) {
  try {
    const order = await findOrderDoc(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    const isAdmin = isAdminUser(req);

    const wantsOverride = Boolean(
      req.body?.adminOverride
    );

    if (wantsOverride && !isAdmin) {
      return res.status(403).json({
        message: 'Admin access required for admin override',
      });
    }

    const settings = await getWorkflowSettings();

    const isLockedUnderReview =
      order.status === 'Under Review' &&
      settings.overDeliveryRequiresAdminReview;

    if (isLockedUnderReview && !isAdmin) {
      return res.status(403).json({
        message:
          'Order is Under Review and locked for Admin action only',
      });
    }

    if (req.body?.products !== undefined) {
      order.products = normalizeProducts(req.body.products);
    }

    if (req.body?.notes !== undefined) {
      order.notes = String(req.body.notes).trim();
    }

    if (req.body?.vendorName !== undefined) {
      order.vendorName = String(
        req.body.vendorName
      ).trim();
    }

    if (req.body?.vendorId !== undefined) {
      order.vendorId = String(
        req.body.vendorId
      ).trim();
    }

    if (wantsOverride && isAdmin && req.body?.status) {
      order.status = String(req.body.status).trim();
    } else {
      order.status = evaluateDeliveryStatus(
        order.products,
        req.body?.status,
        order.status,
        settings
      );
    }

    await order.save();

    await logActivity({
      action: wantsOverride
        ? 'order_admin_override'
        : 'order_updated',

      entityType: 'order',
      entityId: order.orderId,

      title: `Updated order ${order.orderId} (${order.status})`,

      details: `By ${getActorLabel(req)}`,
    });

    return res.json(order);
  } catch (err) {
    console.error('UPDATE ORDER ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to update order',
    });
  }
}

// --------------------------------------------------
// UPDATE ORDER STATUS
// --------------------------------------------------

export async function updateOrderStatus(req, res) {
  return updateOrder(req, res);
}

// --------------------------------------------------
// MOVE TO RECYCLE BIN
// --------------------------------------------------

export async function moveToRecycleBin(req, res) {
  try {
    if (!isAdminUser(req)) {
      return res.status(403).json({
        message:
          'Admin access required to move orders to Recycle Bin',
      });
    }

    const order = await findOrderDoc(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    const settings = await getWorkflowSettings();

    if (
      order.status === 'Under Review' &&
      settings.blockDeleteWhenUnderReview
    ) {
      return res.status(400).json({
        message:
          'Orders Under Review cannot be moved to Recycle Bin',
      });
    }

    order.isDeleted = true;
    order.deletedAt = new Date();

    await order.save();

    await logActivity({
      action: 'order_trashed',
      entityType: 'order',
      entityId: order.orderId,
      title: `Moved order ${order.orderId} to Recycle Bin`,
      details: `By ${getActorLabel(req)}`,
    });

    return res.json({
      message: 'Order moved to Recycle Bin',
      order,
    });
  } catch (err) {
    console.error('RECYCLE ORDER ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to delete order',
    });
  }
}

// --------------------------------------------------
// RESTORE ORDER
// --------------------------------------------------

export async function restoreOrder(req, res) {
  try {
    if (!isAdminUser(req)) {
      return res.status(403).json({
        message: 'Admin access required to restore orders',
      });
    }

    const order = await findOrderDoc(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    order.isDeleted = false;
    order.deletedAt = null;

    await order.save();

    await logActivity({
      action: 'order_restored',
      entityType: 'order',
      entityId: order.orderId,
      title: `Restored order ${order.orderId} from Recycle Bin`,
      details: `By ${getActorLabel(req)}`,
    });

    return res.json({
      message: 'Order restored',
      order,
    });
  } catch (err) {
    console.error('RESTORE ORDER ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to restore order',
    });
  }
}

// --------------------------------------------------
// PERMANENT DELETE
// --------------------------------------------------

export async function deletePermanently(req, res) {
  try {
    if (!isAdminUser(req)) {
      return res.status(403).json({
        message:
          'Admin access required to permanently delete orders',
      });
    }

    const order = await findOrderDoc(req.params.id);

    if (!order) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    await Order.findByIdAndDelete(order._id);

    await logActivity({
      action: 'order_deleted',
      entityType: 'order',
      entityId: order.orderId,
      title: `Permanently deleted order ${order.orderId}`,
      details: `By ${getActorLabel(req)}`,
    });

    return res.json({
      message: 'Order permanently deleted',
    });
  } catch (err) {
    console.error('PERMANENT DELETE ERROR:', err);

    return res.status(500).json({
      message: err.message || 'Failed to permanently delete order',
    });
  }
}

// --------------------------------------------------
// EXPORT ALIASES
// --------------------------------------------------

export {
  listOrders as getOrders,
  getOrder as getOrderById,
  updateOrderStatus as setOrderStatus,
  moveToRecycleBin as softDeleteOrder,
  deletePermanently as permanentDeleteOrder,
};