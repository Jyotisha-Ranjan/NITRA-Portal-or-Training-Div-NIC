// routes/application.routes.js
// Internship applications routes mapping with Resume and ID Proof multer uploads, tracking endpoint, and input validation

const express = require('express');
const router = express.Router();
const applicationController = require('../controllers/application.controller');
const { uploadInternshipFiles, uploadEvaluationFile } = require('../middleware/upload.middleware');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { duplicateCheckLimiter, editVerifyLimiter } = require('../middleware/rateLimit.middleware');
const {
    validateInternshipApplication,
    validateInternshipStatusUpdate,
    validateApplicationId
} = require('../middleware/validation');

// Single source of truth for application window status (public)
router.get('/application-status', asyncHandler(applicationController.getApplicationStatus.bind(applicationController)));

// Duplicate application check (public, strictly rate-limited)
router.post('/check-duplicate', duplicateCheckLimiter, sanitizeBody, asyncHandler(applicationController.checkDuplicate.bind(applicationController)));

// Edit access verification & token-protected applicant edit flow
router.post('/verify-edit-access', editVerifyLimiter, sanitizeBody, asyncHandler(applicationController.verifyEditAccess.bind(applicationController)));
router.get('/application/:id', validateApplicationId, asyncHandler(applicationController.getApplicationForEdit.bind(applicationController)));
router.post('/application/:id', validateApplicationId, uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.updateApplicationWithToken.bind(applicationController)));

// Public tracking endpoint (Stripped PII & Masked Name)
router.get('/:id/track', validateApplicationId, asyncHandler(applicationController.getTracking.bind(applicationController)));

// Administrative & Mentor endpoints
router.get('/', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(applicationController.getAll.bind(applicationController)));
router.get('/:id', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, asyncHandler(applicationController.getById.bind(applicationController)));
router.get('/:id/evaluation-summary', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, asyncHandler(applicationController.getEvaluationSummary.bind(applicationController)));
router.get('/:id/certificate', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, asyncHandler(applicationController.getCertificateDetails.bind(applicationController)));

// Public submission
router.post('/', uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.create.bind(applicationController)));

// Correction/edit, status update and evaluations
router.post('/:id', validateApplicationId, uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.updateApplication.bind(applicationController)));
router.post('/:id/update', validateApplicationId, uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.updateApplication.bind(applicationController)));
router.post('/:id/status', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, sanitizeBody, validateInternshipStatusUpdate, asyncHandler(applicationController.updateStatus.bind(applicationController)));
router.post('/:id/evaluations', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, uploadEvaluationFile, sanitizeBody, asyncHandler(applicationController.addEvaluation.bind(applicationController)));
router.post('/:id/dates', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), validateApplicationId, asyncHandler(applicationController.updateDates.bind(applicationController)));
router.post('/:id/extend', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), validateApplicationId, asyncHandler(applicationController.extendInternship.bind(applicationController)));
router.delete('/:id', requireRole(ROLES.ADMIN), validateApplicationId, asyncHandler(applicationController.deleteApplication.bind(applicationController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), validateApplicationId, asyncHandler(applicationController.deleteApplication.bind(applicationController)));

module.exports = router;
