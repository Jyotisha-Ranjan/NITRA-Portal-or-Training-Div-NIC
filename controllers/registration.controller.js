// controllers/registration.controller.js
// Controller for public programme registrations and admin registrations list/export

const registrationService = require('../services/registration.service');
const { sendSuccess, sendError, badRequest, notFound } = require('../utils/response.util');

class RegistrationController {
    async register(req, res) {
        try {
            const { type, id } = req.params;
            const result = await registrationService.register(type, id, req.body || {}, req.ip);
            return sendSuccess(res, result, 201);
        } catch (err) {
            const status = err.statusCode || 500;
            if (status === 400) return badRequest(res, err.message);
            if (status === 404) return notFound(res, err.message);
            if (status === 403 || status === 409) {
                return res.status(status).json({ success: false, error: err.message });
            }
            return sendError(res, err.message, status);
        }
    }

    async getRegistrations(req, res) {
        try {
            const { type, id } = req.params;
            const { page, limit, q } = req.query;
            const result = await registrationService.getRegistrations(type, id, { page, limit, q });
            return sendSuccess(res, result);
        } catch (err) {
            const status = err.statusCode || 500;
            if (status === 404) return notFound(res, err.message);
            return sendError(res, err.message, status);
        }
    }
}

module.exports = new RegistrationController();

