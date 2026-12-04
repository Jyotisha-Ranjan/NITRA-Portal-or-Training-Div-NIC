// services/passwordRecovery.service.js
// Unified 3-step password recovery subsystem for all user roles (Staff & Intern Candidates)

const crypto = require('crypto');
const db = require('../config/database');
const config = require('../config/app.config');
const emailService = require('./email.service');
const {
    hashPassword,
    hashPasswordPbkdf2,
    generateSalt,
    generateSecureOtp,
    timingSafeEqual,
    validatePasswordPolicy
} = require('../utils/crypto.util');
const { verifyCaptcha } = require('../utils/captcha.util');
const { clearUserCache } = require('../middleware/auth.middleware');

const OTP_EXPIRY_MINUTES = (config.INTERN && config.INTERN.OTP_EXPIRY_MINUTES) || 15;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds

class PasswordRecoveryService {
    /**
     * Step 1: Request password reset OTP with optional CAPTCHA verification.
     * Returns a uniform generic response regardless of whether the account exists.
     */
    async requestOtp({ identifier, email, captchaId, captchaAnswer }) {
        if (!identifier || typeof identifier !== 'string') {
            return { success: false, status: 400, error: 'Account identifier (Username, Employee Code, or Application ID) is required.' };
        }

        // Verify CAPTCHA if provided
        if (captchaId) {
            const capCheck = verifyCaptcha(captchaId, captchaAnswer);
            if (!capCheck.valid) {
                return { success: false, status: 400, error: capCheck.message };
            }
        }

        const cleanId = identifier.trim();
        const now = new Date().toISOString();
        const nowMs = Date.now();
        const isTest = process.env.NODE_ENV === 'test' || (process.env.DB_PATH && process.env.DB_PATH.includes('test_'));

        // 1. Look up target account (Staff or Intern)
        let accountType = 'staff';
        let targetIdentifier = null;
        let recipientEmail = null;
        let recipientName = 'User';

        // Check intern store first if ID matches pattern
        if (/^NITRA-INT-/i.test(cleanId)) {
            accountType = 'intern';
            const intern = await db.get("SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)", [cleanId]);
            if (intern && intern.status === 'active') {
                const app = await db.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [cleanId]);
                if (app && app.email) {
                    targetIdentifier = intern.application_id;
                    recipientEmail = app.email;
                    recipientName = app.name || 'Intern Candidate';
                }
            }
        } else {
            // Check users store: match username, emp_code, or registered email
            const user = await db.get(
                "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?) OR (email IS NOT NULL AND LOWER(email) = LOWER(?))",
                [cleanId, cleanId, cleanId]
            );
            if (user && user.is_active !== 0) {
                targetIdentifier = user.username;
                recipientEmail = user.email || (email ? email.trim() : null);
                recipientName = user.name || user.username;
                accountType = 'staff';
            }
        }

        // If targetIdentifier not found yet by cleanId, attempt lookup via explicit email parameter
        if (!targetIdentifier && email && typeof email === 'string' && email.trim()) {
            const cleanEmail = email.trim().toLowerCase();
            const userByEmail = await db.get(
                "SELECT * FROM users WHERE email IS NOT NULL AND LOWER(email) = LOWER(?)",
                [cleanEmail]
            );
            if (userByEmail && userByEmail.is_active !== 0) {
                targetIdentifier = userByEmail.username;
                recipientEmail = userByEmail.email;
                recipientName = userByEmail.name || userByEmail.username;
                accountType = 'staff';
            }
        }

        // If email was explicitly passed, verify it matches
        if (recipientEmail && email && email.trim().toLowerCase() !== recipientEmail.toLowerCase()) {
            // Uniform generic response to prevent verification leaks
            return {
                success: true,
                message: 'If a matching active account was found, a 6-digit verification code has been dispatched to your registered email address.'
            };
        }

        let generatedOtp = null;

