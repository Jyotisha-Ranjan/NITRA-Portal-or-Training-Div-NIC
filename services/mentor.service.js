// services/mentor.service.js
// Business logic for mentor management and bulk Excel import/export

const db = require('../config/database');
let XLSX = null;
try {
    XLSX = require('xlsx');
} catch (e) {
    XLSX = null;
}
const { hashPassword, generateSalt } = require('../utils/crypto.util');

class MentorService {
    async bulkImportMentors(fileBuffer, parsedRows = null) {
        try {
            let rows = parsedRows;
            if (fileBuffer) {
                const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
                const sheetName = workbook.SheetNames[0];
                rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);
            }

            if (!Array.isArray(rows) || rows.length === 0) {
                return { success: false, status: 400, error: 'No valid data rows found in uploaded file.' };
            }

            const masterRow = await db.get("SELECT value FROM master_data WHERE key = 'mentors'");
            let mentors = masterRow ? JSON.parse(masterRow.value || '[]') : [];
            let importedCount = 0;
            const invalidRows = [];
            const reviewQueue = [];

            for (const r of rows) {
                const name = r["Name of Mentor"] || r["mentor_name"] || r["Name"] || r["Mentor Name"] || r["mentorName"] || "";
                const empCodeRaw = r["Employee Code"] || r["emp_code"] || r["Code"] || r["EmployeeCode"] || r["empCode"] || r["Emp Code"] || "";

                const roleRaw = r["Role"] || r["role"] || "NIC Officer";
                const cleanRole = roleRaw === 'mentor' ? 'mentor' : (roleRaw === 'admin' ? 'admin' : 'NIC Officer');
                const emailRaw = r["Email"] || r["email"] || r["Email Address"] || r["Email ID"] || null;
                const cleanEmail = emailRaw ? String(emailRaw).trim() : null;
                const cleanName = String(name).trim();
                let cleanEmpCode = String(empCodeRaw).trim();

                if (!cleanName || !cleanEmpCode) {
                    invalidRows.push(r);
                    continue;
                }

                // Auto-pad numeric employee codes (1-3 digits -> 4 digits)
                if (/^\d{1,3}$/.test(cleanEmpCode)) {
                    cleanEmpCode = cleanEmpCode.padStart(4, '0');
                }

                if (!/^\d{4}$/.test(cleanEmpCode)) {
                    invalidRows.push(r);
                    continue;
                }

                // Check for duplicate employee code across users table and master_data
                const conflictUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [cleanEmpCode, cleanEmpCode]);
                const conflictMentor = mentors.find(m => String(m.emp_code || (m.id ? m.id.replace('m_', '') : '')) === cleanEmpCode);

                if (conflictUser || conflictMentor) {
                    const existingName = (conflictUser && conflictUser.name) ? conflictUser.name : (conflictMentor ? conflictMentor.name : 'Existing User');
                    const existingRole = (conflictUser && conflictUser.role) ? conflictUser.role : 'mentor';
                    const isExact = existingName.toLowerCase() === cleanName.toLowerCase();

                    const reviewId = `rev_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
                    await db.run(
                        `INSERT INTO mentor_reviews (id, name, emp_code, designation, division, conflicting_user_username, conflicting_user_name, conflicting_user_role, is_exact_duplicate, conflict_reason, source, created_at)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            reviewId,
                            cleanName,
                            cleanEmpCode,
                            (r["Designation"] ? String(r["Designation"]).trim() : ""), // Clean designation
                            "Training Division",
                            conflictUser ? conflictUser.username : (conflictMentor ? conflictMentor.id : cleanEmpCode),
                            existingName,
                            existingRole,
                            isExact ? 1 : 0,
                            `Employee code ${cleanEmpCode} is already assigned to ${existingName} (${existingRole}).`,
                            'bulk_import',
                            new Date().toISOString()
                        ]
                    );

