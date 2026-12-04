// controllers/livestream.controller.js
// HTTP request handler for live streaming configurations (multi-video list support)

const livestreamService = require('../services/livestream.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class LivestreamController {
    async getAll(req, res) {
        const data = await livestreamService.getAll();
        res.json(data);
    }

    async getById(req, res) {
        const data = await livestreamService.getById(req.params.id);
        if (!data) return sendError(res, 'Livestream not found', 404);
        res.json(data);
    }

    async create(req, res) {
        const result = await livestreamService.create(req.body);
        res.json(result);
    }

    async update(req, res) {
        try {
            const id = req.params.id || req.body.id;
            const result = await livestreamService.update(id, req.body);
            res.json(result);
        } catch (err) {
            return sendError(res, err.message, err.status || 400);
        }
    }

    async delete(req, res) {
        try {
            const id = req.params.id || req.body.id;
            const result = await livestreamService.delete(id);
            res.json(result);
        } catch (err) {
            return sendError(res, err.message, err.status || 400);
        }
    }

    // Compatibility endpoints
    async getLivestream(req, res) {
        const data = await livestreamService.getAll();
        res.json(data);
    }

    async updateLivestream(req, res) {
        const result = await livestreamService.updateLivestream(req.body);
        res.json(result);
    }

    // Live chat comment endpoints
    async getComments(req, res) {
        const url = req.query.url || req.body.url;
        if (!url) {
            return sendError(res, 'Livestream URL is required', 400);
        }
        const data = await livestreamService.getComments(url);
        res.json(data);
    }

    async addComment(req, res) {
        const url = req.body.url || req.query.url;
        if (!url) {
            return sendError(res, 'Livestream URL is required', 400);
        }
        const message = req.body.message;
        if (!message || !message.trim()) {
            return sendError(res, 'Message cannot be empty', 400);
        }
        const userName = req.body.userName || (req.user && req.user.name) || 'User';
        const isModerator = req.body.isModerator !== undefined ? Boolean(req.body.isModerator) : Boolean(req.user && req.user.role === 'admin');
        const result = await livestreamService.addComment(url, {
            userName,
            message,
            isModerator
        });
        res.json(result);
    }
}

module.exports = new LivestreamController();
