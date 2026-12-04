// services/registration.service.js
// Business logic for programme registrations (training, events, bootcamps, inhouse)

const db = require('../config/database');
const { generateRegistrationId } = require('../utils/idGenerator.util');
const registrationFieldService = require('./registrationField.service');
const { validateEmail, validateTel, validateNumber } = require('../utils/validators');

function normalizeProgrammeStatus(raw) {
    if (!raw) return 'Upcoming';
    const s = String(raw).trim().toLowerCase();
    if (s === 'completed' || s === 'closed' || s === 'finished') return 'Completed';
    if (s === 'in-progress' || s === 'in_progress' || s === 'ongoing' || s === 'live' || s === 'active') return 'In-Progress';
    return 'Upcoming';
}

function getTodayIST() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

class RegistrationService {
    normalizeProgrammeStatus(raw) {
        return normalizeProgrammeStatus(raw);
    }

    async register(programmeType, programmeId, data = {}, ip = '') {
        // Anti-abuse honeypot check: silently discard request if filled
        if (data._hp_company && String(data._hp_company).trim() !== '') {
            return {
                success: true,
                referenceNo: 'NITRA-REG-0000-000',
                message: 'Registration submitted successfully.'
            };
        }

        const type = String(programmeType || '').trim().toLowerCase();
        const normType = (type === 'events' || type === 'event') ? 'event' : 'training';
        const table = normType === 'event' ? 'events' : 'training';

        // 1. Fetch programme
        const programme = await db.get(`SELECT * FROM ${table} WHERE id = ?`, [programmeId]);
        if (!programme) {
            const err = new Error(`${normType === 'event' ? 'Event' : 'Training programme'} not found.`);
            err.statusCode = 404;
            throw err;
        }

        // 2. Validate Programme Status
        const normStatus = normalizeProgrammeStatus(programme.status);
        if (normStatus === 'In-Progress') {
            const err = new Error("Registration is closed as the programme is already in-progress.");
            err.statusCode = 403;
            throw err;
        }
        if (normStatus === 'Completed') {
            const err = new Error("Registration is closed as the programme has completed.");
            err.statusCode = 403;
            throw err;
        }

        // Event-specific regStatus check
        if (normType === 'event' && programme.regStatus && String(programme.regStatus).trim().toLowerCase() === 'closed') {
            const err = new Error("Registration is closed for this event.");
            err.statusCode = 403;
            throw err;
        }

        // 3. Validate Registration Window (IST)
        const todayIST = getTodayIST();
        if (programme.regStartDate && String(programme.regStartDate).trim()) {
            const startDate = String(programme.regStartDate).trim();
            if (todayIST < startDate) {
                const err = new Error(`Registration opens on ${startDate}.`);
                err.statusCode = 403;
                throw err;
            }
        }

        if (programme.regClosingDate && String(programme.regClosingDate).trim()) {
            const closingDate = String(programme.regClosingDate).trim();
            // The closing date itself is open until 23:59 IST, so todayIST must not be > closingDate
            if (todayIST > closingDate) {
                const err = new Error("Registration is closed as the deadline has passed.");
                err.statusCode = 403;
                throw err;
            }
        }

        // 4. Validate Fields against configured registration_fields
        const visibleFields = await registrationFieldService.getFields(false);
        const answers = [];
        let nameVal = '';
        let emailVal = '';
        let phoneVal = '';

        for (const field of visibleFields) {
            // Find value in data by field.key, field.label, or common aliases
            let val = data[field.key];
            if (val === undefined && data[field.label]) val = data[field.label];
            if (val === undefined && field.key === 'phone' && data.mobile) val = data.mobile;
            if (val === undefined && field.key === 'name' && (data.fullName || data.full_name)) val = data.fullName || data.full_name;

            let strVal = (val !== undefined && val !== null) ? String(val).trim() : '';

            // Handle Department with affiliation/category (NIC/State)
            if (field.key === 'department' || (field.label && field.label.toLowerCase() === 'department')) {
                const deptOrg = (data.department_type || data.department_org || '').toString().trim();
                if (deptOrg && strVal) {
                    if (!strVal.startsWith(deptOrg + ' - ') && !strVal.startsWith('[' + deptOrg + ']') && !strVal.startsWith(deptOrg + ': ')) {
                        strVal = `${deptOrg} - ${strVal}`;
                    }
                }
            }

            // Check required
            if (field.is_required && !strVal) {
                const err = new Error(`${field.label} is required.`);
                err.statusCode = 400;
                throw err;
            }

            // Type validations if value is provided
            if (strVal) {
                if (field.type === 'email') {
                    const check = validateEmail(strVal, { required: field.is_required, fieldName: field.label });
                    if (!check.isValid) {
                        const err = new Error(check.error || `Please enter a valid email address for ${field.label}.`);
                        err.statusCode = 400;
                        throw err;
                    }
                } else if (field.type === 'phone') {
                    const check = validateTel(strVal, { required: field.is_required, fieldName: field.label });
                    if (!check.isValid) {
                        const err = new Error(check.error || `Please enter a valid 10-digit phone number for ${field.label}.`);
                        err.statusCode = 400;
                        throw err;
                    }
                } else if (field.type === 'number') {
                    const check = validateNumber(strVal, { required: field.is_required, fieldName: field.label });
                    if (!check.isValid) {
                        const err = new Error(check.error || `${field.label} must be a valid number.`);
                        err.statusCode = 400;
                        throw err;
                    }
                } else if (field.type === 'dropdown' && Array.isArray(field.options) && field.options.length > 0 && field.key !== 'department' && field.key !== 'designation' && (!field.label || (field.label.toLowerCase() !== 'department' && field.label.toLowerCase() !== 'designation'))) {
                    if (!field.options.includes(strVal)) {
                        const err = new Error(`Invalid option selected for ${field.label}.`);
                        err.statusCode = 400;
                        throw err;
                    }
                }
            }

            if (field.key === 'name') nameVal = strVal;
            if (field.key === 'email') emailVal = strVal.toLowerCase();
            if (field.key === 'phone') phoneVal = strVal;

            answers.push({
                key: field.key,
                label: field.label,
                value: strVal
            });
        }

        // Dedupe key: normalised email (lower-case) if visible / provided, otherwise normalised phone
        let dedupeKey = emailVal || phoneVal || (data.email ? String(data.email).trim().toLowerCase() : '') || (data.phone ? String(data.phone).trim() : '');
        if (!dedupeKey) {
            dedupeKey = nameVal.toLowerCase() || 'visitor_' + Date.now();
        }

        const programmeKind = (normType === 'event') ? 'event' : (programme.category || 'training');

        // 5. Execute atomic transaction (Check duplicate, Check capacity, Generate ID, Insert)
        let referenceNo = '';
        await db.transaction(async (tx) => {
            // Re-check duplicate inside transaction
            const dup = await tx.get(
                "SELECT id FROM registrations WHERE programme_type = ? AND programme_id = ? AND dedupe_key = ?",
                [normType, programmeId, dedupeKey]
            );
            if (dup) {
                const err = new Error("You are already registered for this programme.");
                err.statusCode = 409;
                throw err;
            }

            // Re-check capacity inside transaction
            const maxParticipants = programme.maxParticipants ? parseInt(programme.maxParticipants, 10) : null;
            if (maxParticipants && maxParticipants > 0) {
                const countRow = await tx.get(
                    "SELECT COUNT(*) as count FROM registrations WHERE programme_type = ? AND programme_id = ?",
                    [normType, programmeId]
                );
                if (countRow && countRow.count >= maxParticipants) {
                    const err = new Error("Registration is closed as all seats are full.");
                    err.statusCode = 409;
                    throw err;
                }
            }

            // Generate atomic ID e.g. NITRA-REG-2026-001
            referenceNo = await generateRegistrationId(tx);
            const nowIso = new Date().toISOString();

            // Insert into registrations table
            await tx.run(
                `INSERT INTO registrations (id, programme_type, programme_id, programme_kind, name, email, phone, answers, dedupe_key, registered_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [referenceNo, normType, programmeId, programmeKind, nameVal, emailVal, phoneVal, JSON.stringify(answers), dedupeKey, nowIso]
            );

            // Backward compatibility: if training, also update training.registrations array
            if (normType === 'training') {
                try {
                    let oldList = [];
                    if (programme.registrations) {
                        try { oldList = JSON.parse(programme.registrations); } catch (e) {}
                    }
                    if (!Array.isArray(oldList)) oldList = [];
                    oldList.push({
                        email: emailVal,
                        name: nameVal,
                        phone: phoneVal,
                        registeredAt: nowIso,
                        referenceNo: referenceNo
                    });
                    await tx.run("UPDATE training SET registrations = ? WHERE id = ?", [JSON.stringify(oldList), programmeId]);
                } catch (e) {
                    // Non-blocking
                }
            }
        });

        return {
            success: true,
            referenceNo,
            message: `Registration successful! Your reference number is ${referenceNo}.`
        };
    }

    async getRegistrations(programmeType, programmeId, options = {}) {
        const type = String(programmeType || '').trim().toLowerCase();
        const normType = (type === 'events' || type === 'event') ? 'event' : 'training';
        const table = normType === 'event' ? 'events' : 'training';

        const programme = await db.get(`SELECT * FROM ${table} WHERE id = ?`, [programmeId]);
        if (!programme) {
            const err = new Error(`${normType === 'event' ? 'Event' : 'Training programme'} not found.`);
            err.statusCode = 404;
            throw err;
        }

        const rows = await db.all(
            "SELECT * FROM registrations WHERE programme_type = ? AND programme_id = ? ORDER BY registered_at ASC",
            [normType, programmeId]
        );

        // Fallback for legacy training registrations stored only in training.registrations JSON array
        if (normType === 'training' && (!rows || rows.length === 0) && programme.registrations) {
            try {
                const oldList = typeof programme.registrations === 'string' ? JSON.parse(programme.registrations) : programme.registrations;
                if (Array.isArray(oldList) && oldList.length > 0) {
                    oldList.forEach((item, idx) => {
                        const email = typeof item === 'string' ? item : (item.email || '');
                        const name = item.name || '';
                        const phone = item.phone || '';
                        const regAt = item.registeredAt || programme.created_at || new Date().toISOString();
                        const refNo = item.referenceNo || `NITRA-REG-LEGACY-${idx + 1}`;
                        rows.push({
                            id: refNo,
                            programme_type: 'training',
                            programme_id: programmeId,
                            programme_kind: programme.category || 'training',
                            name: name,
                            email: email,
                            phone: phone,
                            answers: JSON.stringify([
                                { key: 'name', label: 'Full Name', value: name },
                                { key: 'email', label: 'Email Address', value: email },
                                { key: 'phone', label: 'Phone Number', value: phone }
                            ]),
                            dedupe_key: email.toLowerCase() || phone || ('legacy_' + idx),
                            registered_at: regAt
                        });
                    });
                }
            } catch (e) {}
        }

        const currentFields = await registrationFieldService.getFields(true);

        let formattedRegistrations = (rows || []).map(r => {
            let parsedAnswers = [];
            try {
                parsedAnswers = JSON.parse(r.answers);
            } catch (e) {
                parsedAnswers = [];
            }
            return {
                id: r.id,
                programme_type: r.programme_type,
                programme_id: r.programme_id,
                programme_kind: r.programme_kind,
                name: r.name,
                email: r.email,
                phone: r.phone,
                answers: parsedAnswers,
                registered_at: r.registered_at
            };
        });

        const totalUnfiltered = formattedRegistrations.length;

        // Apply search query filter if provided
        const q = (options && options.q ? String(options.q) : '').trim().toLowerCase();
        if (q) {
            formattedRegistrations = formattedRegistrations.filter(r => {
                if ((r.id || '').toLowerCase().includes(q)) return true;
                if ((r.name || '').toLowerCase().includes(q)) return true;
                if ((r.email || '').toLowerCase().includes(q)) return true;
                if ((r.phone || '').toLowerCase().includes(q)) return true;
                if (Array.isArray(r.answers)) {
                    for (const a of r.answers) {
                        if (String(a.value || '').toLowerCase().includes(q)) return true;
                    }
                }
                return false;
            });
        }

        const totalFiltered = formattedRegistrations.length;

        // Apply pagination if page and/or limit are specified
        let pagedRegistrations = formattedRegistrations;
        let page = null;
        let limit = null;
        let totalPages = 1;

        if (options && (options.page !== undefined || options.limit !== undefined)) {
            page = Math.max(1, parseInt(options.page, 10) || 1);
            limit = Math.max(1, parseInt(options.limit, 10) || 10);
            totalPages = Math.ceil(totalFiltered / limit) || 1;
            const offset = (page - 1) * limit;
            pagedRegistrations = formattedRegistrations.slice(offset, offset + limit);
        }

        const result = {
            programme: {
                id: programme.id,
                title: programme.title,
                category: programme.category || normType,
                kind: (normType === 'event') ? 'Event' : (programme.category === 'bootcamp' ? 'Bootcamp' : (programme.category === 'inhouse' ? 'Inhouse Training' : 'Training')),
                date: programme.date,
                time: programme.time || `${programme.startTime || ''} - ${programme.endTime || ''}`.trim(),
                venue: programme.venue,
                maxParticipants: programme.maxParticipants,
                registrationsCount: totalUnfiltered
            },
            fields: currentFields,
            registrations: pagedRegistrations
        };

        if (page !== null && limit !== null) {
            result.pagination = {
                page,
                limit,
                total: totalFiltered,
                totalPages
            };
        }

        return result;
    }
}

module.exports = new RegistrationService();

