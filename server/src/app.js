import express from 'express';
import cors from 'cors';

import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import settingRoutes from './routes/settingRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import { requireAuth } from './middleware/auth.js';
import ocrRoutes from './routes/ocrRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import rateRoutes from './routes/rateMasterRoutes.js';
import mlRoutes from './routes/mlRoutes.js';
import dispatchRoutes from './routes/dispatchRoutes.js';

const app = express();

app.set('trust proxy', 1);

const allowedOrigins = new Set([
  'http://localhost',
  'https://localhost',
  'http://localhost:5173',
  'http://localhost:4173',
  'capacitor://localhost',
  'ionic://localhost',
  ...(process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.has(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
          origin
        )
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-user-role',
      'X-User-Role',
      'x-ocr-provider',
      'X-OCR-Provider',
    ],
  })
);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);

// Protected routes
app.use('/api/uploads', requireAuth, uploadRoutes);
app.use('/api/ocr', requireAuth, ocrRoutes);
app.use('/api/orders', requireAuth, orderRoutes);
app.use('/api/vendors', requireAuth, vendorRoutes);
app.use('/api/settings', requireAuth, settingRoutes);
app.use('/api/activity', requireAuth, activityRoutes);
app.use('/api/rates', requireAuth, rateRoutes);
app.use('/api/ml', requireAuth, mlRoutes);
app.use('/api/dispatch', requireAuth, dispatchRoutes);

app.use((req, res) => {
  res.status(404).json({
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use((err, req, res, next) => {
  console.error(err);

  if (res.headersSent) return next(err);

  return res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
  });
});

export default app;