// routes/auth.routes.js
// Authentication routes mapping with strict input validation, separated rate limits, and RBAC

const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const {
    loginLimiter,
    passwordRecoveryLimiter,
    passwordChangeLimiter,
    captchaLimiter,
    authLimiter
} = require('../middleware/rateLimit.middleware');
const { validateAdminLogin, validateChangePassword } = require('../middleware/validation');
const { requireAuth, requireRole, ROLES } = require('../middleware/auth.middleware');

// Public CAPTCHA Challenge Generator
router.get('/captcha', captchaLimiter, asyncHandler(authController.getCaptcha.bind(authController)));

// Authentication & Session Endpoints
router.post('/login', loginLimiter, validateAdminLogin, asyncHandler(authController.login.bind(authController)));
router.get('/me', requireAuth, asyncHandler(authController.getMe.bind(authController)));
router.post('/logout', asyncHandler(authController.logout.bind(authController)));

// Unified 3-Step Password Recovery
router.post('/forgot-password', passwordRecoveryLimiter, asyncHandler(authController.forgotPassword.bind(authController)));
router.post('/verify-otp', passwordRecoveryLimiter, asyncHandler(authController.verifyOtp.bind(authController)));
router.post('/reset-password', passwordRecoveryLimiter, asyncHandler(authController.resetPassword.bind(authController)));

// Authenticated Password Change
router.post('/change-password', passwordChangeLimiter, validateChangePassword, asyncHandler(authController.changePassword.bind(authController)));

// Profile Management
router.put('/profile', requireAuth, asyncHandler(authController.updateProfile.bind(authController)));
router.post('/profile', requireAuth, asyncHandler(authController.updateProfile.bind(authController)));

// Administrator Security Question Endpoints
router.post('/security-question', requireRole(ROLES.ADMIN), asyncHandler(authController.setSecurityQuestion.bind(authController)));
router.get('/security-question/:username', asyncHandler(authController.getSecurityQuestion.bind(authController)));
router.delete('/security-question/:username/:questionId', requireRole(ROLES.ADMIN), asyncHandler(authController.deleteSecurityQuestion.bind(authController)));
router.post('/security-question/:username/:questionId/delete', requireRole(ROLES.ADMIN), asyncHandler(authController.deleteSecurityQuestion.bind(authController)));
router.post('/reset-by-security-question', passwordRecoveryLimiter, asyncHandler(authController.resetBySecurityQuestion.bind(authController)));

module.exports = router;
