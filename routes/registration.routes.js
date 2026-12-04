// routes/registration.routes.js
// Routes for programme registrations (training, bootcamps, inhouse, events)

const express = require('express');
const router = express.Router();
const registrationController = require('../controllers/registration.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { generalLimiter } = require('../middleware/rateLimit.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');

// Public registration endpoint
router.post('/:type/:id', generalLimiter, sanitizeBody, asyncHandler(registrationController.register.bind(registrationController)));

// Admin-only list and export data retrieval
router.get('/:type/:id', requireRole(ROLES.ADMIN), asyncHandler(registrationController.getRegistrations.bind(registrationController)));

module.exports = router;

