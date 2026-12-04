// routes/masterData.routes.js
// Master data routes mapping

const express = require('express');
const router = express.Router();
const masterDataController = require('../controllers/masterData.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', asyncHandler(masterDataController.getAll.bind(masterDataController)));
router.post('/add', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.addItem.bind(masterDataController)));
router.post('/toggle', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.toggleItem.bind(masterDataController)));
router.post('/edit', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.editItem.bind(masterDataController)));
router.put('/edit', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.editItem.bind(masterDataController)));
router.post('/delete', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.deleteItem.bind(masterDataController)));
router.delete('/delete', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.deleteItem.bind(masterDataController)));
router.post('/contact-info', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.updateContactInfo.bind(masterDataController)));
router.put('/contact-info', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.updateContactInfo.bind(masterDataController)));
router.post('/', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(masterDataController.saveAll.bind(masterDataController)));

module.exports = router;
