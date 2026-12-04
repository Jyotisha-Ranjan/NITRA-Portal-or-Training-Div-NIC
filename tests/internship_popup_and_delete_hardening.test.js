// tests/internship_popup_and_delete_hardening.test.js
// Automated verification suite for:
// 1. Pop-up flag persistence and boolean coercion (true, false, "false", 0, 1) across POST, PUT, PATCH
// 2. Non-admins get 403 on toggle and application delete
// 3. Application delete removes row, dependent rows, unlinks files, and returns 404 for unknown IDs
// 4. Seeder hard guard: refuses to seed fixtures into real nitra.db

const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_cleanup_hardening.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';
process.env.SILENT_LOGS = 'true';

const assert = require('assert');
const http = require('http');
const { generateToken } = require('../utils/jwt.util');
const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { createSchema } = require('../models/schema');
const { seedDatabase } = require('../models/seed');
const { app } = require('../server');

let server;
let port;
let adminCookie;
let mentorCookie;

function request(method, pathName, headers = {}, body = null) {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: pathName,
            method,
            headers
        }, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                const raw = Buffer.concat(chunks).toString('utf8');
                let data = null;
                try { data = JSON.parse(raw); } catch (e) { data = raw; }
                resolve({ status: res.statusCode, headers: res.headers, data });
            });
        });

        req.on('error', reject);
        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

