// controllers/admin.controller.js
// Controller for admin operations including mentor bulk import/export

const mentorService = require('../services/mentor.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class AdminController {
    async bulkImportMentors(req, res) {
        let fileBuffer = null;
        let rows = null;

        if (req.file) {
            fileBuffer = req.file.buffer;
        } else if (req.body && (req.body.rows || req.body.mentors)) {
            rows = req.body.rows || req.body.mentors;
        }

        const result = await mentorService.bulkImportMentors(fileBuffer, rows);
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async addMentor(req, res) {
        const { name, mentorName, mentor_name, empCode, emp_code, code, designation, role, email, status } = req.body || {};
        const cleanName = name || mentorName || mentor_name;
        const cleanCode = empCode || emp_code || code;
        const result = await mentorService.addMentor({
            name: cleanName,
            empCode: cleanCode,
            role: role || 'NIC Officer',
            email: email || null,
            status: status || 'ACTIVE'
        });
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async updateMentor(req, res) {
        const { id } = req.params;
        const { name, mentorName, mentor_name, empCode, emp_code, code, role, email, status } = req.body || {};
        const cleanName = name || mentorName || mentor_name;
        const cleanCode = empCode || emp_code || code;
        const result = await mentorService.updateMentor(id, {
            name: cleanName,
            empCode: cleanCode,
            role: role || 'mentor',
            email: email !== undefined ? email : null,
            status: status || 'ACTIVE'
        });
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async deleteMentor(req, res) {
        const { id } = req.params;
        const result = await mentorService.deleteMentor(id);
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async resetMentorPassword(req, res) {
        const { id } = req.params;
        const result = await mentorService.resetMentorPassword(id);
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async getMentorReviews(req, res) {
        const reviews = await mentorService.getPendingReviews();
        return sendSuccess(res, { reviews }, 200);
    }

    async resolveMentorReview(req, res) {
        const { id } = req.params;
        const { newEmpCode, name, designation } = req.body || {};
        const result = await mentorService.resolveReview(id, newEmpCode, name, designation);
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async deleteMentorReview(req, res) {
        const { id } = req.params;
        const result = await mentorService.deleteReview(id);
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }

    async clearExactDuplicateReviews(req, res) {
        const result = await mentorService.clearExactDuplicates();
        if (!result.success) {
            return sendError(res, result.error, result.status || 400);
        }
        return sendSuccess(res, result, 200);
    }
}

module.exports = new AdminController();
