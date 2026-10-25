const DeviceToken = require('../models/DeviceToken');
const { getFirebaseAdmin, getFirebaseInitError } = require('../config/firebase');

/**
 * Register or update FCM device token for authenticated user
 * POST /api/notifications/fcm-token
 */
exports.registerFcmToken = async (req, res) => {
  try {
    const { token, device_info } = req.body;

    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'A valid FCM token is required.'
      });
    }

    const trimmedToken = token.trim();
    const deviceInfo = device_info || req.headers['user-agent'] || 'Unknown Device';

    const savedToken = await DeviceToken.findOneAndUpdate(
      { token: trimmedToken },
      {
        user: req.user._id,
        device_info: deviceInfo,
        last_used_at: new Date()
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const maskedToken = trimmedToken.length > 12 ? `${trimmedToken.slice(0, 6)}...${trimmedToken.slice(-6)}` : '***';
    console.log(`[FCM] Token registered successfully for user "${req.user.name}" (${req.user.role}): ${maskedToken} on device "${deviceInfo}".`);

    return res.status(200).json({
      success: true,
      message: 'FCM device token registered successfully.',
      data: {
        id: savedToken._id,
        device_info: savedToken.device_info,
        updated_at: savedToken.updatedAt
      }
    });
  } catch (error) {
    console.error('Error in registerFcmToken:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to register device token.'
    });
  }
};

/**
 * Remove FCM device token for authenticated user
 * DELETE /api/notifications/fcm-token
 */
exports.removeFcmToken = async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Token is required to unregister device.'
      });
    }

    await DeviceToken.findOneAndDelete({
      token: token.trim(),
      user: req.user._id
    });

    return res.status(200).json({
      success: true,
      message: 'Device token removed successfully.'
    });
  } catch (error) {
    console.error('Error in removeFcmToken:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to remove device token.'
    });
  }
};

/**
 * Send a test push notification to the current user's registered devices
 * POST /api/notifications/test
 */
exports.testPushNotification = async (req, res) => {
  try {
    const admin = getFirebaseAdmin();
    if (!admin) {
      const initError = getFirebaseInitError();
      if (initError) {
        return res.status(500).json({
          success: false,
          message: `Failed to initialize Firebase Admin: ${initError}`
        });
      }
      return res.status(503).json({
        success: false,
        message: 'Firebase Admin credentials are not configured on the server.'
      });
    }

    const userTokens = await DeviceToken.find({ user: req.user._id });
    console.log(`[FCM] Test push requested by user "${req.user.name}" (${req.user.role}). Found ${userTokens?.length || 0} registered token(s).`);
    if (!userTokens || userTokens.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No registered device tokens found for this account. Please enable notifications in the browser first.'
      });
    }

    const isWatchman = req.user.role === 'watchman';
    const targetUrl = isWatchman ? '/watchman/emergency' : '/emergency';

    const messages = userTokens.map(dt => ({
      token: dt.token,
      notification: {
        title: '🔔 Atharva Society - Test Notification',
        body: 'FCM push notifications are configured and working properly on this device!'
      },
      data: {
        type: 'test_notification',
        url: targetUrl,
        click_action: targetUrl
      },
      webpush: {
        fcmOptions: {
          link: targetUrl
        },
        notification: {
          title: '🔔 Atharva Society - Test Notification',
          body: 'FCM push notifications are configured and working properly on this device!',
          icon: '/favicon.ico',
          badge: '/favicon.ico'
        }
      }
    }));

    const response = await admin.messaging().sendEach(messages);

    return res.status(200).json({
      success: true,
      message: `Test push sent: ${response.successCount} succeeded, ${response.failureCount} failed.`,
      sent: response.successCount,
      failed: response.failureCount
    });
  } catch (error) {
    console.error('Error sending test push notification:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to send test push notification.'
    });
  }
};
