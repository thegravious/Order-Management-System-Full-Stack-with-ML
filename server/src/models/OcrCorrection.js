
import mongoose from 'mongoose';

export const CORRECTABLE_FIELDS = [
  'description',
  'size',
  'density',
  'quantity',
  'unit',
  'category',
];

const rowSnapshotSchema = new mongoose.Schema(
  {
    description: { type: String, default: '' },
    size: { type: String, default: '' },
    density: { type: String, default: '' },
    quantity: { type: Number, default: null },
    unit: { type: String, default: '' },
    category: { type: String, default: '' },
  },
  { _id: false }
);

const ocrCorrectionSchema = new mongoose.Schema(
  {
    vendorId: {
      type: String,
      default: '',
      index: true,
    },

    rawKey: {
      type: String,
      required: true,
      index: true,
    },

    raw: {
      type: rowSnapshotSchema,
      required: true,
    },

    corrected: {
      type: rowSnapshotSchema,
      required: true,
    },

    // Only fields explicitly corrected by the user are verified.
    verifiedFields: {
      type: [{
        type: String,
        enum: CORRECTABLE_FIELDS,
      }],
      default: [],
    },

    hitCount: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true }
);

ocrCorrectionSchema.index(
  { vendorId: 1, rawKey: 1 },
  { unique: true }
);

export default mongoose.model('OcrCorrection', ocrCorrectionSchema);
