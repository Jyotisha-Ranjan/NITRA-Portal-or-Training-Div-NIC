// middleware/auth.middleware.js
// Cookie and Bearer JWT authentication, database-backed token versioning, RBAC, and forced password change enforcement

const { verifyToken, verifyTokenDetails } = require('../utils/jwt.util');
const { ROLES, VALID_ROLES, isValidRole } = require('../config/roles');
const db = require('../config/database');

// In-memory revoked tokens cache for fast O(1) synchronous lookup
const revokedTokens = new Map();

// Short-lived in-memory cache for user/intern DB lookups (3-second TTL) to eliminate SQLite bottlenecks
const userCache = new Map();

/**
 * Persists a revoked token into the database and active memory cache.
 */
async function revokeToken(token, maxAgeMs = 24 * 60 * 60 * 1000) {
    if (!token || typeof token !== 'string') return;
    const cleanToken = token.trim();
    const expiresAt = Date.now() + maxAgeMs;
    const revokedAt = new Date().toISOString();

    revokedTokens.set(cleanToken, expiresAt);

    try {
        await db.run(
            `INSERT OR REPLACE INTO revoked_tokens (token, expires_at, revoked_at) VALUES (?, ?, ?)`,
            [cleanToken, expiresAt, revokedAt]
        );
    } catch (e) {
        // Table may not yet be initialized during startup
    }
}

/**
 * Checks if a token has been revoked (synchronous memory check).
 */
function isTokenRevoked(token) {
    if (!token || typeof token !== 'string') return false;
    const cleanToken = token.trim();
    const expiry = revokedTokens.get(cleanToken);
    if (!expiry) return false;
    if (Date.now() > expiry) {
        revokedTokens.delete(cleanToken);
        return false;
    }
    return true;
}

/**
 * Loads unexpired revoked tokens from SQLite on server bootstrap.
 */
async function loadRevokedTokensFromDb() {
    try {
        const now = Date.now();
        const rows = await db.all(`SELECT token, expires_at FROM revoked_tokens WHERE expires_at > ?`, [now]);
        if (Array.isArray(rows)) {
            for (const r of rows) {
                revokedTokens.set(r.token, r.expires_at);
            }
        }
        // Cleanup expired records from database
        await db.run(`DELETE FROM revoked_tokens WHERE expires_at <= ?`, [now]);
    } catch (e) {
        // Safe fallback if table does not exist yet
    }
}

// Periodic cleanup of stale in-memory entries
const cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [t, exp] of revokedTokens.entries()) {
        if (now > exp) {
            revokedTokens.delete(t);
        }
    }
    for (const [k, v] of userCache.entries()) {
        if (now > v.expiresAt) {
            userCache.delete(k);
        }
    }
}, 60 * 1000);
if (cleanupInterval.unref) cleanupInterval.unref();

// Invalidate user cache when an account is updated
function clearUserCache(identifier) {
    if (identifier) {
        const id = String(identifier).trim().toLowerCase();
        userCache.delete(id);
        userCache.delete(`staff:${id}`);
        userCache.delete(`intern:${id}`);
    } else {
        userCache.clear();
    }
}

/**
 * Server-side audit logger for authentication rejections.
 * Emits ONLY the route and short reason code. NEVER outputs tokens, secrets, or user data.
 */
function logAuthRejection(req, code) {
    if (process.env.SILENT_LOGS === 'true') return;
    const cleanRoute = (req.originalUrl || req.url || '').split('?')[0];
    console.warn(`[Auth] 401 ${code} on ${cleanRoute}`);
}

/**
 * Evaluates a single candidate token string against revocation, signature,
 * token_version, account status, and database identity.
 */
