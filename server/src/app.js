import express from 'express';
import cors from 'cors';
import authRoutes from './routes/authRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import settingRoutes from './routes/settingRoutes.js';
import uploadRoutes, { uploadsDir } from './routes/uploadRoutes.js';
import { requireAuth } from './middleware/auth.js';
import ocrRoutes from './routes/ocrRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import rateRoutes from './routes/rateMasterRoutes.js';
import mlRoutes from './routes/mlRoutes.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Serve uploaded slip images publicly before requireAuth so browser <img> tags load without Bearer headers
app.use('/api/uploads', express.static(uploadsDir));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/uploads', requireAuth, uploadRoutes);
app.use('/api/ocr', requireAuth, ocrRoutes);
app.use('/api/orders', requireAuth, orderRoutes);
app.use('/api/vendors', requireAuth, vendorRoutes);
app.use('/api/settings', requireAuth, settingRoutes);
app.use('/api/activity', requireAuth, activityRoutes);
app.use('/api/rates', requireAuth, rateRoutes);
app.use('/api/ml', requireAuth, mlRoutes);

app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  return res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
  });
});

export default app;