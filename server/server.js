const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: '.env.local' });

// Import routes
const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const maintenanceRoutes = require('./routes/maintenance.routes');
const paymentRoutes = require('./routes/payment.routes');
const emergencyRoutes = require('./routes/emergency.routes');
const complaintRoutes = require('./routes/complaint.routes');
const gatelogRoutes = require('./routes/gatelog.routes');
const assetRoutes = require('./routes/asset.routes');
const serviceRoutes = require('./routes/service.routes');
const noticeRoutes = require('./routes/notice.routes');
const eventRoutes = require('./routes/event.routes');
const aiRoutes = require('./routes/ai.routes');
const notificationRoutes = require('./routes/notification.routes');

// Import cron jobs
const initCronJobs = require('./jobs');

// Import database connection
const connectDB = require('./config/db');

// Initialize express app
const app = express();

// Connect to MongoDB
connectDB();

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
// Build list of allowed origins from configuration and local development addresses
const configuredClientUrls = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map(url => url.trim().replace(/\/$/, ''))
  .filter(Boolean);

const defaultOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://192.168.43.56:3000'
];

const allowedOrigins = new Set([...defaultOrigins, ...configuredClientUrls]);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    if (process.env.NODE_ENV === 'development') {
      // Allow any Cloudflare Quick Tunnel so login works after tunnel restarts
      // without needing to update CLIENT_URL or restart the server.
      const isCloudflareTunnel = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin);
      if (isCloudflareTunnel) return callback(null, true);
      // Allow any LAN IP on port 3000
      const isLanOrigin = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):3000$/.test(origin);
      if (isLanOrigin) return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept']
}));
app.use(morgan('dev')); // Logging

// Razorpay webhook must receive the raw body buffer for signature verification.
// Register it BEFORE express.json() parses all other routes.
const paymentController = require('./controllers/payment.controller');
app.post(
  '/api/payment/webhook',
  express.raw({ type: 'application/json' }),
  paymentController.handleWebhook
);
app.use(express.json({ limit: '10mb' })); // Parse JSON bodies
app.use(express.urlencoded({ extended: true })); // Parse URL-encoded bodies
app.use(cookieParser()); // Parse cookies

// Health check route
app.get('/api/health', (req, res) => {
  res.status(200).json({ 
    status: 'ok', 
    message: 'Atharva Society Management API is running',
    timestamp: new Date().toISOString()
  });
});

// Landing page route
app.get('/', (req, res) => {
  const htmlPath = path.join(__dirname, 'templates', 'landing.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  
  // Replace placeholder with actual client URL
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:3000';
  html = html.replace(/\{\{CLIENT_URL\}\}/g, clientUrl);
  
  res.type('html').send(html);
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/gatelog', gatelogRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/notifications', notificationRoutes);

// 404 handler
app.use((req, res, next) => {
  res.status(404).json({ 
    success: false, 
    message: 'Route not found' 
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';
  
  res.status(statusCode).json({
    success: false,
    message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start server
const PORT = process.env.PORT || 4000;

const HOST = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
  
  // Initialize cron jobs
  initCronJobs();
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
  // Don't exit in development
  if (process.env.NODE_ENV === 'production') {
    process.exit(1);
  }
});

module.exports = app;
