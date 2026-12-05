import Activity from '../models/Activity.js';

export async function logActivity({
  action,
  entityType,
  entityId = '',
  title,
  details = '',
  meta = {},
}) {
  if (!action || !entityType || !title) return null;
  try {
    return await Activity.create({
      action: String(action).trim(),
      entityType,
      entityId: String(entityId || '').trim(),
      title: String(title).trim(),
      details: String(details || '').trim(),
      meta: meta && typeof meta === 'object' ? meta : {},
    });
  } catch (err) {
    console.error('Activity log error:', err.message);
    return null;
  }
}