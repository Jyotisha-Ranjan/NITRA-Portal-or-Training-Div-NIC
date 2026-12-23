// routes/event.routes.js
// Events routes mapping

const express = require('express');
const router = express.Router();
const eventController = require('../controllers/event.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { uploadEventMediaFiles, validateDocumentSignatures } = require('../middleware/upload.middleware');

router.get('/', asyncHandler(eventController.getAll.bind(eventController)));
router.get('/:id', asyncHandler(eventController.getById.bind(eventController)));
router.post('/:id/register', sanitizeBody, asyncHandler(eventController.register.bind(eventController)));
router.post('/', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(eventController.create.bind(eventController)));
router.post('/:id/upload', requireRole(ROLES.ADMIN), uploadEventMediaFiles, validateDocumentSignatures, asyncHandler(eventController.uploadMedia.bind(eventController)));
router.post('/:id', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(eventController.update.bind(eventController)));
router.post('/:id/update', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(eventController.update.bind(eventController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(eventController.delete.bind(eventController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(eventController.delete.bind(eventController)));

module.exports = router;
