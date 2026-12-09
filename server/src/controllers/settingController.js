
import Setting from '../models/Setting.js';
import { logActivity } from '../services/activityLogger.js';

const ALLOWED_DEFAULT_STATUSES = [
  'Received',
  'Under Review',
  'Confirmed',
  'In Process',
  'Dispatched',
  'Completed',
];

const ALLOWED_OCR_PROVIDERS = ['gemini', 'custom'];

const clean = (v) => (v === undefined || v === null ? '' : String(v).trim());

async function getOrCreateSettingDoc() {
  let doc = await Setting.findOne({ key: 'global' });

  if (!doc) {
    doc = await Setting.create({ key: 'global' });
  }

  return doc;
}

export async function getSettings(req, res) {
  try {
    const doc = await getOrCreateSettingDoc();
    res.json({ settings: doc });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

export async function updateSettings(req, res) {
  try {
    const doc = await getOrCreateSettingDoc();
    const b = req.body || {};

    if (b.companyName !== undefined) {
      doc.companyName = clean(b.companyName);
    }

    if (b.orderIdPrefix !== undefined) {
      const prefix = clean(b.orderIdPrefix).toUpperCase();
      doc.orderIdPrefix = prefix || 'ORD';
    }

    if (b.defaultOrderStatus !== undefined) {
      const nextStatus = clean(b.defaultOrderStatus);

      if (!ALLOWED_DEFAULT_STATUSES.includes(nextStatus)) {
        return res.status(400).json({
          message: `Default status must be one of: ${ALLOWED_DEFAULT_STATUSES.join(', ')}`,
        });
      }

      doc.defaultOrderStatus = nextStatus;
    }

    // Global OCR provider
    if (b.ocrProvider !== undefined) {
      const provider = clean(b.ocrProvider).toLowerCase();

      if (!ALLOWED_OCR_PROVIDERS.includes(provider)) {
        return res.status(400).json({
          message: 'OCR provider must be either gemini or custom',
        });
      }

      doc.ocrProvider = provider;
    }

    if (b.ordersPerPage !== undefined) {
      const perPage = Number(b.ordersPerPage);

      if (!Number.isFinite(perPage) || perPage < 10 || perPage > 200) {
        return res.status(400).json({
          message: 'Orders per page must be between 10 and 200',
        });
      }

      doc.ordersPerPage = Math.round(perPage);
    }

    if (b.currencySymbol !== undefined) {
      doc.currencySymbol = clean(b.currencySymbol) || '₹';
    }

    if (b.notesPlaceholder !== undefined) {
      doc.notesPlaceholder = clean(b.notesPlaceholder);
    }

    if (typeof b.autoMarkDispatchedOnPartial === 'boolean') {
      doc.autoMarkDispatchedOnPartial = b.autoMarkDispatchedOnPartial;
    }

    if (typeof b.autoMarkCompletedOnFullDelivery === 'boolean') {
      doc.autoMarkCompletedOnFullDelivery = b.autoMarkCompletedOnFullDelivery;
    }

    if (typeof b.overDeliveryRequiresAdminReview === 'boolean') {
      doc.overDeliveryRequiresAdminReview = b.overDeliveryRequiresAdminReview;
    }

    if (typeof b.blockDeleteWhenUnderReview === 'boolean') {
      doc.blockDeleteWhenUnderReview = b.blockDeleteWhenUnderReview;
    }

    if (typeof b.defaultAdminMode === 'boolean') {
      doc.defaultAdminMode = b.defaultAdminMode;
    }

    await doc.save();

    await logActivity({
      action: 'settings_updated',
      entityType: 'settings',
      entityId: 'global',
      title: 'Updated system settings',
      details: `Prefix: ${doc.orderIdPrefix} · Default status: ${doc.defaultOrderStatus} · OCR: ${doc.ocrProvider}`,
      meta: {
        orderIdPrefix: doc.orderIdPrefix,
        ocrProvider: doc.ocrProvider,
        overDeliveryRequiresAdminReview: doc.overDeliveryRequiresAdminReview,
        blockDeleteWhenUnderReview: doc.blockDeleteWhenUnderReview,
      },
    });

    res.json({ settings: doc });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}
