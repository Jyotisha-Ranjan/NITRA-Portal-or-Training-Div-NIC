// tests/user_management.test.js
// Automated 10x test suite for user management CRUD, bulk mentor Excel import, and access control

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_user_mgmt.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');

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
    console.log("  USER MANAGEMENT, MENTOR IMPORT & ACCESS CONTROL 10X TEST SUITE");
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
        // 1. Get initial users
        await test("Retrieve all user accounts without exposing password hashes or salts", async () => {
            const res = await request('GET', '/users');
            assert.strictEqual(res.status, 200);
            const usersList = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert(Array.isArray(usersList), "Users data must be an array");
            assert(usersList.length >= 1, "Default seed users should exist");

            usersList.forEach(u => {
                assert.strictEqual(u.passwordHash, undefined, "passwordHash must not be exposed");
                assert.strictEqual(u.salt, undefined, "salt must not be exposed");
            });
        });

        // 2. Create a new user with Name and 4-Digit Employee Code
        await test("Create a new mentor with 4-Digit Employee Code", async () => {
            const res = await request('POST', '/users', {
                name: "Dr. Bikash Mohanty",
                empCode: "8899",
                designation: "Principal Scientist"
            });
            assert.strictEqual(res.status, 201);
            assert.strictEqual(res.body.success, true);
            assert.strictEqual(res.body.name, "Dr. Bikash Mohanty");
            assert.strictEqual(res.body.emp_code, "8899");
            assert.strictEqual(res.body.role, "mentor");
        });

        // 3. Verify user can authenticate with Employee Code
        await test("Authenticate newly created user with initial Employee Code password", async () => {
            const res = await request('POST', '/auth/login', {
                username: "8899",
                password: "8899"
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.strictEqual(res.body.user.name, "Dr. Bikash Mohanty");
        });

        // 4. Update user profile and rename username
        await test("Update user details (designation, role, name, and rename username)", async () => {
            const res = await request('POST', '/users/8899', {
                new_username: "bikash8899",
                name: "Dr. Bikash Mohanty (HOD)",
                designation: "Senior Principal Scientist & Head",
                role: "super_admin",
                emp_code: "8899"
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.strictEqual(res.body.username, "bikash8899");
            assert.strictEqual(res.body.name, "Dr. Bikash Mohanty (HOD)");
            assert.strictEqual(res.body.role, "super_admin");
        });

        // 5. Direct Password Update without old password
        await test("Directly set a new password without previous password verification", async () => {
            const res = await request('POST', '/users/bikash8899/password', {
                newPassword: "NewSecretPassword@2026"
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);

            // Login with old password must fail
            const failLogin = await request('POST', '/auth/login', {
                username: "bikash8899",
                password: "8899"
            });
            assert.strictEqual(failLogin.status, 401);

            // Login with new password must succeed
            const successLogin = await request('POST', '/auth/login', {
                username: "bikash8899",
                password: "NewSecretPassword@2026"
            });
            assert.strictEqual(successLogin.status, 200);
            assert.strictEqual(successLogin.body.success, true);
        });

        // 6. Bulk Mentor Excel Import: Auto-provisions accounts and sets 4-digit codes
        await test("Admin: Bulk import 10 mentors with automatic password hashing and 4-digit codes", async () => {
            const rows = [];
            for (let i = 1; i <= 10; i++) {
                const code = String(3000 + i);
                rows.push({
                    "Name of Mentor": `Test Mentor ${i}`,
                    "Employee Code": code,
                    "Designation": "Senior Scientist"
                });
            }

            const importRes = await request('POST', '/admin/mentors/bulk-import', { rows });
            assert.strictEqual(importRes.status, 200);
            const data1 = importRes.body.data || importRes.body;
            assert.strictEqual(data1.success, true);
            assert.strictEqual(data1.importedCount, 10);

            // Verify a bulk imported user can login directly using their employee code
            const loginRes = await request('POST', '/auth/login', {
                username: "3005",
                password: "3005"
            });
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginRes.body.success, true);
            assert.strictEqual(loginRes.body.user.must_change_password, 1);
        });

        // 7. Bulk Mentor Import: Handles padding 1-3 digits automatically
        await test("Admin: Bulk import auto-pads 1-3 digit employee codes to 4 digits", async () => {
            const importRes = await request('POST', '/admin/mentors/bulk-import', {
                rows: [
                    { "Name of Mentor": "Padded Mentor A", "Employee Code": "42" },
                    { "Name of Mentor": "Padded Mentor B", "Employee Code": "7" }
                ]
            });
            assert.strictEqual(importRes.status, 200);
            assert.strictEqual(importRes.body.success, true);

            // Login with padded 4 digits
            const loginRes = await request('POST', '/auth/login', {
                username: "0042",
                password: "0042"
            });
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginRes.body.success, true);
        });

        // 8. Bulk Mentor Import: Rejects non-numeric employee codes
        await test("Admin: Bulk import safely rejects non-numeric employee codes", async () => {
            const importRes = await request('POST', '/admin/mentors/bulk-import', {
                rows: [
                    { "Name of Mentor": "Invalid Alpha Code", "Employee Code": "AB12" }
                ]
            });
            assert.strictEqual(importRes.status, 200);
            const data8 = importRes.body.data || importRes.body;
            assert.strictEqual(data8.invalidRows.length, 1);
            assert.strictEqual(data8.importedCount, 0);
        });

        // 9. Delete User Account
        await test("Delete user account to revoke dashboard access", async () => {
            const res = await request('DELETE', '/users/bikash8899');
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);

            // Subsequent login attempt must fail
            const loginPostDelete = await request('POST', '/auth/login', {
                username: "bikash8899",
                password: "NewSecretPassword@2026"
            });
            assert.strictEqual(loginPostDelete.status, 401);
        });

        // 10. Protect root admin from deletion
        await test("Prevent deletion of root administrator account", async () => {
            const res = await request('DELETE', '/users/admin');
            assert.strictEqual(res.status, 400);
        });

        // 11. Profile Update: Mentor updates self designation and 4-digit code
        await test("Profile: User updates profile info with valid 4-digit employee code", async () => {
            const res = await request('POST', '/auth/profile', {
                username: "3001",
                designation: "Principal Technical Officer",
                emp_code: "3001"
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
        });

        // 12. Profile Update: Rejects invalid employee code
        await test("Profile: Rejects invalid 5-digit employee code update", async () => {
            const res = await request('POST', '/auth/profile', {
                username: "3001",
                emp_code: "30001"
            });
            assert.strictEqual(res.status, 400);
        });

        // 13. Duplicate Employee Code Isolation: Single Add
        let testReviewId = null;
        await test("Mentor: Adding mentor with duplicate employee code isolates entry to Review Queue", async () => {
            // Emp code 3001 is already assigned to 'Mentor 3001'
            const res = await request('POST', '/admin/mentors', {
                name: "Conflicted Dr. Ramesh",
                empCode: "3001",
                role: "mentor"
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.strictEqual(res.body.inReview, true);
            assert.ok(res.body.reviewId);
            testReviewId = res.body.reviewId;
        });

        // 14. Duplicate Employee Code Isolation: Bulk Import
        await test("Bulk Import: Isolates duplicate employee codes while importing unique ones", async () => {
            const bulkRes = await request('POST', '/admin/mentors/bulk-import', {
                rows: [
                    { "Name of Mentor": "Unique Mentor 4001", "Employee Code": "4001" },
                    { "Name of Mentor": "Duplicate Mentor Collision", "Employee Code": "3002" }, // 3002 is duplicate
                    { "Name of Mentor": "Mentor 3003", "Employee Code": "3003" } // 3003 is exact duplicate
                ]
            });
            assert.strictEqual(bulkRes.status, 200);
            const body = bulkRes.body.data || bulkRes.body;
            assert.strictEqual(body.importedCount, 1);
            assert.strictEqual(body.reviewCount, 2);
        });

        // 15. Fetch Pending Reviews
        await test("Admin: Fetches list of all pending mentor duplicate reviews", async () => {
            const res = await request('GET', '/admin/mentors/reviews');
            assert.strictEqual(res.status, 200);
            const reviews = res.body.data ? res.body.data.reviews : res.body.reviews;
            assert.ok(Array.isArray(reviews));
            assert.ok(reviews.length >= 3);
            const item = reviews.find(r => r.id === testReviewId);
            assert.ok(item);
            assert.strictEqual(item.name, "Conflicted Dr. Ramesh");
            assert.strictEqual(item.emp_code, "3001");
        });

        // 16. Resolve Review with Unique Employee Code
        await test("Admin: Resolves duplicate review by editing employee code to a unique code", async () => {
            const resolveRes = await request('POST', `/admin/mentors/reviews/${testReviewId}/resolve`, {
                newEmpCode: "4050",
                name: "Dr. Ramesh Resolved"
            });
            assert.strictEqual(resolveRes.status, 200);
            assert.strictEqual(resolveRes.body.success, true);

            // Verify newly resolved mentor can log in
            const loginRes = await request('POST', '/auth/login', {
                username: "4050",
                password: "4050"
            });
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginRes.body.success, true);
        });

        // 17. Dismiss Single Duplicate Review
        await test("Admin: Dismisses a single duplicate review entry", async () => {
            const reviewsRes = await request('GET', '/admin/mentors/reviews');
            const reviews = reviewsRes.body.data ? reviewsRes.body.data.reviews : reviewsRes.body.reviews;
            assert.ok(reviews.length > 0);
            const targetId = reviews[0].id;

            const deleteRes = await request('DELETE', `/admin/mentors/reviews/${targetId}`);
            assert.strictEqual(deleteRes.status, 200);
            assert.strictEqual(deleteRes.body.success, true);
        });

        // 18. Clear All Exact Duplicates
        await test("Admin: Clears all remaining exact duplicate review entries in bulk", async () => {
            const clearRes = await request('POST', '/admin/mentors/reviews/clear-exact-duplicates');
            assert.strictEqual(clearRes.status, 200);
            assert.strictEqual(clearRes.body.success, true);
        });

    } finally {
        if (server) server.close();
        await database.close();
        const dbFiles = [testDbPath, `${testDbPath}-wal`, `${testDbPath}-shm`, `${testDbPath}-journal`];
        for (const f of dbFiles) {
            if (fs.existsSync(f)) {
                try { fs.unlinkSync(f); } catch (e) {}
            }
        }
    }

    console.log("========================================================================");
    console.log(`  USER MANAGEMENT TESTS: ${passed} PASSED | ${failed} FAILED`);
    console.log("========================================================================");

    if (failed > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runTests().catch(err => {
        console.error("Test harness error:", err);
        if (server) server.close();
        process.exit(1);
    });
}

module.exports = { runTests };
