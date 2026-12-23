// services/popup.service.js
// Service layer for editable Welcome Pop-ups (CRUD, validation, reordering, and public window filtering)

const db = require('../config/database');
const crypto = require('crypto');

const MAX_POPUPS = 10;
const VALID_TYPES = new Set(['internship', 'general']);

function getTodayIST() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function createValidationError(message, statusCode = 400) {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
}

function isValidYyyyMmDd(val) {
    if (!val) return true;
    if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
}

function isValidButtonLink(link) {
    if (!link || typeof link !== 'string') return false;
    const trimmed = link.trim();
    if (!trimmed || trimmed.length > 200) return false;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
        return false;
    }
    if (trimmed.startsWith('#')) {
        return /^#[A-Za-z0-9\-_?=&/]+$/.test(trimmed);
    }
    if (lower.startsWith('https://')) {
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:' && Boolean(parsed.hostname);
        } catch (e) {
            return false;
        }
    }
    return false;
}

function validateAndNormalizePayload(payload = {}, isUpdate = false, existing = null) {
    const pick = (key, fallback = '') => {
        if (payload[key] !== undefined && payload[key] !== null) return String(payload[key]).trim();
        if (isUpdate && existing && existing[key] !== undefined && existing[key] !== null) return String(existing[key]).trim();
        return fallback;
    };

    const type = pick('type', 'general').toLowerCase();
    if (!VALID_TYPES.has(type)) {
        throw createValidationError("Invalid pop-up type. Must be 'internship' or 'general'.");
    }

    const title = pick('title', '');
    if (!title) {
        throw createValidationError('Title is required.');
    }
    if (title.length > 120) {
        throw createValidationError('Title cannot exceed 120 characters.');
    }

    const description = pick('description', '');
    if (description.length > 500) {
        throw createValidationError('Description cannot exceed 500 characters.');
    }

    const badgeLabel = pick('badgeLabel', '');
    const venue = pick('venue', '');
    const mode = pick('mode', '');
    const extraNote = pick('extraNote', '');

    for (const [label, val] of [
        ['Badge label', badgeLabel],
        ['Venue', venue],
        ['Mode', mode],
        ['Extra note', extraNote]
    ]) {
        if (val.length > 200) {
            throw createValidationError(`${label} cannot exceed 200 characters.`);
        }
    }

    const defaultBtnLabel = type === 'internship' ? 'Apply on NITRA' : 'Read more...';
    const buttonLabel = pick('buttonLabel', defaultBtnLabel) || defaultBtnLabel;
    if (buttonLabel.length > 40) {
        throw createValidationError('Button label cannot exceed 40 characters.');
    }

    const defaultBtnLink = '#internships';
    const buttonLink = pick('buttonLink', defaultBtnLink) || defaultBtnLink;
    if (!isValidButtonLink(buttonLink)) {
        throw createValidationError("Button link must start with '#' (internal route) or 'https://' (valid HTTPS URL).");
    }

    const applyStartDate = pick('applyStartDate', '');
    const applyEndDate = pick('applyEndDate', '');
    const programmeStartDate = pick('programmeStartDate', '');
    const showFrom = pick('showFrom', '');
    const showUntil = pick('showUntil', '');

    for (const [label, dtVal] of [
        ['Application start date', applyStartDate],
        ['Application end date', applyEndDate],
        ['Internship start date', programmeStartDate],
        ['Show from date', showFrom],
        ['Show until date', showUntil]
    ]) {
        if (dtVal && !isValidYyyyMmDd(dtVal)) {
            throw createValidationError(`${label} must be a valid YYYY-MM-DD date.`);
        }
    }

    if (applyStartDate && applyEndDate && applyEndDate < applyStartDate) {
        throw createValidationError('Application end date cannot be before application start date.');
    }
    if (applyEndDate && programmeStartDate && programmeStartDate <= applyEndDate) {
        throw createValidationError('Internship start date must be after the application end date.');
    }
    if (applyStartDate && programmeStartDate && programmeStartDate < applyStartDate) {
        throw createValidationError('Internship start date cannot be before application start date.');
    }
    if (showFrom && showUntil && showUntil < showFrom) {
        throw createValidationError('Show until date cannot be before show from date.');
    }

    let isActive = 1;
    if (payload.isActive !== undefined) {
        isActive = (payload.isActive === true || payload.isActive === 1 || payload.isActive === '1' || payload.isActive === 'true') ? 1 : 0;
    } else if (isUpdate && existing) {
        isActive = Number(existing.isActive) === 1 ? 1 : 0;
    }

    let sortOrder = existing ? Number(existing.sortOrder || 0) : 0;
    if (payload.sortOrder !== undefined && payload.sortOrder !== null && payload.sortOrder !== '') {
        const parsedSort = parseInt(payload.sortOrder, 10);
        if (!Number.isNaN(parsedSort)) sortOrder = parsedSort;
    }

    return {
        type,
        badgeLabel,
        title,
        description,
        applyStartDate,
        applyEndDate,
        programmeStartDate,
        venue,
        mode,
        extraNote,
        buttonLabel,
        buttonLink,
        showFrom,
        showUntil,
        isActive,
        sortOrder
    };
}

