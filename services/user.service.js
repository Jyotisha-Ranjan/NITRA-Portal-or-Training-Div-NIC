// services/user.service.js
// User management CRUD operations, direct password changes, and access control

const db = require('../config/database');
const { hashPassword, generateSalt } = require('../utils/crypto.util');
const { clearUserCache } = require('../middleware/auth.middleware');

class UserService {
    async getUsers() {
        const rows = await db.all("SELECT username, name, role, designation, emp_code, email, must_change_password FROM users ORDER BY name ASC");
        return (rows || []).map(u => ({
            ...u,
            role: (u.username === 'admin' || u.role === 'admin') ? 'admin' : (u.role || 'NIC Officer')
        }));
    }

    async getUser(username) {
        const user = await db.get("SELECT username, name, role, designation, emp_code, email, must_change_password FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)", [username, username]);
        if (!user) return null;
        return {
            ...user,
            role: (user.username === 'admin' || user.role === 'admin') ? 'admin' : (user.role || 'NIC Officer')
        };
    }

    async createUser({ name, emp_code, designation, role, email, password }) {
        if (!name || !emp_code) {
            throw new Error('Name and Employee Code are required');
        }

        const cleanName = String(name).trim();
        const cleanEmpCode = String(emp_code).trim();

        if (!/^\d{4}$/.test(cleanEmpCode)) {
            throw new Error('Employee Code must be exactly a 4-digit number (e.g. 1045).');
        }

        // Username is emp_code strictly
        const username = cleanEmpCode;

        // Check if employee code already exists
        const conflictUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [cleanEmpCode, cleanEmpCode]);
        if (conflictUser) {
            const isExact = conflictUser.name && conflictUser.name.toLowerCase() === cleanName.toLowerCase();
            const reviewId = `rev_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
            const reviewDesignation = (designation !== undefined && designation !== null) ? String(designation).trim() : '';
            await db.run(
                `INSERT INTO mentor_reviews (id, name, emp_code, designation, division, conflicting_user_username, conflicting_user_name, conflicting_user_role, is_exact_duplicate, conflict_reason, source, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    reviewId,
                    cleanName,
                    cleanEmpCode,
                    reviewDesignation,
                    "Training Division",
                    conflictUser.username,
                    conflictUser.name || 'Existing User',
                    conflictUser.role || 'mentor',
                    isExact ? 1 : 0,
                    `Employee code ${cleanEmpCode} is already assigned to ${conflictUser.name} (${conflictUser.role}).`,
                    'user_create',
                    new Date().toISOString()
                ]
            );
            return {
                success: true,
                inReview: true,
                reviewId,
                isExactDuplicate: isExact,
                message: `Duplicate Employee Code (${cleanEmpCode}) detected. This entry has been isolated to the Pending Review section under Manage Mentors Directory for administrator resolution.`
            };
        }

        const cleanRole = role ? ((role === 'admin') ? 'admin' : (role === 'NIC Officer' ? 'NIC Officer' : 'mentor')) : 'mentor';
        const cleanEmail = email ? String(email).trim() : null;
        const cleanDesignation = (designation !== undefined && designation !== null) ? String(designation).trim() : '';
        const rawPassword = password || cleanEmpCode;

        const salt = generateSalt();
        const passwordHash = hashPassword(rawPassword, salt);

        await db.run(
            `INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
            [username, passwordHash, salt, cleanName, cleanRole, cleanDesignation, cleanEmpCode, cleanEmail]
        );

        return {
            success: true,
            user: {
                username,
                name: cleanName,
                emp_code: cleanEmpCode,
                role: cleanRole,
                designation: cleanDesignation,
                email: cleanEmail || ''
            }
        };
    }

    async updateUser(username, { new_username, newUsername, name, designation, role, emp_code, email }) {
        if (!username) {
            throw new Error('Username is required');
        }

        const existing = await db.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)", [username, username]);
        if (!existing) {
            throw new Error('User not found');
        }

        const updatedName = name !== undefined ? String(name).trim() : existing.name;
        const updatedDesignation = designation !== undefined ? String(designation).trim() : existing.designation;
        const updatedRole = role !== undefined ? ((role === 'admin') ? 'admin' : (role === 'mentor' ? 'mentor' : 'NIC Officer')) : (existing.role === 'admin' ? 'admin' : (existing.role || 'NIC Officer'));
        const updatedEmail = email !== undefined ? (email ? String(email).trim() : null) : existing.email;
        const updatedEmpCode = emp_code !== undefined ? String(emp_code).trim() : existing.emp_code;

        let targetUsername = existing.username;
        const candidateUsername = (new_username || newUsername || '').trim();
        if (candidateUsername && candidateUsername.toLowerCase() !== existing.username.toLowerCase()) {
            const conflict = await db.get("SELECT username FROM users WHERE LOWER(username) = LOWER(?) AND username != ?", [candidateUsername, existing.username]);
            if (conflict) {
                throw new Error(`Username "${candidateUsername}" is already in use by another account.`);
            }
            targetUsername = candidateUsername;
        } else if (!candidateUsername && updatedEmpCode && /^\d{4}$/.test(updatedEmpCode) && existing.username !== 'admin' && existing.role !== 'admin' && existing.username !== updatedEmpCode) {
            const conflict = await db.get("SELECT username FROM users WHERE (LOWER(username) = LOWER(?) OR emp_code = ?) AND username != ?", [updatedEmpCode, updatedEmpCode, existing.username]);
            if (conflict) {
                throw new Error(`Employee Code "${updatedEmpCode}" is already in use as a username by another account.`);
            }
            targetUsername = updatedEmpCode;
        }

        let tokenVersion = existing.token_version || 1;
        if (updatedRole !== existing.role) {
            tokenVersion += 1;
        }

        const updateRes = await db.run(
            `UPDATE users SET username = ?, name = ?, designation = ?, role = ?, emp_code = ?, email = ?, token_version = ? WHERE username = ?`,
            [targetUsername, updatedName, updatedDesignation, updatedRole, updatedEmpCode, updatedEmail, tokenVersion, existing.username]
        );
        if (!updateRes || updateRes.changes === 0) {
            const err = new Error('User update failed: no rows modified');
            err.status = 500;
            throw err;
        }

        clearUserCache(existing.username);
        clearUserCache(targetUsername);
        if (existing.emp_code) clearUserCache(existing.emp_code);
        if (updatedEmpCode) clearUserCache(updatedEmpCode);

        // Cascade username changes to foreign references
        if (targetUsername !== existing.username) {
            try {
                await db.run("UPDATE applications SET mentorId = ? WHERE mentorId = ?", [targetUsername, existing.username]);
                await db.run("UPDATE applications SET assigned_mentor = ? WHERE assigned_mentor = ?", [targetUsername, existing.username]);
                await db.run("UPDATE leave_applications SET mentor_id = ? WHERE mentor_id = ?", [targetUsername, existing.username]);
                await db.run("UPDATE event_proposals SET proposed_by = ? WHERE proposed_by = ?", [targetUsername, existing.username]);
                await db.run("UPDATE event_proposals SET reviewed_by = ? WHERE reviewed_by = ?", [targetUsername, existing.username]);
                await db.run("UPDATE mentor_reviews SET conflicting_user_username = ? WHERE conflicting_user_username = ?", [targetUsername, existing.username]);
                await db.run("UPDATE security_questions SET username = ? WHERE LOWER(username) = LOWER(?)", [targetUsername, existing.username]);
            } catch (e) {}
        }

        return {
            success: true,
            user: {
                username: targetUsername,
                name: updatedName,
                designation: updatedDesignation,
                role: updatedRole,
                emp_code: updatedEmpCode,
                email: updatedEmail || ''
            }
        };
    }

    async setUserPassword(username, newPassword) {
        if (!username || !newPassword) {
            throw new Error('Username and new password are required');
        }

        const existing = await db.get("SELECT * FROM users WHERE username = ? OR emp_code = ?", [username, username]);
        if (!existing) {
            throw new Error('User not found');
        }

        const newSalt = generateSalt();
        const newHash = hashPassword(newPassword, newSalt);
        const nextTokenVersion = (existing.token_version || 1) + 1;

        const res = await db.run(
            `UPDATE users SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ? WHERE username = ?`,
            [newHash, newSalt, nextTokenVersion, existing.username]
        );
        if (!res || res.changes === 0) {
            const err = new Error('Failed to update password: user record not modified.');
            err.status = 500;
            throw err;
        }

        clearUserCache(existing.username);
        if (existing.emp_code) clearUserCache(existing.emp_code);

        return {
            success: true,
            message: `Password updated successfully for ${existing.name || existing.username}`
        };
    }

    async deleteUser(username) {
        if (!username) {
            throw new Error('Username is required');
        }

        const existing = await db.get("SELECT * FROM users WHERE username = ? OR emp_code = ?", [username, username]);
        if (!existing) {
            throw new Error('User not found');
        }

        if (existing.username.toLowerCase() === 'admin') {
            throw new Error('Cannot delete the primary Administrator account.');
        }

        if (existing.role === 'admin') {
            const adminCount = await db.get("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
            if (!adminCount || adminCount.count <= 1) {
                throw new Error('Cannot delete the last Administrator account.');
            }
        }

        const res = await db.run("DELETE FROM users WHERE username = ?", [existing.username]);
        if (!res || res.changes === 0) {
            const err = new Error('User deletion failed: no record modified');
            err.status = 404;
            throw err;
        }
        clearUserCache(existing.username);
        if (existing.emp_code) clearUserCache(existing.emp_code);

        return {
            success: true,
            message: `User ${existing.name || existing.username} removed successfully`
        };
    }
}

module.exports = new UserService();
