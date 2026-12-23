// tests/username_empcode.test.js
// Automated verification suite for Designation independence and Username=emp_code migration

const http = require('http');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const TEST_DB = path.join(__dirname, 'test_username_empcode.db');
process.env.NODE_ENV = 'test';
process.env.DB_PATH = TEST_DB;

let server;
let baseUrl;
let dbHelper;

function makeRequest(method, endpoint, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const url = new URL(endpoint, baseUrl);
        const options = {
            method: method.toUpperCase(),
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {
                    parsed = data;
                }
                resolve({ status: res.statusCode, headers: res.headers, body: parsed });
            });
        });

        req.on('error', reject);
        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

let passedTests = 0;
let failedTests = 0;

async function test(title, fn) {
    try {
        await fn();
        console.log(`  ✓ ${title}`);
        passedTests++;
    } catch (err) {
        console.error(`  ✗ ${title}: ${err.message}`);
        failedTests++;
    }
}

async function runTests() {
    console.log('========================================================================');
    console.log('   DESIGNATION INDEPENDENCE & USERNAME=EMP_CODE TEST SUITE');
    console.log('========================================================================');

    // Clean up old test db
    for (const ext of ['', '-wal', '-shm', '-journal']) {
        if (fs.existsSync(TEST_DB + ext)) {
            try { fs.unlinkSync(TEST_DB + ext); } catch (e) {}
        }
    }

    const { initializeDatabase } = require('../models');
    dbHelper = require('../config/database');
    await initializeDatabase(true);

    const express = require('express');
    const app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    const routes = require('../routes');
    app.use('/api', routes);

    await new Promise((resolve) => {
        server = app.listen(0, () => {
            const port = server.address().port;
            baseUrl = `http://127.0.0.1:${port}`;
            resolve();
        });
    });

    console.log('\n--- SECTION 1: FIX 1 - DESIGNATION INDEPENDENCE FROM ROLE ---');

    // 1.1 Create NIC Officer with specific designation ("Scientist-C")
    await test('NIC Officer creation stores Designation and Role as independent values', async () => {
        const res = await makeRequest('POST', '/api/users', {
            name: 'Shri Rajesh Nayak',
            emp_code: '4111',
            role: 'nic_officer',
            designation: 'Scientist-C',
            email: 'rajesh.nayak@nic.in'
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(res.status, 201);
        assert.strictEqual(res.body.success, true);
        assert.strictEqual(res.body.role, 'nic_officer');
        assert.strictEqual(res.body.designation, 'Scientist-C');
        assert.strictEqual(res.body.emp_code, '4111');
        assert.strictEqual(res.body.username, '4111', 'Username must be equal to emp_code');

        const dbUser = await dbHelper.get("SELECT * FROM users WHERE username = '4111'");
        assert.strictEqual(dbUser.role, 'nic_officer');
        assert.strictEqual(dbUser.designation, 'Scientist-C');
    });

    // 1.2 Login as NIC Officer returns independent designation
    await test('Login returns stored designation without overwriting with role name ("NIC Officer")', async () => {
        const res = await makeRequest('POST', '/api/auth/login', {
            username: '4111',
            password: '4111'
        });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.success, true);
        assert.strictEqual(res.body.user.role, 'nic_officer');
        assert.strictEqual(res.body.user.designation, 'Scientist-C', 'Designation must not be overwritten by role label');
        assert.strictEqual(res.body.user.username, '4111');
    });

    // 1.3 Profile update preserves designation
    await test('Profile update preserves designation when other fields are edited', async () => {
        const res = await makeRequest('POST', '/api/auth/profile', {
            username: '4111',
            name: 'Shri Rajesh Nayak (Updated)',
            email: 'rajesh.updated@nic.in'
        }, { 'x-user-role': 'nic_officer' });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.user.designation, 'Scientist-C', 'Designation must be preserved on profile update');

        const dbUser = await dbHelper.get("SELECT designation FROM users WHERE username = '4111'");
        assert.strictEqual(dbUser.designation, 'Scientist-C');
    });

    // 1.4 Profile update explicitly updating designation
    await test('Profile update can edit designation independently from role', async () => {
        const res = await makeRequest('POST', '/api/auth/profile', {
            username: '4111',
            designation: 'Technical Director',
            emp_code: '4111'
        }, { 'x-user-role': 'nic_officer' });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.user.designation, 'Technical Director');
        assert.strictEqual(res.body.user.role, 'nic_officer');
    });

    // 1.5 Auto-promotion of NIC Officer to Mentor upon intern assignment preserves designation
    await test('Auto-promotion updates role from nic_officer to mentor while preserving designation', async () => {
        const apps = await dbHelper.all("SELECT id FROM applications");
        assert.ok(apps && apps.length > 0, 'Seeded applications must exist');
        const targetAppId = apps[0].id;

        // Assign '4111' (Rajesh Nayak, role=nic_officer, designation='Technical Director') as mentor
        const assignRes = await makeRequest('POST', `/api/applications/${targetAppId}/status`, {
            status: 'Approved',
            mentorId: '4111',
            remarks: 'Assigned to Rajesh Nayak'
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(assignRes.status, 200);

        const promotedUser = await dbHelper.get("SELECT role, designation FROM users WHERE username = '4111'");
        assert.strictEqual(promotedUser.role, 'mentor', 'User must be auto-promoted to mentor');
        assert.strictEqual(promotedUser.designation, 'Technical Director', 'Designation must NOT be overwritten during auto-promotion');
    });

    // 1.6 User creation with genuinely empty designation
    await test('User creation with empty designation stores empty string and never defaults to role name', async () => {
        const res = await makeRequest('POST', '/api/users', {
            name: 'Smt. Minati Sahu',
            emp_code: '4112',
            role: 'nic_officer',
            designation: ''
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(res.status, 201);
        assert.strictEqual(res.body.designation, '', 'Designation must not default to role label');

        const dbUser = await dbHelper.get("SELECT designation FROM users WHERE username = '4112'");
        assert.strictEqual(dbUser.designation, '');
    });

    // 1.7 Bulk import preserves real designation without defaulting to role
    await test('Bulk import preserves each mentor designation and provisions username=emp_code', async () => {
        const rows = [
            {
                "Name of Mentor": "Dr. Prasant Rout",
                "Employee Code": "4113",
                "Designation": "Scientist-F",
                "Role": "mentor",
                "Email": "prasant.rout@nic.in"
            },
            {
                "Name of Mentor": "Smt. Sunita Das",
                "Employee Code": "4114",
                "Designation": "Senior Systems Analyst",
                "Role": "nic_officer",
                "Email": "sunita.das@nic.in"
            }
        ];

        const res = await makeRequest('POST', '/api/admin/mentors/bulk-import', { rows }, { 'x-user-role': 'admin' });
        assert.strictEqual(res.status, 200);

        const user1 = await dbHelper.get("SELECT * FROM users WHERE username = '4113'");
        assert.strictEqual(user1.username, '4113');
        assert.strictEqual(user1.emp_code, '4113');
        assert.strictEqual(user1.designation, 'Scientist-F');

        const user2 = await dbHelper.get("SELECT * FROM users WHERE username = '4114'");
        assert.strictEqual(user2.username, '4114');
        assert.strictEqual(user2.emp_code, '4114');
        assert.strictEqual(user2.designation, 'Senior Systems Analyst');
    });

    console.log('\n--- SECTION 2: FIX 2 - USE EMP_CODE AS USERNAME ---');

    // 2.1 Username equals emp_code on account creation
    await test('Creating an account sets username equal to emp_code (no name-derived slugs)', async () => {
        const res = await makeRequest('POST', '/api/users', {
            name: 'Shri Amitabh Ray',
            emp_code: '4220',
            role: 'mentor',
            designation: 'Joint Director'
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(res.status, 201);
        assert.strictEqual(res.body.username, '4220');
        assert.strictEqual(res.body.emp_code, '4220');

        const user = await dbHelper.get("SELECT username, emp_code FROM users WHERE username = '4220'");
        assert.ok(user, 'User must be found with primary key = 4220');
        assert.strictEqual(user.username, user.emp_code);
    });

    // 2.2 Rejection of invalid non-4-digit employee codes
    await test('Enforces 4-digit numeric pattern for employee codes on user creation', async () => {
        const resShort = await makeRequest('POST', '/api/users', {
            name: 'Test Invalid',
            emp_code: '123'
        }, { 'x-user-role': 'admin' });
        assert.strictEqual(resShort.status, 400);

        const resAlpha = await makeRequest('POST', '/api/users', {
            name: 'Test Alpha',
            emp_code: '12AB'
        }, { 'x-user-role': 'admin' });
        assert.strictEqual(resAlpha.status, 400);
    });

    // 2.3 Duplicate emp_code handling
    await test('Duplicate emp_code is isolated to review queue and prevents duplicate user account', async () => {
        const res = await makeRequest('POST', '/api/users', {
            name: 'Another User With Same Code',
            emp_code: '4220', // already in use by Amitabh Ray
            role: 'mentor',
            designation: 'Scientist-E'
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.inReview, true);

        const usersWith4220 = await dbHelper.all("SELECT * FROM users WHERE emp_code = '4220'");
        assert.strictEqual(usersWith4220.length, 1, 'Only original user must exist in users table');
    });

    // 2.4 Login with emp_code works
    await test('Login with emp_code and default initial password works', async () => {
        const res = await makeRequest('POST', '/api/auth/login', {
            username: '4220',
            password: '4220'
        });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.success, true);
        assert.strictEqual(res.body.user.username, '4220');
        assert.strictEqual(res.body.user.emp_code, '4220');
        assert.strictEqual(res.body.user.name, 'Shri Amitabh Ray');
    });

    // 2.5 Admin can log in with both 'admin' and emp_code '0001'
    await test('Admin account can authenticate with both "admin" and "0001"', async () => {
        const resByName = await makeRequest('POST', '/api/auth/login', {
            username: 'admin',
            password: 'nitra_admin123'
        });
        assert.strictEqual(resByName.status, 200);
        assert.strictEqual(resByName.body.user.username, 'admin');

        const resByCode = await makeRequest('POST', '/api/auth/login', {
            username: '0001',
            password: 'nitra_admin123'
        });
        assert.strictEqual(resByCode.status, 200);
        assert.strictEqual(resByCode.body.user.username, 'admin');
    });

    console.log('\n--- SECTION 3: PASSWORD RESET & SECURITY QUESTIONS WITH EMP_CODE ---');

    // 3.1 Admin password reset using emp_code as :username param
    await test('Admin resets password for user using emp_code in route parameter', async () => {
        const res = await makeRequest('POST', '/api/users/4220/password', {
            newPassword: 'NewPassword@2026'
        }, { 'x-user-role': 'admin' });

        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.body.success, true);

        // Verify login with new password
        const loginRes = await makeRequest('POST', '/api/auth/login', {
            username: '4220',
            password: 'NewPassword@2026'
        });
        assert.strictEqual(loginRes.status, 200);
    });

    // 3.2 Security questions can be retrieved and reset using emp_code ('0001')
    await test('Security question recovery works with emp_code "0001"', async () => {
        // Set security question for admin
        const setRes = await makeRequest('POST', '/api/auth/security-question', {
            username: 'admin',
            question: 'What is your primary state centre?',
            answer: 'Bhubaneswar'
        }, { 'x-user-role': 'admin' });
        assert.strictEqual(setRes.status, 200);

        // Retrieve question using emp_code '0001'
        const getRes = await makeRequest('GET', '/api/auth/security-question/0001');
        assert.strictEqual(getRes.status, 200);
        assert.strictEqual(getRes.body.success, true);
        assert.strictEqual(getRes.body.data.username, 'admin');

        // Reset password using emp_code '0001'
        const resetRes = await makeRequest('POST', '/api/auth/reset-by-security-question', {
            username: '0001',
            answer: 'bhubaneswar',
            newPassword: 'RecoveredPassword@2026'
        });
        assert.strictEqual(resetRes.status, 200);

        // Verify login with recovered password
        const loginRes = await makeRequest('POST', '/api/auth/login', {
            username: 'admin',
            password: 'RecoveredPassword@2026'
        });
        assert.strictEqual(loginRes.status, 200);
    });

    console.log('\n--- SECTION 4: SAFE IDEMPOTENT MIGRATION & REFERENCE CASCADING ---');

    // 4.1 Seed a legacy user whose username was name-derived, with foreign references
    await test('Migration safely updates legacy users (username=emp_code) and cascades all child references', async () => {
        const { hashPassword, generateSalt } = require('../utils/crypto.util');
        const salt = generateSalt();
        const hash = hashPassword('LegacyPass@123', salt);

        // Insert legacy user
        await dbHelper.run(
            "INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ['legacy_officer', hash, salt, 'Legacy Officer', 'mentor', 'Senior Scientist', '4333', 'legacy@nic.in']
        );

        // Insert referencing records
        await dbHelper.run(
            `INSERT INTO applications (id, name, status, mentorId, assigned_mentor) VALUES (?, ?, ?, ?, ?)`,
            ['app_mig_01', 'Student One', 'Approved', 'legacy_officer', 'legacy_officer']
        );

        await dbHelper.run(
            `INSERT INTO leave_applications (id, application_id, start_date, end_date, reason, total_days, status, mentor_id, applied_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ['leave_mig_01', 'app_mig_01', '2026-11-10', '2026-11-12', 'Fever', 3, 'pending', 'legacy_officer', new Date().toISOString()]
        );

        await dbHelper.run(
            `INSERT INTO event_proposals (id, type, payload, proposed_by, proposed_by_role, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            ['prop_mig_01', 'bootcamp', '{}', 'legacy_officer', 'mentor', new Date().toISOString()]
        );

        await dbHelper.run(
            `INSERT INTO mentor_reviews (id, name, emp_code, conflicting_user_username, conflict_reason, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            ['rev_mig_01', 'Conflict Name', '9999', 'legacy_officer', 'Duplicate test', new Date().toISOString()]
        );

        // Run createSchema which contains the migration
        const { createSchema } = require('../models/schema');
        await createSchema(dbHelper);

        // Verify user username was migrated to '4333'
        const migratedUser = await dbHelper.get("SELECT * FROM users WHERE username = '4333'");
        assert.ok(migratedUser, "User must now have username = '4333'");
        assert.strictEqual(migratedUser.name, 'Legacy Officer');
        assert.strictEqual(migratedUser.designation, 'Senior Scientist');

        const oldUser = await dbHelper.get("SELECT * FROM users WHERE username = 'legacy_officer'");
        assert.strictEqual(oldUser, undefined, "Old username 'legacy_officer' must no longer exist");

        // Verify foreign references cascaded
        const app = await dbHelper.get("SELECT mentorId, assigned_mentor FROM applications WHERE id = 'app_mig_01'");
        assert.strictEqual(app.mentorId, '4333');
        assert.strictEqual(app.assigned_mentor, '4333');

        const leave = await dbHelper.get("SELECT mentor_id FROM leave_applications WHERE id = 'leave_mig_01'");
        assert.strictEqual(leave.mentor_id, '4333');

        const prop = await dbHelper.get("SELECT proposed_by FROM event_proposals WHERE id = 'prop_mig_01'");
        assert.strictEqual(prop.proposed_by, '4333');

        const rev = await dbHelper.get("SELECT conflicting_user_username FROM mentor_reviews WHERE id = 'rev_mig_01'");
        assert.strictEqual(rev.conflicting_user_username, '4333');

        // Verify migrated user can log in with emp_code and their password
        const loginRes = await makeRequest('POST', '/api/auth/login', {
            username: '4333',
            password: 'LegacyPass@123'
        });
        assert.strictEqual(loginRes.status, 200);
        assert.strictEqual(loginRes.body.user.username, '4333');
    });

    // 4.2 Idempotence of migration
    await test('Migration is strictly idempotent when executed multiple times', async () => {
        const { createSchema } = require('../models/schema');
        await createSchema(dbHelper);
        await createSchema(dbHelper);

        const user = await dbHelper.get("SELECT * FROM users WHERE username = '4333'");
        assert.ok(user, "User '4333' must remain intact after multiple migration runs");
        assert.strictEqual(user.username, '4333');
        assert.strictEqual(user.emp_code, '4333');
    });

    // 4.3 Users without valid emp_code or admin are skipped safely without breaking
    await test('Accounts without 4-digit emp_code or root admin are skipped safely', async () => {
        const adminUser = await dbHelper.get("SELECT username, role, emp_code FROM users WHERE username = 'admin'");
        assert.ok(adminUser, "Admin account must exist");
        assert.strictEqual(adminUser.username, 'admin');

        // Admin can still log in
        const res = await makeRequest('POST', '/api/auth/login', {
            username: 'admin',
            password: 'RecoveredPassword@2026'
        });
        assert.strictEqual(res.status, 200);
    });

    console.log('\n========================================================================');
    console.log(`  USERNAME=EMP_CODE & DESIGNATION TEST SUMMARY: ${passedTests} PASSED | ${failedTests} FAILED`);
    console.log('========================================================================');

    if (server) {
        await new Promise(res => server.close(res));
    }
    await dbHelper.close();

    // Clean up test db
    for (const ext of ['', '-wal', '-shm', '-journal']) {
        if (fs.existsSync(TEST_DB + ext)) {
            try { fs.unlinkSync(TEST_DB + ext); } catch (e) {}
        }
    }

    if (failedTests > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runTests().catch(err => {
    console.error('Test harness exception:', err);
    if (server) server.close();
    process.exit(1);
});