class PopupService {
    isPopupVisibleToday(row, todayIST) {
        if (!row || Number(row.isActive) !== 1) return false;
        const today = todayIST || getTodayIST();
        const showFrom = (row.showFrom || '').trim();
        const showUntil = (row.showUntil || '').trim();
        const applyEndDate = (row.applyEndDate || '').trim();

        if (showFrom && today < showFrom) return false;
        const endBound = showUntil || applyEndDate;
        if (endBound && today > endBound) return false;
        return true;
    }

    async getPublicPopups() {
        const rows = await db.all(
            `SELECT id, type, badgeLabel, title, description,
                    applyStartDate, applyEndDate, programmeStartDate,
                    venue, mode, extraNote, buttonLabel, buttonLink,
                    showFrom, showUntil, isActive, sortOrder
             FROM welcome_popups
             WHERE isActive = 1
             ORDER BY sortOrder ASC, createdAt ASC`
        );
        const today = getTodayIST();
        return (rows || [])
            .filter(r => this.isPopupVisibleToday(r, today))
            .map(({ isActive, ...publicFields }) => publicFields);
    }

    async getAllPopups() {
        const rows = await db.all(
            `SELECT * FROM welcome_popups ORDER BY sortOrder ASC, createdAt ASC`
        );
        return rows || [];
    }

    async createPopup(payload) {
        const countRow = await db.get('SELECT COUNT(*) AS cnt FROM welcome_popups');
        if (countRow && Number(countRow.cnt) >= MAX_POPUPS) {
            throw createValidationError(`Maximum limit of ${MAX_POPUPS} pop-ups reached.`);
        }

        const normalized = validateAndNormalizePayload(payload, false, null);
        if (payload.sortOrder === undefined || payload.sortOrder === null || payload.sortOrder === '') {
            const maxRow = await db.get('SELECT COALESCE(MAX(sortOrder), -1) AS maxSort FROM welcome_popups');
            normalized.sortOrder = maxRow ? Number(maxRow.maxSort) + 1 : 0;
        }

        const year = new Date().getFullYear();
        let id = '';
        try {
            const seqName = `welcome_popups_${year}`;
            await db.run('CREATE TABLE IF NOT EXISTS id_sequences (seq_name TEXT PRIMARY KEY, seq_val INTEGER NOT NULL)');
            let row = await db.get('SELECT seq_val FROM id_sequences WHERE seq_name = ?', [seqName]);
            let nextVal;
            if (!row) {
                let maxNum = 0;
                const existingRows = await db.all('SELECT id FROM welcome_popups');
                for (const r of (existingRows || [])) {
                    if (!r.id) continue;
                    const parts = String(r.id).split('-');
                    const num = parseInt(parts[parts.length - 1], 10);
                    if (!Number.isNaN(num) && num > maxNum) maxNum = num;
                }
                nextVal = maxNum + 1;
                await db.run('INSERT INTO id_sequences (seq_name, seq_val) VALUES (?, ?)', [seqName, nextVal]);
            } else {
                nextVal = Number(row.seq_val) + 1;
                await db.run('UPDATE id_sequences SET seq_val = ? WHERE seq_name = ?', [nextVal, seqName]);
            }
            id = `POPUP-${year}-${String(nextVal).padStart(3, '0')}`;
        } catch (e) {
            id = `POPUP-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        }
        const nowIso = new Date().toISOString();

        await db.run(
            `INSERT INTO welcome_popups (
                id, type, badgeLabel, title, description,
                applyStartDate, applyEndDate, programmeStartDate,
                venue, mode, extraNote, buttonLabel, buttonLink,
                showFrom, showUntil, isActive, sortOrder, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                id,
                normalized.type,
                normalized.badgeLabel,
                normalized.title,
                normalized.description,
                normalized.applyStartDate,
                normalized.applyEndDate,
                normalized.programmeStartDate,
                normalized.venue,
                normalized.mode,
                normalized.extraNote,
                normalized.buttonLabel,
                normalized.buttonLink,
                normalized.showFrom,
                normalized.showUntil,
                normalized.isActive,
                normalized.sortOrder,
                nowIso,
                nowIso
            ]
        );

        return await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
    }

