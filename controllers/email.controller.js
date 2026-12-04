// controllers/email.controller.js
// Admin and programmatic controller for SMTP test emails and notification dispatches

const emailService = require('../services/email.service');
const db = require('../config/database');
const { sendSuccess, sendError, badRequest } = require('../utils/response.util');

class EmailController {
    async testEmail(req, res) {
        let targetEmail = (req.user && req.user.email) ? req.user.email : '';
        if (!targetEmail && req.body && req.body.to) {
            targetEmail = String(req.body.to).trim();
        }
        if (!targetEmail) {
            return badRequest(res, 'Administrator email address is required.');
        }

        const result = await emailService.sendMail({
            to: targetEmail,
            subject: 'NITRA Portal — SMTP Test Verification',
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px;">
                    <h3>NITRA SMTP Configuration Verified</h3>
                    <p>This is a test notification confirming that the NITRA email subsystem is connected and configured successfully.</p>
                    <p>Timestamp: ${new Date().toISOString()}</p>
                </div>
            `
        });

        if (!result.success) {
            if (result.reason === 'SMTP not configured') {
                return sendSuccess(res, {
                    message: 'SMTP is not configured in config/app.config.js. Test email was not sent.',
                    configured: false,
                    recipient: targetEmail,
                    reason: 'SMTP not configured'
                });
            }
            return sendError(res, 'Failed to dispatch test email. Please check server logs and SMTP configuration.', 500);
        }

        return sendSuccess(res, {
            message: 'Test email dispatched successfully.',
            configured: true,
            recipient: targetEmail
        });
    }

    async extendInternship(req, res) {
        const { recipientEmail, internName, applicationId, prevEndDate, newEndDate, newDuration, reason, mentorName, division } = req.body || {};
        if (!applicationId) {
            return badRequest(res, 'applicationId is required.');
        }

        // Validate application exists in database (E9)
        const app = await db.get("SELECT * FROM applications WHERE id = ?", [applicationId]);
        if (!app) {
            return badRequest(res, `Application with ID '${applicationId}' not found.`);
        }

        // Look up assigned mentor from database
        let mentorUser = null;
        if (app.mentorId) {
            mentorUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [app.mentorId, app.mentorId]);
        }

        const internEmail = app.email ? String(app.email).trim().toLowerCase() : '';
        const mentorEmail = (mentorUser && mentorUser.email) ? String(mentorUser.email).trim().toLowerCase() : '';

        // Validate or derive recipient against database record (never trust client blindly)
        let finalRecipient = '';
        let recipientType = 'intern';

        if (recipientEmail) {
            const inputRecipient = String(recipientEmail).trim().toLowerCase();
            const matchesIntern = internEmail && inputRecipient === internEmail;
            const matchesMentor = mentorEmail && inputRecipient === mentorEmail;

            if (!matchesIntern && !matchesMentor) {
                return badRequest(res, 'recipientEmail must match either the registered applicant email or the assigned mentor email.');
            }

            if (matchesMentor) {
                finalRecipient = mentorUser.email;
                recipientType = 'mentor';
            } else {
                finalRecipient = app.email;
                recipientType = 'intern';
            }
        } else {
            // Default derived recipient is intern
            finalRecipient = app.email;
            recipientType = 'intern';
        }

        if (!finalRecipient) {
            return badRequest(res, 'No recipient email configured for this application record.');
        }

        const result = await emailService.extendInternship(finalRecipient, {
            internName: internName || app.name,
            applicationId,
            prevEndDate: prevEndDate || app.endDate,
            newEndDate,
            newDuration: newDuration || app.duration,
            reason,
            mentorName: mentorName || (mentorUser ? mentorUser.name : (app.assigned_mentor || 'Assigned Mentor')),
            division: division || app.location || 'NITRA Training Division',
            recipientType
        });

        return sendSuccess(res, {
            message: 'Extension notification dispatched',
            recipient: finalRecipient,
            recipientType,
            result
        });
    }
}

module.exports = new EmailController();

