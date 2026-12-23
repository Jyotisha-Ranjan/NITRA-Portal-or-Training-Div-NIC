// middleware/rateLimit.middleware.js
// In-memory sliding window rate limiters with separated resource quotas

const config = require('../config/app.config');

function createRateLimiter(options = {}) {
    const windowMs = options.windowMs || config.RATE_LIMIT.WINDOW_MS;
    const maxRequests = options.maxRequests || config.RATE_LIMIT.MAX_REQUESTS;
    const message = options.message || 'Too many requests from this IP, please try again later.';
    const ipHits = new Map();

    // Periodic cleanup of stale IP windows
    const timer = setInterval(() => {
        const now = Date.now();
        for (const [ip, data] of ipHits.entries()) {
            if (now > data.resetTime) {
                ipHits.delete(ip);
            }
        }
    }, windowMs);
    if (timer.unref) timer.unref();

    return function rateLimiter(req, res, next) {
        const ip = req.ip || req.connection.remoteAddress || '127.0.0.1';
        const now = Date.now();

        let clientRecord = ipHits.get(ip);
        if (!clientRecord || now > clientRecord.resetTime) {
            clientRecord = { count: 1, resetTime: now + windowMs };
            ipHits.set(ip, clientRecord);
            return next();
        }

        clientRecord.count += 1;
        if (clientRecord.count > maxRequests) {
            return res.status(429).json({ error: message });
        }

        next();
    };
}

const generalLimiter = createRateLimiter({
    windowMs: config.RATE_LIMIT.WINDOW_MS,
    maxRequests: config.RATE_LIMIT.MAX_REQUESTS
});

// Dedicated rate limiter for login attempts (prevents credential brute force)
const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : (config.RATE_LIMIT.AUTH_MAX_REQUESTS || 60),
    message: 'Too many login attempts. Please try again after 15 minutes.'
});

// Dedicated rate limiter for password recovery / OTP requests
const passwordRecoveryLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : 15,
    message: 'Too many recovery requests. Please try again after 15 minutes.'
});

// Dedicated rate limiter for authenticated password change
const passwordChangeLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : 15,
    message: 'Too many password change requests. Please try again after 15 minutes.'
});

// Dedicated rate limiter for CAPTCHA image generation
const captchaLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : 60,
    message: 'Too many CAPTCHA requests. Please slow down.'
});

// General auth limiter for legacy routes
const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: config.RATE_LIMIT.AUTH_MAX_REQUESTS,
    message: 'Too many authentication attempts. Please try again after 15 minutes.'
});

// Dedicated rate limiter for administrative test email dispatches (isolated from auth limiter)
const emailTestLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : (config.RATE_LIMIT.AUTH_MAX_REQUESTS || 60),
    message: 'Too many test email requests. Please try again after 15 minutes.'
});

// Strict rate limiter for duplicate application checks (prevents enumeration)
const duplicateCheckLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : 20,
    message: 'Too many duplicate check requests. Please wait before trying again.'
});

// Rate limiter for edit access verification per IP and per Application ID
const editVerifyIpLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: process.env.NODE_ENV === 'test' ? 2000 : 15,
    message: 'Too many verification attempts from this IP. Please try again after 15 minutes.'
});

const editVerifyAppHits = new Map();
const _editVerifyAppTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, data] of editVerifyAppHits.entries()) {
        if (now > data.resetTime) editVerifyAppHits.delete(key);
    }
}, 15 * 60 * 1000);
if (_editVerifyAppTimer.unref) _editVerifyAppTimer.unref();

function editVerifyLimiter(req, res, next) {
    editVerifyIpLimiter(req, res, (err) => {
        if (err) return next(err);
        const rawAppId = (req.body && (req.body.applicationId || req.body.id)) || '';
        const key = String(rawAppId).trim().toLowerCase();
        if (!key) return next();
        const maxPerApp = process.env.NODE_ENV === 'test' ? 2000 : 8;
        const windowMs = 15 * 60 * 1000;
        const now = Date.now();
        let rec = editVerifyAppHits.get(key);
        if (!rec || now > rec.resetTime) {
            rec = { count: 1, resetTime: now + windowMs };
            editVerifyAppHits.set(key, rec);
            return next();
        }
        rec.count += 1;
        if (rec.count > maxPerApp) {
            return res.status(429).json({ error: 'Too many verification attempts for this Application ID. Please try again later.' });
        }
        next();
    });
}

module.exports = {
    generalLimiter,
    authLimiter,
    loginLimiter,
    passwordRecoveryLimiter,
    passwordChangeLimiter,
    captchaLimiter,
    emailTestLimiter,
    duplicateCheckLimiter,
    editVerifyLimiter,
    createRateLimiter
};
