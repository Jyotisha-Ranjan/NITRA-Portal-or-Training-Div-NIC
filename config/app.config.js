// config/app.config.js
// Central application configuration and environment constants
// Single middleman between environment/secrets and application consumers

const path = require('path');
const crypto = require('crypto');
const { loadEnv } = require('./env');

const ROOT_DIR = path.resolve(__dirname, '..');

// When NODE_ENV === 'test', do not load .env at all (hermetic automated tests)
if (process.env.NODE_ENV !== 'test') {
    loadEnv(path.join(ROOT_DIR, '.env'), process.env);
}

const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');
const UPLOAD_DIRS = {
    PRODUCT_PRESENTATION: path.join(UPLOAD_DIR, 'Product Presentation'),
    INTERNSHIP_RESUME: path.join(UPLOAD_DIR, 'Internship', 'Resume'),
    INTERNSHIP_ID_PROOF: path.join(UPLOAD_DIR, 'Internship', 'ID Proof'),
    INTERNSHIP_NOC: path.join(UPLOAD_DIR, 'Internship', 'NOC'),
    INTERNSHIP_EVALUATION: path.join(UPLOAD_DIR, 'Internship', 'Evaluations'),
    TRAINING_PPT: path.join(UPLOAD_DIR, 'Training', 'PPT'),
    TRAINING_IMAGES: path.join(UPLOAD_DIR, 'Training', 'Images'),
    BOOTCAMP_PPT: path.join(UPLOAD_DIR, 'Bootcamp', 'PPT'),
    BOOTCAMP_IMAGES: path.join(UPLOAD_DIR, 'Bootcamp', 'Images'),
    INHOUSE_PPT: path.join(UPLOAD_DIR, 'Inhouse', 'PPT'),
    INHOUSE_IMAGES: path.join(UPLOAD_DIR, 'Inhouse', 'Images'),
    POSTERS: path.join(UPLOAD_DIR, 'Posters'),
    BROCHURES: path.join(UPLOAD_DIR, 'Brochures'),
    AGENDAS: path.join(UPLOAD_DIR, 'Agendas'),
    ASCENDERS: path.join(UPLOAD_DIR, 'Ascenders'),
    EMAIL_ATTACHMENTS: path.join(UPLOAD_DIR, 'Email Attachments')
};

// ---------------------------------------------------------------------------
// STARTUP VALIDATION & SENSITIVE SECRETS RESOLUTION
// ---------------------------------------------------------------------------
const isProduction = (process.env.NODE_ENV || 'development') === 'production';
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
const knownInsecureFallbacks = [
    'nitra_secure_jwt_secret_key_2026_!@#$',
    'secret',
    'changeme',
    'password'
];

if (isProduction) {
    if (!rawJwtSecret) {
        const fatalMsg = '[FATAL CONFIGURATION ERROR] JWT_SECRET must be set in production. Refusing to start.';
        console.error(fatalMsg);
        throw new Error(fatalMsg);
    }
    if (knownInsecureFallbacks.includes(rawJwtSecret)) {
        const fatalMsg = '[FATAL CONFIGURATION ERROR] JWT_SECRET cannot be a known insecure fallback or placeholder value in production. Refusing to start.';
        console.error(fatalMsg);
        throw new Error(fatalMsg);
    }
    if (rawJwtSecret.length < 32) {
        const fatalMsg = '[FATAL CONFIGURATION ERROR] JWT_SECRET must be at least 32 characters in production. Refusing to start.';
        console.error(fatalMsg);
        throw new Error(fatalMsg);
    }
}

let resolvedJwtSecret = rawJwtSecret;
if (!resolvedJwtSecret) {
    // Non-production fallback: check for persisted dev secret to ensure restart stability (H1)
    const devSecretFile = path.join(ROOT_DIR, '.jwt_secret_dev');
    try {
        if (fs.existsSync(devSecretFile)) {
            const persisted = fs.readFileSync(devSecretFile, 'utf8').trim();
            if (persisted.length >= 32) {
                resolvedJwtSecret = persisted;
            }
        }
    } catch (e) {
        // Fall back to generation if file read fails
    }

    if (!resolvedJwtSecret) {
        resolvedJwtSecret = crypto.randomBytes(32).toString('hex');
        try {
            fs.writeFileSync(devSecretFile, resolvedJwtSecret, { mode: 0o600, encoding: 'utf8' });
        } catch (e) {
            // Safe fallback if filesystem is read-only
        }
    }

    if (process.env.NODE_ENV !== 'test' && process.env.SILENT_LOGS !== 'true') {
        console.warn('[Config Warning] JWT_SECRET is not set in environment; using persisted development secret from .jwt_secret_dev (sessions survive server restarts).');
    }
}

