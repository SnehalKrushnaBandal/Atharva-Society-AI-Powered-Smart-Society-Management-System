const mongoose = require('mongoose');

const RegistrationVerificationSchema = new mongoose.Schema({
  target: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    index: true
  },
  type: {
    type: String,
    enum: ['email', 'phone'],
    required: true
  },
  otp_hash: {
    type: String,
    default: null
  },
  verified: {
    type: Boolean,
    default: false
  },
  verified_at: {
    type: Date,
    default: null
  },
  attempts: {
    type: Number,
    default: 0
  },
  last_sent_at: {
    type: Date,
    default: Date.now
  },
  send_count: {
    type: Number,
    default: 1
  },
  expires_at: {
    type: Date,
    required: true
  },
  consumed: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

// TTL index to automatically purge expired records
RegistrationVerificationSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });
RegistrationVerificationSchema.index({ target: 1, type: 1 });

module.exports = mongoose.model('RegistrationVerification', RegistrationVerificationSchema);
