// middleware/upload.middleware.js
// Multer file upload routing for Product Presentation, Internship, Training, Events, Posters, Brochures, Agendas & Ascenders

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config/app.config');
const crypto = require('crypto');

// Ensure all upload directories exist
Object.values(config.UPLOAD_DIRS).forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
});

// Storage for Internship uploads: Resume, ID Proof, and NOC
const internshipStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (file.fieldname === 'resume') {
            cb(null, config.UPLOAD_DIRS.INTERNSHIP_RESUME);
        } else if (file.fieldname === 'idProof' || file.fieldname === 'id_proof') {
            cb(null, config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF);
        } else if (file.fieldname === 'noc' || file.fieldname === 'bonafide') {
            cb(null, config.UPLOAD_DIRS.INTERNSHIP_NOC);
        } else {
            cb(null, config.UPLOAD_DIR);
        }
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = Date.now() + '_' + baseName + ext;
        cb(null, uniqueName);
    }
});

// Storage for Product Presentation uploads
const presentationStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, config.UPLOAD_DIRS.PRODUCT_PRESENTATION);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = Date.now() + '_' + baseName + ext;
        cb(null, uniqueName);
    }
});

// File filter for documents and image proofs
const fileFilter = (req, file, cb) => {
    const allowedExts = ['.pdf', '.jpg', '.jpeg', '.png', '.doc', '.docx', '.ppt', '.pptx'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExts.includes(ext)) {
        cb(null, true);
    } else {
        cb(new Error("Unsupported file type " + ext + ". Allowed types: " + allowedExts.join(', ')), false);
    }
};

const uploadInternshipFiles = multer({
    storage: internshipStorage,
    fileFilter,
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit per file
}).fields([
    { name: 'resume', maxCount: 1 },
    { name: 'idProof', maxCount: 1 },
    { name: 'id_proof', maxCount: 1 },
    { name: 'noc', maxCount: 1 },
    { name: 'bonafide', maxCount: 1 }
]);

const uploadPresentationFile = multer({
    storage: presentationStorage,
    fileFilter,
    limits: { fileSize: 25 * 1024 * 1024 } // 25MB limit
}).single('document');

const evaluationStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, config.UPLOAD_DIRS.INTERNSHIP_EVALUATION);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = Date.now() + '_' + baseName + ext;
        cb(null, uniqueName);
    }
});

const pdfOnlyFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.pdf') {
        cb(null, true);
    } else {
        cb(new Error("Only PDF files (.pdf) are allowed for review documents."), false);
    }
};

const uploadEvaluationFile = multer({
    storage: evaluationStorage,
    fileFilter: pdfOnlyFilter,
    limits: { fileSize: 15 * 1024 * 1024 }
}).single('pdfDocument');

// Storage for Training (Bootcamp & Inhouse) documents, PPT, Images and Poster
const trainingStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (file.fieldname === 'brochure') {
            if (!fs.existsSync(config.UPLOAD_DIRS.BROCHURES)) fs.mkdirSync(config.UPLOAD_DIRS.BROCHURES, { recursive: true });
            cb(null, config.UPLOAD_DIRS.BROCHURES);
            return;
        }
        if (file.fieldname === 'agenda') {
            if (!fs.existsSync(config.UPLOAD_DIRS.AGENDAS)) fs.mkdirSync(config.UPLOAD_DIRS.AGENDAS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.AGENDAS);
            return;
        }
        if (file.fieldname === 'ascender') {
            if (!fs.existsSync(config.UPLOAD_DIRS.ASCENDERS)) fs.mkdirSync(config.UPLOAD_DIRS.ASCENDERS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.ASCENDERS);
            return;
        }
        if (file.fieldname === 'poster') {
            if (!fs.existsSync(config.UPLOAD_DIRS.POSTERS)) fs.mkdirSync(config.UPLOAD_DIRS.POSTERS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.POSTERS);
            return;
        }

        const cat = ((req.body && req.body.category) || (req.query && req.query.category) || '').toLowerCase();
        const isImage = (file.fieldname === 'images' || file.fieldname === 'image');
        let dest;

        if (cat === 'bootcamp') {
            dest = isImage ? config.UPLOAD_DIRS.BOOTCAMP_IMAGES : config.UPLOAD_DIRS.BOOTCAMP_PPT;
        } else if (cat === 'inhouse') {
            dest = isImage ? config.UPLOAD_DIRS.INHOUSE_IMAGES : config.UPLOAD_DIRS.INHOUSE_PPT;
        } else {
            dest = isImage ? config.UPLOAD_DIRS.TRAINING_IMAGES : config.UPLOAD_DIRS.TRAINING_PPT;
        }

        if (!dest) {
            dest = path.join(config.UPLOAD_DIR, cat === 'bootcamp' ? 'Bootcamp' : (cat === 'inhouse' ? 'Inhouse' : 'Training'), isImage ? 'Images' : 'PPT');
        }

        if (!fs.existsSync(dest)) {
            fs.mkdirSync(dest, { recursive: true });
        }
        cb(null, dest);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = Date.now() + '_' + baseName + ext;
        cb(null, uniqueName);
    }
});

