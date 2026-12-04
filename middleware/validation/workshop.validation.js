// middleware/validation/workshop.validation.js
// Validation middleware alias for Capacity Building & Workshops

const {
    validateTrainingPayload,
    validateTrainingRegistration
} = require('./training.validation');

module.exports = {
    validateWorkshopPayload: validateTrainingPayload,
    validateWorkshopRegistration: validateTrainingRegistration
};
