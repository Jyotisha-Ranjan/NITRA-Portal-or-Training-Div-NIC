// routes/notification.routes.js
// Announcement ticker alerts routes mapping with rich text XSS sanitization

const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { validateCmsAlert } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', asyncHandler(notificationController.getAll.bind(notificationController)));
router.post('/', requireRole(ROLES.ADMIN), validateCmsAlert, asyncHandler(notificationController.create.bind(notificationController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(notificationController.delete.bind(notificationController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(notificationController.delete.bind(notificationController)));

module.exports = router;
