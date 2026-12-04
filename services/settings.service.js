// services/settings.service.js
// Portal administrative configurations logic

const db = require('../config/database');

class SettingsService {
    async getSettings() {
        let row = await db.get("SELECT * FROM settings WHERE id = 1");
        if (!row) {
            row = { id: 1, digitalIndiaUrl: 'https://intern.meity.gov.in/login', livestreamActive: 0, internshipRegistrationOpen: 1, internshipPopupEnabled: 1 };
            await db.run("INSERT OR REPLACE INTO settings (id, digitalIndiaUrl, livestreamActive, internshipRegistrationOpen, internshipPopupEnabled) VALUES (1, ?, 0, 1, 1)", [row.digitalIndiaUrl]);
        }
        if (row.internshipRegistrationOpen === undefined || row.internshipRegistrationOpen === null) {
            row.internshipRegistrationOpen = 1;
        }
        if (row.internshipPopupEnabled === undefined || row.internshipPopupEnabled === null) {
            row.internshipPopupEnabled = 1;
        }
        return row;
    }

    async updateSettings(payload) {
        const digiUrl = typeof payload === 'string' ? payload : (payload && payload.digitalIndiaUrl);
        const internOpen = (payload && payload.internshipRegistrationOpen !== undefined)
            ? (payload.internshipRegistrationOpen ? 1 : 0)
            : undefined;
        const popupEnabled = (payload && payload.internshipPopupEnabled !== undefined)
            ? (payload.internshipPopupEnabled === true || payload.internshipPopupEnabled === 1 || payload.internshipPopupEnabled === '1' || payload.internshipPopupEnabled === 'true' ? 1 : 0)
            : ((payload && payload.enabled !== undefined)
                ? (payload.enabled === true || payload.enabled === 1 || payload.enabled === '1' || payload.enabled === 'true' ? 1 : 0)
                : undefined);

        const existing = await this.getSettings();
        const finalUrl = digiUrl !== undefined ? digiUrl : existing.digitalIndiaUrl;
        const finalIntern = internOpen !== undefined ? internOpen : (existing.internshipRegistrationOpen !== undefined ? existing.internshipRegistrationOpen : 1);
        const finalPopup = popupEnabled !== undefined ? popupEnabled : (existing.internshipPopupEnabled !== undefined ? existing.internshipPopupEnabled : 1);

        const runRes = await db.run("UPDATE settings SET digitalIndiaUrl = ?, internshipRegistrationOpen = ?, internshipPopupEnabled = ? WHERE id = 1", [finalUrl, finalIntern, finalPopup]);
        if (!runRes || runRes.changes === 0) {
            const err = new Error('Settings update failed: record not modified');
            err.status = 500;
            throw err;
        }
        const updated = await this.getSettings();
        return { success: true, settings: updated, internshipPopupEnabled: finalPopup };
    }
}

module.exports = new SettingsService();
