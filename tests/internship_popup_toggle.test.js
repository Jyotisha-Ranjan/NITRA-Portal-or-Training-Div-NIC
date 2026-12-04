// tests/internship_popup_toggle.test.js
// Automated verification suite for Part B: Internship Opportunity Pop-up ON/OFF Setting

const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_internship_popup.db');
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
const { app } = require('../server');

let server;
let port;
let adminCookie;
let mentorCookie;
let nicOfficerCookie;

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
    console.log('        INTERNSHIP OPPORTUNITY POP-UP TOGGLE TEST SUITE                 ');
    console.log('========================================================================\n');

    await initializeDatabase();

    const adminToken = generateToken({ id: '0001', username: '0001', role: 'admin' });
    adminCookie = `token=${adminToken}`;

    const mentorToken = generateToken({ id: '0002', username: '0002', role: 'mentor' });
    mentorCookie = `token=${mentorToken}`;

    const nicOfficerToken = generateToken({ id: '0003', username: '0003', role: 'nic_officer' });
    nicOfficerCookie = `token=${nicOfficerToken}`;

    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            port = server.address().port;
            resolve();
        });
    });

    try {
        // TEST 1: Public Read Default ON
        console.log('--- TEST 1: PUBLIC READ DEFAULT ON ---');
        const getRes1 = await request('GET', '/api/settings');
        assert.strictEqual(getRes1.status, 200, 'Public settings should return HTTP 200');
        assert.strictEqual(getRes1.data.internshipPopupEnabled, 1, 'Default internshipPopupEnabled must be 1 (ON)');
        console.log('  ✓ Public GET /api/settings returns internshipPopupEnabled = 1 by default');

        // TEST 2: Anonymous User Cannot Write (401/403 Rejected)
        console.log('\n--- TEST 2: ANONYMOUS WRITE REJECTION ---');
        const anonRes = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': 'token=invalid_expired_token'
        }, { enabled: false });
        assert.ok([401, 403].includes(anonRes.status), `Anonymous request should return 401 or 403, got ${anonRes.status}`);
        console.log(`  ✓ Anonymous request blocked with status ${anonRes.status}`);

        // TEST 3: Non-Admin (Mentor / NIC Officer) Cannot Write (403 Forbidden)
        console.log('\n--- TEST 3: NON-ADMIN WRITE REJECTION (403 FORBIDDEN) ---');
        const mentorRes = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': mentorCookie
        }, { enabled: false });
        assert.strictEqual(mentorRes.status, 403, 'Mentor must be forbidden from updating settings');
        console.log('  ✓ Mentor request blocked with status 403 Forbidden');

        const nicOfficerRes = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': nicOfficerCookie
        }, { enabled: false });
        assert.strictEqual(nicOfficerRes.status, 403, 'NIC Officer must be forbidden from updating settings');
        console.log('  ✓ NIC Officer request blocked with status 403 Forbidden');

        // TEST 4: Invalid Value Rejected (400 Bad Request)
        console.log('\n--- TEST 4: INVALID VALUE VALIDATION (400 BAD REQUEST) ---');
        const invalidRes1 = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: 'invalid_string_not_bool' });
        assert.strictEqual(invalidRes1.status, 400, 'Invalid boolean string should return 400');
        console.log('  ✓ Non-boolean string rejected with 400 Bad Request');

        const invalidRes2 = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, {});
        assert.strictEqual(invalidRes2.status, 400, 'Missing enabled field should return 400');
        console.log('  ✓ Missing field rejected with 400 Bad Request');

        // TEST 5: Admin Write to OFF (false / 0)
        console.log('\n--- TEST 5: ADMIN WRITE TO OFF ---');
        const toggleOffRes = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: false });
        assert.strictEqual(toggleOffRes.status, 200, 'Admin toggle should return 200');
        assert.strictEqual(toggleOffRes.data.success, true);
        assert.strictEqual(toggleOffRes.data.internshipPopupEnabled, 0, 'Response should report internshipPopupEnabled = 0');
        console.log('  ✓ Admin successfully toggled pop-up to OFF (0)');

        // Verify state persisted via GET
        const verifyOff = await request('GET', '/api/settings');
        assert.strictEqual(verifyOff.status, 200);
        assert.strictEqual(verifyOff.data.internshipPopupEnabled, 0, 'Persisted setting must be 0 (OFF)');
        console.log('  ✓ Verified GET /api/settings returns internshipPopupEnabled = 0');

        // TEST 6: Admin Write to ON (true / 1)
        console.log('\n--- TEST 6: ADMIN WRITE BACK TO ON ---');
        const toggleOnRes = await request('POST', '/api/settings/internship-popup', {
            'Content-Type': 'application/json',
            'Cookie': adminCookie
        }, { enabled: true });
        assert.strictEqual(toggleOnRes.status, 200);
        assert.strictEqual(toggleOnRes.data.success, true);
        assert.strictEqual(toggleOnRes.data.internshipPopupEnabled, 1, 'Response should report internshipPopupEnabled = 1');
        console.log('  ✓ Admin successfully toggled pop-up back to ON (1)');

        const verifyOn = await request('GET', '/api/settings');
        assert.strictEqual(verifyOn.status, 200);
        assert.strictEqual(verifyOn.data.internshipPopupEnabled, 1, 'Persisted setting must be 1 (ON)');
        console.log('  ✓ Verified GET /api/settings returns internshipPopupEnabled = 1');

        // TEST 7: Idempotent Migration Verification
        console.log('\n--- TEST 7: IDEMPOTENT MIGRATION RE-EXECUTION ---');
        await createSchema(database);
        const checkAfterMigration = await request('GET', '/api/settings');
        assert.strictEqual(checkAfterMigration.status, 200);
        assert.strictEqual(checkAfterMigration.data.internshipPopupEnabled, 1, 'Migration re-execution must preserve existing state without error');
        console.log('  ✓ Re-running createSchema succeeded idempotently and preserved existing settings');

        console.log('\n========================================================================');
        console.log('   ALL INTERNSHIP POP-UP TOGGLE TESTS PASSED SUCCESSFULLY!             ');
        console.log('========================================================================\n');

    } finally {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        try {
            await database.close();
        } catch (e) {}
        ['', '-wal', '-shm'].forEach(ext => {
            if (fs.existsSync(testDbPath + ext)) {
                try { fs.unlinkSync(testDbPath + ext); } catch (e) {}
            }
        });
    }
}

if (require.main === module) {
    run().then(() => {
        process.exit(0);
    }).catch(err => {
        console.error('Test suite failed:', err);
        process.exit(1);
    });
}

module.exports = { run };
