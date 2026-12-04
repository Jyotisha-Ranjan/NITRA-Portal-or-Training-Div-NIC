// controllers/notification.controller.js
// HTTP request handler for announcement ticker alerts

const notificationService = require('../services/notification.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class NotificationController {
    async getAll(req, res) {
        const notifs = await notificationService.getAll();
        res.json(notifs);
    }

    async create(req, res) {
        const { text, type } = req.body;
        const result = await notificationService.createNotification(text, type);
        res.json(result);
    }

    async delete(req, res) {
        try {
            const result = await notificationService.deleteNotification(req.params.id);
            res.json(result);
        } catch (err) {
            return sendError(res, err.message, err.status || 400);
        }
    }
}

module.exports = new NotificationController();
