// services/intern.service.js
// Business logic for intern accounts lifecycle, authentication, credentials, OTP password reset, and expiration cleanup

const db = require('../config/database');
const config = require('../config/app.config');
const {
    hashPassword,
    hashPasswordPbkdf2,
    verifyPassword,
    dummyVerifyPassword,
    generateSalt,
    generateSecureOtp,
    timingSafeEqual,
    validatePasswordPolicy
} = require('../utils/crypto.util');
const emailService = require('./email.service');
const passwordRecoveryService = require('./passwordRecovery.service');
const { clearUserCache } = require('../middleware/auth.middleware');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

class InternService {
    async createInternAccount(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');

        const app = await db.get("SELECT * FROM applications WHERE id = ?", [applicationId]);
        if (!app) {
            throw new Error(`Application "${applicationId}" not found.`);
        }

        const existing = await db.get("SELECT * FROM interns WHERE application_id = ?", [applicationId]);
        if (existing) {
            return {
                id: existing.id,
                application_id: existing.application_id,
                status: existing.status,
                must_change_password: existing.must_change_password,
                alreadyExisted: true
            };
        }

        const internId = `intern_${Date.now()}_${generateSecureOtp(4)}`;
        const defaultPassword = (config.INTERN && config.INTERN.DEFAULT_PASSWORD) || 'nitraintern';
        const salt = generateSalt();
        const hash = await hashPasswordPbkdf2(defaultPassword, salt);
        const now = new Date().toISOString();

        try {
            await db.run(
                `INSERT INTO interns (id, application_id, passwordHash, salt, must_change_password, created_at, status, token_version, failed_attempts, locked_until)
                 VALUES (?, ?, ?, ?, 1, ?, 'active', 1, 0, 0)`,
                [internId, applicationId, hash, salt, now]
            );
        } catch (insertErr) {
            await db.run(
                `INSERT INTO interns (id, application_id, passwordHash, salt, must_change_password, created_at, status)
                 VALUES (?, ?, ?, ?, 1, ?, 'active')`,
                [internId, applicationId, hash, salt, now]
            );
        }

        console.log(`[Intern Service] Created account for ${applicationId} (Intern ID: ${internId})`);

        return {
            id: internId,
            application_id: applicationId,
            status: 'active',
            must_change_password: 1
        };
    }

    async authenticateIntern(applicationId, password) {
        if (!applicationId || !password) {
            return { success: false, error: 'Application ID and Password are required.' };
        }

        const cleanAppId = String(applicationId).trim();
        const cleanPassword = String(password).trim();

        const intern = await db.get("SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)", [cleanAppId]);
        if (!intern) {
            await dummyVerifyPassword();
            return { success: false, error: 'Invalid Application ID or Password.' };
        }

        if (intern.status === 'removed') {
            return { success: false, error: 'This intern account has been removed.' };
        }

        if (intern.status === 'expired' && intern.expires_at) {
            if (new Date(intern.expires_at) <= new Date()) {
                return { success: false, error: 'This intern account tenure has expired. Please contact administration.' };
            }
        }

        // Account lockout check
        const now = Date.now();
        if (intern.locked_until && intern.locked_until > now) {
            const minutesLeft = Math.ceil((intern.locked_until - now) / 60000);
            return {
                success: false,
                error: `Account is temporarily locked due to excessive failed attempts. Please try again after ${minutesLeft} minutes.`
            };
        }

        const { valid: passwordMatches, needsUpgrade } = await verifyPassword(cleanPassword, intern.passwordHash, intern.salt);

        if (passwordMatches) {
            // Reset failed attempts on success
            if (intern.failed_attempts > 0 || intern.locked_until > 0) {
                try {
                    await db.run("UPDATE interns SET failed_attempts = 0, locked_until = 0 WHERE id = ?", [intern.id]);
                } catch (e) {}
            }

            // Transparent upgrade from legacy SHA-256 to PBKDF2
            if (needsUpgrade) {
                try {
                    const newHash = await hashPasswordPbkdf2(cleanPassword, intern.salt);
                    await db.run("UPDATE interns SET passwordHash = ? WHERE id = ?", [newHash, intern.id]);
                } catch (e) {}
            }

            const app = await db.get("SELECT * FROM applications WHERE id = ?", [intern.application_id]);

            return {
                success: true,
                intern: {
                    id: intern.id,
                    application_id: intern.application_id,
                    must_change_password: Boolean(intern.must_change_password),
                    status: intern.status,
                    created_at: intern.created_at,
                    token_version: intern.token_version || 1
                },
                application: app || { id: intern.application_id, name: 'Intern' }
            };
        }

        // Handle failed login attempt
        const currentAttempts = (intern.failed_attempts || 0) + 1;
        if (currentAttempts >= MAX_FAILED_ATTEMPTS) {
            const lockoutUntil = now + LOCKOUT_DURATION_MS;
            try {
                await db.run("UPDATE interns SET failed_attempts = 0, locked_until = ? WHERE id = ?", [lockoutUntil, intern.id]);
            } catch (e) {}
            return {
                success: false,
                error: 'Account is temporarily locked due to excessive failed attempts. Please try again after 15 minutes.'
            };
        } else {
            try {
                await db.run("UPDATE interns SET failed_attempts = ? WHERE id = ?", [currentAttempts, intern.id]);
            } catch (e) {}
            return { success: false, error: 'Invalid Application ID or Password.' };
        }
    }

