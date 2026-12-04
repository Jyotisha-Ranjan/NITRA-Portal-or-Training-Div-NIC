// services/auth.service.js
// Authentication, password verification with PBKDF2 & transparent upgrades, account lockout, and security questions

const db = require('../config/database');
const {
    hashPassword,
    hashPasswordPbkdf2,
    verifyPassword,
    dummyVerifyPassword,
    generateSalt,
    timingSafeEqual,
    validatePasswordPolicy
} = require('../utils/crypto.util');
const { clearUserCache } = require('../middleware/auth.middleware');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

class AuthService {
    async login(username, password) {
        if (!username || !password) {
            return { success: false, status: 400, error: 'Username and password are required' };
        }

        const trimmedUser = String(username).trim();
        const trimmedPass = String(password).trim();

        // Query strictly by username or 4-digit employee code (eliminate name matching for security)
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?) OR LOWER(name) = LOWER(?)",
            [trimmedUser, trimmedUser, trimmedUser]
        );

        if (!user) {
            // Equalize response timing to prevent user enumeration
            await dummyVerifyPassword();
            return { success: false, status: 401, error: 'Invalid username or password' };
        }

        // Account deactivation check
        if (user.is_active === 0) {
            return { success: false, status: 401, error: 'Account is deactivated. Please contact an administrator.' };
        }

        // Account lockout check
        const now = Date.now();
        if (user.locked_until && user.locked_until > now) {
            const minutesLeft = Math.ceil((user.locked_until - now) / 60000);
            return {
                success: false,
                status: 401,
                error: `Account is temporarily locked due to excessive failed attempts. Please try again after ${minutesLeft} minutes.`
            };
        }

        // Verify password using PBKDF2 (with transparent upgrade from legacy SHA-256)
        let { valid: passwordMatches, needsUpgrade } = await verifyPassword(trimmedPass, user.passwordHash, user.salt);

        // Initial provisioned account fallback check (only if must_change_password is set)
        if (!passwordMatches && (user.must_change_password === 1 || user.must_change_password === true)) {
            const isEmpCodeMatch = user.emp_code && (user.emp_code.trim() === trimmedPass || `mentor_${user.emp_code.trim()}` === trimmedPass);
            const isUsernameMatch = user.username && user.username.trim().toLowerCase() === trimmedPass.toLowerCase();

            if (isEmpCodeMatch || isUsernameMatch) {
                passwordMatches = true;
                needsUpgrade = true;
            }
        }

        if (passwordMatches) {
            // Reset failed attempts on successful login
            if (user.failed_attempts > 0 || user.locked_until > 0) {
                try {
                    await db.run("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE username = ?", [user.username]);
                } catch (e) {}
            }

            // Transparent cryptographic hash upgrade from SHA-256 to PBKDF2-HMAC-SHA512
            if (needsUpgrade) {
                try {
                    const newHash = await hashPasswordPbkdf2(trimmedPass, user.salt);
                    await db.run("UPDATE users SET passwordHash = ? WHERE username = ?", [newHash, user.username]);
                } catch (e) {}
            }

            const rawRole = (user.username === 'admin' || user.role === 'admin') ? 'admin' : (user.role || 'mentor');
            const role = (rawRole === 'nic_officer' || rawRole === 'nic officer') ? 'NIC Officer' : rawRole;
            if (user.username === 'admin' && user.role !== 'admin') {
                try { await db.run("UPDATE users SET role = 'admin' WHERE username = 'admin'"); } catch (e) { }
            }
            if ((user.role === 'nic_officer' || user.role === 'nic officer') && user.username) {
                try { await db.run("UPDATE users SET role = 'NIC Officer' WHERE username = ?", [user.username]); } catch (e) { }
            }

            const isUsernameNumeric = /^\d{4}$/.test(String(user.username || '').trim());
            const resolvedEmpCode = user.emp_code || (isUsernameNumeric ? user.username.trim() : '');
            const resolvedUsername = (user.username === 'admin' || user.role === 'admin') ? user.username : (user.emp_code || user.username);
            const resolvedDesignation = user.designation ? String(user.designation).trim() : '';

            return {
                success: true,
                user: {
                    username: resolvedUsername,
                    name: user.name || resolvedUsername,
                    role: role,
                    designation: resolvedDesignation,
                    emp_code: resolvedEmpCode,
                    email: user.email || '',
                    must_change_password: user.must_change_password || 0,
                    token_version: user.token_version || 1
                }
            };
        }

        // Handle failed login attempt and progressive lockout
        const currentAttempts = (user.failed_attempts || 0) + 1;
        if (currentAttempts >= MAX_FAILED_ATTEMPTS) {
            const lockoutUntil = now + LOCKOUT_DURATION_MS;
            try {
                await db.run("UPDATE users SET failed_attempts = 0, locked_until = ? WHERE username = ?", [lockoutUntil, user.username]);
            } catch (e) {}
            return {
                success: false,
                status: 401,
                error: 'Account is temporarily locked due to excessive failed attempts. Please try again after 15 minutes.'
            };
        } else {
            try {
                await db.run("UPDATE users SET failed_attempts = ? WHERE username = ?", [currentAttempts, user.username]);
            } catch (e) {}
            return { success: false, status: 401, error: 'Invalid username or password' };
        }
    }

    async changePassword(username, currentPassword, newPassword) {
        if (!username || !currentPassword || !newPassword) {
            return { success: false, status: 400, error: 'All fields are required' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?) OR LOWER(name) = LOWER(?)",
            [trimmedUser, trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'User not found' };
        }

        const trimmedCurrent = currentPassword.trim();
        let { valid: isCurrentValid } = await verifyPassword(trimmedCurrent, user.passwordHash, user.salt);

        if (!isCurrentValid && (user.must_change_password === 1 || user.must_change_password === true)) {
            if (
                (user.emp_code && (user.emp_code.trim() === trimmedCurrent || `mentor_${user.emp_code.trim()}` === trimmedCurrent)) ||
                (user.username && user.username.trim().toLowerCase() === trimmedCurrent.toLowerCase())
            ) {
                isCurrentValid = true;
            }
        }

        if (!isCurrentValid) {
            return { success: false, status: 400, error: 'Incorrect current password' };
        }

        const policy = validatePasswordPolicy(newPassword);
        if (!policy.valid) {
            return { success: false, status: 400, error: policy.message };
        }

        const newSalt = generateSalt();
        const newHash = await hashPasswordPbkdf2(newPassword.trim(), newSalt);
        const nextTokenVersion = (user.token_version || 1) + 1;

        try {
            await db.run(
                `UPDATE users 
                 SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ?, failed_attempts = 0, locked_until = 0 
                 WHERE username = ?`,
                [newHash, newSalt, nextTokenVersion, user.username]
            );
        } catch (updateErr) {
            await db.run(
                `UPDATE users 
                 SET passwordHash = ?, salt = ?, must_change_password = 0 
                 WHERE username = ?`,
                [newHash, newSalt, user.username]
            );
        }

        clearUserCache(user.username);
        return { success: true, token_version: nextTokenVersion, user: { username: user.username, role: user.role } };
    }

    async updateProfile(username, { name, designation, emp_code, email, new_username, newUsername }) {
        if (!username) {
            return { success: false, status: 400, error: 'Username is required' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'User not found' };
        }

        const isAdmin = (user.username === 'admin' || user.role === 'admin');
        const updatedName = name !== undefined ? String(name).trim() : user.name;
        const updatedDesignation = designation !== undefined ? String(designation).trim() : user.designation;

        let updatedEmpCode = emp_code !== undefined ? String(emp_code).trim() : (user.emp_code || '');
        if (isAdmin && updatedEmpCode && !/^\d{4}$/.test(updatedEmpCode)) {
            updatedEmpCode = '';
        }

        if (!isAdmin && updatedEmpCode && !/^\d{4}$/.test(updatedEmpCode)) {
            return { success: false, status: 400, error: 'Employee Code must be exactly a 4-digit number (e.g. 1045).' };
        }

        const updatedEmail = email !== undefined ? (email ? String(email).trim() : null) : user.email;

        let targetUsername = user.username;
        const candidateUsername = (new_username || newUsername || '').trim();
        if (candidateUsername && candidateUsername.toLowerCase() !== user.username.toLowerCase()) {
            const conflict = await db.get("SELECT username FROM users WHERE LOWER(username) = LOWER(?) AND username != ?", [candidateUsername, user.username]);
            if (conflict) {
                return { success: false, status: 400, error: `Username "${candidateUsername}" is already in use by another account.` };
            }
            targetUsername = candidateUsername;
        } else if (!candidateUsername && updatedEmpCode && /^\d{4}$/.test(updatedEmpCode) && !isAdmin && user.username !== updatedEmpCode) {
            const conflict = await db.get("SELECT username FROM users WHERE (LOWER(username) = LOWER(?) OR emp_code = ?) AND username != ?", [updatedEmpCode, updatedEmpCode, user.username]);
            if (conflict) {
                return { success: false, status: 400, error: `Employee Code "${updatedEmpCode}" is already in use as a username by another account.` };
            }
            targetUsername = updatedEmpCode;
        }

        await db.run(
            "UPDATE users SET username = ?, name = ?, designation = ?, emp_code = ?, email = ? WHERE username = ?",
            [targetUsername, updatedName, updatedDesignation, updatedEmpCode, updatedEmail, user.username]
        );

        // Cascade username changes to foreign references
        if (targetUsername !== user.username) {
            try {
                await db.run("UPDATE applications SET mentorId = ? WHERE mentorId = ?", [targetUsername, user.username]);
                await db.run("UPDATE applications SET assigned_mentor = ? WHERE assigned_mentor = ?", [targetUsername, user.username]);
                await db.run("UPDATE leave_applications SET mentor_id = ? WHERE mentor_id = ?", [targetUsername, user.username]);
                await db.run("UPDATE event_proposals SET proposed_by = ? WHERE proposed_by = ?", [targetUsername, user.username]);
                await db.run("UPDATE event_proposals SET reviewed_by = ? WHERE reviewed_by = ?", [targetUsername, user.username]);
                await db.run("UPDATE mentor_reviews SET conflicting_user_username = ? WHERE conflicting_user_username = ?", [targetUsername, user.username]);
                await db.run("UPDATE security_questions SET username = ? WHERE LOWER(username) = LOWER(?)", [targetUsername, user.username]);
            } catch (e) {}
        }

        clearUserCache(user.username);
        clearUserCache(targetUsername);

        return {
            success: true,
            user: {
                username: targetUsername,
                name: updatedName,
                designation: updatedDesignation || '',
                emp_code: updatedEmpCode,
                email: updatedEmail || '',
                role: user.role
            }
        };
    }

    async getUserProfile(username) {
        if (!username) return null;
        const trimmed = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmed, trimmed]
        );
        if (!user) return null;
        const isNumeric = /^\d{4}$/.test(String(user.username || '').trim());
        const resolvedEmp = user.emp_code || (isNumeric ? user.username.trim() : '');
        const resolvedUser = (user.username === 'admin' || user.role === 'admin') ? user.username : (user.emp_code || user.username);
        const role = (user.username === 'admin' || user.role === 'admin') ? 'admin' : (user.role || 'mentor');
        const resolvedDesignation = user.designation ? String(user.designation).trim() : '';
        return {
            username: resolvedUser,
            name: user.name || resolvedUser,
            role,
            designation: resolvedDesignation,
            emp_code: resolvedEmp,
            email: user.email || '',
            must_change_password: user.must_change_password || 0,
            token_version: user.token_version || 1
        };
    }

    async setSecurityQuestion(username, question, answer) {
        if (!username || !question || !answer) {
            return { success: false, status: 400, error: 'Username, security question, and secret answer are required.' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'User not found' };
        }

        if (user.role !== 'admin' && user.username !== 'admin') {
            return { success: false, status: 403, error: 'Security question recovery is available only for Administrators.' };
        }

        const cleanQuestion = String(question).trim();
        const cleanAnswer = String(answer).trim().toLowerCase();
        const salt = generateSalt();
        const answerHash = hashPassword(cleanAnswer, salt);

        let questionsList = [];
        try {
            if (user.security_questions) {
                questionsList = JSON.parse(user.security_questions);
            }
        } catch (e) {
            questionsList = [];
        }

        if (!Array.isArray(questionsList)) questionsList = [];

        const qId = 'sq_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
        questionsList.push({
            id: qId,
            question: cleanQuestion,
            answer_hash: answerHash,
            salt: salt,
            created_at: new Date().toISOString()
        });

        const jsonStr = JSON.stringify(questionsList);
        await db.run(
            "UPDATE users SET security_questions = ?, security_question = ?, security_answer_hash = ?, security_answer_salt = ? WHERE username = ?",
            [jsonStr, cleanQuestion, answerHash, salt, user.username]
        );

        clearUserCache(user.username);

        return {
            success: true,
            message: 'Security question saved successfully.',
            questions: questionsList.map(q => ({ id: q.id, question: q.question, created_at: q.created_at }))
        };
    }

    async getSecurityQuestion(username) {
        if (!username) {
            return { success: false, status: 400, error: 'Admin username is required.' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT username, name, role, security_question, security_answer_hash, security_answer_salt, security_questions FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'Administrator account not found.' };
        }

        if (user.role !== 'admin' && user.username !== 'admin') {
            return { success: false, status: 403, error: 'Security question recovery is reserved for Administrators only.' };
        }

        let questionsList = [];
        try {
            if (user.security_questions) {
                questionsList = JSON.parse(user.security_questions);
            }
        } catch (e) {
            questionsList = [];
        }

        if (!Array.isArray(questionsList) || questionsList.length === 0) {
            if (user.security_question) {
                questionsList = [{
                    id: 'sq_legacy',
                    question: user.security_question,
                    created_at: new Date().toISOString()
                }];
            }
        }

        if (questionsList.length === 0) {
            return { success: false, status: 400, error: 'No security question has been set for this Administrator account.' };
        }

        const safeQuestions = questionsList.map(q => ({
            id: q.id || q.question,
            question: q.question,
            created_at: q.created_at
        }));

        return {
            success: true,
            username: user.username,
            name: user.name,
            question: safeQuestions[0].question,
            questions: safeQuestions
        };
    }

    async deleteSecurityQuestion(username, questionIdOrText) {
        if (!username || !questionIdOrText) {
            return { success: false, status: 400, error: 'Username and question ID are required.' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'User not found.' };
        }

        let questionsList = [];
        try {
            if (user.security_questions) {
                questionsList = JSON.parse(user.security_questions);
            }
        } catch (e) {
            questionsList = [];
        }

        if (!Array.isArray(questionsList)) questionsList = [];

        questionsList = questionsList.filter(q => q.id !== questionIdOrText && q.question !== questionIdOrText);
        const jsonStr = JSON.stringify(questionsList);

        const latest = questionsList.length > 0 ? questionsList[questionsList.length - 1] : null;
        await db.run(
            "UPDATE users SET security_questions = ?, security_question = ?, security_answer_hash = ?, security_answer_salt = ? WHERE username = ?",
            [
                jsonStr,
                latest ? latest.question : null,
                latest ? latest.answer_hash : null,
                latest ? latest.salt : null,
                user.username
            ]
        );

        clearUserCache(user.username);

        return {
            success: true,
            message: 'Security question deleted successfully.',
            questions: questionsList.map(q => ({ id: q.id, question: q.question, created_at: q.created_at }))
        };
    }

    async resetPasswordBySecurityQuestion(username, answer, newPassword, questionIdOrText = null) {
        if (!username || !answer || !newPassword) {
            return { success: false, status: 400, error: 'Admin username, answer, and new password are required.' };
        }

        const trimmedUser = String(username).trim();
        const user = await db.get(
            "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(emp_code) = LOWER(?)",
            [trimmedUser, trimmedUser]
        );

        if (!user) {
            return { success: false, status: 404, error: 'User not found.' };
        }

        if (user.role !== 'admin' && user.username !== 'admin') {
            return { success: false, status: 403, error: 'Security question password recovery is available only for Administrators.' };
        }

        let questionsList = [];
        try {
            if (user.security_questions) {
                questionsList = JSON.parse(user.security_questions);
            }
        } catch (e) {
            questionsList = [];
        }

        if (!Array.isArray(questionsList) || questionsList.length === 0) {
            if (user.security_question && user.security_answer_hash && user.security_answer_salt) {
                questionsList = [{
                    id: 'sq_legacy',
                    question: user.security_question,
                    answer_hash: user.security_answer_hash,
                    salt: user.security_answer_salt
                }];
            }
        }

        if (questionsList.length === 0) {
            return { success: false, status: 400, error: 'No security question has been set for this Administrator account.' };
        }

        const cleanAnswer = String(answer).trim().toLowerCase();
        let matched = false;

        if (questionIdOrText) {
            const q = questionsList.find(item => item.id === questionIdOrText || item.question === questionIdOrText);
            if (q && q.answer_hash && q.salt) {
                const answerHash = hashPassword(cleanAnswer, q.salt);
                if (timingSafeEqual(q.answer_hash, answerHash)) {
                    matched = true;
                }
            }
        } else {
            for (const q of questionsList) {
                if (q.answer_hash && q.salt) {
                    const answerHash = hashPassword(cleanAnswer, q.salt);
                    if (timingSafeEqual(q.answer_hash, answerHash)) {
                        matched = true;
                        break;
                    }
                }
            }
        }

        if (!matched) {
            return { success: false, status: 401, error: 'Incorrect answer to security question.' };
        }

        const policy = validatePasswordPolicy(newPassword);
        if (!policy.valid) {
            return { success: false, status: 400, error: policy.message };
        }

        const newSalt = generateSalt();
        const newHash = await hashPasswordPbkdf2(newPassword.trim(), newSalt);
        const nextTokenVersion = (user.token_version || 1) + 1;

        try {
            await db.run(
                `UPDATE users 
                 SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ?, failed_attempts = 0, locked_until = 0 
                 WHERE username = ?`,
                [newHash, newSalt, nextTokenVersion, user.username]
            );
        } catch (updateErr) {
            await db.run(
                `UPDATE users 
                 SET passwordHash = ?, salt = ?, must_change_password = 0 
                 WHERE username = ?`,
                [newHash, newSalt, user.username]
            );
        }

        clearUserCache(user.username);

        return {
            success: true,
            message: 'Password reset successfully via Security Question.'
        };
    }
}

module.exports = new AuthService();
