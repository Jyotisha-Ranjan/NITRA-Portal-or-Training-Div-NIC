// routes/proposal.routes.js
// Event proposal workflow routes

const express = require('express');
const router = express.Router();
const proposalController = require('../controllers/proposal.controller');
const { requireRole, ROLES } = require('../middleware/auth.middleware');
const { sanitizeBody } = require('../middleware/validate.middleware');
const { asyncHandler } = require('../middleware/error.middleware');

// Mentor and NIC Officer endpoints
router.post(
    '/',
    requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER]),
    sanitizeBody,
    asyncHandler(proposalController.create.bind(proposalController))
);

router.get(
    '/mine',
    requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER]),
    asyncHandler(proposalController.getMine.bind(proposalController))
);

router.post(
    '/:id',
    requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]),
    sanitizeBody,
    asyncHandler(proposalController.update.bind(proposalController))
);

router.post(
    '/:id/update',
    requireRole([ROLES.ADMIN, ROLES.MENTOR, ROLES.NIC_OFFICER]),
    sanitizeBody,
    asyncHandler(proposalController.update.bind(proposalController))
);

router.delete(
    '/:id',
    requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER]),
    asyncHandler(proposalController.withdraw.bind(proposalController))
);

router.post(
    '/:id/delete',
    requireRole([ROLES.MENTOR, ROLES.NIC_OFFICER]),
    asyncHandler(proposalController.withdraw.bind(proposalController))
);

// Admin-only endpoints
router.get(
    '/',
    requireRole(ROLES.ADMIN),
    asyncHandler(proposalController.getAll.bind(proposalController))
);

router.get(
    '/pending-count',
    requireRole(ROLES.ADMIN),
    asyncHandler(proposalController.getPendingCount.bind(proposalController))
);

router.post(
    '/:id/approve',
    requireRole(ROLES.ADMIN),
    sanitizeBody,
    asyncHandler(proposalController.approve.bind(proposalController))
);

router.post(
    '/:id/reject',
    requireRole(ROLES.ADMIN),
    sanitizeBody,
    asyncHandler(proposalController.reject.bind(proposalController))
);

// Proposal detail view (accessible by owner or admin)
router.get(
    '/:id',
    asyncHandler(proposalController.getById.bind(proposalController))
);

module.exports = router;
