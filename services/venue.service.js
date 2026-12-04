// services/venue.service.js
// Venue scheduler, availability conflict checking, and booking management

const db = require('../config/database');
const { generateBookingId } = require('../utils/idGenerator.util');
const masterDataService = require('./masterData.service');

function parseSingleTimeToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return null;
    const clean = timeStr.trim();
    // 12-hour format: e.g. "10:30 AM", "01:00 PM", "2:00PM"
    const match12 = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (match12) {
        let hours = parseInt(match12[1], 10);
        const minutes = parseInt(match12[2], 10);
        const ampm = match12[3].toUpperCase();
        if (hours > 12 || minutes > 59) return null;
        if (ampm === 'PM' && hours < 12) hours += 12;
        if (ampm === 'AM' && hours === 12) hours = 0;
        return hours * 60 + minutes;
    }
    // 24-hour format: e.g. "14:30", "09:00"
    const match24 = clean.match(/^(\d{1,2}):(\d{2})$/);
    if (match24) {
        const hours = parseInt(match24[1], 10);
        const minutes = parseInt(match24[2], 10);
        if (hours > 23 || minutes > 59) return null;
        return hours * 60 + minutes;
    }
    return null;
}

function parseTimeRangeToMinutes(timeStr, fallbackStart = '09:00', fallbackEnd = '18:00') {
    if (!timeStr || typeof timeStr !== 'string') {
        return [parseSingleTimeToMinutes(fallbackStart) || 540, parseSingleTimeToMinutes(fallbackEnd) || 1080];
    }
    const clean = timeStr.trim();
    const parts = clean.split(/\s*(?:-|to|–|—)\s*/i);
    if (parts.length >= 2) {
        const startMin = parseSingleTimeToMinutes(parts[0]);
        const endMin = parseSingleTimeToMinutes(parts[1]);
        if (startMin !== null && endMin !== null) {
            if (endMin <= startMin) {
                const err = new Error('End time must be after start time');
                err.status = 400;
                throw err;
            }
            return [startMin, endMin];
        }
        if (startMin !== null) {
            // S5 Default: When end time is omitted, treat slot as running to the end of that day (23:59 / 1439 mins)
            return [startMin, 1439];
        }
    }
    const single = parseSingleTimeToMinutes(clean);
    if (single !== null) {
        // S5 Default: Single start time runs to the end of that day (23:59 / 1439 mins)
        return [single, 1439];
    }
    // If a time string was explicitly given but couldn't be parsed, reject with 400
    if (clean.length > 0) {
        const err = new Error(`Unparseable time format: "${clean}"`);
        err.status = 400;
        throw err;
    }
    return [parseSingleTimeToMinutes(fallbackStart) || 540, parseSingleTimeToMinutes(fallbackEnd) || 1080];
}

function normalizeTimes(startTime, endTime, timeRangeStr) {
    if (startTime && endTime) {
        const s = parseSingleTimeToMinutes(startTime);
        const e = parseSingleTimeToMinutes(endTime);
        if (s === null || e === null) {
            const err = new Error('Unparseable time format provided');
            err.status = 400;
            throw err;
        }
        if (e <= s) {
            const err = new Error('End time must be after start time');
            err.status = 400;
            throw err;
        }
        return [s, e];
    }
    // S5 Default: When end time is omitted, treat slot as running to the end of that day (23:59 / 1439 mins)
    if (startTime && !endTime) {
        const s = parseSingleTimeToMinutes(startTime);
        if (s === null) {
            const err = new Error(`Unparseable start time: "${startTime}"`);
            err.status = 400;
            throw err;
        }
        return [s, 1439];
    }
    if (timeRangeStr) {
        return parseTimeRangeToMinutes(timeRangeStr, startTime || '09:00', endTime || '18:00');
    }
    const s = parseSingleTimeToMinutes(startTime || '09:00') || 540;
    const e = parseSingleTimeToMinutes(endTime || '18:00') || 1080;
    return [s, e];
}

