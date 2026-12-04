// controllers/emailTemplate.controller.js
// Admin controller for Email Config CRUD, method assignments, attachments and test verification

const path = require('path');
const fs = require('fs');
const emailTemplateService = require('../services/emailTemplate.service');
const config = require('../config/app.config');
const { sendSuccess, sendError, badRequest, notFound } = require('../utils/response.util');

class EmailTemplateController {
    async listTemplates(req, res) {
        try {
            const templates = await emailTemplateService.getAllTemplates();
            return sendSuccess(res, { templates });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async getMethods(req, res) {
        try {
            const methods = await emailTemplateService.getMethodCatalogWithHolders();
            return sendSuccess(res, { methods });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async getTemplate(req, res) {
        try {
            const { id } = req.params;
            const template = await emailTemplateService.getTemplateById(id);
            if (!template) {
                return notFound(res, `Email format with ID '${id}' not found.`);
            }
            return sendSuccess(res, { template });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async createTemplate(req, res) {
        const files = req.files || [];
        try {
            const { name, subject, body, cc, bcc, set_as, replace } = req.body || {};
            const userId = (req.user && (req.user.emp_code || req.user.username)) || 'admin';

            const result = await emailTemplateService.createTemplate({
                name,
                subject,
                body,
                cc,
                bcc,
                set_as,
                replace: replace === true || replace === 'true',
                userId,
                files
            });

            if (result && result.conflict) {
                return res.status(409).json({
                    conflict: true,
                    conflictId: result.conflictId,
                    conflictName: result.conflictName,
                    method: result.method,
                    methodLabel: result.methodLabel,
                    error: result.message
                });
            }

            return sendSuccess(res, { message: 'Email format created successfully.', template: result }, 201);
        } catch (err) {
            for (const f of files) {
                try {
                    const p = f.path || (f.destination && f.filename && path.join(f.destination, f.filename));
                    if (p && fs.existsSync(p)) fs.unlinkSync(p);
                } catch (e) {}
            }
            return badRequest(res, err.message);
        }
    }

    async updateTemplate(req, res) {
        const files = req.files || [];
        try {
            const { id } = req.params;
            const { name, subject, body, cc, bcc, set_as, replace, removeAttachmentIds } = req.body || {};
            const userId = (req.user && (req.user.emp_code || req.user.username)) || 'admin';

            const result = await emailTemplateService.updateTemplate(id, {
                name,
                subject,
                body,
                cc,
                bcc,
                set_as,
                replace: replace === true || replace === 'true',
                userId,
                files,
                removeAttachmentIds
            });

            if (result && result.conflict) {
                return res.status(409).json({
                    conflict: true,
                    conflictId: result.conflictId,
                    conflictName: result.conflictName,
                    method: result.method,
                    methodLabel: result.methodLabel,
                    error: result.message
                });
            }

            return sendSuccess(res, { message: 'Email format updated successfully.', template: result });
        } catch (err) {
            for (const f of files) {
                try {
                    const p = f.path || (f.destination && f.filename && path.join(f.destination, f.filename));
                    if (p && fs.existsSync(p)) fs.unlinkSync(p);
                } catch (e) {}
            }
            return badRequest(res, err.message);
        }
    }

    async deleteTemplate(req, res) {
        try {
            const { id } = req.params;
            const result = await emailTemplateService.deleteTemplate(id);
            return sendSuccess(res, { message: `Email format '${result.name}' deleted successfully.`, id });
        } catch (err) {
            return badRequest(res, err.message);
        }
    }

    async setAsMethod(req, res) {
        try {
            const { id } = req.params;
            const { method, replace } = req.body || {};
            const userId = (req.user && (req.user.emp_code || req.user.username)) || 'admin';

            const result = await emailTemplateService.setAsMethod(id, {
                method,
                replace: Boolean(replace),
                userId
            });

            if (result.conflict) {
                return res.status(409).json({
                    conflict: true,
                    conflictId: result.conflictId,
                    conflictName: result.conflictName,
                    method: result.method,
                    methodLabel: result.methodLabel,
                    error: result.message
                });
            }

            return sendSuccess(res, {
                message: result.method ? `Format assigned to ${result.methodLabel}.` : 'Method assignment released (Set as None).',
                ...result
            });
        } catch (err) {
            return badRequest(res, err.message);
        }
    }

    async downloadAttachment(req, res) {
        try {
            const { id, attId } = req.params;
            const template = await emailTemplateService.getTemplateById(id);
            if (!template) {
                return notFound(res, 'Email format not found.');
            }

            const attachment = (template.attachments || []).find(a => a.id === attId);
            if (!attachment) {
                return notFound(res, 'Attachment not found.');
            }

            const uploadDir = config.UPLOAD_DIRS.EMAIL_ATTACHMENTS || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');
            const filePath = path.join(uploadDir, path.basename(attachment.stored_name));

            if (!fs.existsSync(filePath)) {
                return notFound(res, 'Attachment file not found on disk.');
            }

            const safeName = path.basename(String(attachment.original_name || 'attachment')).replace(/[\r\n"']/g, '').replace(/[^\w\s.-]/gi, '_').trim() || 'attachment';
            return res.download(filePath, safeName);
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async testEmail(req, res) {
        try {
            const { id } = req.params;
            const { to } = req.body || {};

            let targetEmail = to ? String(to).trim() : '';
            if (!targetEmail && req.user && req.user.email) {
                targetEmail = req.user.email;
            }
            if (!targetEmail) {
                return badRequest(res, 'Recipient email address is required.');
            }

            const result = await emailTemplateService.sendTestEmail(id, targetEmail, req.user);
            if (!result.success && result.reason === 'SMTP not configured') {
                return sendSuccess(res, {
                    message: 'SMTP is not configured in config/app.config.js. Test email was not sent.',
                    configured: false,
                    recipient: targetEmail,
                    reason: 'SMTP not configured'
                });
            }

            return sendSuccess(res, {
                message: 'Test email dispatched successfully.',
                ...result
            });
        } catch (err) {
            return badRequest(res, err.message);
        }
    }
}

module.exports = new EmailTemplateController();

