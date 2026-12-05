import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Order from '../src/models/Order.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function exportTrainingData() {
  if (!MONGO_URI) {
    throw new Error('MONGO_URI is missing in environment variables.');
  }

  await mongoose.connect(MONGO_URI);

  const orders = await Order.find({
    isDeleted: { $ne: true },
  }).lean();

  const items = [];

  for (const order of orders) {
    for (const p of order.products || []) {
      const description = String(p.ocr?.description || p.description || '').trim();
      const size = String(p.ocr?.size || p.size || '').trim();
      const density = String(p.ocr?.density || p.density || '').trim();
      const text = [description, size, density].filter(Boolean).join(' ');

      if (!text) continue;

      items.push({
        orderId: order.orderId || '',
        vendorId: order.vendorId || '',
        text,
        description,
        size,
        density,
        category: String(p.category || 'Other').trim() || 'Other',
        unit: String(p.unit || 'Piece').trim() || 'Piece',
      });
    }
  }

  const outDir = path.resolve(process.cwd(), '..', 'ml', 'data');
  fs.mkdirSync(outDir, { recursive: true });

  const outFile = path.join(outDir, 'training_items.json');
  fs.writeFileSync(outFile, JSON.stringify(items, null, 2), 'utf-8');

  console.log(`Exported ${items.length} items to ${outFile}`);
  await mongoose.disconnect();
}

exportTrainingData().catch((err) => {
  console.error('EXPORT ERROR:', err);
  process.exit(1);
});