// Common document filter for Brochure, Agenda, Ascender and Poster
function commonDocumentFileFilter(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const docExts = ['.pdf', '.ppt', '.pptx', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp'];

    if (file.fieldname === 'brochure' || file.fieldname === 'agenda' || file.fieldname === 'ascender') {
        if (!docExts.includes(ext)) {
            return cb(new Error("Unsupported file format " + ext + ". Allowed formats: .pdf, .ppt, .pptx, .doc, .docx, .jpg, .jpeg, .png, .webp (Max 10MB)"), false);
        }
        return cb(null, true);
    }

    if (file.fieldname === 'poster') {
        const posterExts = ['.png', '.jpg', '.jpeg', '.webp'];
        const posterMimes = ['image/jpeg', 'image/png', 'image/webp'];
        if (posterExts.includes(ext) && posterMimes.includes(file.mimetype)) {
            return cb(null, true);
        }
        return cb(new Error("Unsupported poster format " + ext + ". Allowed formats: .png, .jpg, .jpeg, .webp (Max 10MB)"), false);
    }

    if (file.fieldname === 'ppt' || file.fieldname === 'pptFile') {
        const pptExts = ['.ppt', '.pptx', '.pdf'];
        if (pptExts.includes(ext)) {
            return cb(null, true);
        }
        return cb(new Error("Unsupported presentation format " + ext + ". Allowed formats: .ppt, .pptx, .pdf"), false);
    }

    if (file.fieldname === 'images' || file.fieldname === 'image') {
        const imgExts = ['.jpg', '.jpeg', '.png', '.webp', '.svg'];
        if (imgExts.includes(ext)) {
            return cb(null, true);
        }
        return cb(new Error("Unsupported image format " + ext + ". Allowed formats: .jpg, .jpeg, .png, .webp, .svg"), false);
    }

    cb(null, true);
}

const uploadTrainingMediaFiles = multer({
    storage: trainingStorage,
    fileFilter: commonDocumentFileFilter,
    limits: { fileSize: 50 * 1024 * 1024 }
}).fields([
    { name: 'brochure', maxCount: 100 },
    { name: 'agenda', maxCount: 100 },
    { name: 'ascender', maxCount: 100 },
    { name: 'ppt', maxCount: 100 },
    { name: 'pptFile', maxCount: 100 },
    { name: 'images', maxCount: 100 },
    { name: 'image', maxCount: 100 },
    { name: 'poster', maxCount: 20 }
]);

// Dedicated storage for Event uploads (Brochure, Agenda, Ascender, Poster)
const eventStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (file.fieldname === 'brochure') {
            if (!fs.existsSync(config.UPLOAD_DIRS.BROCHURES)) fs.mkdirSync(config.UPLOAD_DIRS.BROCHURES, { recursive: true });
            cb(null, config.UPLOAD_DIRS.BROCHURES);
            return;
        }
        if (file.fieldname === 'agenda') {
            if (!fs.existsSync(config.UPLOAD_DIRS.AGENDAS)) fs.mkdirSync(config.UPLOAD_DIRS.AGENDAS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.AGENDAS);
            return;
        }
        if (file.fieldname === 'ascender') {
            if (!fs.existsSync(config.UPLOAD_DIRS.ASCENDERS)) fs.mkdirSync(config.UPLOAD_DIRS.ASCENDERS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.ASCENDERS);
            return;
        }
        if (file.fieldname === 'poster') {
            if (!fs.existsSync(config.UPLOAD_DIRS.POSTERS)) fs.mkdirSync(config.UPLOAD_DIRS.POSTERS, { recursive: true });
            cb(null, config.UPLOAD_DIRS.POSTERS);
            return;
        }
        if (file.fieldname === 'ppt' || file.fieldname === 'pptFile') {
            const eventPptDir = path.join(config.UPLOAD_DIR, 'Events', 'PPT');
            if (!fs.existsSync(eventPptDir)) fs.mkdirSync(eventPptDir, { recursive: true });
            cb(null, eventPptDir);
            return;
        }
        cb(null, config.UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
        const uniqueName = Date.now() + '_' + baseName + ext;
        cb(null, uniqueName);
    }
});

const uploadEventMediaFiles = multer({
    storage: eventStorage,
    fileFilter: commonDocumentFileFilter,
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit
}).fields([
    { name: 'brochure', maxCount: 1 },
    { name: 'agenda', maxCount: 1 },
    { name: 'ascender', maxCount: 1 },
    { name: 'poster', maxCount: 1 },
    { name: 'ppt', maxCount: 1 },
    { name: 'pptFile', maxCount: 1 }
]);

const uploadPosterFile = uploadEventMediaFiles; // backward compatibility

