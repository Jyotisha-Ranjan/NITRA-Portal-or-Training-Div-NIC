// utils/response.util.js
// Standardized JSON response formatting helpers

function sendSuccess(res, data = {}, statusCode = 200) {
    if (typeof data === 'object' && data !== null && !Array.isArray(data) && !data.success && data.success !== false) {
        return res.status(statusCode).json({ success: true, ...data });
    }
    return res.status(statusCode).json(data);
}

function sendError(res, message = 'Internal server error', statusCode = 500) {
    return res.status(statusCode).json({ error: message });
}

function badRequest(res, message = 'Bad request') {
    return res.status(400).json({ error: message });
}

function unauthorized(res, message = 'Unauthorized') {
    return res.status(401).json({ error: message });
}

function notFound(res, message = 'Resource not found') {
    return res.status(404).json({ error: message });
}

module.exports = {
    sendSuccess,
    sendError,
    badRequest,
    unauthorized,
    notFound
};