function resolveSmtpPort(portVal) {
    if (portVal === undefined || portVal === null || String(portVal).trim() === '') {
        return 587;
    }
    const parsed = parseInt(String(portVal).trim(), 10);
    if (isNaN(parsed) || parsed < 1 || parsed > 65535) {
        if (process.env.NODE_ENV !== 'test' && process.env.SILENT_LOGS !== 'true') {
            console.warn('[Config Warning] Invalid SMTP_PORT value provided. Must be an integer between 1 and 65535. Falling back to default port 587.');
        }
        return 587;
    }
    return parsed;
}

const smtpUser = (process.env.SMTP_USERNAME || '').trim();
const smtpPass = (process.env.SMTP_PASSWORD || '').trim();

if ((smtpUser && !smtpPass) || (!smtpUser && smtpPass)) {
    if (process.env.NODE_ENV !== 'test' && process.env.SILENT_LOGS !== 'true') {
        const setKey = smtpUser ? 'SMTP_USERNAME' : 'SMTP_PASSWORD';
        const emptyKey = !smtpUser ? 'SMTP_USERNAME' : 'SMTP_PASSWORD';
        console.warn(`[Config Warning] SMTP is partly configured: ${setKey} is set but ${emptyKey} is empty. Both credentials must be set to send email.`);
    }
}

module.exports = {
    PORT: process.env.PORT || 5000,
    NODE_ENV: process.env.NODE_ENV || 'development',
    ROOT_DIR,
    DB_PATH: process.env.DB_PATH || path.join(ROOT_DIR, 'nitra.db'),
    UPLOAD_DIR,
    UPLOAD_DIRS,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
        : ['https://fpoodisha.nic.in', 'http://fpoodisha.nic.in'],
    TRUST_PROXY: process.env.TRUST_PROXY === 'true' || false,
    RATE_LIMIT: {
        WINDOW_MS: 15 * 60 * 1000,
        MAX_REQUESTS: 1000,
        AUTH_MAX_REQUESTS: 60
    },
    SECURITY: {
        PASSWORD_MIN_LENGTH: 8,
        SALT_BYTES: 16,
        PBKDF2: {
            ITERATIONS: 210000,
            KEYLEN: 64,
            DIGEST: 'sha512'
        }
    },
    JWT: {
        SECRET: resolvedJwtSecret,
        EXPIRES_IN: '24h',
        COOKIE_NAME: 'token',
        COOKIE_OPTIONS: {
            httpOnly: true,
            secure: isProduction,
            sameSite: 'lax',
            path: '/',
            maxAge: 24 * 60 * 60 * 1000 // 24 hours
        }
    },
    // SMTP Email Server Configuration:
    // SERVER: SMTP server hostname (default: smtp.gmail.com)
    // PORT: SMTP port (number; 587 for STARTTLS, 465 for SSL)
    // USERNAME: Sending email address from SMTP_USERNAME env variable
    // PASSWORD: 16-character Google App Password from SMTP_PASSWORD env variable
    SMTP: {
        SERVER: (process.env.SMTP_SERVER || '').trim() || 'smtp.gmail.com',
        PORT: resolveSmtpPort(process.env.SMTP_PORT),
        USERNAME: smtpUser,
        PASSWORD: smtpPass,
    },
    INTERN: {
        DEFAULT_PASSWORD: 'nitraintern',
        OTP_EXPIRY_MINUTES: 15,
        CLEANUP_DELAY_DAYS: 15,
        WORKING_HOURS: {
            START: '09:30',
            END: '17:30',
            LATE_THRESHOLD: '10:00'
        }
    },
    APPLICATIONS: {
        REQUIRE_EMAIL_VERIFICATION: false
    }
};
