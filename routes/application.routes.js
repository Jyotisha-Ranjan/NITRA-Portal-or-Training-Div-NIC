// routes/application.routes.js
// Internship applications routes mapping with Resume and ID Proof multer uploads, tracking endpoint, and input validation

const express = require('express');
const router = express.Router();
const applicationController = require('../controllers/application.controller');
const { uploadInternshipFiles, uploadEvaluationFile } = require('../middleware/upload.middleware');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const {
    validateInternshipApplication,
    validateInternshipStatusUpdate,
    validateApplicationId
} = require('../middleware/validation');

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
router.put('/:id', validateApplicationId, uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.updateApplication.bind(applicationController)));
router.post('/:id/update', validateApplicationId, uploadInternshipFiles, sanitizeBody, validateInternshipApplication, asyncHandler(applicationController.updateApplication.bind(applicationController)));
router.put('/:id/status', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, sanitizeBody, validateInternshipStatusUpdate, asyncHandler(applicationController.updateStatus.bind(applicationController)));
router.post('/:id/status', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, sanitizeBody, validateInternshipStatusUpdate, asyncHandler(applicationController.updateStatus.bind(applicationController)));
router.post('/:id/evaluations', requireRole([ROLES.ADMIN, ROLES.MENTOR]), validateApplicationId, uploadEvaluationFile, sanitizeBody, asyncHandler(applicationController.addEvaluation.bind(applicationController)));
router.put('/:id/dates', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), validateApplicationId, asyncHandler(applicationController.updateDates.bind(applicationController)));
router.post('/:id/dates', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), validateApplicationId, asyncHandler(applicationController.updateDates.bind(applicationController)));
router.post('/:id/extend', requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]), validateApplicationId, asyncHandler(applicationController.extendInternship.bind(applicationController)));
router.delete('/:id', requireRole(ROLES.ADMIN), validateApplicationId, asyncHandler(applicationController.deleteApplication.bind(applicationController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), validateApplicationId, asyncHandler(applicationController.deleteApplication.bind(applicationController)));

module.exports = router;
