import mongoose from 'mongoose';

const rowSnapshotSchema = new mongoose.Schema(
  {
    description: { type: String, default: '' },
    size: { type: String, default: '' },
    density: { type: String, default: '' },
    quantity: { type: Number, default: 1 },
    unit: { type: String, default: 'Piece' },
    category: { type: String, default: 'Foam' },
  },
  { _id: false }
);

const ocrCorrectionSchema = new mongoose.Schema(
  {
    vendorId: { type: String, default: '', index: true },
    rawKey: { type: String, required: true, index: true },
    raw: { type: rowSnapshotSchema, required: true },
    corrected: { type: rowSnapshotSchema, required: true },
    hitCount: { type: Number, default: 1 },
  },
  { timestamps: true }
);

ocrCorrectionSchema.index({ vendorId: 1, rawKey: 1 }, { unique: true });

export default mongoose.model('OcrCorrection', ocrCorrectionSchema);