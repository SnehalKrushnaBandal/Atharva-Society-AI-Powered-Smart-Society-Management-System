const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { authenticate } = require('../middleware/auth.middleware');

// All notification routes require authentication
router.use(authenticate);

// Token management
router.post('/fcm-token', notificationController.registerFcmToken);
router.delete('/fcm-token', notificationController.removeFcmToken);

// Safe testing endpoint (does not trigger emergency broadcast)
router.post('/test', notificationController.testPushNotification);

module.exports = router;
