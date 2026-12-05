
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

import Order from '../src/models/Order.js';
import OcrCorrection from '../src/models/OcrCorrection.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

function cleanString(value) {
  return String(value ?? '').trim();
}

function buildSnapshot(row = {}) {
  return {
    description: cleanString(row.description),
    size: cleanString(row.size),
    density: cleanString(row.density),
    quantity: row.quantity ?? null,
    unit: cleanString(row.unit),
    category: cleanString(row.category),
  };
}

function buildText(row = {}) {
  return [
    row.description,
    row.size,
    row.density,
    row.quantity,
    row.unit,
    row.category,
  ]
    .filter(value => value !== null && value !== undefined && value !== '')
    .join(' ')
    .trim();
}

async function exportTrainingData() {
  if (!MONGO_URI) {
    throw new Error('MONGO_URI is missing in environment variables.');
  }

  try {
    await mongoose.connect(MONGO_URI);

    // Historical orders are retained for comparison only.
    const orders = await Order.find({}).lean();
    const items = [];

    for (const order of orders) {
      for (const product of order.products || []) {
        const original = buildSnapshot(product.ocr || {});

        const corrected = buildSnapshot({
          description: product.description || original.description,
          size: product.size || original.size,
          density: product.density || original.density,
          quantity: product.quantity ?? original.quantity,
          unit: product.unit || original.unit,
          category: product.category,
        });

        const text = buildText(corrected);

        if (!text) continue;

        items.push({
          orderId: order.orderId || '',
          vendorId: cleanString(order.vendorId),
          orderStatus: order.status || '',
          isDeleted: order.isDeleted === true,

          original,
          corrected,

          text,
          ...corrected,

          source: 'mongodb_order',
          verified: false,
          verifiedFields: [],
          eligibleForTraining: false,
        });
      }
    }

    // Only explicitly corrected fields are eligible for training.
    const corrections = await OcrCorrection.find({
      verifiedFields: { $exists: true, $ne: [] },
    }).lean();

    let verifiedCorrectionCount = 0;

    for (const correction of corrections) {
      const original = buildSnapshot(correction.raw || {});
      const corrected = buildSnapshot(correction.corrected || {});

      const verifiedFields = [
        ...new Set(
          (correction.verifiedFields || []).filter(field =>
            [
              'description',
              'size',
              'density',
              'quantity',
              'unit',
              'category',
            ].includes(field)
          )
        ),
      ];

      if (verifiedFields.length === 0) continue;

      const text = buildText(original);

      if (!text) continue;

      items.push({
        orderId: '',
        vendorId: cleanString(correction.vendorId),
        orderStatus: '',

        original,
        corrected,

        text,
        ...corrected,

        source: 'verified_correction',
        verified: true,
        verifiedFields,
        eligibleForTraining: true,
        hitCount: correction.hitCount || 1,
      });

      verifiedCorrectionCount += 1;
    }

    const outDir = path.resolve(process.cwd(), '..', 'ml', 'data');
    fs.mkdirSync(outDir, { recursive: true });

    const outFile = path.join(outDir, 'training_items.json');

    fs.writeFileSync(
      outFile,
      JSON.stringify(items, null, 2),
      'utf-8'
    );

    const historicalCount = items.filter(
      item => item.source === 'mongodb_order'
    ).length;

    console.log('\nTRAINING DATA EXPORT COMPLETED');
    console.log(`Orders found: ${orders.length}`);
    console.log(`Historical product rows: ${historicalCount}`);
    console.log(`Verified correction rows: ${verifiedCorrectionCount}`);
    console.log(`Total exported rows: ${items.length}`);
    console.log(`Output: ${outFile}`);

    console.log('\nImportant: Historical rows are not training labels.');
    console.log('Only fields listed in verifiedFields can be trained.');
  } finally {
    await mongoose.disconnect();
  }
}

exportTrainingData().catch(error => {
  console.error('EXPORT ERROR:', error);
  process.exit(1);
});