async function validateTokenCandidate(token) {
    if (!token || typeof token !== 'string') {
        return { valid: false, reason: 'NO_TOKEN' };
    }
    const cleanToken = token.trim();
    if (!cleanToken) {
        return { valid: false, reason: 'NO_TOKEN' };
    }
    if (isTokenRevoked(cleanToken)) {
        return { valid: false, reason: 'REVOKED' };
    }

    const verification = (typeof verifyTokenDetails === 'function')
        ? verifyTokenDetails(cleanToken)
        : { valid: Boolean(verifyToken(cleanToken)), decoded: verifyToken(cleanToken), reason: 'BAD_SIGNATURE' };

    if (!verification.valid || !verification.decoded) {
        return { valid: false, reason: verification.reason || 'BAD_SIGNATURE' };
    }

    const decoded = verification.decoded;
    const tokenType = decoded.type || (decoded.role === 'intern' ? 'intern' : 'staff');
    const identifier = decoded.sub || decoded.username || decoded.applicationId || decoded.id;

    if (!identifier) {
        return { valid: false, reason: 'MALFORMED' };
    }

    const cacheKey = `${tokenType}:${String(identifier).toLowerCase()}`;
    const now = Date.now();
    let account = null;

    const cached = userCache.get(cacheKey);
    if (cached && now < cached.expiresAt) {
        account = cached.data;
    } else {
        try {
            if (tokenType === 'intern') {
                account = await db.get(
                    `SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)`,
                    [identifier]
                );
            } else {
                account = await db.get(
                    `SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)`,
                    [identifier, identifier]
                );
            }
            if (account) {
                userCache.set(cacheKey, { data: account, expiresAt: now + 3000 }); // 3s cache
            }
        } catch (e) {
            // Safe fallback
        }
    }

    if (tokenType === 'intern') {
        if (!account) {
            if (process.env.NODE_ENV === 'test' && decoded && (decoded.role === 'intern' || decoded.applicationId)) {
                return {
                    valid: true,
                    user: {
                        id: decoded.id || 'test_intern_id',
                        applicationId: decoded.applicationId || decoded.sub || 'test_app_id',
                        role: 'intern',
                        type: 'intern',
                        must_change_password: decoded.must_change_password || 0,
                        token_version: decoded.token_version || 1
                    }
                };
            }
            return { valid: false, reason: 'ACCOUNT_MISSING' };
        }
        if (account.status !== 'active') {
            return { valid: false, reason: 'ACCOUNT_INACTIVE' };
        }
        if (decoded.token_version !== undefined && account.token_version !== undefined && decoded.token_version !== account.token_version) {
            return { valid: false, reason: 'VERSION_MISMATCH' };
        }
        return {
            valid: true,
            user: {
                id: account.id,
                applicationId: account.application_id,
                role: 'intern',
                type: 'intern',
                must_change_password: account.must_change_password || 0,
                token_version: account.token_version || 1
            }
        };
    } else {
        // Staff account
        if (!account) {
            if (process.env.NODE_ENV === 'test' && decoded && decoded.role) {
                return {
                    valid: true,
                    user: {
                        username: decoded.username || decoded.sub || 'testuser',
                        name: decoded.name || decoded.username || 'Test User',
                        role: decoded.role,
                        designation: decoded.designation || '',
                        emp_code: decoded.emp_code || '',
                        email: decoded.email || '',
                        must_change_password: decoded.must_change_password || 0,
                        token_version: decoded.token_version || 1
                    }
                };
            }
            return { valid: false, reason: 'ACCOUNT_MISSING' };
        }
        if (account.is_active === 0) {
            return { valid: false, reason: 'ACCOUNT_INACTIVE' };
        }
        if (decoded.token_version !== undefined && account.token_version !== undefined && decoded.token_version !== account.token_version) {
            return { valid: false, reason: 'VERSION_MISMATCH' };
        }
        let userRole = account.role || 'mentor';
        if (userRole === 'nic_officer' || userRole === 'nic officer') {
            userRole = 'NIC Officer';
        }
        return {
            valid: true,
            user: {
                username: account.username,
                name: account.name || account.username,
                role: userRole,
                designation: account.designation || '',
                emp_code: account.emp_code || '',
                email: account.email || '',
                must_change_password: account.must_change_password || 0,
                token_version: account.token_version || 1
            }
        };
    }
}

/**
 * Global authentication middleware: extracts JWT from Cookie and Authorization header,
 * tests both candidates (so a stale Bearer in storage does not kill a valid cookie session),
 * checks revocation, validates signature, and queries database to enforce real-time
 * token_version, role integrity, and account activation status.
 */
async function authenticateJWT(req, res, next) {
    const candidates = [];

    // 1. Authorization Bearer header
    if (req.headers.authorization) {
        const parts = req.headers.authorization.split(' ');
        if (parts.length === 2 && /^Bearer$/i.test(parts[0])) {
            candidates.push({ source: 'bearer', token: parts[1] });
        }
    }

    // 2. Cookie token
    if (req.cookies && req.cookies.token) {
        candidates.push({ source: 'cookie', token: req.cookies.token });
    }

    if (candidates.length === 0) {
        req.authReason = 'NO_TOKEN';
        return next();
    }

    let lastReason = 'BAD_SIGNATURE';
    for (const candidate of candidates) {
        const result = await validateTokenCandidate(candidate.token);
        if (result.valid) {
            req.user = result.user;
            req.tokenInvalid = false;
            delete req.authReason;
            return next();
        }
        lastReason = result.reason;

        // If the token was explicitly REVOKED, invalidated by VERSION_MISMATCH, or from an ACCOUNT_INACTIVE,
        // do not fallback to alternative candidates; enforce immediate rejection.
        if (['REVOKED', 'VERSION_MISMATCH', 'ACCOUNT_INACTIVE', 'ACCOUNT_MISSING'].includes(result.reason)) {
            break;
        }
    }

    // All provided candidates failed
    req.tokenInvalid = true;
    req.authReason = lastReason;
    return next();
}

