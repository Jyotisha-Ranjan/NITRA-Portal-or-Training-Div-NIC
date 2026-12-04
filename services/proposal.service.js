// services/proposal.service.js
// Event and Inhouse Training proposal workflow service

const db = require('../config/database');
const { generateProposalId } = require('../utils/idGenerator.util');
const eventService = require('./event.service');
const trainingService = require('./training.service');
const venueService = require('./venue.service');

class ProposalService {
    async createProposal(user, data) {
        if (!data) throw new Error('Proposal data is required');

        const type = data.type === 'training' ? 'training' : 'event';
        const rawPayload = data.payload ? (typeof data.payload === 'string' ? JSON.parse(data.payload) : data.payload) : { ...data };
        delete rawPayload.type;

        // P3: Server-side validation - strip unknown and admin-only fields
        const forbiddenFields = ['id', 'status', 'flags', 'created_record_id', 'registrations', 'submitted_at', 'reviewed_by', 'reviewed_at', 'admin_remarks'];
        const payload = {};
        for (const [k, v] of Object.entries(rawPayload)) {
            if (!forbiddenFields.includes(k)) {
                payload[k] = v;
            }
        }

        if (!payload.title || !payload.title.trim()) {
            const err = new Error('Proposal title is required');
            err.status = 400;
            throw err;
        }

        // P3: Venue is required and must be an active venue in Master Data
        if (!payload.venue || !payload.venue.trim()) {
            const err = new Error('Venue is required');
            err.status = 400;
            throw err;
        }
        const activeVenues = await venueService.getVenues(true);
        const venueName = payload.venue.trim();
        const isActiveVenue = (activeVenues || []).some(v => v.name && v.name.toLowerCase() === venueName.toLowerCase());
        if (!isActiveVenue) {
            const err = new Error(`Selected venue "${venueName}" is not an active venue`);
            err.status = 400;
            throw err;
        }

        // P3: Validate date
        if (!payload.date || !payload.date.trim()) {
            const err = new Error('Date is required');
            err.status = 400;
            throw err;
        }

        // P3: Validate time formats
        if (type === 'training') {
            venueService.normalizeTimes(payload.startTime, payload.endTime);
        } else {
            venueService.normalizeTimes(payload.startTime || null, payload.endTime || null, payload.time);
        }

        // P3 & S8: Re-check venue availability at submit (409 if booked)
        const avail = await venueService.checkAvailability(
            venueName,
            payload.date,
            payload.startTime || null,
            payload.endTime || null,
            null,
            payload.endDate || null
        );
        if (!avail.available) {
            const err = new Error("This venue is not available. It is already booked for the selected date and time.");
            err.status = 409;
            err.conflicts = avail.conflicts;
            throw err;
        }

        // P2: Pending proposals create no rows in events or training, never appear on public site or calendar, and do not block venue bookings
        const id = await generateProposalId(db);
        const username = user ? (user.username || 'proposer') : 'proposer';
        const role = user ? (user.role || 'mentor') : 'mentor';
        const submittedAt = new Date().toISOString();

        await db.run(
            `INSERT INTO event_proposals (
                id, type, payload, proposed_by, proposed_by_role, status, admin_remarks,
                submitted_at, reviewed_by, reviewed_at, created_record_id
            ) VALUES (?, ?, ?, ?, ?, 'pending', null, ?, null, null, null)`,
            [
                id,
                type,
                JSON.stringify(payload),
                username,
                role,
                submittedAt
            ]
        );

        return {
            success: true,
            id,
            proposal: {
                id,
                type,
                payload,
                proposed_by: username,
                proposed_by_role: role,
                status: 'pending',
                submitted_at: submittedAt
            }
        };
    }

    async getMyProposals(username) {
        if (!username) return [];
        const rows = await db.all(
            "SELECT * FROM event_proposals WHERE proposed_by = ? ORDER BY submitted_at DESC",
            [username]
        );
        return (rows || []).map(r => {
            try {
                r.payload = JSON.parse(r.payload || '{}');
            } catch (e) {
                r.payload = {};
            }
            return r;
        });
    }

