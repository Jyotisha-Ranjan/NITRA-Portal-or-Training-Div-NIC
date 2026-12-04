// middleware/validation/index.js
// Centralized export index for all NITRA request validation & sanitization middlewares

const { validateAdminLogin, validateChangePassword } = require('./adminAuth.validation');
const {
    validateInternshipApplication,
    validateInternshipStatusUpdate,
    validateApplicationId
} = require('./internship.validation');
const { validateTrainingPayload, validateTrainingRegistration } = require('./training.validation');
const { validateWorkshopPayload, validateWorkshopRegistration } = require('./workshop.validation');
const { validateDemoProposal, validateDemoStatusUpdate } = require('./demo.validation');
const { validateFeedbackSubmission } = require('./feedback.validation');
const { validateCmsAlert, validateCmsSettings, validateLivestreamConfig } = require('./cms.validation');
const { validateSearchQuery } = require('./search.validation');
const {
    ALLOWED_CONFIGS,
    uploadInternship,
    uploadPresentation,
    uploadBackup
} = require('./fileUpload.validation');

module.exports = {
    // Auth Validation
    validateAdminLogin,
    validateChangePassword,

    // Internship Validation
    validateInternshipApplication,
    validateInternshipStatusUpdate,
    validateApplicationId,

    // Training & Workshop Validation
    validateTrainingPayload,
    validateTrainingRegistration,
    validateWorkshopPayload,
    validateWorkshopRegistration,

    // Product Presentation / Demo Validation
    validateDemoProposal,
    validateDemoStatusUpdate,

    // Feedback Validation
    validateFeedbackSubmission,

    // CMS & Livestream Validation
    validateCmsAlert,
    validateCmsSettings,
    validateLivestreamConfig,

    // Search Validation
    validateSearchQuery,

    // File Upload Validation & Multer Middlewares
    ALLOWED_CONFIGS,
    uploadInternship,
    uploadPresentation,
    uploadBackup
};
