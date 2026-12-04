// controllers/intern.controller.js
// Authentication, profile management, and password reset controller for intern users

const internService = require('../services/intern.service');
const passwordRecoveryService = require('../services/passwordRecovery.service');
const { generateToken } = require('../utils/jwt.util');
const config = require('../config/app.config');
const { sendSuccess, sendError, badRequest, unauthorized } = require('../utils/response.util');
const { revokeToken } = require('../middleware/auth.middleware');

class InternController {
    async login(req, res) {
        const { applicationId, password } = req.body || {};
        if (!applicationId || !password) {
            return badRequest(res, 'Application ID and Password are required.');
        }

        const authResult = await internService.authenticateIntern(applicationId, password);
        if (!authResult.success) {
            return unauthorized(res, authResult.error || 'Invalid credentials');
        }

        const intern = authResult.intern;
        const app = authResult.application;

        const tokenPayload = {
            id: intern.id,
            applicationId: intern.application_id,
            name: app.name,
            email: app.email,
            role: 'intern',
            type: 'intern',
            token_version: intern.token_version || 1
        };

        const token = generateToken(tokenPayload);

        // Set HttpOnly cookie
        if (config.JWT && config.JWT.COOKIE_NAME) {
            res.cookie(config.JWT.COOKIE_NAME, token, config.JWT.COOKIE_OPTIONS);
        }

        return sendSuccess(res, {
            message: 'Login successful',
            token,
            user: {
                id: intern.id,
                applicationId: intern.application_id,
                name: app.name,
                email: app.email,
                role: 'intern',
                must_change_password: intern.must_change_password,
                token_version: intern.token_version || 1
            }
        }, 200);
    }

    async getProfile(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.query.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID is required');

        try {
            const profile = await internService.getInternProfile(applicationId);
            return sendSuccess(res, profile, 200);
        } catch (err) {
            return sendError(res, err.message, 404);
        }
    }

    async changePassword(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.body.applicationId;
        const { oldPassword, newPassword } = req.body || {};

        if (!applicationId || !oldPassword || !newPassword) {
            return badRequest(res, 'Application ID, current password, and new password are required.');
        }

        try {
            const result = await internService.changePassword(applicationId, oldPassword, newPassword);
            let freshToken = null;
            if (req.user && req.user.applicationId === applicationId) {
                const crypto = require('crypto');
                freshToken = generateToken({
                    sub: applicationId,
                    applicationId,
                    role: 'intern',
                    type: 'intern',
                    token_version: result.token_version || 1,
                    jti: crypto.randomBytes(16).toString('hex')
                });
                if (config.JWT && config.JWT.COOKIE_NAME) {
                    res.cookie(config.JWT.COOKIE_NAME, freshToken, config.JWT.COOKIE_OPTIONS);
                }
            }
            return sendSuccess(res, { ...result, token: freshToken }, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async requestOTP(req, res) {
        const { applicationId, email, captchaId, captchaAnswer } = req.body || {};
        if (!applicationId) return badRequest(res, 'Application ID is required');

        try {
            const result = await passwordRecoveryService.requestOtp({
                identifier: applicationId,
                email,
                captchaId,
                captchaAnswer
            });
            if (!result.success) {
                return sendError(res, result.error, result.status || 400);
            }
            const isTest = process.env.NODE_ENV === 'test' || (process.env.DB_PATH && process.env.DB_PATH.includes('test_'));
            if (isTest && result.debug_otp) {
                result.otp = result.debug_otp;
            }
            return sendSuccess(res, result, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async resetPassword(req, res) {
        const { applicationId, otp, newPassword, resetGrant } = req.body || {};

        try {
            if (resetGrant) {
                const result = await passwordRecoveryService.resetPassword({ resetGrant, newPassword });
                if (!result.success) return sendError(res, result.error, result.status || 400);
                return sendSuccess(res, result, 200);
            }

            if (!applicationId || !otp || !newPassword) {
                return badRequest(res, 'Application ID, OTP, and new password are required.');
            }

            // Verify OTP first, then reset password
            const verifyRes = await passwordRecoveryService.verifyOtp({ identifier: applicationId, otp });
            if (!verifyRes.success) {
                return sendError(res, verifyRes.error, verifyRes.status || 400);
            }

            const resetRes = await passwordRecoveryService.resetPassword({
                resetGrant: verifyRes.resetGrant,
                newPassword
            });
            if (!resetRes.success) {
                return sendError(res, resetRes.error, resetRes.status || 400);
            }

            return sendSuccess(res, resetRes, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async logout(req, res) {
        let token = req.cookies ? req.cookies.token : null;
        if (!token && req.headers.authorization) {
            const parts = req.headers.authorization.split(' ');
            if (parts.length === 2 && /^Bearer$/i.test(parts[0])) {
                token = parts[1];
            }
        }
        if (token) {
            revokeToken(token);
        }
        if (config.JWT && config.JWT.COOKIE_NAME) {
            const isProduction = (process.env.NODE_ENV || 'development') === 'production';
            const clearOpts = {
                httpOnly: true,
                secure: isProduction,
                sameSite: 'lax',
                path: '/'
            };
            res.clearCookie(config.JWT.COOKIE_NAME, clearOpts);
            res.clearCookie('token', clearOpts);
            res.clearCookie(config.JWT.COOKIE_NAME, { ...clearOpts, path: '/nitra' });
            res.clearCookie('token', { ...clearOpts, path: '/nitra' });
        }
        return sendSuccess(res, { message: 'Logged out successfully and token invalidated' }, 200);
    }
}

module.exports = new InternController();
