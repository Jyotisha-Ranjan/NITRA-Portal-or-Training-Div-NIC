// controllers/application.controller.js
// HTTP request handler for internship applications with file uploads

const applicationService = require('../services/application.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class ApplicationController {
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

        const id = await applicationService.createApplication(appData);
        res.json({ success: true, id });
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

        const result = await applicationService.updateApplication(req.params.id, appData);
        if (!result) {
            return sendError(res, 'Application not found', 404);
        }
        res.json(result);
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
}

module.exports = new ApplicationController();
