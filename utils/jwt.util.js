// utils/jwt.util.js
// Cookie-based JWT signing, token generation and verification

const jwt = require('jsonwebtoken');
const config = require('../config/app.config');

function generateToken(payload) {
    return jwt.sign(payload, config.JWT.SECRET, {
        expiresIn: config.JWT.EXPIRES_IN
    });
}

function verifyToken(token) {
    try {
        return jwt.verify(token, config.JWT.SECRET);
    } catch (err) {
        return null;
    }
}

function verifyTokenDetails(token) {
    try {
        const decoded = jwt.verify(token, config.JWT.SECRET);
        return { valid: true, decoded };
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return { valid: false, reason: 'EXPIRED', error: err };
        }
        return { valid: false, reason: 'BAD_SIGNATURE', error: err };
    }
}

module.exports = {
    generateToken,
    verifyToken,
    verifyTokenDetails
};
