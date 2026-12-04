// services/training.service.js
// Training programs management and attendee registration logic

const path = require('path');
const fs = require('fs');
const config = require('../config/app.config');
const db = require('../config/database');
const { generateTrainingId, generateNotificationId } = require('../utils/idGenerator.util');
const venueService = require('./venue.service');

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

class TrainingService {
    _normalizeRegistrations(regsRaw, fallbackDate) {
        let parsed = [];
        try {
            parsed = typeof regsRaw === 'string' ? JSON.parse(regsRaw || '[]') : (regsRaw || []);
        } catch (e) {
            parsed = [];
        }
        if (!Array.isArray(parsed)) parsed = [];

        return parsed.map(item => {
            if (typeof item === 'string') {
                return {
                    email: item.trim(),
                    registeredAt: fallbackDate ? `${fallbackDate}T10:00:00.000Z` : new Date().toISOString()
                };
            }
            if (item && typeof item === 'object') {
                return {
                    email: (item.email || '').trim(),
                    registeredAt: item.registeredAt || item.date || new Date().toISOString()
                };
            }
            return null;
        }).filter(item => item && item.email);
    }

    async getAll(category) {
        let sql = "SELECT t.*, (SELECT COUNT(*) FROM registrations r WHERE r.programme_type = 'training' AND r.programme_id = t.id) AS registrationsCount FROM training t";
        const params = [];
        if (category) {
            sql += " WHERE LOWER(t.category) = LOWER(?)";
            params.push(category);
        }
        const rows = await db.all(sql, params);
        return rows.map(r => {
            r.registrations = this._normalizeRegistrations(r.registrations, r.date);
            try {
                r.images = typeof r.images === 'string' ? JSON.parse(r.images || '[]') : (r.images || []);
            } catch (e) {
                r.images = [];
            }
            r.posterUrl = r.posterUrl || '';
            r.brochureUrl = (r.brochureUrl && r.brochureUrl !== 'brochure.pdf' && r.brochureUrl !== 'brochure_attached.pdf') ? r.brochureUrl : ((r.brochure && r.brochure !== 'brochure.pdf' && r.brochure !== 'brochure_attached.pdf') ? r.brochure : '');
            r.agendaUrl = r.agendaUrl || '';
            r.ascenderUrl = r.ascenderUrl || '';
            r.allImagesUrl = r.allImagesUrl || '';
            return r;
        });
    }

    async getById(id) {
        const row = await db.get("SELECT t.*, (SELECT COUNT(*) FROM registrations r WHERE r.programme_type = 'training' AND r.programme_id = t.id) AS registrationsCount FROM training t WHERE t.id = ?", [id]);
        if (!row) return null;
        row.registrations = this._normalizeRegistrations(row.registrations, row.date);
        try {
            row.images = typeof row.images === 'string' ? JSON.parse(row.images || '[]') : (row.images || []);
        } catch (e) {
            row.images = [];
        }
        row.posterUrl = row.posterUrl || '';
        row.brochureUrl = (row.brochureUrl && row.brochureUrl !== 'brochure.pdf' && row.brochureUrl !== 'brochure_attached.pdf') ? row.brochureUrl : ((row.brochure && row.brochure !== 'brochure.pdf' && row.brochure !== 'brochure_attached.pdf') ? row.brochure : '');
        row.agendaUrl = row.agendaUrl || '';
        row.ascenderUrl = row.ascenderUrl || '';
        row.allImagesUrl = row.allImagesUrl || '';
        return row;
    }

