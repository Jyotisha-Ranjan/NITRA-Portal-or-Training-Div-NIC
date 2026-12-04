// routes/intern.routes.js
// API routes for intern authentication, profile, daily attendance, and leave management

const express = require('express');
const router = express.Router();
const internController = require('../controllers/intern.controller');
const attendanceController = require('../controllers/attendance.controller');
const leaveController = require('../controllers/leave.controller');
const { requireAuth, requireRole, requireInternAuth, ROLES } = require('../middleware/auth.middleware');
const { loginLimiter, passwordRecoveryLimiter, passwordChangeLimiter } = require('../middleware/rateLimit.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

// Public endpoints (no auth required)
router.post('/login', loginLimiter, asyncHandler(internController.login.bind(internController)));
router.post('/forgot-password', passwordRecoveryLimiter, asyncHandler(internController.requestOTP.bind(internController)));
router.post('/reset-password', passwordRecoveryLimiter, asyncHandler(internController.resetPassword.bind(internController)));
router.post('/logout', asyncHandler(internController.logout.bind(internController)));

// Protected endpoints (intern auth required)
router.get('/profile', requireInternAuth, asyncHandler(internController.getProfile.bind(internController)));
router.post('/change-password', requireInternAuth, passwordChangeLimiter, asyncHandler(internController.changePassword.bind(internController)));

// Attendance endpoints (intern auth required)
router.post('/attendance/check-in', requireInternAuth, asyncHandler(attendanceController.checkIn.bind(attendanceController)));
router.post('/attendance/check-out', requireInternAuth, asyncHandler(attendanceController.checkOut.bind(attendanceController)));
router.get('/attendance', requireInternAuth, asyncHandler(attendanceController.getMyAttendance.bind(attendanceController)));
router.get('/attendance/summary', requireInternAuth, asyncHandler(attendanceController.getAttendanceSummary.bind(attendanceController)));

// Leave endpoints (intern auth required)
router.post('/leave', requireInternAuth, asyncHandler(leaveController.applyLeave.bind(leaveController)));
router.get('/leave', requireInternAuth, asyncHandler(leaveController.getMyLeaves.bind(leaveController)));
router.delete('/leave/:id', requireInternAuth, asyncHandler(leaveController.cancelLeave.bind(leaveController)));
router.post('/leave/:id/cancel', requireInternAuth, asyncHandler(leaveController.cancelLeave.bind(leaveController)));

// Mentor & Admin leave management endpoints
router.get('/leave/pending', requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER, ROLES.ADMIN]), asyncHandler(leaveController.getPendingLeaves.bind(leaveController)));
router.put('/leave/:id/approve', requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER, ROLES.ADMIN]), asyncHandler(leaveController.approveLeave.bind(leaveController)));
router.post('/leave/:id/approve', requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER, ROLES.ADMIN]), asyncHandler(leaveController.approveLeave.bind(leaveController)));
router.put('/leave/:id/reject', requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER, ROLES.ADMIN]), asyncHandler(leaveController.rejectLeave.bind(leaveController)));
router.post('/leave/:id/reject', requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER, ROLES.ADMIN]), asyncHandler(leaveController.rejectLeave.bind(leaveController)));

module.exports = router;
