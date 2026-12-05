import { Router } from 'express';
import OcrCorrection from '../models/OcrCorrection.js';
import Order from '../models/Order.js';

const router = Router();
const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001';

function buildRawKey(row = {}) {
  return [
    String(row.description || '').toLowerCase().trim(),
    String(row.size || '').toLowerCase().replace(/\s+/g, ''),
    String(row.density || '').toLowerCase().replace(/\s+/g, ''),
    String(row.unit || '').toLowerCase().trim(),
  ].join('|');
}

// 1. Compare OCR rows against recorded corrections + past orders
router.post('/correct', async (req, res) => {
  try {
    const { vendorId = '', rows = [] } = req.body || {};
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.json({ predictions: [] });
    }

    const corrections = await OcrCorrection.find({})
      .sort({ hitCount: -1, updatedAt: -1 })
      .limit(1000)
      .lean();

    const recentOrders = await Order.find({}, { vendorId: 1, products: 1 })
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
      return res.json({ predictions: [] });
    }

    const data = await response.json();
    return res.json(data);
  } catch {
    return res.json({ predictions: [] });
  }
});

// 2. Record user corrections when an order is saved
router.post('/feedback', async (req, res) => {
  try {
    const { vendorId = '', items = [] } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.json({ saved: 0 });
    }

    let saved = 0;

    for (const item of items) {
      const raw = item?.raw;
      const corrected = item?.corrected;
      if (!raw || !corrected) continue;

      const rawKey = buildRawKey(raw);
      if (!rawKey.replace(/\|/g, '')) continue;

      await OcrCorrection.findOneAndUpdate(
        { vendorId: String(vendorId || ''), rawKey },
        {
          $set: {
            raw: {
              description: String(raw.description || '').trim(),
              size: String(raw.size || '').trim(),
              density: String(raw.density || '').trim(),
              quantity: Number(raw.quantity) || 1,
              unit: String(raw.unit || 'Piece').trim(),
              category: String(raw.category || 'Foam').trim(),
            },
            corrected: {
              description: String(corrected.description || '').trim(),
              size: String(corrected.size || '').trim(),
              density: String(corrected.density || '').trim(),
              quantity: Number(corrected.quantity) || 1,
              unit: String(corrected.unit || 'Piece').trim(),
              category: String(corrected.category || 'Foam').trim(),
            },
          },
          $inc: { hitCount: 1 },
        },
        { upsert: true, new: true }
      );
      saved += 1;
    }

    return res.json({ saved });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Failed to save feedback' });
  }
});

export default router;