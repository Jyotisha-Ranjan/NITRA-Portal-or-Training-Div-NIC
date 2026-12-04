// controllers/registrationField.controller.js
// Admin controller for Registration Form Fields configuration

const registrationFieldService = require('../services/registrationField.service');
const { sendSuccess, sendError, badRequest, notFound } = require('../utils/response.util');

class RegistrationFieldController {
    async listFields(req, res) {
        try {
            const isAdmin = !!(req.user && req.user.role === 'admin');
            const fields = await registrationFieldService.getFields(isAdmin);
            return sendSuccess(res, { fields });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async getField(req, res) {
        try {
            const { id } = req.params;
            const field = await registrationFieldService.getFieldById(id);
            if (!field) {
                return notFound(res, `Registration field with ID '${id}' not found.`);
            }
            return sendSuccess(res, { field });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async createField(req, res) {
        try {
            const field = await registrationFieldService.createField(req.body || {});
            return sendSuccess(res, { message: 'Registration field created successfully.', field }, 201);
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            return sendError(res, err.message);
        }
    }

    async updateField(req, res) {
        try {
            const { id } = req.params;
            const field = await registrationFieldService.updateField(id, req.body || {});
            return sendSuccess(res, { message: 'Registration field updated successfully.', field });
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            if (err.statusCode === 404) return notFound(res, err.message);
            return sendError(res, err.message);
        }
    }

    async deleteField(req, res) {
        try {
            const { id } = req.params;
            const result = await registrationFieldService.deleteField(id);
            return sendSuccess(res, result);
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            if (err.statusCode === 404) return notFound(res, err.message);
            return sendError(res, err.message);
        }
    }

    async reorderFields(req, res) {
        try {
            const { orderedIds } = req.body || {};
            const fields = await registrationFieldService.reorderFields(orderedIds);
            return sendSuccess(res, { message: 'Fields reordered successfully.', fields });
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            return sendError(res, err.message);
        }
    }
}

module.exports = new RegistrationFieldController();

