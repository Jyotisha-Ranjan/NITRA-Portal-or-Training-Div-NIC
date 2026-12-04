// utils/sanitize.js
// Sanitization and XSS-safe encoding utilities for NITRA Portal

/**
 * Encodes special HTML characters into safe HTML entities.
 * Used for context-aware output encoding to eliminate Reflected and Stored XSS.
 */
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')
        .replace(/\//g, '&#x2F;');
}

/**
 * Sanitizes plain-text input by trimming, stripping non-printable control characters,
 * and rejecting or stripping angle brackets.
 */
function sanitizePlainText(str, options = {}) {
    if (typeof str !== 'string') return str;

    const { stripAngleBrackets = false } = options;

    // Remove ASCII control characters (0-31 except tab, newline, carriage return)
    let cleaned = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();

    if (stripAngleBrackets) {
        cleaned = cleaned.replace(/[<>]/g, '');
    }

    return cleaned;
}

/**
 * Whitelist-based HTML sanitizer for rich text (e.g. CMS alert banners, formatted notices).
 * Allows only safe tags (<b>, <i>, <u>, <strong>, <em>, <a>, <span>, <p>, <br>) and safe attributes.
 * Strips all active scripts, iframes, SVGs, objects, and event handlers (onclick, onerror, onload, etc.).
 */
function sanitizeRichText(htmlStr, options = {}) {
    if (!htmlStr || typeof htmlStr !== 'string') return '';

    const {
        allowedTags = ['b', 'i', 'u', 'strong', 'em', 'a', 'span', 'p', 'br'],
        allowedAttributes = {
            'a': ['href', 'title', 'target', 'rel'],
            'span': ['class'],
            'p': ['class']
        }
    } = options;

    let sanitized = htmlStr;

    // 1. Remove dangerous blocks completely (script, style, iframe, object, embed, svg, form, template)
    sanitized = sanitized.replace(/<(script|style|iframe|object|embed|svg|math|form|template)[\s\S]*?<\/\1>/gi, '');
    sanitized = sanitized.replace(/<(script|style|iframe|object|embed|svg|math|form|template)[^>]*\/?>/gi, '');

    // 2. Remove all inline event handlers (e.g. onclick=, onerror=, onload=, onmouseover=)
    sanitized = sanitized.replace(/\son\w+\s*=\s*(?:["'][^"']*["']|[^\s>]+)/gi, '');

    // 3. Remove javascript: and data: pseudo-protocols
    sanitized = sanitized.replace(/(href|src|xlink:href)\s*=\s*["']?\s*(javascript|data|vbscript):[^"'>\s]*/gi, '');

    // 4. Tokenize tags and strip non-whitelisted elements
    const tagPattern = /<\/?([a-z0-9]+)([^>]*)>/gi;
    sanitized = sanitized.replace(tagPattern, (fullTag, tagName, rawAttrs) => {
        const lowerTag = tagName.toLowerCase();

        if (!allowedTags.includes(lowerTag)) {
            return ''; // Strip disallowed tag entirely
        }

        const isClosing = fullTag.startsWith('</');
        if (isClosing) {
            return `</${lowerTag}>`;
        }

        // Parse and filter attributes
        const allowedAttrsForTag = allowedAttributes[lowerTag] || [];
        let cleanAttrs = '';

        if (rawAttrs && allowedAttrsForTag.length > 0) {
            const attrPattern = /([a-z0-9\-]+)\s*=\s*(?:["']([^"']*)["']|([^\s>]+))/gi;
            let match;
            while ((match = attrPattern.exec(rawAttrs)) !== null) {
                const attrName = match[1].toLowerCase();
                const attrVal = match[2] !== undefined ? match[2] : match[3];

                if (allowedAttrsForTag.includes(attrName)) {
                    if (attrName === 'href') {
                        // Ensure href only uses http: or https: or mailto:
                        if (/^(https?:\/\/|mailto:|\/|#)/i.test(attrVal.trim())) {
                            cleanAttrs += ` href="${escapeHtml(attrVal.trim())}"`;
                        }
                    } else if (attrName === 'target' && attrVal === '_blank') {
                        cleanAttrs += ` target="_blank" rel="noopener noreferrer"`;
                    } else if (attrName !== 'rel') {
                        cleanAttrs += ` ${attrName}="${escapeHtml(attrVal.trim())}"`;
                    }
                }
            }
        }

        // For links with target=_blank, ensure rel="noopener noreferrer" is enforced
        if (lowerTag === 'a' && cleanAttrs.includes('target="_blank"') && !cleanAttrs.includes('rel=')) {
            cleanAttrs += ' rel="noopener noreferrer"';
        }

        const isSelfClosing = fullTag.endsWith('/>') || lowerTag === 'br';
        return `<${lowerTag}${cleanAttrs}${isSelfClosing ? ' />' : '>'}`;
    });

    return sanitized.trim();
}

/**
 * Escapes SQL LIKE query wildcards (% and _) to avoid wildcard injection.
 */
function escapeSqlLike(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/([%_\\])/g, '\\$1');
}

/**
 * Recursively sanitizes string properties of an object.
 */
function sanitizeObject(obj) {
    if (!obj || typeof obj !== 'object') return obj;

    if (Array.isArray(obj)) {
        return obj.map(item => sanitizeObject(item));
    }

    const cleaned = {};
    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string') {
            cleaned[key] = sanitizePlainText(value);
        } else if (value && typeof value === 'object') {
            cleaned[key] = sanitizeObject(value);
        } else {
            cleaned[key] = value;
        }
    }
    return cleaned;
}

