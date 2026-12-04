// routes/email.routes.js
// Routes for administrative email tests and notifications

const express = require('express');
const router = express.Router();
const emailController = require('../controllers/email.controller');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { emailTestLimiter } = require('../middleware/rateLimit.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

router.post('/test', requireRole(ROLES.ADMIN), emailTestLimiter, asyncHandler(emailController.testEmail.bind(emailController)));
router.post('/extend-internship', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), asyncHandler(emailController.extendInternship.bind(emailController)));

module.exports = router;

