import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'Received',
  'Under Review',
  'Confirmed',
  'In Process',
  'Dispatched',
  'Completed',
  'Cancelled',
];

export const DELIVERY_STATUSES = [
  'Not Delivered',
  'Partial',
  'Delivered',
];

export const PRODUCT_UNITS = [
  '',
  'Piece',
  'Bundle',
  'Roll',
];

const imageSchema = new mongoose.Schema({
  filename: { type: String, required: true },
  originalName: { type: String, default: '' },
  mimeType: { type: String, default: '' },
  sizeBytes: { type: Number, default: 0 },
  fingerprint: { type: String, required: true, index: true },
  uploadedAt: { type: Date, default: Date.now },
});

const productSchema = new mongoose.Schema({
  description: { type: String, trim: true, default: '' },
  category: { type: String, trim: true, default: '' },
  size: { type: String, trim: true, default: '' },
  density: { type: String, trim: true, default: '' },

  quantity: {
    type: Number,
    default: null,
    min: 0,
  },

  dispatchedQty: {
    type: Number,
    default: 0,
    min: 0,
  },

  deliveryStatus: {
    type: String,
    enum: DELIVERY_STATUSES,
    default: 'Not Delivered',
  },

  deliveryRemarks: {
    type: String,
    trim: true,
    default: '',
  },

  unit: {
    type: String,
    enum: PRODUCT_UNITS,
    default: '',
  },

  rate: {
    type: Number,
    default: null,
  },

  rateSource: {
    type: String,
    enum: ['rate-master', 'manual', 'none'],
    default: 'none',
  },

  rateRef: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },

  totalPrice: {
    type: Number,
    default: null,
  },

  imageId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },

  ocr: {
    description: { type: String, default: '' },
    size: { type: String, default: '' },
    density: { type: String, default: '' },
    quantity: { type: String, default: '' },
    unit: { type: String, default: '' },
    confidence: { type: Number, default: null },
  },
});

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
    },

    orderDate: {
      type: Date,
      required: true,
    },

    vendorId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },

    vendorName: {
      type: String,
      trim: true,
      default: '',
    },

    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Received',
    },

    notes: {
      type: String,
      trim: true,
      default: '',
    },

    images: [imageSchema],

    products: [productSchema],

    totalQuantity: {
      type: Number,
      default: 0,
    },

    totalDispatchedQuantity: {
      type: Number,
      default: 0,
    },

    orderValue: {
      type: Number,
      default: 0,
    },

    isDeleted: {
      type: Boolean,
      default: false,
    },

    deletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

orderSchema.index({ orderDate: -1 });
orderSchema.index({ vendorId: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ isDeleted: 1 });

orderSchema.pre('validate', function () {
  for (const p of this.products || []) {
    const statusLower = String(p.deliveryStatus || '').trim().toLowerCase();
    if (!statusLower || statusLower === 'pending' || statusLower === 'not delivered') {
      p.deliveryStatus = 'Not Delivered';
    } else if (statusLower === 'partial' || statusLower === 'partially_delivered') {
      p.deliveryStatus = 'Partial';
    } else if (statusLower === 'delivered' || statusLower === 'completed' || statusLower === 'dispatched') {
      p.deliveryStatus = 'Delivered';
    }

    const unitRaw = String(p.unit || '').trim();
    const unitLower = unitRaw.toLowerCase();
    if (!unitLower) {
      p.unit = '';
    } else if (unitLower === 'piece' || unitLower === 'pc' || unitLower === 'pcs') {
      p.unit = 'Piece';
    } else if (unitLower === 'bundle' || unitLower === 'bdl') {
      p.unit = 'Bundle';
    } else if (unitLower === 'roll' || unitLower === 'rolls') {
      p.unit = 'Roll';
    }

    const rateSourceNorm = String(p.rateSource || '')
      .trim()
      .toLowerCase()
      .replace(/_/g, '-');
    if (rateSourceNorm === 'rate-master' || rateSourceNorm === 'manual' || rateSourceNorm === 'none') {
      p.rateSource = rateSourceNorm;
    } else {
      p.rateSource = typeof p.rate === 'number' && p.rate > 0 ? 'rate-master' : 'none';
    }
  }
});

orderSchema.methods.recalculate = function () {
  let qty = 0;
  let dispatched = 0;
  let value = 0;

  for (const p of this.products) {
    if (typeof p.quantity === 'number') {
      qty += p.quantity;
    }

    if (typeof p.dispatchedQty === 'number') {
      dispatched += p.dispatchedQty;
    }

    if (typeof p.totalPrice === 'number') {
      value += p.totalPrice;
    }
  }

  this.totalQuantity = Math.round(qty * 100) / 100;
  this.totalDispatchedQuantity = Math.round(dispatched * 100) / 100;
  this.orderValue = Math.round(value * 100) / 100;
};

orderSchema.pre('save', function () {
  this.recalculate();
});

export default mongoose.model('Order', orderSchema);