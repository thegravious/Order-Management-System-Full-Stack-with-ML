
import mongoose from 'mongoose';

const dispatchAllocationSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      trim: true,
    },
    orderRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: true,
    },
    productIndex: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { _id: false }
);

const dispatchSchema = new mongoose.Schema(
  {
    dispatchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    vendorId: {
      type: String,
      required: true,
      trim: true,
    },
    vendorName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      default: 'Other',
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    density: {
      type: String,
      default: '',
      trim: true,
    },
    size: {
      type: String,
      required: true,
      trim: true,
    },
    unit: {
      type: String,
      default: '',
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    allocations: {
      type: [dispatchAllocationSchema],
      required: true,
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'At least one order allocation is required',
      },
    },
    dispatchedBy: {
      type: String,
      default: 'System',
      trim: true,
    },
    dispatchedAt: {
      type: Date,
      default: Date.now,
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

dispatchSchema.index({ vendorId: 1, dispatchedAt: -1 });
dispatchSchema.index({ 'allocations.orderRef': 1 });

const Dispatch = mongoose.model('Dispatch', dispatchSchema);

export default Dispatch;
