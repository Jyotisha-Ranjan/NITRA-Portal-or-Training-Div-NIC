// services/leave.service.js
// Leave request lifecycle, mentor scrutiny, automatic tenure extensions, and attendance integration

const db = require('../config/database');

class LeaveService {
    calculateBusinessDays(startDateStr, endDateStr) {
        const start = new Date(startDateStr);
        const end = new Date(endDateStr);
        let count = 0;
        const cur = new Date(start);

        while (cur <= end) {
            const day = cur.getDay();
            if (day !== 0 && day !== 6) { // Skip Sat/Sun
                count++;
            }
            cur.setDate(cur.getDate() + 1);
        }
        return Math.max(1, count);
    }

    addBusinessDays(dateStr, daysToAdd) {
        const d = new Date(dateStr);
        let added = 0;
        while (added < daysToAdd) {
            d.setDate(d.getDate() + 1);
            const day = d.getDay();
            if (day !== 0 && day !== 6) {
                added++;
            }
        }
        return d.toISOString().split('T')[0];
    }

    async applyLeave(applicationId, { start_date, end_date, reason, leave_type = 'personal' }) {
        if (!applicationId) throw new Error('Application ID is required');
        if (!start_date || !end_date || !reason) {
            throw new Error('Start date, End date, and Reason are required.');
        }

        const todayStr = new Date().toISOString().split('T')[0];
        if (start_date < todayStr) {
            throw new Error('Leave start date cannot be in the past.');
        }
        if (end_date < start_date) {
            throw new Error('Leave end date must be on or after start date.');
        }

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [applicationId]);
        if (!app) throw new Error('Application record not found');

        // Check for overlapping leaves
        const overlapping = await db.get(
            `SELECT * FROM leave_applications 
             WHERE application_id = ? AND status IN ('pending', 'approved')
             AND ((start_date <= ? AND end_date >= ?) OR (start_date <= ? AND end_date >= ?))`,
            [applicationId, start_date, start_date, end_date, end_date]
        );

        if (overlapping) {
            throw new Error(`You already have a ${overlapping.status} leave application for overlapping dates (${overlapping.start_date} to ${overlapping.end_date}).`);
        }

        const totalDays = this.calculateBusinessDays(start_date, end_date);
        const mentorId = app.mentorId || null;
        const leaveId = `leave_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
        const now = new Date().toISOString();

        await db.run(
            `INSERT INTO leave_applications (id, application_id, start_date, end_date, reason, leave_type, total_days, status, mentor_id, applied_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
            [leaveId, applicationId, start_date, end_date, String(reason).trim(), leave_type, totalDays, mentorId, now]
        );

        return await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
    }

    async getLeavesByIntern(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');
        const rows = await db.all(
            "SELECT * FROM leave_applications WHERE application_id = ? ORDER BY applied_at DESC",
            [applicationId]
        );
        return rows || [];
    }

    async getLeavesByMentor(mentorEmpCode = null, status = null) {
        let sql = `
            SELECT l.*, a.name as intern_name, a.email as intern_email, a.techInterest, a.branch, a.institution
            FROM leave_applications l
            LEFT JOIN applications a ON l.application_id = a.id
        `;
        const params = [];
        const whereClauses = [];

        if (mentorEmpCode) {
            whereClauses.push("(l.mentor_id = ? OR a.mentorId = ?)");
            params.push(mentorEmpCode, mentorEmpCode);
        }

        if (status) {
            whereClauses.push("l.status = ?");
            params.push(status);
        }

        if (whereClauses.length > 0) {
            sql += " WHERE " + whereClauses.join(" AND ");
        }

        sql += " ORDER BY l.applied_at DESC";
        const rows = await db.all(sql, params);
        return rows || [];
    }

    async approveLeave(leaveId, mentorUser, mentorRemarks = '') {
        if (!leaveId) throw new Error('Leave ID is required');

        const leave = await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
        if (!leave) throw new Error('Leave application not found');
        if (leave.status !== 'pending') {
            throw new Error(`Cannot approve leave with status "${leave.status}".`);
        }

        const now = new Date().toISOString();
        const remarks = mentorRemarks ? String(mentorRemarks).trim() : 'Approved by Mentor';

        await db.run(
            "UPDATE leave_applications SET status = 'approved', resolved_at = ?, mentor_remarks = ? WHERE id = ?",
            [now, remarks, leaveId]
        );

        // Extend internship end date
        const app = await db.get("SELECT * FROM applications WHERE id = ?", [leave.application_id]);
        if (app && app.endDate) {
            const newEndDate = this.addBusinessDays(app.endDate, leave.total_days);
            let history = [];
            try {
                history = app.history ? JSON.parse(app.history) : [];
            } catch (e) {
                history = [];
            }

            history.push({
                date: now.split('T')[0],
                status: app.status,
                remark: `End date extended by ${leave.total_days} business day(s) to ${newEndDate} due to approved leave (Ref: ${leaveId}).`
            });

            await db.run(
                "UPDATE applications SET endDate = ?, history = ? WHERE id = ?",
                [newEndDate, JSON.stringify(history), app.id]
            );
            console.log(`[Leave Approved] Extended ${app.id} endDate from ${app.endDate} to ${newEndDate}`);
        }

        // Mark attendance records as leave for the requested business dates
        const start = new Date(leave.start_date);
        const end = new Date(leave.end_date);
        const cur = new Date(start);

        while (cur <= end) {
            const dayOfWeek = cur.getDay();
            if (dayOfWeek !== 0 && dayOfWeek !== 6) {
                const dateStr = cur.toISOString().split('T')[0];
                const attId = `att_leave_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
                await db.run(
                    `INSERT INTO attendance (id, application_id, date, status, remarks, marked_by)
                     VALUES (?, ?, ?, 'leave', ?, 'system')
                     ON CONFLICT(application_id, date) DO UPDATE SET status = 'leave', remarks = excluded.remarks`,
                    [attId, leave.application_id, dateStr, `Approved leave: ${leave.reason}`]
                );
            }
            cur.setDate(cur.getDate() + 1);
        }

        return await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
    }

    async rejectLeave(leaveId, mentorUser, mentorRemarks = '') {
        if (!leaveId) throw new Error('Leave ID is required');

        const leave = await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
        if (!leave) throw new Error('Leave application not found');
        if (leave.status !== 'pending') {
            throw new Error(`Cannot reject leave with status "${leave.status}".`);
        }

        const now = new Date().toISOString();
        const remarks = mentorRemarks ? String(mentorRemarks).trim() : 'Rejected by Mentor';

        await db.run(
            "UPDATE leave_applications SET status = 'rejected', resolved_at = ?, mentor_remarks = ? WHERE id = ?",
            [now, remarks, leaveId]
        );

        return await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
    }

    async cancelLeave(leaveId, applicationId) {
        if (!leaveId || !applicationId) throw new Error('Leave ID and Application ID are required');

        const leave = await db.get("SELECT * FROM leave_applications WHERE id = ?", [leaveId]);
        if (!leave) throw new Error('Leave application not found');

        if (leave.application_id !== applicationId) {
            throw new Error('Unauthorized to cancel this leave application.');
        }

        if (leave.status !== 'pending') {
            throw new Error('Only pending leave applications can be cancelled.');
        }

        await db.run("DELETE FROM leave_applications WHERE id = ?", [leaveId]);
        return { success: true, message: 'Leave application cancelled successfully.' };
    }
}

module.exports = new LeaveService();

