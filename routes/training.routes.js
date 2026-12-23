// routes/training.routes.js
// Training programs routes mapping with input validation

const express = require('express');
const router = express.Router();
const trainingController = require('../controllers/training.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { validateTrainingPayload, validateTrainingRegistration } = require('../middleware/validation');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { uploadTrainingMediaFiles, validateDocumentSignatures } = require('../middleware/upload.middleware');

router.get('/', asyncHandler(trainingController.getAll.bind(trainingController)));
router.get('/:id', asyncHandler(trainingController.getById.bind(trainingController)));
router.get('/:id/registrations', requireRole(ROLES.ADMIN), asyncHandler(trainingController.getRegistrations.bind(trainingController)));
router.post('/', requireRole(ROLES.ADMIN), validateTrainingPayload, asyncHandler(trainingController.create.bind(trainingController)));
router.post('/:id/upload', requireRole(ROLES.ADMIN), uploadTrainingMediaFiles, validateDocumentSignatures, asyncHandler(trainingController.uploadMedia.bind(trainingController)));
router.post('/:id', requireRole(ROLES.ADMIN), validateTrainingPayload, asyncHandler(trainingController.update.bind(trainingController)));
router.post('/:id/update', requireRole(ROLES.ADMIN), validateTrainingPayload, asyncHandler(trainingController.update.bind(trainingController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(trainingController.delete.bind(trainingController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(trainingController.delete.bind(trainingController)));
router.post('/:id/register', validateTrainingRegistration, asyncHandler(trainingController.register.bind(trainingController)));

module.exports = router;
