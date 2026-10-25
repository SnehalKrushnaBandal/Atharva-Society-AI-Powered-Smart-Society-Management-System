const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [100, 'Name cannot exceed 100 characters']
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Please enter a valid email address']
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    unique: true,
    trim: true,
    match: [/^[6-9]\d{9}$|^\+[1-9]\d{6,14}$/, 'Please enter a valid phone number']
  },
  flat_no: {
    type: String,
    required: function() {
      return this.role !== 'watchman';
    },
    trim: true,
    match: [/^[1-9]\d{2}$/, 'Please enter a valid flat number']
  },
  role: {
    type: String,
    enum: ['manager', 'admin', 'resident', 'watchman'],
    default: 'resident'
  },
  resident_type: {
    type: String,
    enum: ['owner', 'tenant', null],
    default: function() {
      return this.role === 'resident' ? 'owner' : null;
    }
  },
  password_hash: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters']
  },
  is_active: {
    type: Boolean,
    default: true
  },
  is_verified: {
    type: Boolean,
    default: true // Auto-verified for now
  },
  approval_status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'approved'
  },
  approved_by: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approved_at: {
    type: Date,
    default: null
  },
  rejection_reason: {
    type: String,
    default: null
  },
  is_email_verified: {
    type: Boolean,
    default: true
  },
  is_phone_verified: {
    type: Boolean,
    default: false
  },
  otp: {
    type: String,
    default: null
  },
  otp_expires: {
    type: Date,
    default: null
  }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

// Indexes
UserSchema.index({ flat_no: 1, resident_type: 1 });
UserSchema.index({ role: 1 });
UserSchema.index({ approval_status: 1 });

// Hash password before saving
UserSchema.pre('save', async function() {
  // Normalize email and phone if present
  if (this.email) {
    this.email = this.email.toLowerCase().trim();
  }
  if (this.phone) {
    this.phone = this.phone.trim();
  }

  // Only hash if password is modified
  if (!this.isModified('password_hash')) {
    return;
  }
  
  const salt = await bcrypt.genSalt(12);
  this.password_hash = await bcrypt.hash(this.password_hash, salt);
});

// Compare password method
UserSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password_hash);
};

// Remove password from JSON output
UserSchema.methods.toJSON = function() {
  const obj = this.toObject();
  delete obj.password_hash;
  delete obj.otp;
  delete obj.otp_expires;
  return obj;
};

module.exports = mongoose.model('User', UserSchema);
