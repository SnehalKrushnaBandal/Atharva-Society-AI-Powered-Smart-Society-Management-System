const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const RegistrationVerification = require('../models/RegistrationVerification');
const { generateOTP, getOTPExpiry } = require('../utils/generateOTP');
const emailService = require('../services/email.service');
const smsService = require('../services/sms.service');
const {
  isValidEmail,
  isValidName,
  isValidPhone,
  normalizePhone,
  validatePassword
} = require('../utils/validators');

// Helper: Hash OTP for secure storage
const hashRegistrationOTP = (otp) => {
  return crypto
    .createHash('sha256')
    .update(String(otp) + (process.env.JWT_SECRET || 'atharva_reg_secret_salt'))
    .digest('hex');
};

// Helper: Generate signed verification token
const generateVerificationToken = (target, type, verificationId) => {
  return jwt.sign(
    {
      target,
      type,
      verification_id: verificationId,
      purpose: `registration_${type}_verified`
    },
    process.env.JWT_SECRET,
    { expiresIn: '30m' }
  );
};

// Helper: Generate JWT Token
const generateToken = (userId) => {
  return jwt.sign(
    { user_id: userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};

// Helper: Set JWT Cookie
const setTokenCookie = (res, token) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const cookieOptions = {
    httpOnly: true,
    secure: isProduction, // Must be true for sameSite: 'none'
    sameSite: isProduction ? 'none' : 'lax', // 'none' required for cross-origin cookies
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/'
  };
  res.cookie('token', token, cookieOptions);
};

// Helper: Validate flat number format (101-410)
const isValidFlatNo = (flatNo) => {
  const floor = parseInt(flatNo.charAt(0));
  const unit = parseInt(flatNo.substring(1));
  return floor >= 1 && floor <= 4 && unit >= 1 && unit <= 10;
};

/**
 * @desc    Register new resident
 * @route   POST /api/auth/register
 * @access  Public
 */
exports.register = async (req, res, next) => {
  try {
    const {
      name,
      email,
      password,
      flat_no,
      phone,
      country_code,
      role,
      resident_type,
      email_verification_token,
      phone_verification_token
    } = req.body;

    // Reject admin/manager registration through normal register endpoint
    if (role === 'manager' || role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Admin/Manager accounts cannot be created via public registration.'
      });
    }

    const targetRole = role === 'watchman' ? 'watchman' : 'resident';
    const targetResidentType = targetRole === 'watchman' ? null : (resident_type === 'tenant' ? 'tenant' : 'owner');

    // Validate required fields
    if (!name || !email || !password || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields: name, email, password, phone'
      });
    }

    // Validate full name
    if (!isValidName(name)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid full name (at least 2 letters, no numbers or special symbols).'
      });
    }

    // Validate email format
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address (e.g. user@gmail.com).'
      });
    }

    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: passwordValidation.message
      });
    }

    // Validate phone number
    const activeCountryCode = country_code || '+91';
    if (!isValidPhone(phone, activeCountryCode)) {
      return res.status(400).json({
        success: false,
        message: activeCountryCode === '+91'
          ? 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
          : 'Please enter a valid phone number.'
      });
    }

    if (targetRole !== 'watchman' && !flat_no) {
      return res.status(400).json({
        success: false,
        message: 'Flat number is required for residents.'
      });
    }

    // Validate flat number format if resident
    if (targetRole !== 'watchman' && !isValidFlatNo(flat_no)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid flat number. Must be between 101-110, 201-210, 301-310, or 401-410'
      });
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = normalizePhone(phone, activeCountryCode);

    // Enforce email verification token
    if (!email_verification_token) {
      return res.status(400).json({
        success: false,
        message: 'Email address must be verified via OTP before completing registration.'
      });
    }

    // 1. Verify Email Verification Token
    let decodedEmail;
    try {
      decodedEmail = jwt.verify(email_verification_token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired email verification token. Please verify your email again.'
      });
    }

    if (decodedEmail.type !== 'email' || decodedEmail.target !== normalizedEmail) {
      return res.status(400).json({
        success: false,
        message: 'Email verification token does not match the registration email address.'
      });
    }

    const emailRecord = await RegistrationVerification.findOne({
      _id: decodedEmail.verification_id,
      target: normalizedEmail,
      type: 'email',
      verified: true,
      consumed: false
    });

    if (!emailRecord) {
      return res.status(400).json({
        success: false,
        message: 'Email verification record not found or already consumed. Please verify your email again.'
      });
    }

    // Check if email already exists
    const existingEmail = await User.findOne({ email: normalizedEmail });
    if (existingEmail) {
      return res.status(400).json({
        success: false,
        message: 'This email is already registered.'
      });
    }

    // Check if phone number already exists
    const existingPhone = await User.findOne({
      $or: [
        { phone: normalizedPhone },
        ...(normalizedPhone.startsWith('+91') && normalizedPhone.length === 13
          ? [{ phone: normalizedPhone.slice(3) }]
          : [])
      ]
    });
    if (existingPhone) {
      return res.status(400).json({
        success: false,
        message: 'This mobile number is already registered.'
      });
    }

    // Check flat registration rules for residents
    if (targetRole !== 'watchman') {
      const existingFlatResident = await User.findOne({
        flat_no,
        resident_type: targetResidentType,
        is_active: true
      });

      if (existingFlatResident) {
        return res.status(400).json({
          success: false,
          message: targetResidentType === 'owner'
            ? 'An active owner already exists for this flat.'
            : 'An active tenant already exists for this flat.'
        });
      }
    }

    // Check if manager exists (residents can only register after manager)
    const managerExists = await User.findOne({ role: 'manager' });
    if (!managerExists) {
      return res.status(400).json({
        success: false,
        message: 'Manager must be registered first. Please contact your society manager.'
      });
    }

    // Create user
    const user = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      password_hash: password, // Will be hashed by pre-save hook
      flat_no: targetRole === 'watchman' ? null : flat_no,
      phone: normalizedPhone,
      role: targetRole,
      resident_type: targetResidentType,
      approval_status: 'pending',
      is_active: false,
      is_verified: true,
      is_email_verified: true,
      is_phone_verified: false
    });

    // Mark verification records consumed so they cannot be reused
    emailRecord.consumed = true;
    await emailRecord.save();

    res.status(201).json({
      success: true,
      message: 'Registration submitted successfully! Your account is pending approval by the society manager. You will be able to log in once approved.',
      data: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          flat_no: user.flat_no,
          resident_type: user.resident_type,
          approval_status: user.approval_status
        }
      }
    });


  } catch (error) {
    // Handle mongoose validation or duplicate key errors
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      if (field === 'email') {
        return res.status(400).json({ success: false, message: 'This email is already registered.' });
      }
      if (field === 'phone') {
        return res.status(400).json({ success: false, message: 'This mobile number is already registered.' });
      }
      if (field === 'flat_no' || (error.keyPattern && error.keyPattern.flat_no)) {
        return res.status(400).json({
          success: false,
          message: targetResidentType === 'owner'
            ? 'An active owner already exists for this flat.'
            : 'An active tenant already exists for this flat.'
        });
      }
    }
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join('. ')
      });
    }
    next(error);
  }
};

