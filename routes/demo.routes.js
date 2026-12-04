// routes/demo.routes.js
// Product presentation demo proposal routes mapping with upload and input validation

const express = require('express');
const router = express.Router();
const demoController = require('../controllers/demo.controller');
const { uploadPresentationFile } = require('../middleware/upload.middleware');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { validateDemoProposal, validateDemoStatusUpdate } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(demoController.getAll.bind(demoController)));
router.get('/:id', requireRole([ROLES.ADMIN, ROLES.MENTOR]), asyncHandler(demoController.getById.bind(demoController)));
router.post('/', uploadPresentationFile, sanitizeBody, asyncHandler(demoController.create.bind(demoController)));
router.put('/:id/status', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(demoController.updateStatus.bind(demoController)));
router.post('/:id/status', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(demoController.updateStatus.bind(demoController)));
router.put('/:id', uploadPresentationFile, sanitizeBody, asyncHandler(demoController.update.bind(demoController)));
router.post('/:id/update', uploadPresentationFile, sanitizeBody, asyncHandler(demoController.update.bind(demoController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(demoController.delete.bind(demoController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(demoController.delete.bind(demoController)));

module.exports = router;