    async changePassword(applicationId, oldPassword, newPassword) {
        if (!applicationId || !oldPassword || !newPassword) {
            throw new Error('Application ID, current password, and new password are required.');
        }

        const cleanAppId = String(applicationId).trim();
        const intern = await db.get("SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)", [cleanAppId]);
        if (!intern) {
            throw new Error('Intern account not found.');
        }

        const { valid: isOldValid } = await verifyPassword(String(oldPassword).trim(), intern.passwordHash, intern.salt);
        if (!isOldValid) {
            throw new Error('Current password does not match.');
        }

        const policy = validatePasswordPolicy(newPassword);
        if (!policy.valid) {
            throw new Error(policy.message);
        }

        const newSalt = generateSalt();
        const newHash = await hashPasswordPbkdf2(String(newPassword).trim(), newSalt);
        const nextTokenVersion = (intern.token_version || 1) + 1;

        try {
            await db.run(
                `UPDATE interns 
                 SET passwordHash = ?, salt = ?, must_change_password = 0, token_version = ?, failed_attempts = 0, locked_until = 0 
                 WHERE id = ?`,
                [newHash, newSalt, nextTokenVersion, intern.id]
            );
        } catch (updateErr) {
            await db.run(
                `UPDATE interns 
                 SET passwordHash = ?, salt = ?, must_change_password = 0 
                 WHERE id = ?`,
                [newHash, newSalt, intern.id]
            );
        }

        clearUserCache(intern.application_id);
        return { success: true, message: 'Password changed successfully.', token_version: nextTokenVersion };
    }

    async requestPasswordReset(applicationId) {
        const res = await passwordRecoveryService.requestOtp({ identifier: applicationId });
        if (!res.success) {
            throw new Error(res.error || 'Failed to request password reset');
        }
        return res;
    }

    async resetPasswordWithOTP(applicationId, otp, newPassword) {
        const verifyRes = await passwordRecoveryService.verifyOtp({ identifier: applicationId, otp });
        if (!verifyRes.success) {
            throw new Error(verifyRes.error || 'Verification failed');
        }

        const resetRes = await passwordRecoveryService.resetPassword({
            resetGrant: verifyRes.resetGrant,
            newPassword
        });
        if (!resetRes.success) {
            throw new Error(resetRes.error || 'Password reset failed');
        }

        return resetRes;
    }

    async getInternProfile(applicationId) {
        if (!applicationId) throw new Error('Application ID is required');

        const app = await db.get("SELECT * FROM applications WHERE LOWER(id) = LOWER(?)", [applicationId]);
        if (!app) throw new Error('Application record not found.');

        const intern = await db.get("SELECT * FROM interns WHERE LOWER(application_id) = LOWER(?)", [applicationId]);

        return {
            applicationId: app.id,
            name: app.name,
            dob: app.dob,
            gender: app.gender,
            mobile: app.mobile,
            email: app.email,
            location: app.location,
            techInterest: app.techInterest,
            branch: app.branch,
            institution: app.institution,
            qualification: app.qualification,
            regNo: app.regNo,
            semester: app.semester,
            cgpa: app.cgpa,
            startDate: app.startDate,
            endDate: app.endDate,
            duration: app.duration,
            status: app.status,
            assignedMentor: app.assigned_mentor,
            mentorId: app.mentorId,
            projectDetails: app.projectDetails,
            address: app.address,
            state: app.state,
            district: app.district,
            appliedDate: app.appliedDate,
            must_change_password: intern ? Boolean(intern.must_change_password) : false,
            accountStatus: intern ? intern.status : 'inactive',
            accountCreatedAt: intern ? intern.created_at : null
        };
    }

    async markForRemoval(applicationId) {
        if (!applicationId) return;
        const delayDays = (config.INTERN && config.INTERN.CLEANUP_DELAY_DAYS) || 15;
        const expiresAt = new Date(Date.now() + delayDays * 24 * 60 * 60 * 1000).toISOString();
        await db.run(
            "UPDATE interns SET expires_at = ?, status = 'expired' WHERE application_id = ?",
            [expiresAt, applicationId]
        );
        console.log(`[Intern Service] Marked ${applicationId} for removal at ${expiresAt}`);
    }

    async cleanupExpiredInterns() {
        const now = new Date().toISOString();
        const expired = await db.all(
            "SELECT id, application_id FROM interns WHERE status = 'expired' AND expires_at <= ?",
            [now]
        );

        if (expired && expired.length > 0) {
            for (const item of expired) {
                await db.run("DELETE FROM interns WHERE id = ?", [item.id]);
                console.log(`[Cleanup] Removed expired intern record ${item.id} (${item.application_id})`);
            }
            return { success: true, count: expired.length };
        }
        return { success: true, count: 0 };
    }
}

module.exports = new InternService();
