import express from 'express';
import mongoose from 'mongoose';

const router = express.Router();

const activitySchema = new mongoose.Schema(
  {
    action: { type: String, default: '' },
    entityType: { type: String, default: '' },
    entityId: { type: String, default: '' },
    title: { type: String, default: '' },
    details: { type: String, default: '' },
  },
  { timestamps: true, strict: false }
);

const Activity =
  mongoose.models.Activity ||
  mongoose.models.ActivityLog ||
  mongoose.model('Activity', activitySchema);

router.get('/', async (req, res) => {
  try {
    const rawLimit = Number(req.query.limit) || 100;
    const limit = Math.min(Math.max(rawLimit, 1), 500);
    const entityType = String(req.query.entityType || '').trim();
    const search = String(req.query.search || '').trim();

    const query = {};
    if (entityType && entityType !== 'all') {
      query.entityType = entityType;
    }

    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { title: regex },
        { details: regex },
        { action: regex },
        { entityId: regex },
        { entityType: regex },
      ];
    }

    const items = await Activity.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.json({
      items,
      activities: items,
      total: items.length,
    });
  } catch (err) {
    console.error('GET ACTIVITY ERROR:', err);
    return res.status(500).json({
      message: err.message || 'Failed to load activity log',
    });
  }
});

export default router;