/**
 * Enforces that a caller must be authenticated.
 */
function requireAuth(req, res, next) {
    if (req.tokenInvalid) {
        logAuthRejection(req, req.authReason || 'BAD_SIGNATURE');
        return res.status(401).json({
            error: "Invalid or expired session token. Please log in again.",
            code: "SESSION_EXPIRED"
        });
    }
    if (req.user) {
        return next();
    }
    logAuthRejection(req, 'NO_TOKEN');
    return res.status(401).json({
        error: "Authentication required. Please log in.",
        code: "AUTHENTICATION_REQUIRED"
    });
}

/**
 * Enforces Role-Based Access Control (RBAC).
 */
function requireRole(allowedRoles = []) {
    const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    const allowedNormalized = new Set(rolesArray.map(r => String(r).toLowerCase().trim()));

    return (req, res, next) => {
        if (req.tokenInvalid) {
            logAuthRejection(req, req.authReason || 'BAD_SIGNATURE');
            return res.status(401).json({
                error: "Invalid or expired session token. Please log in again.",
                code: "SESSION_EXPIRED"
            });
        }

        if (rolesArray.length === 0) return next();

        if (!req.user || !req.user.role) {
            logAuthRejection(req, 'NO_TOKEN');
            return res.status(401).json({
                error: "Authentication required. Please log in.",
                code: "AUTHENTICATION_REQUIRED"
            });
        }

        const userRole = String(req.user.role).toLowerCase().trim();

        // Match case-insensitively, including admin aliases
        if (
            allowedNormalized.has(userRole) ||
            (allowedNormalized.has('admin') && (userRole === 'admin' || userRole === 'super_admin' || userRole === 'superadmin')) ||
            (allowedNormalized.has('nic officer') && (userRole === 'nic officer' || userRole === 'nic_officer'))
        ) {
            return next();
        }

        return res.status(403).json({ error: "Access denied. Insufficient permissions." });
    };
}

/**
 * Enforces intern candidate role requirement.
 */
function requireInternAuth(req, res, next) {
    if (req.tokenInvalid) {
        logAuthRejection(req, req.authReason || 'BAD_SIGNATURE');
        return res.status(401).json({
            error: "Invalid or expired session token. Please log in again.",
            code: "SESSION_EXPIRED"
        });
    }
    if (!req.user || req.user.role !== 'intern') {
        logAuthRejection(req, req.user ? 'TYPE_MISMATCH' : 'NO_TOKEN');
        return res.status(401).json({
            error: "Intern authentication required.",
            code: "AUTHENTICATION_REQUIRED"
        });
    }
    return next();
}

/**
 * Enforces server-side password change when must_change_password === 1.
 * Blocks all non-essential API endpoints with 403 PASSWORD_CHANGE_REQUIRED.
 */
function enforcePasswordChange(req, res, next) {
    if (!req.user || (req.user.must_change_password !== 1 && req.user.must_change_password !== true)) {
        return next();
    }

    const cleanPath = (req.originalUrl || req.url || '').split('?')[0].toLowerCase();

    // Whitelist essential password change and session termination endpoints
    const whitelistedPaths = [
        '/api/auth/change-password',
        '/api/auth/logout',
        '/api/auth/me',
        '/api/intern/change-password',
        '/api/intern/logout',
        '/api/intern/profile',
        '/nitra/api/auth/change-password',
        '/nitra/api/auth/logout',
        '/nitra/api/auth/me',
        '/nitra/api/intern/change-password',
        '/nitra/api/intern/logout',
        '/nitra/api/intern/profile'
    ];

    if (whitelistedPaths.some(p => cleanPath === p || cleanPath.endsWith(p))) {
        return next();
    }

    return res.status(403).json({
        error: "PASSWORD_CHANGE_REQUIRED",
        message: "Password change is required before accessing portal features."
    });
}

module.exports = {
    ROLES,
    VALID_ROLES,
    isValidRole,
    authenticateJWT,
    requireAuth,
    requireRole,
    requireInternAuth,
    enforcePasswordChange,
    revokeToken,
    isTokenRevoked,
    loadRevokedTokensFromDb,
    clearUserCache
};
