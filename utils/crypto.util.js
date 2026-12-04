// utils/crypto.util.js
// Cryptographic hashing, PBKDF2 password derivation, and salt generation utilities

const crypto = require('crypto');
const config = require('../config/app.config');

const PBKDF2_DEFAULTS = (config.SECURITY && config.SECURITY.PBKDF2) || {
    ITERATIONS: 210000,
    KEYLEN: 64,
    DIGEST: 'sha512'
};

/**
 * Derives a PBKDF2-HMAC-SHA512 password hash asynchronously.
 * Returns serialized format: pbkdf2-sha512$<iterations>$<salt>$<hexHash>
 */
function hashPasswordPbkdf2(password, salt, iterations = PBKDF2_DEFAULTS.ITERATIONS, keylen = PBKDF2_DEFAULTS.KEYLEN, digest = PBKDF2_DEFAULTS.DIGEST) {
    return new Promise((resolve, reject) => {
        const cleanPassword = String(password);
        const cleanSalt = String(salt);
        crypto.pbkdf2(cleanPassword, cleanSalt, iterations, keylen, digest, (err, derivedKey) => {
            if (err) return reject(err);
            const hexHash = derivedKey.toString('hex');
            resolve(`pbkdf2-${digest}$${iterations}$${cleanSalt}$${hexHash}`);
        });
    });
}

/**
 * Synchronous password hashing with PBKDF2.
 * Used for seeders and synchronous initializers.
 */
function hashPassword(password, salt, iterations = PBKDF2_DEFAULTS.ITERATIONS) {
    const cleanPassword = String(password);
    const cleanSalt = String(salt);
    const derivedKey = crypto.pbkdf2Sync(cleanPassword, cleanSalt, iterations, PBKDF2_DEFAULTS.KEYLEN, PBKDF2_DEFAULTS.DIGEST);
    return `pbkdf2-${PBKDF2_DEFAULTS.DIGEST}$${iterations}$${cleanSalt}$${derivedKey.toString('hex')}`;
}

/**
 * Legacy single-round SHA-256 hash for backward compatibility checks.
 */
function legacySha256(password, salt) {
    return crypto.createHash('sha256').update(String(password) + String(salt)).digest('hex');
}

/**
 * Verifies a candidate password against a stored hash (supporting both PBKDF2 and legacy SHA-256).
 * Returns { valid: boolean, needsUpgrade: boolean }
 */
async function verifyPassword(password, storedHash, storedSalt) {
    if (!password || !storedHash) {
        return { valid: false, needsUpgrade: false };
    }

    const cleanPass = String(password);
    const cleanStored = String(storedHash).trim();

    if (cleanStored.startsWith('pbkdf2-')) {
        const parts = cleanStored.split('$');
        if (parts.length === 4) {
            const [, iterStr, salt, expectedHex] = parts;
            const iterations = parseInt(iterStr, 10) || PBKDF2_DEFAULTS.ITERATIONS;
            const digest = parts[0].replace('pbkdf2-', '') || 'sha512';
            try {
                const derivedKey = await new Promise((resolve, reject) => {
                    crypto.pbkdf2(cleanPass, salt, iterations, Buffer.byteLength(expectedHex, 'hex'), digest, (err, key) => {
                        if (err) return reject(err);
                        resolve(key);
                    });
                });
                const expectedBuf = Buffer.from(expectedHex, 'hex');
                const valid = expectedBuf.length === derivedKey.length && crypto.timingSafeEqual(expectedBuf, derivedKey);
                return { valid, needsUpgrade: false };
            } catch (e) {
                return { valid: false, needsUpgrade: false };
            }
        }
    }

    // Legacy SHA-256 hash check
    const legacyCalculated = legacySha256(cleanPass, storedSalt || '');
    const isLegacyMatch = timingSafeEqual(legacyCalculated, cleanStored);
    return {
        valid: isLegacyMatch,
        needsUpgrade: isLegacyMatch // If valid on legacy hash, transparent upgrade needed
    };
}

/**
 * Dummy PBKDF2 calculation to prevent account enumeration via timing differences.
 */
async function dummyVerifyPassword() {
    try {
        await new Promise((resolve) => {
            crypto.pbkdf2('dummy_password_timing_pad', 'dummy_salt_timing_pad_16b', PBKDF2_DEFAULTS.ITERATIONS, 64, 'sha512', () => resolve());
        });
    } catch (e) {}
    return { valid: false, needsUpgrade: false };
}

/**
 * Generates a cryptographically strong pseudo-random salt.
 */
function generateSalt(bytes = (config.SECURITY && config.SECURITY.SALT_BYTES) || 16) {
    return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
function generateSecureOtp(length = 6) {
    if (length === 6) {
        return crypto.randomInt(100000, 1000000).toString();
    }
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length);
    return crypto.randomInt(min, max).toString();
}

/**
 * Constant-time string comparison to prevent timing side-channels.
 */
function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validates password complexity against administrative policy.
 * Min 8, Max 128, uppercase, lowercase, digit, special character, no spaces.
 */
function validatePasswordPolicy(password) {
    if (!password || typeof password !== 'string') {
        return { valid: false, message: "Password is required." };
    }
    if (password.length < (config.SECURITY ? config.SECURITY.PASSWORD_MIN_LENGTH : 8)) {
        return { valid: false, message: "Password must be at least 8 characters long." };
    }
    if (password.length > 128) {
        return { valid: false, message: "Password must not exceed 128 characters." };
    }
    if (/\s/.test(password)) {
        return { valid: false, message: "Password must not contain spaces." };
    }
    if (!/[A-Z]/.test(password)) {
        return { valid: false, message: "Password must contain at least one uppercase letter (A-Z)." };
    }
    if (!/[a-z]/.test(password)) {
        return { valid: false, message: "Password must contain at least one lowercase letter (a-z)." };
    }
    if (!/[0-9]/.test(password)) {
        return { valid: false, message: "Password must contain at least one number (0-9)." };
    }
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
        return { valid: false, message: "Password must contain at least one special character." };
    }
    return { valid: true };
}

module.exports = {
    hashPassword,
    hashPasswordPbkdf2,
    legacySha256,
    verifyPassword,
    dummyVerifyPassword,
    generateSalt,
    generateSecureOtp,
    timingSafeEqual,
    validatePasswordPolicy
};
