// controllers/settings.controller.js
// HTTP request handler for portal configurations

const settingsService = require('../services/settings.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class SettingsController {
    async getSettings(req, res) {
        const settings = await settingsService.getSettings();
        res.json(settings);
    }

    async updateSettings(req, res) {
        const result = await settingsService.updateSettings(req.body);
        res.json(result);
    }

    async toggleInternshipPopup(req, res) {
        const body = req.body || {};
        const rawVal = body.enabled !== undefined ? body.enabled : body.internshipPopupEnabled;
        if (rawVal === undefined || rawVal === null) {
            return res.status(400).json({ error: "Missing required boolean 'enabled' or 'internshipPopupEnabled' field" });
        }
        
        let isValid = false;
        let boolVal = false;
        if (typeof rawVal === 'boolean') {
            isValid = true;
            boolVal = rawVal;
        } else if (rawVal === 1 || rawVal === 0) {
            isValid = true;
            boolVal = rawVal === 1;
        } else if (typeof rawVal === 'string' && (rawVal.toLowerCase() === 'true' || rawVal.toLowerCase() === 'false' || rawVal === '1' || rawVal === '0')) {
            isValid = true;
            boolVal = rawVal.toLowerCase() === 'true' || rawVal === '1';
        }

        if (!isValid) {
            return res.status(400).json({ error: "Invalid value: field must be a boolean (true/false or 1/0)" });
        }

        const result = await settingsService.updateSettings({ internshipPopupEnabled: boolVal ? 1 : 0 });
        return res.json({
            success: true,
            message: `Internship pop-up setting updated to ${boolVal ? 'ON' : 'OFF'}`,
            internshipPopupEnabled: boolVal ? 1 : 0
        });
    }
}

module.exports = new SettingsController();
