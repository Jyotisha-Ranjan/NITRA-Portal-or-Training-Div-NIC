// routes/settings.routes.js
// Portal settings routes mapping with input validation

const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settings.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { validateCmsSettings } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', asyncHandler(settingsController.getSettings.bind(settingsController)));
router.post('/', requireRole(ROLES.ADMIN), validateCmsSettings, asyncHandler(settingsController.updateSettings.bind(settingsController)));
router.post('/internship-popup', requireRole(ROLES.ADMIN), asyncHandler(settingsController.toggleInternshipPopup.bind(settingsController)));
router.patch('/internship-popup', requireRole(ROLES.ADMIN), asyncHandler(settingsController.toggleInternshipPopup.bind(settingsController)));
router.put('/internship-popup', requireRole(ROLES.ADMIN), asyncHandler(settingsController.toggleInternshipPopup.bind(settingsController)));

module.exports = router;
