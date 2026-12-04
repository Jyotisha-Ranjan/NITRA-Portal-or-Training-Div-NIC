// services/event.service.js
// Events management business logic

const path = require('path');
const fs = require('fs');
const config = require('../config/app.config');
const db = require('../config/database');
const { generateEventId, generateNotificationId } = require('../utils/idGenerator.util');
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
    } catch (e) {}
}

class EventService {
    async getAll() {
        const rows = await db.all(`
            SELECT e.*,
                (SELECT COUNT(*) FROM registrations r WHERE r.programme_type = 'event' AND r.programme_id = e.id) AS registrationsCount
            FROM events e ORDER BY e.date DESC, e.rowid DESC
        `);
        return rows.map(r => {
            try {
                r.speakers = JSON.parse(r.speakers || '[]');
                r.presentations = JSON.parse(r.presentations || '[]');
                r.photos = JSON.parse(r.photos || '[]');
                r.videos = JSON.parse(r.videos || '[]');
            } catch (e) {
                r.speakers = [];
                r.presentations = [];
                r.photos = [];
                r.videos = [];
            }
            r.posterUrl = r.posterUrl || '';
            r.brochureUrl = r.brochureUrl || '';
            r.agendaUrl = r.agendaUrl || '';
            r.ascenderUrl = r.ascenderUrl || '';
            r.contact = r.contact || '';
            r.pptUrl = r.pptUrl || '';
            return r;
        });
    }

    async getById(id) {
        const row = await db.get(`
            SELECT e.*,
                (SELECT COUNT(*) FROM registrations r WHERE r.programme_type = 'event' AND r.programme_id = e.id) AS registrationsCount
            FROM events e WHERE e.id = ?
        `, [id]);
        if (!row) return null;
        try {
            row.speakers = JSON.parse(row.speakers || '[]');
            row.presentations = JSON.parse(row.presentations || '[]');
            row.photos = JSON.parse(row.photos || '[]');
            row.videos = JSON.parse(row.videos || '[]');
        } catch (e) {
            row.speakers = [];
            row.presentations = [];
            row.photos = [];
            row.videos = [];
        }
        row.posterUrl = row.posterUrl || '';
        row.brochureUrl = row.brochureUrl || '';
        row.agendaUrl = row.agendaUrl || '';
        row.ascenderUrl = row.ascenderUrl || '';
        row.contact = row.contact || '';
        row.pptUrl = row.pptUrl || '';
        return row;
    }

