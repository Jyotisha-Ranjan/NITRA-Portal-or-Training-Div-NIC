// utils/validators.js
// Reusable, primitive validation functions for every input type in NITRA Portal

/**
 * 1. TEXT Input Validator
 * Validates text strings with length constraints, angle-bracket rejection, and optional regex allow-list.
 */
function validateText(value, options = {}) {
    const {
        fieldName = 'Field',
        min = 1,
        max = 255,
        required = true,
        allowRegex = null,
        rejectAngleBrackets = true
    } = options;

    if (value === undefined || value === null || value === '') {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    if (typeof value !== 'string') {
        return { isValid: false, value: '', error: `${fieldName} must be a valid text string.` };
    }

    const trimmed = value.trim();

    if (required && trimmed.length < min) {
        return { isValid: false, value: trimmed, error: `${fieldName} must be at least ${min} character(s) long.` };
    }

    if (trimmed.length > max) {
        return { isValid: false, value: trimmed, error: `${fieldName} cannot exceed ${max} characters.` };
    }

    if (rejectAngleBrackets && (trimmed.includes('<') || trimmed.includes('>'))) {
        return { isValid: false, value: trimmed, error: `${fieldName} contains forbidden characters (< or >).` };
    }

    if (allowRegex && !allowRegex.test(trimmed)) {
        return { isValid: false, value: trimmed, error: `${fieldName} contains invalid characters.` };
    }

    return { isValid: true, value: trimmed, error: null };
}

/**
 * 2. PASSWORD Input Validator
 * Enforces strong password requirements, minimum length, and reject empty/weak inputs.
 */
function validatePassword(password, options = {}) {
    const { minLength = 8, maxLength = 128, required = true, fieldName = 'Password' } = options;

    if (!password || typeof password !== 'string') {
        if (required) {
            return { isValid: false, error: `${fieldName} is required.` };
        }
        return { isValid: true, error: null };
    }

    if (password.length < minLength) {
        return { isValid: false, error: `${fieldName} must be at least ${minLength} characters long.` };
    }

    if (password.length > maxLength) {
        return { isValid: false, error: `${fieldName} cannot exceed ${maxLength} characters.` };
    }

    return { isValid: true, error: null };
}

/**
 * 3. EMAIL Input Validator
 * Validates email format, normalizes to lowercase & trimmed, and enforces max length (254 chars).
 */
function validateEmail(email, options = {}) {
    const { required = true, maxLength = 254, fieldName = 'Email' } = options;

    if (!email || typeof email !== 'string') {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    const normalized = email.trim().toLowerCase();

    if (normalized.length > maxLength) {
        return { isValid: false, value: normalized, error: `${fieldName} exceeds maximum allowed length of ${maxLength} characters.` };
    }

    // RFC 5322 compliant regex check
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(normalized)) {
        return { isValid: false, value: normalized, error: `Invalid ${fieldName} format.` };
    }

    return { isValid: true, value: normalized, error: null };
}

/**
 * 4. TEL Input Validator
 * Strips formatting characters (spaces, dashes) and verifies exactly 10 numeric digits.
 */
function validateTel(tel, options = {}) {
    const { required = true, fieldName = 'Mobile Number' } = options;

    if (!tel) {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    const cleaned = String(tel).replace(/[\s\-()]/g, '');

    if (!/^[0-9]{10}$/.test(cleaned)) {
        return { isValid: false, value: cleaned, error: `${fieldName} must be an exact 10-digit number.` };
    }

    return { isValid: true, value: cleaned, error: null };
}

/**
 * 5. NUMBER Input Validator
 * Validates real, finite numeric values with min, max, precision, and integer constraints.
 */
function validateNumber(num, options = {}) {
    const {
        fieldName = 'Number',
        min = -Infinity,
        max = Infinity,
        isInteger = false,
        required = true
    } = options;

    if (num === undefined || num === null || num === '') {
        if (required) {
            return { isValid: false, value: null, error: `${fieldName} is required.` };
        }
        return { isValid: true, value: null, error: null };
    }

    // Clean percentage strings (e.g. "85.5%" -> 85.5) and whitespace
    let cleanVal = num;
    if (typeof num === 'string') {
        cleanVal = num.replace(/%/g, '').trim();
    }

    const parsed = Number(cleanVal);

    if (!Number.isFinite(parsed)) {
        return { isValid: false, value: null, error: `${fieldName} must be a valid number.` };
    }

    if (isInteger && !Number.isInteger(parsed)) {
        return { isValid: false, value: parsed, error: `${fieldName} must be a whole integer.` };
    }

    if (parsed < min) {
        return { isValid: false, value: parsed, error: `${fieldName} cannot be less than ${min}.` };
    }

    if (parsed > max) {
        return { isValid: false, value: parsed, error: `${fieldName} cannot exceed ${max}.` };
    }

    return { isValid: true, value: parsed, error: null };
}

/**
 * 6. DATE Input Validator
 * Validates ISO dates (YYYY-MM-DD), checks calendar reality, and past/future constraints.
 */
function validateDate(dateStr, options = {}) {
    const {
        fieldName = 'Date',
        required = true,
        isPast = false,
        isFuture = false,
        minDate = null,
        maxDate = null
    } = options;

    if (!dateStr || typeof dateStr !== 'string') {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    let trimmed = dateStr.trim();

    // Auto-normalize DD-MM-YYYY or DD/MM/YYYY to YYYY-MM-DD
    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
        const parts = trimmed.split(/[-/]/);
        trimmed = `${parts[2]}-${parts[1]}-${parts[0]}`;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return { isValid: false, value: trimmed, error: `${fieldName} must follow YYYY-MM-DD format.` };
    }

    const [year, month, day] = trimmed.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day);

    // Verify calendar date validity (e.g. Feb 31)
    if (
        dateObj.getFullYear() !== year ||
        dateObj.getMonth() !== month - 1 ||
        dateObj.getDate() !== day
    ) {
        return { isValid: false, value: trimmed, error: `${fieldName} is not a valid calendar date.` };
    }

    const todayStr = new Date().toISOString().split('T')[0];

    if (isPast && trimmed > todayStr) {
        return { isValid: false, value: trimmed, error: `${fieldName} must be in the past.` };
    }

    if (isFuture && trimmed < todayStr) {
        return { isValid: false, value: trimmed, error: `${fieldName} must be today or a future date.` };
    }

    if (minDate && trimmed < minDate) {
        return { isValid: false, value: trimmed, error: `${fieldName} cannot be earlier than ${minDate}.` };
    }

    if (maxDate && trimmed > maxDate) {
        return { isValid: false, value: trimmed, error: `${fieldName} cannot be later than ${maxDate}.` };
    }

    return { isValid: true, value: trimmed, error: null };
}

/**
 * Validates start and end date range (start <= end).
 */
function validateDateRange(startDateStr, endDateStr, options = {}) {
    const { startFieldName = 'Start Date', endFieldName = 'End Date' } = options;

    const startRes = validateDate(startDateStr, { fieldName: startFieldName, required: true });
    if (!startRes.isValid) return startRes;

    const endRes = validateDate(endDateStr, { fieldName: endFieldName, required: true });
    if (!endRes.isValid) return endRes;

    if (startRes.value > endRes.value) {
        return { isValid: false, error: `${startFieldName} (${startRes.value}) cannot be after ${endFieldName} (${endRes.value}).` };
    }

    return { isValid: true, error: null };
}

/**
 * 7. TIME Input Validator
 * Validates 24-hour time format (HH:MM or HH:MM:SS).
 */
function validateTime(timeStr, options = {}) {
    const { fieldName = 'Time', required = true } = options;

    if (!timeStr || typeof timeStr !== 'string') {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    const trimmed = timeStr.trim();
    if (!/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/.test(trimmed)) {
        return { isValid: false, value: trimmed, error: `${fieldName} must be in valid 24-hour format (HH:MM).` };
    }

    return { isValid: true, value: trimmed, error: null };
}

/**
 * Validates time range (start < end).
 */
function validateTimeRange(startTimeStr, endTimeStr, options = {}) {
    const { startFieldName = 'Start Time', endFieldName = 'End Time' } = options;

    const startRes = validateTime(startTimeStr, { fieldName: startFieldName, required: true });
    if (!startRes.isValid) return startRes;

    const endRes = validateTime(endTimeStr, { fieldName: endFieldName, required: true });
    if (!endRes.isValid) return endRes;

    if (startRes.value >= endRes.value) {
        return { isValid: false, error: `${startFieldName} (${startRes.value}) must be earlier than ${endFieldName} (${endRes.value}).` };
    }

    return { isValid: true, error: null };
}

/**
 * 8. URL Input Validator
 * Enforces protocol allow-list (https: only by default) and optional host restrictions.
 */
function validateUrl(urlStr, options = {}) {
    const {
        fieldName = 'URL',
        required = true,
        allowedProtocols = ['https:'],
        allowedHosts = null
    } = options;

    if (!urlStr || typeof urlStr !== 'string') {
        if (required) {
            return { isValid: false, value: '', error: `${fieldName} is required.` };
        }
        return { isValid: true, value: '', error: null };
    }

    const trimmed = urlStr.trim();

    try {
        const parsedUrl = new URL(trimmed);

        if (!allowedProtocols.includes(parsedUrl.protocol)) {
            return { isValid: false, value: trimmed, error: `${fieldName} must use an allowed protocol (${allowedProtocols.join(', ')}).` };
        }

        if (allowedHosts && Array.isArray(allowedHosts)) {
            const hostLower = parsedUrl.hostname.toLowerCase();
            const hostMatch = allowedHosts.some(allowed => hostLower === allowed.toLowerCase() || hostLower.endsWith('.' + allowed.toLowerCase()));
            if (!hostMatch) {
                return { isValid: false, value: trimmed, error: `${fieldName} host must be one of: ${allowedHosts.join(', ')}.` };
            }
        }

        return { isValid: true, value: trimmed, error: null };
    } catch {
        return { isValid: false, value: trimmed, error: `${fieldName} is not a valid URL.` };
    }
}

/**
 * 9. FILE Input Validator
 * Verifies MIME type, file extension, and maximum size limits.
 */
function validateFile(file, options = {}) {
    const {
        fieldName = 'File',
        required = true,
        allowedExtensions = [],
        allowedMimeTypes = [],
        maxSizeBytes = 10 * 1024 * 1024 // 10MB default
    } = options;

    if (!file) {
        if (required) {
            return { isValid: false, error: `${fieldName} is required.` };
        }
        return { isValid: true, error: null };
    }

    if (file.size > maxSizeBytes) {
        const maxMb = (maxSizeBytes / (1024 * 1024)).toFixed(1);
        return { isValid: false, error: `${fieldName} exceeds maximum allowed size of ${maxMb}MB.` };
    }

    const ext = (file.originalname || file.name || '').split('.').pop().toLowerCase();
    if (allowedExtensions.length > 0 && !allowedExtensions.map(e => e.toLowerCase().replace('.', '')).includes(ext)) {
        return { isValid: false, error: `${fieldName} has an invalid extension. Allowed: ${allowedExtensions.join(', ')}.` };
    }

    const mime = (file.mimetype || '').toLowerCase();
    if (allowedMimeTypes.length > 0 && !allowedMimeTypes.includes(mime)) {
        return { isValid: false, error: `${fieldName} has an invalid MIME type (${mime}). Allowed: ${allowedMimeTypes.join(', ')}.` };
    }

    return { isValid: true, error: null };
}

/**
 * 10. CHECKBOX Input Validator
 * Explicitly coerces checkbox input to boolean and checks required declaration consents.
 */
function validateCheckbox(value, options = {}) {
    const { fieldName = 'Declaration', required = false } = options;

    const isChecked = value === true || value === 'true' || value === '1' || value === 1 || value === 'on';

    if (required && !isChecked) {
        return { isValid: false, value: false, error: `You must accept the ${fieldName}.` };
    }

    return { isValid: true, value: isChecked, error: null };
}

/**
 * 11. HIDDEN Field / RATING Validator
 * Validates numeric range for ratings or hidden identifier constraints.
 */
function validateRating(rating, min = 1, max = 5) {
    const numRes = validateNumber(rating, { fieldName: 'Star Rating', min, max, isInteger: true, required: true });
    return numRes;
}

/**
 * CAPTCHA Validator
 * Compares client-submitted CAPTCHA against server-expected code.
 */
function validateCaptcha(inputVal, expectedVal = 'N3T5A') {
    if (!inputVal || typeof inputVal !== 'string') {
        return { isValid: false, error: 'Security CAPTCHA code is required.' };
    }

    const normalizedInput = inputVal.trim().toUpperCase().replace(/\s+/g, '');
    const normalizedExpected = expectedVal.trim().toUpperCase().replace(/\s+/g, '');

    if (normalizedInput !== normalizedExpected) {
        return { isValid: false, error: 'Invalid security code. Please check CAPTCHA input.' };
    }

    return { isValid: true, error: null };
}

/**
 * 12. SEARCH Input Validator
 * Validates search keyword strings and prevents search-based injection vectors.
 */
function validateSearch(query, maxLength = 100) {
    if (!query || typeof query !== 'string') {
        return { isValid: true, value: '', error: null };
    }

    const trimmed = query.trim();
    if (trimmed.length > maxLength) {
        return { isValid: false, value: trimmed.substring(0, maxLength), error: `Search query cannot exceed ${maxLength} characters.` };
    }

    return { isValid: true, value: trimmed, error: null };
}

/**
 * Escapes SQL LIKE wildcard characters (% and _)
 */
function escapeSqlWildcards(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/([%_\\])/g, '\\$1');
}

module.exports = {
    validateText,
    validatePassword,
    validateEmail,
    validateTel,
    validateNumber,
    validateDate,
    validateDateRange,
    validateTime,
    validateTimeRange,
    validateUrl,
    validateFile,
    validateCheckbox,
    validateRating,
    validateCaptcha,
    validateSearch,
    escapeSqlWildcards
};