    async updatePopup(id, payload) {
        const existing = await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
        if (!existing) {
            throw createValidationError(`Pop-up with ID '${id}' not found.`, 404);
        }

        const normalized = validateAndNormalizePayload(payload, true, existing);
        const nowIso = new Date().toISOString();

        await db.run(
            `UPDATE welcome_popups SET
                type = ?, badgeLabel = ?, title = ?, description = ?,
                applyStartDate = ?, applyEndDate = ?, programmeStartDate = ?,
                venue = ?, mode = ?, extraNote = ?, buttonLabel = ?, buttonLink = ?,
                showFrom = ?, showUntil = ?, isActive = ?, sortOrder = ?, updatedAt = ?
             WHERE id = ?`,
            [
                normalized.type,
                normalized.badgeLabel,
                normalized.title,
                normalized.description,
                normalized.applyStartDate,
                normalized.applyEndDate,
                normalized.programmeStartDate,
                normalized.venue,
                normalized.mode,
                normalized.extraNote,
                normalized.buttonLabel,
                normalized.buttonLink,
                normalized.showFrom,
                normalized.showUntil,
                normalized.isActive,
                normalized.sortOrder,
                nowIso,
                id
            ]
        );

        return await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
    }

    async togglePopup(id, enabled) {
        const existing = await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
        if (!existing) {
            throw createValidationError(`Pop-up with ID '${id}' not found.`, 404);
        }
        const nextActive = (enabled !== undefined)
            ? ((enabled === true || enabled === 1 || enabled === '1' || enabled === 'true') ? 1 : 0)
            : (Number(existing.isActive) === 1 ? 0 : 1);

        const nowIso = new Date().toISOString();
        await db.run(
            'UPDATE welcome_popups SET isActive = ?, updatedAt = ? WHERE id = ?',
            [nextActive, nowIso, id]
        );

        return await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
    }

    async deletePopup(id) {
        const existing = await db.get('SELECT * FROM welcome_popups WHERE id = ?', [id]);
        if (!existing) {
            throw createValidationError(`Pop-up with ID '${id}' not found.`, 404);
        }
        await db.run('DELETE FROM welcome_popups WHERE id = ?', [id]);
        return { success: true, message: `Pop-up '${existing.title}' deleted successfully.`, id };
    }

    async reorderPopups(orderedIds) {
        if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
            throw createValidationError('orderedIds array is required.');
        }
        const nowIso = new Date().toISOString();
        await db.transaction(async (tx) => {
            for (let i = 0; i < orderedIds.length; i++) {
                await tx.run(
                    'UPDATE welcome_popups SET sortOrder = ?, updatedAt = ? WHERE id = ?',
                    [i, nowIso, String(orderedIds[i])]
                );
            }
        });
        return await this.getAllPopups();
    }
}

module.exports = new PopupService();