/**
 * @desc    Login user
 * @route   POST /api/auth/login
 * @access  Public
 */
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    // Find user by email (include password for comparison)
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Compare password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check approval status
    if (user.approval_status === 'pending') {
      return res.status(403).json({
        success: false,
        message: 'Your registration is pending approval by the society manager. You will be able to sign in once approved.'
      });
    }

    if (user.approval_status === 'rejected') {
      return res.status(403).json({
        success: false,
        message: user.rejection_reason
          ? `Your registration was rejected: ${user.rejection_reason}. Please contact the manager.`
          : 'Your registration has been rejected. Please contact the society manager.'
      });
    }

    // Check if account is active
    if (!user.is_active) {
      return res.status(401).json({
        success: false,
        message: 'Your account has been deactivated. Please contact the manager.'
      });
    }

    // Generate token
    const token = generateToken(user._id);

    // Set cookie
    setTokenCookie(res, token);

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        user: user.toJSON(),
        token
      }
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Logout user (clear cookie)
 * @route   POST /api/auth/logout
 * @access  Public
 */
exports.logout = async (req, res, next) => {
  try {
    res.cookie('token', '', {
      httpOnly: true,
      expires: new Date(0)
    });

    res.status(200).json({
      success: true,
      message: 'Logged out successfully'
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get current logged in user
 * @route   GET /api/auth/me
 * @access  Private
 */
exports.getCurrentUser = async (req, res, next) => {
  try {
    // User is already attached by auth middleware
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: { user: user.toJSON() }
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    One-time manager setup (first user)
 * @route   POST /api/auth/manager-setup
 * @access  Public
 */
exports.managerSetup = async (req, res, next) => {
  try {
    const { name, email, password, flat_no, phone } = req.body;

    // Check if manager already exists
    const managerExists = await User.findOne({ role: 'manager' });
    if (managerExists) {
      return res.status(400).json({
        success: false,
        message: 'Manager is already registered. This is a one-time setup.'
      });
    }

    // Validate required fields
    if (!name || !email || !password || !flat_no || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields: name, email, password, flat_no, phone'
      });
    }

    // Validate password length
    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Validate flat number
    if (!isValidFlatNo(flat_no)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid flat number. Must be between 101-110, 201-210, 301-310, or 401-410'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = phone.trim();

    // Check if email already exists
    const existingEmail = await User.findOne({ email: normalizedEmail });
    if (existingEmail) {
      return res.status(400).json({
        success: false,
        message: 'This email is already registered.'
      });
    }

    // Check if phone number already exists
    const existingPhone = await User.findOne({ phone: normalizedPhone });
    if (existingPhone) {
      return res.status(400).json({
        success: false,
        message: 'This mobile number is already registered.'
      });
    }

    // Create manager
    const manager = await User.create({
      name,
      email: normalizedEmail,
      password_hash: password,
      flat_no,
      phone: normalizedPhone,
      role: 'manager',
      resident_type: 'owner'
    });

    // Generate token
    const token = generateToken(manager._id);

    // Set cookie
    setTokenCookie(res, token);

    res.status(201).json({
      success: true,
      message: 'Manager setup successful. Welcome!',
      data: {
        user: manager.toJSON(),
        token
      }
    });

  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join('. ')
      });
    }
    next(error);
  }
};

/**
 * @desc    Check if manager exists
 * @route   GET /api/auth/manager-exists
 * @access  Public
 */
exports.checkManagerExists = async (req, res, next) => {
  try {
    const managerExists = await User.findOne({ role: 'manager' });
    
    res.status(200).json({
      success: true,
      data: { exists: !!managerExists }
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Send password reset OTP
 * @route   POST /api/auth/forgot-password
 * @access  Public
 */
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    // Validate email
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your email address'
      });
    }

    // Find user by email
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email address'
      });
    }

    // Check if user is active
    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'This account has been deactivated'
      });
    }

    // Generate OTP and expiry
    const otp = generateOTP();
    const otpExpiry = getOTPExpiry();

    // Save OTP to user document
    user.otp = otp;
    user.otp_expires = otpExpiry;
    await user.save({ validateBeforeSave: false });

    // Send OTP email
    try {
      await emailService.sendPasswordResetOTP({
        email: user.email,
        name: user.name,
        otp: otp,
        expiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES) || 10
      });
    } catch (emailError) {
      // Clear OTP if email fails
      user.otp = null;
      user.otp_expires = null;
      await user.save({ validateBeforeSave: false });

      console.error('Failed to send OTP email:', emailError);
      return res.status(500).json({
        success: false,
        message: 'Failed to send OTP email. Please try again later.'
      });
    }

    res.status(200).json({
      success: true,
      message: 'OTP sent to your email address',
      data: {
        email: user.email,
        expiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES) || 10
      }
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify OTP
 * @route   POST /api/auth/verify-otp
 * @access  Public
 */
exports.verifyOTP = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    // Validate input
    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and OTP'
      });
    }

    // Find user by email
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email address'
      });
    }

    // Check if OTP exists
    if (!user.otp || !user.otp_expires) {
      return res.status(400).json({
        success: false,
        message: 'No OTP request found. Please request a new OTP.'
      });
    }

    // Check if OTP is expired
    if (new Date() > new Date(user.otp_expires)) {
      // Clear expired OTP
      user.otp = null;
      user.otp_expires = null;
      await user.save({ validateBeforeSave: false });

      return res.status(400).json({
        success: false,
        message: 'OTP has expired. Please request a new one.'
      });
    }

    // Verify OTP
    if (user.otp !== otp) {
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP. Please check and try again.'
      });
    }

    // OTP is valid - generate a temporary reset token
    const resetToken = jwt.sign(
      { user_id: user._id, purpose: 'password_reset' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' } // Token valid for 15 minutes
    );

    res.status(200).json({
      success: true,
      message: 'OTP verified successfully',
      data: {
        resetToken,
        email: user.email
      }
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reset password with verified OTP
 * @route   POST /api/auth/reset-password
 * @access  Public
 */
exports.resetPassword = async (req, res, next) => {
  try {
    const { email, resetToken, newPassword, confirmPassword } = req.body;

    // Validate input
    if (!email || !resetToken || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, resetToken, and newPassword'
      });
    }

    // Check password match if confirmPassword was passed
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match'
      });
    }

    // Validate password length
    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Verify reset token
    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (tokenError) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token. Please request a new OTP.'
      });
    }

    // Check token purpose
    if (decoded.purpose !== 'password_reset') {
      return res.status(400).json({
        success: false,
        message: 'Invalid reset token'
      });
    }

    // Find user by email and token user_id
    const user = await User.findOne({ 
      _id: decoded.user_id,
      email: email.toLowerCase() 
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Update password (will be hashed by pre-save hook)
    user.password_hash = newPassword;
    user.otp = null;
    user.otp_expires = null;
    await user.save();

    // Send confirmation email
    try {
      await emailService.sendPasswordResetConfirmation({
        email: user.email,
        name: user.name
      });
    } catch (emailError) {
      console.error('Failed to send password reset confirmation:', emailError);
      // Don't fail the request, password was already reset
    }

    res.status(200).json({
      success: true,
      message: 'Password reset successful. You can now login with your new password.'
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Send Registration Email OTP
 * @route   POST /api/auth/send-registration-email-otp
 * @access  Public
 */
exports.sendRegistrationEmailOTP = async (req, res, next) => {
  try {
    const { email, name } = req.body;

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address (e.g. user@gmail.com).'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if email already registered
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'This email is already registered. Please sign in instead.'
      });
    }

    // Check resend cooldown (60 seconds)
    const existingRecord = await RegistrationVerification.findOne({
      target: normalizedEmail,
      type: 'email'
    });

    if (existingRecord && existingRecord.last_sent_at) {
      const elapsedMs = Date.now() - new Date(existingRecord.last_sent_at).getTime();
      const cooldownMs = 60 * 1000;
      if (elapsedMs < cooldownMs) {
        const remainingSec = Math.ceil((cooldownMs - elapsedMs) / 1000);
        return res.status(429).json({
          success: false,
          message: `Please wait ${remainingSec} second${remainingSec === 1 ? '' : 's'} before requesting a new OTP.`
        });
      }
    }

    // Generate 6-digit numeric OTP
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otp_hash = hashRegistrationOTP(otp);
    const expires_at = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    await RegistrationVerification.findOneAndUpdate(
      { target: normalizedEmail, type: 'email' },
      {
        target: normalizedEmail,
        type: 'email',
        otp_hash,
        verified: false,
        verified_at: null,
        attempts: 0,
        last_sent_at: new Date(),
        $inc: { send_count: 1 },
        expires_at,
        consumed: false
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      await emailService.sendRegistrationEmailOTP({
        email: normalizedEmail,
        name: name ? name.trim() : '',
        otp,
        expiryMinutes: 10
      });
    } catch (mailError) {
      console.error('Failed to send registration email OTP:', mailError);
      return res.status(500).json({
        success: false,
        message: 'Failed to send verification email. Please check your email configuration or try again.'
      });
    }

    return res.status(200).json({
      success: true,
      message: `Verification code sent to ${normalizedEmail}. Valid for 10 minutes.`
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify Registration Email OTP
 * @route   POST /api/auth/verify-registration-email-otp
 * @access  Public
 */
exports.verifyRegistrationEmailOTP = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    if (!otp || !/^\d{6}$/.test(String(otp).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 6-digit OTP code.'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const cleanOtp = String(otp).trim();

    const record = await RegistrationVerification.findOne({
      target: normalizedEmail,
      type: 'email'
    });

    if (!record || !record.otp_hash || new Date() > new Date(record.expires_at)) {
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired or was not requested. Please request a new OTP.'
      });
    }

    if (record.attempts >= 5) {
      return res.status(400).json({
        success: false,
        message: 'Too many failed verification attempts. Please request a new OTP.'
      });
    }

    const hashedProvided = hashRegistrationOTP(cleanOtp);
    if (hashedProvided !== record.otp_hash) {
      record.attempts += 1;
      await record.save();
      const remaining = Math.max(0, 5 - record.attempts);
      return res.status(400).json({
        success: false,
        message: `Invalid OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
      });
    }

    // Mark as verified
    record.verified = true;
    record.verified_at = new Date();
    record.otp_hash = null;
    await record.save();

    // Generate short-lived signed email verification token
    const email_verification_token = generateVerificationToken(
      normalizedEmail,
      'email',
      record._id.toString()
    );

    return res.status(200).json({
      success: true,
      message: 'Email address verified successfully.',
      email_verification_token
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Send Registration Phone OTP (Twilio Verify v2)
 * @route   POST /api/auth/send-registration-phone-otp
 * @access  Public
 */
exports.sendRegistrationPhoneOTP = async (req, res, next) => {
  try {
    const { phone, country_code } = req.body;
    const activeCountryCode = country_code || '+91';

    if (!isValidPhone(phone, activeCountryCode)) {
      return res.status(400).json({
        success: false,
        message: activeCountryCode === '+91'
          ? 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
          : 'Please enter a valid phone number.'
      });
    }

    const normalizedPhone = normalizePhone(phone, activeCountryCode);

    // Check if phone already registered
    const existingUser = await User.findOne({
      $or: [
        { phone: normalizedPhone },
        ...(normalizedPhone.startsWith('+91') && normalizedPhone.length === 13
          ? [{ phone: normalizedPhone.slice(3) }]
          : [])
      ]
    });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'This mobile number is already registered. Please sign in instead.'
      });
    }

    // Check resend cooldown (60 seconds)
    const existingRecord = await RegistrationVerification.findOne({
      target: normalizedPhone,
      type: 'phone'
    });

    if (existingRecord && existingRecord.last_sent_at) {
      const elapsedMs = Date.now() - new Date(existingRecord.last_sent_at).getTime();
      const cooldownMs = 60 * 1000;
      if (elapsedMs < cooldownMs) {
        const remainingSec = Math.ceil((cooldownMs - elapsedMs) / 1000);
        return res.status(429).json({
          success: false,
          message: `Please wait ${remainingSec} second${remainingSec === 1 ? '' : 's'} before requesting a new code.`
        });
      }
    }

    const smsResult = await smsService.sendPhoneOTP({ phone: normalizedPhone });

    if (!smsResult.configured) {
      return res.status(503).json({
        success: false,
        configured: false,
        message: smsResult.message
      });
    }

    if (!smsResult.success) {
      return res.status(400).json({
        success: false,
        message: smsResult.message
      });
    }

    const expires_at = new Date(Date.now() + 10 * 60 * 1000);
    await RegistrationVerification.findOneAndUpdate(
      { target: normalizedPhone, type: 'phone' },
      {
        target: normalizedPhone,
        type: 'phone',
        verified: false,
        verified_at: null,
        attempts: 0,
        last_sent_at: new Date(),
        $inc: { send_count: 1 },
        expires_at,
        consumed: false
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({
      success: true,
      message: `Verification code sent via SMS to ${normalizedPhone}.`
    });

  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify Registration Phone OTP (Twilio Verify v2)
 * @route   POST /api/auth/verify-registration-phone-otp
 * @access  Public
 */
exports.verifyRegistrationPhoneOTP = async (req, res, next) => {
  try {
    const { phone, country_code, otp } = req.body;
    const activeCountryCode = country_code || '+91';

    if (!isValidPhone(phone, activeCountryCode)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid phone number.'
      });
    }

    if (!otp || !/^\d{4,8}$/.test(String(otp).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid verification code.'
      });
    }

    const normalizedPhone = normalizePhone(phone, activeCountryCode);
    const cleanOtp = String(otp).trim();

    const record = await RegistrationVerification.findOne({
      target: normalizedPhone,
      type: 'phone'
    });

    if (!record || new Date() > new Date(record.expires_at)) {
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired or was not requested. Please request a new code.'
      });
    }

    if (record.attempts >= 5) {
      return res.status(400).json({
        success: false,
        message: 'Too many failed verification attempts. Please request a new code.'
      });
    }

    const smsCheck = await smsService.verifyPhoneOTP({
      phone: normalizedPhone,
      otp: cleanOtp
    });

    if (!smsCheck.configured) {
      return res.status(503).json({
        success: false,
        configured: false,
        message: smsCheck.message
      });
    }

    if (!smsCheck.verified) {
      record.attempts += 1;
      await record.save();
      const remaining = Math.max(0, 5 - record.attempts);
      return res.status(400).json({
        success: false,
        message: `${smsCheck.message} (${remaining} attempt${remaining === 1 ? '' : 's'} remaining)`
      });
    }

    // Mark as verified
    record.verified = true;
    record.verified_at = new Date();
    await record.save();

    // Generate short-lived signed phone verification token
    const phone_verification_token = generateVerificationToken(
      normalizedPhone,
      'phone',
      record._id.toString()
    );

    return res.status(200).json({
      success: true,
      message: 'Phone number verified successfully.',
      phone_verification_token
    });

  } catch (error) {
    next(error);
  }
};

