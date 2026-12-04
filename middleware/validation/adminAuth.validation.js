// middleware/validation/adminAuth.validation.js
// Validation middleware for Admin authentication & password change workflows

const { validateText, validatePassword } = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates Admin Login input fields: #ad_user, #ad_pass
 */
function validateAdminLogin(req, res, next) {
    const { username, password } = req.body || {};

    const userRes = validateText(username, {
        fieldName: 'Username',
        min: 2,
        max: 50,
        required: true,
        allowRegex: /^[a-zA-Z0-9_\-\.\s]+$/
    });
    if (!userRes.isValid) {
        return badRequest(res, userRes.error);
    }

    const passRes = validatePassword(password, {
        fieldName: 'Password',
        minLength: 1, // Allow existing passwords, validated against hash
        required: true
    });
    if (!passRes.isValid) {
        return badRequest(res, passRes.error);
    }

    req.body.username = userRes.value;
    next();
}

/**
 * Validates Password Change input fields: #sys_cp_current, #sys_cp_new, #sys_cp_confirm
 */
function validateChangePassword(req, res, next) {
    const { username, currentPassword, oldPassword, newPassword, confirmPassword } = req.body || {};
    const effectiveCurrent = currentPassword || oldPassword;

    const userRes = validateText(username, {
        fieldName: 'Username',
        min: 2,
        max: 50,
        required: true
    });
    if (!userRes.isValid) {
        return badRequest(res, userRes.error);
    }

    const currPassRes = validatePassword(effectiveCurrent, {
        fieldName: 'Current Password',
        minLength: 1,
        required: true
    });
    if (!currPassRes.isValid) {
        return badRequest(res, currPassRes.error);
    }

    const newPassRes = validatePassword(newPassword, {
        fieldName: 'New Password',
        minLength: 8,
        maxLength: 128,
        required: true
    });
    if (!newPassRes.isValid) {
        return badRequest(res, newPassRes.error);
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
        return badRequest(res, 'New password and confirmation password do not match.');
    }

    req.body.username = userRes.value;
    next();
}

module.exports = {
    validateAdminLogin,
    validateChangePassword
};
