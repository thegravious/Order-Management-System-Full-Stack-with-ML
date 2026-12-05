import mongoose from 'mongoose';

const rateMasterSchema = new mongoose.Schema(
  {
    vendorId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    category: { type: String, required: true, trim: true },
    product: { type: String, trim: true, default: '' },
    density: { type: String, trim: true, default: '' },
    size: { type: String, trim: true, default: '' },
    rateBasis: { type: String, trim: true, default: '' },
    rate: { type: Number, default: null },
    rateText: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

rateMasterSchema.index({ vendorId: 1, category: 1, product: 1 });

export default mongoose.model('RateMaster', rateMasterSchema);