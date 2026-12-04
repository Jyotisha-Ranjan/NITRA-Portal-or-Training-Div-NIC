// services/email.service.js
// SMTP email service handling dynamic notification emails for interns, mentors, certificates, demos, and password reset OTPs.
// Contains NO fake, default or sample data. Credentials are never written, logged, or returned.

const fs = require('fs');
const path = require('path');
let nodemailer = null;
try {
    nodemailer = require('nodemailer');
} catch (e) {
    // Nodemailer not installed in lightweight mode; fallback handling enabled
}
const config = require('../config/app.config');

// Standard timeouts to prevent hanging sockets or stalled requests
const SMTP_TIMEOUTS = {
    connectionTimeout: 10000, // 10 seconds
    greetingTimeout: 5000,    // 5 seconds
    socketTimeout: 15000      // 15 seconds
};

class EmailService {
    constructor() {
        this.transporter = null;
        this.isConfigured = false;
        this.hasWarnedPasswordLength = false;
        this.initTransporter();
    }

    initTransporter() {
        const smtp = config.SMTP || {};
        const username = String(smtp.USERNAME || '').trim();
        const rawPassword = String(smtp.PASSWORD || '');
        const cleanPassword = rawPassword.replace(/\s+/g, '');

        if (username && cleanPassword) {
            this.isConfigured = true;

            // Password normalisation and length check: log single warning without leaking value or length (S4)
            if (cleanPassword.length !== 16 && !this.hasWarnedPasswordLength) {
                console.warn('[Email Warning] the password length looks wrong');
                this.hasWarnedPasswordLength = true;
            }

            if (nodemailer) {
                const port = parseInt(smtp.PORT, 10) || 587;
                this.transporter = nodemailer.createTransport({
                    host: smtp.SERVER || 'smtp.gmail.com',
                    port,
                    secure: port === 465,
                    requireTLS: port === 587,
                    auth: {
                        user: username,
                        pass: cleanPassword
                    },
                    connectionTimeout: SMTP_TIMEOUTS.connectionTimeout,
                    greetingTimeout: SMTP_TIMEOUTS.greetingTimeout,
                    socketTimeout: SMTP_TIMEOUTS.socketTimeout
                });
                console.log('[Email] Transporter initialized for configured SMTP server');
            }
        } else {
            this.isConfigured = false;
            this.transporter = null;
            console.warn('[Email] SMTP credentials not configured. Emails will not be sent.');
        }
    }

    async sendMail({ to, subject, html, text, cc, bcc, attachments }) {
        if (!to) return { success: false, reason: 'Recipient email required', error: 'Recipient email required' };

        // Header injection protection: reject CR or LF in any header field (M4)
        const hasCRLF = str => /[\r\n]/.test(String(str || ''));
        if (hasCRLF(to) || hasCRLF(subject) || hasCRLF(cc) || hasCRLF(bcc)) {
            console.error('[Email Security] Header injection rejected: carriage return or newline in mail header field');
            return {
                success: false,
                reason: 'Header injection rejected: carriage return or newline in mail header field',
                error: 'Header injection rejected: carriage return or newline in mail header field'
            };
        }

        const smtp = config.SMTP || {};
        const username = String(smtp.USERNAME || '').trim();
        const cleanPassword = String(smtp.PASSWORD || '').replace(/\s+/g, '');
        const configured = Boolean(username && cleanPassword);

        // When SMTP is not configured, non-blocking no-op returning exact reason (S5)
        if (!configured && !this.transporter) {
            return { success: false, reason: 'SMTP not configured', error: 'SMTP not configured' };
        }

        try {
            const mailOptions = {
                from: `"${config.PORTAL_NAME || 'NITRA Portal - NIC'}" <${username || 'noreply@nic.in'}>`,
                to,
                subject,
                text: text || (html ? html.replace(/<[^>]*>?/gm, '') : ''),
                html: html || text,
                cc,
                bcc,
                attachments
            };

            if (!this.transporter) {
                return { success: false, reason: 'SMTP not configured', error: 'SMTP not configured' };
            }

            const info = await this.transporter.sendMail(mailOptions);
            console.log(`[Email Sent] MessageId: ${info.messageId}`);
            return { success: true, messageId: info.messageId };
        } catch (err) {
            // Server-side log without credentials or personal data (M5, S8)
            console.error('[Email Failed] SMTP dispatch error');
            return { success: false, reason: 'SMTP dispatch failed', error: 'SMTP dispatch failed' };
        }
    }

