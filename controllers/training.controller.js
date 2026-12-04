// controllers/training.controller.js
// HTTP request handler for training schedules & registrations

const path = require('path');
const fs = require('fs');
const config = require('../config/app.config');
const trainingService = require('../services/training.service');
const { sendSuccess, sendError } = require('../utils/response.util');

function parseUrlArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(Boolean);
    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
            try {
                const arr = JSON.parse(trimmed);
                if (Array.isArray(arr)) return arr.filter(Boolean);
            } catch (e) { }
        }
        return [trimmed];
    }
    return [];
}

function unlinkLocalFile(fileUrl) {
    if (!fileUrl || typeof fileUrl !== 'string') return;
    try {
        const cleanPath = decodeURIComponent(fileUrl).replace(/^\//, '').replace(/^nitra\//, '');
        if (cleanPath.startsWith('uploads/') || cleanPath.startsWith('uploads\\')) {
            const fullPath = path.join(config.ROOT_DIR, cleanPath);
            if (fs.existsSync(fullPath)) {
                fs.unlinkSync(fullPath);
            }
        }
    } catch (e) { }
}

class TrainingController {
    async getAll(req, res) {
        const list = await trainingService.getAll(req.query.category);
        res.json(list);
    }

    async getById(req, res) {
        const item = await trainingService.getById(req.params.id);
        if (!item) {
            return sendError(res, 'Training not found', 404);
        }
        res.json(item);
    }

    async create(req, res) {
        const id = await trainingService.createTraining(req.body);
        res.json({ success: true, id });
    }

    async update(req, res) {
        const result = await trainingService.updateTraining(req.params.id, req.body);
        if (!result) {
            return sendError(res, 'Training not found', 404);
        }
        res.json(result);
    }

    async delete(req, res) {
        const result = await trainingService.deleteTraining(req.params.id);
        res.json(result);
    }

    async register(req, res) {
        try {
            const registrationService = require('../services/registration.service');
            const result = await registrationService.register('training', req.params.id, req.body || {}, req.ip);
            return res.json({
                success: true,
                registered: true,
                alreadyRegistered: false,
                referenceNo: result.referenceNo,
                message: result.message
            });
        } catch (err) {
            const status = err.statusCode || 500;
            if (status === 409 && err.message && err.message.toLowerCase().includes('already')) {
                return res.json({
                    success: true,
                    registered: false,
                    alreadyRegistered: true,
                    message: "Already registered for this session"
                });
            }
            return sendError(res, err.message, status);
        }
    }

    async getRegistrations(req, res) {
        const result = await trainingService.getRegistrations(req.params.id);
        if (!result) {
            return sendError(res, 'Training not found', 404);
        }
        res.json(result);
    }

    async uploadMedia(req, res) {
        const id = req.params.id;
        const item = await trainingService.getById(id);
        if (!item) {
            return sendError(res, 'Training not found', 404);
        }

        const cat = ((item && item.category) || (req.body && req.body.category) || (req.query && req.query.category) || '').toLowerCase();
        const subfolder = cat === 'bootcamp' ? 'Bootcamp' : (cat === 'inhouse' ? 'Inhouse' : 'Training');

        const updates = {};

        // 1. Brochure (.pdf, .jpg, .jpeg, .png, .webp, .doc, .ppt)
        let currentBrochures = parseUrlArray(item.brochureUrl || item.brochure);
        if (req.body && (req.body.removeBrochure === 'true' || req.body.removeBrochure === true)) {
            currentBrochures.forEach(u => unlinkLocalFile(u));
            currentBrochures = [];
            updates.brochureUrl = '';
            updates.brochure = '';
        } else if (req.body && req.body.removeBrochureUrls) {
            let toRemove = [];
            try {
                toRemove = Array.isArray(req.body.removeBrochureUrls) ? req.body.removeBrochureUrls : JSON.parse(req.body.removeBrochureUrls);
            } catch (e) {
                toRemove = [req.body.removeBrochureUrls];
            }
            toRemove.forEach(u => unlinkLocalFile(u));
            currentBrochures = currentBrochures.filter(u => !toRemove.includes(u));
            updates.brochureUrl = currentBrochures.length === 1 ? currentBrochures[0] : (currentBrochures.length > 1 ? JSON.stringify(currentBrochures) : '');
            updates.brochure = updates.brochureUrl;
        }
        if (req.files && req.files.brochure && req.files.brochure.length > 0) {
            const newBrochureUrls = req.files.brochure.map(f => `/nitra/uploads/Brochures/${f.filename}`);
            const combined = [...currentBrochures, ...newBrochureUrls];
            updates.brochureUrl = combined.length === 1 ? combined[0] : JSON.stringify(combined);
            updates.brochure = updates.brochureUrl;
        }

        // 2. Agenda (.pdf, .jpg, .jpeg, .png, .webp, .doc, .ppt)
        let currentAgendas = parseUrlArray(item.agendaUrl);
        if (req.body && (req.body.removeAgenda === 'true' || req.body.removeAgenda === true)) {
            currentAgendas.forEach(u => unlinkLocalFile(u));
            currentAgendas = [];
            updates.agendaUrl = '';
        } else if (req.body && req.body.removeAgendaUrls) {
            let toRemove = [];
            try {
                toRemove = Array.isArray(req.body.removeAgendaUrls) ? req.body.removeAgendaUrls : JSON.parse(req.body.removeAgendaUrls);
            } catch (e) {
                toRemove = [req.body.removeAgendaUrls];
            }
            toRemove.forEach(u => unlinkLocalFile(u));
            currentAgendas = currentAgendas.filter(u => !toRemove.includes(u));
            updates.agendaUrl = currentAgendas.length === 1 ? currentAgendas[0] : (currentAgendas.length > 1 ? JSON.stringify(currentAgendas) : '');
        }
        if (req.files && req.files.agenda && req.files.agenda.length > 0) {
            const newAgendaUrls = req.files.agenda.map(f => `/nitra/uploads/Agendas/${f.filename}`);
            const combined = [...currentAgendas, ...newAgendaUrls];
            updates.agendaUrl = combined.length === 1 ? combined[0] : JSON.stringify(combined);
        }

        // 3. Ascender (.pdf, .jpg, .jpeg, .png, .webp, .doc, .ppt)
        let currentAscenders = parseUrlArray(item.ascenderUrl);
        if (req.body && (req.body.removeAscender === 'true' || req.body.removeAscender === true)) {
            currentAscenders.forEach(u => unlinkLocalFile(u));
            currentAscenders = [];
            updates.ascenderUrl = '';
        } else if (req.body && req.body.removeAscenderUrls) {
            let toRemove = [];
            try {
                toRemove = Array.isArray(req.body.removeAscenderUrls) ? req.body.removeAscenderUrls : JSON.parse(req.body.removeAscenderUrls);
            } catch (e) {
                toRemove = [req.body.removeAscenderUrls];
            }
            toRemove.forEach(u => unlinkLocalFile(u));
            currentAscenders = currentAscenders.filter(u => !toRemove.includes(u));
            updates.ascenderUrl = currentAscenders.length === 1 ? currentAscenders[0] : (currentAscenders.length > 1 ? JSON.stringify(currentAscenders) : '');
        }
        if (req.files && req.files.ascender && req.files.ascender.length > 0) {
            const newAscenderUrls = req.files.ascender.map(f => `/nitra/uploads/Ascenders/${f.filename}`);
            const combined = [...currentAscenders, ...newAscenderUrls];
            updates.ascenderUrl = combined.length === 1 ? combined[0] : JSON.stringify(combined);
        }

        // 4. PPT (.ppt, .pptx, .pdf)
        let currentPpts = parseUrlArray(item.pptUrl);
        if (req.body && (req.body.removePpt === 'true' || req.body.removePpt === true)) {
            currentPpts.forEach(u => unlinkLocalFile(u));
            currentPpts = [];
            updates.pptUrl = '';
        } else if (req.body && req.body.removePptUrls) {
            let toRemove = [];
            try {
                toRemove = Array.isArray(req.body.removePptUrls) ? req.body.removePptUrls : JSON.parse(req.body.removePptUrls);
            } catch (e) {
                toRemove = [req.body.removePptUrls];
            }
            toRemove.forEach(u => unlinkLocalFile(u));
            currentPpts = currentPpts.filter(u => !toRemove.includes(u));
            updates.pptUrl = currentPpts.length === 1 ? currentPpts[0] : (currentPpts.length > 1 ? JSON.stringify(currentPpts) : '');
        }
        if (req.files && (req.files.ppt || req.files.pptFile)) {
            const files = [...(req.files.ppt || []), ...(req.files.pptFile || [])];
            const rawTitle = (item.title || (req.body && req.body.title) || (req.body && req.body.eventTitle) || 'Event').trim();
            const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Event';
            const newPptUrls = [];
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                const ext = path.extname(file.originalname).toLowerCase();
                const baseOriginal = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
                const countSuffix = (currentPpts.length === 0 && files.length === 1) ? '' : ` Part ${currentPpts.length + i + 1} (${baseOriginal})`;
                const newFilename = `${safeTitle} PPT${countSuffix}${ext}`.trim();
                const targetDir = path.dirname(file.path);
                const targetPath = path.join(targetDir, newFilename);

                if (fs.existsSync(targetPath) && targetPath !== file.path) {
                    try { fs.unlinkSync(targetPath); } catch (e) { }
                }
                try {
                    fs.renameSync(file.path, targetPath);
                } catch (err) {
                    console.warn('[Upload] Rename PPT failed, keeping disk filename:', err.message);
                }

                const finalStoredName = fs.existsSync(targetPath) ? newFilename : file.filename;
                newPptUrls.push(`/nitra/uploads/${subfolder}/PPT/${finalStoredName}`);
            }
            const combined = [...currentPpts, ...newPptUrls];
            updates.pptUrl = combined.length === 1 ? combined[0] : JSON.stringify(combined);
        }

        // 5. Slideshow Images
        let currentImages = [];
        try {
            currentImages = Array.isArray(item.images) ? [...item.images] : JSON.parse(item.images || '[]');
        } catch (e) {
            currentImages = [];
        }

        if (req.body && (req.body.removeImages === 'true' || req.body.removeImages === true)) {
            currentImages.forEach(u => unlinkLocalFile(u));
            currentImages = [];
            updates.images = [];
        } else if (req.body && req.body.removeImageUrls) {
            let toRemove = [];
            try {
                toRemove = Array.isArray(req.body.removeImageUrls) ? req.body.removeImageUrls : JSON.parse(req.body.removeImageUrls);
            } catch (e) {
                toRemove = [req.body.removeImageUrls];
            }
            toRemove.forEach(u => unlinkLocalFile(u));
            currentImages = currentImages.filter(u => !toRemove.includes(u));
            updates.images = currentImages;
        }

        if (req.files && (req.files.images || req.files.image)) {
            const files = [...(req.files.images || []), ...(req.files.image || [])];
            const newImageUrls = files.map(f => `/nitra/uploads/${subfolder}/Images/${f.filename}`);
            const combined = [...currentImages, ...newImageUrls];
            updates.images = combined;
        }

        // 6. Poster
        if (req.files && req.files.poster && req.files.poster.length > 0) {
            const posterFile = req.files.poster[0];
            if (item.posterUrl && item.posterUrl !== `/nitra/uploads/Posters/${posterFile.filename}` && item.posterUrl !== `/uploads/Posters/${posterFile.filename}`) {
                unlinkLocalFile(item.posterUrl);
            }
            updates.posterUrl = `/nitra/uploads/Posters/${posterFile.filename}`;
        } else if (req.body && (req.body.removePoster === 'true' || req.body.removePoster === true)) {
            if (item.posterUrl) unlinkLocalFile(item.posterUrl);
            updates.posterUrl = '';
        }

        if (Object.keys(updates).length > 0) {
            await trainingService.updateTraining(id, updates);
        }

        const updated = await trainingService.getById(id);
        res.json({
            success: true,
            message: 'Media uploaded successfully',
            brochureUrl: updated.brochureUrl,
            agendaUrl: updated.agendaUrl,
            ascenderUrl: updated.ascenderUrl,
            pptUrl: updated.pptUrl,
            images: updated.images,
            posterUrl: updated.posterUrl
        });
    }
}

module.exports = new TrainingController();
