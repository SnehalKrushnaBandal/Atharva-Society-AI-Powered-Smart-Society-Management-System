const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

// NOTE: POST /api/payment/webhook is mounted directly in server.js with express.raw()
// for correct raw-body signature verification. Do NOT add it here.

// Protected routes
router.use(authenticate);

// POST /api/payment/verify - Verify Razorpay payment after frontend callback
router.post('/verify', paymentController.verifyPayment);

// GET /api/payment/:paymentId - Get payment details
router.get('/:paymentId', paymentController.getPaymentDetails);

// GET /api/payment/status/:orderId - Get payment status from Razorpay
router.get('/status/:orderId', paymentController.getPaymentStatus);

module.exports = router;
