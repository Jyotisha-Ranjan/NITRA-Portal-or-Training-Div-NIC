// controllers/masterData.controller.js
// HTTP request handler for master data management

const masterDataService = require('../services/masterData.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class MasterDataController {
    async getAll(req, res) {
        const data = await masterDataService.getAll();
        res.json(data);
    }

    async addItem(req, res) {
        const { type, ...data } = req.body || {};
        let payload;
        if (data.question !== undefined || data.answer !== undefined) {
            payload = data;
        } else if (Object.keys(data).length === 1 && data.name !== undefined) {
            payload = data.name;
        } else if (Object.keys(data).length > 0) {
            payload = data;
        } else {
            payload = data.name || '';
        }
        const result = await masterDataService.addItem(type, payload);
        res.json(result);
    }

    async toggleItem(req, res) {
        const { type, id, active } = req.body || {};
        const result = await masterDataService.toggleItem(type, id, active);
        if (result.notFound) {
            return sendError(res, 'Item not found', 404);
        }
        res.json(result);
    }

    async editItem(req, res) {
        const { type, id, ...data } = req.body || {};
        let payload;
        if (data.question !== undefined || data.answer !== undefined) {
            payload = data;
        } else if (Object.keys(data).length === 1 && data.name !== undefined) {
            payload = data.name;
        } else if (Object.keys(data).length > 0) {
            payload = data;
        } else {
            payload = data.name || '';
        }
        const result = await masterDataService.editItem(type, id, payload);
        if (result.notFound) {
            return sendError(res, 'Item not found', 404);
        }
        res.json(result);
    }

    async deleteItem(req, res) {
        const { type, id } = req.body || {};
        const result = await masterDataService.deleteItem(type, id);
        if (result && result.notFound) {
            return sendError(res, 'Item not found', 404);
        }
        res.json(result);
    }

    async updateContactInfo(req, res) {
        const result = await masterDataService.updateContactInfo(req.body);
        res.json(result);
    }

    async saveAll(req, res) {
        const result = await masterDataService.saveAll(req.body);
        res.json(result);
    }
}

module.exports = new MasterDataController();