        // If active account exists with email, check cooldown and dispatch OTP
        if (targetIdentifier && recipientEmail) {
            // Check 60-second cooldown on active OTPs for this account
            const recentToken = await db.get(
                `SELECT created_at FROM otp_tokens 
                 WHERE LOWER(application_id) = LOWER(?) 
                   AND used = 0 AND expires_at > ?
                 ORDER BY created_at DESC LIMIT 1`,
                [targetIdentifier, now]
            );

            if (recentToken && recentToken.created_at) {
                const tokenAge = nowMs - new Date(recentToken.created_at).getTime();
                if (tokenAge < RESEND_COOLDOWN_MS) {
                    const waitSecs = Math.ceil((RESEND_COOLDOWN_MS - tokenAge) / 1000);
                    return {
                        success: false,
                        status: 429,
                        error: `Please wait ${waitSecs} seconds before requesting another verification code.`
                    };
                }
            }

            // Invalidate any existing unused OTPs for this identifier
            await db.run(
                `UPDATE otp_tokens SET used = 1 
                 WHERE LOWER(application_id) = LOWER(?) AND used = 0`,
                [targetIdentifier]
            );

            generatedOtp = generateSecureOtp(6);
            const salt = generateSalt();
            const otpHash = hashPassword(generatedOtp, salt);
            const expiresAt = new Date(nowMs + OTP_EXPIRY_MINUTES * 60 * 1000).toISOString();
            const tokenId = `otp_${nowMs}_${crypto.randomBytes(4).toString('hex')}`;

            try {
                await db.run(
                    `INSERT INTO otp_tokens (id, application_id, otp_hash, salt, purpose, expires_at, used, created_at, account_type, account_key, attempts)
                     VALUES (?, ?, ?, ?, 'password_reset', ?, 0, ?, ?, ?, 0)`,
                    [tokenId, targetIdentifier, otpHash, salt, expiresAt, now, accountType, targetIdentifier]
                );
            } catch (err) {
                // Baseline schema fallback (columns: id, application_id, otp_hash, salt, purpose, expires_at, used, created_at)
                await db.run(
                    `INSERT INTO otp_tokens (id, application_id, otp_hash, salt, purpose, expires_at, used, created_at)
                     VALUES (?, ?, ?, ?, 'password_reset', ?, 0, ?)`,
                    [tokenId, targetIdentifier, otpHash, salt, expiresAt, now]
                );
            }

            // Dispatch notification email
            try {
                if (accountType === 'intern') {
                    emailService.sendByMethod('intern_otp', recipientEmail, {
                        otp: generatedOtp,
                        name: recipientName,
                        applicationId: targetIdentifier,
                        expiryMinutes: OTP_EXPIRY_MINUTES
                    }).catch(e => {
                        console.error('[Email Dispatch] Failed to send recovery OTP to intern:', e.message);
                    });
                } else {
                    emailService.sendByMethod('staff_otp', recipientEmail, {
                        otp: generatedOtp,
                        name: recipientName,
                        username: targetIdentifier,
                        expiryMinutes: OTP_EXPIRY_MINUTES
                    }).catch(e => {
                        console.error('[Email Dispatch] Failed to send recovery OTP to staff:', e.message);
                    });
                }
            } catch (e) {
                console.error('[Email Dispatch] Failed to send recovery OTP:', e.message);
            }
        }

        const masked = recipientEmail ? recipientEmail.replace(/(.{2})(.*)(@.*)/, '$1***$3') : '';

