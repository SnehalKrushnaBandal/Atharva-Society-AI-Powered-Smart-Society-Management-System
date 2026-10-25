const User = require('../models/User');
const crypto = require('crypto');
const { isValidFlatNo } = require('../utils/validators');

/**
 * @desc    Get all users
 * @route   GET /api/users
 * @access  Private (Manager, Admin)
 */
exports.getAllUsers = async (req, res, next) => {
  try {
    const { role, is_active, approval_status, page = 1, limit = 50 } = req.query;

    // Build query
    const query = {};
    if (role) query.role = role;
    if (is_active !== undefined) query.is_active = is_active === 'true';
    if (approval_status) query.approval_status = approval_status;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const users = await User.find(query)
      .select('-password_hash -otp -otp_expires')
      .sort({ created_at: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      data: users,
      pagination: {
        current: parseInt(page),
        pages: Math.ceil(total / parseInt(limit)),
        total,
        limit: parseInt(limit)
      }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get available (unregistered) flats
 * @route   GET /api/users/flats/available
 * @access  Private
 */
exports.getAvailableFlats = async (req, res, next) => {
  try {
    // Generate all possible flats (101-410)
    const allFlats = [];
    for (let floor = 1; floor <= 4; floor++) {
      for (let unit = 1; unit <= 10; unit++) {
        allFlats.push(`${floor}0${unit}`.slice(-3));
      }
    }

    // Get registered flats
    const registeredUsers = await User.find({ 
      flat_no: { $exists: true, $ne: null },
      is_active: true 
    }).select('flat_no');
    
    const registeredFlats = registeredUsers.map(u => u.flat_no);

    // Filter available flats
    const availableFlats = allFlats.filter(flat => !registeredFlats.includes(flat));

    res.status(200).json({
      success: true,
      data: availableFlats
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get user by ID
 * @route   GET /api/users/:id
 * @access  Private (Manager, Admin)
 */
exports.getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password_hash -otp -otp_expires');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update user role
 * @route   PUT /api/users/:id/role
 * @access  Private (Manager only)
 */
exports.updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    const userId = req.params.id;

    // Validate role
    const validRoles = ['admin', 'resident'];
    if (!role || !validRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role. Must be admin or resident'
      });
    }

    // Cannot change own role
    if (userId === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Cannot change your own role'
      });
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Cannot change manager's role
    if (user.role === 'manager') {
      return res.status(400).json({
        success: false,
        message: 'Cannot change manager role'
      });
    }

    user.role = role;
    await user.save();

    res.status(200).json({
      success: true,
      message: `User role updated to ${role}`,
      data: user.toJSON()
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create watchman account
 * @route   POST /api/users/watchman
 * @access  Private (Manager only)
 */
exports.createWatchman = async (req, res, next) => {
  try {
    const { name, email, phone } = req.body;

    // Validate required fields
    if (!name || !email || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Please provide name, email and phone'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedPhone = phone.trim();

    // Check if email already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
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

    // Generate random password
    const tempPassword = crypto.randomBytes(4).toString('hex'); // 8 character password

    // Create watchman user
    const watchman = await User.create({
      name,
      email: normalizedEmail,
      phone: normalizedPhone,
      role: 'watchman',
      password_hash: tempPassword, // Will be hashed by pre-save hook
      is_verified: true
    });

    res.status(201).json({
      success: true,
      message: 'Watchman account created successfully',
      data: {
        user: watchman.toJSON(),
        tempPassword // Return the unhashed password for manager to share
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      if (field === 'email') {
        return res.status(400).json({ success: false, message: 'This email is already registered.' });
      }
      if (field === 'phone') {
        return res.status(400).json({ success: false, message: 'This mobile number is already registered.' });
      }
    }
    next(error);
  }
};

/**
 * @desc    Deactivate user (soft delete)
 * @route   DELETE /api/users/:id
 * @access  Private (Manager only)
 */
exports.deleteUser = async (req, res, next) => {
  try {
    const userId = req.params.id;

    // Cannot delete self
    if (userId === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Cannot deactivate your own account'
      });
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Cannot delete manager
    if (user.role === 'manager') {
      return res.status(400).json({
        success: false,
        message: 'Cannot deactivate manager account'
      });
    }

    // Soft delete - set is_active to false
    user.is_active = false;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'User account deactivated',
      data: user.toJSON()
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get pending registrations
 * @route   GET /api/users/pending-registrations
 * @access  Private (Manager, Admin)
 */
exports.getPendingRegistrations = async (req, res, next) => {
  try {
    const pendingUsers = await User.find({ approval_status: 'pending' })
      .select('-password_hash -otp -otp_expires')
      .sort({ created_at: -1 });

    res.status(200).json({
      success: true,
      count: pendingUsers.length,
      data: pendingUsers
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Approve user registration
 * @route   PUT /api/users/:id/approve
 * @access  Private (Manager, Admin)
 */
exports.approveRegistration = async (req, res, next) => {
  try {
    const userId = req.params.id;
    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User registration not found.'
      });
    }

    if (user.approval_status === 'approved') {
      return res.status(400).json({
        success: false,
        message: 'This user account is already approved.'
      });
    }

    // If resident, check flat number and occupancy
    if (user.role !== 'watchman') {
      if (!user.flat_no || !isValidFlatNo(user.flat_no)) {
        return res.status(400).json({
          success: false,
          message: 'User has an invalid or missing flat number.'
        });
      }

      const existingFlatResident = await User.findOne({
        _id: { $ne: user._id },
        flat_no: user.flat_no,
        resident_type: user.resident_type,
        approval_status: 'approved',
        is_active: true
      });

      if (existingFlatResident) {
        return res.status(400).json({
          success: false,
          message: `Flat ${user.flat_no} already has an active approved ${user.resident_type || 'resident'} (${existingFlatResident.name}).`
        });
      }
    }

    user.approval_status = 'approved';
    user.is_active = true;
    user.approved_by = req.user._id;
    user.approved_at = new Date();
    user.rejection_reason = null;

    await user.save();

    res.status(200).json({
      success: true,
      message: `Registration for ${user.name} approved successfully.`,
      data: user.toJSON()
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reject user registration
 * @route   PUT /api/users/:id/reject
 * @access  Private (Manager, Admin)
 */
exports.rejectRegistration = async (req, res, next) => {
  try {
    const userId = req.params.id;
    const { reason } = req.body;

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User registration not found.'
      });
    }

    if (user.approval_status === 'approved') {
      return res.status(400).json({
        success: false,
        message: 'Cannot reject an already approved active user. Use deactivate instead.'
      });
    }

    user.approval_status = 'rejected';
    user.is_active = false;
    user.approved_by = req.user._id;
    user.approved_at = new Date();
    user.rejection_reason = (reason && typeof reason === 'string' && reason.trim())
      ? reason.trim()
      : 'Registration rejected by society manager.';

    await user.save();

    res.status(200).json({
      success: true,
      message: `Registration for ${user.name} has been rejected.`,
      data: user.toJSON()
    });
  } catch (error) {
    next(error);
  }
};