    async sendByMethod(methodKey, to, payload = {}) {
        try {
            // 1. Validate to (non-empty, no CR/LF)
            if (!to || typeof to !== 'string' || !to.trim()) {
                return { success: false, reason: 'Recipient email required', error: 'Recipient email required' };
            }
            if (/[\r\n]/.test(to)) {
                console.error('[Email Security] Header injection rejected: carriage return or newline in recipient email');
                return {
                    success: false,
                    reason: 'Header injection rejected: carriage return or newline in mail header field',
                    error: 'Header injection rejected: carriage return or newline in mail header field'
                };
            }

            // Normalise method key aliases
            const keyMap = {
                'internOtp': 'intern_otp',
                'internOTP': 'intern_otp',
                'staffOtp': 'staff_otp',
                'staffOTP': 'staff_otp',
                'internApproved': 'intern_approved',
                'internAssigned': 'intern_assigned',
                'internCertificate': 'intern_certificate',
                'productApproved': 'product_approved',
                'passwordChanged': 'password_changed',
                'extendInternshipIntern': 'internship_extended_intern',
                'extendInternshipMentor': 'internship_extended_mentor'
            };
            const resolvedKey = keyMap[methodKey] || methodKey;

            // 2. Check SMTP is configured
            const smtp = config.SMTP || {};
            const username = String(smtp.USERNAME || '').trim();
            const cleanPassword = String(smtp.PASSWORD || '').replace(/\s+/g, '');
            const configured = Boolean(username && cleanPassword);
            if (!configured && !this.transporter) {
                return { success: false, reason: 'SMTP not configured', error: 'SMTP not configured' };
            }

            // 3. Look up the template by method
            const emailTemplateService = require('./emailTemplate.service');
            const template = await emailTemplateService.getTemplateByMethod(resolvedKey);
            if (!template) {
                console.log(`[Email] No mail format set for method: ${resolvedKey}`);
                return { success: false, reason: `No mail format set for ${resolvedKey}`, error: `No mail format set for ${resolvedKey}` };
            }

            // 4. Check every required token has a non-empty value in the payload
            const { METHOD_CATALOG } = require('../config/emailCatalog');
            const methodMeta = METHOD_CATALOG[resolvedKey];
            if (methodMeta && Array.isArray(methodMeta.requiredPlaceholders)) {
                for (const reqToken of methodMeta.requiredPlaceholders) {
                    const tokenKey = reqToken.replace(/[{}]/g, '').trim();
                    const val = payload[tokenKey];
                    if (val === undefined || val === null || String(val).trim() === '') {
                        console.error(`[Email Aborted] Missing required token '${reqToken}' for method '${resolvedKey}'`);
                        return {
                            success: false,
                            reason: `Missing required token '${reqToken}' in payload for method '${resolvedKey}'`,
                            error: `Missing required token '${reqToken}' in payload for method '${resolvedKey}'`
                        };
                    }
                }
            }

            // 5. Render
            const { subject, body } = emailTemplateService.renderTemplate(template, payload);

            // 6. Run the CR/LF check on the final resolved values: rendered subject, Cc and Bcc
            const hasCRLF = str => /[\r\n]/.test(String(str || ''));
            if (hasCRLF(subject) || hasCRLF(template.cc) || hasCRLF(template.bcc)) {
                console.error('[Email Security] Header injection rejected: carriage return or newline in resolved headers');
                return {
                    success: false,
                    reason: 'Header injection rejected: carriage return or newline in mail header field',
                    error: 'Header injection rejected: carriage return or newline in mail header field'
                };
            }

            // 7. Check attachments on disk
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
                    } else {
                        console.warn(`[Email Warning] Attachment file not found on disk: ${att.original_name}`);
                    }
                }
            }

            // 8. Send
            return await this.sendMail({
                to,
                subject,
                html: body,
                cc: template.cc || undefined,
                bcc: template.bcc || undefined,
                attachments: mailAttachments
            });
        } catch (err) {
            console.error(`[Email Dispatch Error] Method failed:`, err.message);
            return { success: false, reason: err.message, error: err.message };
        }
    }

    async internApproved(to, payload) {
        return this.sendByMethod('intern_approved', to, payload);
    }

    async internAssigned(to, payload) {
        return this.sendByMethod('intern_assigned', to, payload);
    }

    async internCertificate(to, payload) {
        return this.sendByMethod('intern_certificate', to, payload);
    }

    async productApproved(to, payload) {
        return this.sendByMethod('product_approved', to, payload);
    }

    async internOtp(to, payload) {
        return this.sendByMethod('intern_otp', to, payload);
    }

    async internOTP(to, payload) {
        return this.sendByMethod('intern_otp', to, payload);
    }

    async extendInternship(to, payload = {}) {
        const methodKey = payload.recipientType === 'mentor' ? 'internship_extended_mentor' : 'internship_extended_intern';
        return this.sendByMethod(methodKey, to, payload);
    }

    async internshipExtendedIntern(to, payload) {
        return this.sendByMethod('internship_extended_intern', to, payload);
    }

    async internshipExtendedMentor(to, payload) {
        return this.sendByMethod('internship_extended_mentor', to, payload);
    }

    async staffOtp(to, payload) {
        return this.sendByMethod('staff_otp', to, payload);
    }

    async passwordChanged(to, payload) {
        return this.sendByMethod('password_changed', to, payload);
    }
}

module.exports = new EmailService();
