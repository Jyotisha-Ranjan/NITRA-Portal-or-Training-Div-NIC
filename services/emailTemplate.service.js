
function normalizeSetAs(val) {
    if (val === undefined || val === null) return null;
    const str = String(val).trim();
    const lower = str.toLowerCase();
    if (!str || lower === 'none' || lower === 'null') return null;
    return str;
}

function cleanupUploadedTempFiles(files) {
    if (!files || !Array.isArray(files)) return;
    for (const f of files) {
        try {
            const p = f.path || (f.destination && f.filename && require('path').join(f.destination, f.filename));
            if (p && require('fs').existsSync(p)) {
                require('fs').unlinkSync(p);
            }
        } catch (e) {}
    }
}

// services/emailTemplate.service.js
// Business logic for Email Config templates, attachments, method assignment, rendering & dispatch

const fs = require('fs');
const path = require('path');
const dbHelper = require('../config/database');
const config = require('../config/app.config');
const { METHOD_CATALOG } = require('../config/emailCatalog');
const { generateEmailTemplateId, generateAttachmentId } = require('../utils/idGenerator.util');
const { sanitizeEmailHtml, escapeHtml, sanitizePlainText } = require('../utils/sanitize');

class EmailTemplateService {
    getMethodCatalog() {
        return METHOD_CATALOG;
    }

    async getMethodCatalogWithHolders() {
        const rows = await dbHelper.all("SELECT id, name, set_as FROM email_templates WHERE set_as IS NOT NULL");
        const holderMap = {};
        for (const r of (rows || [])) {
            holderMap[r.set_as] = { id: r.id, name: r.name };
        }

        const result = {};
        for (const [key, meta] of Object.entries(METHOD_CATALOG)) {
            result[key] = {
                ...meta,
                currentHolder: holderMap[key] || null
            };
        }
        return result;
    }

    async getAllTemplates() {
        const rows = await dbHelper.all(`
            SELECT t.*, 
                   COUNT(a.id) as attachment_count,
                   COALESCE(SUM(a.size), 0) as total_attachment_size
            FROM email_templates t
            LEFT JOIN email_template_attachments a ON a.template_id = t.id
            GROUP BY t.id
            ORDER BY LOWER(t.name) ASC
        `);

        return (rows || []).map(r => {
            const methodMeta = r.set_as ? METHOD_CATALOG[r.set_as] : null;
            return {
                ...r,
                set_as_label: methodMeta ? methodMeta.label : null,
                set_as_recipient: methodMeta ? methodMeta.recipient : null
            };
        });
    }

    async getTemplateById(id) {
        if (!id) return null;
        const template = await dbHelper.get("SELECT * FROM email_templates WHERE id = ?", [id]);
        if (!template) return null;

        const attachments = await dbHelper.all(
            "SELECT id, original_name, stored_name, mime_type, size, created_at FROM email_template_attachments WHERE template_id = ? ORDER BY created_at ASC",
            [id]
        );

        const methodMeta = template.set_as ? METHOD_CATALOG[template.set_as] : null;
        return {
            ...template,
            set_as_label: methodMeta ? methodMeta.label : null,
            set_as_recipient: methodMeta ? methodMeta.recipient : null,
            attachments: attachments || []
        };
    }

    async getTemplateByMethod(methodKey) {
        if (!methodKey) return null;
        const template = await dbHelper.get("SELECT * FROM email_templates WHERE set_as = ?", [methodKey]);
        if (!template) return null;

        const attachments = await dbHelper.all(
            "SELECT id, original_name, stored_name, mime_type, size, created_at FROM email_template_attachments WHERE template_id = ? ORDER BY created_at ASC",
            [template.id]
        );

        return {
            ...template,
            attachments: attachments || []
        };
    }

    validateEmailList(emailStr) {
        if (!emailStr) return '';
        const list = String(emailStr).split(',').map(e => e.trim()).filter(Boolean);
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        for (const email of list) {
            if (!emailRegex.test(email)) {
                throw new Error(`Invalid email address format in recipient list: '${email}'`);
            }
        }
        return list.join(', ');
    }

