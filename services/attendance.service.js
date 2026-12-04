// services/attendance.service.js
// Daily attendance tracking, check-in/check-out timestamp logging, and monthly summary metrics for interns

const db = require('../config/database');

class AttendanceService {
    getTodayDate() {
        const d = new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    async checkIn(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [applicationId]);
        if (!app) throw new Error('Application record not found');

        const today = this.getTodayDate();
        const existing = await db.get("SELECT * FROM attendance WHERE application_id = ? AND date = ?", [applicationId, today]);

        if (existing) {
            if (existing.status === 'leave') {
                throw new Error('You are officially on approved leave today.');
            }
            if (existing.check_in) {
                throw new Error('You have already marked your check-in for today.');
            }
        }

        const now = new Date().toISOString();
        if (existing) {
            await db.run(
                "UPDATE attendance SET check_in = ?, status = 'present', marked_by = 'intern' WHERE id = ?",
                [now, existing.id]
            );
            return await db.get("SELECT * FROM attendance WHERE id = ?", [existing.id]);
        } else {
            const attId = `att_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
            await db.run(
                `INSERT INTO attendance (id, application_id, date, check_in, status, marked_by)
                 VALUES (?, ?, ?, ?, 'present', 'intern')`,
                [attId, applicationId, today, now]
            );
            return await db.get("SELECT * FROM attendance WHERE id = ?", [attId]);
        }
    }

    async checkOut(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');

        const today = this.getTodayDate();
        const existing = await db.get("SELECT * FROM attendance WHERE application_id = ? AND date = ?", [applicationId, today]);

        if (!existing || !existing.check_in) {
            throw new Error('You have not checked in today yet. Please check in first.');
        }

        if (existing.check_out) {
            throw new Error('You have already checked out for today.');
        }

        const now = new Date().toISOString();
        await db.run(
            "UPDATE attendance SET check_out = ? WHERE id = ?",
            [now, existing.id]
        );

        return await db.get("SELECT * FROM attendance WHERE id = ?", [existing.id]);
    }

    async getAttendanceByIntern(applicationId, month = null, year = null) {
        if (!applicationId) throw new Error('Application ID is required');

        let sql = "SELECT * FROM attendance WHERE application_id = ?";
        const params = [applicationId];

        if (year && month) {
            const prefix = `${year}-${String(month).padStart(2, '0')}`;
            sql += " AND date LIKE ?";
            params.push(`${prefix}%`);
        } else if (year) {
            sql += " AND date LIKE ?";
            params.push(`${year}%`);
        }

        sql += " ORDER BY date DESC";
        const rows = await db.all(sql, params);
        return rows || [];
    }

    async getAttendanceSummary(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [applicationId]);
        const records = await db.all("SELECT * FROM attendance WHERE application_id = ?", [applicationId]);

        const presentDays = (records || []).filter(r => r.status === 'present').length;
        const leaveDays = (records || []).filter(r => r.status === 'leave').length;

        // Calculate expected business days
        let totalWorkingDays = 0;
        if (app && app.startDate) {
            const start = new Date(app.startDate);
            const end = app.endDate ? new Date(app.endDate) : new Date();
            const current = new Date(start);
            const today = new Date();
            const boundary = end < today ? end : today;

            while (current <= boundary) {
                const dayOfWeek = current.getDay();
                if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Skip Sunday (0) and Saturday (6)
                    totalWorkingDays++;
                }
                current.setDate(current.getDate() + 1);
            }
        }

        if (totalWorkingDays === 0) totalWorkingDays = presentDays + leaveDays || 1;
        const absentDays = Math.max(0, totalWorkingDays - (presentDays + leaveDays));
        const attendancePercentage = totalWorkingDays > 0 
            ? Math.min(100, Math.round((presentDays / totalWorkingDays) * 100)) 
            : 0;

        return {
            totalDays: totalWorkingDays,
            presentDays,
            absentDays,
            leaveDays,
            attendancePercentage,
            startDate: app ? app.startDate : null,
            endDate: app ? app.endDate : null
        };
    }
}

module.exports = new AttendanceService();

