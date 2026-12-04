// services/notification.service.js
// Ticker announcements and alert notifications logic

const db = require('../config/database');
const { generateNotificationId } = require('../utils/idGenerator.util');

class NotificationService {
    async getAll() {
        return await db.all("SELECT * FROM notifications ORDER BY date DESC");
    }

    async createNotification(text, type = 'info') {
        const id = generateNotificationId();
        const date = new Date().toISOString().split('T')[0];
        await db.run("INSERT INTO notifications VALUES (?, ?, ?, ?)", [id, text, date, type]);
        return { success: true, id };
    }

    async deleteNotification(id) {
        const res = await db.run("DELETE FROM notifications WHERE id = ?", [id]);
        if (!res || res.changes === 0) {
            const err = new Error('Notification not found');
            err.status = 404;
            throw err;
        }
        return { success: true, id, changes: res.changes };
    }
}

module.exports = new NotificationService();
