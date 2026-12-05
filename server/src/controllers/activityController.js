import Activity from '../models/Activity.js';

export async function getActivities(req, res) {
  try {
    const { entityType = '', search = '', limit = '100' } = req.query;
    const filter = {};

    if (entityType && entityType !== 'all') {
      filter.entityType = String(entityType).trim();
    }

    const trimmedSearch = String(search || '').trim();
    if (trimmedSearch) {
      const escaped = trimmedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { title: regex },
        { details: regex },
        { entityId: regex },
        { action: regex },
      ];
    }

    const parsedLimit = Math.min(Math.max(Number(limit) || 100, 1), 300);

    const activities = await Activity.find(filter)
      .sort({ createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    return res.json({ activities });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to load activity history' });
  }
}

export async function clearActivities(req, res) {
  try {
    const { entityType = '' } = req.query;
    const filter = entityType && entityType !== 'all' ? { entityType: String(entityType).trim() } : {};
    const result = await Activity.deleteMany(filter);
    return res.json({ deletedCount: result.deletedCount });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Failed to clear activity history' });
  }
}