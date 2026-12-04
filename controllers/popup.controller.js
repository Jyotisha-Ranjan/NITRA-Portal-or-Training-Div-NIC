// controllers/popup.controller.js
// HTTP controller for Welcome Pop-ups (public showcase & admin management)

const popupService = require('../services/popup.service');
const { sendSuccess, sendError, badRequest, notFound } = require('../utils/response.util');

class PopupController {
    async getPublicPopups(req, res) {
        try {
            const popups = await popupService.getPublicPopups();
            return sendSuccess(res, { popups });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async getAllPopups(req, res) {
        try {
            const popups = await popupService.getAllPopups();
            return sendSuccess(res, { popups });
        } catch (err) {
            return sendError(res, err.message);
        }
    }

    async createPopup(req, res) {
        try {
            const popup = await popupService.createPopup(req.body || {});
            return sendSuccess(res, { message: 'Welcome pop-up created successfully.', popup }, 201);
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            return sendError(res, err.message);
        }
    }

    async updatePopup(req, res) {
        try {
            const { id } = req.params;
            const popup = await popupService.updatePopup(id, req.body || {});
            return sendSuccess(res, { message: 'Welcome pop-up updated successfully.', popup });
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            if (err.statusCode === 404) return notFound(res, err.message);
            return sendError(res, err.message);
        }
    }

    async togglePopup(req, res) {
        try {
            const { id } = req.params;
            const body = req.body || {};
            const enabled = body.isActive !== undefined ? body.isActive : body.enabled;
            const popup = await popupService.togglePopup(id, enabled);
            return sendSuccess(res, { message: 'Welcome pop-up status updated.', popup });
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            if (err.statusCode === 404) return notFound(res, err.message);
            return sendError(res, err.message);
        }
    }

    async deletePopup(req, res) {
        try {
            const { id } = req.params;
            const result = await popupService.deletePopup(id);
            return sendSuccess(res, result);
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            if (err.statusCode === 404) return notFound(res, err.message);
            return sendError(res, err.message);
        }
    }

    async reorderPopups(req, res) {
        try {
            const { orderedIds } = req.body || {};
            const popups = await popupService.reorderPopups(orderedIds);
            return sendSuccess(res, { message: 'Pop-ups reordered successfully.', popups });
        } catch (err) {
            if (err.statusCode === 400) return badRequest(res, err.message);
            return sendError(res, err.message);
        }
    }
}

module.exports = new PopupController();
