// controllers/attendance.controller.js
// HTTP controller for intern attendance check-in, check-out, history, and metrics

const attendanceService = require('../services/attendance.service');
const { sendSuccess, sendError, badRequest } = require('../utils/response.util');

class AttendanceController {
    async checkIn(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.body.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        try {
            const result = await attendanceService.checkIn(applicationId);
            return sendSuccess(res, {
                message: 'Check-in successful',
                attendance: result
            }, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async checkOut(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.body.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        try {
            const result = await attendanceService.checkOut(applicationId);
            return sendSuccess(res, {
                message: 'Check-out successful',
                attendance: result
            }, 200);
        } catch (err) {
            return sendError(res, err.message, 400);
        }
    }

    async getMyAttendance(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.query.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        const { month, year } = req.query;
        const records = await attendanceService.getAttendanceByIntern(applicationId, month, year);
        return sendSuccess(res, records, 200);
    }

    async getAttendanceSummary(req, res) {
        const applicationId = (req.user && req.user.applicationId) || req.query.applicationId;
        if (!applicationId) return badRequest(res, 'Application ID required.');

        const summary = await attendanceService.getAttendanceSummary(applicationId);
        return sendSuccess(res, summary, 200);
    }
}

module.exports = new AttendanceController();