// File signature (magic bytes) validation middleware
function validateDocumentSignatures(req, res, next) {
    if (!req.files) return next();

    const uploadedFiles = [];
    for (const key of Object.keys(req.files)) {
        if (Array.isArray(req.files[key])) {
            uploadedFiles.push(...req.files[key]);
        }
    }

    if (uploadedFiles.length === 0) return next();

    for (const file of uploadedFiles) {
        // Enforce 10MB limit strictly for brochure, agenda, ascender, poster
        if (['brochure', 'agenda', 'ascender', 'poster'].includes(file.fieldname)) {
            if (file.size > 10 * 1024 * 1024) {
                cleanupUploadedFiles(uploadedFiles);
                return res.status(400).json({
                    error: `File oversized: ${file.originalname} exceeds the maximum allowed limit of 10 MB.`
                });
            }
        }

        const ext = path.extname(file.originalname).toLowerCase();
        // Check magic bytes for document/image types
        if (['.pdf', '.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
            try {
                const fd = fs.openSync(file.path, 'r');
                const buffer = Buffer.alloc(16);
                fs.readSync(fd, buffer, 0, 16, 0);
                fs.closeSync(fd);

                let isValid = true;
                if (ext === '.pdf') {
                    // Check standard PDF header (%PDF)
                    const header = buffer.toString('utf8', 0, 5);
                    if (!header.startsWith('%PDF')) {
                        // Allow minor variant if header occurs in initial block
                        const block = buffer.toString('utf8', 0, 16);
                        if (!block.includes('%PDF')) {
                            isValid = false;
                        }
                    }
                } else if (ext === '.jpg' || ext === '.jpeg') {
                    // JPEG starts with 0xFF, 0xD8, 0xFF
                    if (buffer[0] !== 0xFF || buffer[1] !== 0xD8 || buffer[2] !== 0xFF) {
                        isValid = false;
                    }
                } else if (ext === '.png') {
                    // PNG starts with 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
                    if (buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4E || buffer[3] !== 0x47) {
                        isValid = false;
                    }
                } else if (ext === '.webp') {
                    // WEBP starts with RIFF and has WEBP at offset 8
                    const riff = buffer.toString('utf8', 0, 4);
                    const webp = buffer.toString('utf8', 8, 12);
                    if (riff !== 'RIFF' || webp !== 'WEBP') {
                        isValid = false;
                    }
                }

                if (!isValid) {
                    cleanupUploadedFiles(uploadedFiles);
                    return res.status(400).json({
                        error: `Invalid file signature: ${file.originalname} does not match valid ${ext.toUpperCase()} format specifications.`
                    });
                }
            } catch (err) {
                cleanupUploadedFiles(uploadedFiles);
                return res.status(400).json({
                    error: `Failed to verify signature for file ${file.originalname}: ${err.message}`
                });
            }
        }
    }

    next();
}

function cleanupUploadedFiles(files) {
    if (!files || !Array.isArray(files)) return;
    files.forEach(f => {
        try {
            if (f.path && fs.existsSync(f.path)) {
                fs.unlinkSync(f.path);
            }
        } catch (e) {}
    });
}

// Storage and Multer configuration for Email Template Attachments
const emailAttachmentStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dest = config.UPLOAD_DIRS.EMAIL_ATTACHMENTS || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');
        if (!fs.existsSync(dest)) {
            fs.mkdirSync(dest, { recursive: true });
        }
        cb(null, dest);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const rand = crypto.randomBytes(8).toString('hex');
        const uniqueName = `att_${Date.now()}_${rand}${ext}`;
        cb(null, uniqueName);
    }
});

const allowedEmailAttachmentExts = [
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.png', '.jpg', '.jpeg', '.txt', '.csv', '.zip'
];

const emailAttachmentFileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedEmailAttachmentExts.includes(ext)) {
        return cb(new Error(`Disallowed file extension '${ext}'. Allowed types: pdf, doc/docx, xls/xlsx, ppt/pptx, png, jpg/jpeg, txt, csv, zip`));
    }
    cb(null, true);
};

const emailAttachmentMulter = multer({
    storage: emailAttachmentStorage,
    limits: {
        fileSize: 5 * 1024 * 1024 // 5 MB per file
    },
    fileFilter: emailAttachmentFileFilter
}).array('attachments', 5);

function uploadEmailAttachments(req, res, next) {
    emailAttachmentMulter(req, res, (err) => {
        if (err) {
            if (req.files && Array.isArray(req.files)) {
                cleanupUploadedFiles(req.files);
            }
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ error: 'File too large. Maximum size per attachment is 5 MB.' });
            }
            if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
                return res.status(400).json({ error: 'Maximum 5 files allowed per email format.' });
            }
            return res.status(400).json({ error: err.message || 'File upload error.' });
        }

        // Validate aggregate size of newly uploaded files
        if (req.files && Array.isArray(req.files) && req.files.length > 0) {
            const totalSize = req.files.reduce((acc, f) => acc + (f.size || 0), 0);
            if (totalSize > 15 * 1024 * 1024) {
                cleanupUploadedFiles(req.files);
                return res.status(400).json({ error: 'Total attachment size exceeds maximum allowed limit of 15 MB.' });
            }
        }

        next();
    });
}

module.exports = {
    uploadTrainingMediaFiles,
    uploadEventMediaFiles,
    uploadInternshipFiles,
    uploadPresentationFile,
    uploadEvaluationFile,
    uploadPosterFile,
    validateDocumentSignatures,
    uploadEmailAttachments
};
