// controllers/auth.controller.js
// HTTP request handler for authentication, password recovery, session lifecycle, and profile management

const authService = require('../services/auth.service');
const passwordRecoveryService = require('../services/passwordRecovery.service');
const { generateToken } = require('../utils/jwt.util');
const { revokeToken } = require('../middleware/auth.middleware');
const { createCaptcha } = require('../utils/captcha.util');
const config = require('../config/app.config');
const { sendSuccess, sendError, badRequest } = require('../utils/response.util');

class AuthController {
    async login(req, res) {
        const { username, password } = req.body;
        const result = await authService.login(username, password);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }

        const token = generateToken({
            username: result.user.username,
            name: result.user.name,
            role: result.user.role,
            designation: result.user.designation,
            emp_code: result.user.emp_code,
            email: result.user.email || '',
            token_version: result.user.token_version || 1,
            type: 'staff'
        });

        // Set HttpOnly secure token cookie
        if (config.JWT && config.JWT.COOKIE_OPTIONS) {
            res.cookie(config.JWT.COOKIE_NAME || 'token', token, config.JWT.COOKIE_OPTIONS);
        }

        return res.json({ success: true, user: result.user, token });
    }

    async getMe(req, res) {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Not authenticated' });
        }
        const username = req.user.username || req.user.name || req.user.emp_code;
        if (username) {
            const freshUser = await authService.getUserProfile(username);
            if (freshUser) {
                return res.json({ success: true, user: freshUser });
            }
        }
        return res.json({ success: true, user: req.user });
    }

    async logout(req, res) {
        let bearerToken = null;
        if (req.headers.authorization) {
            const parts = req.headers.authorization.split(' ');
            if (parts.length === 2 && /^Bearer$/i.test(parts[0])) {
                bearerToken = parts[1];
            }
        }
        if (bearerToken) {
            revokeToken(bearerToken);
        }
        if (req.cookies && req.cookies.token) {
            revokeToken(req.cookies.token);
        }
        const isProduction = (process.env.NODE_ENV || 'development') === 'production';
        const clearOpts = {
            httpOnly: true,
            secure: isProduction,
            sameSite: 'lax',
            path: '/'
        };
        res.clearCookie(config.JWT.COOKIE_NAME || 'token', clearOpts);
        res.clearCookie('token', clearOpts);
        res.clearCookie(config.JWT.COOKIE_NAME || 'token', { ...clearOpts, path: '/nitra' });
        res.clearCookie('token', { ...clearOpts, path: '/nitra' });
        return res.json({ success: true, message: 'Logged out successfully and token invalidated' });
    }

    async changePassword(req, res) {
        const { username, currentPassword, oldPassword, newPassword } = req.body || {};
        let targetUsername = (username || '').trim();
        // Bind target strictly to authenticated user unless caller is admin or unauthenticated
        if (req.user && req.user.username && req.user.role !== 'admin') {
            targetUsername = req.user.username;
        } else if (!targetUsername && req.user) {
            targetUsername = req.user.username;
        }

        if (!targetUsername) {
            return badRequest(res, 'Username is required.');
        }

        const result = await authService.changePassword(targetUsername, currentPassword || oldPassword, newPassword);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }

        let freshToken = null;
        // If caller changed their own password, issue fresh token with bumped version so active session continues
        if (req.user && (req.user.username === targetUsername || req.user.emp_code === targetUsername)) {
            const crypto = require('crypto');
            freshToken = generateToken({
                sub: targetUsername,
                username: targetUsername,
                role: req.user.role,
                type: 'staff',
                token_version: result.token_version || 1,
                jti: crypto.randomBytes(16).toString('hex')
            });
            res.cookie(config.JWT.COOKIE_NAME || 'token', freshToken, config.JWT.COOKIE_OPTIONS);
        }

        return res.json({ success: true, message: 'Password updated successfully.', token: freshToken });
    }

    async getCaptcha(req, res) {
        const captchaData = createCaptcha();
        return res.json({
            success: true,
            captchaId: captchaData.captchaId,
            svg: captchaData.svg
        });
    }

    async forgotPassword(req, res) {
        const { identifier, username, email, captchaId, captchaAnswer } = req.body || {};
        const targetId = identifier || username || email;

        if (!targetId) {
            return badRequest(res, 'Account identifier (Username, Employee Code, or Email) is required.');
        }

        const result = await passwordRecoveryService.requestOtp({
            identifier: targetId,
            email,
            captchaId,
            captchaAnswer
        });

        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return res.json(result);
    }

    async verifyOtp(req, res) {
        const { identifier, username, email, otp } = req.body || {};
        const targetId = identifier || username || email;

        if (!targetId || !otp) {
            return badRequest(res, 'Account identifier and 6-digit OTP code are required.');
        }

        const result = await passwordRecoveryService.verifyOtp({
            identifier: targetId,
            otp
        });

        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return res.json(result);
    }

    async resetPassword(req, res) {
        const { resetGrant, newPassword, identifier, username, otp } = req.body || {};

        if (resetGrant) {
            const result = await passwordRecoveryService.resetPassword({ resetGrant, newPassword });
            if (!result.success) {
                return sendError(res, result.error, result.status || 400);
            }
            return res.json(result);
        }

        // Direct OTP + new password in one step support
        const targetId = identifier || username;
        if (!targetId || !otp || !newPassword) {
            return badRequest(res, 'Reset grant token (or identifier + OTP) and new password are required.');
        }

        const verifyRes = await passwordRecoveryService.verifyOtp({ identifier: targetId, otp });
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
        return res.json(resetRes);
    }

    async updateProfile(req, res) {
        const { username, name, designation, emp_code, empCode, email, new_username, newUsername } = req.body || {};
        const code = emp_code || empCode;
        const userTarget = (req.user && req.user.role === 'admin' && username) ? username : ((req.user && req.user.username) ? req.user.username : (username || (req.user ? req.user.applicationId : null)));
        const result = await authService.updateProfile(userTarget, { name, designation, emp_code: code, email, new_username, newUsername });
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }

        let freshToken = null;
        if (req.user && (req.user.username === userTarget || req.user.emp_code === userTarget)) {
            const resolvedUsername = (result.user && result.user.username) ? result.user.username : req.user.username;
            const crypto = require('crypto');
            freshToken = generateToken({
                sub: resolvedUsername,
                username: resolvedUsername,
                role: req.user.role,
                type: 'staff',
                token_version: req.user.token_version || 1,
                jti: crypto.randomBytes(16).toString('hex')
            });
            res.cookie(config.JWT.COOKIE_NAME || 'token', freshToken, config.JWT.COOKIE_OPTIONS);
        }

        return res.json({ success: true, user: result.user, token: freshToken });
    }

    async setSecurityQuestion(req, res) {
        const { username, question, answer } = req.body || {};
        const targetUsername = (req.user && req.user.role === 'admin' && username) ? username : ((req.user && req.user.username) ? req.user.username : username);
        const result = await authService.setSecurityQuestion(targetUsername, question, answer);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }
        return res.json({ success: true, message: result.message, questions: result.questions });
    }

    async getSecurityQuestion(req, res) {
        const { username } = req.params;
        const result = await authService.getSecurityQuestion(username);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }
        return res.json({ success: true, data: result });
    }

    async deleteSecurityQuestion(req, res) {
        const { username, questionId } = req.params;
        const targetUsername = (req.user && req.user.username) ? req.user.username : username;
        const result = await authService.deleteSecurityQuestion(targetUsername, questionId);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }
        return res.json({ success: true, message: result.message, questions: result.questions });
    }

    async resetBySecurityQuestion(req, res) {
        const { username, answer, newPassword, questionId, question } = req.body || {};
        const qId = questionId || question || null;
        const result = await authService.resetPasswordBySecurityQuestion(username, answer, newPassword, qId);
        if (!result.success) {
            return sendError(res, result.error, result.status);
        }
        return res.json({ success: true, message: result.message });
    }
}

module.exports = new AuthController();