/**
 * Whitelist-based HTML sanitizer specifically for email format bodies.
 * Allows safe layout and formatting elements:
 * p, br, b, strong, i, em, u, ul, ol, li, h1, h2, h3, h4, a, table, tr, td, th, thead, tbody, span, div, hr, code, pre, img, blockquote
 * Strips scripts, styles with expressions/urls, iframes, objects, forms, and all inline on* handlers and javascript: URLs.
 */
function sanitizeEmailHtml(htmlStr) {
    if (!htmlStr || typeof htmlStr !== 'string') return '';

    let sanitized = htmlStr;

    // 1. Remove dangerous active blocks entirely
    sanitized = sanitized.replace(/<(script|style|iframe|object|embed|svg|math|form|template|applet|meta|link)[\s\S]*?<\/\1>/gi, '');
    sanitized = sanitized.replace(/<(script|style|iframe|object|embed|svg|math|form|template|applet|meta|link)[^>]*\/?>/gi, '');

    // 2. Remove all inline event handlers (e.g. onclick=, onerror=, onload=)
    sanitized = sanitized.replace(/\son\w+\s*=\s*(?:["'][^"']*["']|[^\s>]+)/gi, '');

    // 3. Remove javascript:, vbscript:, and dangerous pseudo-protocols
    sanitized = sanitized.replace(/(href|src|action)\s*=\s*["']?\s*(javascript|vbscript):[^"'>\s]*/gi, '');

    // 4. Allowed tags allowlist
    const allowedTags = [
        'p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li',
        'h1', 'h2', 'h3', 'h4', 'a', 'table', 'tr', 'td', 'th', 'thead', 'tbody',
        'span', 'div', 'img', 'hr', 'code', 'pre', 'blockquote'
    ];

    const allowedAttributes = {
        'a': ['href', 'title', 'target', 'rel', 'style', 'class'],
        'img': ['src', 'alt', 'width', 'height', 'style', 'class'],
        'span': ['style', 'class'],
        'div': ['style', 'class'],
        'p': ['style', 'class'],
        'h1': ['style', 'class'],
        'h2': ['style', 'class'],
        'h3': ['style', 'class'],
        'h4': ['style', 'class'],
        'table': ['style', 'class', 'border', 'cellpadding', 'cellspacing', 'width'],
        'tr': ['style', 'class'],
        'td': ['style', 'class', 'colspan', 'rowspan', 'width', 'align'],
        'th': ['style', 'class', 'colspan', 'rowspan', 'width', 'align'],
        'code': ['style', 'class'],
        'pre': ['style', 'class'],
        'hr': ['style', 'class']
    };

    const tagPattern = /<\/?([a-z0-9]+)([^>]*)>/gi;
    sanitized = sanitized.replace(tagPattern, (fullTag, tagName, rawAttrs) => {
        const lowerTag = tagName.toLowerCase();
        if (!allowedTags.includes(lowerTag)) {
            return ''; // Strip disallowed tag
        }

        const isClosing = fullTag.startsWith('</');
        if (isClosing) {
            return `</${lowerTag}>`;
        }

        const allowedAttrsForTag = allowedAttributes[lowerTag] || [];
        let cleanAttrs = '';

        if (rawAttrs && allowedAttrsForTag.length > 0) {
            const attrPattern = /([a-z0-9\-]+)\s*=\s*(?:["']([^"']*)["']|([^\s>]+))/gi;
            let match;
            while ((match = attrPattern.exec(rawAttrs)) !== null) {
                const attrName = match[1].toLowerCase();
                let attrVal = match[2] !== undefined ? match[2] : match[3];

                if (allowedAttrsForTag.includes(attrName)) {
                    if (attrName === 'href') {
                        // Allow http, https, mailto, relative paths, anchors, and template placeholders
                        if (/^(https?:\/\/|mailto:|\/|#|\{\{)/i.test(attrVal.trim())) {
                            cleanAttrs += ` href="${escapeHtml(attrVal.trim())}"`;
                        }
                    } else if (attrName === 'src') {
                        // Allow http, https, data:image, and relative paths
                        if (/^(https?:\/\/|\/|data:image\/(png|jpeg|jpg|gif|webp);base64,)/i.test(attrVal.trim())) {
                            cleanAttrs += ` src="${escapeHtml(attrVal.trim())}"`;
                        }
                    } else if (attrName === 'target' && attrVal === '_blank') {
                        cleanAttrs += ` target="_blank" rel="noopener noreferrer"`;
                    } else if (attrName === 'style') {
                        // Block dangerous CSS expressions and URLs in style attribute
                        if (!/expression|javascript|behavior|vbscript|-moz-binding/i.test(attrVal)) {
                            cleanAttrs += ` style="${escapeHtml(attrVal.trim())}"`;
                        }
                    } else if (attrName !== 'rel') {
                        cleanAttrs += ` ${attrName}="${escapeHtml(attrVal.trim())}"`;
                    }
                }
            }
        }

        const selfClosingTags = ['br', 'hr', 'img'];
        const isSelf = fullTag.endsWith('/>') || selfClosingTags.includes(lowerTag);
        return `<${lowerTag}${cleanAttrs}${isSelf ? ' />' : '>'}`;
    });

    return sanitized.trim();
}

module.exports = {
    sanitizeEmailHtml,
    escapeHtml,
    sanitizePlainText,
    sanitizeRichText,
    escapeSqlLike,
    sanitizeObject
};
