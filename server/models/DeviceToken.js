const mongoose = require('mongoose');

const DeviceTokenSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User reference is required'],
    index: true
  },
  token: {
    type: String,
    required: [true, 'FCM device token is required'],
    unique: true,
    trim: true
  },
  device_info: {
    type: String,
    default: null,
    trim: true
  },
  last_used_at: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('DeviceToken', DeviceTokenSchema);
