// tests/intern_workflow.test.js
// Automated test suite for Intern Account Lifecycle, Attendance, Leave Management, and Extension

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_intern_flow.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');
const applicationService = require('../services/application.service');
const internService = require('../services/intern.service');

let server;
let baseUrl;

function request(method, endpoint, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const url = new URL(baseUrl + endpoint);
        const options = {
            method,
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            headers: {
                ...headers
            }
        };

        let requestBody = null;
        if (body && !(body instanceof Buffer)) {
            requestBody = JSON.stringify(body);
            options.headers['Content-Type'] = 'application/json';
            options.headers['Content-Length'] = Buffer.byteLength(requestBody);
        }

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                let parsed = data;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {}
                resolve({ status: res.statusCode, headers: res.headers, body: parsed });
            });
        });

        req.on('error', reject);
        if (requestBody) req.write(requestBody);
        req.end();
    });
}

async function runTests() {
    console.log("========================================================================");
    console.log("   NITRA INTERN WORKFLOW, ATTENDANCE & LEAVE SYSTEM TEST SUITE");
    console.log("========================================================================");

    await database.connect();
    await initializeDatabase();

    await new Promise((resolve) => {
        server = app.listen(0, () => {
            const port = server.address().port;
            baseUrl = `http://localhost:${port}/api`;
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
        let testAppId;
        let internToken;

        // 1. Create a test application
        await test("Submit public internship application", async () => {
            const appData = {
                name: "Ananya Patnaik",
                email: "ananya.patnaik@test.ac.in",
                mobile: "9876543210",
                dob: "2003-05-15",
                gender: "Female",
                qualification: "B.Tech / B.E.",
                branch: "Computer Science & Engineering",
                institution: "NIT Rourkela",
                semester: "6th Semester",
                cgpa: "9.20",
                duration: "2 Months",
                location: "NIC Odisha State Centre, Bhubaneswar",
                techInterest: "Artificial Intelligence",
                startDate: "2026-12-01",
                endDate: "2027-01-31",
                sop: "Interested in machine learning models for public health delivery."
            };
            const createdId = await applicationService.createApplication(appData);
            assert(createdId, "Application must be created with ID");
            testAppId = createdId;
        });

        // 2. Approve application -> triggers intern account creation
        await test("Approve application -> auto-provisions intern account", async () => {
            const updated = await applicationService.updateStatus(testAppId, 'Approved', 'Cleared scrutinization', '0000', 'Approved for winter internship batch.');
            assert.strictEqual(updated.status, 'Approved');

            const intern = await database.get("SELECT * FROM interns WHERE application_id = ?", [testAppId]);
            assert(intern, "Intern record must exist in interns table");
            assert.strictEqual(intern.must_change_password, 1);
        });

        // 3. Intern Login with initial password (nitraintern)
        await test("Intern logs in with default password (nitraintern)", async () => {
            const res = await request('POST', '/intern/login', {
                applicationId: testAppId,
                password: 'nitraintern'
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            internToken = res.body.token || (res.body.data && res.body.data.token);
            assert(internToken, "JWT token must be returned");
        });

        // 4. Change Password
        await test("Intern changes default password to custom secure password", async () => {
            const res = await request('POST', '/intern/change-password', {
                applicationId: testAppId,
                oldPassword: 'nitraintern',
                newPassword: "InternSecurePass@2026"
            }, { 'Authorization': `Bearer ${internToken}` });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);

            // Verify login with old password fails
            const oldRes = await request('POST', '/intern/login', {
                applicationId: testAppId,
                password: 'nitraintern'
            });
            assert.strictEqual(oldRes.status, 401);

            // Login with new password succeeds
            const newRes = await request('POST', '/intern/login', {
                applicationId: testAppId,
                password: "InternSecurePass@2026"
            });
            assert.strictEqual(newRes.status, 200);
            internToken = newRes.body.token || (newRes.body.data && newRes.body.data.token);
        });

        // 5. Get Intern Profile
        await test("Intern retrieves read-only profile details", async () => {
            const res = await request('GET', '/intern/profile', null, { 'Authorization': `Bearer ${internToken}` });
            assert.strictEqual(res.status, 200);
            const prof = res.body.data || res.body;
            assert.strictEqual(prof.name, "Ananya Patnaik");
            assert.strictEqual(prof.institution, "NIT Rourkela");
        });

        // 6. Transition to 'Internship Started' for attendance
        await test("Update status to 'Internship Started' to enable daily attendance", async () => {
            await applicationService.updateStatus(testAppId, 'Internship Started', 'Intern joined desk', '0000');
        });

        // 7. Check In and Check Out
        await test("Intern records daily Check-In and Check-Out", async () => {
            const checkInRes = await request('POST', '/intern/attendance/check-in', {}, { 'Authorization': `Bearer ${internToken}` });
            assert.strictEqual(checkInRes.status, 200);
            assert.strictEqual(checkInRes.body.success, true);

            const checkOutRes = await request('POST', '/intern/attendance/check-out', {}, { 'Authorization': `Bearer ${internToken}` });
            assert.strictEqual(checkOutRes.status, 200);
            assert.strictEqual(checkOutRes.body.success, true);

            const summaryRes = await request('GET', '/intern/attendance/summary', null, { 'Authorization': `Bearer ${internToken}` });
            assert.strictEqual(summaryRes.status, 200);
            const summary = summaryRes.body.data || summaryRes.body;
            assert.strictEqual(summary.presentDays, 1);
        });

        // 8. Apply for Leave
        let testLeaveId;
        await test("Intern applies for official leave", async () => {
            const res = await request('POST', '/intern/leave', {
                start_date: "2026-12-15",
                end_date: "2026-12-16",
                reason: "Semester University Practical Examination"
            }, { 'Authorization': `Bearer ${internToken}` });
            assert(res.status === 200 || res.status === 201, "Expected 200 or 201 status");
            assert.strictEqual(res.body.success, true);
            const leave = res.body.leave || (res.body.data && res.body.data.leave) || res.body.data || res.body;
            assert.strictEqual(leave.total_days, 2);
            testLeaveId = leave.id;
            assert(testLeaveId, "Leave ID must exist");
        });

        // 9. Mentor approves leave -> auto extends internship endDate
        await test("Mentor approves leave and automatically extends intern's endDate", async () => {
            const appBefore = await applicationService.getById(testAppId);
            const endBefore = appBefore.endDate;

            // Admin / Mentor headers
            const res = await request('POST', `/intern/leave/${testLeaveId}/approve`, {
                mentorRemarks: "Approved for semester exam."
            }, { 'x-user-role': 'admin', 'x-user-name': 'admin' });
            assert.strictEqual(res.status, 200);

            const appAfter = await applicationService.getById(testAppId);
            assert.notStrictEqual(appAfter.endDate, endBefore, "End date should have shifted forward");

            const leaveRecord = await database.get("SELECT * FROM leave_applications WHERE id = ?", [testLeaveId]);
            assert.strictEqual(leaveRecord.status, 'approved');
        });

        // 10. Update dates and extend internship
        await test("Update application dates and extend internship tenure", async () => {
            const dateRes = await request('POST', `/applications/${testAppId}/dates`, {
                startDate: "2026-12-05",
                endDate: "2027-02-15"
            }, { 'x-user-role': 'admin' });
            assert.strictEqual(dateRes.status, 200);

            const extRes = await request('POST', `/applications/${testAppId}/extend`, {
                newEndDate: "2027-02-28",
                reason: "Project feature completion"
            }, { 'x-user-role': 'admin' });
            assert.strictEqual(extRes.status, 200);

            const appExtended = await applicationService.getById(testAppId);
            assert.strictEqual(appExtended.endDate, "2027-02-28");
        });

        // 11. OTP Password Reset flow
        await test("OTP Password Reset workflow for intern account", async () => {
            const otpReq = await request('POST', '/intern/forgot-password', {
                applicationId: testAppId
            });
            assert.strictEqual(otpReq.status, 200);
            const otp = (otpReq.body.data && otpReq.body.data.otp) || otpReq.body.otp;
            assert(otp, "OTP must be returned in test response");

            const resetRes = await request('POST', '/intern/reset-password', {
                applicationId: testAppId,
                otp: otp,
                newPassword: "PostOtpNewPassword@2026"
            });
            assert.strictEqual(resetRes.status, 200);

            // Login with post-OTP password succeeds
            const loginRes = await request('POST', '/intern/login', {
                applicationId: testAppId,
                password: "PostOtpNewPassword@2026"
            });
            assert.strictEqual(loginRes.status, 200);
        });

        // Cleanup test database
        await database.run("DELETE FROM applications WHERE id = ?", [testAppId]);
        await database.run("DELETE FROM interns WHERE application_id = ?", [testAppId]);
        await database.run("DELETE FROM attendance WHERE application_id = ?", [testAppId]);
        await database.run("DELETE FROM leave_applications WHERE application_id = ?", [testAppId]);
        await database.run("DELETE FROM otp_tokens WHERE application_id = ?", [testAppId]);

    } finally {
        server.close();
        if (fs.existsSync(testDbPath)) {
            try { fs.unlinkSync(testDbPath); } catch (e) {}
        }
    }

    console.log("========================================================================");
    console.log(`  INTERN WORKFLOW SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log("========================================================================");

    if (failed > 0) process.exit(1);
}

runTests().catch(err => {
    console.error("Test failed with exception:", err);
    process.exit(1);
});
