// routes/registrationField.routes.js
// Routes for dynamic registration fields configuration

const express = require('express');
const router = express.Router();
const registrationFieldController = require('../controllers/registrationField.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');

// Public can read visible fields (or all fields if logged in as admin)
router.get('/', asyncHandler(registrationFieldController.listFields.bind(registrationFieldController)));

// Admin only routes for managing fields
router.post('/', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(registrationFieldController.createField.bind(registrationFieldController)));
router.put('/reorder', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(registrationFieldController.reorderFields.bind(registrationFieldController)));
router.post('/reorder', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(registrationFieldController.reorderFields.bind(registrationFieldController)));
router.get('/:id', requireRole(ROLES.ADMIN), asyncHandler(registrationFieldController.getField.bind(registrationFieldController)));
router.put('/:id', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(registrationFieldController.updateField.bind(registrationFieldController)));
router.post('/:id/update', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(registrationFieldController.updateField.bind(registrationFieldController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(registrationFieldController.deleteField.bind(registrationFieldController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(registrationFieldController.deleteField.bind(registrationFieldController)));

module.exports = router;

