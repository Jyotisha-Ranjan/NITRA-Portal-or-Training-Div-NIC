// middleware/error.middleware.js
// Async route handler wrapper and centralized error handling middleware

const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

function errorHandler(err, req, res, next) {
    const status = err.statusCode || err.status || 500;
    const isDev = process.env.NODE_ENV === 'development';

    console.error(`[Error] ${new Date().toISOString()} ${req.method} ${req.originalUrl} - ${err.message}`);
    if (err.stack && isDev) {
        console.error(err.stack);
    }

    const clientMessage = (status === 500 && !isDev)
        ? 'An unexpected internal error occurred. Please try again later.'
        : err.message || 'Internal server error';

    res.status(status).json({
        error: clientMessage,
        ...(isDev && { details: err.stack })
    });
}

module.exports = {
    asyncHandler,
    errorHandler
};
