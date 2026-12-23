// server.js
// NITRA - Node.js + Express Backend Server Entry Point with Hardened Security

const express = require('express');
const cors = require('cors');
const compression = require('compression');
const path = require('path');
const fs = require('fs');

const config = require('./config/app.config');
const database = require('./config/database');
const { initializeDatabase } = require('./models');
const { requestLogger } = require('./middleware/logger.middleware');
const { securityHeaders } = require('./middleware/security.middleware');
const { generalLimiter } = require('./middleware/rateLimit.middleware');
const { errorHandler } = require('./middleware/error.middleware');
const apiRouter = require('./routes');
const internService = require('./services/intern.service');
const cookieParser = require('cookie-parser');
const {
    authenticateJWT,
    enforcePasswordChange,
    loadRevokedTokensFromDb
} = require('./middleware/auth.middleware');

const app = express();

// Trust proxy configuration based on environmental configuration (AUTH-15)
app.set('trust proxy', config.TRUST_PROXY || false);

// Ensure all uploads directories exist
Object.values(config.UPLOAD_DIRS).forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});

// 1. Path traversal & sensitive file security guard (AUTH-03)
app.use((req, res, next) => {
    const rawUrl = req.url || '';
    if (rawUrl.includes('..') || /%2e%2e/i.test(rawUrl) || /\.\.[\/\\]/.test(rawUrl)) {
        return res.status(400).json({ error: 'Path traversal forbidden' });
    }

    let cleanPath = rawUrl.split('?')[0].toLowerCase();
    let decodedPath = cleanPath;
    try {
        decodedPath = decodeURIComponent(cleanPath);
    } catch (e) {}

    // Block direct access to server-side source files, configs, databases, markdown, and meta files
    const blockedExtensions = [
        '.db', '.db-journal', '.db-wal', '.db-shm', '.bak',
        '.json', '.md', '.env', '.yml', '.yaml', '.sql', '.lock', '.log'
    ];

    const isApiRequest = cleanPath.startsWith('/api/') || cleanPath.startsWith('/nitra/api/');
    const isPublicDataJson = (cleanPath.startsWith('/public/data/') || cleanPath.startsWith('/nitra/public/data/'))
        && cleanPath.endsWith('.json');
    if (!isApiRequest && !isPublicDataJson && blockedExtensions.some(ext => cleanPath.endsWith(ext))) {
        return res.status(404).send('Not Found');
    }

    // Block dotfiles including .env, .env.example, .env.* in any folder
    if (!isApiRequest && (/(?:^|\/)\.env/i.test(cleanPath) || /(?:^|\/)\.env/i.test(decodedPath))) {
        return res.status(404).send('Not Found');
    }

    const blockedPrefixes = [
        '/config', '/controllers', '/middleware', '/models',
        '/routes', '/services', '/utils', '/tests', '/brain', '/scratch', '/.git',
        '/nitra/config', '/nitra/controllers', '/nitra/middleware', '/nitra/models',
        '/nitra/routes', '/nitra/services', '/nitra/utils', '/nitra/tests',
        '/uploads/email attachments', '/nitra/uploads/email attachments'
    ];

    if (blockedPrefixes.some(pref => cleanPath === pref || cleanPath.startsWith(pref + '/') || decodedPath === pref || decodedPath.startsWith(pref + '/'))) {
        return res.status(404).send('Not Found');
    }

    next();
});

// 2. Strict CORS allow-list configuration (AUTH-04)
const allowedOrigins = Array.isArray(config.ALLOWED_ORIGINS) ? config.ALLOWED_ORIGINS : [];
app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (e.g. same-origin, curl, server-to-server)
        if (!origin) return callback(null, true);

        if (allowedOrigins.length > 0) {
            if (allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(null, false);
        }

        // Permit local development origins only
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            return callback(null, true);
        }

        return callback(null, false);
    },
    credentials: true
}));

app.use(compression({
    threshold: 1024,
    level: 6
}));

app.use(cookieParser(config.JWT.SECRET));
app.use(securityHeaders);