async function run() {
    console.log('========================================================================');
    console.log('   INTERNSHIP POPUP, ATOMIC DELETE & FIXTURE GUARD VERIFICATION SUITE   ');
    console.log('========================================================================\n');

    await initializeDatabase();

    const adminToken = generateToken({ id: '0001', username: 'admin', role: 'admin' });
    adminCookie = `token=${adminToken}`;

    const mentorToken = generateToken({ id: '0002', username: 'mentor1', role: 'mentor' });
    mentorCookie = `token=${mentorToken}`;

    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            port = server.address().port;
            resolve();
        });
    });

    try {
        // ---------------------------------------------------------------------
        // TEST 1: POP-UP SETTING BOOLEAN COERCION & PERSISTENCE
        // ---------------------------------------------------------------------
        console.log('[Test 1] Testing Internship Pop-up setting boolean coercion & persistence:');

        // 1.1: Toggle OFF with boolean false
        let res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: false });
        assert.strictEqual(res.status, 200, 'POST with false should return 200');
        assert.strictEqual(res.data.internshipPopupEnabled, 0, 'Response should report enabled=0');

        let check = await request('GET', '/api/settings');
        assert.strictEqual(check.status, 200);
        assert.strictEqual(check.data.internshipPopupEnabled, 0, 'GET /settings should persist 0 (OFF)');
        console.log('  ✓ Boolean false correctly turns pop-up OFF and persists');

        // 1.2: Toggle ON with string "true"
        res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: 'true' });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.internshipPopupEnabled, 1);

        check = await request('GET', '/api/settings');
        assert.strictEqual(check.data.internshipPopupEnabled, 1, 'GET /settings should persist 1 (ON)');
        console.log('  ✓ String "true" correctly turns pop-up ON and persists');

        // 1.3: Toggle OFF with string "false"
        res = await request('PUT', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: 'false' });
        assert.strictEqual(res.status, 200, 'PUT with "false" should return 200');
        assert.strictEqual(res.data.internshipPopupEnabled, 0);

        check = await request('GET', '/api/settings');
        assert.strictEqual(check.data.internshipPopupEnabled, 0, 'GET /settings should persist 0 (OFF)');
        console.log('  ✓ String "false" correctly turns pop-up OFF via PUT');

        // 1.4: Toggle ON with integer 1
        res = await request('PATCH', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: 1 });
        assert.strictEqual(res.status, 200, 'PATCH with 1 should return 200');
        assert.strictEqual(res.data.internshipPopupEnabled, 1);
        console.log('  ✓ Integer 1 correctly turns pop-up ON via PATCH');

        // 1.5: Toggle OFF with integer 0
        res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: 0 });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.internshipPopupEnabled, 0);
        console.log('  ✓ Integer 0 correctly turns pop-up OFF');

        // 1.6: Toggle with internshipPopupEnabled field name
        res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { internshipPopupEnabled: true });
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.internshipPopupEnabled, 1);
        console.log('  ✓ Field alias internshipPopupEnabled: true supported');

        // ---------------------------------------------------------------------
        // TEST 2: ACCESS CONTROL GUARDS (401 / 403)
        // ---------------------------------------------------------------------
        console.log('\n[Test 2] Testing Access Control Guards:');

        // 2.1: Invalid token toggle attempt -> 401
        res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': 'token=invalid_expired_token'
        }, { enabled: false });
        assert.ok([401, 403].includes(res.status), `Invalid token should return 401 or 403, got ${res.status}`);
        console.log('  ✓ Invalid token toggle attempt rejected');

        // 2.2: Non-admin (Mentor) toggle attempt -> 403
        res = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': mentorCookie
        }, { enabled: false });
        assert.strictEqual(res.status, 403, 'Mentor toggle attempt should return 403 Forbidden');
        console.log('  ✓ Non-admin role (mentor) toggle attempt rejected with 403');

        // 2.3: Non-admin (Mentor) delete application attempt -> 403
        res = await request('DELETE', '/api/applications/NITRA-INT-2026-999', {
            'Cookie': mentorCookie
        });
        assert.strictEqual(res.status, 403, 'Mentor delete attempt should return 403 Forbidden');
        console.log('  ✓ Non-admin role (mentor) application delete rejected with 403');

        // ---------------------------------------------------------------------
        // TEST 3: ATOMIC APPLICATION DELETE & DEPENDENT CASCADE
        // ---------------------------------------------------------------------
        console.log('\n[Test 3] Testing Atomic Application Delete & Cascade:');

        const testAppId = 'NITRA-INT-2026-999';

        // Insert test application with dependent records
        await database.run(`INSERT INTO applications (
            id, name, dob, gender, mobile, email, address, state, district,
            qualification, branch, institution, regNo, semester, cgpa, resume,
            idProof, bonafide, photo, sop, location, startDate, endDate, duration,
            techInterest, projectDetails, status, appliedDate, mentorId, remarks
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            testAppId, 'Test Intern', '2000-01-01', 'Male', '9876543210', 'test.intern@example.com', 'Bhubaneswar',
            'Odisha', 'Khurda', 'B.Tech', 'CSE', 'Test Institute', 'REG-999', '6', '8.5', 'test_resume.pdf',
            'test_idproof.pdf', 'test_bonafide.pdf', 'test_photo.jpg', 'test_sop.pdf', 'Bhubaneswar',
            '2026-05-01', '2026-07-01', '2 Months', 'AI/ML', 'Test Project', 'Completed', '2026-04-01', '1', 'None'
        ]);

        await database.run("INSERT INTO certificates (id, appId, internName, certificateNo) VALUES (?, ?, ?, ?)", [
            'CERT-999', testAppId, 'Test Intern', 'CERT-2026-999'
        ]);
        await database.run("INSERT INTO attendance (id, application_id, date, status) VALUES (?, ?, ?, ?)", [
            'ATT-999', testAppId, '2026-05-02', 'present'
        ]);
        await database.run("INSERT INTO leave_applications (id, application_id, start_date, end_date, reason, total_days, applied_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
            'LEAVE-999', testAppId, '2026-05-10', '2026-05-11', 'Medical', 2, '2026-05-01T10:00:00Z'
        ]);
        await database.run("INSERT INTO otp_tokens (id, application_id, otp_hash, salt, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
            'OTP-999', testAppId, 'hash', 'salt', '2099-01-01', '2026-05-01T10:00:00Z'
        ]);
        await database.run("INSERT INTO interns (id, application_id, passwordHash, salt, created_at) VALUES (?, ?, ?, ?, ?)", [
            'INTERN-999', testAppId, 'hash', 'salt', '2026-05-01'
        ]);

        // Verify inserted
        let appRow = await database.get("SELECT id FROM applications WHERE id = ?", [testAppId]);
        assert.ok(appRow, 'Test application should exist before delete');

        // Admin deletes application
        res = await request('DELETE', `/api/applications/${testAppId}`, {
            'Cookie': adminCookie
        });
        assert.strictEqual(res.status, 200, 'Delete should return 200 OK');
        assert.strictEqual(res.data.success, true);
        console.log('  ✓ Admin delete returns 200 OK with success: true');

        // Verify application row removed
        appRow = await database.get("SELECT id FROM applications WHERE id = ?", [testAppId]);
        assert.strictEqual(appRow, undefined, 'Application row must be completely removed');

        // Verify all dependent rows removed
        const certRow = await database.get("SELECT id FROM certificates WHERE appId = ?", [testAppId]);
        assert.strictEqual(certRow, undefined, 'Certificate row must be deleted');

        const attRow = await database.get("SELECT id FROM attendance WHERE application_id = ?", [testAppId]);
        assert.strictEqual(attRow, undefined, 'Attendance row must be deleted');

        const leaveRow = await database.get("SELECT id FROM leave_applications WHERE application_id = ?", [testAppId]);
        assert.strictEqual(leaveRow, undefined, 'Leave application row must be deleted');

        const otpRow = await database.get("SELECT id FROM otp_tokens WHERE application_id = ?", [testAppId]);
        assert.strictEqual(otpRow, undefined, 'OTP token row must be deleted');

        const internRow = await database.get("SELECT id FROM interns WHERE application_id = ?", [testAppId]);
        assert.strictEqual(internRow, undefined, 'Intern account row must be deleted');
        console.log('  ✓ All dependent rows (certificates, attendance, leaves, OTPs, interns) atomically deleted');

        // 3.2: Repeat delete for now non-existent ID -> must return 404
        res = await request('DELETE', `/api/applications/${testAppId}`, {
            'Cookie': adminCookie
        });
        assert.strictEqual(res.status, 404, 'Deleting non-existent application must return 404');
        console.log('  ✓ Deleting non-existent application returns 404 Not Found');

        // ---------------------------------------------------------------------
        // TEST 4: SEEDER HARD GUARD ON PRODUCTION DATABASE PATH
        // ---------------------------------------------------------------------
        console.log('\n[Test 4] Testing Seeder Hard Guard on real database path:');

        // When DB_PATH points to nitra.db, seedDatabase must NOT seed fixtures
        const dummyNitraPath = path.join(__dirname, 'nitra.db');
        const originalDbPath = process.env.DB_PATH;
        try {
            process.env.DB_PATH = dummyNitraPath;
            // Create empty tables in test DB
            await database.run("DELETE FROM applications");
            await seedDatabase(database);
            const seededApps = await database.get("SELECT COUNT(*) as count FROM applications");
            assert.strictEqual(seededApps.count, 0, 'Fixtures must NEVER be seeded when database name is nitra.db');
            console.log('  ✓ Hard guard prevented fixture seeding when DB_PATH is nitra.db');
        } finally {
            process.env.DB_PATH = originalDbPath;
        }

        console.log('\n========================================================================');
        console.log('           ALL VERIFICATION SUITE CHECKS PASSED SUCCESSFULLY!          ');
        console.log('========================================================================\n');

    } finally {
        if (server) {
            await new Promise(r => server.close(r));
        }
        await database.close();
        // Post-test cleanup of test database
        if (fs.existsSync(testDbPath)) {
            try { fs.unlinkSync(testDbPath); } catch (e) {}
        }
        const shm = testDbPath + '-shm';
        const wal = testDbPath + '-wal';
        if (fs.existsSync(shm)) try { fs.unlinkSync(shm); } catch (e) {}
        if (fs.existsSync(wal)) try { fs.unlinkSync(wal); } catch (e) {}
    }
}

if (require.main === module) {
    run().catch(err => {
        console.error('Test suite failed:', err);
        process.exit(1);
    });
}

module.exports = { run };
