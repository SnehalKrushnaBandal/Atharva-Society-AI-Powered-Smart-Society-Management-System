const LiftEmergency = require('../models/LiftEmergency');
const User = require('../models/User');
const SocietyService = require('../models/SocietyService');
const { sendEmergencyAlert, sendEmergencyResolved } = require('../services/email.service');
const fcmService = require('../services/fcm.service');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_TIMEOUT_MS = parseInt(process.env.EMAIL_TIMEOUT_MS, 10) || 10000;

/**
 * @desc    Trigger a lift emergency alert
 * @route   POST /api/emergency/trigger
 * @access  Private (All authenticated users)
 */
exports.triggerEmergency = async (req, res, next) => {
  try {
    const { notes } = req.body;
    const user = req.user;

    // Check if there's already an active emergency
    const activeEmergency = await LiftEmergency.findOne({ status: 'active' });
    if (activeEmergency) {
      return res.status(400).json({
        success: false,
        message: 'There is already an active emergency. Please wait for it to be resolved.'
      });
    }

    // Create new emergency record
    // Watchmen don't have flat_no, so use their role as identifier
    const emergency = await LiftEmergency.create({
      triggered_by: user._id,
      flat_no: user.flat_no || (user.role === 'watchman' ? 'Security/Watchman' : 'Unknown'),
      status: 'active',
      notes: notes || null
    });

    // Populate triggered_by for response
    await emergency.populate('triggered_by', 'name email flat_no phone');

    // Dispatch FCM web push notifications to registered devices of active staff (manager, admin, watchman)
    // Non-blocking and failures are safely caught so they never interrupt the emergency or email workflows
    fcmService.sendEmergencyPushNotification({
      emergency_id: emergency._id,
      flat_no: emergency.flat_no,
      triggered_by_name: user.name,
      notes: emergency.notes,
      triggered_at: emergency.triggered_at
    }).then(result => {
      console.log(`[Emergency SOS] FCM Push dispatch completed: sent=${result?.sent ?? 0}, failed=${result?.failed ?? 0}, skipped=${Boolean(result?.skipped)}`);
    }).catch(err => {
      console.error('[Emergency SOS] Non-blocking FCM push notification error:', err?.message || err);
    });

    // Collect targeted emergency responders (active manager, admin, watchman)
    const emergencyStaff = await User.find({
      is_active: true,
      role: { $in: ['manager', 'admin', 'watchman'] }
    }).select('name email role');

    // Check SocietyService emergency contacts (only if valid email exists)
    let emergencyServices = [];
    try {
      emergencyServices = await SocietyService.find({
        is_emergency: true,
        is_active: true
      }).select('name email contact_person');
    } catch {
      emergencyServices = [];
    }

    // Deduplicate and filter valid email recipients
    const seenEmails = new Set();
    const validRecipients = [];
    let skippedCount = 0;

    for (const staff of emergencyStaff) {
      const rawEmail = staff.email ? String(staff.email).trim().toLowerCase() : '';
      if (rawEmail && EMAIL_REGEX.test(rawEmail)) {
        if (!seenEmails.has(rawEmail)) {
          seenEmails.add(rawEmail);
          validRecipients.push({
            email: rawEmail,
            name: staff.name || 'Emergency Responder'
          });
        }
      } else {
        skippedCount++;
      }
    }

    for (const service of emergencyServices) {
      const rawEmail = service.email ? String(service.email).trim().toLowerCase() : '';
      if (rawEmail && EMAIL_REGEX.test(rawEmail)) {
        if (!seenEmails.has(rawEmail)) {
          seenEmails.add(rawEmail);
          validRecipients.push({
            email: rawEmail,
            name: service.contact_person || service.name || 'Emergency Service'
          });
        }
      }
    }

    // Dispatch emails with bounded timeout, preserving emergency record on provider failure
    let acceptedCount = 0;
    let failedCount = 0;
    let timedOutCount = 0;

    if (validRecipients.length > 0) {
      const emailPromises = validRecipients.map(recipient => {
        const sendPromise = sendEmergencyAlert({
          email: recipient.email,
          name: recipient.name,
          triggered_by_name: user.name,
          triggered_by_flat: user.flat_no || (user.role === 'watchman' ? 'Security/Watchman' : 'Unknown'),
          triggered_by_phone: user.phone,
          triggered_at: emergency.triggered_at,
          notes: emergency.notes
        });

        let timedOut = false;
        // Attach handlers to raw promise to handle background completion after timeout
        sendPromise.then(
          () => {
            if (timedOut) {
              console.log('Emergency alert email request accepted by provider after controller timeout');
            }
          },
          (err) => {
            if (timedOut) {
              console.error('Emergency alert email background failure after timeout:', err?.message || 'Dispatch error');
            }
          }
        );

        let timerId;
        const timeoutPromise = new Promise((_, reject) => {
          timerId = setTimeout(() => {
            timedOut = true;
            const err = new Error('Email dispatch timed out');
            err.code = 'ETIMEDOUT';
            reject(err);
          }, EMAIL_TIMEOUT_MS);
          if (timerId.unref) timerId.unref();
        });

        return Promise.race([sendPromise, timeoutPromise]).finally(() => {
          if (timerId) clearTimeout(timerId);
        });
      });

      const settledResults = await Promise.allSettled(emailPromises);

      for (const resItem of settledResults) {
        if (resItem.status === 'fulfilled') {
          acceptedCount++;
        } else if (resItem.reason?.code === 'ETIMEDOUT' || resItem.reason?.message === 'Email dispatch timed out') {
          timedOutCount++;
          console.warn('Emergency alert email dispatch timed out awaiting provider response');
        } else {
          failedCount++;
          console.error('Emergency alert email dispatch failure:', resItem.reason?.message || 'Dispatch error');
        }
      }
    }

    let message;
    if (validRecipients.length === 0) {
      message = 'Emergency alert active on dashboard. No emergency responder email addresses configured.';
    } else if (acceptedCount === validRecipients.length) {
      message = `Emergency alert active on dashboard. Notification requests accepted for all ${acceptedCount} emergency responder(s).`;
    } else {
      const parts = [];
      if (acceptedCount > 0) parts.push(`${acceptedCount} accepted`);
      if (timedOutCount > 0) parts.push(`${timedOutCount} timed out (outcome pending)`);
      if (failedCount > 0) parts.push(`${failedCount} failed`);

      if (acceptedCount === 0 && timedOutCount > 0 && failedCount === 0) {
        message = `Emergency alert active on dashboard. Email notification status pending (${timedOutCount} timed out awaiting provider response). On-duty staff alerted via dashboard.`;
      } else if (acceptedCount === 0 && failedCount > 0 && timedOutCount === 0) {
        message = `Emergency alert active on dashboard. Email notification requests failed (${failedCount} failed). On-duty staff alerted via dashboard.`;
      } else {
        message = `Emergency alert active on dashboard. Email notification requests: ${parts.join(', ')}.`;
      }
    }

    res.status(201).json({
      success: true,
      message,
      data: emergency,
      notifications: {
        eligible_recipients: validRecipients.length,
        accepted: acceptedCount,
        failed: failedCount,
        timed_out: timedOutCount,
        skipped: skippedCount
      }
    });
  } catch (error) {
    console.error('Error triggering emergency:', error?.message || error);
    next(error);
  }
};

