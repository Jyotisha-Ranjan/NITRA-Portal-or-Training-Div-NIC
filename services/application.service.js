// services/application.service.js
// Internship application business logic with Resume & ID Proof support

const fs = require('fs');
const path = require('path');
const config = require('../config/app.config');
const db = require('../config/database');
const { generateAppId, generateNotificationId } = require('../utils/idGenerator.util');
const {
    normalizeApplicationIdentity,
    getNowIST,
    formatDateDDMonYYYY,
    maskApplicationId
} = require('../utils/internshipNorm.util');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const crypto = require('crypto');

const WINDOW_REASON_MESSAGES = {
    OPEN: 'Applications are currently open.',
    OPEN_MANUAL: 'Applications are open.',
    NOT_STARTED: 'Applications have not started yet.',
    CLOSED: 'The internship application window has closed.',
    NO_WINDOW_CONFIGURED: 'No internship application window is currently configured.'
};

function maskName(name) {
    if (!name) return '';
    const str = String(name).trim();
    if (str.length <= 2) return str;
    if (str.length === 3) return str[0] + '*' + str[2];
    return str.slice(0, 2) + '*'.repeat(str.length - 3) + str.slice(-1);
}

class ApplicationService {
    maskName(name) {
        return maskName(name);
    }

    /**
     * Single source of truth for whether internship applications are currently open.
     * Uses server time in Asia/Kolkata (IST).
     *   - Manual override ON  (internship_applications_enabled == 1): mode = "MANUAL", isOpen = true, reason = "OPEN_MANUAL"
     *   - Manual override OFF (internship_applications_enabled == 0): mode = "AUTO", follows enabled internship pop-up dates
     */
    async getInternshipApplicationStatus(nowOverride = null) {
        const { dateStr: todayIST, serverNow } = getNowIST(nowOverride || new Date());

        let manualOverrideOn = false;
        try {
            const settings = await db.get("SELECT internship_applications_enabled FROM settings WHERE id = 1");
            if (settings && settings.internship_applications_enabled !== undefined && settings.internship_applications_enabled !== null) {
                manualOverrideOn = Number(settings.internship_applications_enabled) === 1;
            }
        } catch (e) {
            manualOverrideOn = false;
        }

        // Latest enabled internship popup with configured window dates
        let popup = null;
        try {
            popup = await db.get(
                `SELECT id, title, applyStartDate, applyEndDate, programmeStartDate
                 FROM welcome_popups
                 WHERE LOWER(COALESCE(type, '')) = 'internship'
                   AND isActive = 1
                   AND (TRIM(COALESCE(applyStartDate, '')) != '' OR TRIM(COALESCE(applyEndDate, '')) != '')
                 ORDER BY COALESCE(NULLIF(TRIM(applyEndDate), ''), TRIM(applyStartDate)) DESC,
                          sortOrder ASC,
                          updatedAt DESC
                 LIMIT 1`
            );
        } catch (e) {
            popup = null;
        }

        const startDate = (popup && popup.applyStartDate && String(popup.applyStartDate).trim()) || null;
        const endDate = (popup && popup.applyEndDate && String(popup.applyEndDate).trim()) || null;

        if (manualOverrideOn) {
            return {
                isOpen: true,
                mode: 'MANUAL',
                reason: 'OPEN_MANUAL',
                startDate,
                endDate,
                serverNow,
                message: 'Applications are open.'
            };
        }

        if (!popup || !startDate || !endDate) {
            return {
                isOpen: false,
                mode: 'AUTO',
                reason: 'NO_WINDOW_CONFIGURED',
                startDate,
                endDate,
                serverNow,
                message: WINDOW_REASON_MESSAGES.NO_WINDOW_CONFIGURED
            };
        }

        // Compare YYYY-MM-DD in IST:
        // startDate at 00:00:00 IST -> inclusive (todayIST >= startDate)
        // endDate at 23:59:59 IST -> inclusive (todayIST <= endDate)
        if (todayIST < startDate) {
            return {
                isOpen: false,
                mode: 'AUTO',
                reason: 'NOT_STARTED',
                startDate,
                endDate,
                serverNow,
                message: `Applications open from ${formatDateDDMonYYYY(startDate)}.`
            };
        }

        if (todayIST > endDate) {
            return {
                isOpen: false,
                mode: 'AUTO',
                reason: 'CLOSED',
                startDate,
                endDate,
                serverNow,
                message: `Applications are closed. Window was ${formatDateDDMonYYYY(startDate)} to ${formatDateDDMonYYYY(endDate)}.`
            };
        }

        return {
            isOpen: true,
            mode: 'AUTO',
            reason: 'OPEN',
            startDate,
            endDate,
            serverNow,
            message: `Applications open: ${formatDateDDMonYYYY(startDate)} to ${formatDateDDMonYYYY(endDate)}`
        };
    }

    async findDuplicateApplication(executor, identity, excludeId = null) {
        const nameNorm = identity.name_norm || '';
        const dobNorm = identity.dob_norm || '';
        const emailNorm = identity.email_norm || '';
        const mobileNorm = identity.mobile_norm || '';

        const conditions = [];
        const params = [];

        if (nameNorm && dobNorm) {
            conditions.push("(name_norm = ? AND dob_norm = ?)");
            params.push(nameNorm, dobNorm);
        }
        if (emailNorm) {
            conditions.push("email_norm = ?");
            params.push(emailNorm);
        }
        if (mobileNorm) {
            conditions.push("mobile_norm = ?");
            params.push(mobileNorm);
        }

        if (conditions.length === 0) return null;

        let sql = `
            SELECT id, name_norm, dob_norm, email_norm, mobile_norm, status
            FROM applications
            WHERE LOWER(COALESCE(status, '')) NOT IN ('cancelled', 'withdrawn', 'duplicate')
              AND (${conditions.join(' OR ')})
        `;
        if (excludeId) {
            sql += " AND LOWER(id) != LOWER(?)";
            params.push(String(excludeId).trim());
        }
        sql += " ORDER BY rowid ASC LIMIT 1";

        const match = await executor.get(sql, params);
        if (!match) return null;

        const matchedOn = [];
        if (nameNorm && dobNorm && match.name_norm === nameNorm && match.dob_norm === dobNorm) {
            matchedOn.push('name+dob');
        }
        if (emailNorm && match.email_norm === emailNorm) {
            matchedOn.push('email');
        }
        if (mobileNorm && match.mobile_norm === mobileNorm) {
            matchedOn.push('mobile');
        }

        return {
            existingId: match.id,
            maskedApplicationHint: maskApplicationId(match.id),
            matchedOn
        };
    }

    async checkDuplicate(payload = {}) {
        const identity = normalizeApplicationIdentity({
            name: payload.fullName !== undefined ? payload.fullName : payload.name,
            dob: payload.dob,
            mobile: payload.mobile,
            email: payload.email
        });
        const dup = await this.findDuplicateApplication(db, identity, payload.excludeId || null);
        if (!dup) {
            return { duplicate: false };
        }
        return {
            duplicate: true,
            maskedApplicationHint: dup.maskedApplicationHint,
            matchedOn: dup.matchedOn
        };
    }

    async verifyEditAccess({ applicationId, dob, mobile, email, contact } = {}) {
        const cleanId = String(applicationId || '').trim();
        if (!cleanId) {
            const err = new Error('Application ID is required.');
            err.status = 400;
            throw err;
        }
        const app = await db.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [cleanId]);
        if (!app) {
            const err = new Error('Application ID or verification details did not match.');
            err.status = 403;
            throw err;
        }
        if (String(app.status || '').trim().toLowerCase() !== 'submitted') {
            const err = new Error(`Editing is only allowed while status is "Submitted" (current status: ${app.status || 'Unknown'}).`);
            err.status = 403;
            throw err;
        }

        const windowStatus = await this.getInternshipApplicationStatus();
        if (!windowStatus.isOpen) {
            const err = new Error(windowStatus.message || 'Applications are currently closed.');
            err.status = 403;
            err.code = 'APPLICATIONS_CLOSED';
            err.reason = windowStatus.reason;
            throw err;
        }

        const normInput = normalizeApplicationIdentity({
            dob,
            mobile: mobile || contact || '',
            email: email || contact || ''
        });
        const normApp = normalizeApplicationIdentity(app);

        const dobMatches = Boolean(normInput.dob_norm && normApp.dob_norm && normInput.dob_norm === normApp.dob_norm);
        const mobileMatches = Boolean(normInput.mobile_norm && normApp.mobile_norm && normInput.mobile_norm === normApp.mobile_norm);
        const emailMatches = Boolean(normInput.email_norm && normApp.email_norm && normInput.email_norm === normApp.email_norm);

        if (!dobMatches || (!mobileMatches && !emailMatches)) {
            const err = new Error('Application ID or verification details did not match.');
            err.status = 403;
            throw err;
        }

        const editToken = jwt.sign(
            { scope: 'internship_edit', appId: app.id },
            config.JWT.SECRET,
            { expiresIn: '30m' }
        );

