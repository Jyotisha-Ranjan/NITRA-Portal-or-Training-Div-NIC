// middleware/validation/cms.validation.js
// Validation middleware for CMS alerts, global settings, and live broadcast streams

const {
    validateText,
    validateUrl,
    validateCheckbox
} = require('../../utils/validators');
const { sanitizeRichText, sanitizePlainText } = require('../../utils/sanitize');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates CMS Announcement Ticker alert submission
 * Covers: #cms_alert_text, #cms_alert_type
 */
function validateCmsAlert(req, res, next) {
    const { text, type } = req.body || {};

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
        return badRequest(res, 'Ticker announcement text is required.');
    }

    const trimmed = text.trim();
    if (trimmed.length > 500) {
        return badRequest(res, 'Ticker alert text cannot exceed 500 characters.');
    }

    // Sanitize rich text allowlist (safe <b>, <i>, <a> tags) or clean plain text
    const sanitizedText = sanitizeRichText(trimmed);

    const alertType = (type || 'info').toLowerCase();
    if (!['info', 'success', 'alert', 'warning', 'critical', 'danger'].includes(alertType)) {
        return badRequest(res, 'Invalid alert type (allowed: info, success, alert, warning, critical, danger).');
    }

    req.body.text = sanitizedText;
    req.body.type = alertType;
    next();
}

/**
 * Validates Global Portal Configuration Settings
 * Covers: #cms_digital_url, #cms_live_active
 */
function validateCmsSettings(req, res, next) {
    const body = req.body || {};

    if (body.digitalIndiaUrl) {
        const urlRes = validateUrl(body.digitalIndiaUrl, {
            fieldName: 'Digital India Redirect URL',
            required: false,
            allowedProtocols: ['https:']
        });
        if (!urlRes.isValid) return badRequest(res, urlRes.error);
        req.body.digitalIndiaUrl = urlRes.value;
    }

    if (body.livestreamActive !== undefined) {
        const checkRes = validateCheckbox(body.livestreamActive, { fieldName: 'Livestream Active' });
        req.body.livestreamActive = checkRes.value;
    }

    if (body.internshipRegistrationOpen !== undefined) {
        const checkRes = validateCheckbox(body.internshipRegistrationOpen, { fieldName: 'Internship Registration Open' });
        req.body.internshipRegistrationOpen = checkRes.value ? 1 : 0;
    }

    if (body.internshipPopupEnabled !== undefined) {
        const checkRes = validateCheckbox(body.internshipPopupEnabled, { fieldName: 'Internship Pop-up Enabled' });
        req.body.internshipPopupEnabled = checkRes.value ? 1 : 0;
    }

    next();
}

/**
 * Validates Livestream configuration and chat message inputs
 * Covers: #stream_is_active, #chat-message-input
 */
function validateLivestreamConfig(req, res, next) {
    const body = req.body || {};

    const titleRes = validateText(body.title, {
        fieldName: 'Live Stream Title',
        min: 2,
        max: 200,
        required: true
    });
    if (!titleRes.isValid) return badRequest(res, titleRes.error);

    const urlRes = validateUrl(body.youtubeUrl, {
        fieldName: 'YouTube Stream URL',
        required: true,
        allowedProtocols: ['https:']
    });
    if (!urlRes.isValid) return badRequest(res, urlRes.error);

    req.body.title = titleRes.value;
    req.body.youtubeUrl = urlRes.value;
    if (body.speaker) req.body.speaker = sanitizePlainText(body.speaker);
    if (body.description) req.body.description = sanitizePlainText(body.description);

    next();
}

module.exports = {
    validateCmsAlert,
    validateCmsSettings,
    validateLivestreamConfig
};