    async getById(id, requestingUser = null) {
        const row = await db.get("SELECT * FROM event_proposals WHERE id = ?", [id]);
        if (!row) return null;

        try {
            row.payload = JSON.parse(row.payload || '{}');
        } catch (e) {
            row.payload = {};
        }

        if (requestingUser) {
            const isAdmin = requestingUser.role === 'admin';
            const isOwner = requestingUser.username && requestingUser.username === row.proposed_by;
            if (!isAdmin && !isOwner) {
                const err = new Error('Unauthorized to view this proposal');
                err.status = 403;
                throw err;
            }
        }

        return row;
    }

    async updateProposal(id, user, data) {
        const proposal = await this.getById(id);
        if (!proposal) {
            const err = new Error('Proposal not found');
            err.status = 404;
            throw err;
        }

        const isAdmin = user && user.role === 'admin';
        const isOwner = user && user.username && user.username === proposal.proposed_by;

        if (!isOwner && !isAdmin) {
            const err = new Error('Unauthorized to edit this proposal');
            err.status = 403;
            throw err;
        }

        if (proposal.status !== 'pending') {
            const err = new Error(`Cannot edit proposal with status "${proposal.status}". Only pending proposals may be edited.`);
            err.status = 400; // Return 400/409
            err.statusCode = 409;
            throw err;
        }

        const type = data.type ? (data.type === 'training' ? 'training' : 'event') : proposal.type;
        const rawPayload = data.payload ? (typeof data.payload === 'string' ? JSON.parse(data.payload) : data.payload) : { ...proposal.payload, ...data };
        delete rawPayload.type;

        // P3: Server-side validation - strip unknown and admin-only fields
        const forbiddenFields = ['id', 'status', 'flags', 'created_record_id', 'registrations', 'submitted_at', 'reviewed_by', 'reviewed_at', 'admin_remarks'];
        const newPayload = {};
        for (const [k, v] of Object.entries(rawPayload)) {
            if (!forbiddenFields.includes(k)) {
                newPayload[k] = v;
            }
        }

        if (!newPayload.title || !newPayload.title.trim()) {
            const err = new Error('Proposal title is required');
            err.status = 400;
            throw err;
        }

        // P3: Venue is required and must be active
        if (!newPayload.venue || !newPayload.venue.trim()) {
            const err = new Error('Venue is required');
            err.status = 400;
            throw err;
        }
        const activeVenues = await venueService.getVenues(true);
        const venueName = newPayload.venue.trim();
        const isActiveVenue = (activeVenues || []).some(v => v.name && v.name.toLowerCase() === venueName.toLowerCase());
        if (!isActiveVenue) {
            const err = new Error(`Selected venue "${venueName}" is not an active venue`);
            err.status = 400;
            throw err;
        }

        // P3: Validate date and time
        if (!newPayload.date || !newPayload.date.trim()) {
            const err = new Error('Date is required');
            err.status = 400;
            throw err;
        }
        if (type === 'training') {
            venueService.normalizeTimes(newPayload.startTime, newPayload.endTime);
        } else {
            venueService.normalizeTimes(newPayload.startTime || null, newPayload.endTime || null, newPayload.time);
        }

        // P3 & S8: Re-check venue availability on proposal edit (409 if booked)
        const avail = await venueService.checkAvailability(
            venueName,
            newPayload.date,
            newPayload.startTime || null,
            newPayload.endTime || null,
            null,
            newPayload.endDate || null
        );
        if (!avail.available) {
            const err = new Error("This venue is not available. It is already booked for the selected date and time.");
            err.status = 409;
            err.conflicts = avail.conflicts;
            throw err;
        }

        await db.run(
            "UPDATE event_proposals SET type = ?, payload = ? WHERE id = ?",
            [type, JSON.stringify(newPayload), id]
        );

        return { success: true, id };
    }

    async withdrawProposal(id, user) {
        const proposal = await this.getById(id);
        if (!proposal) {
            const err = new Error('Proposal not found');
            err.status = 404;
            throw err;
        }

        const isAdmin = user && user.role === 'admin';
        const isOwner = user && user.username && user.username === proposal.proposed_by;

        if (!isOwner && !isAdmin) {
            const err = new Error('Unauthorized to withdraw this proposal');
            err.status = 403;
            throw err;
        }

        if (proposal.status !== 'pending') {
            const err = new Error(`Cannot withdraw proposal with status "${proposal.status}". Only pending proposals may be withdrawn.`);
            err.status = 400;
            throw err;
        }

        await db.run("DELETE FROM event_proposals WHERE id = ?", [id]);
        return { success: true, id };
    }

