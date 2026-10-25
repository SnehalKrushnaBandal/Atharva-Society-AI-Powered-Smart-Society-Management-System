const { getFirebaseAdmin } = require('../config/firebase');
const DeviceToken = require('../models/DeviceToken');
const User = require('../models/User');

// Track recently notified emergency IDs to prevent duplicate push notifications for the same event
const notifiedEmergencySet = new Set();

/**
 * Send emergency SOS push notification to all active staff (managers, admins, watchmen)
 * @param {Object} data
 * @param {string} data.emergency_id
 * @param {string} data.flat_no
 * @param {string} [data.triggered_by_name]
 * @param {string} [data.notes]
 * @param {Date} [data.triggered_at]
 * @returns {Promise<{ success: boolean, sent: number, failed: number, skipped?: boolean }>}
 */
exports.sendEmergencyPushNotification = async (data) => {
  const { emergency_id, flat_no } = data;

  try {
    if (!emergency_id) {
      console.warn('[FCM] sendEmergencyPushNotification called without emergency_id');
      return { success: false, sent: 0, failed: 0, message: 'Missing emergency_id' };
    }

    const emergencyKey = String(emergency_id);
    if (notifiedEmergencySet.has(emergencyKey)) {
      console.log(`[FCM] Push notification for emergency ${emergencyKey} already dispatched. Skipping duplicate.`);
      return { success: true, sent: 0, failed: 0, skipped: true };
    }

    const admin = getFirebaseAdmin();
    if (!admin) {
      console.warn('[FCM] Firebase Admin is not configured. Push notifications skipped.');
      return { success: true, sent: 0, failed: 0, skipped: true };
    }

    // Find all active staff eligible for emergency alerts (managers, admins, watchmen)
    const activeStaff = await User.find({
      role: { $in: ['manager', 'admin', 'watchman'] },
      is_active: true
    }).select('_id role name email');

    console.log(`[FCM] Active staff lookup: found ${activeStaff.length} active staff member(s) eligible for alerts: ${activeStaff.map(s => `${s.name} [${s.role}]`).join(', ')}`);

    if (!activeStaff || activeStaff.length === 0) {
      console.warn('[FCM] No active staff accounts found for emergency push notifications.');
      return { success: true, sent: 0, failed: 0 };
    }

    const staffIds = activeStaff.map(u => u._id);
    const registeredTokens = await DeviceToken.find({ user: { $in: staffIds } }).populate('user', 'role name email');

    console.log(`[FCM] Device token lookup: found ${registeredTokens.length} registered device token(s) across ${activeStaff.length} active staff member(s).`);

    if (!registeredTokens || registeredTokens.length === 0) {
      console.warn(`[FCM] No registered device tokens found for active staff members. (Staff checked: ${activeStaff.map(s => s.name).join(', ')}). No push messages can be sent.`);
      return { success: true, sent: 0, failed: 0 };
    }

    // Mark as notified now that we have tokens to notify
    notifiedEmergencySet.add(emergencyKey);
    setTimeout(() => {
      notifiedEmergencySet.delete(emergencyKey);
    }, 30 * 60 * 1000);

    const messages = registeredTokens.map(dt => {
      const isWatchman = dt.user && dt.user.role === 'watchman';
      const targetUrl = isWatchman ? '/watchman/emergency' : '/emergency';
      const recipientName = dt.user?.name || 'Staff Member';

      console.log(`[FCM] Preparing push alert for ${recipientName} (${dt.user?.role || 'staff'}), device: ${dt.device_info || 'Unknown'}, targetUrl: ${targetUrl}`);

      return {
        token: dt.token,
        notification: {
          title: `🚨 EMERGENCY ALERT - Flat ${flat_no}`,
          body: `Lift emergency reported in Flat ${flat_no}. Immediate action required.`
        },
        data: {
          type: 'lift_emergency',
          emergency_id: emergencyKey,
          flat_no: String(flat_no || 'Unknown'),
          url: targetUrl,
          click_action: targetUrl
        },
        webpush: {
          fcmOptions: {
            link: targetUrl
          },
          notification: {
            title: `🚨 EMERGENCY ALERT - Flat ${flat_no}`,
            body: `Lift emergency reported in Flat ${flat_no}. Immediate action required.`,
            icon: '/favicon.ico',
            badge: '/favicon.ico',
            tag: `emergency-${emergencyKey}`,
            renotify: true,
            requireInteraction: true
          }
        }
      };
    });

    console.log(`[FCM] Sending ${messages.length} multicast push message(s) via Firebase Admin...`);
    const response = await admin.messaging().sendEach(messages);
    console.log(`[FCM] Push send result: ${response.successCount} succeeded, ${response.failureCount} failed.`);

    // Clean up stale or invalid tokens automatically
    const staleTokens = [];
    response.responses.forEach((res, idx) => {
      if (!res.success && res.error) {
        const code = res.error.code;
        const recipientUser = registeredTokens[idx].user?.name || 'Unknown';
        console.warn(`[FCM] Delivery failed for recipient "${recipientUser}": ${code} - ${res.error.message}`);
        if (
          code === 'messaging/invalid-registration-token' ||
          code === 'messaging/registration-token-not-registered'
        ) {
          staleTokens.push(registeredTokens[idx].token);
        }
      }
    });

    if (staleTokens.length > 0) {
      await DeviceToken.deleteMany({ token: { $in: staleTokens } }).catch(err => {
        console.error('[FCM] Failed to remove stale tokens:', err.message);
      });
      console.log(`[FCM] Cleaned up ${staleTokens.length} expired/unregistered FCM token(s).`);
    }

    return {
      success: true,
      sent: response.successCount,
      failed: response.failureCount
    };
  } catch (error) {
    console.error('[FCM] Error dispatching emergency push notification:', error.message);
    // Never propagate error to interrupt the SOS flow
    return {
      success: false,
      sent: 0,
      failed: 0,
      error: error.message
    };
  }
};