function minutesToTimeString(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

class VenueService {
    async getVenues(activeOnly = false) {
        const data = await masterDataService.getAll();
        const venues = data.venues || [];
        if (activeOnly) {
            return venues.filter(v => v.active !== false && v.isActive !== 0);
        }
        return venues;
    }

    async checkAvailability(venue, date, startTime, endTime, excludeSourceId = null, endDate = null, runner = null) {
        if (!venue || !venue.trim() || !date || !date.trim()) {
            return { available: true, conflicts: [], message: "No venue or date specified" };
        }

        const dbRunner = runner || db;
        const normalizedVenue = venue.trim();
        const targetStartDate = date.trim();
        const targetEndDate = (endDate && endDate.trim()) ? endDate.trim() : targetStartDate;

        const [targetStartMin, targetEndMin] = normalizeTimes(startTime, endTime);

        const rows = await dbRunner.all(
            "SELECT * FROM venue_bookings WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?)) AND status = 'booked'",
            [normalizedVenue]
        );

        const conflicts = [];
        for (const b of (rows || [])) {
            if (excludeSourceId && (String(b.source_id) === String(excludeSourceId) || String(b.id) === String(excludeSourceId))) {
                continue;
            }

            const bStartDate = b.date;
            const bEndDate = b.endDate || b.date;

            // Date overlap: A_start <= B_end && A_end >= B_start
            const datesOverlap = targetStartDate <= bEndDate && targetEndDate >= bStartDate;
            if (!datesOverlap) continue;

            const [bStartMin, bEndMin] = normalizeTimes(b.startTime, b.endTime);

            // Time overlap: newStart < existingEnd && newEnd > existingStart
            // Adjacent (back-to-back, e.g. newStart === bEndMin or newEnd === bStartMin) is ALLOWED!
            if (targetStartMin < bEndMin && targetEndMin > bStartMin) {
                conflicts.push({
                    id: b.id,
                    venue: b.venue,
                    date: b.date,
                    endDate: b.endDate,
                    startTime: b.startTime,
                    endTime: b.endTime,
                    slot: `${b.startTime || '09:00'} to ${b.endTime || '18:00'}`
                });
            }
        }

        if (conflicts.length > 0) {
            return {
                available: false,
                conflicts,
                message: "This venue is not available. It is already booked for the selected date and time."
            };
        }

        return {
            available: true,
            conflicts: [],
            message: "Venue is available"
        };
    }

    async createBooking({ venue, sourceType, sourceId, date, endDate, startTime, endTime }, tx = null) {
        if (!venue || !venue.trim() || !date) {
            return null;
        }

        const runner = tx || db;
        const avail = await this.checkAvailability(venue, date, startTime, endTime, sourceId, endDate, runner);
        if (!avail.available) {
            const err = new Error("This venue is not available. It is already booked for the selected date and time.");
            err.status = 409;
            err.conflicts = avail.conflicts;
            throw err;
        }

        const id = await generateBookingId(runner);
        const [sMin, eMin] = normalizeTimes(startTime, endTime);
        const sTimeStr = startTime || minutesToTimeString(sMin);
        const eTimeStr = endTime || minutesToTimeString(eMin);

        await runner.run(
            `INSERT INTO venue_bookings (
                id, venue, source_type, source_id, date, endDate, startTime, endTime, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'booked', ?)`,
            [
                id,
                venue.trim(),
                sourceType || 'manual',
                sourceId || id,
                date.trim(),
                (endDate && endDate.trim()) ? endDate.trim() : date.trim(),
                sTimeStr,
                eTimeStr,
                new Date().toISOString()
            ]
        );

        return id;
    }

    async updateBooking(sourceId, { venue, sourceType, date, endDate, startTime, endTime }, tx = null) {
        const runner = tx || db;
        if (!venue || !venue.trim() || !date) {
            await this.releaseBooking(sourceId, runner);
            return null;
        }

        const avail = await this.checkAvailability(venue, date, startTime, endTime, sourceId, endDate, runner);
        if (!avail.available) {
            const err = new Error("This venue is not available. It is already booked for the selected date and time.");
            err.status = 409;
            err.conflicts = avail.conflicts;
            throw err;
        }

        const existing = await runner.get("SELECT id FROM venue_bookings WHERE source_id = ?", [sourceId]);
        const [sMin, eMin] = normalizeTimes(startTime, endTime);
        const sTimeStr = startTime || minutesToTimeString(sMin);
        const eTimeStr = endTime || minutesToTimeString(eMin);

        if (existing) {
            await runner.run(
                `UPDATE venue_bookings SET venue = ?, date = ?, endDate = ?, startTime = ?, endTime = ?, status = 'booked'
                 WHERE source_id = ?`,
                [
                    venue.trim(),
                    date.trim(),
                    (endDate && endDate.trim()) ? endDate.trim() : date.trim(),
                    sTimeStr,
                    eTimeStr,
                    sourceId
                ]
            );
            return existing.id;
        } else {
            return await this.createBooking({ venue, sourceType, sourceId, date, endDate, startTime, endTime }, runner);
        }
    }

    async releaseBooking(sourceId, tx = null) {
        const runner = tx || db;
        await runner.run("UPDATE venue_bookings SET status = 'released' WHERE source_id = ?", [sourceId]);
        return { success: true };
    }

    async getSchedule(date = null, venue = null) {
        let sql = "SELECT * FROM venue_bookings WHERE status = 'booked'";
        const params = [];

        if (date && date.trim()) {
            sql += " AND date <= ? AND (endDate >= ? OR (endDate IS NULL AND date = ?))";
            params.push(date.trim(), date.trim(), date.trim());
        }
        if (venue && venue.trim()) {
            sql += " AND LOWER(TRIM(venue)) = LOWER(TRIM(?))";
            params.push(venue.trim());
        }
        sql += " ORDER BY date ASC, startTime ASC";

        const rows = await db.all(sql, params);
        return rows || [];
    }

    normalizeTimes(startTime, endTime, timeRangeStr) {
        return normalizeTimes(startTime, endTime, timeRangeStr);
    }

    async backfillBookings(dbHelper = null) {
        const runner = dbHelper || db;
        let createdCount = 0;
        let skippedCount = 0;
        const skippedIds = [];

        // Backfill training sessions
        const trainCols = await runner.all("PRAGMA table_info(training)");
        const hasTrainEndDate = (trainCols || []).some(c => c.name === 'endDate');
        const trainSql = hasTrainEndDate
            ? "SELECT id, venue, date, endDate, startTime, endTime FROM training"
            : "SELECT id, venue, date, startTime, endTime FROM training";
        const trainings = await runner.all(trainSql);
        for (const t of (trainings || [])) {
            const venue = t.venue ? t.venue.trim() : '';
            const date = t.date ? t.date.trim() : '';
            if (!venue || !date || (!t.startTime && !t.endTime)) {
                skippedCount++;
                skippedIds.push({ type: 'training', id: t.id, reason: 'Missing venue, date, or time' });
                continue;
            }

            const existing = await runner.get("SELECT id FROM venue_bookings WHERE source_id = ?", [t.id]);
            if (existing) {
                continue; // Idempotent: already backfilled
            }

            try {
                const [sMin, eMin] = normalizeTimes(t.startTime, t.endTime);
                const sTimeStr = t.startTime || minutesToTimeString(sMin);
                const eTimeStr = t.endTime || minutesToTimeString(eMin);
                const bId = "vb_tr_" + t.id;
                await runner.run(
                    `INSERT INTO venue_bookings (
                        id, venue, source_type, source_id, date, endDate, startTime, endTime, status, created_at
                    ) VALUES (?, ?, 'training', ?, ?, ?, ?, ?, 'booked', ?)`,
                    [
                        bId,
                        venue,
                        t.id,
                        date,
                        (t.endDate && t.endDate.trim()) ? t.endDate.trim() : date,
                        sTimeStr,
                        eTimeStr,
                        new Date().toISOString()
                    ]
                );
                createdCount++;
            } catch (err) {
                skippedCount++;
                skippedIds.push({ type: 'training', id: t.id, reason: err.message });
            }
        }

        // Backfill events
        const evCols = await runner.all("PRAGMA table_info(events)");
        const hasEvEndDate = (evCols || []).some(c => c.name === 'endDate');
        const evSql = hasEvEndDate
            ? "SELECT id, venue, date, endDate, time FROM events"
            : "SELECT id, venue, date, time FROM events";
        const events = await runner.all(evSql);
        for (const ev of (events || [])) {
            const venue = ev.venue ? ev.venue.trim() : '';
            const date = ev.date ? ev.date.trim() : '';
            if (!venue || !date || !ev.time || !ev.time.trim()) {
                skippedCount++;
                skippedIds.push({ type: 'event', id: ev.id, reason: 'Missing venue, date, or time' });
                continue;
            }

            const existing = await runner.get("SELECT id FROM venue_bookings WHERE source_id = ?", [ev.id]);
            if (existing) {
                continue; // Idempotent: already backfilled
            }

            try {
                const [sMin, eMin] = normalizeTimes(null, null, ev.time);
                const sTimeStr = minutesToTimeString(sMin);
                const eTimeStr = minutesToTimeString(eMin);
                const bId = "vb_ev_" + ev.id;
                await runner.run(
                    `INSERT INTO venue_bookings (
                        id, venue, source_type, source_id, date, endDate, startTime, endTime, status, created_at
                    ) VALUES (?, ?, 'event', ?, ?, ?, ?, ?, 'booked', ?)`,
                    [
                        bId,
                        venue,
                        ev.id,
                        date,
                        (ev.endDate && ev.endDate.trim()) ? ev.endDate.trim() : date,
                        sTimeStr,
                        eTimeStr,
                        new Date().toISOString()
                    ]
                );
                createdCount++;
            } catch (err) {
                skippedCount++;
                skippedIds.push({ type: 'event', id: ev.id, reason: err.message });
            }
        }

        return { createdCount, skippedCount, skippedIds };
    }
}

module.exports = new VenueService();

