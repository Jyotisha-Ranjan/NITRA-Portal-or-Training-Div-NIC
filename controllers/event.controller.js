// controllers/event.controller.js
// HTTP request handler for event gallery & schedules

const path = require('path');
const fs = require('fs');
const config = require('../config/app.config');
const eventService = require('../services/event.service');
const { sendSuccess, sendError } = require('../utils/response.util');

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

class EventController {
    async getAll(req, res) {
        const list = await eventService.getAll();
        res.json(list);
    }

    async getById(req, res) {
        const item = await eventService.getById(req.params.id);
        if (!item) {
            return sendError(res, 'Event not found', 404);
        }
        res.json(item);
    }

    async create(req, res) {
        const id = await eventService.createEvent(req.body);
        res.json({ success: true, id });
    }

    async update(req, res) {
        const result = await eventService.updateEvent(req.params.id, req.body);
        if (!result) {
            return sendError(res, 'Event not found', 404);
        }
        res.json(result);
    }

    async delete(req, res) {
        const result = await eventService.deleteEvent(req.params.id);
        res.json(result);
    }

    async register(req, res) {
        const registrationController = require('./registration.controller');
        req.params.type = 'event';
        return registrationController.register(req, res);
    }

    async uploadMedia(req, res) {
        const id = req.params.id;
        const item = await eventService.getById(id);
        if (!item) {
            return sendError(res, 'Event not found', 404);
        }

        const updates = {};

        // 1. Poster
        const posterFile = (req.files && req.files.poster && req.files.poster[0]) || (req.file);
        if (posterFile) {
            if (item.posterUrl && item.posterUrl !== `/nitra/uploads/Posters/${posterFile.filename}` && item.posterUrl !== `/uploads/Posters/${posterFile.filename}`) {
                unlinkLocalFile(item.posterUrl);
            }
            updates.posterUrl = `/nitra/uploads/Posters/${posterFile.filename}`;
        } else if (req.body && (req.body.removePoster === 'true' || req.body.removePoster === true)) {
            if (item.posterUrl) unlinkLocalFile(item.posterUrl);
            updates.posterUrl = '';
        }

        // 2. Brochure
        if (req.files && req.files.brochure && req.files.brochure.length > 0) {
            const f = req.files.brochure[0];
            if (item.brochureUrl && item.brochureUrl !== `/nitra/uploads/Brochures/${f.filename}` && item.brochureUrl !== `nitra/uploads/Brochures/${f.filename}` && item.brochureUrl !== `/uploads/Brochures/${f.filename}`) {
                unlinkLocalFile(item.brochureUrl);
            }
            updates.brochureUrl = `/nitra/uploads/Brochures/${f.filename}`;
        } else if (req.body && (req.body.removeBrochure === 'true' || req.body.removeBrochure === true)) {
            if (item.brochureUrl) unlinkLocalFile(item.brochureUrl);
            updates.brochureUrl = '';
        }

        // 3. Agenda
        if (req.files && req.files.agenda && req.files.agenda.length > 0) {
            const f = req.files.agenda[0];
            if (item.agendaUrl && item.agendaUrl !== `/nitra/uploads/Agendas/${f.filename}` && item.agendaUrl !== `/uploads/Agendas/${f.filename}`) {
                unlinkLocalFile(item.agendaUrl);
            }
            updates.agendaUrl = `/nitra/uploads/Agendas/${f.filename}`;
        } else if (req.body && (req.body.removeAgenda === 'true' || req.body.removeAgenda === true)) {
            if (item.agendaUrl) unlinkLocalFile(item.agendaUrl);
            updates.agendaUrl = '';
        }

        // 4. Ascender
        if (req.files && req.files.ascender && req.files.ascender.length > 0) {
            const f = req.files.ascender[0];
            if (item.ascenderUrl && item.ascenderUrl !== `/nitra/uploads/Ascenders/${f.filename}` && item.ascenderUrl !== `/uploads/Ascenders/${f.filename}`) {
                unlinkLocalFile(item.ascenderUrl);
            }
            updates.ascenderUrl = `/nitra/uploads/Ascenders/${f.filename}`;
        } else if (req.body && (req.body.removeAscender === 'true' || req.body.removeAscender === true)) {
            if (item.ascenderUrl) unlinkLocalFile(item.ascenderUrl);
            updates.ascenderUrl = '';
        }

        // 5. PPT (.ppt, .pptx, .pdf) - Rename to "<Event name/title> PPT"
        if (req.files && (req.files.ppt || req.files.pptFile)) {
            const file = (req.files.ppt && req.files.ppt[0]) || (req.files.pptFile && req.files.pptFile[0]);
            const ext = path.extname(file.originalname).toLowerCase();
            const rawTitle = (item.title || (req.body && req.body.title) || 'Event').trim();
            const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'Event';
            const newFilename = `${safeTitle} PPT${ext}`;
            const targetDir = path.dirname(file.path);
            const targetPath = path.join(targetDir, newFilename);

            if (fs.existsSync(targetPath) && targetPath !== file.path) {
                try { fs.unlinkSync(targetPath); } catch (e) { }
            }
            try {
                fs.renameSync(file.path, targetPath);
            } catch (err) {
                console.warn('[Upload] Rename PPT failed:', err.message);
            }

            const finalStoredName = fs.existsSync(targetPath) ? newFilename : file.filename;
            const newUrl = `/nitra/uploads/Events/PPT/${finalStoredName}`;
            if (item.pptUrl && item.pptUrl !== newUrl) {
                unlinkLocalFile(item.pptUrl);
            }
            updates.pptUrl = newUrl;
        } else if (req.body && (req.body.removePpt === 'true' || req.body.removePpt === true)) {
            if (item.pptUrl) unlinkLocalFile(item.pptUrl);
            updates.pptUrl = '';
        }

        if (Object.keys(updates).length > 0) {
            await eventService.updateEvent(id, updates);
        }

        const updated = await eventService.getById(id);
        res.json({
            success: true,
            message: 'Media uploaded successfully',
            posterUrl: updated.posterUrl,
            brochureUrl: updated.brochureUrl,
            agendaUrl: updated.agendaUrl,
            ascenderUrl: updated.ascenderUrl,
            pptUrl: updated.pptUrl || ''
        });
    }

    async uploadPoster(req, res) {
        return this.uploadMedia(req, res);
    }
}

module.exports = new EventController();
