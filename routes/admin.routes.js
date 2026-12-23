// routes/admin.routes.js
// Admin domain endpoints including bulk mentor operations and dashboard telemetry

const express = require('express');
const router = express.Router();
const multer = require('multer');
const adminController = require('../controllers/admin.controller');
const systemController = require('../controllers/system.controller');
const { asyncHandler } = require('../middleware/error.middleware');

const applicationController = require('../controllers/application.controller');
const upload = multer({ storage: multer.memoryStorage() });

const { sanitizeBody } = require('../middleware/validate.middleware');
const { validateApplicationId, validateInternshipStatusUpdate } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

// Fast Aggregated Dashboard Statistics
router.get('/dashboard-stats', asyncHandler(systemController.getDashboardStats.bind(systemController)));

// Mentor and Admin Review Operations
router.post('/mentors/bulk-import', requireRole(ROLES.ADMIN), upload.single('file'), asyncHandler(adminController.bulkImportMentors.bind(adminController)));
router.get('/mentors/reviews', requireRole(ROLES.ADMIN), asyncHandler(adminController.getMentorReviews.bind(adminController)));
router.post('/mentors/reviews/clear-exact-duplicates', requireRole(ROLES.ADMIN), asyncHandler(adminController.clearExactDuplicateReviews.bind(adminController)));
router.post('/mentors/reviews/:id/resolve', requireRole(ROLES.ADMIN), asyncHandler(adminController.resolveMentorReview.bind(adminController)));
router.delete('/mentors/reviews/:id', requireRole(ROLES.ADMIN), asyncHandler(adminController.deleteMentorReview.bind(adminController)));
router.post('/mentors/reviews/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(adminController.deleteMentorReview.bind(adminController)));
router.post('/mentors', requireRole(ROLES.ADMIN), asyncHandler(adminController.addMentor.bind(adminController)));
router.post('/mentors/:id', requireRole(ROLES.ADMIN), asyncHandler(adminController.updateMentor.bind(adminController)));
router.post('/mentors/:id/update', requireRole(ROLES.ADMIN), asyncHandler(adminController.updateMentor.bind(adminController)));
router.delete('/mentors/:id', requireRole(ROLES.ADMIN), asyncHandler(adminController.deleteMentor.bind(adminController)));
router.post('/mentors/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(adminController.deleteMentor.bind(adminController)));
router.post('/mentors/:id/reset-password', requireRole(ROLES.ADMIN), asyncHandler(adminController.resetMentorPassword.bind(adminController)));

// Internships & Evaluation Operations
router.get('/internships/summary/export-pdf', requireRole(ROLES.ADMIN), asyncHandler(applicationController.exportSummaryPdf.bind(applicationController)));
router.get('/internships/summary/export', requireRole(ROLES.ADMIN), asyncHandler(applicationController.exportSummary.bind(applicationController)));
router.get('/internships/summary', requireRole(ROLES.ADMIN), asyncHandler(applicationController.getSummary.bind(applicationController)));
router.post('/internships/application-switch', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(applicationController.setApplicationSwitch.bind(applicationController)));
router.post('/internships/:id/status', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, sanitizeBody, validateInternshipStatusUpdate, asyncHandler(applicationController.updateStatus.bind(applicationController)));
router.get('/internships/:id/evaluation-summary', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(applicationController.getEvaluationSummary.bind(applicationController)));
router.get('/interns/:id/certificate', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(applicationController.getCertificateDetails.bind(applicationController)));
router.get('/internships/:id/certificate', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(applicationController.getCertificateDetails.bind(applicationController)));

// Certificate Generation
router.post('/certificates/generate', requireRole(ROLES.ADMIN), asyncHandler(applicationController.generateCertificate.bind(applicationController)));
router.post('/certificates/save', requireRole(ROLES.ADMIN), asyncHandler(applicationController.saveCertificate.bind(applicationController)));

module.exports = router;
