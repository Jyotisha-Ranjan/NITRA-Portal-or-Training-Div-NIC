// controllers/leave.controller.js
// HTTP controller for intern leave applications, mentor resolution, and cancellation

const leaveService = require('../services/leave.service');
const { sendSuccess, sendError, badRequest } = require('../utils/response.util');

class LeaveController {
    async applyLeave(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.body.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        const { start_date, end_date, reason, leave_type } = req.body || {};
        try {
            const leave = await leaveService.applyLeave(applicationId, {
                start_date,
                end_date,
                reason,
                leave_type
            });
            return sendSuccess(res, {
                message: 'Leave application submitted successfully for mentor review.',
                leave
            }, 201);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async getMyLeaves(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.query.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        const leaves = await leaveService.getLeavesByIntern(applicationId);
        return sendSuccess(res, leaves, 200);
    }

    async cancelLeave(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.body.applicationId;
        const { id } = req.params;
        if (!id || !applicationId) return badRequest(res, 'Leave ID and Application ID required.');

        try {
            const result = await leaveService.cancelLeave(id, applicationId);
            return sendSuccess(res, result, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async getPendingLeaves(req, res) {
        const user = req.user;
        const mentorEmpCode = (user && user.role !== 'admin') 
            ? (user.emp_code || user.username) 
            : null;

        const { status } = req.query;
        const leaves = await leaveService.getLeavesByMentor(mentorEmpCode, status || 'pending');
        return sendSuccess(res, leaves, 200);
    }

    async approveLeave(req, res) {
        const { id } = req.params;
        const { remarks } = req.body || {};
        try {
            const result = await leaveService.approveLeave(id, req.user, remarks);
            return sendSuccess(res, {
                message: 'Leave approved successfully. Internship tenure extended.',
                leave: result
            }, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async rejectLeave(req, res) {
        const { id } = req.params;
        const { remarks } = req.body || {};
        try {
            const result = await leaveService.rejectLeave(id, req.user, remarks);
            return sendSuccess(res, {
                message: 'Leave rejected.',
                leave: result
            }, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }
}

module.exports = new LeaveController();

