// middleware/validate.middleware.js
// Input validation and sanitization helpers

function sanitizeString(str) {
    if (typeof str !== 'string') return str;
    return str.trim();
}

function validateEmail(email) {
    if (!email || typeof email !== 'string') return false;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email.trim());
}

function sanitizeBody(req, res, next) {
    if (req.body && typeof req.body === 'object') {
        for (const key of Object.keys(req.body)) {
            if (typeof req.body[key] === 'string') {
                req.body[key] = sanitizeString(req.body[key]);
            }
        }
    }
    next();
}

module.exports = {
    sanitizeString,
    validateEmail,
    sanitizeBody
};