    async createTraining(t) {
        return await db.transaction(async (tx) => {
            const id = await generateTrainingId(tx);

            if (t.venue && t.date) {
                await venueService.createBooking({
                    venue: t.venue,
                    sourceType: 'training',
                    sourceId: id,
                    date: t.date,
                    endDate: t.endDate || t.date,
                    startTime: t.startTime,
                    endTime: t.endTime
                }, tx);
            }

            const registrations = this._normalizeRegistrations(t.registrations, t.date);
            const category = t.category || 'general';
            const pptUrl = t.pptUrl || '';
            const images = typeof t.images === 'string' ? t.images : JSON.stringify(t.images || []);
            const posterUrl = t.posterUrl || '';
            const brochureUrl = t.brochureUrl || t.brochure || '';
            const agendaUrl = t.agendaUrl || '';
            const ascenderUrl = t.ascenderUrl || '';
            const allImagesUrl = t.allImagesUrl || '';

            await tx.run(
                `INSERT INTO training (
                    id, title, description, techDomain, date, startTime, endTime, venue, mode,
                    eligibility, targetAudience, maxParticipants, regStartDate,
                    regClosingDate, coordinator, contact, brochure, meetingUrl,
                    registrations, status, category, pptUrl, images, posterUrl,
                    brochureUrl, agendaUrl, ascenderUrl, allImagesUrl
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id, t.title, t.description, t.techDomain, t.date, t.startTime, t.endTime, t.venue, t.mode,
                    t.eligibility, t.targetAudience || 'Technical developers', t.maxParticipants, t.regStartDate,
                    t.regClosingDate, t.coordinator, t.contact, brochureUrl || '', t.meetingUrl || '',
                    JSON.stringify(registrations), t.status || 'Upcoming',
                    category, pptUrl, images, posterUrl,
                    brochureUrl, agendaUrl, ascenderUrl, allImagesUrl
                ]
            );

            return id;
        });
    }

    async updateTraining(id, t) {
        const existing = await db.get("SELECT * FROM training WHERE id = ?", [id]);
        if (!existing) return null;

        const title = t.title !== undefined ? t.title : existing.title;
        const description = t.description !== undefined ? t.description : existing.description;
        const techDomain = t.techDomain !== undefined ? t.techDomain : existing.techDomain;
        const date = t.date !== undefined ? t.date : existing.date;
        const endDate = t.endDate !== undefined ? t.endDate : (existing.endDate || date);
        const startTime = t.startTime !== undefined ? t.startTime : existing.startTime;
        const endTime = t.endTime !== undefined ? t.endTime : existing.endTime;
        const venue = t.venue !== undefined ? t.venue : existing.venue;
        const mode = t.mode !== undefined ? t.mode : existing.mode;
        const eligibility = t.eligibility !== undefined ? t.eligibility : existing.eligibility;
        const targetAudience = t.targetAudience !== undefined ? t.targetAudience : existing.targetAudience;
        const maxParticipants = t.maxParticipants !== undefined ? t.maxParticipants : existing.maxParticipants;
        const regStartDate = t.regStartDate !== undefined ? t.regStartDate : existing.regStartDate;
        const regClosingDate = t.regClosingDate !== undefined ? t.regClosingDate : existing.regClosingDate;
        const coordinator = t.coordinator !== undefined ? t.coordinator : existing.coordinator;
        const contact = t.contact !== undefined ? t.contact : existing.contact;
        const brochureUrl = t.brochureUrl !== undefined ? t.brochureUrl : (existing.brochureUrl || existing.brochure || '');
        const brochure = t.brochure !== undefined ? t.brochure : brochureUrl;
        const agendaUrl = t.agendaUrl !== undefined ? t.agendaUrl : (existing.agendaUrl || '');
        const ascenderUrl = t.ascenderUrl !== undefined ? t.ascenderUrl : (existing.ascenderUrl || '');
        const meetingUrl = t.meetingUrl !== undefined ? t.meetingUrl : existing.meetingUrl;
        const registrations = t.registrations !== undefined ? JSON.stringify(this._normalizeRegistrations(t.registrations, date)) : existing.registrations;
        const status = t.status !== undefined ? t.status : existing.status;
        const category = t.category !== undefined ? t.category : (existing.category || 'general');
        const pptUrl = t.pptUrl !== undefined ? t.pptUrl : (existing.pptUrl || '');
        let images = existing.images || '[]';
        if (t.images !== undefined) {
            images = typeof t.images === 'string' ? t.images : JSON.stringify(t.images);
        }
        const posterUrl = t.posterUrl !== undefined ? t.posterUrl : (existing.posterUrl || '');
        const allImagesUrl = t.allImagesUrl !== undefined ? t.allImagesUrl : (existing.allImagesUrl || '');

        if (venue && date) {
            await venueService.updateBooking(id, {
                venue,
                sourceType: 'training',
                date,
                endDate,
                startTime,
                endTime
            });
        } else {
            await venueService.releaseBooking(id);
        }

        const runRes = await db.run(`UPDATE training SET title=?, description=?, techDomain=?, date=?, startTime=?, endTime=?,
            venue=?, mode=?, eligibility=?, targetAudience=?, maxParticipants=?, regStartDate=?, regClosingDate=?, coordinator=?,
            contact=?, brochure=?, meetingUrl=?, registrations=?, status=?, category=?, pptUrl=?, images=?, posterUrl=?,
            brochureUrl=?, agendaUrl=?, ascenderUrl=?, allImagesUrl=? WHERE id=?`,
            [
                title, description, techDomain, date, startTime, endTime,
                venue, mode, eligibility, targetAudience, maxParticipants, regStartDate, regClosingDate, coordinator,
                contact, brochure, meetingUrl, registrations, status, category, pptUrl, images, posterUrl,
                brochureUrl, agendaUrl, ascenderUrl, allImagesUrl, id
            ]
        );
        if (!runRes || runRes.changes === 0) {
            const err = new Error('Training update failed: record not found or not modified');
            err.status = 404;
            throw err;
        }
        return { success: true };
    }

    async deleteTraining(id) {
        await venueService.releaseBooking(id);
        console.log(id, "_iddddddddddddddd");

        const existing = await db.get("SELECT posterUrl, pptUrl, brochureUrl, agendaUrl, ascenderUrl, images FROM training WHERE id = ?", [id]);

        console.log(existing, "_existingdddddddddddddd");

        if (existing) {
            const unlinkField = (val) => {
                if (!val) return;
                try {
                    if (typeof val === 'string' && val.trim().startsWith('[') && val.trim().endsWith(']')) {
                        const arr = JSON.parse(val);
                        if (Array.isArray(arr)) {
                            arr.forEach(f => unlinkLocalFile(f));
                            return;
                        }
                    } else if (Array.isArray(val)) {
                        val.forEach(f => unlinkLocalFile(f));
                        return;
                    }
                } catch (e) { }
                unlinkLocalFile(val);
            };
            unlinkField(existing.posterUrl);
            unlinkField(existing.pptUrl);
            unlinkField(existing.brochureUrl);
            unlinkField(existing.agendaUrl);
            unlinkField(existing.ascenderUrl);
            unlinkField(existing.images);
        }
        let resChanges = 0;
        await db.transaction(async (tx) => {
            await tx.run("DELETE FROM registrations WHERE programme_type = 'training' AND programme_id = ?", [id]);
            const res = await tx.run("DELETE FROM training WHERE id = ?", [id]);
            resChanges = res ? res.changes : 0;
        });
        if (resChanges === 0) {
            const err = new Error('Training not found');
            err.status = 404;
            throw err;
        }
        return { success: true, changes: resChanges };
    }

    async registerAttendee(trainingId, email) {
        const row = await db.get("SELECT * FROM training WHERE id = ?", [trainingId]);
        if (!row) return null;

        const normalized = this._normalizeRegistrations(row.registrations, row.date);
        const emailToRegister = (email || '').trim();
        const emailLower = emailToRegister.toLowerCase();

        const existing = normalized.find(r => (r.email || '').toLowerCase() === emailLower);

        if (!existing) {
            const newAttendee = {
                email: emailToRegister,
                registeredAt: new Date().toISOString()
            };
            normalized.push(newAttendee);
            await db.run("UPDATE training SET registrations = ? WHERE id = ?", [JSON.stringify(normalized), trainingId]);
            return {
                success: true,
                registered: true,
                alreadyRegistered: false,
                count: normalized.length,
                registrations: normalized,
                message: "Registration confirmed successfully!"
            };
        }

        return {
            success: true,
            registered: false,
            alreadyRegistered: true,
            count: normalized.length,
            registrations: normalized,
            message: "Already registered for this session"
        };
    }

    async getRegistrations(trainingId) {
        const row = await db.get("SELECT * FROM training WHERE id = ?", [trainingId]);
        if (!row) return null;
        const normalized = this._normalizeRegistrations(row.registrations, row.date);
        return {
            success: true,
            id: row.id,
            title: row.title,
            count: normalized.length,
            registrations: normalized
        };
    }
}

module.exports = new TrainingService();