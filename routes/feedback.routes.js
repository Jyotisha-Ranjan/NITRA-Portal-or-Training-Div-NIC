// routes/feedback.routes.js
// Public feedback desk & CMS moderation routes mapping

const express = require('express');
const router = express.Router();
const feedbackController = require('../controllers/feedback.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { validateFeedbackSubmission } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', asyncHandler(feedbackController.getAll.bind(feedbackController)));
router.post('/', validateFeedbackSubmission, sanitizeBody, asyncHandler(feedbackController.create.bind(feedbackController)));
router.post('/toggle', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(feedbackController.toggleStatus.bind(feedbackController)));
router.post('/:id/toggle', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(feedbackController.toggleStatus.bind(feedbackController)));
router.post('/delete', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(feedbackController.delete.bind(feedbackController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(feedbackController.delete.bind(feedbackController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(feedbackController.delete.bind(feedbackController)));

module.exports = router;
