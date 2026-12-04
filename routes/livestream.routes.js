// routes/livestream.routes.js
// Livestream routes mapping (multi-video list support)

const express = require('express');
const router = express.Router();
const livestreamController = require('../controllers/livestream.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { requireRole, ROLES } = require('../middleware/auth.middleware');

router.get('/', asyncHandler(livestreamController.getAll.bind(livestreamController)));
router.post('/add', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.create.bind(livestreamController)));
router.post('/edit', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.update.bind(livestreamController)));
router.post('/delete', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.delete.bind(livestreamController)));
router.get('/comments', asyncHandler(livestreamController.getComments.bind(livestreamController)));
router.post('/comments', sanitizeBody, asyncHandler(livestreamController.addComment.bind(livestreamController)));
router.get('/:id', asyncHandler(livestreamController.getById.bind(livestreamController)));
router.post('/:id', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.update.bind(livestreamController)));
router.put('/:id', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.update.bind(livestreamController)));
router.delete('/:id', requireRole(ROLES.ADMIN), asyncHandler(livestreamController.delete.bind(livestreamController)));
router.post('/:id/delete', requireRole(ROLES.ADMIN), asyncHandler(livestreamController.delete.bind(livestreamController)));
router.post('/', requireRole(ROLES.ADMIN), sanitizeBody, asyncHandler(livestreamController.create.bind(livestreamController)));

module.exports = router;
