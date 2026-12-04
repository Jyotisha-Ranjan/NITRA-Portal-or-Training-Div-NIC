// middleware/validation/feedback.validation.js
// Validation middleware for public portal feedback and survey reviews

const {
    validateText,
    validateEmail,
    validateRating
} = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates public feedback and grievance survey submission
 * Covers: #fb_name, #fb_email, #fb_category, #fb_item, #fb_rating, #fb_exp, #fb_suggestions
 */
function validateFeedbackSubmission(req, res, next) {
    const body = req.body || {};

    const nameRes = validateText(body.name, {
        fieldName: 'Your Full Name',
        min: 2,
        max: 100,
        required: true,
        allowRegex: null
    });
    if (!nameRes.isValid) return badRequest(res, nameRes.error);

    const emailRes = validateEmail(body.email, {
        fieldName: 'Email Address',
        required: true
    });
    if (!emailRes.isValid) return badRequest(res, emailRes.error);

    const catRes = validateText(body.category, {
        fieldName: 'Feedback Category',
        min: 2,
        max: 100,
        required: true
    });
    if (!catRes.isValid) return badRequest(res, catRes.error);

    const itemRes = validateText(body.item, {
        fieldName: 'Reference Item / Batch',
        min: 0,
        max: 150,
        required: false
    });

    const ratingRes = validateRating(body.rating, 1, 5);
    if (!ratingRes.isValid) return badRequest(res, 'Overall experience rating must be between 1 and 5 stars.');

    const expRes = validateText(body.experience, {
        fieldName: 'Feedback Experience',
        min: 3,
        max: 2000,
        required: true
    });
    if (!expRes.isValid) return badRequest(res, expRes.error);

    const sugRes = validateText(body.suggestions, {
        fieldName: 'Improvement Suggestions',
        min: 0,
        max: 2000,
        required: false
    });

    req.body.name = nameRes.value;
    req.body.email = emailRes.value;
    req.body.category = catRes.value;
    req.body.item = itemRes.value;
    req.body.rating = ratingRes.value;
    req.body.experience = expRes.value;
    req.body.suggestions = sugRes.value;

    next();
}

module.exports = {
    validateFeedbackSubmission
};
