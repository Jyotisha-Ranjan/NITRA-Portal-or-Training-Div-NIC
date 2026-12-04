// utils/captcha.util.js
// Lightweight, dependency-free server-side SVG CAPTCHA generator and challenge verifier

const crypto = require('crypto');
const { timingSafeEqual } = require('./crypto.util');

const CAPTCHA_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CAPTCHA_TTL_MS = 10 * 60 * 1000; // 10 minutes

// In-memory store for active CAPTCHA challenges
const captchaStore = new Map();

// Periodic pruning of expired challenges
const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, data] of captchaStore.entries()) {
        if (now > data.expiresAt) {
            captchaStore.delete(id);
        }
    }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

/**
 * Generates a random alphanumeric code of given length.
 */
function randomCode(length = 5) {
    let result = '';
    for (let i = 0; i < length; i++) {
        const idx = crypto.randomInt(0, CAPTCHA_CHARS.length);
        result += CAPTCHA_CHARS[idx];
    }
    return result;
}

/**
 * Generates SVG markup for a CAPTCHA challenge.
 */
function generateSvg(text) {
    const width = 160;
    const height = 50;

    // Generate random noise lines
    let lines = '';
    for (let i = 0; i < 4; i++) {
        const x1 = crypto.randomInt(0, width);
        const y1 = crypto.randomInt(0, height);
        const x2 = crypto.randomInt(0, width);
        const y2 = crypto.randomInt(0, height);
        const stroke = ['#cbd5e1', '#94a3b8', '#64748b', '#0284c7'][crypto.randomInt(0, 4)];
        lines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="${crypto.randomInt(2, 6)}" />`;
    }

    // Generate random noise dots
    let dots = '';
    for (let i = 0; i < 25; i++) {
        const cx = crypto.randomInt(5, width - 5);
        const cy = crypto.randomInt(5, height - 5);
        const r = (crypto.randomInt(10, 25) / 10).toFixed(1);
        dots += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#94a3b8" opacity="0.6"/>`;
    }

    // Render characters with slight rotation and vertical offset
    let chars = '';
    const charSpacing = width / (text.length + 1);
    const colors = ['#0f172a', '#1e293b', '#0369a1', '#1d4ed8', '#047857'];

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const x = (i + 0.7) * charSpacing;
        const y = 32 + (crypto.randomInt(-4, 5));
        const rot = crypto.randomInt(-18, 19);
        const color = colors[i % colors.length];
        const fontSize = crypto.randomInt(24, 28);
        chars += `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="bold" fill="${color}" transform="rotate(${rot}, ${x}, ${y})">${char}</text>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; user-select: none;">
        ${dots}
        ${lines}
        ${chars}
    </svg>`;
}

/**
 * Creates a new CAPTCHA challenge and registers it in memory.
 * Returns { captchaId, svg }
 */
function createCaptcha(length = 5) {
    const code = randomCode(length);
    const captchaId = 'cap_' + crypto.randomBytes(16).toString('hex');
    const expiresAt = Date.now() + CAPTCHA_TTL_MS;

    captchaStore.set(captchaId, {
        code: code.toUpperCase(),
        expiresAt
    });

    const svg = generateSvg(code);
    return { captchaId, svg };
}

/**
 * Verifies a user-submitted CAPTCHA response.
 * Single-use: challenge is consumed regardless of success to prevent replay.
 */
function verifyCaptcha(captchaId, userInput) {
    if (!captchaId || typeof captchaId !== 'string') {
        return { valid: false, message: 'CAPTCHA challenge ID is required.' };
    }

    const cleanId = captchaId.trim();
    const stored = captchaStore.get(cleanId);
    // Immediate single-use consumption to prevent replay attacks
    captchaStore.delete(cleanId);

    if (!stored) {
        return { valid: false, message: 'CAPTCHA expired or invalid. Please refresh the CAPTCHA.' };
    }

    if (Date.now() > stored.expiresAt) {
        return { valid: false, message: 'CAPTCHA has expired. Please refresh the CAPTCHA.' };
    }

    if (!userInput || typeof userInput !== 'string') {
        return { valid: false, message: 'CAPTCHA answer is required.' };
    }

    const cleanInput = userInput.trim().toUpperCase();
    const isMatch = timingSafeEqual(cleanInput, stored.code);

    if (!isMatch) {
        return { valid: false, message: 'Incorrect CAPTCHA answer. Please try again.' };
    }

    return { valid: true };
}

module.exports = {
    createCaptcha,
    verifyCaptcha
};

