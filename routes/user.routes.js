// routes/user.routes.js
// Routes for user access management & direct administrative password updates

const express = require('express');
const router = express.Router();
const userController = require('../controllers/user.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

// All user management routes require Admin privileges
router.use(requireRole(ROLES.ADMIN));

router.get('/', asyncHandler(userController.getUsers.bind(userController)));
router.post('/', asyncHandler(userController.createUser.bind(userController)));
router.get('/:username', asyncHandler(userController.getUser.bind(userController)));
router.put('/:username', asyncHandler(userController.updateUser.bind(userController)));
router.post('/:username/update', asyncHandler(userController.updateUser.bind(userController)));
router.post('/:username/password', asyncHandler(userController.setUserPassword.bind(userController)));
router.put('/:username/password', asyncHandler(userController.setUserPassword.bind(userController)));
router.delete('/:username', asyncHandler(userController.deleteUser.bind(userController)));
router.post('/:username/delete', asyncHandler(userController.deleteUser.bind(userController)));
router.post('/delete', asyncHandler(userController.deleteUser.bind(userController)));

module.exports = router;
