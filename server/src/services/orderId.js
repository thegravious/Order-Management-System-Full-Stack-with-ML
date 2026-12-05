import Counter from '../models/Counter.js';

// Accepts "YYYY-MM-DD" and returns a Date, or null if it isn't a real date
export function parseOrderDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    return null;
  }
  return d;
}

// Returns ORD-YYYYMMDD-001, ORD-YYYYMMDD-002, ... for the given date
export async function generateOrderId(dateString) {
  const day = dateString.replaceAll('-', '');
  const counter = await Counter.findOneAndUpdate(
    { _id: `order-${day}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `ORD-${day}-${String(counter.seq).padStart(3, '0')}`;
}