
import { Router } from 'express';
import OcrCorrection, {
  CORRECTABLE_FIELDS,
} from '../models/OcrCorrection.js';
import Order from '../models/Order.js';

const router = Router();

const ML_SERVICE_URL =
  process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001';

function normalizeValue(field, value) {
  if (field === 'quantity') {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  return String(value ?? '').trim();
}

function buildSnapshot(row = {}) {
  return {
    description: normalizeValue('description', row.description),
    size: normalizeValue('size', row.size),
    density: normalizeValue('density', row.density),
    quantity: normalizeValue('quantity', row.quantity),
    unit: normalizeValue('unit', row.unit),
    category: normalizeValue('category', row.category),
  };
}

function buildRawKey(row = {}) {
  return [
    String(row.description || '').toLowerCase().trim(),
    String(row.size || '').toLowerCase().replace(/\s+/g, ''),
    String(row.density || '').toLowerCase().replace(/\s+/g, ''),
    String(row.unit || '').toLowerCase().trim(),
  ].join('|');
}

function getChangedFields(raw, corrected) {
  return CORRECTABLE_FIELDS.filter((field) => {
    return normalizeValue(field, raw[field]) !==
      normalizeValue(field, corrected[field]);
  });
}

// Compare OCR rows against verified corrections and historical orders.
router.post('/correct', async (req, res) => {
  try {
    const { vendorId = '', rows = [] } = req.body || {};

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.json({ predictions: [] });
    }

    const corrections = await OcrCorrection.find({
      verifiedFields: { $exists: true, $ne: [] },
    })
      .sort({ hitCount: -1, updatedAt: -1 })
      .limit(1000)
      .lean();

    const recentOrders = await Order.find(
      {},
      { vendorId: 1, products: 1, status: 1, isDeleted: 1 }
    )
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const response = await fetch(`${ML_SERVICE_URL}/correct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorId,
        rows,
        corrections,
        recentOrders,
      }),
    });

    if (!response.ok) {
      return res.status(502).json({
        error: 'ML service returned an error.',
        predictions: [],
      });
    }

    return res.json(await response.json());
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'ML correction request failed.',
      predictions: [],
    });
  }
});

// Store only fields explicitly changed by the user.
router.post('/feedback', async (req, res) => {
  try {
    const { vendorId = '', items = [] } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.json({ saved: 0 });
    }

    let saved = 0;
    let skipped = 0;

    for (const item of items) {
      if (!item?.raw || !item?.corrected) {
        skipped += 1;
        continue;
      }

      const raw = buildSnapshot(item.raw);
      const corrected = buildSnapshot(item.corrected);

      const verifiedFields = getChangedFields(raw, corrected);

      if (verifiedFields.length === 0) {
        skipped += 1;
        continue;
      }

      const rawKey = buildRawKey(raw);

      if (!rawKey.replace(/\|/g, '')) {
        skipped += 1;
        continue;
      }

      const normalizedVendorId = String(vendorId || '').trim();

      let record = await OcrCorrection.findOne({
        vendorId: normalizedVendorId,
        rawKey,
      });

      if (!record) {
        record = new OcrCorrection({
          vendorId: normalizedVendorId,
          rawKey,
          raw,
          corrected,
          verifiedFields,
          hitCount: 1,
        });
      } else {
        // Update only fields that were explicitly corrected.
        for (const field of verifiedFields) {
          record.raw[field] = raw[field];
          record.corrected[field] = corrected[field];
        }

        record.verifiedFields = [
          ...new Set([
            ...(record.verifiedFields || []),
            ...verifiedFields,
          ]),
        ];

        record.hitCount += 1;
      }

      await record.save();
      saved += 1;
    }

    return res.json({ saved, skipped });
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Failed to save feedback.',
    });
  }
});

export default router;