                    reviewQueue.push({
                        id: reviewId,
                        name: cleanName,
                        emp_code: cleanEmpCode,
                        is_exact_duplicate: isExact ? 1 : 0,
                        conflicting_user_name: existingName,
                        conflicting_user_role: existingRole
                    });
                    continue;
                }

                // 1. Add mentor in master_data mentors list
                mentors.push({
                    id: `m_${cleanEmpCode}`,
                    emp_code: cleanEmpCode,
                    name: cleanName,
                    designation: (r["Designation"] ? String(r["Designation"]).trim() : ""),
                    division: "Training Division"
                });

                // 2. Provision user account with role = 'mentor' and username/emp_code
                const salt = generateSalt();
                const initialPassword = cleanEmpCode; // Unique Employee Code
                const passwordHash = hashPassword(initialPassword, salt);
                await db.run(
                    "INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
                    [cleanEmpCode, passwordHash, salt, cleanName, 'mentor', (r["Designation"] ? String(r["Designation"]).trim() : ""), cleanEmpCode, cleanEmail]
                );

                importedCount++;
            }

            if (masterRow) {
                await db.run("UPDATE master_data SET value = ? WHERE key = 'mentors'", [JSON.stringify(mentors)]);
            } else {
                await db.run("INSERT INTO master_data (key, value) VALUES ('mentors', ?)", [JSON.stringify(mentors)]);
            }

            return {
                success: true,
                importedCount,
                reviewCount: reviewQueue.length,
                reviews: reviewQueue,
                invalidRows,
                mentors
            };
        } catch (err) {
            console.error("bulkImportMentors error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }

    async getMasterMentors() {
        const masterRow = await db.get("SELECT value FROM master_data WHERE key = 'mentors'");
        return masterRow ? JSON.parse(masterRow.value || '[]') : [];
    }

    async saveMasterMentors(mentors) {
        const masterRow = await db.get("SELECT value FROM master_data WHERE key = 'mentors'");
        if (masterRow) {
            await db.run("UPDATE master_data SET value = ? WHERE key = 'mentors'", [JSON.stringify(mentors)]);
        } else {
            await db.run("INSERT INTO master_data (key, value) VALUES ('mentors', ?)", [JSON.stringify(mentors)]);
        }
    }

    async addMentor({ name, empCode, designation = '', role = 'NIC Officer', email, status = 'ACTIVE' }) {
        try {
            const cleanName = String(name || '').trim();
            let cleanEmpCode = String(empCode || '').trim();

            if (!cleanName || !cleanEmpCode) {
                return { success: false, status: 400, error: 'Mentor Name and Employee Code are required.' };
            }

            // Auto-pad numeric employee codes (1-3 digits -> 4 digits)
            if (/^\d{1,3}$/.test(cleanEmpCode)) {
                cleanEmpCode = cleanEmpCode.padStart(4, '0');
            }

            if (!/^\d{4}$/.test(cleanEmpCode)) {
                return { success: false, status: 400, error: 'Employee Code must be exactly 4 digits (e.g. 1045).' };
            }

            let mentors = await this.getMasterMentors();

            // Check for duplicate employee code
            const conflictUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [cleanEmpCode, cleanEmpCode]);
            const conflictMentor = mentors.find(m => String(m.emp_code || (m.id ? m.id.replace('m_', '') : '')) === cleanEmpCode);

            if (conflictUser || conflictMentor) {
                const existingName = (conflictUser && conflictUser.name) ? conflictUser.name : (conflictMentor ? conflictMentor.name : 'Existing User');
                const existingRole = (conflictUser && conflictUser.role) ? conflictUser.role : 'mentor';
                const isExact = existingName.toLowerCase() === cleanName.toLowerCase();

                const reviewId = `rev_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
                await db.run(
                    `INSERT INTO mentor_reviews (id, name, emp_code, designation, division, conflicting_user_username, conflicting_user_name, conflicting_user_role, is_exact_duplicate, conflict_reason, source, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        reviewId,
                        cleanName,
                        cleanEmpCode,
                        "Scientist / Mentor",
                        "Training Division",
                        conflictUser ? conflictUser.username : (conflictMentor ? conflictMentor.id : cleanEmpCode),
                        existingName,
                        existingRole,
                        isExact ? 1 : 0,
                        `Employee code ${cleanEmpCode} is already assigned to ${existingName} (${existingRole}).`,
                        'manual',
                        new Date().toISOString()
                    ]
                );

                return {
                    success: true,
                    inReview: true,
                    reviewId,
                    isExactDuplicate: isExact,
                    message: `Duplicate Employee Code (${cleanEmpCode}) detected. This entry has been isolated to the Pending Review section under Manage Mentors Directory for administrator resolution.`,
                    mentors
                };
            }

            const cleanEmail = email ? String(email).trim().toLowerCase() : null;
            const cleanDesignation = designation ? String(designation).trim() : "";
            const newMentor = {
                id: `m_${cleanEmpCode}`,
                emp_code: cleanEmpCode,
                name: cleanName,
                designation: cleanDesignation,
                division: "Training Division",
                role: role || "mentor",
                email: cleanEmail,
                status: status || "ACTIVE"
            };
            mentors.push(newMentor);
            await this.saveMasterMentors(mentors);

            // Provision user account in users table
            const salt = generateSalt();
            const initialPassword = cleanEmpCode;
            const passwordHash = hashPassword(initialPassword, salt);

            await db.run(
                "INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
                [cleanEmpCode, passwordHash, salt, cleanName, role || 'mentor', cleanDesignation, cleanEmpCode, cleanEmail]
            );

            return { success: true, inReview: false, message: "Mentor added successfully", mentor: newMentor, mentors };
        } catch (err) {
            console.error("addMentor error:", err);
            if (err.message && err.message.includes('UNIQUE constraint failed')) {
                return { success: false, status: 400, error: 'A mentor with this Employee Code or Username already exists in the system.' };
            }
            return { success: false, status: 500, error: err.message };
        }
    }

    async getPendingReviews() {
        try {
            const rows = await db.all("SELECT * FROM mentor_reviews ORDER BY created_at DESC");
            return rows || [];
        } catch (err) {
            console.error("getPendingReviews error:", err);
            return [];
        }
    }

    async resolveReview(reviewId, newEmpCode, name = null, designation = null) {
        try {
            const cleanId = String(reviewId || '').trim();
            let cleanNewCode = String(newEmpCode || '').trim();

            if (/^\d{1,3}$/.test(cleanNewCode)) {
                cleanNewCode = cleanNewCode.padStart(4, '0');
            }

            if (!/^\d{4}$/.test(cleanNewCode)) {
                return { success: false, status: 400, error: 'New Employee Code must be exactly 4 digits (e.g. 1045).' };
            }

            const review = await db.get("SELECT * FROM mentor_reviews WHERE id = ?", [cleanId]);
            if (!review) {
                return { success: false, status: 404, error: 'Pending review record not found or already resolved.' };
            }

            const finalName = String(name || review.name).trim();
            const finalDesignation = String(designation || review.designation || 'Scientist / Mentor').trim();

            // Verify that cleanNewCode is unique
            const conflictUser = await db.get("SELECT * FROM users WHERE emp_code = ? OR username = ?", [cleanNewCode, cleanNewCode]);
            let mentors = await this.getMasterMentors();
            const conflictMentor = mentors.find(m => String(m.emp_code || (m.id ? m.id.replace('m_', '') : '')) === cleanNewCode);

            if (conflictUser || conflictMentor) {
                const existingName = (conflictUser && conflictUser.name) ? conflictUser.name : (conflictMentor ? conflictMentor.name : 'Existing User');
                return { success: false, status: 400, error: `Employee code ${cleanNewCode} is already assigned to ${existingName}. Please choose a different unique code.` };
            }

            // Provision new mentor
            const newMentor = {
                id: `m_${cleanNewCode}`,
                emp_code: cleanNewCode,
                name: finalName,
                designation: finalDesignation,
                division: "Training Division",
                role: "mentor",
                status: "ACTIVE"
            };
            mentors.push(newMentor);
            await this.saveMasterMentors(mentors);

            // Provision user in users table
            const salt = generateSalt();
            const passwordHash = hashPassword(cleanNewCode, salt);
            await db.run(
                "INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
                [cleanNewCode, passwordHash, salt, finalName, 'mentor', finalDesignation, cleanNewCode, (review && review.email) || null]
            );

            // Delete resolved review record
            await db.run("DELETE FROM mentor_reviews WHERE id = ?", [cleanId]);

            return {
                success: true,
                message: `Mentor ${finalName} (Emp Code: ${cleanNewCode}) successfully approved and added.`,
                mentor: newMentor,
                mentors
            };
        } catch (err) {
            console.error("resolveReview error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }

    async deleteReview(reviewId) {
        try {
            const cleanId = String(reviewId || '').trim();
            const res = await db.run("DELETE FROM mentor_reviews WHERE id = ?", [cleanId]);
            if (!res || res.changes === 0) {
                return { success: false, status: 404, error: "Review record not found." };
            }
            return { success: true, message: "Review record removed successfully." };
        } catch (err) {
            console.error("deleteReview error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }

    async clearExactDuplicates() {
        try {
            const result = await db.run("DELETE FROM mentor_reviews WHERE is_exact_duplicate = 1");
            return { success: true, message: "All exact duplicate review records cleared successfully." };
        } catch (err) {
            console.error("clearExactDuplicates error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }

    async updateMentor(id, { name, empCode, designation, role = 'mentor', email, status = 'ACTIVE' }) {
        try {
            const cleanName = String(name || '').trim();
            const cleanEmpCode = String(empCode || '').trim();
            const cleanId = String(id || '').trim();

            if (!cleanName || !cleanEmpCode) {
                return { success: false, status: 400, error: 'Mentor Name and Employee Code are required.' };
            }

            let mentors = await this.getMasterMentors();
            const mentorIndex = mentors.findIndex(m => String(m.id) === cleanId || String(m.emp_code) === cleanId || String(m.id).replace('m_', '') === cleanId || String(m.emp_code) === cleanId.replace('m_', ''));

            if (mentorIndex === -1) {
                return { success: false, status: 404, error: 'Mentor not found.' };
            }

            // Check if updated empCode or name collides with another mentor
            const duplicate = mentors.find((m, idx) => idx !== mentorIndex && (String(m.emp_code) === cleanEmpCode || m.name.toLowerCase() === cleanName.toLowerCase()));
            if (duplicate) {
                return { success: false, status: 400, error: 'Another mentor with this Name or Employee Code already exists.' };
            }

            const oldMentor = mentors[mentorIndex];
            const oldEmpCode = oldMentor.emp_code;
            const oldName = oldMentor.name;

            const cleanEmail = email !== undefined ? (email ? String(email).trim().toLowerCase() : null) : (oldMentor.email || null);
            mentors[mentorIndex] = {
                ...oldMentor,
                name: cleanName,
                emp_code: cleanEmpCode,
                id: `m_${cleanEmpCode}`,
                designation: designation !== undefined ? String(designation).trim() : (oldMentor.designation || ""),
                role: role || oldMentor.role || "mentor",
                email: cleanEmail,
                status: status || oldMentor.status || "ACTIVE"
            };
            await this.saveMasterMentors(mentors);

            // Update associated users table record
            const user = await db.get("SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR emp_code = ? OR LOWER(name) = LOWER(?)", [oldName, oldEmpCode, oldName]);
            if (user) {
                const userRole = (user.username === 'admin' || user.role === 'admin') ? 'admin' : (user.role === 'NIC Officer' ? 'NIC Officer' : 'mentor');
                const userDesignation = designation !== undefined ? String(designation).trim() : (user.designation || "");
                if (user.must_change_password === 1) {
                    const salt = generateSalt();
                    const initialPassword = cleanEmpCode;
                    const passwordHash = hashPassword(initialPassword, salt);
                    await db.run(
                        "UPDATE users SET username = ?, passwordHash = ?, salt = ?, name = ?, designation = ?, emp_code = ?, role = ?, email = ? WHERE username = ?",
                        [cleanEmpCode, passwordHash, salt, cleanName, userDesignation, cleanEmpCode, userRole, cleanEmail !== undefined ? cleanEmail : (user.email || null), user.username]
                    );
                } else {
                    await db.run(
                        "UPDATE users SET username = ?, name = ?, designation = ?, emp_code = ?, role = ?, email = ? WHERE username = ?",
                        [cleanEmpCode, cleanName, userDesignation, cleanEmpCode, userRole, cleanEmail !== undefined ? cleanEmail : (user.email || null), user.username]
                    );
                }
                if (cleanEmpCode !== user.username) {
                    try {
                        await db.run("UPDATE applications SET mentorId = ? WHERE mentorId = ?", [cleanEmpCode, user.username]);
                        await db.run("UPDATE applications SET assigned_mentor = ? WHERE assigned_mentor = ?", [cleanEmpCode, user.username]);
                        await db.run("UPDATE leave_applications SET mentor_id = ? WHERE mentor_id = ?", [cleanEmpCode, user.username]);
                        await db.run("UPDATE event_proposals SET proposed_by = ? WHERE proposed_by = ?", [cleanEmpCode, user.username]);
                        await db.run("UPDATE event_proposals SET reviewed_by = ? WHERE reviewed_by = ?", [cleanEmpCode, user.username]);
                        await db.run("UPDATE mentor_reviews SET conflicting_user_username = ? WHERE conflicting_user_username = ?", [cleanEmpCode, user.username]);
                    } catch (e) {}
                }
            } else {
                const salt = generateSalt();
                const passwordHash = hashPassword(cleanEmpCode, salt);
                const userDesignation = designation !== undefined ? String(designation).trim() : "";
                await db.run(
                    "INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
                    [cleanEmpCode, passwordHash, salt, cleanName, 'mentor', userDesignation, cleanEmpCode, cleanEmail]
                );
            }

            return { success: true, message: "Mentor updated successfully", mentor: mentors[mentorIndex], mentors };
        } catch (err) {
            console.error("updateMentor error:", err);
            if (err.message && err.message.includes('UNIQUE constraint failed')) {
                return { success: false, status: 400, error: 'A user account with this Employee Code or Username already exists in the system.' };
            }
            return { success: false, status: 500, error: err.message };
        }
    }

    async deleteMentor(id) {
        try {
            const cleanId = String(id || '').trim();
            let mentors = await this.getMasterMentors();
            const target = mentors.find(m => String(m.id) === cleanId || String(m.emp_code) === cleanId || String(m.id).replace('m_', '') === cleanId);

            if (!target) {
                return { success: false, status: 404, error: 'Mentor not found.' };
            }

            mentors = mentors.filter(m => String(m.id) !== String(target.id));
            await this.saveMasterMentors(mentors);

            // Delete profile from users table
            await db.run("DELETE FROM users WHERE username = ? OR emp_code = ? OR username = ?", [target.emp_code, target.emp_code, target.name]);

            return { success: true, message: "Mentor deleted successfully", mentors };
        } catch (err) {
            console.error("deleteMentor error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }

    async resetMentorPassword(id) {
        try {
            const cleanId = String(id || '').trim();
            let mentors = await this.getMasterMentors();
            const target = mentors.find(m => String(m.id) === cleanId || String(m.emp_code) === cleanId || String(m.id).replace('m_', '') === cleanId);

            if (!target) {
                return { success: false, status: 404, error: 'Mentor not found.' };
            }

            const salt = generateSalt();
            const initialPassword = target.emp_code;
            const passwordHash = hashPassword(initialPassword, salt);

            await db.run(
                "UPDATE users SET passwordHash = ?, salt = ?, must_change_password = 1 WHERE username = ? OR emp_code = ? OR username = ?",
                [passwordHash, salt, target.emp_code, target.emp_code, target.name]
            );

            return { success: true, message: `Password for ${target.name} reset to Employee Code (${target.emp_code}) successfully.` };
        } catch (err) {
            console.error("resetMentorPassword error:", err);
            return { success: false, status: 500, error: err.message };
        }
    }
}

module.exports = new MentorService();
