// middleware/validation/fileUpload.validation.js
// Multer storage, secure random filename generator, MIME/extension verification, and size checks

const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config/app.config');

// Safe allowed extensions & MIME types inventory
const ALLOWED_CONFIGS = {
    // #app_resume: PDF, DOC, DOCX
    resume: {
        extensions: ['pdf', 'doc', 'docx'],
        mimetypes: [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ],
        maxSize: 2 * 1024 * 1024 // 2MB
    },
    // #app_idproof: PDF, JPG, JPEG, PNG
    idProof: {
        extensions: ['pdf', 'jpg', 'jpeg', 'png'],
        mimetypes: [
            'application/pdf',
            'image/jpeg',
            'image/pjpeg',
            'image/png'
        ],
        maxSize: 2 * 1024 * 1024 // 2MB
    },
    // #dem_doc: PDF, DOC, DOCX, PPT, PPTX
    document: {
        extensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx'],
        mimetypes: [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        ],
        maxSize: 25 * 1024 * 1024 // 25MB
    },
    // #db_restore_file: JSON only
    backup: {
        extensions: ['json'],
        mimetypes: [
            'application/json',
            'text/plain',
            'application/octet-stream'
        ],
        maxSize: 50 * 1024 * 1024 // 50MB
    }
};

/**
 * Generates safe, non-guessable, sanitized file names to avoid path traversal and overwrites.
 */
function createSecureStorage(getDestFolder) {
    return multer.diskStorage({
        destination: (req, file, cb) => {
            const dest = typeof getDestFolder === 'function' ? getDestFolder(file) : getDestFolder;
            cb(null, dest);
        },
        filename: (req, file, cb) => {
            const originalName = file.originalname || 'file';
            const safeBase = originalName.replace(/[^a-zA-Z0-9_\-]/g, '_').substring(0, 30);
            const randomSuffix = crypto.randomBytes(8).toString('hex');
            const ext = path.extname(originalName).toLowerCase().replace(/[^.a-z0-9]/g, '');
            cb(null, `${safeBase}_${Date.now()}_${randomSuffix}${ext}`);
        }
    });
}

/**
 * Strict file filter checking both extension and MIME type.
 */
function createFileFilter(fieldKey) {
    return (req, file, cb) => {
        const allowed = ALLOWED_CONFIGS[file.fieldname] || ALLOWED_CONFIGS[fieldKey];
        if (!allowed) {
            return cb(new Error(`Unrecognized upload field: ${file.fieldname}`), false);
        }

        const ext = (path.extname(file.originalname || '')).toLowerCase().replace('.', '');
        const mime = (file.mimetype || '').toLowerCase();

        const extValid = allowed.extensions.includes(ext);
        const mimeValid = allowed.mimetypes.includes(mime);

        if (!extValid || !mimeValid) {
            return cb(new Error(`Invalid file format for ${file.fieldname}. Allowed extensions: ${allowed.extensions.join(', ')}`), false);
        }

        cb(null, true);
    };
}

// 1. Internship Multi-file Upload Middleware (Resume + ID Proof)
const internshipStorage = createSecureStorage((file) => {
    if (file.fieldname === 'resume') {
        return config.UPLOAD_DIRS.INTERNSHIP_RESUME;
    }
    return config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF;
});

const uploadInternship = multer({
    storage: internshipStorage,
    fileFilter: createFileFilter('resume'),
    limits: {
        fileSize: 2 * 1024 * 1024 // 2MB
    }
}).fields([
    { name: 'resume', maxCount: 1 },
    { name: 'idProof', maxCount: 1 }
]);

// 2. Presentation Deck Upload Middleware
const demoStorage = createSecureStorage(config.UPLOAD_DIRS.PRODUCT_PRESENTATION);
const uploadPresentation = multer({
    storage: demoStorage,
    fileFilter: createFileFilter('document'),
    limits: {
        fileSize: 25 * 1024 * 1024 // 25MB
    }
}).single('document');

// 3. Database Restore JSON Upload Middleware
const backupStorage = createSecureStorage(config.UPLOAD_DIR);
const uploadBackup = multer({
    storage: backupStorage,
    fileFilter: createFileFilter('backup'),
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB
    }
}).single('backup');

module.exports = {
    ALLOWED_CONFIGS,
    uploadInternship,
    uploadPresentation,
    uploadBackup
};
