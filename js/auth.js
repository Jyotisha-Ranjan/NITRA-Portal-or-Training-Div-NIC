// js/auth.js
// NITRA Hybrid Authentication and RBAC Manager - API Mode with LocalStorage Fallback

const AUTH_PREFIX = "nitra_auth_";
const AUTH_API_BASE = (typeof window !== 'undefined' && window.location.pathname.startsWith('/nitra')) ? '/nitra/api' : '/api';

const ROLES = Object.freeze({
    ADMIN: { id: "admin", name: "Admin", color: "#d9534f" },
    MENTOR: { id: "mentor", name: "Intern Mentor", color: "#0284c7" },
    NIC_OFFICER: { id: "NIC Officer", name: "NIC Officer", color: "#8b5cf6" }
});

const DEFAULT_USERS = [
    { username: "admin", password: "nitra_admin123", name: "Dr. A. K. Hota", role: "admin", designation: "Scientist-G & HOD", emp_code: "0001" }
];

class NitraAuth {
    constructor() {
        this.useLocalStorage = (window.location.protocol === 'file:');
        this.init();
    }

    async init() {
        if (this.useLocalStorage) {
            console.log("NITRA Auth initialized in LocalStorage Fallback mode.");
            const usersKey = AUTH_PREFIX + "users";
            let users = localStorage.getItem(usersKey);

            if (!users) {
                const hashedUsers = [];
                for (const user of DEFAULT_USERS) {
                    const salt = this.generateSalt();
                    const hash = await this.hashPassword(user.password, salt);
                    hashedUsers.push({
                        username: user.username,
                        passwordHash: hash,
                        salt: salt,
                        name: user.name,
                        role: user.role,
                        designation: user.designation
                    });
                }
                localStorage.setItem(usersKey, JSON.stringify(hashedUsers));
            } else {
                const parsedUsers = JSON.parse(users);
                let updated = false;
                for (let i = 0; i < parsedUsers.length; i++) {
                    if (parsedUsers[i].password) {
                        const salt = this.generateSalt();
                        parsedUsers[i].passwordHash = await this.hashPassword(parsedUsers[i].password, salt);
                        parsedUsers[i].salt = salt;
                        delete parsedUsers[i].password;
                        updated = true;
                    }
                }
                if (updated) {
                    localStorage.setItem(usersKey, JSON.stringify(parsedUsers));
                }
            }
        } else {
            console.log("NITRA Auth adapter initialized in API mode.");
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/me`, {
                    credentials: 'include'
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.success && data.user) {
                        this.setCurrentUserSession(data.user);
                        if (typeof updateLoginButton === 'function') updateLoginButton();
                        if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
                    }
                } else if (res.status === 401 || res.status === 403) {
                    this.clearSession();
                    if (typeof updateLoginButton === 'function') updateLoginButton();
                    if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
                }
            } catch (e) {
                // If API is temporarily unreachable, fallback to existing stored session
            }
        }
    }

    // Hash a password with a salt using SHA-256 (Web Crypto API)
    async hashPassword(password, salt) {
        const encoder = new TextEncoder();
        const data = encoder.encode(password + salt);
        const hashBuffer = await crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    // Generate a random 32-character hex salt
    generateSalt() {
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);
        return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    setCurrentUserSession(userObj) {
        if (!userObj) return null;
        let normalized = { ...userObj };
        if (normalized.role === 'nic_officer' || normalized.role === 'nic officer') {
            normalized.role = 'NIC Officer';
        }

        // In NITRA, username is emp_code for employee accounts
        const isUsernameNumeric = /^\d{4}$/.test(String(normalized.username || '').trim());
        if (isUsernameNumeric) {
            if (!normalized.emp_code) normalized.emp_code = normalized.username.trim();
            normalized.username = normalized.username.trim();
        } else if (normalized.emp_code && /^\d{4}$/.test(String(normalized.emp_code).trim()) && normalized.username !== 'admin' && normalized.role !== 'admin') {
            normalized.username = normalized.emp_code.trim();
        }

        // Security minimization: Store only non-sensitive display identity (AUTH-19)
        const minimalProfile = {
            username: normalized.username,
            name: normalized.name || normalized.username,
            role: normalized.role || 'mentor',
            designation: normalized.designation || '',
            emp_code: normalized.emp_code || '',
            email: normalized.email || '',
            must_change_password: normalized.must_change_password || 0
        };
        localStorage.setItem(AUTH_PREFIX + "current_user", JSON.stringify(minimalProfile));
        localStorage.setItem("nitra_user", JSON.stringify(minimalProfile));
        return minimalProfile;
    }

    getCurrentUser() {
        const userStr = localStorage.getItem(AUTH_PREFIX + "current_user") || localStorage.getItem("nitra_user");
        if (!userStr) return null;
        try {
            let parsed = JSON.parse(userStr);
            if (parsed && (parsed.role === 'nic_officer' || parsed.role === 'nic officer')) {
                parsed.role = 'NIC Officer';
            }
            if (parsed && /^\d{4}$/.test(String(parsed.username || '').trim())) {
                if (!parsed.emp_code) parsed.emp_code = parsed.username.trim();
                parsed.username = parsed.username.trim();
            } else if (parsed && parsed.emp_code && /^\d{4}$/.test(String(parsed.emp_code).trim()) && parsed.username !== 'admin' && parsed.role !== 'admin') {
                parsed.username = parsed.emp_code.trim();
            }
            return parsed;
        } catch (e) {
            return null;
        }
    }

    async login(username, password) {
        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ username, password })
                });

                if (res.ok) {
                    const data = await res.json();
                    if (data.success) {
                        const loggedUser = this.setCurrentUserSession(data.user);
                        if (typeof updateLoginButton === 'function') updateLoginButton();
                        if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
                        return { success: true, user: loggedUser };
                    }
                }

                // API was reachable but rejected the credentials — do NOT fall through to localStorage.
                // Falling through would allow a stale localStorage hash to grant access when the API said no.
                return { success: false, message: "Invalid username or password" };

            } catch (error) {
                // Network/server error only — API is unreachable, safe to fall back to localStorage
                console.warn("Backend unreachable. Falling back to LocalStorage authentication...", error);
                this.useLocalStorage = true;
                await this.init();
            }
        }

        // LocalStorage Fallback Authentication with Salted Hashes (only reached when API is unreachable)
        const users = JSON.parse(localStorage.getItem(AUTH_PREFIX + "users"));
        if (!users) return { success: false, message: "Authentication store not initialized yet. Please try again." };

        const trimmedUser = String(username).trim();
        const trimmedPass = String(password).trim();

        const userIndex = users.findIndex(u =>
            u.username === trimmedUser ||
            u.emp_code === trimmedUser ||
            (u.name && u.name.trim().toLowerCase() === trimmedUser.toLowerCase())
        );

        if (userIndex !== -1) {
            const user = users[userIndex];
            const hash = await this.hashPassword(trimmedPass, user.salt);
            let passwordMatches = (user.passwordHash === hash);

            if (!passwordMatches && (user.must_change_password === 1 || user.must_change_password === true)) {
                const isEmpCodeMatch = user.emp_code && user.emp_code.trim() === trimmedPass;
                const isNameMatch = user.name && user.name.trim().toLowerCase() === trimmedPass.toLowerCase();
                const isUsernameMatch = user.username && user.username.trim().toLowerCase() === trimmedPass.toLowerCase();

                if (isEmpCodeMatch || isNameMatch || isUsernameMatch) {
                    passwordMatches = true;
                    user.passwordHash = hash;
                    users[userIndex] = user;
                    localStorage.setItem(AUTH_PREFIX + "users", JSON.stringify(users));
                }
            }

            if (passwordMatches) {
                const userRole = (user.username === 'admin' || user.role === 'admin') ? 'admin' : (user.role || 'mentor');
                const sessionUser = {
                    username: user.username,
                    name: user.name,
                    role: userRole,
                    designation: user.designation ? user.designation.trim() : '',
                    emp_code: user.emp_code || (/^\d{4}$/.test(user.username) ? user.username : ''),
                    email: user.email || '',
                    must_change_password: user.must_change_password || 0
                };
                const loggedUser = this.setCurrentUserSession(sessionUser);
                if (typeof updateLoginButton === 'function') updateLoginButton();
                if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
                return { success: true, user: loggedUser };
            }
        }
        return { success: false, message: "Invalid username or password" };
    }

    clearSession() {
        localStorage.removeItem(AUTH_PREFIX + "current_user");
        localStorage.removeItem("nitra_user");
        localStorage.removeItem("nitra_intern_token");
        this.currentUser = null;
    }

    logout() {
        try {
            fetch(`${AUTH_API_BASE}/auth/logout`, {
                method: 'POST',
                credentials: 'include'
            }).catch(() => { });
        } catch (e) { }
        this.clearSession();
        if (typeof updateLoginButton === 'function') updateLoginButton();
        if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
    }

    // Role simulation handler for admin control desk
    switchRole(roleId) {
        const user = this.getCurrentUser();
        if (!user) return false;
        const roles = this.getRoles();
        const roleMatch = Object.values(roles).find(r => r.id === roleId);
        if (roleMatch) {
            user.role = roleId;
            localStorage.setItem(AUTH_PREFIX + "current_user", JSON.stringify(user));
            return true;
        }
        return false;
    }

    // Change password following strict security checks
    async changePassword(username, currentPassword, newPassword) {
        const policy = this.validatePassword(newPassword);
        if (!policy.valid) {
            return { success: false, message: policy.message };
        }

        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/change-password`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ username, currentPassword, newPassword })
                });

                if (res.ok) {
                    const cUser = this.getCurrentUser();
                    if (cUser && cUser.username === username) {
                        cUser.must_change_password = 0;
                        localStorage.setItem(AUTH_PREFIX + "current_user", JSON.stringify(cUser));
                    }
                    return { success: true };
                } else {
                    const errData = await res.json().catch(() => ({}));
                    return { success: false, message: errData.error || "Password change failed." };
                }
            } catch (error) {
                console.warn("Backend Change Password failed. Falling back to local storage...", error);
                this.useLocalStorage = true;
                await this.init();
            }
        }

        // LocalStorage Fallback Change Password with Salted Hashes
        const usersKey = AUTH_PREFIX + "users";
        const users = JSON.parse(localStorage.getItem(usersKey));
        if (!users) return { success: false, message: "User database not initialized." };

        const trimmedUser = String(username).trim();
        const userIndex = users.findIndex(u =>
            u.username === trimmedUser ||
            u.emp_code === trimmedUser ||
            (u.name && u.name.trim().toLowerCase() === trimmedUser.toLowerCase())
        );

        if (userIndex === -1) {
            return { success: false, message: "User not found in security database." };
        }

        const user = users[userIndex];
        const currentHash = await this.hashPassword(currentPassword.trim(), user.salt);
        let isCurrentValid = (user.passwordHash === currentHash);

        if (!isCurrentValid && (user.must_change_password === 1 || user.must_change_password === true)) {
            const trimmedCurrent = currentPassword.trim();
            if (
                (user.emp_code && user.emp_code.trim() === trimmedCurrent) ||
                (user.name && user.name.trim().toLowerCase() === trimmedCurrent.toLowerCase()) ||
                (user.username && user.username.trim().toLowerCase() === trimmedCurrent.toLowerCase())
            ) {
                isCurrentValid = true;
            }
        }

        if (!isCurrentValid) {
            return { success: false, message: "Incorrect current password." };
        }

        // Apply new salt and update hash
        const newSalt = this.generateSalt();
        const newHash = await this.hashPassword(newPassword, newSalt);

        user.passwordHash = newHash;
        user.salt = newSalt;
        user.must_change_password = 0;
        users[userIndex] = user;

        const cUser = this.getCurrentUser();
        if (cUser && cUser.username === username) {
            cUser.must_change_password = 0;
            localStorage.setItem(AUTH_PREFIX + "current_user", JSON.stringify(cUser));
        }

        localStorage.setItem(usersKey, JSON.stringify(users));
        return { success: true };
    }

    async updateProfile(profileData) {
        const cleanData = {
            ...profileData,
            emp_code: (profileData.emp_code || profileData.empCode || '').trim()
        };

        if (!this.useLocalStorage) {
            try {
                let res = await fetch(`${AUTH_API_BASE}/auth/profile`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify(cleanData)
                });
                const data = await res.json();
                if (!res.ok) {
                    return { success: false, message: data.error || 'Failed to update profile' };
                }
                const cUser = this.getCurrentUser() || {};
                if (data.user && data.user.username) cUser.username = data.user.username;
                if (data.user && data.user.name) cUser.name = data.user.name;
                else if (cleanData.name) cUser.name = cleanData.name;

                if (data.user && data.user.designation !== undefined) cUser.designation = data.user.designation;
                else if (cleanData.designation !== undefined) cUser.designation = cleanData.designation;

                cUser.emp_code = (data.user && data.user.emp_code !== undefined) ? data.user.emp_code : cleanData.emp_code;
                if (data.user && data.user.email !== undefined) cUser.email = data.user.email;
                else if (cleanData.email !== undefined) cUser.email = cleanData.email;
                const saved = this.setCurrentUserSession(cUser);
                return { success: true, user: saved || data.user || cUser };
            } catch (e) {
                console.warn("API profile update failed, using LocalStorage fallback", e);
            }
        }

        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const idx = users.findIndex(u => u.username === cleanData.username);
        if (idx !== -1) {
            if (cleanData.name) users[idx].name = cleanData.name;
            if (cleanData.designation) users[idx].designation = cleanData.designation;
            users[idx].emp_code = cleanData.emp_code;
            if (cleanData.email !== undefined) users[idx].email = cleanData.email;
            localStorage.setItem(usersKey, JSON.stringify(users));
        }

        const cUser = this.getCurrentUser() || {};
        if (cleanData.name) cUser.name = cleanData.name;
        if (cleanData.designation) cUser.designation = cleanData.designation;
        cUser.emp_code = cleanData.emp_code;
        if (cleanData.email !== undefined) cUser.email = cleanData.email;
        const saved = this.setCurrentUserSession(cUser);
        return { success: true, user: saved || cUser };
    }

    async setSecurityQuestion(username, question, answer) {
        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/security-question`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ username, question, answer })
                });
                if (res.ok) {
                    const data = await res.json();
                    this.syncLocalStorageSecurityQuestion(username, question, answer, data.questions);
                    return { success: true, message: data.message || "Security question saved successfully.", questions: data.questions };
                }
                if (res.status !== 404) {
                    const data = await res.json().catch(() => ({}));
                    return { success: false, message: data.error || 'Failed to save security question' };
                }
                console.warn("API returned 404 for setSecurityQuestion, falling back to LocalStorage.");
            } catch (e) {
                console.warn("API setSecurityQuestion failed, using LocalStorage fallback", e);
            }
        }

        return this.syncLocalStorageSecurityQuestion(username, question, answer);
    }

    async syncLocalStorageSecurityQuestion(username, question, answer, apiQuestionsList = null) {
        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const idx = users.findIndex(u => u.username && u.username.toLowerCase() === String(username).toLowerCase());

        let questionsList = [];
        if (idx !== -1) {
            const user = users[idx];
            try {
                if (user.security_questions) questionsList = JSON.parse(user.security_questions);
            } catch (e) { questionsList = []; }
            if (!Array.isArray(questionsList)) questionsList = [];

            const salt = user.security_answer_salt || this.generateSalt();
            const hash = await this.hashPassword(String(answer).trim().toLowerCase(), salt);
            const qClean = String(question).trim();

            const existingIdx = questionsList.findIndex(q => q.question.toLowerCase() === qClean.toLowerCase());
            const entryId = existingIdx >= 0 ? questionsList[existingIdx].id : ('sq_' + Date.now());

            const newEntry = {
                id: entryId,
                question: qClean,
                answer_hash: hash,
                salt: salt,
                created_at: new Date().toISOString()
            };

            if (existingIdx >= 0) {
                questionsList[existingIdx] = newEntry;
            } else {
                questionsList.push(newEntry);
            }

            user.security_questions = JSON.stringify(questionsList);
            user.security_question = qClean;
            user.security_answer_hash = hash;
            user.security_answer_salt = salt;
            users[idx] = user;
            localStorage.setItem(usersKey, JSON.stringify(users));
        }

        const safeQuestions = (apiQuestionsList && Array.isArray(apiQuestionsList))
            ? apiQuestionsList
            : questionsList.map(q => ({ id: q.id, question: q.question, created_at: q.created_at }));

        return {
            success: true,
            message: "Security question saved successfully.",
            questions: safeQuestions
        };
    }

    async getSecurityQuestion(username) {
        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/security-question/${encodeURIComponent(username)}`, {
                    credentials: 'include'
                });
                if (res.ok) {
                    const data = await res.json();
                    return { success: true, data: data.data || data };
                }
                if (res.status !== 404) {
                    const data = await res.json().catch(() => ({}));
                    return { success: false, message: data.error || 'Security question not found' };
                }
                console.warn("API returned 404 for getSecurityQuestion, falling back to LocalStorage.");
            } catch (e) {
                console.warn("API getSecurityQuestion failed, using LocalStorage fallback", e);
            }
        }

        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const user = users.find(u => u.username && u.username.toLowerCase() === String(username).toLowerCase());
        if (!user) {
            return { success: false, message: "Administrator account not found." };
        }

        let questionsList = [];
        try {
            if (user.security_questions) questionsList = JSON.parse(user.security_questions);
        } catch (e) { questionsList = []; }

        if (!Array.isArray(questionsList) || questionsList.length === 0) {
            if (user.security_question) {
                questionsList = [{ id: 'sq_legacy', question: user.security_question, created_at: new Date().toISOString() }];
            }
        }

        if (questionsList.length === 0) {
            return { success: false, message: "No security question configured for this Administrator account." };
        }

        const safeQuestions = questionsList.map(q => ({ id: q.id || q.question, question: q.question, created_at: q.created_at }));
        return {
            success: true,
            data: {
                username: user.username,
                name: user.name,
                question: safeQuestions[0].question,
                questions: safeQuestions
            }
        };
    }

    async deleteSecurityQuestion(username, questionId) {
        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/security-question/${encodeURIComponent(username)}/${encodeURIComponent(questionId)}/delete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({})
                });
                if (res.ok) {
                    const data = await res.json();
                    this.syncLocalStorageDeleteQuestion(username, questionId);
                    return { success: true, message: data.message || 'Security question deleted successfully.', questions: data.questions };
                }
                if (res.status !== 404) {
                    const data = await res.json().catch(() => ({}));
                    return { success: false, message: data.error || 'Failed to delete security question' };
                }
                console.warn("API returned 404 for deleteSecurityQuestion, falling back to LocalStorage.");
            } catch (e) {
                console.warn("API deleteSecurityQuestion failed, using LocalStorage fallback", e);
            }
        }

        return this.syncLocalStorageDeleteQuestion(username, questionId);
    }

    syncLocalStorageDeleteQuestion(username, questionId) {
        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const idx = users.findIndex(u => u.username && u.username.toLowerCase() === String(username).toLowerCase());
        if (idx !== -1) {
            const user = users[idx];
            let questionsList = [];
            try {
                if (user.security_questions) questionsList = JSON.parse(user.security_questions);
            } catch (e) { questionsList = []; }
            if (Array.isArray(questionsList)) {
                questionsList = questionsList.filter(q => q.id !== questionId && q.question !== questionId);
                user.security_questions = JSON.stringify(questionsList);
                const latest = questionsList.length > 0 ? questionsList[questionsList.length - 1] : null;
                user.security_question = latest ? latest.question : null;
                user.security_answer_hash = latest ? latest.answer_hash : null;
                user.security_answer_salt = latest ? latest.salt : null;
                users[idx] = user;
                localStorage.setItem(usersKey, JSON.stringify(users));
                return {
                    success: true,
                    message: "Security question deleted successfully.",
                    questions: questionsList.map(q => ({ id: q.id, question: q.question, created_at: q.created_at }))
                };
            }
        }
        return { success: true, message: "Security question deleted." };
    }

    async resetBySecurityQuestion(username, answer, newPassword, questionId = null) {
        if (!this.useLocalStorage) {
            try {
                const res = await fetch(`${AUTH_API_BASE}/auth/reset-by-security-question`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ username, answer, newPassword, questionId })
                });
                if (res.ok) {
                    const data = await res.json();
                    await this.syncLocalStoragePasswordReset(username, newPassword);
                    return { success: true, message: data.message || "Password reset successfully via Security Question." };
                }
                if (res.status !== 404) {
                    const data = await res.json().catch(() => ({}));
                    return { success: false, message: data.error || 'Failed to reset password' };
                }
                console.warn("API returned 404 for resetBySecurityQuestion, falling back to LocalStorage.");
            } catch (e) {
                console.warn("API resetBySecurityQuestion failed, using LocalStorage fallback", e);
            }
        }

        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const idx = users.findIndex(u => u.username && u.username.toLowerCase() === String(username).toLowerCase());
        if (idx === -1) {
            return { success: false, message: "Administrator account not found." };
        }
        const user = users[idx];

        let questionsList = [];
        try {
            if (user.security_questions) questionsList = JSON.parse(user.security_questions);
        } catch (e) { questionsList = []; }

        if (!Array.isArray(questionsList) || questionsList.length === 0) {
            if (user.security_question && user.security_answer_hash && user.security_answer_salt) {
                questionsList = [{ id: 'sq_legacy', question: user.security_question, answer_hash: user.security_answer_hash, salt: user.security_answer_salt }];
            }
        }

        if (questionsList.length === 0) {
            return { success: false, message: "No security question configured for this Administrator account." };
        }

        const cleanAnswer = String(answer).trim().toLowerCase();
        let matched = false;

        if (questionId) {
            const q = questionsList.find(item => item.id === questionId || item.question === questionId);
            if (q && q.answer_hash && q.salt) {
                const testHash = await this.hashPassword(cleanAnswer, q.salt);
                if (testHash === q.answer_hash) matched = true;
            }
        } else {
            for (const q of questionsList) {
                if (q.answer_hash && q.salt) {
                    const testHash = await this.hashPassword(cleanAnswer, q.salt);
                    if (testHash === q.answer_hash) {
                        matched = true;
                        break;
                    }
                }
            }
        }

        if (!matched) {
            return { success: false, message: "Incorrect answer to security question." };
        }

        await this.syncLocalStoragePasswordReset(username, newPassword);
        return { success: true, message: "Password reset successfully via Security Question." };
    }

    async syncLocalStoragePasswordReset(username, newPassword) {
        const usersKey = AUTH_PREFIX + "users";
        let users = JSON.parse(localStorage.getItem(usersKey) || '[]');
        const idx = users.findIndex(u => u.username && u.username.toLowerCase() === String(username).toLowerCase());
        if (idx !== -1) {
            const user = users[idx];
            const newSalt = this.generateSalt();
            const newHash = await this.hashPassword(newPassword, newSalt);
            user.passwordHash = newHash;
            user.salt = newSalt;
            user.must_change_password = 0;
            users[idx] = user;
            localStorage.setItem(usersKey, JSON.stringify(users));
        }
    }

    // Strict Password Policy Validator
    validatePassword(password) {
        const minLength = 8;
        const hasUppercase = /[A-Z]/.test(password);
        const hasLowercase = /[a-z]/.test(password);
        const hasNumber = /[0-9]/.test(password);
        const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);

        if (password.length < minLength) {
            return { valid: false, message: "Password must be at least 8 characters long." };
        }
        if (!hasUppercase) {
            return { valid: false, message: "Password must contain at least one uppercase letter (A-Z)." };
        }
        if (!hasLowercase) {
            return { valid: false, message: "Password must contain at least one lowercase letter (a-z)." };
        }
        if (!hasNumber) {
            return { valid: false, message: "Password must contain at least one number (0-9)." };
        }
        if (!hasSpecial) {
            return { valid: false, message: "Password must contain at least one special character (e.g. !, @, #, $, %)." };
        }
        return { valid: true };
    }

    // RBAC Checks
    hasAccess(module) {
        const user = this.getCurrentUser();
        if (!user) return false;

        let role = user.role;
        if (role === 'nic_officer' || role === 'nic officer') {
            role = 'NIC Officer';
        }

        // Admin gets access to all modules
        if (role === "admin") return true;

        switch (module) {
            case "nitra":
            case "dashboard":
                return true;

            case "internship_admin":
                return ["intern_admin", "approving_authority", "viewer"].includes(role);

            case "assigned_interns":
            case "mentor_evaluations":
                return role === "mentor";

            case "training_admin":
                return ["training_admin", "viewer"].includes(role);

            case "event_manager":
                return ["event_manager", "viewer"].includes(role);

            case "tech_partner":
                return ["tech_partner_coord", "viewer"].includes(role);

            case "content_management":
                return ["content_manager"].includes(role);

            case "master_data":
            case "system":
            case "access_management":
            case "access":
                return role === "admin";

            case "approvals":
                return ["approving_authority", "intern_admin", "tech_partner_coord"].includes(role);

            case "proposals":
                return role === "admin";
            case "propose_event":
                return role === "mentor" || role === "NIC Officer";
            case "reports":
                return true;

            default:
                return false;
        }
    }

    getRoles() {
        return ROLES;
    }
}

const auth = new NitraAuth();
window.auth = auth;
window.nitraAuth = auth; // Both window.auth and window.nitraAuth point to canonical instance

// Re-verify session on navigation / back-forward cache restore / tab focus
function verifySessionContinuity() {
    if (window.auth && !window.auth.useLocalStorage) {
        fetch(`${AUTH_API_BASE}/auth/me`, { credentials: 'include' }).then(res => {
            if (!res.ok && (res.status === 401 || res.status === 403)) {
                window.auth.clearSession();
                if (typeof updateLoginButton === 'function') updateLoginButton();
                if (typeof updateNavbarVisibility === 'function') updateNavbarVisibility();
                if (typeof window !== 'undefined' && window.location.hash.startsWith('#admin')) {
                    window.location.hash = '#home';
                }
            }
        }).catch(() => {});
    }
}
window.addEventListener('pageshow', verifySessionContinuity);
window.addEventListener('focus', verifySessionContinuity);
