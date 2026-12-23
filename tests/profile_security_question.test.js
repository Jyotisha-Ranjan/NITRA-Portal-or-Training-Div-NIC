// tests/profile_security_question.test.js
// Automated 10x verification for Profile updates and Admin Security Question recovery

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const http = require('http');

const testDbPath = path.join(__dirname, 'test_profile_sec.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;

const { app } = require('../server');
const dbHelper = require('../config/database');
const { initializeDatabase } = require('../models');

let server;
let baseUrl;

function makeRequest(method, urlPath, body = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(urlPath, baseUrl);
        const options = {
            method,
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            headers: {}
        };

        let requestBody = null;
        if (body) {
            requestBody = JSON.stringify(body);
            options.headers['Content-Type'] = 'application/json';
            options.headers['Content-Length'] = Buffer.byteLength(requestBody);
        }

        const req = http.request(options, (res) => {
            let responseData = '';
            res.on('data', (chunk) => { responseData += chunk; });
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(responseData);
                    resolve({ status: res.statusCode, headers: res.headers, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, raw: responseData });
                }
            });
        });

        req.on('error', reject);
        if (requestBody) req.write(requestBody);
        req.end();
    });
}

async function runTests() {
    console.log('========================================================================');
    console.log('  PROFILE & ADMIN SECURITY QUESTION 10X TEST SUITE');
    console.log('========================================================================');

    await dbHelper.connect(testDbPath);
    await initializeDatabase();

    await new Promise((resolve) => {
        server = app.listen(0, () => {
            const port = server.address().port;
            baseUrl = `http://localhost:${port}`;
            resolve();
        });
    });

    let passed = 0;
    let failed = 0;

    async function test(name, fn) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
            passed++;
        } catch (err) {
            console.error(`  ✗ ${name}:`, err.message);
            failed++;
        }
    }

    try {
        // 1. Add user with custom designation and role (mentor)
        await test('Create user with custom Designation and Role', async () => {
            const createUserRes = await makeRequest('POST', '/api/users', {
                name: 'Dr. Alok Verma',
                emp_code: '7788',
                designation: 'Senior Technical Director',
                role: 'mentor'
            });
            assert.strictEqual(createUserRes.status, 201);
            assert.strictEqual(createUserRes.data.emp_code, '7788');
            assert.strictEqual(createUserRes.data.role, 'mentor');
            assert.strictEqual(createUserRes.data.designation, 'Senior Technical Director');
        });

        // 2. Update Profile details (Admin has NO employee code)
        await test('Update admin profile without employee code', async () => {
            const updateProfRes = await makeRequest('POST', '/api/auth/profile', {
                username: 'admin',
                name: 'Super Admin Officer',
                designation: 'State Informatics Officer (SIO)',
                emp_code: 'IGNORED_FOR_ADMIN'
            });
            assert.strictEqual(updateProfRes.status, 200);
            assert.strictEqual(updateProfRes.data.user.name, 'Super Admin Officer');
            assert.strictEqual(updateProfRes.data.user.designation, 'State Informatics Officer (SIO)');
            assert.strictEqual(updateProfRes.data.user.emp_code, '', 'Admin must have no employee code');
        });

        // 3. POST /api/auth/profile alias
        await test('POST /api/auth/profile alias supported for compatibility', async () => {
            const postProfRes = await makeRequest('POST', '/api/auth/profile', {
                username: 'admin',
                name: 'Super Administrator',
                designation: 'State Informatics Officer'
            });
            assert.strictEqual(postProfRes.status, 200);
        });

        // 4. Set 1st Security Question for Admin (Standard question key-value)
        await test('Admin sets 1st standard Security Question key-value pair', async () => {
            const setQRes1 = await makeRequest('POST', '/api/auth/security-question', {
                username: 'admin',
                question: 'What was the name of your first school?',
                answer: 'Kendriya Vidyalaya'
            });
            assert.strictEqual(setQRes1.status, 200);
            assert.strictEqual(setQRes1.data.questions.length, 1);
        });

        // 5. Set 2nd Security Question for Admin (Custom typed question key-value)
        await test('Admin sets 2nd custom typed Security Question key-value pair', async () => {
            const setQRes2 = await makeRequest('POST', '/api/auth/security-question', {
                username: 'admin',
                question: 'What was the first server deployed at NIC Odisha?',
                answer: 'AlphaServer 2100'
            });
            assert.strictEqual(setQRes2.status, 200);
            assert.strictEqual(setQRes2.data.questions.length, 2);
        });

        // 6. Set 3rd Security Question for Admin
        await test('Admin sets 3rd Security Question for robust redundancy', async () => {
            const setQRes3 = await makeRequest('POST', '/api/auth/security-question', {
                username: 'admin',
                question: 'What is the master disaster recovery key code?',
                answer: 'ODISHA-NIC-SECURE-2026'
            });
            assert.strictEqual(setQRes3.status, 200);
            assert.strictEqual(setQRes3.data.questions.length, 3);
        });

        // 7. Retrieve all Security Questions for Admin without exposing answers or hashes
        let questionsList = [];
        await test('Retrieve Security Questions without exposing answers or hashes', async () => {
            const getQRes = await makeRequest('GET', '/api/auth/security-question/admin');
            assert.strictEqual(getQRes.status, 200);
            questionsList = getQRes.data.data.questions;
            assert.strictEqual(questionsList.length, 3);
            questionsList.forEach(q => {
                assert.strictEqual(q.answer, undefined, 'Raw answer must never be exposed');
                assert.strictEqual(q.answer_hash, undefined, 'Answer hash must never be exposed');
                assert.strictEqual(q.salt, undefined, 'Salt must never be exposed');
            });
        });

        // 8. Delete a Security Question pair
        await test('Delete a security question pair from list', async () => {
            const delQId = questionsList[0].id;
            const delRes = await makeRequest('DELETE', `/api/auth/security-question/admin/${delQId}`);
            assert.strictEqual(delRes.status, 200);
            assert.strictEqual(delRes.data.questions.length, 2);
        });

        // 9. Rejects recovery with incorrect answer
        await test('Reject password reset when security question answer is incorrect', async () => {
            const resetFail = await makeRequest('POST', '/api/auth/reset-by-security-question', {
                username: 'admin',
                questionId: questionsList[1].id,
                answer: 'Wrong Answer Payload',
                newPassword: 'Attempted@HackedPass123'
            });
            assert.ok([400, 401].includes(resetFail.status), 'Expected 400 or 401 on incorrect answer');
        });

        // 10. Rejects recovery with invalid question ID
        await test('Reject password reset with invalid question ID', async () => {
            const resetFail = await makeRequest('POST', '/api/auth/reset-by-security-question', {
                username: 'admin',
                questionId: 'non_existent_q_999',
                answer: 'AlphaServer 2100',
                newPassword: 'Attempted@HackedPass123'
            });
            assert.ok([400, 401].includes(resetFail.status), 'Expected 400 or 401 on invalid question ID');
        });

        // 11. Reset password using valid question with case-insensitive and space-trimmed answer
        await test('Password reset succeeds with case-insensitive & trimmed answer', async () => {
            const resetRes = await makeRequest('POST', '/api/auth/reset-by-security-question', {
                username: 'admin',
                questionId: questionsList[1].id,
                answer: '   alphaserver 2100   ',
                newPassword: 'Admin@NewSecurePass123!'
            });
            assert.strictEqual(resetRes.status, 200);
            assert.strictEqual(resetRes.data.success, true);
        });

        // 12. Login with newly recovered password
        await test('Admin logs in with newly recovered password', async () => {
            const loginRes = await makeRequest('POST', '/api/auth/login', {
                username: 'admin',
                password: 'Admin@NewSecurePass123!'
            });
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginRes.data.success, true);
        });

        // 13. Mentor Profile update with 4-digit code
        await test('Mentor updates own profile with 4-digit code', async () => {
            const mentorProf = await makeRequest('POST', '/api/auth/profile', {
                username: '7788',
                designation: 'Principal Systems Analyst',
                emp_code: '7788'
            });
            assert.strictEqual(mentorProf.status, 200);
            assert.strictEqual(mentorProf.data.user.emp_code, '7788');
        });

        // 14. Password Change with verification of old password
        await test('User changes password with verified old password', async () => {
            const chgPass = await makeRequest('POST', '/api/auth/change-password', {
                username: 'admin',
                oldPassword: 'Admin@NewSecurePass123!',
                newPassword: 'Admin@FinalP@ssw0rd2026'
            });
            assert.strictEqual(chgPass.status, 200);

            // Verify login with latest password
            const verifyLogin = await makeRequest('POST', '/api/auth/login', {
                username: 'admin',
                password: 'Admin@FinalP@ssw0rd2026'
            });
            assert.strictEqual(verifyLogin.status, 200);
        });

    } finally {
        if (server) server.close();
        try {
            await dbHelper.close();
            const dbFiles = [testDbPath, `${testDbPath}-wal`, `${testDbPath}-shm`, `${testDbPath}-journal`];
            for (const f of dbFiles) {
                if (fs.existsSync(f)) {
                    fs.unlinkSync(f);
                }
            }
        } catch (e) {}
    }

    console.log('========================================================================');
    console.log(`  PROFILE & SECURITY QUESTION TESTS: ${passed} PASSED | ${failed} FAILED`);
    console.log('========================================================================');

    if (failed > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runTests();
}

module.exports = { runTests };
