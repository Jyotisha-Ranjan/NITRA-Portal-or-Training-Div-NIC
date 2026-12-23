// utils/internshipNorm.util.js
// Normalization, IST clock, formatting, and masking helpers for internship applications

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function normalizeName(name) {
    if (!name) return '';
    return String(name)
        .toLowerCase()
        .replace(/[.,;:!?'"`()\[\]{}\-_\/\\]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeDob(dob) {
    if (!dob) return '';
    const str = String(dob).trim();
    if (!str) return '';

    // YYYY-MM-DD (or ISO timestamp starting with YYYY-MM-DD)
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
        const y = isoMatch[1];
        const m = String(isoMatch[2]).padStart(2, '0');
        const d = String(isoMatch[3]).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    // DD-MM-YYYY or DD/MM/YYYY
    const dmyMatch = str.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
    if (dmyMatch) {
        const d = String(dmyMatch[1]).padStart(2, '0');
        const m = String(dmyMatch[2]).padStart(2, '0');
        const y = dmyMatch[3];
        return `${y}-${m}-${d}`;
    }

    // Fallback: attempt Date parse and format UTC date
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().split('T')[0];
    }
    return str.toLowerCase();
}

function normalizeMobile(mobile) {
    if (!mobile) return '';
    const digits = String(mobile).replace(/\D+/g, '');
    if (!digits) return '';
    return digits.length > 10 ? digits.slice(-10) : digits;
}

function normalizeEmail(email) {
    if (!email) return '';
    return String(email).trim().toLowerCase();
}

function normalizeApplicationIdentity({ name, fullName, dob, mobile, email } = {}) {
    return {
        name_norm: normalizeName(name !== undefined ? name : fullName),
        dob_norm: normalizeDob(dob),
        mobile_norm: normalizeMobile(mobile),
        email_norm: normalizeEmail(email)
    };
}

/**
 * Returns current server time in Asia/Kolkata (IST) as YYYY-MM-DD and full ISO-like string with +05:30 offset.
 * Accepts optional override Date (useful for unit/integration testing).
 */
function getNowIST(dateObj = new Date()) {
    const dt = (dateObj instanceof Date) ? dateObj : new Date(dateObj);
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    }).formatToParts(dt);

    const map = {};
    for (const p of parts) {
        map[p.type] = p.value;
    }
    const hh = map.hour === '24' ? '00' : map.hour;
    const dateStr = `${map.year}-${map.month}-${map.day}`;
    const timeStr = `${hh}:${map.minute}:${map.second}`;
    const serverNow = `${dateStr}T${timeStr}+05:30`;
    return { dateStr, timeStr, serverNow };
}

function formatDateDDMonYYYY(isoDate) {
    if (!isoDate) return '';
    const m = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(isoDate);
    const year = m[1];
    const monthIdx = parseInt(m[2], 10) - 1;
    const day = parseInt(m[3], 10);
    if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return String(isoDate);
    return `${day} ${MONTHS_SHORT[monthIdx]} ${year}`;
}

/**
 * Masks an Application ID like NITRA-INT-2026-175 -> NITRA-INT-2026-1**
 */
function maskApplicationId(id) {
    if (!id) return '';
    const str = String(id).trim();
    const lastDash = str.lastIndexOf('-');
    if (lastDash !== -1 && lastDash < str.length - 1) {
        const prefix = str.slice(0, lastDash + 1);
        const suffix = str.slice(lastDash + 1);
        if (suffix.length <= 1) return prefix + '*';
        if (suffix.length === 2) return prefix + suffix[0] + '*';
        return prefix + suffix[0] + '*'.repeat(suffix.length - 1);
    }
    if (str.length <= 3) return '*'.repeat(str.length);
    return str.slice(0, str.length - 2) + '**';
}

module.exports = {
    normalizeName,
    normalizeDob,
    normalizeMobile,
    normalizeEmail,
    normalizeApplicationIdentity,
    getNowIST,
    formatDateDDMonYYYY,
    maskApplicationId
};
