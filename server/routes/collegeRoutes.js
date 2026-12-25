import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import {
  getColleges,
  getCollegesMeta,
  getCollegeBySlug,
  compareColleges,
  createCollege,
  updateCollege,
  verifyCollege,
  getAdminStats,
  getImportHistory,
  exportColleges,
  deleteCollege,
  resetColleges
} from '../controllers/collegeController.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimitMiddleware.js';
import { runImport, previewImport } from '../import/importPipeline.js';

const router = express.Router();

const adminWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
  message: 'Too many admin write requests. Please pause briefly.'
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ------------------------------------------------------------
// Multer configuration for admin import uploads
// ------------------------------------------------------------
const ALLOWED_EXTENSIONS = ['.csv', '.json'];
const ALLOWED_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/json',
  'text/json',
  'application/octet-stream'
]);
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
export const UPLOAD_TMP_DIR = path.join(os.tmpdir(), 'collegepath-uploads');

const upload = multer({
  dest: UPLOAD_TMP_DIR,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const original = file.originalname || '';
    if (original.includes('\0')) {
      return cb(new Error('Invalid filename'));
    }

    const ext = path.extname(original).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new Error('Only .csv and .json files are allowed'));
    }

    const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
      return cb(new Error(`Unsupported file MIME type: ${mime}`));
    }

    cb(null, true);
  }
});

async function cleanupFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  } catch {
    /* ignore cleanup errors */
  }
}

function handleImportError(err, tmpPath, res) {
  const rawMsg = err?.message || 'Import failed';
  const safeMsg = tmpPath ? rawMsg.replaceAll(tmpPath, 'uploaded file') : rawMsg;
  const isClientError =
    safeMsg.startsWith('Invalid JSON') ||
    safeMsg.startsWith('Invalid CSV') ||
    safeMsg.startsWith('Unsupported file type');

  return res.status(isClientError ? 400 : 500).json({
    success: false,
    message: isClientError ? safeMsg : 'Failed to process import file'
  });
}

// ------------------------------------------------------------
// Public Routes
// ------------------------------------------------------------
router.get('/', getColleges);
router.get('/meta', getCollegesMeta);
router.post('/compare', compareColleges);

// ------------------------------------------------------------
// Admin Routes (must be declared BEFORE /:slug param routes)
// ------------------------------------------------------------
router.get('/admin/stats', protect, adminOnly, getAdminStats);
router.get('/admin/imports', protect, adminOnly, getImportHistory);
router.get('/admin/export', protect, adminOnly, exportColleges);

router.post(
  '/admin/import/preview',
  protect,
  adminOnly,
  upload.single('file'),
  async (req, res) => {
    const tmpPath = req.file?.path;
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'No file uploaded. Send a CSV or JSON file in the "file" field.'
        });
      }
      if (req.file.size === 0) {
        return res.status(400).json({ success: false, message: 'Uploaded file is empty.' });
      }

      const originalName = path.basename(req.file.originalname);
      const stats = await previewImport(tmpPath, originalName);

      return res.json({
        success: true,
        message: 'Preview completed (no changes saved)',
        stats
      });
    } catch (err) {
      return handleImportError(err, tmpPath, res);
    } finally {
      await cleanupFile(tmpPath);
    }
  }
);

router.post(
  '/admin/import',
  protect,
  adminOnly,
  adminWriteLimiter,
  upload.single('file'),
  async (req, res) => {
    const tmpPath = req.file?.path;
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'No file uploaded. Send a CSV or JSON file in the "file" field.'
        });
      }

      if (req.file.size === 0) {
        return res.status(400).json({
          success: false,
          message: 'Uploaded file is empty.'
        });
      }

      const originalName = path.basename(req.file.originalname);
      const stats = await runImport(tmpPath, originalName, {
        saveHistory: true,
        uploadedBy: req.user?.email || 'admin'
      });

      return res.json({
        success: true,
        message: 'Import completed',
        stats: {
          imported: stats.imported,
          updated: stats.updated,
          skipped: stats.skipped,
          failed: stats.failed,
          needsReview: stats.needsReview,
          failedRecords: stats.failedRecords,
          skippedRecords: stats.skippedRecords,
          warnings: stats.warnings
        }
      });
    } catch (err) {
      return handleImportError(err, tmpPath, res);
    } finally {
      await cleanupFile(tmpPath);
    }
  }
);

router.get('/admin/import-template', protect, adminOnly, (_req, res) => {
  const templatePath = path.resolve(__dirname, '../templates/college_import_template.csv');
  if (!fs.existsSync(templatePath)) {
    return res.status(404).json({ success: false, message: 'Template file not found' });
  }
  return res.download(templatePath, 'college_import_template.csv');
});

router.patch('/admin/:slug/verify', protect, adminOnly, adminWriteLimiter, verifyCollege);
router.post('/admin/reset', protect, adminOnly, adminWriteLimiter, resetColleges);

// Slug-based routes MUST come last
router.get('/:slug', getCollegeBySlug);
router.post('/', protect, adminOnly, adminWriteLimiter, createCollege);
router.put('/:slug', protect, adminOnly, adminWriteLimiter, updateCollege);
router.delete('/:slug', protect, adminOnly, adminWriteLimiter, deleteCollege);

// Multer & upload validation error handler
router.use((err, req, res, next) => {
  if (req.file?.path) {
    cleanupFile(req.file.path);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024} MB.`
      });
    }
    return res.status(400).json({ success: false, message: err.message });
  }

  if (
    err?.message === 'Only .csv and .json files are allowed' ||
    err?.message === 'Invalid filename' ||
    err?.message?.startsWith('Unsupported file MIME type')
  ) {
    return res.status(400).json({ success: false, message: err.message });
  }

  return next(err);
});

export default router;
