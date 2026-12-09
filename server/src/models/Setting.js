
import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },

    companyName: { type: String, default: '' },
    orderIdPrefix: { type: String, default: 'ORD' },
    defaultOrderStatus: { type: String, default: 'Received' },

    // Global OCR provider used by all devices and users
    ocrProvider: {
      type: String,
      enum: ['gemini', 'custom'],
      default: 'custom',
    },

    autoMarkDispatchedOnPartial: { type: Boolean, default: true },
    autoMarkCompletedOnFullDelivery: { type: Boolean, default: true },
    overDeliveryRequiresAdminReview: { type: Boolean, default: true },
    blockDeleteWhenUnderReview: { type: Boolean, default: true },
    defaultAdminMode: { type: Boolean, default: false },

    ordersPerPage: { type: Number, default: 25 },
    currencySymbol: { type: String, default: '₹' },

    notesPlaceholder: {
      type: String,
      default: 'Vehicle no., transporter, or delivery remarks...',
    },
  },
  { timestamps: true }
);

export default mongoose.model('Setting', settingSchema);