    async createEvent(e) {
        return await db.transaction(async (tx) => {
            const id = await generateEventId(tx);

            if (e.venue && e.date) {
                const [sMin, eMin] = venueService.normalizeTimes(null, null, e.time);
                const sTime = Math.floor(sMin / 60).toString().padStart(2, '0') + ':' + (sMin % 60).toString().padStart(2, '0');
                const eTime = Math.floor(eMin / 60).toString().padStart(2, '0') + ':' + (eMin % 60).toString().padStart(2, '0');
                await venueService.createBooking({
                    venue: e.venue,
                    sourceType: 'event',
                    sourceId: id,
                    date: e.date,
                    endDate: e.endDate || e.date,
                    startTime: sTime,
                    endTime: eTime
                }, tx);
            }

            await tx.run(
                `INSERT INTO events (
                    id, title, shortDescription, description, image,
                    date, time, venue, mode, eligibility, regStatus, regClosingDate,
                    joinUrl, speakers, participantsCount, presentations, photos,
                    videos, youtubeUrl, report, status, posterUrl,
                    brochureUrl, agendaUrl, ascenderUrl, contact, pptUrl
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id, e.title, e.shortDescription || '', e.description, e.image || 'assets/images/vison_hero_bg.jpg',
                    e.date, e.time, e.venue, e.mode, e.eligibility, e.regStatus || 'Open', e.regClosingDate,
                    e.joinUrl || '', JSON.stringify(e.speakers || []), e.participantsCount || 0,
                    JSON.stringify(e.presentations || []), JSON.stringify(e.photos || []),
                    JSON.stringify(e.videos || []), e.youtubeUrl || '', e.report || '', e.status || 'Upcoming',
                    e.posterUrl || '', e.brochureUrl || '', e.agendaUrl || '', e.ascenderUrl || '', e.contact || '', e.pptUrl || ''
                ]
            );

            return id;
        });
    }

    async updateEvent(id, e) {
        const existing = await db.get("SELECT * FROM events WHERE id = ?", [id]);
        if (!existing) return null;

        const title = e.title !== undefined ? e.title : existing.title;
        const shortDescription = e.shortDescription !== undefined ? e.shortDescription : existing.shortDescription;
        const description = e.description !== undefined ? e.description : existing.description;
        const image = e.image !== undefined ? e.image : existing.image;
        const date = e.date !== undefined ? e.date : existing.date;
        const endDate = e.endDate !== undefined ? e.endDate : (existing.endDate || date);
        const time = e.time !== undefined ? e.time : existing.time;
        const venue = e.venue !== undefined ? e.venue : existing.venue;
        const mode = e.mode !== undefined ? e.mode : existing.mode;
        const eligibility = e.eligibility !== undefined ? e.eligibility : existing.eligibility;
        const regStatus = e.regStatus !== undefined ? e.regStatus : existing.regStatus;
        const regClosingDate = e.regClosingDate !== undefined ? e.regClosingDate : existing.regClosingDate;
        const joinUrl = e.joinUrl !== undefined ? e.joinUrl : existing.joinUrl;
        const speakers = e.speakers !== undefined ? (typeof e.speakers === 'string' ? e.speakers : JSON.stringify(e.speakers)) : existing.speakers;
        const participantsCount = e.participantsCount !== undefined ? e.participantsCount : existing.participantsCount;
        const presentations = e.presentations !== undefined ? (typeof e.presentations === 'string' ? e.presentations : JSON.stringify(e.presentations)) : existing.presentations;
        const photos = e.photos !== undefined ? (typeof e.photos === 'string' ? e.photos : JSON.stringify(e.photos)) : existing.photos;
        const videos = e.videos !== undefined ? (typeof e.videos === 'string' ? e.videos : JSON.stringify(e.videos)) : existing.videos;
        const youtubeUrl = e.youtubeUrl !== undefined ? e.youtubeUrl : existing.youtubeUrl;
        const report = e.report !== undefined ? e.report : existing.report;
        const status = e.status !== undefined ? e.status : existing.status;
        const posterUrl = e.posterUrl !== undefined ? e.posterUrl : (existing.posterUrl || '');
        const brochureUrl = e.brochureUrl !== undefined ? e.brochureUrl : (existing.brochureUrl || '');
        const agendaUrl = e.agendaUrl !== undefined ? e.agendaUrl : (existing.agendaUrl || '');
        const ascenderUrl = e.ascenderUrl !== undefined ? e.ascenderUrl : (existing.ascenderUrl || '');
        const contact = e.contact !== undefined ? e.contact : (existing.contact || '');
        const pptUrl = e.pptUrl !== undefined ? e.pptUrl : (existing.pptUrl || '');

        if (venue && date) {
            const [sMin, eMin] = venueService.normalizeTimes(null, null, time);
            const sTime = Math.floor(sMin / 60).toString().padStart(2, '0') + ':' + (sMin % 60).toString().padStart(2, '0');
            const eTime = Math.floor(eMin / 60).toString().padStart(2, '0') + ':' + (eMin % 60).toString().padStart(2, '0');
            await venueService.updateBooking(id, {
                venue,
                sourceType: 'event',
                date,
                endDate,
                startTime: sTime,
                endTime: eTime
            });
        } else {
            await venueService.releaseBooking(id);
        }

        const runRes = await db.run(`UPDATE events SET title=?, shortDescription=?, description=?, image=?, date=?, time=?, venue=?, mode=?,
            eligibility=?, regStatus=?, regClosingDate=?, joinUrl=?, speakers=?, participantsCount=?, presentations=?,
            photos=?, videos=?, youtubeUrl=?, report=?, status=?, posterUrl=?, brochureUrl=?, agendaUrl=?, ascenderUrl=?, contact=?, pptUrl=? WHERE id=?`,
            [
                title, shortDescription, description, image, date, time, venue, mode,
                eligibility, regStatus, regClosingDate, joinUrl, speakers, participantsCount, presentations,
                photos, videos, youtubeUrl, report, status, posterUrl, brochureUrl, agendaUrl, ascenderUrl, contact, pptUrl, id
            ]
        );
        if (!runRes || runRes.changes === 0) {
            const err = new Error('Event update failed: record not found or not modified');
            err.status = 404;
            throw err;
        }
        return { success: true };
    }

    async deleteEvent(id) {
        await venueService.releaseBooking(id);

        const existing = await db.get("SELECT posterUrl, brochureUrl, agendaUrl, ascenderUrl FROM events WHERE id = ?", [id]);
        if (existing) {
            unlinkLocalFile(existing.posterUrl);
            unlinkLocalFile(existing.brochureUrl);
            unlinkLocalFile(existing.agendaUrl);
            unlinkLocalFile(existing.ascenderUrl);
            unlinkLocalFile(existing.pptUrl);
        }
        let resChanges = 0;
        await db.transaction(async (tx) => {
            await tx.run("DELETE FROM registrations WHERE programme_type = 'event' AND programme_id = ?", [id]);
            const res = await tx.run("DELETE FROM events WHERE id = ?", [id]);
            resChanges = res ? res.changes : 0;
        });
        if (resChanges === 0) {
            const err = new Error('Event not found');
            err.status = 404;
            throw err;
        }
        return { success: true, changes: resChanges };
    }
}

module.exports = new EventService();