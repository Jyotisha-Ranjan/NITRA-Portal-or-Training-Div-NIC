// routes/emailTemplate.routes.js
// Routes for Email Config formats, attachments, method assignment, preview and test send

const express = require('express');
const router = express.Router();
const emailTemplateController = require('../controllers/emailTemplate.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { uploadEmailAttachments } = require('../middleware/upload.middleware');
const { emailTestLimiter } = require('../middleware/rateLimit.middleware');

// All routes require Admin role
router.use(requireRole(ROLES.ADMIN));

router.get('/', asyncHandler(emailTemplateController.listTemplates.bind(emailTemplateController)));
router.get('/methods', asyncHandler(emailTemplateController.getMethods.bind(emailTemplateController)));
router.get('/:id', asyncHandler(emailTemplateController.getTemplate.bind(emailTemplateController)));
router.post('/', uploadEmailAttachments, asyncHandler(emailTemplateController.createTemplate.bind(emailTemplateController)));
router.put('/:id', uploadEmailAttachments, asyncHandler(emailTemplateController.updateTemplate.bind(emailTemplateController)));
router.post('/:id/update', uploadEmailAttachments, asyncHandler(emailTemplateController.updateTemplate.bind(emailTemplateController)));
router.delete('/:id', asyncHandler(emailTemplateController.deleteTemplate.bind(emailTemplateController)));
router.post('/:id/delete', asyncHandler(emailTemplateController.deleteTemplate.bind(emailTemplateController)));
router.put('/:id/set-as', asyncHandler(emailTemplateController.setAsMethod.bind(emailTemplateController)));
router.post('/:id/set-as', asyncHandler(emailTemplateController.setAsMethod.bind(emailTemplateController)));
router.get('/:id/attachments/:attId', asyncHandler(emailTemplateController.downloadAttachment.bind(emailTemplateController)));
router.post('/:id/test', emailTestLimiter, asyncHandler(emailTemplateController.testEmail.bind(emailTemplateController)));

module.exports = router;