// 3. Cache-Control: no-store and CSRF origin verification on API endpoints (AUTH-20)
app.use(['/api', '/nitra/api'], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    // CSRF check on state-mutating requests that rely on cookies
    const mutatingMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
    if (mutatingMethods.includes(req.method)) {
        const hasCookieAuth = req.cookies && req.cookies[config.JWT.COOKIE_NAME || 'token'];
        const hasAuthHeader = req.headers.authorization;

        // If authenticated via cookie alone, verify Origin or Referer
        if (hasCookieAuth && !hasAuthHeader) {
            const origin = req.headers.origin;
            const host = req.headers.host;
            if (origin) {
                try {
                    const originUrl = new URL(origin);
                    const forwardedHost = (req.headers['x-forwarded-host'] || '').split(',')[0].trim();
                    const requestHost = (forwardedHost || host || '').split(':')[0].toLowerCase();
                    const originHostname = (originUrl.hostname || originUrl.host || '').split(':')[0].toLowerCase();

                    const isSameHost = Boolean(originHostname && requestHost && (originHostname === requestHost || requestHost === 'localhost' || requestHost === '127.0.0.1'));
                    const isAllowedOrigin = allowedOrigins.includes(origin)
                        || originHostname === 'fpoodisha.nic.in'
                        || originHostname === 'localhost'
                        || originHostname === '127.0.0.1';

                    if (!isSameHost && !isAllowedOrigin) {
                        return res.status(403).json({ error: 'CSRF_VERIFICATION_FAILED', message: 'Cross-site request forgery check failed.' });
                    }
                } catch (e) {
                    return res.status(403).json({ error: 'CSRF_VERIFICATION_FAILED', message: 'Malformed origin header.' });
                }
            }
        }
    }

    next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(requestLogger);

// 4. Authentication and forced password change middlewares
app.use(authenticateJWT);
app.use(['/api', '/nitra/api'], enforcePasswordChange);

// 5. Mount API router (both at /api and /nitra/api for proxy support)
app.use('/api', generalLimiter);
app.use('/api', apiRouter);
app.use('/nitra/api', generalLimiter);
app.use('/nitra/api', apiRouter);

// Clean up any stale browser service worker from past localhost dev
app.get(['/sw.js', '/nitra/sw.js'], (req, res) => {
    res.type('application/javascript').send('self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", () => self.registration.unregister());');
});

// Serve website icon (Favicon)
app.get(['/favicon.ico', '/favicon.png', '/nitra/favicon.ico', '/nitra/favicon.png'], (req, res) => {
    res.type('image/png').sendFile(path.join(config.ROOT_DIR, 'assets', 'images', 'nitra-logo.png'));
});

// Serve root-level CSS libraries
app.get(['/bootstrap.min.css', '/nitra/bootstrap.min.css'], (req, res) => {
    res.type('text/css').sendFile(path.join(config.ROOT_DIR, 'bootstrap.min.css'));
});

// 6. Explicit static asset whitelist (AUTH-03)
// Only serve dedicated frontend directories; never serve ROOT_DIR statically
app.use('/css', express.static(path.join(config.ROOT_DIR, 'css')));
app.use('/nitra/css', express.static(path.join(config.ROOT_DIR, 'css')));

app.use('/js', express.static(path.join(config.ROOT_DIR, 'js')));
app.use('/nitra/js', express.static(path.join(config.ROOT_DIR, 'js')));

app.use('/assets', express.static(path.join(config.ROOT_DIR, 'assets')));
app.use('/nitra/assets', express.static(path.join(config.ROOT_DIR, 'assets')));

app.use('/public', express.static(path.join(config.ROOT_DIR, 'public')));
app.use('/nitra/public', express.static(path.join(config.ROOT_DIR, 'public')));

app.use('/uploads', express.static(config.UPLOAD_DIR));
app.use('/nitra/uploads', express.static(config.UPLOAD_DIR));

// Standalone public pages
app.get(['/internship', '/internship.html', '/nitra/internship', '/nitra/internship.html'], (req, res) => {
    res.sendFile(path.join(config.ROOT_DIR, 'internship.html'));
});

app.get(['/intern-dashboard', '/intern-dashboard.html', '/nitra/intern-dashboard', '/nitra/intern-dashboard.html'], (req, res) => {
    res.sendFile(path.join(config.ROOT_DIR, 'intern-dashboard.html'));
});

// SPA Catch-all entry point (index.html)
app.get(['/', '/nitra', '/index.html', '/nitra/index.html'], (req, res) => {
    res.sendFile(path.join(config.ROOT_DIR, 'index.html'));
});

// 7. Centralized error handling middleware
app.use(errorHandler);

// 8. Bootstrap and Start Server
async function startServer() {
    try {
        await database.connect();
        await initializeDatabase();
        // Load persistent revoked tokens into in-memory check map (AUTH-10)
        await loadRevokedTokensFromDb();

        // Run expired interns cleanup on startup and every 6 hours
        internService.cleanupExpiredInterns().catch(console.error);
        const cleanupInterval = setInterval(() => {
            internService.cleanupExpiredInterns().catch(console.error);
        }, 6 * 60 * 60 * 1000);
        if (cleanupInterval.unref) cleanupInterval.unref();

        const server = app.listen(config.PORT, () => {
            console.log("==================================================");
            console.log("  NITRA Portal Server running on http://localhost:" + config.PORT);
            console.log("  Uploads directory: ./uploads");
            console.log("  Environment: " + config.NODE_ENV);
            console.log("==================================================");
        });

        server.keepAliveTimeout = 65000;
        server.headersTimeout = 66000;
        return server;
    } catch (err) {
        console.error('Failed to start NITRA server:', err);
        process.exit(1);
    }
}

if (require.main === module) {
    startServer();
}

module.exports = { app, startServer };
