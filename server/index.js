import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB, getDBStatus } from './config/db.js';
import collegeRoutes from './routes/collegeRoutes.js';
import authRoutes from './routes/authRoutes.js';
import recommendationRoutes from './routes/recommendationRoutes.js';
import scholarshipRoutes from './routes/scholarshipRoutes.js';
import calendarRoutes from './routes/calendarRoutes.js';
import { createRateLimiter } from './middleware/rateLimitMiddleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const HOST = '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

// Hide Express signature & apply core HTTP security headers
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Configure allowed CORS origins from CLIENT_URL (supports comma-separated list)
const configuredOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const defaultDevOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173'
];

const allowedOrigins = new Set([...defaultDevOrigins, ...configuredOrigins]);

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser tools (curl, health monitors)
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (allowedOrigins.has(cleanOrigin)) return true;
  // Allow Vercel preview/production deployments belonging to collegepath/college-path
  if (/^https:\/\/college-?path[a-z0-9-]*\.vercel\.app$/i.test(cleanOrigin)) return true;
  // In non-production allow any localhost port
  if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(cleanOrigin)) {
    return true;
  }
  return false;
}

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }
    const err = new Error('CORS policy: Origin not allowed');
    err.status = 403;
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept']
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// JSON Body Parser with safe limit
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Global rate limit for recommendation & general API traffic
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 300,
  message: 'API rate limit exceeded. Please try again shortly.'
});

// Health Check Endpoint (Required by Render & Uptime Monitors — never exposes credentials)
app.get('/api/health', (_req, res) => {
  const db = getDBStatus();
  res.status(200).json({
    status: 'success',
    message: 'CollegePath backend is running',
    database: {
      driver: db.driver,
      readyState: db.readyState,
      connected: db.connected
    }
  });
});

// Root endpoint for simple ping
app.get('/', (_req, res) => {
  res.status(200).json({
    status: 'online',
    platform: 'CollegePath Backend API',
    healthCheck: '/api/health',
    statusEndpoint: '/api/status'
  });
});

// System Diagnostics & DB Status Endpoint (sanitized)
app.get('/api/status', (_req, res) => {
  res.status(200).json({
    status: 'online',
    platform: 'CollegePath API',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
    db: getDBStatus()
  });
});

// Mount Application Routes
app.use('/api/colleges', collegeRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/recommendations', apiLimiter, recommendationRoutes);
app.use('/api/scholarships', scholarshipRoutes);
app.use('/api/calendar', calendarRoutes);

// Catch-all 404 for undefined routes
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint ${req.originalUrl} not found. Health check is at /api/health`
  });
});

// Global Error Handler (never leaks stack traces in production)
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON request body'
    });
  }

  const statusCode = err.status || err.statusCode || 500;
  if (!isProduction) {
    console.error('[API Error]:', err.stack || err.message || err);
  } else {
    console.error('[API Error]:', err.message || 'Internal Server Error');
  }

  return res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && isProduction
      ? 'Internal Server Error'
      : (err.message || 'Internal Server Error')
  });
});

// Connect to Database & Start Server
connectDB()
  .then(() => {
    app.listen(PORT, HOST, () => {
      console.log('=======================================================');
      console.log(`🎓 CollegePath Backend API running on http://${HOST}:${PORT}`);
      console.log(`📍 Database Mode: ${getDBStatus().driver}`);
      console.log(`🏥 Health Check: http://${HOST}:${PORT}/api/health`);
      console.log('=======================================================');
    });
  })
  .catch((err) => {
    console.error('[Fatal Startup Error]:', err.message);
    // Start HTTP server so /api/health remains inspectable rather than silent crash
    app.listen(PORT, HOST, () => {
      console.log(`🎓 Server listening on ${PORT} (Database status: ${getDBStatus().readyState})`);
    });
  });

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]:', reason?.message || reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]:', err?.message || err);
});

export default app;