/**
 * @desc    Get active emergencies
 * @route   GET /api/emergency/active
 * @access  Private (All authenticated users)
 */
exports.getActiveEmergencies = async (req, res, next) => {
  try {
    const activeEmergency = await LiftEmergency.findOne({ status: 'active' })
      .populate('triggered_by', 'name email flat_no phone')
      .sort({ triggered_at: -1 });

    res.status(200).json({
      success: true,
      data: activeEmergency || null
    });
  } catch (error) {
    console.error('Error fetching active emergency:', error?.message || error);
    next(error);
  }
};

/**
 * @desc    Resolve an emergency
 * @route   PUT /api/emergency/:id/resolve
 * @access  Private (Manager, Admin, Watchman)
 */
exports.resolveEmergency = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const user = req.user;

    // Find the emergency
    const emergency = await LiftEmergency.findById(id)
      .populate('triggered_by', 'name email flat_no phone');

    if (!emergency) {
      return res.status(404).json({
        success: false,
        message: 'Emergency not found'
      });
    }

    if (emergency.status === 'resolved') {
      return res.status(400).json({
        success: false,
        message: 'This emergency has already been resolved'
      });
    }

    // Update emergency to resolved
    emergency.status = 'resolved';
    emergency.resolved_by = user._id;
    emergency.resolved_at = new Date();
    if (notes) {
      emergency.notes = emergency.notes 
        ? `${emergency.notes}\n\nResolution: ${notes}` 
        : `Resolution: ${notes}`;
    }

    await emergency.save();

    // Populate resolved_by
    await emergency.populate('resolved_by', 'name email flat_no');

    // Get active emergency staff to send resolution emails
    const resolutionRecipients = await User.find({
      is_active: true,
      role: { $in: ['manager', 'admin', 'watchman'] }
    }).select('name email');

    // Include the resident who triggered it, if their email is present
    if (emergency.triggered_by && emergency.triggered_by.email) {
      const trigEmail = String(emergency.triggered_by.email).trim().toLowerCase();
      if (!resolutionRecipients.some(r => String(r.email).trim().toLowerCase() === trigEmail)) {
        resolutionRecipients.push({
          email: trigEmail,
          name: emergency.triggered_by.name || 'Resident'
        });
      }
    }

    // Send resolution emails in background without blocking response
    const emailPromises = resolutionRecipients.map(recipient =>
      sendEmergencyResolved({
        email: recipient.email,
        name: recipient.name,
        resolved_by_name: user.name,
        resolved_by_flat: user.flat_no || (user.role === 'watchman' ? 'Security/Watchman' : 'Office'),
        resolved_at: emergency.resolved_at,
        triggered_by_name: emergency.triggered_by?.name || 'Resident',
        triggered_by_flat: emergency.triggered_by?.flat_no || emergency.flat_no,
        triggered_at: emergency.triggered_at
      }).catch(err => {
        console.error('Failed to send resolution email:', err?.message || 'Dispatch error');
        return null;
      })
    );

    Promise.all(emailPromises).then(results => {
      const sent = results.filter(r => r !== null).length;
      console.log(`Resolution emails sent to ${sent}/${resolutionRecipients.length} recipients`);
    });

    res.status(200).json({
      success: true,
      message: 'Emergency has been marked as resolved.',
      data: emergency
    });
  } catch (error) {
    console.error('Error resolving emergency:', error?.message || error);
    next(error);
  }
};

/**
 * @desc    Get emergency history
 * @route   GET /api/emergency/history
 * @access  Private (Manager, Admin only)
 */
exports.getEmergencyHistory = async (req, res, next) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const total = await LiftEmergency.countDocuments();

    const emergencies = await LiftEmergency.find()
      .populate('triggered_by', 'name email flat_no phone')
      .populate('resolved_by', 'name email flat_no')
      .sort({ triggered_at: -1 })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: emergencies,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit
      }
    });
  } catch (error) {
    console.error('Error fetching emergency history:', error?.message || error);
    next(error);
  }
};
