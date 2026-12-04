// services/feedback.service.js
// Public feedback desk operations & CMS moderation

const db = require('../config/database');

function maskFeedbackEmail(email) {
    if (!email || typeof email !== 'string') return '';
    const atIndex = email.indexOf('@');
    if (atIndex === -1) return email;
    const local = email.slice(0, atIndex);
    const domain = email.slice(atIndex);
    if (local.length <= 3) {
        return local.slice(0, 1) + '*'.repeat(Math.max(1, local.length - 1)) + domain;
    }
    return local.slice(0, 3) + '*'.repeat(local.length - 3) + domain;
}

class FeedbackService {
    maskFeedbackEmail(email) {
        return maskFeedbackEmail(email);
    }

    async getAll(includeAll = false) {
        if (includeAll) {
            return await db.all("SELECT * FROM feedback ORDER BY id DESC");
        }
        const rows = await db.all("SELECT * FROM feedback WHERE is_visible = 1 OR status = 'approved' ORDER BY date DESC, id DESC");
        return rows.map(r => ({
            ...r,
            email: maskFeedbackEmail(r.email)
        }));
    }

    async createFeedback(f) {
        if (!f.name || !f.email || !f.category || !f.rating) {
            throw new Error("Name, email, category, and rating are mandatory fields.");
        }
        const date = f.date || new Date().toISOString().split('T')[0];
        const rating = parseInt(f.rating, 10) || 5;
        const res = await db.run(
            `INSERT INTO feedback (name, email, category, item, rating, experience, suggestions, date, is_visible, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending')`,
            [
                String(f.name).trim(),
                String(f.email).trim(),
                String(f.category).trim(),
                String(f.item || '').trim(),
                rating,
                String(f.experience || '').trim(),
                String(f.suggestions || '').trim(),
                date
            ]
        );
        return {
            success: true,
            id: res.lastID,
            message: "Feedback submitted successfully and sent for admin review"
        };
    }

    async toggleStatus(id, isVisible) {
        const visibleInt = (isVisible === true || isVisible === 1 || isVisible === '1' || isVisible === 'true') ? 1 : 0;
        const status = visibleInt === 1 ? 'approved' : 'hidden';
        const res = await db.run("UPDATE feedback SET is_visible = ?, status = ? WHERE id = ?", [visibleInt, status, id]);
        if (!res || res.changes === 0) {
            const err = new Error('Feedback not found');
            err.status = 404;
            throw err;
        }
        return { success: true, id: Number(id), is_visible: visibleInt, status };
    }

    async deleteFeedback(id) {
        const res = await db.run("DELETE FROM feedback WHERE id = ?", [id]);
        if (!res || res.changes === 0) {
            const err = new Error('Feedback not found');
            err.status = 404;
            throw err;
        }
        return { success: true, id: Number(id) };
    }
}

module.exports = new FeedbackService();