        const isDev = process.env.NODE_ENV !== 'production' || isTest;
        return {
            success: true,
            message: 'If a matching active account was found, a 6-digit verification code has been dispatched to your registered email address.',
            maskedEmail: masked || undefined,
            debug_otp: isDev ? generatedOtp : undefined
        };
    }

    /**
     * Step 2: Verify OTP code and issue a short-lived single-use password_reset_grant token.
     */
    async verifyOtp({ identifier, otp }) {
        if (!identifier || !otp) {
            return { success: false, status: 400, error: 'Account identifier and 6-digit OTP code are required.' };
        }

        const cleanId = String(identifier).trim();
        const cleanOtp = String(otp).trim();
        const now = new Date().toISOString();

        let targetKey = cleanId;
        const matchingUser = await db.get(
            "SELECT username FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?) OR (email IS NOT NULL AND LOWER(email) = LOWER(?))",
            [cleanId, cleanId, cleanId]
        );
        if (matchingUser) {
            targetKey = matchingUser.username;
        }

        const tokenRecord = await db.get(
            `SELECT * FROM otp_tokens 
             WHERE (LOWER(application_id) = LOWER(?) OR LOWER(application_id) = LOWER(?)) 
               AND used = 0 AND expires_at > ?
             ORDER BY created_at DESC LIMIT 1`,
            [cleanId, targetKey, now]
        );

        if (!tokenRecord) {
            return { success: false, status: 400, error: 'Invalid or expired verification code. Please request a new code.' };
        }

        // Check failure lockout attempts
        if (typeof tokenRecord.attempts !== 'undefined' && (tokenRecord.attempts || 0) >= MAX_OTP_ATTEMPTS) {
            await db.run("UPDATE otp_tokens SET used = 1 WHERE id = ?", [tokenRecord.id]);
            return { success: false, status: 400, error: 'Too many incorrect attempts. This code has been invalidated. Please request a new code.' };
        }

        const computedHash = hashPassword(cleanOtp, tokenRecord.salt);
        const isMatch = timingSafeEqual(computedHash, tokenRecord.otp_hash);

        if (!isMatch) {
            const nextAttempts = (tokenRecord.attempts || 0) + 1;
            if (nextAttempts >= MAX_OTP_ATTEMPTS) {
                try {
                    await db.run("UPDATE otp_tokens SET attempts = ?, used = 1 WHERE id = ?", [nextAttempts, tokenRecord.id]);
                } catch (e) {
                    await db.run("UPDATE otp_tokens SET used = 1 WHERE id = ?", [tokenRecord.id]);
                }
                return { success: false, status: 400, error: 'Too many incorrect attempts. This code has been invalidated. Please request a new code.' };
            } else {
                try {
                    await db.run("UPDATE otp_tokens SET attempts = ? WHERE id = ?", [nextAttempts, tokenRecord.id]);
                } catch (e) {}
                const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
                return { success: false, status: 400, error: `Incorrect code entered. ${remaining} attempt(s) remaining.` };
            }
        }

        // OTP verified successfully: mark used and generate single-use grant token
        await db.run("UPDATE otp_tokens SET used = 1 WHERE id = ?", [tokenRecord.id]);

        const grantToken = 'grant_' + crypto.randomBytes(32).toString('hex');
        const grantExpiresAt = Date.now() + 15 * 60 * 1000; // 15-minute validity
        const targetUserId = tokenRecord.account_key || tokenRecord.application_id;
        const grantAccountType = tokenRecord.account_type || (cleanId.startsWith('NITRA-INT-') ? 'intern' : 'staff');

        await db.run(
            `INSERT INTO password_reset_grants (grant_token, user_id, account_type, expires_at, used, created_at)
             VALUES (?, ?, ?, ?, 0, ?)`,
            [grantToken, targetUserId, grantAccountType, grantExpiresAt, new Date().toISOString()]
        );

        return {
            success: true,
            message: 'Verification code confirmed. You may now set your new password.',
            resetGrant: grantToken
        };
    }

    /**
     * Step 3: Complete password reset using valid resetGrant token.
     */
    async resetPassword({ resetGrant, newPassword }) {
        if (!resetGrant || !newPassword) {
            return { success: false, status: 400, error: 'Reset grant token and new password are required.' };
        }

        const cleanGrant = String(resetGrant).trim();
        const nowMs = Date.now();

        const grant = await db.get(
            `SELECT * FROM password_reset_grants WHERE grant_token = ? AND used = 0 AND expires_at > ?`,
            [cleanGrant, nowMs]
        );

        if (!grant) {
            return { success: false, status: 400, error: 'Invalid or expired password reset grant. Please restart the recovery process.' };
        }

        const policy = validatePasswordPolicy(newPassword);
        if (!policy.valid) {
            return { success: false, status: 400, error: policy.message };
        }

        const newSalt = generateSalt();
        const newHash = await hashPasswordPbkdf2(String(newPassword).trim(), newSalt);

        let targetEmail = null;
        let targetName = null;

        if (grant.account_type === 'intern') {
            const intern = await db.get("SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)", [grant.user_id]);
            if (!intern) {
                return { success: false, status: 404, error: 'Target intern account not found.' };
            }
            try {
                const nextTokenVersion = (intern.token_version || 1) + 1;
                await db.run(
                    `UPDATE interns 
                     SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ?, failed_attempts = 0, locked_until = 0 
                     WHERE application_id = ?`,
                    [newHash, newSalt, nextTokenVersion, intern.application_id]
                );
            } catch (e) {
                await db.run(
                    `UPDATE interns 
                     SET passwordHash = ?, salt = ?, must_change_password = 0 
                     WHERE application_id = ?`,
                    [newHash, newSalt, intern.application_id]
                );
            }
            const app = await db.get("SELECT email, name FROM applications WHERE LOWER(id) = LOWER(?)", [intern.application_id]);
            if (app) {
                targetEmail = app.email;
                targetName = app.name;
            }
            clearUserCache(intern.application_id);
        } else {
            const user = await db.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?)", [grant.user_id]);
            if (!user) {
                return { success: false, status: 404, error: 'Target user account not found.' };
            }
            try {
                const nextTokenVersion = (user.token_version || 1) + 1;
                await db.run(
                    `UPDATE users 
                     SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ?, failed_attempts = 0, locked_until = 0 
                     WHERE username = ?`,
                    [newHash, newSalt, nextTokenVersion, user.username]
                );
            } catch (e) {
                await db.run(
                    `UPDATE users 
                     SET passwordHash = ?, salt = ?, must_change_password = 0 
                     WHERE username = ?`,
                    [newHash, newSalt, user.username]
                );
            }
            targetEmail = user.email;
            targetName = user.name;
            clearUserCache(user.username);
        }

        // Single-use: Mark grant as consumed
        await db.run("UPDATE password_reset_grants SET used = 1 WHERE grant_token = ?", [cleanGrant]);

        // Send password change confirmation notification
        if (targetEmail) {
            try {
                emailService.sendByMethod('password_changed', targetEmail, {
                    name: targetName || grant.user_id,
                    username: grant.user_id,
                    date: new Date().toLocaleString()
                }).catch(e => {
                    console.error('[Email Dispatch] Failed to send password changed notice:', e.message);
                });
            } catch (e) {}
        }

        return {
            success: true,
            message: 'Password reset successfully. You may now log in with your new credentials.'
        };
    }
}

module.exports = new PasswordRecoveryService();

