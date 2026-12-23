// controllers/application.controller.js
// HTTP request handler for internship applications with file uploads

const applicationService = require('../services/application.service');
const settingsService = require('../services/settings.service');
const db = require('../config/database');
const { sendSuccess, sendError } = require('../utils/response.util');

function extractEditToken(req) {
    const headerToken = req.headers['x-edit-token'];
    if (headerToken) return String(headerToken).trim();
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    if (req.query && req.query.editToken) return String(req.query.editToken).trim();
    if (req.body && req.body.editToken) return String(req.body.editToken).trim();
    return '';
}

class ApplicationController {
    async getApplicationStatus(req, res) {
        const status = await applicationService.getInternshipApplicationStatus();
        res.json({
            isOpen: status.isOpen,
            mode: status.mode,
            reason: status.reason,
            startDate: status.startDate,
            endDate: status.endDate,
            serverNow: status.serverNow,
            message: status.message
        });
    }

    async setApplicationSwitch(req, res) {
        const body = req.body || {};
        const rawVal = body.enabled;
        if (typeof rawVal !== 'boolean' && rawVal !== 0 && rawVal !== 1 && rawVal !== 'true' && rawVal !== 'false') {
            return res.status(400).json({ error: "Missing or invalid boolean 'enabled' field." });
        }
        const enabled = rawVal === true || rawVal === 1 || rawVal === 'true';
        await settingsService.updateSettings({ internship_applications_enabled: enabled ? 1 : 0 });

        // Audit log
        const actor = (req.user && (req.user.username || req.user.name || req.user.emp_code)) || 'admin';
        try {
            await db.run(
                `INSERT INTO audit_logs (action, entity, entity_id, details, performed_by, created_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    'SET_INTERNSHIP_APPLICATION_SWITCH',
                    'settings',
                    '1',
                    JSON.stringify({ internship_applications_enabled: enabled }),
                    actor,
                    new Date().toISOString()
                ]
            );
        } catch (e) {
            console.warn('[AuditLog] Failed to record application switch change:', e.message);
        }

        const status = await applicationService.getInternshipApplicationStatus();
        res.json({
            success: true,
            enabled,
            mode: status.mode,
            message: enabled
                ? 'Manual Open turned ON. Applications are now open regardless of pop-up dates.'
                : 'Manual Open turned OFF. Returned to automatic mode (follows pop-up dates).',
            status
        });
    }

    async checkDuplicate(req, res) {
        const { fullName, name, dob, mobile, email } = req.body || {};
        const result = await applicationService.checkDuplicate({ fullName, name, dob, mobile, email });
        res.json(result);
    }

    async verifyEditAccess(req, res) {
        try {
            const { applicationId, id, dob, mobile, email, contact } = req.body || {};
            const result = await applicationService.verifyEditAccess({
                applicationId: applicationId || id,
                dob,
                mobile,
                email,
                contact
            });
            res.json(result);
        } catch (err) {
            const code = err.status || 403;
            const payload = { error: err.code || 'VERIFICATION_FAILED', message: err.message };
            if (err.reason) payload.reason = err.reason;
            res.status(code).json(payload);
        }
    }

    async getApplicationForEdit(req, res) {
        const token = extractEditToken(req);
        const decoded = applicationService.verifyEditToken(token, req.params.id);
        if (!decoded) {
            return res.status(401).json({ error: 'INVALID_EDIT_TOKEN', message: 'Valid edit verification token is required.' });
        }
        const windowStatus = await applicationService.getInternshipApplicationStatus();
        if (!windowStatus.isOpen) {
            return res.status(403).json({
                error: 'APPLICATIONS_CLOSED',
                reason: windowStatus.reason,
                message: windowStatus.message
            });
        }
        const app = await applicationService.getById(req.params.id);
        if (!app) {
            return sendError(res, 'Application not found', 404);
        }
        if (String(app.status || '').trim().toLowerCase() !== 'submitted') {
            return res.status(403).json({
                error: 'EDIT_NOT_ALLOWED',
                message: `Editing is only allowed while status is "Submitted" (current status: ${app.status || 'Unknown'}).`
            });
        }
        res.json(app);
    }

    async updateApplicationWithToken(req, res) {
        const token = extractEditToken(req);
        const decoded = applicationService.verifyEditToken(token, req.params.id);
        if (!decoded) {
            return res.status(401).json({ error: 'INVALID_EDIT_TOKEN', message: 'Valid edit verification token is required.' });
        }
        const appData = { ...req.body };
        if (req.files) {
            if (req.files.resume && req.files.resume[0]) {
                appData.resume = req.files.resume[0].filename;
            }
            if (req.files.idProof && req.files.idProof[0]) {
                appData.idProof = req.files.idProof[0].filename;
            } else if (req.files.id_proof && req.files.id_proof[0]) {
                appData.idProof = req.files.id_proof[0].filename;
            }
            if (req.files.noc && req.files.noc[0]) {
                appData.noc = req.files.noc[0].filename;
                appData.bonafide = req.files.noc[0].filename;
            } else if (req.files.bonafide && req.files.bonafide[0]) {
                appData.noc = req.files.bonafide[0].filename;
                appData.bonafide = req.files.bonafide[0].filename;
            }
        }
        try {
            const result = await applicationService.updateApplication(req.params.id, appData, { isApplicantEdit: true });
            if (!result) return sendError(res, 'Application not found', 404);
            res.json(result);
        } catch (err) {
            if (err.status === 403 && err.code === 'APPLICATIONS_CLOSED') {
                return res.status(403).json({ error: 'APPLICATIONS_CLOSED', reason: err.reason, message: err.message });
            }
            if (err.status === 409 && err.code === 'DUPLICATE_APPLICATION') {
                return res.status(409).json({
                    error: 'DUPLICATE_APPLICATION',
                    matchedOn: err.matchedOn || [],
                    maskedApplicationHint: err.maskedApplicationHint || '',
                    message: err.message
                });
            }
            if (err.status === 403) {
                return res.status(403).json({ error: 'EDIT_NOT_ALLOWED', message: err.message });
            }
            throw err;
        }
    }
    async getAll(req, res) {
        const apps = await applicationService.getAll(req.query);
        res.json(apps);
    }

    async getById(req, res) {
        const app = await applicationService.getById(req.params.id);
        if (!app) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(app);
    }

    async getTracking(req, res) {
        const tracking = await applicationService.getPublicTrackingById(req.params.id);
        if (!tracking) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(tracking);
    }


    async create(req, res) {
        const appData = { ...req.body };
        
        // Handle multipart uploaded files
        if (req.files) {
            if (req.files.resume && req.files.resume[0]) {
                appData.resume = req.files.resume[0].filename;
            }
            if (req.files.idProof && req.files.idProof[0]) {
                appData.idProof = req.files.idProof[0].filename;
            } else if (req.files.id_proof && req.files.id_proof[0]) {
                appData.idProof = req.files.id_proof[0].filename;
            }
            if (req.files.noc && req.files.noc[0]) {
                appData.noc = req.files.noc[0].filename;
                appData.bonafide = req.files.noc[0].filename;
            } else if (req.files.bonafide && req.files.bonafide[0]) {
                appData.noc = req.files.bonafide[0].filename;
                appData.bonafide = req.files.bonafide[0].filename;
            }
        }

        try {
            const id = await applicationService.createApplication(appData);
            res.json({ success: true, id });
        } catch (err) {
            if (err.status === 403 && err.code === 'APPLICATIONS_CLOSED') {
                return res.status(403).json({
                    error: 'APPLICATIONS_CLOSED',
                    reason: err.reason,
                    message: err.message
                });
            }
            if (err.status === 409 && err.code === 'DUPLICATE_APPLICATION') {
                return res.status(409).json({
                    error: 'DUPLICATE_APPLICATION',
                    matchedOn: err.matchedOn || [],
                    maskedApplicationHint: err.maskedApplicationHint || '',
                    message: err.message
                });
            }
            throw err;
        }
    }

    async updateStatus(req, res) {
        const { status, remark, mentorId, remarks } = req.body;
        const result = await applicationService.updateStatus(req.params.id, status, remark, mentorId, remarks);
        if (!result) {
            return sendError(res, 'Application not found', 404);
        }
        if (result.success === false) {
            return res.status(400).json(result);
        }
        res.json(result);
    }

    async updateApplication(req, res) {
        const appData = { ...req.body };

        // Handle multipart uploaded files if replacement files provided
        if (req.files) {
            if (req.files.resume && req.files.resume[0]) {
                appData.resume = req.files.resume[0].filename;
            }
            if (req.files.idProof && req.files.idProof[0]) {
                appData.idProof = req.files.idProof[0].filename;
            } else if (req.files.id_proof && req.files.id_proof[0]) {
                appData.idProof = req.files.id_proof[0].filename;
            }
            if (req.files.noc && req.files.noc[0]) {
                appData.noc = req.files.noc[0].filename;
                appData.bonafide = req.files.noc[0].filename;
            } else if (req.files.bonafide && req.files.bonafide[0]) {
                appData.noc = req.files.bonafide[0].filename;
                appData.bonafide = req.files.bonafide[0].filename;
            }
        }

        // Also enforce application window on public update endpoint unless called by admin/mentor
        const isPrivileged = req.user && (req.user.role === 'admin' || req.user.role === 'mentor');
        try {
            const result = await applicationService.updateApplication(req.params.id, appData, { isApplicantEdit: !isPrivileged });
            if (!result) {
                return sendError(res, 'Application not found', 404);
            }
            res.json(result);
        } catch (err) {
            if (err.status === 403 && err.code === 'APPLICATIONS_CLOSED') {
                return res.status(403).json({
                    error: 'APPLICATIONS_CLOSED',
                    reason: err.reason,
                    message: err.message
                });
            }
            if (err.status === 409 && err.code === 'DUPLICATE_APPLICATION') {
                return res.status(409).json({
                    error: 'DUPLICATE_APPLICATION',
                    matchedOn: err.matchedOn || [],
                    maskedApplicationHint: err.maskedApplicationHint || '',
                    message: err.message
                });
            }
            if (err.status === 403) {
                return res.status(403).json({ error: 'EDIT_NOT_ALLOWED', message: err.message });
            }
            throw err;
        }
    }

    async addEvaluation(req, res) {
        const evalData = { ...req.body };
        if (req.file) {
            evalData.pdfDocument = req.file.filename;
        }

        const result = await applicationService.addEvaluation(req.params.id, evalData);
        if (!result) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(result);
    }

    async getEvaluationSummary(req, res) {
        const result = await applicationService.getEvaluationSummary(req.params.id);
        if (!result) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(result);
    }

    async getCertificateDetails(req, res) {
        const result = await applicationService.getCertificateData(req.params.id);
        if (!result) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(result);
    }

    async generateCertificate(req, res) {
        const origin = req.headers.origin || (req.protocol + '://' + req.get('host'));
        const result = await applicationService.generateCertificate(req.body, origin);
        res.json(result);
    }

    async saveCertificate(req, res) {
        const origin = req.headers.origin || (req.protocol + '://' + req.get('host'));
        const result = await applicationService.saveCertificate(req.body, origin);
        res.json(result);
    }

    async deleteApplication(req, res) {
        try {
            const result = await applicationService.delete(req.params.id);
            return res.json({
                success: true,
                message: `Application "${req.params.id}" deleted successfully`,
                changes: result.changes
            });
        } catch (err) {
            if (err.status === 404 || (err.message && err.message.toLowerCase().includes('not found'))) {
                return res.status(404).json({ error: err.message || `Application "${req.params.id}" not found` });
            }
            if (err.status === 400 || (err.message && err.message.toLowerCase().includes('required'))) {
                return res.status(400).json({ error: err.message });
            }
            throw err;
        }
    }

    
    async updateDates(req, res) {
        const { startDate, endDate } = req.body || {};
        try {
            const result = await applicationService.updateDates(req.params.id, { startDate, endDate }, req.user);
            return res.status(200).json(result);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async extendInternship(req, res) {
        const { newEndDate, reason } = req.body || {};
        try {
            const result = await applicationService.extendInternship(req.params.id, { newEndDate, reason }, req.user);
            return res.status(200).json(result);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async verifyCertificate(req, res) {
        const origin = req.headers.origin || (req.protocol + '://' + req.get('host'));
        const certNo = req.params.certNo || req.query.id || req.query.certNo;
        const result = await applicationService.verifyCertificate(certNo, origin);
        if (!result.success) {
            return res.status(404).json(result);
        }
        res.json(result);
    }

    async getSummary(req, res) {
        try {
            const { from, to, status } = req.query || {};
            const summary = await applicationService.getInternshipSummary({ from, to, status });
            res.json(summary);
        } catch (err) {
            if (err.status === 400) {
                return res.status(400).json({ error: err.message });
            }
            throw err;
        }
    }

    async exportSummary(req, res) {
        try {
            const { from, to, status } = req.query || {};
            const { buffer, filename } = await applicationService.exportInternshipSummaryXlsx({ from, to, status });
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.send(buffer);
        } catch (err) {
            if (err.status === 400) {
                return res.status(400).json({ error: err.message });
            }
            throw err;
        }
    }

    async exportSummaryPdf(req, res) {
        try {
            const { from, to, status } = req.query || {};
            const { buffer, filename } = await applicationService.exportInternshipSummaryPdf({ from, to, status });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.send(buffer);
        } catch (err) {
            if (err.status === 400) {
                return res.status(400).json({ error: err.message });
            }
            throw err;
        }
    }
}

module.exports = new ApplicationController();
