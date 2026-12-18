import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import authRoutes from './routes/authRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import newsletterRoutes from './routes/newsletterRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import locationRoutes from './routes/locationRoutes.js';
import assistantRoutes from './routes/assistantRoutes.js';
import relovedRoutes from './routes/relovedRoutes.js';
import { getExternalAiProviderStatus } from './services/aiAssistantService.js';
import { pool } from './config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Comprehensive CORS & Preflight to prevent any "Failed to fetch"
app.use(cors({
  origin: true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Basic Security Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api/auth/profile-photo', express.json({ limit: '8mb' }));
app.use('/api/reloved/listings/upload-image', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));

// Static Public & Dist Assets (Dist first for compiled bundles)
const clientDistPath = path.resolve(__dirname, '../../client/dist');
const clientPublicPath = path.resolve(__dirname, '../../client/public');

if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
}

if (fs.existsSync(clientPublicPath)) {
  app.use(express.static(clientPublicPath));
}

// Health & Info Endpoint
app.get('/api/health', async (req, res) => {
  let dbConnected = false;
  try {
    const dbTest = await pool.query('SELECT 1');
    if (dbTest && dbTest.rows) {
      dbConnected = true;
    }
  } catch {
    dbConnected = false;
  }

  const keyId = process.env.RAZORPAY_KEY_ID || '';

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: {
      provider: 'Supabase PostgreSQL',
      configured: Boolean(process.env.PG_HOST && process.env.PG_PASSWORD),
      connected: dbConnected,
      mode: dbConnected ? 'live_supabase_postgresql' : 'in_memory_fallback'
    },
    auth: {
      provider: 'JWT + Supabase PostgreSQL',
      ready: true
    },
    paymentGateway: {
      provider: 'Razorpay',
      ready: Boolean(keyId && process.env.RAZORPAY_KEY_SECRET),
      mode: keyId.startsWith('rzp_test_') ? 'test_sandbox' : (keyId ? 'live' : 'unconfigured')
    },
    assistant: {
      provider: getExternalAiProviderStatus().provider,
      externalLlmConfigured: getExternalAiProviderStatus().configured
    }
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/newsletter', newsletterRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/reloved', relovedRoutes);

// SPA fallback for HTML5 routing
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, message: `API route not found: ${req.originalUrl}` });
  }

  const indexPath = path.join(clientDistPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  next();
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

export default app;
