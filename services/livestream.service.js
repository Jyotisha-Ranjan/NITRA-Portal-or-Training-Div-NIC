// services/livestream.service.js
// Livestream data and broadcast configuration logic (multi-video list support)

const db = require('../config/database');

class LivestreamService {
    async getAll() {
        const rows = await db.all("SELECT * FROM livestream ORDER BY id ASC");
        return (rows || []).map(r => {
            const isHome = (r.showOnHome !== undefined ? r.showOnHome : r.showOnHomepage) === 1;
            return {
                ...r,
                isActive: r.isActive === 1,
                showOnHome: isHome,
                showOnHomepage: isHome
            };
        });
    }

    async getById(id) {
        const row = await db.get("SELECT * FROM livestream WHERE id = ?", [id]);
        if (row) {
            const isHome = (row.showOnHome !== undefined ? row.showOnHome : row.showOnHomepage) === 1;
            row.isActive = row.isActive === 1;
            row.showOnHome = isHome;
            row.showOnHomepage = isHome;
        }
        return row;
    }

    async create(s) {
        const maxRow = await db.get("SELECT MAX(id) as maxId FROM livestream");
        const nextId = (maxRow && maxRow.maxId) ? maxRow.maxId + 1 : 1;
        await db.run(
            `INSERT INTO livestream (id, title, description, speaker, youtubeUrl, startTime, endTime, isActive, thumbnail, showOnHome)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                nextId,
                s.title || "Live Stream Broadcast",
                s.description || "",
                s.speaker || "",
                s.youtubeUrl || "",
                s.startTime || "",
                s.endTime || "",
                s.isActive ? 1 : 0,
                s.thumbnail || "assets/images/vison_hero_bg.jpg",
                s.showOnHome ? 1 : 0
            ]
        );
        return { success: true, id: nextId };
    }

    async update(id, s) {
        const current = await db.get("SELECT * FROM livestream WHERE id = ?", [id]);
        if (!current) {
            const err = new Error('Livestream record not found');
            err.status = 404;
            throw err;
        }
        const showOnHomeVal = s.showOnHome !== undefined ? (s.showOnHome ? 1 : 0) : (current ? (current.showOnHome || 0) : 0);
        const isActiveVal = s.isActive !== undefined ? (s.isActive ? 1 : 0) : (current ? (current.isActive || 0) : 0);

        const runRes = await db.run(
            `UPDATE livestream SET title=?, description=?, speaker=?, youtubeUrl=?, startTime=?, endTime=?, isActive=?, thumbnail=?, showOnHome=? WHERE id=?`,
            [
                s.title !== undefined ? s.title : (current ? current.title : ""),
                s.description !== undefined ? s.description : (current ? current.description : ""),
                s.speaker !== undefined ? s.speaker : (current ? current.speaker : ""),
                s.youtubeUrl !== undefined ? s.youtubeUrl : (current ? current.youtubeUrl : ""),
                s.startTime !== undefined ? s.startTime : (current ? current.startTime : ""),
                s.endTime !== undefined ? s.endTime : (current ? current.endTime : ""),
                isActiveVal,
                s.thumbnail || (current ? current.thumbnail : "assets/images/vison_hero_bg.jpg"),
                showOnHomeVal,
                id
            ]
        );
        if (!runRes || runRes.changes === 0) {
            const err = new Error('Livestream update failed: record not modified');
            err.status = 500;
            throw err;
        }
        const updated = await this.getById(id);
        return { success: true, item: updated, ...updated };
    }

    async delete(id) {
        const runRes = await db.run("DELETE FROM livestream WHERE id = ?", [id]);
        if (!runRes || runRes.changes === 0) {
            const err = new Error('Livestream record not found');
            err.status = 404;
            throw err;
        }
        return { success: true, id };
    }

    // Compatibility methods for single object or array
    async getLivestream() {
        return await this.getAll();
    }

    async updateLivestream(s) {
        if (s && s.id) {
            return await this.update(s.id, s);
        }
        return await this.update(1, s);
    }

    // Live Chat Comments Database Operations (Distinguished by URL as primary key)
    async getComments(url) {
        if (!url) return [];
        const row = await db.get("SELECT comments FROM livestream_comments WHERE url = ?", [url]);
        if (row && row.comments) {
            try {
                return JSON.parse(row.comments);
            } catch (e) {
                return [];
            }
        }
        return [];
    }

    async addComment(url, commentData) {
        if (!url) throw new Error("Livestream URL is required");
        if (!commentData || !commentData.message || !commentData.message.trim()) {
            throw new Error("Message cannot be empty");
        }
        const existing = await db.get("SELECT comments FROM livestream_comments WHERE url = ?", [url]);
        let comments = [];
        if (existing && existing.comments) {
            try {
                comments = JSON.parse(existing.comments);
            } catch (e) {
                comments = [];
            }
        }
        const newComment = {
            id: 'c_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
            userName: (commentData.userName && String(commentData.userName).trim()) || 'Anonymous',
            message: String(commentData.message).trim(),
            timestamp: commentData.timestamp || new Date().toISOString(),
            isModerator: !!commentData.isModerator
        };
        comments.push(newComment);

        if (existing) {
            await db.run("UPDATE livestream_comments SET comments = ?, updatedAt = datetime('now') WHERE url = ?", [JSON.stringify(comments), url]);
        } else {
            await db.run("INSERT INTO livestream_comments (url, comments, updatedAt) VALUES (?, ?, datetime('now'))", [url, JSON.stringify(comments)]);
        }
        return { success: true, comments, comment: newComment };
    }
}

module.exports = new LivestreamService();