        return {
            success: true,
            editToken,
            applicationId: app.id,
            expiresInSeconds: 1800
        };
    }

    verifyEditToken(token, expectedAppId) {
        if (!token) return null;
        try {
            const decoded = jwt.verify(token, config.JWT.SECRET);
            if (!decoded || decoded.scope !== 'internship_edit' || !decoded.appId) return null;
            if (expectedAppId && String(decoded.appId).toLowerCase() !== String(expectedAppId).trim().toLowerCase()) {
                return null;
            }
            return decoded;
        } catch (e) {
            return null;
        }
    }

    async getApplicationCounts(filter = {}) {
        const whereParts = ["UPPER(COALESCE(status, '')) != 'DUPLICATE'"];
        const params = [];
        if (filter.mentorId || filter.assigned_mentor) {
            const clean = String(filter.mentorId || filter.assigned_mentor).trim().toLowerCase();
            whereParts.push("(LOWER(COALESCE(assigned_mentor, '')) = ? OR LOWER(COALESCE(mentorId, '')) = ? OR LOWER(COALESCE(assigned_mentor, '')) LIKE ? OR LOWER(COALESCE(mentorId, '')) LIKE ?)");
            params.push(clean, clean, '%' + clean + '%', '%' + clean + '%');
        }
        const whereClause = " WHERE " + whereParts.join(" AND ");

        const appRows = await db.all(`
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN status IN ('Submitted', 'Under Scrutiny', 'Correction Needed') THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN status = 'Shortlisted' THEN 1 ELSE 0 END) as shortlisted,
                SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) as approved,
                SUM(CASE WHEN status = 'Internship Started' THEN 1 ELSE 0 END) as active,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed
            FROM applications
            ${whereClause}
        `, params);
        const appStats = (appRows && appRows[0]) || {};

        const techRows = await db.all(`
            SELECT COALESCE(NULLIF(TRIM(techInterest), ''), 'General') as tech, COUNT(*) as count 
            FROM applications 
            ${whereClause}
            GROUP BY techInterest 
            ORDER BY count DESC
        `, params);

        return {
            total: Number(appStats.total) || 0,
            pending: Number(appStats.pending) || 0,
            shortlisted: Number(appStats.shortlisted) || 0,
            approved: Number(appStats.approved) || 0,
            active: Number(appStats.active) || 0,
            completed: Number(appStats.completed) || 0,
            techDistribution: (techRows || []).map(r => ({ tech: r.tech, count: Number(r.count) || 0 }))
        };
    }

    async getPublicTrackingById(id) {
        if (!id) return null;
        const cleanId = String(id).trim();
        const app = await db.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [cleanId]);
        if (!app) return null;

        let history = [];
        try {
            history = typeof app.history === 'string' ? JSON.parse(app.history || '[]') : (app.history || []);
        } catch (e) {
            history = [];
        }

        let mentorName = app.mentorName || '';
        if (!mentorName && app.mentorId) {
            try {
                const masterRow = await db.get("SELECT value FROM master_data WHERE key = 'mentors'");
                const mentors = masterRow ? JSON.parse(masterRow.value || '[]') : [];
                const mentor = mentors.find(m => m.id === app.mentorId || m.emp_code === app.mentorId || m.name === app.mentorId);
                if (mentor) mentorName = mentor.name;
            } catch (e) {}
        }

        return {
            id: app.id,
            name: maskName(app.name),
            status: app.status || 'Submitted',
            history: history,
            duration: app.duration || '',
            location: app.location || '',
            techInterest: app.techInterest || '',
            startDate: app.startDate || '',
            endDate: app.endDate || ''
        };
    }

    async getAll(queryParams = {}) {
        const mentorFilter = queryParams.mentor_name || queryParams.mentorName || queryParams.mentor_id || queryParams.mentorId || queryParams.assigned_mentor;
        let sql = "SELECT * FROM applications";
        const params = [];

        if (mentorFilter) {
            const clean = String(mentorFilter).trim().toLowerCase();
            sql += " WHERE LOWER(COALESCE(assigned_mentor, '')) = ? OR LOWER(COALESCE(mentorId, '')) = ? OR LOWER(COALESCE(assigned_mentor, '')) LIKE ? OR LOWER(COALESCE(mentorId, '')) LIKE ?";
            params.push(clean, clean, '%' + clean + '%', '%' + clean + '%');
        }
        sql += " ORDER BY rowid DESC";

        let rows = await db.all(sql, params);
        rows = rows.map(r => {
            try {
                r.history = JSON.parse(r.history || '[]');
            } catch (e) {
                r.history = [];
            }
            try {
                r.evaluations = JSON.parse(r.evaluations || '[]');
            } catch (e) {
                r.evaluations = [];
            }
            r.noc = r.noc || r.bonafide || 'uploaded_noc.pdf';
            r.idProof = r.idProof || 'uploaded_idproof.pdf';

            // Protect against multi-megabyte inline base64 data URLs in list views
            if (queryParams.includeBlobs !== 'true') {
                if (typeof r.resume === 'string' && r.resume.startsWith('data:') && r.resume.length > 512) {
                    r.resume = 'uploaded_resume.pdf';
                }
                if (typeof r.idProof === 'string' && r.idProof.startsWith('data:') && r.idProof.length > 512) {
                    r.idProof = 'uploaded_idproof.pdf';
                }
                if (typeof r.bonafide === 'string' && r.bonafide.startsWith('data:') && r.bonafide.length > 512) {
                    r.bonafide = 'uploaded_bonafide.pdf';
                }
                if (typeof r.photo === 'string' && r.photo.startsWith('data:') && r.photo.length > 512) {
                    r.photo = 'uploaded_photo.png';
                }
            }

            return r;
        });

        if (mentorFilter) {
            const cleanFilter = String(mentorFilter).trim().toLowerCase();
            rows = rows.filter(r => {
                const assigned = (r.assigned_mentor || r.mentorId || r.mentorName || '').trim().toLowerCase();
                return assigned === cleanFilter || assigned.includes(cleanFilter) || cleanFilter.includes(assigned);
            });
        }

        return rows;
    }

    async getById(id) {
        if (!id) return null;
        const cleanId = String(id).trim();
        const row = await db.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [cleanId]);
        if (!row) return null;
        try {
            row.history = JSON.parse(row.history || '[]');
        } catch (e) {
            row.history = [];
        }
        try {
            row.evaluations = JSON.parse(row.evaluations || '[]');
        } catch (e) {
            row.evaluations = [];
        }
        row.noc = row.noc || row.bonafide || 'uploaded_noc.pdf';
        row.idProof = row.idProof || 'uploaded_idproof.pdf';
        return row;
    }

    async createApplication(appData) {
        const windowStatus = await this.getInternshipApplicationStatus();
        if (!windowStatus.isOpen) {
            const err = new Error(windowStatus.message || WINDOW_REASON_MESSAGES[windowStatus.reason] || 'Applications are currently closed.');
            err.status = 403;
            err.code = 'APPLICATIONS_CLOSED';
            err.reason = windowStatus.reason;
            throw err;
        }

        const identity = normalizeApplicationIdentity(appData);

        return await db.transaction(async (tx) => {
            const dup = await this.findDuplicateApplication(tx, identity, null);
            if (dup) {
                const err = new Error('You have already applied. Only one application per applicant is allowed. To change your application, use your Application ID.');
                err.status = 409;
                err.code = 'DUPLICATE_APPLICATION';
                err.matchedOn = dup.matchedOn;
                err.maskedApplicationHint = dup.maskedApplicationHint;
                throw err;
            }

            const id = appData.id || await generateAppId(tx);
            const appliedDate = new Date().toISOString().split('T')[0];
            const status = "Submitted";
            const history = [{ date: appliedDate, status: "Submitted", remark: "Application submitted successfully." }];
            const resumeFile = appData.resume || 'uploaded_resume.pdf';
            const idProofFile = appData.idProof || appData.id_proof || 'uploaded_idproof.pdf';
            const nocFile = appData.noc || appData.bonafide || 'uploaded_noc.pdf';
            const cleanCgpa = typeof appData.cgpa === 'string' ? appData.cgpa.trim() : (appData.cgpa !== undefined ? String(appData.cgpa) : '0');
            const mentorVal = appData.mentorId || appData.assigned_mentor || appData.mentor_name || '';

            await tx.run(`INSERT INTO applications (id, name, dob, gender, mobile, email, address, state, district,
                qualification, branch, institution, regNo, semester, cgpa, resume, idProof, bonafide, photo, sop, location,
                startDate, endDate, duration, techInterest, projectDetails, status, appliedDate, mentorId, assigned_mentor, remarks, history, evaluations, noc,
                name_norm, dob_norm, mobile_norm, email_norm)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id, appData.name, appData.dob, appData.gender || 'Other', appData.mobile, appData.email, appData.address || '', appData.state || 'Odisha',
                    appData.district || 'N/A', appData.qualification || 'B.Tech / B.E.', appData.branch || '', appData.institution || 'N/A', appData.regNo || appData.registrationNo || '', appData.semester || 'N/A',
                    cleanCgpa, resumeFile, idProofFile, nocFile, '',
                    appData.sop || '', appData.location || 'NIC Odisha State Centre, Bhubaneswar',
                    appData.startDate || appliedDate, appData.endDate || '', appData.duration || '2 Months', appData.techInterest || 'General', appData.projectDetails || '',
                    status, appliedDate, mentorVal, mentorVal, '', JSON.stringify(history), '[]', nocFile,
                    identity.name_norm, identity.dob_norm, identity.mobile_norm, identity.email_norm
                ]
            );

            return id;
        });
    }

    async updateStatus(appId, status, remark, mentorId = "", remarks = "") {
        return await db.transaction(async (tx) => {
            const app = await tx.get("SELECT * FROM applications WHERE id = ?", [appId]);
            if (!app) return null;

            const WORKFLOW_STAGES = [
                'Submitted',
                'Under Scrutiny',
                'Shortlisted',
                'Interview/Interaction',
                'Approved',
                'Internship Started',
                'Completed',
                'Certificate Issued / Closed'
            ];

            let currentStageIndex = WORKFLOW_STAGES.indexOf(app.status);
            if (currentStageIndex === -1) {
                if (app.status === 'Correction Needed' || app.status === 'Rejected') {
                    currentStageIndex = 1;
                } else {
                    currentStageIndex = 0;
                }
            }

            let newStageIndex = WORKFLOW_STAGES.indexOf(status);
            if (newStageIndex === -1) {
                if (status === 'Correction Needed' || status === 'Rejected') {
                    newStageIndex = 1;
                } else {
                    newStageIndex = 0;
                }
            }

            if (newStageIndex < currentStageIndex && status !== 'Rejected' && status !== 'Correction Needed' && String(status).toUpperCase() !== 'DUPLICATE') {
                return {
                    success: false,
                    error: "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated."
                };
            }

            let history = [];
            try {
                history = JSON.parse(app.history || '[]');
            } catch (e) {
                history = [];
            }

            if (status && status.toLowerCase() === 'completed') {
                let evaluations = [];
                try {
                    evaluations = JSON.parse(app.evaluations || '[]');
                } catch (e) {
                    evaluations = [];
                }
                const hasFinalReport = evaluations.some(e => e.type === 'Final' || e.isFinal);
                if (!hasFinalReport) {
                    return {
                        success: false,
                        error: "Final Report Required: A final report must be submitted before marking the internship as completed and generating the certificate.",
                        requiresFinalReport: true,
                        appId: app.id
                    };
                }
            }

            const today = new Date().toISOString().split('T')[0];
            const actionRemark = remark || remarks || ("Status updated to " + status + ".");
            history.push({
                date: today,
                status: status,
                remark: actionRemark
            });

            const isApproved = status.toLowerCase() === 'approved';
            const startDate = (isApproved && !app.startDate) ? today : (app.startDate || (isApproved ? today : ''));

            const finalRemarks = actionRemark;
            const rejectionReason = (status === 'Rejected') ? actionRemark : (app.rejection_reason || '');
            const finalMentor = mentorId || app.assigned_mentor || app.mentorId || '';

            await tx.run(`UPDATE applications SET status = ?, mentorId = ?, assigned_mentor = ?, remarks = ?, rejection_reason = ?, history = ?, startDate = ? WHERE id = ?`,
                [status, finalMentor, finalMentor, finalRemarks, rejectionReason, JSON.stringify(history), startDate, appId]
            );

            // Intern Account Lifecycle Hook (Section 5.2)
            if (status.toLowerCase() === 'approved') {
                try {
                    const internService = require('./intern.service');
                    await internService.createInternAccount(appId);
                } catch (e) {
                    console.error('[Intern] Failed to create intern account on approval:', e.message);
                }

                try {
                    const emailService = require('./email.service');
                    if (app.email) {
                        emailService.internApproved(app.email, {
                            name: app.name,
                            applicationId: app.id,
                            domain: app.techInterest,
                            duration: app.duration,
                            startDate: startDate,
                            password: (config.INTERN && config.INTERN.DEFAULT_PASSWORD) || 'nitraintern',
                            loginUrl: '/internship.html'
                        }).catch(e => {
                            console.error('[Email Notification] Failed to send approval email:', e.message);
                        });
                    }
                } catch (e) {
                    console.error('[Email] Failed to send approval email:', e.message);
                }
            }

            // Auto-promote NIC Officer to mentor & send assignment email (Section 21.3)
            if (finalMentor) {
                try {
                    const officerUser = await tx.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?) OR LOWER(name) = LOWER(?)", [finalMentor, finalMentor, finalMentor]);
                    if (officerUser && officerUser.role === 'NIC Officer') {
                        await tx.run("UPDATE users SET role = 'mentor' WHERE username = ?", [officerUser.username]);
                        console.log(`[Auto-Promotion] Upgraded ${officerUser.name} (${officerUser.username}) from NIC Officer to Mentor upon intern assignment.`);
                    }

                    if (status.toLowerCase() === 'approved' || status.toLowerCase() === 'internship started') {
                        if (officerUser && officerUser.email) {
                            const emailService = require('./email.service');
                            emailService.internAssigned(officerUser.email, {
                                mentorName: officerUser.name,
                                internName: app.name,
                                applicationId: app.id,
                                domain: app.techInterest,
                                duration: app.duration
                            }).catch(e => {
                                console.error('[Email Notification] Failed to send assignment email:', e.message);
                            });
                        }
                    }
                } catch (mentorErr) {
                    console.error('[Mentor] Assignment hook error:', mentorErr.message);
                }
            }

            return { success: true, status };
        });
    }

    async updateApplication(id, appData, options = {}) {
        const isApplicantEdit = Boolean(options && options.isApplicantEdit);
        if (isApplicantEdit) {
            const windowStatus = await this.getInternshipApplicationStatus();
            if (!windowStatus.isOpen) {
                const err = new Error(windowStatus.message || WINDOW_REASON_MESSAGES[windowStatus.reason] || 'Applications are currently closed.');
                err.status = 403;
                err.code = 'APPLICATIONS_CLOSED';
                err.reason = windowStatus.reason;
                throw err;
            }
        }

        return await db.transaction(async (tx) => {
            const app = await tx.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [id]);
            if (!app) return null;

            if (isApplicantEdit && String(app.status || '').trim().toLowerCase() !== 'submitted') {
                const err = new Error(`Editing is only allowed while status is "Submitted" (current status: ${app.status || 'Unknown'}).`);
                err.status = 403;
                throw err;
            }

            const nextName = appData.name !== undefined ? appData.name : app.name;
            const nextDob = appData.dob !== undefined ? appData.dob : app.dob;
            const nextMobile = appData.mobile !== undefined ? appData.mobile : app.mobile;
            const nextEmail = appData.email !== undefined ? appData.email : app.email;
            const identity = normalizeApplicationIdentity({
                name: nextName,
                dob: nextDob,
                mobile: nextMobile,
                email: nextEmail
            });

            if (isApplicantEdit) {
                const dup = await this.findDuplicateApplication(tx, identity, app.id);
                if (dup) {
                    const err = new Error('Another application already exists with these personal details (Name + DOB, email, or mobile).');
                    err.status = 409;
                    err.code = 'DUPLICATE_APPLICATION';
                    err.matchedOn = dup.matchedOn;
                    err.maskedApplicationHint = dup.maskedApplicationHint;
                    throw err;
                }
            }

            let history = [];
            try {
                history = JSON.parse(app.history || '[]');
            } catch (e) {
                history = [];
            }

            const today = new Date().toISOString().split('T')[0];
            const newStatus = isApplicantEdit ? 'Submitted' : 'Under Scrutiny';
            history.push({
                date: today,
                status: newStatus,
                remark: isApplicantEdit
                    ? "Application details updated by applicant."
                    : "Application details corrected and resubmitted by applicant."
            });

            const resumeFile = appData.resume || app.resume || 'uploaded_resume.pdf';
            const idProofFile = appData.idProof || appData.id_proof || app.idProof || 'uploaded_idproof.pdf';
            const nocFile = appData.noc || appData.bonafide || app.noc || app.bonafide || 'uploaded_noc.pdf';

            await tx.run(`UPDATE applications SET
                name = ?, dob = ?, gender = ?, mobile = ?, email = ?, address = ?, state = ?, district = ?,
                qualification = ?, branch = ?, institution = ?, regNo = ?, semester = ?, cgpa = ?,
                resume = ?, idProof = ?, bonafide = ?, noc = ?, sop = ?, location = ?,
                startDate = ?, endDate = ?, duration = ?, techInterest = ?, projectDetails = ?,
                status = ?, history = ?,
                name_norm = ?, dob_norm = ?, mobile_norm = ?, email_norm = ?
                WHERE id = ?`,
                [
                    nextName,
                    nextDob,
                    appData.gender !== undefined ? appData.gender : app.gender,
                    nextMobile,
                    nextEmail,
                    appData.address !== undefined ? appData.address : app.address,
                    appData.state !== undefined ? appData.state : app.state,
                    appData.district !== undefined ? appData.district : (app.district || 'N/A'),
                    appData.qualification !== undefined ? appData.qualification : app.qualification,
                    appData.branch !== undefined ? appData.branch : (app.branch || ''),
                    appData.institution !== undefined ? appData.institution : app.institution,
                    appData.regNo !== undefined ? appData.regNo : (app.regNo || ''),
                    appData.semester !== undefined ? appData.semester : app.semester,
                    appData.cgpa !== undefined ? appData.cgpa : app.cgpa,
                    resumeFile,
                    idProofFile,
                    nocFile,
                    nocFile,
                    appData.sop !== undefined ? appData.sop : app.sop,
                    appData.location !== undefined ? appData.location : app.location,
                    appData.startDate !== undefined ? appData.startDate : app.startDate,
                    appData.endDate !== undefined ? appData.endDate : app.endDate,
                    appData.duration !== undefined ? appData.duration : app.duration,
                    appData.techInterest !== undefined ? appData.techInterest : app.techInterest,
                    appData.projectDetails !== undefined ? appData.projectDetails : (app.projectDetails || ''),
                    newStatus,
                    JSON.stringify(history),
                    identity.name_norm,
                    identity.dob_norm,
                    identity.mobile_norm,
                    identity.email_norm,
                    app.id
                ]
            );

            return { success: true, id: app.id, status: newStatus };
        });
    }

    async addEvaluation(appId, evalData) {
        return await db.transaction(async (tx) => {
            const app = await tx.get("SELECT * FROM applications WHERE id = ?", [appId]);
            if (!app) return null;

            let evaluations = [];
            try {
                evaluations = JSON.parse(app.evaluations || '[]');
            } catch (e) {
                evaluations = [];
            }

            const today = new Date().toISOString();
            const tech = Number(evalData.technicalKnowledge || evalData.technical_knowledge || 0);
            const pract = Number(evalData.practicalApplication || evalData.practical_application || 0);
            const prob = Number(evalData.problemSolving || evalData.problem_solving || 0);
            const comm = Number(evalData.communication || 0);
            const feed = Number(evalData.responseToFeedback || evalData.response_to_feedback || 0);

            // 1. Metric normalization formula: Intermediate Score (out of 10) = (sum(metrics) / (count * 5)) * 10
            const metrics = [tech, pract, prob, comm, feed].filter(m => m > 0);
            let reportScore10 = 0;
            if (metrics.length > 0) {
                const metricSum = metrics.reduce((a, b) => a + b, 0);
                reportScore10 = Number(((metricSum / (metrics.length * 5)) * 10).toFixed(2));
            } else if (evalData.rating) {
                const r = Number(evalData.rating);
                reportScore10 = r <= 5 ? Number((r * 2).toFixed(2)) : Number(r.toFixed(2));
            } else if (evalData.scoreOutOf10 || evalData.total_score) {
                reportScore10 = Number(Number(evalData.scoreOutOf10 || evalData.total_score).toFixed(2));
            } else if (evalData.scoreOutOf5 || evalData.rating5) {
                reportScore10 = Number((Number(evalData.scoreOutOf5 || evalData.rating5) * 2).toFixed(2));
            } else {
                reportScore10 = 8.00;
            }

            const reportScore5 = Number((reportScore10 / 2).toFixed(2));
            const isFinal = (evalData.type === 'Final' || evalData.isFinal);

            // 2. Compute final weighted components if submitting a final evaluation
            const intermediateEvals = evaluations.filter(e => e.type !== 'Final' && !e.isFinal);
            const N = intermediateEvals.length;
            let avgInter10 = null;
            let interContrib = 0;
            let finalContrib = 0;
            let finalScore100 = 0;

            if (isFinal) {
                if (N > 0) {
                    const sumInter10 = intermediateEvals.reduce((acc, curr) => {
                        const mList = [
                            Number(curr.technicalKnowledge || curr.technical_knowledge || 0),
                            Number(curr.practicalApplication || curr.practical_application || 0),
                            Number(curr.problemSolving || curr.problem_solving || 0),
                            Number(curr.communication || 0),
                            Number(curr.responseToFeedback || curr.response_to_feedback || 0)
                        ].filter(m => m > 0);
                        if (mList.length > 0) {
                            return acc + ((mList.reduce((a, b) => a + b, 0) / (mList.length * 5)) * 10);
                        }
                        return acc + Number(curr.scoreOutOf10 || curr.rating || 0);
                    }, 0);
                    avgInter10 = Number((sumInter10 / N).toFixed(2));
                    interContrib = Number(((avgInter10 / 10) * 50).toFixed(2));
                    finalContrib = Number(((reportScore10 / 10) * 50).toFixed(2));
                    finalScore100 = Number((interContrib + finalContrib).toFixed(2));
                } else {
                    // Fallback for N = 0: 100% final metric scaling
                    avgInter10 = null;
                    interContrib = 0;
                    finalContrib = Number(((reportScore10 / 10) * 100).toFixed(2));
                    finalScore100 = finalContrib;
                }
            }

            const finalOverall10 = isFinal ? Number((finalScore100 / 10).toFixed(2)) : reportScore10;

            const newEval = {
                id: "eval_" + Date.now(),
                type: isFinal ? "Final" : "Intermediate",
                scoreOutOf10: finalOverall10,
                rating: finalOverall10,
                metricsScoreOutOf10: reportScore10,
                total_score: isFinal ? finalScore100 : reportScore10,
                scoreOutOf5: Number((finalOverall10 / 2).toFixed(2)),
                rating5: Number((finalOverall10 / 2).toFixed(2)),
                ratingLabel: evalData.ratingLabel || evalData.overallPerformance || "",
                technicalKnowledge: tech,
                practicalApplication: pract,
                problemSolving: prob,
                communication: comm,
                responseToFeedback: feed,
                overallPerformance: evalData.overallPerformance || evalData.overall_performance || evalData.ratingLabel || "",
                recommendedArea: evalData.recommendedArea || evalData.recommended_development_area || "",
                remarks: evalData.remarks || "",
                pdfDocument: evalData.pdfDocument || "",
                evaluatedBy: evalData.evaluatedBy || "Mentor",
                date: today
            };

            const projectTitle = evalData.project_title || evalData.project_name || evalData.projectTitle || evalData.projectName || evalData.projectDetails || "";
            if (projectTitle) {
                newEval.project_title = projectTitle;
                newEval.project_name = projectTitle;
            } else if (app.projectDetails) {
                newEval.project_title = app.projectDetails;
                newEval.project_name = app.projectDetails;
            }

            if (isFinal) {
                newEval.scoreOutOf100 = finalScore100;
                newEval.totalScore100 = finalScore100;
                newEval.intermediateContribution = interContrib;
                newEval.finalMetricsContribution = finalContrib;
                newEval.intermediateCount = N;
                newEval.cumulativeIntermediateAvg = avgInter10;
                newEval.finalRating10 = finalOverall10;
            }

            evaluations.push(newEval);

            let newStatus = app.status;
            if (isFinal) {
                newStatus = 'Completed';
            }

            // Calculate updated aggregate scores
            const scoreObj = this.calculateWeightedScore(evaluations, newStatus);
            newEval.cumulativeIntermediateAvg = scoreObj.interAverage10;
            newEval.finalOverallRating = scoreObj.finalRating10;
            if (isFinal) {
                newEval.finalScore100 = scoreObj.finalScore100;
            }

            let history = [];
            try {
                history = JSON.parse(app.history || '[]');
            } catch (e) {
                history = [];
            }
            history.push({
                date: today.split('T')[0],
                status: newStatus,
                remark: isFinal
                    ? `Final Evaluation submitted. Score: ${scoreObj.finalScore100.toFixed(2)}/100.0 (${scoreObj.finalRating10.toFixed(2)}/10.0 - ${newEval.ratingLabel}).`
                    : `Intermediate Evaluation submitted. Score: ${newEval.rating.toFixed(2)}/10.0 (${newEval.ratingLabel}). Overall Avg: ${scoreObj.finalRating10.toFixed(2)}/10.0.`
            });

            const updatedProject = projectTitle || app.projectDetails || "";
            await tx.run("UPDATE applications SET status = ?, evaluations = ?, history = ?, projectDetails = ? WHERE id = ?", [
                newStatus, JSON.stringify(evaluations), JSON.stringify(history), updatedProject, appId
            ]);

            return { 
                success: true, 
                evaluation: newEval, 
                evaluations, 
                status: newStatus,
                scoreObj 
            };
        });
    }

    calculateWeightedScore(evaluations = [], status = "") {
        if (!Array.isArray(evaluations) || evaluations.length === 0) {
            if (status === 'Completed') {
                return {
                    finalScore100: 90.00,
                    totalScore100: 90.00,
                    finalRating10: 9.00,
                    finalRating5: 4.50,
                    interAverage10: null,
                    interAverage5: null,
                    finalScore10: 9.00,
                    finalScore5: 4.50,
                    intermediateContribution: 0,
                    finalMetricsContribution: 90.00,
                    intermediateCount: 0,
                    weightedScore: 9.00,
                    weightedScore5: 4.50,
                    weightedPercentage: 90.00,
                    performanceTier: "Grade A+ / Outstanding Candidate"
                };
            }
            return { 
                finalScore100: 0,
                totalScore100: 0,
                finalRating10: 0, 
                finalRating5: 0,
                interAverage10: null, 
                interAverage5: null,
                finalScore10: null, 
                finalScore5: null,
                intermediateContribution: 0,
                finalMetricsContribution: 0,
                intermediateCount: 0,
                weightedScore: 0, 
                weightedScore5: 0,
                weightedPercentage: 0, 
                performanceTier: "Not Evaluated" 
            };
        }

        // Helper to extract 10-point score from an evaluation item
        const getEvalScore10 = (item) => {
            const tech = Number(item.technicalKnowledge || item.technical_knowledge || 0);
            const pract = Number(item.practicalApplication || item.practical_application || 0);
            const prob = Number(item.problemSolving || item.problem_solving || 0);
            const comm = Number(item.communication || 0);
            const feed = Number(item.responseToFeedback || item.response_to_feedback || 0);

            const metrics = [tech, pract, prob, comm, feed].filter(m => m > 0);
            if (metrics.length > 0) {
                const sum = metrics.reduce((a, b) => a + b, 0);
                return Number(((sum / (metrics.length * 5)) * 10).toFixed(2));
            }
            if (item.scoreOutOf10 !== undefined && item.scoreOutOf10 !== null) {
                return Number(Number(item.scoreOutOf10).toFixed(2));
            }
            if (item.rating !== undefined && item.rating !== null) {
                const r = Number(item.rating);
                return r <= 5 ? Number((r * 2).toFixed(2)) : Number(r.toFixed(2));
            }
            if (item.scoreOutOf5 || item.rating5) {
                return Number((Number(item.scoreOutOf5 || item.rating5) * 2).toFixed(2));
            }
            return 6.00;
        };

        const intermediateEvals = evaluations.filter(e => e.type !== 'Final' && !e.isFinal);
        const finalEval = evaluations.find(e => e.type === 'Final' || e.isFinal);
        const N = intermediateEvals.length;

        // 1. Cumulative Intermediate Average (A_inter out of 10) & Contribution (50% max = 50 pts)
        let interAverage10 = null;
        let interAverage5 = null;
        let intermediateContribution = 0;
        if (N > 0) {
            const sumInter10 = intermediateEvals.reduce((acc, curr) => acc + getEvalScore10(curr), 0);
            interAverage10 = Number((sumInter10 / N).toFixed(2));
            interAverage5 = Number((interAverage10 / 2).toFixed(2));
            intermediateContribution = Number(((interAverage10 / 10) * 50).toFixed(2));
        }

        // 2. Final Metric Component (50% max if N > 0, 100% max if N == 0)
        let finalScore10 = null;
        let finalScore5 = null;
        let finalMetricsContribution = 0;
        if (finalEval) {
            finalScore10 = Number(getEvalScore10(finalEval).toFixed(2));
            finalScore5 = Number((finalScore10 / 2).toFixed(2));
            if (N > 0) {
                finalMetricsContribution = Number(((finalScore10 / 10) * 50).toFixed(2));
            } else {
                // Fallback for N = 0: calculate final metrics out of 100
                finalMetricsContribution = Number(((finalScore10 / 10) * 100).toFixed(2));
            }
        }

        // 3. Final Overall Score (Out of 100) & Scale Conversion
        let finalScore100 = 0;
        if (finalEval && N > 0) {
            finalScore100 = Number((intermediateContribution + finalMetricsContribution).toFixed(2));
        } else if (finalEval && N === 0) {
            finalScore100 = Number(finalMetricsContribution.toFixed(2));
        } else if (N > 0) {
            // Only intermediate reports submitted so far: normalized to 100 scale
            finalScore100 = Number(((interAverage10 / 10) * 100).toFixed(2));
        } else if (status === 'Completed') {
            finalScore100 = 90.00;
        }

        const finalRating10 = Number((finalScore100 / 10).toFixed(2));
        const finalRating5 = Number((finalScore100 / 20).toFixed(2));
        const weightedScore = finalRating10;
        const weightedScore5 = finalRating5;
        const weightedPercentage = finalScore100;

        let performanceTier = "Grade B / Satisfactory Candidate";
        if (finalScore100 >= 90.00 || finalRating10 >= 9.0) {
            performanceTier = "Grade A+ / Outstanding Candidate";
        } else if (finalScore100 >= 80.00 || finalRating10 >= 8.0) {
            performanceTier = "Grade A / Excellent Candidate";
        } else if (finalScore100 >= 70.00 || finalRating10 >= 7.0) {
            performanceTier = "Grade B+ / Very Good Candidate";
        } else if (finalScore100 >= 60.00 || finalRating10 >= 6.0) {
            performanceTier = "Grade B / Satisfactory Candidate";
        } else if (finalScore100 > 0 || finalRating10 > 0) {
            performanceTier = "Grade C / Needs Improvement";
        } else {
            performanceTier = "Not Evaluated";
        }

        return { 
            finalScore100,
            totalScore100: finalScore100,
            finalRating10, 
            finalRating5,
            interAverage10, 
            interAverage5,
            finalScore10, 
            finalScore5,
            intermediateContribution,
            finalMetricsContribution,
            intermediateCount: N,
            weightedScore, 
            weightedScore5, 
            weightedPercentage, 
            performanceTier 
        };
    }

    async getEvaluationSummary(appId) {
        const app = await db.get("SELECT * FROM applications WHERE id = ?", [appId]);
        if (!app) return null;

        let evaluations = [];
        try {
            evaluations = JSON.parse(app.evaluations || '[]');
        } catch (e) {
            evaluations = [];
        }

        const scoreObj = this.calculateWeightedScore(evaluations, app.status);

        const hasFinalReport = evaluations.some(e => e.type === 'Final' || e.isFinal);
        const finalReport = evaluations.find(e => e.type === 'Final' || e.isFinal) || (evaluations.length > 0 ? evaluations[evaluations.length - 1] : null);

        let finalPdfUrl = "";
        if (finalReport && finalReport.pdfDocument) {
            finalPdfUrl = `/nitra/uploads/Internship/Evaluations/${finalReport.pdfDocument}`;
        }

        let mentorName = app.assigned_mentor || app.mentorName || "";
        if (app.mentorId) {
            const m = await db.get("SELECT name FROM users WHERE emp_code = ? OR username = ?", [app.mentorId, app.mentorId]);
            if (m && m.name) mentorName = m.name;
        }

        return {
            success: true,
            appId: app.id,
            internName: app.name,
            techInterest: app.techInterest,
            institution: app.institution,
            qualification: app.qualification,
            duration: app.duration,
            startDate: app.startDate,
            endDate: app.endDate,
            appliedDate: app.appliedDate,
            status: app.status,
            mentorId: app.mentorId,
            mentorName: mentorName || "Scientist & Intern Mentor",
            evaluations: evaluations,
            hasFinalReport: hasFinalReport,
            finalPdfUrl: finalPdfUrl,
            finalRemarks: finalReport ? finalReport.remarks : "",
            finalScore100: scoreObj.finalScore100,
            totalScore100: scoreObj.totalScore100,
            intermediateContribution: scoreObj.intermediateContribution,
            finalMetricsContribution: scoreObj.finalMetricsContribution,
            intermediateCount: scoreObj.intermediateCount,
            finalRating5: scoreObj.finalRating5,
            finalRating10: scoreObj.finalRating10,
            interAverage5: scoreObj.interAverage5,
            interAverage10: scoreObj.interAverage10,
            finalScore5: scoreObj.finalScore5,
            finalScore10: scoreObj.finalScore10,
            weightedScore: scoreObj.weightedScore,
            weightedScore5: scoreObj.weightedScore5,
            weightedPercentage: scoreObj.weightedPercentage,
            performanceTier: scoreObj.performanceTier
        };
    }

    deriveRemark(score) {
        const s = Number(score) || 0;
        if (s >= 90.0) return "Outstanding";
        if (s >= 80.0) return "Very Good";
        if (s >= 70.0) return "Good";
        if (s >= 60.0) return "Satisfactory";
        return "Needs Improvement";
    }

    calculateTimeline(startDateStr, durationStr) {
        let start = new Date();
        if (startDateStr) {
            if (/^\d{2}-\d{2}-\d{4}$/.test(startDateStr)) {
                const [d, m, y] = startDateStr.split('-').map(Number);
                start = new Date(y, m - 1, d);
            } else {
                const parsed = new Date(startDateStr);
                if (!isNaN(parsed.getTime())) {
                    start = parsed;
                }
            }
        }

        const formatDDMMYYYY = (date) => {
            const d = String(date.getDate()).padStart(2, '0');
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const y = date.getFullYear();
            return `${d}-${m}-${y}`;
        };

        const formattedStart = formatDDMMYYYY(start);
        const dur = (durationStr || "6 Weeks").trim();
        let end = new Date(start.getTime());

        const weekMatch = dur.match(/(\d+)\s*(?:week|wk)s?/i);
        const monthMatch = dur.match(/(\d+)\s*(?:month|mo|m)s?/i);
        const dayMatch = dur.match(/(\d+)\s*(?:day|d)s?/i);

        if (weekMatch) {
            const weeks = parseInt(weekMatch[1], 10);
            end.setDate(end.getDate() + (weeks * 7));
        } else if (monthMatch) {
            const months = parseInt(monthMatch[1], 10);
            end.setMonth(end.getMonth() + months);
        } else if (dayMatch) {
            const days = parseInt(dayMatch[1], 10);
            end.setDate(end.getDate() + days);
        } else {
            // Default 6 weeks (42 days)
            end.setDate(end.getDate() + 42);
        }

        const formattedEnd = formatDDMMYYYY(end);

        return {
            startDate: formattedStart,
            endDate: formattedEnd,
            duration: dur,
            rawStartDate: start.toISOString().split('T')[0],
            rawEndDate: end.toISOString().split('T')[0]
        };
    }

    extractPlaceFromLocation(locationInput, fallback = "Bhubaneswar") {
        if (!locationInput || typeof locationInput !== 'string') {
            return fallback;
        }
        let loc = locationInput.trim();
        loc = loc.replace(/^Place:\s*/i, '').trim();
        if (!loc) return fallback;

        if (loc.includes(',')) {
            const parts = loc.split(',').map(p => p.trim()).filter(Boolean);
            const lastPart = parts[parts.length - 1];
            if (lastPart && !/^(India|Odisha|State|District|Centre|Center)$/i.test(lastPart)) {
                return lastPart;
            }
        }

        const distMatch = loc.match(/(?:NIC\s+)?([A-Za-z\/\s-]+?)(?:\s+District)?\s+(?:Centre|Center)/i);
        if (distMatch && distMatch[1]) {
            let city = distMatch[1].trim();
            city = city.replace(/^(?:Odisha\s+|State\s+)+/i, '').trim();
            if (city && city.toLowerCase() !== 'nic' && city.toLowerCase() !== 'district' && city.toLowerCase() !== 'odisha state') {
                return city;
            }
        }

        const knownPlaces = [
            "Bhubaneswar", "Cuttack", "Puri", "Sambalpur", "Rourkela", "Sundargarh",
            "Balasore", "Berhampur", "Ganjam", "Koraput", "Baripada", "Mayurbhanj",
            "Angul", "Dhenkanal", "Jharsuguda", "Bargarh", "Balangir", "Kalahandi",
            "Rayagada", "Nabarangpur", "Nuapada", "Malkangiri", "Kandhamal", "Phulbani",
            "Boudh", "Subarnapur", "Sonepur", "Deogarh", "Kendujhar", "Keonjhar",
            "Jajpur", "Bhadrak", "Kendrapara", "Jagatsinghpur", "Khordha", "Nayagarh",
            "Gajapati", "New Delhi", "Delhi", "Kolkata", "Patna", "Ranchi", "Lucknow",
            "Bengaluru", "Bangalore", "Hyderabad", "Mumbai", "Chennai", "Pune", "Jaipur"
        ];

        for (const place of knownPlaces) {
            const regex = new RegExp(`\\b${place}\\b`, 'i');
            if (regex.test(loc)) {
                return place;
            }
        }

        let cleaned = loc.replace(/^NIC\s+/i, '')
                         .replace(/\s+District\s+Cent(?:re|er)$/i, '')
                         .replace(/\s+State\s+Cent(?:re|er)$/i, '')
                         .replace(/\s+Cent(?:re|er)$/i, '')
                         .trim();

        return cleaned || fallback;
    }

    async getCertificateData(appId) {
        const app = await db.get("SELECT * FROM applications WHERE id = ?", [appId]);
        if (!app) return null;

        let history = [];
        try {
            history = JSON.parse(app.history || '[]');
        } catch (e) {
            history = [];
        }

        let approvalDate = "";
        const approvedEntry = history.slice().reverse().find(h => (h.status || "").toLowerCase() === "approved");
        if (approvedEntry && approvedEntry.date) {
            approvalDate = approvedEntry.date;
        }

        const rawStartDate = approvalDate || app.startDate || app.appliedDate || new Date().toISOString().split('T')[0];
        const timeline = this.calculateTimeline(rawStartDate, app.duration);

        let evaluations = [];
        try {
            evaluations = JSON.parse(app.evaluations || '[]');
        } catch (e) {
            evaluations = [];
        }

        const finalEval = evaluations.find(e => e.type === 'Final' || e.isFinal) || (evaluations.length > 0 ? evaluations[evaluations.length - 1] : null);
        const projectName = (finalEval && (finalEval.project_title || finalEval.project_name || finalEval.projectName || finalEval.projectDetails)) || app.projectDetails || app.techInterest || "Cloud-Native Infrastructure & Portal Engineering";

        const scoreObj = this.calculateWeightedScore(evaluations, app.status);
        const scoreVal = Number(scoreObj.finalScore100 || 0);
        const formattedScore = scoreVal.toFixed(2);
        const remark = this.deriveRemark(scoreVal);

        const candidateName = app.name || app.applicant_name || "Candidate";
        const courseDegree = app.qualification || app.degree || "B.Tech";
        const instituteName = app.institution || app.college || "University / Institute";
        const domain = app.techInterest || app.domain || "Information Technology";
        
        const existingCert = await db.get("SELECT * FROM certificates WHERE appId = ? ORDER BY createdAt DESC LIMIT 1", [appId]);

        const rawPreferredCentre = app.preferredCenter || app.preferred_center || app.preferredCentre || app.preferred_centre || 
            app.preferredLocation || app.preferred_location || app.trainingCenter || app.training_center || 
            app.trainingCentre || app.training_centre || app.optedCenterName || app.opted_center_name || 
            app.optedCenter || app.opted_center || app.selected_centre || app.selected_center || 
            app.selectedCenter || app.selectedCentre || app.centre || app.center || app.location || 
            app.place || "Odisha State Centre, Bhubaneswar";

        const centre = (existingCert && existingCert.centre) || app.centre || app.center || 
            (rawPreferredCentre.startsWith('NIC ') ? rawPreferredCentre.replace(/^NIC\s+/i, '') : rawPreferredCentre) || 
            "Odisha State Centre, Bhubaneswar";

        let place = (existingCert && existingCert.place) || app.place || app.preferredPlace || app.preferred_place || 
            app.optedCenterName || app.selected_centre;

        if (!place || place === centre || place === rawPreferredCentre) {
            place = this.extractPlaceFromLocation(rawPreferredCentre, "Bhubaneswar");
        }
        let certNo = existingCert && existingCert.certificateNo 
            ? existingCert.certificateNo 
            : `NITRA-CERT-2026-${(app.id || '').split('-').pop() || '0001'}`;
        if (certNo.startsWith('NIC/NITRA/')) {
            certNo = `NITRA-CERT-2026-${(app.id || '').split('-').pop() || '0001'}`;
        }
        
        const todayDate = new Date();
        const dStr = String(todayDate.getDate()).padStart(2, '0');
        const mStr = String(todayDate.getMonth() + 1).padStart(2, '0');
        const yStr = todayDate.getFullYear();
        const formattedToday = `${dStr}-${mStr}-${yStr}`;
        const issueDate = existingCert && existingCert.issueDate ? existingCert.issueDate : formattedToday;

        let mentorName = app.assigned_mentor || app.mentorName || "";
        if (app.mentorId) {
            const m = await db.get("SELECT name FROM users WHERE emp_code = ? OR username = ?", [app.mentorId, app.mentorId]);
            if (m && m.name) mentorName = m.name;
        }
        if (!mentorName) mentorName = "Scientist & Intern Mentor";

        const reqOrigin = (typeof req !== 'undefined' && req.headers ? (req.headers.origin || (req.protocol + '://' + req.get('host'))) : '') || 'http://localhost:3000';
        const verifyUrl = `${reqOrigin}/#verify-cert?id=${encodeURIComponent(certNo)}`;
        let qrCode = existingCert && existingCert.qrCode ? existingCert.qrCode : "";
        if (!qrCode) {
            try {
                qrCode = await QRCode.toDataURL(verifyUrl, { width: 250, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } });
            } catch (e) {}
        }
        const hashPayload = `${certNo}:${candidateName}:${issueDate}:NITRA_SECRET_KEY`;
        const verificationHash = (existingCert && existingCert.verificationHash) || crypto.createHash('sha256').update(hashPayload).digest('hex');

        const p1Str = `This is to certify that Mr./Ms. ${candidateName}, a student of ${courseDegree} at ${instituteName}, has successfully completed an internship in the ${domain} domain at National Informatics Centre (NIC), ${centre}, from ${timeline.startDate} to ${timeline.endDate}, for a duration of ${timeline.duration}.`;
        const p2Str = `During the internship, the candidate worked on ${projectName} under the NITRA Programme.`;
        const p3Str = `The candidate’s overall performance during the internship was evaluated as ${remark}, with a score of ${formattedScore} / 100.`;
        const closingStr = `We wish the candidate success in their future academic and professional pursuits.`;

        const paragraphs = {
            p1: p1Str,
            p2: p2Str,
            p3: p3Str,
            paragraph1: p1Str,
            paragraph2: p2Str,
            paragraph3: p3Str,
            closing: closingStr
        };

        return {
            success: true,
            appId: app.id,
            certificateNo: certNo,
            issueDate: issueDate,
            candidateName,
            courseDegree,
            instituteName,
            domain,
            centre,
            place,
            optedCenterName: app.optedCenterName || place,
            selected_centre: app.selected_centre || place,
            startDate: timeline.startDate,
            endDate: timeline.endDate,
            duration: timeline.duration,
            projectName,
            score: formattedScore,
            scoreOutOf100: formattedScore,
            scoreVal: scoreVal,
            remark,
            performanceTier: remark,
            mentorName,
            hodName: "HOD, Training Division, NIC",
            paragraphs,
            evaluations,
            status: app.status,
            verificationHash,
            qrCode,
            verifyUrl,
            certificateExists: !!existingCert,
            isGenerated: !!existingCert,
            certificate: existingCert || null,
            certificateStatus: existingCert ? (existingCert.certificateStatus || 'Generated') : null
        };
    }

    async generateCertificate(certData, origin = 'http://localhost:3000') {
        return await db.transaction(async (tx) => {
            const certId = certData.id || "cert_" + Date.now();
            const today = new Date().toISOString().split('T')[0];

            let certNo = certData.certificateNo || certData.certificate_no;
            if (!certNo || certNo.startsWith('NIC/NITRA/')) {
                const appIdStr = certData.appId || certId;
                const rawDigits = String(appIdStr).replace(/[^0-9]/g, '');
                const numSeq = rawDigits ? rawDigits.slice(-4).padStart(4, '0') : String(Math.floor(1000 + Math.random() * 9000));
                certNo = `NITRA-CERT-2026-${numSeq}`;
            }

            const verifyUrl = `${origin}/#verify-cert?id=${encodeURIComponent(certNo)}`;
            let qrCode = certData.qrCode || certData.qr_code || "";
            if (!qrCode) {
                try {
                    qrCode = await QRCode.toDataURL(verifyUrl, {
                        width: 250,
                        margin: 1,
                        color: { dark: '#0f172a', light: '#ffffff' }
                    });
                } catch (err) {
                    console.error("[QR Code Error]", err.message);
                }
            }

            const candidateName = certData.internName || certData.candidateName || "";
            const issueDate = certData.issueDate || today;

            const rawPlace = certData.place || certData.preferredPlace || certData.preferredCenter || certData.preferredCentre || certData.preferredLocation || certData.trainingCenter || certData.location || certData.optedCenterName || certData.selected_centre || certData.centre || "Bhubaneswar";
            const cleanPlace = this.extractPlaceFromLocation(rawPlace, "Bhubaneswar");
            const rawCentre = certData.centre || certData.center || certData.trainingCenter || certData.location || "Odisha State Centre, Bhubaneswar";
            const cleanCentre = rawCentre.startsWith('NIC ') ? rawCentre.replace(/^NIC\s+/i, '') : rawCentre;

            const hashPayload = `${certNo}:${candidateName}:${issueDate}:NITRA_SECRET_KEY`;
            const verificationHash = certData.verificationHash || crypto.createHash('sha256').update(hashPayload).digest('hex');

            const existing = await tx.get("SELECT id FROM certificates WHERE certificateNo = ? OR id = ? OR appId = ?", [certNo, certId, certData.appId || '']);
            if (existing) {
                await tx.run(`UPDATE certificates SET 
                    appId = ?, internName = ?, domain = ?, duration = ?, mentorName = ?, weightedScore = ?, 
                    performanceTier = ?, issueDate = ?, certificateNo = ?, projectName = ?, 
                    score = ?, remark = ?, startDate = ?, endDate = ?, verificationHash = ?, qrCode = ?,
                    place = ?, centre = ?
                    WHERE id = ? OR certificateNo = ? OR (appId = ? AND appId != '')`, [
                    certData.appId || "",
                    candidateName,
                    certData.domain || certData.techInterest || "",
                    certData.duration || "",
                    certData.mentorName || "",
                    Number(certData.weightedScore || certData.score || 0),
                    certData.performanceTier || certData.remark || "",
                    issueDate,
                    certNo,
                    certData.projectName || certData.project_name || "",
                    Number(certData.score || certData.weightedScore || 0),
                    certData.remark || certData.performanceTier || "",
                    certData.startDate || "",
                    certData.endDate || "",
                    verificationHash,
                    qrCode,
                    cleanPlace,
                    cleanCentre,
                    existing.id,
                    certNo,
                    certData.appId || ''
                ]);
            } else {
                await tx.run(`INSERT INTO certificates (id, appId, internName, domain, duration, mentorName, weightedScore, performanceTier, issueDate, certificateNo, projectName, score, remark, startDate, endDate, verificationHash, qrCode, createdAt, place, centre)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                    certId,
                    certData.appId || "",
                    candidateName,
                    certData.domain || certData.techInterest || "",
                    certData.duration || "",
                    certData.mentorName || "",
                    Number(certData.weightedScore || certData.score || 0),
                    certData.performanceTier || certData.remark || "",
                    issueDate,
                    certNo,
                    certData.projectName || certData.project_name || "",
                    Number(certData.score || certData.weightedScore || 0),
                    certData.remark || certData.performanceTier || "",
                    certData.startDate || "",
                    certData.endDate || "",
                    verificationHash,
                    qrCode,
                    today,
                    cleanPlace,
                    cleanCentre
                ]);
            }

            return {
                success: true,
                id: certId,
                certificateNo: certNo,
                verificationHash,
                qrCode,
                verifyUrl,
                place: cleanPlace,
                centre: cleanCentre
            };
        });
    }

    async saveCertificate(certData, origin = 'http://localhost:3000') {
        const result = await this.generateCertificate(certData, origin);
        const appId = certData.appId;
        if (appId) {
            // Send certificate notification email (Section 10.1)
            try {
                const app = await db.get("SELECT * FROM applications WHERE id = ?", [appId]);
                if (app && app.email) {
                    const emailService = require('./email.service');
                    emailService.internCertificate(app.email, {
                        name: app.name,
                        certificateNo: result.certificateNo || certData.certificateNo,
                        domain: certData.domain || app.techInterest,
                        duration: app.duration
                    }).catch(emailErr => {
                        console.error('[Email Notification] Failed to send certificate notification:', emailErr.message);
                    });
                }
            } catch (emailErr) {
                console.error('[Email] Failed to send certificate notification:', emailErr.message);
            }

            // Mark intern for removal after 15 days (Section 10.2)
            try {
                const internService = require('./intern.service');
                await internService.markForRemoval(appId);
            } catch (cleanupErr) {
                console.error('[Cleanup] Failed to mark intern for removal:', cleanupErr.message);
            }
        }
        return result;
    }

    async delete(id) {
        if (!id) {
            const err = new Error('Application ID is required');
            err.status = 400;
            throw err;
        }

        // 1. Verify existence and gather file references
        const app = await db.get("SELECT * FROM applications WHERE id = ?", [id]);
        if (!app) {
            const err = new Error(`Application "${id}" not found`);
            err.status = 404;
            throw err;
        }

        // Gather physical uploaded files to unlink after transaction commits
        const filesToUnlink = [];
        const candidateFields = ['resume', 'idProof', 'bonafide', 'noc', 'photo', 'sop'];
        candidateFields.forEach(field => {
            const val = app[field];
            if (val && typeof val === 'string' && val.trim()) {
                filesToUnlink.push(val.trim());
            }
        });

        if (app.evaluations) {
            try {
                const evals = typeof app.evaluations === 'string' ? JSON.parse(app.evaluations) : app.evaluations;
                if (Array.isArray(evals)) {
                    evals.forEach(ev => {
                        if (ev && ev.file) filesToUnlink.push(ev.file);
                        if (ev && ev.reportUrl) filesToUnlink.push(path.basename(ev.reportUrl));
                    });
                }
            } catch (e) {}
        }

        // 2. Perform atomic deletion of application and all dependants in transaction
        const result = await db.transaction(async (tx) => {
            await tx.run("DELETE FROM certificates WHERE appId = ?", [id]);
            await tx.run("DELETE FROM mentor_reviews WHERE id LIKE ?", [`%${id}%`]);
            await tx.run("DELETE FROM attendance WHERE application_id = ?", [id]);
            await tx.run("DELETE FROM leave_applications WHERE application_id = ?", [id]);
            await tx.run("DELETE FROM otp_tokens WHERE application_id = ?", [id]);
            await tx.run("DELETE FROM interns WHERE application_id = ?", [id]);
            try {
                await tx.run("DELETE FROM intern_reports WHERE application_id = ?", [id]);
            } catch (e) {}

            const delRes = await tx.run("DELETE FROM applications WHERE id = ?", [id]);
            if (!delRes || delRes.changes === 0) {
                const err = new Error(`Application "${id}" not found`);
                err.status = 404;
                throw err;
            }
            return delRes;
        });

        // 3. Clean up physical files from uploads/Internship safely
        const uploadBase = path.join(config.ROOT_DIR, 'uploads/Internship');
        for (const fname of filesToUnlink) {
            const cleanName = path.basename(fname);
            const searchDirs = [
                path.join(uploadBase, 'Resume', cleanName),
                path.join(uploadBase, 'ID Proof', cleanName),
                path.join(uploadBase, 'NOC', cleanName),
                path.join(uploadBase, 'Evaluations', cleanName),
                path.join(uploadBase, cleanName)
            ];
            for (const candidatePath of searchDirs) {
                try {
                    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
                        fs.unlinkSync(candidatePath);
                    }
                } catch (e) {}
            }
        }

        return { success: true, changes: result.changes, id };
    }

    
    async updateDates(id, { startDate, endDate }, user = null) {
        if (!id) throw new Error('Application ID is required');
        if (!startDate || !endDate) throw new Error('Start date and End date are required');
        if (startDate > endDate) throw new Error('Start date cannot be after End date');

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [id]);
        if (!app) throw new Error('Application not found');

        let history = [];
        try {
            history = app.history ? JSON.parse(app.history) : [];
        } catch (e) {
            history = [];
        }

        const now = new Date().toISOString().split('T')[0];
        const userName = user ? (user.name || user.username) : 'Admin';
        const userRole = user ? (user.role || 'admin') : 'admin';
        history.push({
            date: now,
            status: app.status,
            remark: `Internship dates modified: Start Date: ${startDate}, End Date: ${endDate} by ${userName} (${userRole}).`
        });

        await db.run(
            "UPDATE applications SET startDate = ?, endDate = ?, history = ? WHERE id = ?",
            [startDate, endDate, JSON.stringify(history), id]
        );

        return { success: true, message: 'Internship dates updated successfully', startDate, endDate };
    }

    async extendInternship(id, { newEndDate, reason }, user = null) {
        if (!id) throw new Error('Application ID is required');
        if (!newEndDate) throw new Error('New End Date is required');

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [id]);
        if (!app) throw new Error('Application not found');

        if (app.endDate && newEndDate <= app.endDate) {
            throw new Error(`New end date (${newEndDate}) must be after current end date (${app.endDate}).`);
        }

        // Automatic duration recalculation
        const startDate = app.startDate ? new Date(app.startDate) : new Date();
        const end = new Date(newEndDate);
        const diffTime = Math.abs(end - startDate);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const diffMonths = Math.round((diffDays / 30) * 10) / 10;
        let newDuration = `${diffMonths} Months`;
        if (diffMonths >= 1 && Number.isInteger(diffMonths)) {
            newDuration = `${diffMonths} Months`;
        } else if (diffDays < 30) {
            newDuration = `${Math.ceil(diffDays / 7)} Weeks`;
        }

        let history = [];
        try {
            history = app.history ? JSON.parse(app.history) : [];
        } catch (e) {
            history = [];
        }

        const now = new Date().toISOString().split('T')[0];
        const extReason = reason ? String(reason).trim() : 'Approved extension';
        history.push({
            date: now,
            status: app.status,
            remark: `Internship extended to ${newEndDate}. Duration updated to ${newDuration}. Reason: ${extReason}`
        });

        await db.run(
            "UPDATE applications SET endDate = ?, duration = ?, history = ? WHERE id = ?",
            [newEndDate, newDuration, JSON.stringify(history), id]
        );

        // Notify intern & mentor
        try {
            const emailService = require('./email.service');
            const mentorEmp = app.mentorId;
            let mentorUser = null;
            if (mentorEmp) {
                mentorUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [mentorEmp, mentorEmp]);
            }

            const payload = {
                internName: app.name,
                applicationId: id,
                prevEndDate: app.endDate,
                newEndDate,
                newDuration,
                reason: extReason,
                mentorName: mentorUser ? mentorUser.name : (app.assigned_mentor || 'Assigned Mentor'),
                division: app.location || 'NITRA Training Division'
            };

            if (app.email) {
                emailService.extendInternship(app.email, { ...payload, recipientType: 'intern' }).catch(err => {
                    console.error('[Email Notification] Error sending extension notice to intern:', err.message);
                });
            }
            if (mentorUser && mentorUser.email) {
                emailService.extendInternship(mentorUser.email, { ...payload, recipientType: 'mentor' }).catch(err => {
                    console.error('[Email Notification] Error sending extension notice to mentor:', err.message);
                });
            }
        } catch (err) {
            console.error('[Email Notification] Error sending extension notice:', err.message);
        }

        return {
            success: true,
            message: `Internship extended to ${newEndDate} (${newDuration}).`,
            newEndDate,
            newDuration
        };
    }

    async verifyCertificate(certNo, origin = 'http://localhost:3000') {
        if (!certNo) {
            return { success: false, valid: false, message: 'Certificate Number is required' };
        }
        const cleanNo = String(certNo).trim();

        let cert = await db.get(
            "SELECT * FROM certificates WHERE LOWER(certificateNo) = LOWER(?) OR LOWER(id) = LOWER(?) OR LOWER(verificationHash) = LOWER(?) OR LOWER(appId) = LOWER(?)",
            [cleanNo, cleanNo, cleanNo, cleanNo]
        );

        if (!cert) {
            const app = await db.get(
                "SELECT * FROM applications WHERE LOWER(id) = LOWER(?) OR LOWER(regNo) = LOWER(?)",
                [cleanNo, cleanNo]
            );

            if (app && (app.status === 'Completed' || app.status === 'Certificate Issued / Closed')) {
                const certData = await this.getCertificateData(app.id, origin);
                return {
                    success: true,
                    valid: true,
                    status: "Official Verified Record",
                    certificate: {
                        certificateNo: certData.certificateNo,
                        appId: app.id,
                        internName: certData.candidateName,
                        domain: certData.domain,
                        duration: certData.duration,
                        mentorName: certData.mentorName,
                        score: certData.score,
                        performanceTier: certData.performanceTier || certData.remark,
                        grade: certData.remark || certData.performanceTier,
                        issueDate: certData.issueDate,
                        startDate: certData.startDate,
                        endDate: certData.endDate,
                        centre: certData.centre,
                        place: certData.place,
                        validityStatus: "Official Verified Record",
                        verificationHash: certData.verificationHash || crypto.createHash('sha256').update(`${certData.certificateNo}:${certData.candidateName}`).digest('hex'),
                        qrCode: certData.qrCode
                    }
                };
            }
        }

        if (!cert) {
            return {
                success: false,
                valid: false,
                message: `No official certificate record found for Certificate ID "${cleanNo}".`
            };
        }

        return {
            success: true,
            valid: true,
            status: "Official Verified Record",
            certificate: {
                certificateNo: cert.certificateNo || cert.id,
                appId: cert.appId,
                internName: cert.internName,
                domain: cert.domain,
                duration: cert.duration,
                mentorName: cert.mentorName,
                score: cert.score || cert.weightedScore,
                performanceTier: cert.performanceTier || cert.remark || 'Outstanding',
                grade: cert.remark || cert.performanceTier || 'Grade A',
                issueDate: cert.issueDate,
                startDate: cert.startDate,
                endDate: cert.endDate,
                centre: cert.centre || "Odisha State Centre, Bhubaneswar",
                place: cert.place || this.extractPlaceFromLocation(cert.centre || "Bhubaneswar"),
                validityStatus: "Official Verified Record",
                verificationHash: cert.verificationHash,
                qrCode: cert.qrCode
            }
        };
    }

    async _computeInternshipSummary(filters = {}) {
        const from = filters.from ? String(filters.from).trim() : '';
        const to = filters.to ? String(filters.to).trim() : '';
        const statusFilter = filters.status ? String(filters.status).trim() : '';

        const isValidIso = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
        if (from && !isValidIso(from)) {
            const err = new Error('Invalid "from" date. Expected YYYY-MM-DD.');
            err.status = 400;
            throw err;
        }
        if (to && !isValidIso(to)) {
            const err = new Error('Invalid "to" date. Expected YYYY-MM-DD.');
            err.status = 400;
            throw err;
        }
        if (from && to && from > to) {
            const err = new Error('"from" date cannot be after "to" date.');
            err.status = 400;
            throw err;
        }
        if (statusFilter.length > 60) {
            const err = new Error('Invalid "status" filter.');
            err.status = 400;
            throw err;
        }

        const whereParts = [];
        const params = [];
        if (from) {
            whereParts.push("SUBSTR(COALESCE(appliedDate, ''), 1, 10) >= ?");
            params.push(from);
        }
        if (to) {
            whereParts.push("SUBSTR(COALESCE(appliedDate, ''), 1, 10) <= ?");
            params.push(to);
        }
        if (statusFilter && statusFilter.toLowerCase() !== 'all') {
            whereParts.push("LOWER(COALESCE(status, '')) = LOWER(?)");
            params.push(statusFilter);
        }
        const whereSql = whereParts.length > 0 ? ` WHERE ${whereParts.join(' AND ')}` : '';

        // Select ONLY non-PII fields — never mobile, email, address, resume, idProof, noc, bonafide, photo
        const rows = await db.all(
            `SELECT rowid AS _rowid, id, name, dob, gender, state, qualification, branch, institution,
                    duration, techInterest, status, appliedDate, name_norm, dob_norm
             FROM applications
             ${whereSql}
             ORDER BY COALESCE(appliedDate, '') ASC, rowid ASC`,
            params
        );

        const allRows = (rows || []).map(r => {
            const norm = normalizeApplicationIdentity({ name: r.name, dob: r.dob });
            const nameNorm = (r.name_norm && String(r.name_norm).trim()) || norm.name_norm;
            const dobNorm = (r.dob_norm && String(r.dob_norm).trim()) || norm.dob_norm;
            const dateIso = r.appliedDate ? String(r.appliedDate).trim().slice(0, 10) : '';
            return {
                ...r,
                name_norm: nameNorm,
                dob_norm: dobNorm,
                _dateIso: dateIso
            };
        });

        const totalSubmissions = allRows.length;

        // Excluded from unique counts and breakdowns
        const excludedStatuses = new Set(['duplicate', 'cancelled', 'withdrawn']);
        const eligibleRows = allRows.filter(r => !excludedStatuses.has(String(r.status || '').trim().toLowerCase()));

        // Pick LATEST application row per unique applicant (name_norm + dob_norm)
        const latestByApplicant = new Map();
        for (const r of eligibleRows) {
            const key = (r.name_norm && r.dob_norm)
                ? `${r.name_norm}||${r.dob_norm}`
                : `__id__:${r.id}`;
            const prev = latestByApplicant.get(key);
            if (!prev) {
                latestByApplicant.set(key, r);
            } else {
                const prevKey = `${prev._dateIso}|${String(prev._rowid).padStart(12, '0')}`;
                const curKey = `${r._dateIso}|${String(r._rowid).padStart(12, '0')}`;
                if (curKey >= prevKey) {
                    latestByApplicant.set(key, r);
                }
            }
        }

        const uniqueRows = Array.from(latestByApplicant.values());
        const uniqueApplicants = uniqueRows.length;
        const duplicateSubmissions = Math.max(0, totalSubmissions - uniqueApplicants);

        const countField = (list, getter, includePercent = true) => {
            const map = new Map();
            for (const item of list) {
                const raw = getter(item);
                const label = (raw !== undefined && raw !== null && String(raw).trim())
                    ? String(raw).trim()
                    : 'Not Specified';
                map.set(label, (map.get(label) || 0) + 1);
            }
            const total = list.length || 1;
            const out = Array.from(map.entries()).map(([label, count]) => {
                if (includePercent) {
                    return { label, count, percent: Number(((count / total) * 100).toFixed(1)) };
                }
                return { label, count };
            });
            out.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
            return out;
        };

        const byStatus = countField(uniqueRows, r => r.status || 'Submitted', false);
        const byDomain = countField(uniqueRows, r => r.techInterest, true);
        const byQualification = countField(uniqueRows, r => r.qualification, true);
        const byBranch = countField(uniqueRows, r => r.branch, true);
        const allInstitutions = countField(uniqueRows, r => r.institution, false);
        const byInstitution = allInstitutions.slice(0, 15);
        const byDuration = countField(uniqueRows, r => r.duration, true);
        const byState = countField(uniqueRows, r => r.state, true);
        const byGender = countField(uniqueRows, r => r.gender, true);

        // Daily trend across ALL matching submissions (raw count per applied date)
        const perDayMap = new Map();
        for (const r of allRows) {
            if (!r._dateIso) continue;
            perDayMap.set(r._dateIso, (perDayMap.get(r._dateIso) || 0) + 1);
        }
        const perDay = Array.from(perDayMap.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([date, count]) => ({ date, count }));

        let peakDay = null;
        for (const d of perDay) {
            if (!peakDay || d.count > peakDay.count) {
                peakDay = { date: d.date, count: d.count };
            }
        }
        const avgPerDay = perDay.length > 0
            ? Number((totalSubmissions / perDay.length).toFixed(1))
            : 0;

        // Duplicate groups across all matching rows (times > 1)
        const groupMap = new Map();
        for (const r of allRows) {
            if (!r.name_norm || !r.dob_norm) continue;
            const key = `${r.name_norm}||${r.dob_norm}`;
            if (!groupMap.has(key)) {
                groupMap.set(key, {
                    name: r.name || r.name_norm,
                    dob: r.dob_norm,
                    applicationIds: []
                });
            }
            groupMap.get(key).applicationIds.push(r.id);
        }
        const duplicateGroups = Array.from(groupMap.values())
            .filter(g => g.applicationIds.length > 1)
            .map(g => ({
                name: g.name,
                dob: g.dob,
                times: g.applicationIds.length,
                applicationIds: g.applicationIds
            }))
            .sort((a, b) => b.times - a.times || a.name.localeCompare(b.name));

        const { serverNow } = getNowIST();
        return {
            summary: {
                generatedAt: serverNow,
                filters: {
                    from: from || null,
                    to: to || null,
                    status: statusFilter && statusFilter.toLowerCase() !== 'all' ? statusFilter : null
                },
                totalSubmissions,
                uniqueApplicants,
                duplicateSubmissions,
                byStatus,
                byDomain,
                byQualification,
                byBranch,
                byInstitution,
                byDuration,
                byState,
                byGender,
                perDay,
                peakDay,
                avgPerDay,
                duplicateGroups
            },
            allInstitutions
        };
    }

    async getInternshipSummary(filters = {}) {
        const { summary } = await this._computeInternshipSummary(filters);
        return summary;
    }

    async exportInternshipSummaryXlsx(filters = {}) {
        const XLSX = require('xlsx');
        const { summary, allInstitutions } = await this._computeInternshipSummary(filters);
        const { dateStr } = getNowIST();

        const autoCols = (rows) => {
            if (!rows || rows.length === 0) return [];
            const keys = Object.keys(rows[0]);
            return keys.map(k => {
                let maxLen = k.length;
                for (const r of rows) {
                    const val = r[k] !== undefined && r[k] !== null ? String(r[k]) : '';
                    if (val.length > maxLen) maxLen = val.length;
                }
                return { wch: Math.min(Math.max(maxLen + 3, 12), 60) };
            });
        };

        const addSheet = (wb, name, rows) => {
            const safeRows = rows && rows.length > 0 ? rows : [{ Note: 'No data' }];
            const ws = XLSX.utils.json_to_sheet(safeRows);
            ws['!cols'] = autoCols(safeRows);
            ws['!views'] = [{ state: 'frozen', ySplit: 1 }];
            XLSX.utils.book_append_sheet(wb, ws, name);
        };

        const wb = XLSX.utils.book_new();

        const summaryRows = [
            { Metric: 'Report Generated At (IST)', Value: summary.generatedAt },
            { Metric: 'Filter: From Date', Value: summary.filters.from || 'All' },
            { Metric: 'Filter: To Date', Value: summary.filters.to || 'All' },
            { Metric: 'Filter: Status', Value: summary.filters.status || 'All' },
            { Metric: 'Total Submissions (all rows)', Value: summary.totalSubmissions },
            { Metric: 'Unique Applicants (excl. DUPLICATE/cancelled/withdrawn)', Value: summary.uniqueApplicants },
            { Metric: 'Duplicate Submissions', Value: summary.duplicateSubmissions },
            { Metric: 'Peak Day', Value: summary.peakDay ? `${formatDateDDMonYYYY(summary.peakDay.date)} (${summary.peakDay.count})` : 'N/A' },
            { Metric: 'Average Per Day', Value: summary.avgPerDay },
            ...summary.byStatus.map(s => ({ Metric: `Status: ${s.label}`, Value: s.count }))
        ];
        addSheet(wb, 'Summary', summaryRows);

        addSheet(wb, 'By Domain', summary.byDomain.map(r => ({
            Domain: r.label,
            'Unique Applicants': r.count,
            'Percentage (%)': r.percent
        })));

        addSheet(wb, 'By Qualification', summary.byQualification.map(r => ({
            Qualification: r.label,
            'Unique Applicants': r.count,
            'Percentage (%)': r.percent
        })));

        addSheet(wb, 'By Institution', allInstitutions.map(r => ({
            Institution: r.label,
            'Unique Applicants': r.count
        })));

        addSheet(wb, 'Daily Trend', summary.perDay.map(r => ({
            Date: formatDateDDMonYYYY(r.date),
            'ISO Date': r.date,
            'Raw Submissions': r.count
        })));

        addSheet(wb, 'Duplicate Groups', summary.duplicateGroups.map(g => ({
            Name: g.name,
            DOB: formatDateDDMonYYYY(g.dob),
            'Times Applied': g.times,
            'Application IDs': g.applicationIds.join(', ')
        })));

        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        return {
            buffer,
            filename: `nitra_internship_summary_${dateStr}.xlsx`
        };
    }

    async exportInternshipSummaryPdf(filters = {}) {
        const PDFDocument = require('pdfkit');
        const { summary } = await this._computeInternshipSummary(filters);
        const { dateStr } = getNowIST();

        // Built-in PDF standard fonts (Helvetica) use WinAnsi encoding.
        // Replace en/em dashes and non-Latin-1 dashes/quotes so text never renders garbled.
        const pdfText = (val) => {
            if (val === null || val === undefined) return '';
            return String(val)
                .replace(/[\u2013\u2014\u2212]/g, '-')
                .replace(/[\u2018\u2019]/g, "'")
                .replace(/[\u201C\u201D]/g, '"')
                .replace(/\u00A0/g, ' ');
        };

        const statusCount = (matchFn) => (summary.byStatus || [])
            .filter(s => matchFn(String(s.label || '').toLowerCase()))
            .reduce((sum, s) => sum + (Number(s.count) || 0), 0);

        const submittedCnt = statusCount(s => s === 'submitted');
        const underReviewCnt = statusCount(s => s.includes('scrutiny') || s.includes('review') || s.includes('shortlisted') || s.includes('interview') || s.includes('correction'));
        const selectedCnt = statusCount(s => s === 'approved' || s.includes('selected') || s.includes('started') || s.includes('completed') || s.includes('certificate'));
        const rejectedCnt = statusCount(s => s === 'rejected');

        return await new Promise((resolve, reject) => {
            const doc = new PDFDocument({
                size: 'A4',
                margin: 40,
                bufferPages: true,
                info: {
                    Title: 'NITRA Internship Applicant Summary Report',
                    Author: 'NITRA Portal - NIC Odisha State Centre'
                }
            });

            const chunks = [];
            doc.on('data', chunk => chunks.push(chunk));
            doc.on('end', () => {
                resolve({
                    buffer: Buffer.concat(chunks),
                    filename: `nitra_internship_summary_${dateStr}.pdf`
                });
            });
            doc.on('error', reject);

            const pageWidth = doc.page.width;
            const pageHeight = doc.page.height;
            const left = doc.page.margins.left;
            const contentWidth = pageWidth - doc.page.margins.left - doc.page.margins.right;
            const bottomLimit = pageHeight - doc.page.margins.bottom - 26;

            const ensureSpace = (neededHeight) => {
                if (doc.y + neededHeight > bottomLimit) {
                    doc.addPage();
                }
            };

            // Report Header
            doc.fillColor('#0f2c59').font('Helvetica-Bold').fontSize(13)
                .text('NITRA - NIC Odisha State Centre | Internship Applicant Summary Report', left, doc.y, {
                    width: contentWidth
                });
            doc.moveDown(0.3);
            const filterDesc = [
                `From: ${summary.filters.from ? formatDateDDMonYYYY(summary.filters.from) : 'All'}`,
                `To: ${summary.filters.to ? formatDateDDMonYYYY(summary.filters.to) : 'All'}`,
                `Status: ${summary.filters.status || 'All'}`
            ].join('   |   ');
            doc.fillColor('#475569').font('Helvetica').fontSize(8.5)
                .text(pdfText(`Generated (IST): ${summary.generatedAt}   |   Filters: ${filterDesc}`), left, doc.y, {
                    width: contentWidth
                });
            doc.moveDown(0.5);
            doc.strokeColor('#cbd5e1').lineWidth(0.8).moveTo(left, doc.y).lineTo(left + contentWidth, doc.y).stroke();
            doc.moveDown(0.7);

            // Stat Boxes (3 x 3 grid)
            const stats = [
                { label: 'Total Submissions', value: String(summary.totalSubmissions) },
                { label: 'Unique Applicants', value: String(summary.uniqueApplicants) },
                { label: 'Duplicate Submissions', value: String(summary.duplicateSubmissions) },
                { label: 'Peak Day', value: summary.peakDay ? `${formatDateDDMonYYYY(summary.peakDay.date)} (${summary.peakDay.count})` : 'N/A' },
                { label: 'Avg / Day', value: String(summary.avgPerDay) },
                { label: 'Submitted', value: String(submittedCnt) },
                { label: 'Under Review', value: String(underReviewCnt) },
                { label: 'Selected', value: String(selectedCnt) },
                { label: 'Rejected', value: String(rejectedCnt) }
            ];
            const cols = 3;
            const gap = 8;
            const boxW = (contentWidth - gap * (cols - 1)) / cols;
            const boxH = 38;
            const startY = doc.y;

            stats.forEach((st, idx) => {
                const col = idx % cols;
                const row = Math.floor(idx / cols);
                const x = left + col * (boxW + gap);
                const y = startY + row * (boxH + gap);
                doc.save();
                doc.roundedRect(x, y, boxW, boxH, 4).fillAndStroke('#f8fafc', '#cbd5e1');
                doc.fillColor('#64748b').font('Helvetica').fontSize(7.5).text(pdfText(st.label), x + 8, y + 7, { width: boxW - 16, lineBreak: false });
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(pdfText(st.value), x + 8, y + 19, { width: boxW - 16, lineBreak: false });
                doc.restore();
            });
            doc.y = startY + Math.ceil(stats.length / cols) * (boxH + gap) + 6;

            // Reusable table renderer with repeating headers & wrapping text
            const drawTable = (title, columns, rows) => {
                const headerH = 20;
                ensureSpace(46 + headerH);

                doc.fillColor('#0f2c59').font('Helvetica-Bold').fontSize(10.5)
                    .text(pdfText(title), left, doc.y, { width: contentWidth });
                doc.moveDown(0.25);

                const drawHeaderRow = () => {
                    const y = doc.y;
                    doc.save();
                    doc.rect(left, y, contentWidth, headerH).fill('#1e3a8a');
                    let cx = left;
                    for (const col of columns) {
                        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
                            .text(pdfText(col.label), cx + 5, y + 6, {
                                width: col.width - 10,
                                align: col.align || 'left',
                                lineBreak: false
                            });
                        cx += col.width;
                    }
                    doc.restore();
                    doc.y = y + headerH;
                };

                drawHeaderRow();

                if (!rows || rows.length === 0) {
                    const y = doc.y;
                    doc.save();
                    doc.rect(left, y, contentWidth, 18).fillAndStroke('#ffffff', '#e2e8f0');
                    doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(8)
                        .text('No data for the selected filters.', left + 6, y + 5, { width: contentWidth - 12 });
                    doc.restore();
                    doc.y = y + 18;
                    doc.moveDown(0.6);
                    return;
                }

                rows.forEach((row, rIdx) => {
                    // Measure wrapped row height
                    doc.font('Helvetica').fontSize(8);
                    let maxCellH = 12;
                    for (const col of columns) {
                        const txt = pdfText(row[col.key]);
                        const h = doc.heightOfString(txt, { width: col.width - 10, align: col.align || 'left' });
                        if (h > maxCellH) maxCellH = h;
                    }
                    const rowH = Math.max(18, Math.ceil(maxCellH + 8));

                    if (doc.y + rowH > bottomLimit) {
                        doc.addPage();
                        drawHeaderRow();
                    }

                    const y = doc.y;
                    doc.save();
                    doc.rect(left, y, contentWidth, rowH)
                        .fillAndStroke(rIdx % 2 === 1 ? '#f8fafc' : '#ffffff', '#e2e8f0');
                    let cx = left;
                    for (const col of columns) {
                        doc.fillColor('#1e293b').font('Helvetica').fontSize(8)
                            .text(pdfText(row[col.key]), cx + 5, y + 4, {
                                width: col.width - 10,
                                align: col.align || 'left'
                            });
                        cx += col.width;
                    }
                    doc.restore();
                    doc.y = y + rowH;
                });

                doc.moveDown(0.7);
            };

            const breakdownCols = [
                { key: 'label', label: 'Category', width: contentWidth - 140, align: 'left' },
                { key: 'count', label: 'Count', width: 70, align: 'right' },
                { key: 'percent', label: 'Percent', width: 70, align: 'right' }
            ];
            const mapBreakdown = (list) => (list || []).map(i => ({
                label: i.label,
                count: i.count,
                percent: `${i.percent}%`
            }));

            drawTable('By Domain', breakdownCols, mapBreakdown(summary.byDomain));
            drawTable('By Qualification', breakdownCols, mapBreakdown(summary.byQualification));
            drawTable('By Branch', breakdownCols, mapBreakdown(summary.byBranch));
            drawTable('By Duration', breakdownCols, mapBreakdown(summary.byDuration));
            drawTable('By State', breakdownCols, mapBreakdown(summary.byState));
            drawTable('By Gender', breakdownCols, mapBreakdown(summary.byGender));

            const totalUnique = summary.uniqueApplicants || 1;
            drawTable(
                'Top 15 Institutions',
                breakdownCols,
                (summary.byInstitution || []).map(i => ({
                    label: i.label,
                    count: i.count,
                    percent: `${((Number(i.count) / totalUnique) * 100).toFixed(1)}%`
                }))
            );

            drawTable(
                'Daily Trend (Raw Submissions)',
                [
                    { key: 'date', label: 'Date', width: contentWidth - 90, align: 'left' },
                    { key: 'count', label: 'Submissions', width: 90, align: 'right' }
                ],
                (summary.perDay || []).map(d => ({
                    date: formatDateDDMonYYYY(d.date),
                    count: d.count
                }))
            );

            drawTable(
                `Duplicate Groups (${(summary.duplicateGroups || []).length})`,
                [
                    { key: 'name', label: 'Applicant Name', width: 130, align: 'left' },
                    { key: 'dob', label: 'DOB', width: 75, align: 'left' },
                    { key: 'times', label: 'Times', width: 45, align: 'center' },
                    { key: 'applicationIds', label: 'Application IDs', width: contentWidth - 250, align: 'left' }
                ],
                (summary.duplicateGroups || []).map(g => ({
                    name: g.name,
                    dob: formatDateDDMonYYYY(g.dob),
                    times: g.times,
                    applicationIds: (g.applicationIds || []).join(', ')
                }))
            );

            // Add Page Numbers and Footer on every page
            const range = doc.bufferedPageRange();
            for (let i = range.start; i < range.start + range.count; i++) {
                doc.switchToPage(i);
                const footerY = doc.page.height - doc.page.margins.bottom - 14;
                doc.save();
                doc.strokeColor('#cbd5e1').lineWidth(0.5)
                    .moveTo(left, footerY - 4)
                    .lineTo(left + contentWidth, footerY - 4)
                    .stroke();
                doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
                    .text('Generated from NITRA Portal', left, footerY, {
                        width: contentWidth / 2,
                        align: 'left',
                        lineBreak: false
                    });
                doc.fillColor('#64748b').font('Helvetica').fontSize(7.5)
                    .text(`Page ${i + 1} of ${range.count}`, left + contentWidth / 2, footerY, {
                        width: contentWidth / 2,
                        align: 'right',
                        lineBreak: false
                    });
                doc.restore();
            }

            doc.end();
        });
    }
}

module.exports = new ApplicationService();
