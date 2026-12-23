// routes/popup.routes.js
// Routes for Welcome Pop-ups (public read + admin management with POST fallbacks for WAF compatibility)

const express = require('express');
const router = express.Router();
const popupController = require('../controllers/popup.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');

// Public endpoint (no login required)
router.get('/public', asyncHandler(popupController.getPublicPopups.bind(popupController)));

// Admin-only endpoints
router.get('/', requireRole(ROLES.ADMIN), asyncHandler(popupController.getAllPopups.bind(popupController)));
router.post('/', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.createPopup.bind(popupController)));
router.post('/reorder', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.reorderPopups.bind(popupController)));
router.post('/:id', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.updatePopup.bind(popupController)));
router.post('/:id/update', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.updatePopup.bind(popupController)));
router.patch('/:id/toggle', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.togglePopup.bind(popupController)));
router.post('/:id/toggle', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(popupController.togglePopup.bind(popupController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(popupController.deletePopup.bind(popupController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(popupController.deletePopup.bind(popupController)));

module.exports = router;
