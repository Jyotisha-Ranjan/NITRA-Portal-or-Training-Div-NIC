// routes/system.routes.js
// System administrative operations (Backup & Restore, Health & Dashboard Stats)

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const config = require('../config/app.config');
const systemController = require('../controllers/system.controller');
const { asyncHandler } = require('../middleware/error.middleware');

const { requireRole, ROLES } = require('../middleware/auth.middleware');

const upload = multer({
    dest: config.UPLOAD_DIR,
    limits: { fileSize: 50 * 1024 * 1024 } // Max 50MB backup file
});

router.get('/dashboard-stats', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), asyncHandler(systemController.getDashboardStats.bind(systemController)));
router.get('/uptime', asyncHandler(systemController.getUptime.bind(systemController)));
router.get('/health-metrics', asyncHandler(systemController.getHealthMetrics.bind(systemController)));
router.get('/status', asyncHandler(systemController.getHealthMetrics.bind(systemController)));
router.get('/backup', requireRole(ROLES.ADMIN), asyncHandler(systemController.backup.bind(systemController)));
router.post('/restore', requireRole(ROLES.ADMIN), upload.single('backup'), asyncHandler(systemController.restore.bind(systemController)));

module.exports = router;