    async getAll(filter = {}) {
        let sql = "SELECT * FROM event_proposals";
        const params = [];
        const conditions = [];

        if (filter.status) {
            conditions.push("status = ?");
            params.push(filter.status);
        }
        if (filter.type) {
            conditions.push("type = ?");
            params.push(filter.type);
        }
        if (filter.proposed_by) {
            conditions.push("proposed_by = ?");
            params.push(filter.proposed_by);
        }

        if (conditions.length > 0) {
            sql += " WHERE " + conditions.join(" AND ");
        }
        sql += " ORDER BY submitted_at DESC";

        const rows = await db.all(sql, params);
        return (rows || []).map(r => {
            try {
                r.payload = JSON.parse(r.payload || '{}');
            } catch (e) {
                r.payload = {};
            }
            return r;
        });
    }

    async getPendingCount() {
        const row = await db.get("SELECT COUNT(*) as count FROM event_proposals WHERE status = 'pending'");
        return row ? Number(row.count) : 0;
    }

    async approveProposal(id, adminUser, remarks = '') {
        const proposal = await this.getById(id);
        if (!proposal) {
            const err = new Error('Proposal not found');
            err.status = 404;
            throw err;
        }

        if (proposal.status !== 'pending') {
            const err = new Error(`Proposal is already ${proposal.status}`);
            err.status = 409;
            throw err;
        }

        const payload = proposal.payload || {};

        // Venue conflict re-check at approval time
        if (payload.venue && payload.date) {
            const avail = await venueService.checkAvailability(
                payload.venue,
                payload.date,
                payload.startTime,
                payload.endTime,
                null,
                payload.endDate
            );
            if (!avail.available) {
                const err = new Error(`Cannot approve proposal: Venue conflict detected. ${avail.message}`);
                err.status = 409;
                err.conflicts = avail.conflicts;
                throw err;
            }
        }

        // Create the real record via existing services
        let createdRecordId;
        if (proposal.type === 'event') {
            createdRecordId = await eventService.createEvent(payload);
        } else {
            createdRecordId = await trainingService.createTraining({
                ...payload,
                category: payload.category || 'inhouse'
            });
        }

        const reviewer = adminUser ? (adminUser.username || 'admin') : 'admin';
        const reviewedAt = new Date().toISOString();

        // Atomic conditional update ensuring proposal was still pending
        const updateRes = await db.run(
            `UPDATE event_proposals SET
                status = 'approved',
                admin_remarks = ?,
                reviewed_by = ?,
                reviewed_at = ?,
                created_record_id = ?
             WHERE id = ? AND status = 'pending'`,
            [remarks || null, reviewer, reviewedAt, createdRecordId, id]
        );

        if (!updateRes || updateRes.changes === 0) {
            // Concurrent approval won race: clean up the redundant live record
            if (proposal.type === 'event') {
                await eventService.deleteEvent(createdRecordId);
            } else {
                await trainingService.deleteTraining(createdRecordId);
            }
            const err = new Error(`Proposal is already approved`);
            err.status = 409;
            throw err;
        }

        return {
            success: true,
            status: 'approved',
            id,
            created_record_id: createdRecordId
        };
    }

    async rejectProposal(id, adminUser, remarks) {
        if (!remarks || !remarks.trim()) {
            const err = new Error('Rejection remarks are required');
            err.status = 400;
            throw err;
        }

        const proposal = await this.getById(id);
        if (!proposal) {
            const err = new Error('Proposal not found');
            err.status = 404;
            throw err;
        }

        if (proposal.status !== 'pending') {
            const err = new Error(`Proposal is already ${proposal.status}`);
            err.status = 400;
            throw err;
        }

        const reviewer = adminUser ? (adminUser.username || 'admin') : 'admin';
        const reviewedAt = new Date().toISOString();

        await db.run(
            `UPDATE event_proposals SET
                status = 'rejected',
                admin_remarks = ?,
                reviewed_by = ?,
                reviewed_at = ?
             WHERE id = ?`,
            [remarks.trim(), reviewer, reviewedAt, id]
        );

        return {
            success: true,
            status: 'rejected',
            id
        };
    }
}

module.exports = new ProposalService();

