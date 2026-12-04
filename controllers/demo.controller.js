// controllers/demo.controller.js
// HTTP request handler for Propose Product Presentation proposals

const demoService = require('../services/demo.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class DemoController {
    async getAll(req, res) {
        const list = await demoService.getAll();
        res.json(list);
    }

    async getById(req, res) {
        const item = await demoService.getById(req.params.id);
        if (!item) {
            return sendError(res, 'Proposal not found', 404);
        }
        res.json(item);
    }

    async create(req, res) {
        const demoData = { ...req.body };
        if (req.file) {
            demoData.document = req.file.filename;
        }
        const id = await demoService.createDemo(demoData);
        res.json({ success: true, id });
    }

    async update(req, res) {
        const demoData = { ...req.body };
        if (req.file) {
            demoData.document = req.file.filename;
        }
        const result = await demoService.updateDemo(req.params.id, demoData);
        if (!result) {
            return sendError(res, 'Proposal not found', 404);
        }
        res.json(result);
    }

    async updateStatus(req, res) {
        const { status, remark, remarks, venue, meetingLink, minutes, officers } = req.body;
        if (!status) {
            return sendError(res, 'Status is required', 400);
        }
        const remarkVal = remark !== undefined ? remark : remarks;
        const result = await demoService.updateStatus(req.params.id, { status, remark: remarkVal, remarks: remarkVal, venue, meetingLink, minutes, officers });
        if (!result) {
            return sendError(res, 'Proposal not found', 404);
        }
        if (result.success === false) {
            return res.status(400).json(result);
        }
        res.json(result);
    }

    async delete(req, res) {
        const result = await demoService.deleteDemo(req.params.id);
        res.json(result);
    }
}

module.exports = new DemoController();