    validatePlaceholdersForMethod(methodKey, subject, body) {
        if (!methodKey) return;
        const methodMeta = METHOD_CATALOG[methodKey];
        if (!methodMeta) {
            throw new Error(`Unknown system email method key: '${methodKey}'`);
        }

        const combinedText = `${subject} ${body}`;

        // 1. Required placeholders check
        for (const reqToken of (methodMeta.requiredPlaceholders || [])) {
            const tokenPattern = new RegExp(`\\{\\{\\s*${reqToken.replace(/[{}]/g, '')}\\s*\\}\\}`, 'i');
            if (!tokenPattern.test(combinedText)) {
                throw new Error(`Method '${methodMeta.label}' requires the placeholder '${reqToken}' in the subject or body.`);
            }
        }

        // 2. Forbidden placeholders check (e.g. OTP must not carry password/loginUrl)
        for (const forbToken of (methodMeta.forbiddenPlaceholders || [])) {
            const tokenPattern = new RegExp(`\\{\\{\\s*${forbToken.replace(/[{}]/g, '')}\\s*\\}\\}`, 'i');
            if (tokenPattern.test(combinedText)) {
                throw new Error(`Method '${methodMeta.label}' is strictly forbidden from including '${forbToken}'.`);
            }
        }
    }

    async createTemplate({ name, subject, body, cc = '', bcc = '', set_as = null, replace = false, userId = 'admin', files = [] }) {
        try {
            const cleanName = sanitizePlainText(name || '');
            if (!cleanName || cleanName.length > 100) {
                throw new Error('Format name is required and must not exceed 100 characters.');
            }

            // Check name uniqueness (case-insensitive)
            const existingName = await dbHelper.get("SELECT id FROM email_templates WHERE LOWER(name) = LOWER(?)", [cleanName]);
            if (existingName) {
                throw new Error(`An email format named '${cleanName}' already exists. Format names must be unique.`);
            }

            const cleanSubject = sanitizePlainText(subject || '', { stripAngleBrackets: false }).replace(/[\r\n]/g, ' ').trim();
            if (!cleanSubject || cleanSubject.length > 200) {
                throw new Error('Subject is required and must not exceed 200 characters.');
            }

            const cleanBody = sanitizeEmailHtml(body || '');
            if (!cleanBody || cleanBody.replace(/<[^>]+>/g, '').trim().length === 0) {
                throw new Error('Email body content is required.');
            }

            const cleanCc = this.validateEmailList(cc);
            const cleanBcc = this.validateEmailList(bcc);

            // Attachment count and total size boundaries on create (E11)
            if (files && files.length > 5) {
                throw new Error('Maximum 5 attachment files allowed per email format.');
            }
            if (files && files.length > 0) {
                const totalSize = files.reduce((acc, f) => acc + (f.size || 0), 0);
                if (totalSize > 15 * 1024 * 1024) {
                    throw new Error('Total attachments size exceeds maximum limit of 15 MB.');
                }
            }

            const targetMethod = normalizeSetAs(set_as);
            let existingHolder = null;
            if (targetMethod) {
                const methodMeta = METHOD_CATALOG[targetMethod];
                if (!methodMeta) {
                    throw new Error(`Unknown system email method key: '${targetMethod}'`);
                }
                this.validatePlaceholdersForMethod(targetMethod, cleanSubject, cleanBody);

                existingHolder = await dbHelper.get("SELECT id, name FROM email_templates WHERE set_as = ?", [targetMethod]);
                if (existingHolder && !replace) {
                    cleanupUploadedTempFiles(files);
                    return {
                        conflict: true,
                        conflictId: existingHolder.id,
                        conflictName: existingHolder.name,
                        method: targetMethod,
                        methodLabel: methodMeta.label,
                        message: `'${existingHolder.name}' is currently set as ${methodMeta.label}. Replace it? It will become None.`
                    };
                }
            }

            const id = await generateEmailTemplateId(dbHelper);
            const now = new Date().toISOString();

            await dbHelper.transaction(async (tx) => {
                if (existingHolder && replace) {
                    await tx.run("UPDATE email_templates SET set_as = NULL, updated_by = ?, updated_at = ? WHERE id = ?", [userId, now, existingHolder.id]);
                }
                await tx.run(
                    `INSERT INTO email_templates (id, name, subject, body, cc, bcc, set_as, is_default, created_by, created_at, updated_by, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
                    [id, cleanName, cleanSubject, cleanBody, cleanCc, cleanBcc, targetMethod, userId, now, userId, now]
                );

                if (files && files.length > 0) {
                    for (const f of files) {
                        const attId = generateAttachmentId();
                        await tx.run(
                            `INSERT INTO email_template_attachments (id, template_id, original_name, stored_name, mime_type, size, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?)`,
                            [attId, id, f.originalname, f.filename, f.mimetype || 'application/octet-stream', f.size || 0, now]
                        );
                    }
                }
            });

            return await this.getTemplateById(id);
        } catch (err) {
            cleanupUploadedTempFiles(files);
            throw err;
        }
    }

    async updateTemplate(id, { name, subject, body, cc = '', bcc = '', set_as, replace = false, userId = 'admin', files = [], removeAttachmentIds = [] }) {
        try {
            const existing = await dbHelper.get("SELECT * FROM email_templates WHERE id = ?", [id]);
            if (!existing) {
                throw new Error(`Email format with ID '${id}' not found.`);
            }

            const cleanName = sanitizePlainText(name || '');
            if (!cleanName || cleanName.length > 100) {
                throw new Error('Format name is required and must not exceed 100 characters.');
            }

            // Check name uniqueness if changed
            const existingName = await dbHelper.get("SELECT id FROM email_templates WHERE LOWER(name) = LOWER(?) AND id != ?", [cleanName, id]);
            if (existingName) {
                throw new Error(`Another email format named '${cleanName}' already exists.`);
            }

            const cleanSubject = sanitizePlainText(subject || '', { stripAngleBrackets: false }).replace(/[\r\n]/g, ' ').trim();
            if (!cleanSubject || cleanSubject.length > 200) {
                throw new Error('Subject is required and must not exceed 200 characters.');
            }

            const cleanBody = sanitizeEmailHtml(body || '');
            if (!cleanBody || cleanBody.replace(/<[^>]+>/g, '').trim().length === 0) {
                throw new Error('Email body content is required.');
            }

            const cleanCc = this.validateEmailList(cc);
            const cleanBcc = this.validateEmailList(bcc);

            let targetMethod = existing.set_as;
            if (set_as !== undefined) {
                targetMethod = normalizeSetAs(set_as);
            }

            let existingHolder = null;
            if (targetMethod) {
                const methodMeta = METHOD_CATALOG[targetMethod];
                if (!methodMeta) {
                    throw new Error(`Unknown system email method key: '${targetMethod}'`);
                }
                this.validatePlaceholdersForMethod(targetMethod, cleanSubject, cleanBody);

                existingHolder = await dbHelper.get("SELECT id, name FROM email_templates WHERE set_as = ? AND id != ?", [targetMethod, id]);
                if (existingHolder && !replace) {
                    cleanupUploadedTempFiles(files);
                    return {
                        conflict: true,
                        conflictId: existingHolder.id,
                        conflictName: existingHolder.name,
                        method: targetMethod,
                        methodLabel: methodMeta.label,
                        message: `'${existingHolder.name}' is currently set as ${methodMeta.label}. Replace it? It will become None.`
                    };
                }
            }

            // Parse removeAttachmentIds
            let attsToRemove = [];
            if (removeAttachmentIds) {
                if (Array.isArray(removeAttachmentIds)) {
                    attsToRemove = removeAttachmentIds;
                } else if (typeof removeAttachmentIds === 'string') {
                    try {
                        attsToRemove = JSON.parse(removeAttachmentIds);
                    } catch (e) {
                        attsToRemove = removeAttachmentIds.split(',').map(s => s.trim()).filter(Boolean);
                    }
                }
            }

            // Pre-calculate count and size: existing files minus removeAttachmentIds plus new files (E11)
            const existingAtts = await dbHelper.all("SELECT id, size, stored_name FROM email_template_attachments WHERE template_id = ?", [id]);
            const remainingAtts = (existingAtts || []).filter(a => !attsToRemove.includes(a.id));

            if (remainingAtts.length + files.length > 5) {
                throw new Error('Maximum 5 attachment files allowed per email format.');
            }

            const totalSize = remainingAtts.reduce((sum, a) => sum + (a.size || 0), 0) + files.reduce((sum, f) => sum + (f.size || 0), 0);
            if (totalSize > 15 * 1024 * 1024) {
                throw new Error('Total attachments size exceeds maximum limit of 15 MB.');
            }

            const uploadDir = config.UPLOAD_DIRS.EMAIL_ATTACHMENTS || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');

            await dbHelper.transaction(async (tx) => {
                // 1. Remove selected attachments
                if (attsToRemove.length > 0) {
                    for (const attId of attsToRemove) {
                        const attRow = await tx.get("SELECT stored_name FROM email_template_attachments WHERE id = ? AND template_id = ?", [attId, id]);
                        if (attRow) {
                            const filePath = path.join(uploadDir, path.basename(attRow.stored_name));
                            try {
                                if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                            } catch (e) {
                                console.warn('[EmailTemplateService] Failed to unlink file:', filePath, e.message);
                            }
                            await tx.run("DELETE FROM email_template_attachments WHERE id = ?", [attId]);
                        }
                    }
                }

                // 2. Add new attachment files
                const now = new Date().toISOString();
                if (files && files.length > 0) {
                    for (const f of files) {
                        const attId = generateAttachmentId();
                        await tx.run(
                            `INSERT INTO email_template_attachments (id, template_id, original_name, stored_name, mime_type, size, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?)`,
                            [attId, id, f.originalname, f.filename, f.mimetype || 'application/octet-stream', f.size || 0, now]
                        );
                    }
                }

                // 3. Release previous holder if replace
                if (existingHolder && replace) {
                    await tx.run("UPDATE email_templates SET set_as = NULL, updated_by = ?, updated_at = ? WHERE id = ?", [userId, now, existingHolder.id]);
                }

                // 4. Update template row
                await tx.run(
                    `UPDATE email_templates 
                     SET name = ?, subject = ?, body = ?, cc = ?, bcc = ?, set_as = ?, updated_by = ?, updated_at = ?
                     WHERE id = ?`,
                    [cleanName, cleanSubject, cleanBody, cleanCc, cleanBcc, targetMethod, userId, now, id]
                );
            });

            return await this.getTemplateById(id);
        } catch (err) {
            cleanupUploadedTempFiles(files);
            throw err;
        }
    }

    async deleteTemplate(id) {
        const existing = await dbHelper.get("SELECT * FROM email_templates WHERE id = ?", [id]);
        if (!existing) {
            throw new Error(`Email format with ID '${id}' not found.`);
        }

        const attachments = await dbHelper.all("SELECT stored_name FROM email_template_attachments WHERE template_id = ?", [id]);
        const uploadDir = config.UPLOAD_DIRS.EMAIL_ATTACHMENTS || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');

        // Unlink files from disk
        for (const att of (attachments || [])) {
            try {
                const filePath = path.join(uploadDir, att.stored_name);
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }
            } catch (err) {
                console.warn('[EmailTemplateService] Failed to delete attachment file on disk:', att.stored_name, err.message);
            }
        }

        await dbHelper.transaction(async (tx) => {
            await tx.run("DELETE FROM email_template_attachments WHERE template_id = ?", [id]);
            await tx.run("DELETE FROM email_templates WHERE id = ?", [id]);
        });

        return { success: true, id, name: existing.name };
    }

    async setAsMethod(id, { method = null, replace = false, userId = 'admin' }) {
        const target = await dbHelper.get("SELECT * FROM email_templates WHERE id = ?", [id]);
        if (!target) {
            throw new Error(`Email format with ID '${id}' not found.`);
        }

        const now = new Date().toISOString();
        const cleanMethod = normalizeSetAs(method);

        // Release assignment (set to None)
        if (!cleanMethod) {
            await dbHelper.run(
                "UPDATE email_templates SET set_as = NULL, updated_by = ?, updated_at = ? WHERE id = ?",
                [userId, now, id]
            );
            return { success: true, method: null, templateId: id };
        }

        const methodMeta = METHOD_CATALOG[cleanMethod];
        if (!methodMeta) {
            throw new Error(`Unknown system email method key: '${cleanMethod}'`);
        }

        // Validate template has required tokens and no forbidden tokens (E4)
        this.validatePlaceholdersForMethod(cleanMethod, target.subject, target.body);

        // Check if another format already holds this method
        const existingHolder = await dbHelper.get("SELECT id, name FROM email_templates WHERE set_as = ? AND id != ?", [cleanMethod, id]);

        if (existingHolder && !replace) {
            return {
                conflict: true,
                conflictId: existingHolder.id,
                conflictName: existingHolder.name,
                method: cleanMethod,
                methodLabel: methodMeta.label,
                message: `'${existingHolder.name}' is currently set as ${methodMeta.label}. Replace it? It will become None.`
            };
        }

        // Execute atomic swap in a single DB transaction (E5)
        await dbHelper.transaction(async (tx) => {
            if (existingHolder) {
                await tx.run("UPDATE email_templates SET set_as = NULL, updated_by = ?, updated_at = ? WHERE id = ?", [userId, now, existingHolder.id]);
            }
            await tx.run("UPDATE email_templates SET set_as = ? , updated_by = ?, updated_at = ? WHERE id = ?", [cleanMethod, userId, now, id]);
        });

        return {
            success: true,
            method: cleanMethod,
            methodLabel: methodMeta.label,
            templateId: id,
            replaced: existingHolder ? existingHolder.name : null
        };
    }

    renderTemplate(template, data = {}) {
        if (!template) {
            throw new Error('Template object required for rendering.');
        }

        let renderedSubject = String(template.subject || '');
        let renderedBody = String(template.body || '');

        // Token substitution regex: {{token}}
        const tokenRegex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

        // Subject substitution: strip CR/LF from dynamic values to eliminate CRLF header injection
        renderedSubject = renderedSubject.replace(tokenRegex, (match, token) => {
            const val = data[token] !== undefined ? data[token] : '';
            return String(val).replace(/[\r\n]/g, '').trim();
        }).replace(/[\r\n]/g, ' ').trim();

        // Body substitution: HTML-escape dynamic values to eliminate Reflected/Stored XSS
        renderedBody = renderedBody.replace(tokenRegex, (match, token) => {
            const val = data[token] !== undefined ? data[token] : '';
            return escapeHtml(String(val));
        });

        return {
            subject: renderedSubject,
            body: renderedBody
        };
    }

    async sendTestEmail(templateId, targetEmail, user = {}) {
        if (!targetEmail) {
            throw new Error('Recipient email address is required for test dispatch.');
        }

        const template = await this.getTemplateById(templateId);
        if (!template) {
            throw new Error(`Email format with ID '${templateId}' not found.`);
        }

        // Send test sends the format exactly as written with placeholders left as literal {{token}} text (D5)
        const cleanSubj = String(template.subject || '').replace(/[\r\n]/g, ' ').trim();
        const testSubject = `[TEST] ${cleanSubj}`;
        const testBody = String(template.body || '');

        // Build attachment list for nodemailer
        const uploadDir = (config.UPLOAD_DIRS && config.UPLOAD_DIRS.EMAIL_ATTACHMENTS) || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');
        const mailAttachments = [];
        for (const att of (template.attachments || [])) {
            if (att.stored_name) {
                const filePath = path.join(uploadDir, path.basename(att.stored_name));
                if (fs.existsSync(filePath)) {
                    mailAttachments.push({
                        filename: att.original_name,
                        path: filePath
                    });
                }
            }
        }

        const emailService = require('./email.service');
        const result = await emailService.sendMail({
            to: targetEmail,
            subject: testSubject,
            html: testBody,
            attachments: mailAttachments
        });

        return {
            success: result.success,
            targetEmail,
            subject: testSubject,
            reason: result.reason,
            result
        };
    }
}

module.exports = new EmailTemplateService();

