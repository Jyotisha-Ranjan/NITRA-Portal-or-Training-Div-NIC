// controllers/feedback.controller.js
// HTTP request handler for public feedback desk and CMS moderation

const feedbackService = require('../services/feedback.service');

class FeedbackController {
    async getAll(req, res) {
        const includeAll = req.query.all === 'true' || req.query.admin === 'true';
        const feedback = await feedbackService.getAll(includeAll);
        res.json(feedback);
    }

    async create(req, res) {
        try {
            const result = await feedbackService.createFeedback(req.body);
            res.json(result);
        } catch (err) {
            res.status(400).json({ success: false, message: err.message });
        }
    }

    async toggleStatus(req, res) {
        try {
            const id = req.params.id || req.body.id;
            const isVisible = req.body.is_visible !== undefined ? req.body.is_visible : (req.body.status === 'approved');
            const result = await feedbackService.toggleStatus(id, isVisible);
            res.json(result);
        } catch (err) {
            res.status(err.status || 400).json({ success: false, message: err.message });
        }
    }

    async delete(req, res) {
        try {
            const id = req.params.id || req.body.id;
            const result = await feedbackService.deleteFeedback(id);
            res.json(result);
        } catch (err) {
            res.status(err.status || 400).json({ success: false, message: err.message });
        }
    }
}

module.exports = new FeedbackController();
