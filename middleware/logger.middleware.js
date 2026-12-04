// middleware/logger.middleware.js
// Request logging middleware

function requestLogger(req, res, next) {
    if (process.env.SILENT_LOGS === 'true') {
        return next();
    }
    const start = Date.now();
    const timestamp = new Date().toISOString();
    res.on('finish', () => {
        const duration = Date.now() - start;
        console.log(`${timestamp} - ${req.method} ${req.originalUrl} ${res.statusCode} (${duration}ms)`);
    });
    next();
}

module.exports = {
    requestLogger
};
