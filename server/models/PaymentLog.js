const mongoose = require('mongoose');

const PaymentLogSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  flat_no: {
    type: String,
    required: [true, 'Flat number is required']
  },
  amount: {
    type: Number,
    required: [true, 'Amount is required']
  },
  payment_date: {
    type: Date,
    default: Date.now
  },
  transaction_id: {
    type: String,
    required: [true, 'Transaction ID is required']
  },
  month: {
    type: Number,
    required: [true, 'Month is required'],
    min: 1,
    max: 12
  },
  year: {
    type: Number,
    required: [true, 'Year is required']
  },
  razorpay_order_id: {
    type: String
  },
  razorpay_signature: {
    type: String
  }
}, {
  timestamps: true
});

// Indexes
PaymentLogSchema.index({ user_id: 1 });
PaymentLogSchema.index({ flat_no: 1 });
PaymentLogSchema.index({ payment_date: -1 });
// Prevent duplicate payment logs for the same Razorpay payment
PaymentLogSchema.index({ transaction_id: 1 }, { unique: true, sparse: true });
// Fast lookup by order ID (used by webhook)
PaymentLogSchema.index({ razorpay_order_id: 1 }, { sparse: true });

module.exports = mongoose.model('PaymentLog', PaymentLogSchema);
