// routes/index.js
// Main API aggregator router mounting all feature domain routes

const express = require('express');
const router = express.Router();

const authRoutes = require('./auth.routes');
const masterDataRoutes = require('./masterData.routes');
const applicationRoutes = require('./application.routes');
const trainingRoutes = require('./training.routes');
const eventRoutes = require('./event.routes');
const demoRoutes = require('./demo.routes');
const livestreamRoutes = require('./livestream.routes');
const notificationRoutes = require('./notification.routes');
const settingsRoutes = require('./settings.routes');
const feedbackRoutes = require('./feedback.routes');
const systemRoutes = require('./system.routes');
const adminRoutes = require('./admin.routes');
const userRoutes = require('./user.routes');
const internRoutes = require('./intern.routes');
const emailRoutes = require('./email.routes');
const venueRoutes = require('./venue.routes');
const proposalRoutes = require('./proposal.routes');
const emailTemplateRoutes = require('./emailTemplate.routes');
const registrationFieldRoutes = require('./registrationField.routes');
const registrationRoutes = require('./registration.routes');
const popupRoutes = require('./popup.routes');

const applicationController = require('../controllers/application.controller');
const { asyncHandler } = require('../middleware/error.middleware');

router.use('/auth', authRoutes);
router.use('/master-data', masterDataRoutes);
router.use('/applications', applicationRoutes);
router.use('/internships', applicationRoutes);
router.use('/training', trainingRoutes);
router.use('/trainings', trainingRoutes);
router.use('/events', eventRoutes);
router.use('/demos', demoRoutes);
router.use('/livestream', livestreamRoutes);
router.use('/notifications', notificationRoutes);
router.use('/settings', settingsRoutes);
router.use('/feedback', feedbackRoutes);
router.use('/system', systemRoutes);
router.use('/admin', adminRoutes);
router.use('/users', userRoutes);
router.use('/intern', internRoutes);
router.use('/email', emailRoutes);
router.use('/venues', venueRoutes);
router.use('/proposals', proposalRoutes);
router.use('/email-templates', emailTemplateRoutes);
router.use('/registration-fields', registrationFieldRoutes);
router.use('/registration-field', registrationFieldRoutes);
router.use('/registrations', registrationRoutes);
router.use('/popups', popupRoutes);

// Public Certificate Verification Service Endpoints
router.get('/public/verify-certificate/:certNo', asyncHandler(applicationController.verifyCertificate.bind(applicationController)));
router.get('/public/verify-certificate', asyncHandler(applicationController.verifyCertificate.bind(applicationController)));
router.get('/certificates/verify/:certNo', asyncHandler(applicationController.verifyCertificate.bind(applicationController)));
router.get('/certificates/verify', asyncHandler(applicationController.verifyCertificate.bind(applicationController)));

// Catch-all 404 handler for unmatched /api routes
router.use((req, res) => {
    res.status(404).json({ error: `API endpoint ${req.method} ${req.originalUrl} not found` });
});

module.exports = router;
