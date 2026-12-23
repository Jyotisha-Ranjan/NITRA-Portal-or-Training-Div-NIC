// tests/api.test.js
// Automated integration test suite for NITRA backend APIs including multipart file uploads

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const testDbPath = path.join(__dirname, 'test_nitra.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;
process.env.SILENT_LOGS = 'true';

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');

let server = null;
let BASE_URL = "";

function makeRequest(method, endpoint, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const url = new URL(BASE_URL + endpoint);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = data ? JSON.parse(data) : {};
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: data });
                }
            });
        });

        req.on('error', reject);
        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

function makeMultipartRequest(endpoint, fields = {}, files = {}, method = 'POST') {
    return new Promise((resolve, reject) => {
        const boundary = '----NITRABoundary' + Date.now().toString(16);
        const url = new URL(BASE_URL + endpoint);

        let bodyBuffer = Buffer.alloc(0);

        // Append text fields
        for (const [key, value] of Object.entries(fields)) {
            const fieldHeader = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + key + "\"\r\n\r\n" + value + "\r\n";
            bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from(fieldHeader, 'utf8')]);
        }

        // Append files
        for (const [fieldName, fileInfo] of Object.entries(files)) {
            const fileHeader = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + fieldName + "\"; filename=\"" + fileInfo.filename + "\"\r\nContent-Type: " + (fileInfo.contentType || 'application/octet-stream') + "\r\n\r\n";
            bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from(fileHeader, 'utf8'), fileInfo.content, Buffer.from('\r\n', 'utf8')]);
        }

        // Closing boundary
        bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from("--" + boundary + "--\r\n", 'utf8')]);

        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            headers: {
                'Content-Type': "multipart/form-data; boundary=" + boundary,
                'Content-Length': bodyBuffer.length
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = data ? JSON.parse(data) : {};
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: data });
                }
            });
        });

        req.on('error', reject);
        req.write(bodyBuffer);
        req.end();
    });
}

async function runTests() {
    console.log('\n==================================================');
    console.log('       STARTING NITRA BACKEND INTEGRATION TESTS');
    console.log('==================================================\n');

    let passed = 0;
    let failed = 0;

    async function test(name, fn) {
        try {
            await fn();
            console.log("  ✓ " + name);
            passed++;
        } catch (err) {
            console.error("  ✗ " + name + ": " + err.message);
            failed++;
        }
    }

    // Snapshot upload directories before tests to isolate test changes
    const uploadDirs = [
        config.UPLOAD_DIRS.INTERNSHIP_RESUME,
        config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF,
        config.UPLOAD_DIRS.PRODUCT_PRESENTATION,
        config.UPLOAD_DIRS.INTERNSHIP_EVALUATION
    ];
    const initialUploadFiles = new Set();
    for (const dir of uploadDirs) {
        if (fs.existsSync(dir)) {
            for (const f of fs.readdirSync(dir)) {
                initialUploadFiles.add(path.join(dir, f));
            }
        }
    }

    try {
        await database.connect();
        await initializeDatabase();

        await new Promise((resolve) => {
            server = app.listen(0, () => {
                const port = server.address().port;
                BASE_URL = `http://localhost:${port}/api`;
                resolve();
            });
        });

        // 1. Auth Tests
        await test('Auth: Successful login with valid credentials', async () => {
            const res = await makeRequest('POST', '/auth/login', { username: 'admin', password: '123' });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.strictEqual(res.body.user.username, 'admin');
            assert.strictEqual(res.body.user.role, 'super_admin');
        });

        await test('Auth: Rejects invalid password', async () => {
            const res = await makeRequest('POST', '/auth/login', { username: 'admin', password: 'wrongpassword' });
            assert.strictEqual(res.status, 401);
            assert.strictEqual(res.body.success, undefined);
        });

        await test('Auth: Password policy validation on change-password', async () => {
            const res = await makeRequest('POST', '/auth/change-password', {
                username: 'admin',
                currentPassword: '123',
                newPassword: 'short'
            });
            assert.strictEqual(res.status, 400);
        });

        // 2. Master Data Tests
        await test('Master Data: Retrieve all master categories', async () => {
            const res = await makeRequest('GET', '/master-data');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body.qualifications));
            assert.ok(Array.isArray(res.body.branches));
            assert.ok(Array.isArray(res.body.technologies));
        });

        await test('Master Data: Add a new master data item', async () => {
            const res = await makeRequest('POST', '/master-data/add', { type: 'branches', name: 'Robotics Engineering' });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
        });

        // 3. Applications Tests (JSON & Multipart Upload to Resume & ID Proof)
        await test('Applications: Retrieve all applications list', async () => {
            const res = await makeRequest('GET', '/applications');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
            assert.ok(res.body.length > 0);
        });

        let testAppId = '';
        await test('Applications: Submit application with Resume and ID Proof uploads (Multipart)', async () => {
            const fields = {
                name: 'Multipart Test Intern',
                dob: '2003-05-10',
                gender: 'Male',
                mobile: '9876543210',
                email: 'multipart.intern@example.com',
                address: 'Bhubaneswar',
                state: 'Odisha',
                district: 'Khordha',
                qualification: 'B.Tech / B.E.',
                branch: 'Computer Science & Engineering',
                institution: 'NIT Rourkela',
                semester: '7th Semester',
                cgpa: '9.3',
                sop: 'Research on AI systems in Odisha',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-01',
                endDate: '2026-11-01',
                duration: '2 Months',
                techInterest: 'Artificial Intelligence'
            };

            const files = {
                resume: {
                    filename: 'sample_resume.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock resume content for testing')
                },
                idProof: {
                    filename: 'college_id_proof.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock ID proof document for testing')
                }
            };

            const res = await makeMultipartRequest('/applications', fields, files);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.ok(res.body.id.startsWith('NITRA-INT-'));
            testAppId = res.body.id;

            // Verify the application has files recorded and saved to the correct folders
            const appCheck = await makeRequest('GET', "/applications/" + testAppId);
            assert.strictEqual(appCheck.status, 200);
            assert.ok(appCheck.body.resume.includes('sample_resume'));
            assert.ok(appCheck.body.idProof.includes('college_id_proof'));

            const resumeDiskPath = path.join(config.UPLOAD_DIRS.INTERNSHIP_RESUME, appCheck.body.resume);
            const idProofDiskPath = path.join(config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF, appCheck.body.idProof);
            assert.ok(fs.existsSync(resumeDiskPath), 'Resume file must exist in uploads/Internship/Resume');
            assert.ok(fs.existsSync(idProofDiskPath), 'ID Proof file must exist in uploads/Internship/ID Proof');
        });

        await test('Applications: Update application status with audit history', async () => {
            const res = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Under Scrutiny',
                remark: 'Documents received and verified successfully.'
            });
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
        });

        await test('Applications: Set Correction Needed status and edit/resubmit application under same ID', async () => {
            // 1. Admin marks application as Correction Needed
            const statusRes = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Correction Needed',
                remark: 'Please update institution name and provide updated CGPA.'
            });
            assert.strictEqual(statusRes.status, 200);
            assert.strictEqual(statusRes.body.success, true);

            const checkCorrection = await makeRequest('GET', "/applications/" + testAppId);
            assert.strictEqual(checkCorrection.status, 200);
            assert.strictEqual(checkCorrection.body.status, 'Correction Needed');

            // 2. Applicant edits and resubmits the application under the same ID
            const updateRes = await makeRequest('POST', "/applications/" + testAppId, {
                institution: 'National Institute of Technology Rourkela (Updated)',
                cgpa: '9.45',
                sop: 'Updated Statement of Purpose after scrutiny review.'
            });
            assert.strictEqual(updateRes.status, 200);
            assert.strictEqual(updateRes.body.success, true);
            assert.strictEqual(updateRes.body.id, testAppId);

            // 3. Verify application has updated details, moved back to Under Scrutiny, and appended audit history
            const verifyApp = await makeRequest('GET', "/applications/" + testAppId);
            assert.strictEqual(verifyApp.status, 200);
            assert.strictEqual(verifyApp.body.id, testAppId);
            assert.strictEqual(verifyApp.body.institution, 'National Institute of Technology Rourkela (Updated)');
            assert.strictEqual(verifyApp.body.cgpa, '9.45');
            assert.strictEqual(verifyApp.body.status, 'Under Scrutiny');
            assert(Array.isArray(verifyApp.body.history) && verifyApp.body.history.length >= 3, 'Audit history must record resubmission');
        });

        await test('Applications: Reject application workflow via POST /api/admin/internships/:id/status and POST /api/applications/:id/status', async () => {
            const rejectRes = await makeRequest('POST', "/admin/internships/" + testAppId + "/status", {
                status: 'Rejected',
                remark: 'Application rejected due to insufficient academic credentials and CGPA criteria.'
            });
            assert.strictEqual(rejectRes.status, 200);
            assert.strictEqual(rejectRes.body.success, true);

            const verifyReject = await makeRequest('GET', "/applications/" + testAppId);
            assert.strictEqual(verifyReject.status, 200);
            assert.strictEqual(verifyReject.body.status, 'Rejected');
            assert.strictEqual(verifyReject.body.rejection_reason, 'Application rejected due to insufficient academic credentials and CGPA criteria.');
            assert(Array.isArray(verifyReject.body.history) && verifyReject.body.history.some(h => h.status === 'Rejected'), 'Audit history must record Rejected status transition');
        });

        await test('Applications: Enforce one-way forward workflow progression and reject reverting stages', async () => {
            // Application is currently at 'Under Scrutiny' (Index 1)
            // 1. Forward to 'Shortlisted' (Index 2)
            const fwdShortlist = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Shortlisted',
                remark: 'Candidate shortlisted based on updated CGPA.'
            });
            assert.strictEqual(fwdShortlist.status, 200);
            assert.strictEqual(fwdShortlist.body.success, true);

            // 2. Reject backward revert: 'Shortlisted' (Index 2) -> 'Submitted' (Index 0)
            const revertToSubmitted = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Submitted',
                remark: 'Attempting invalid revert back to Submitted.'
            });
            assert.strictEqual(revertToSubmitted.status, 400);
            assert.strictEqual(revertToSubmitted.body.success, false);
            assert.strictEqual(revertToSubmitted.body.error, "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated.");

            // 3. Reject backward revert: 'Shortlisted' (Index 2) -> 'Under Scrutiny' (Index 1)
            const revertToScrutiny = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Under Scrutiny',
                remark: 'Attempting invalid revert back to Under Scrutiny.'
            });
            assert.strictEqual(revertToScrutiny.status, 400);
            assert.strictEqual(revertToScrutiny.body.success, false);
            assert.strictEqual(revertToScrutiny.body.error, "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated.");

            // 4. Forward to 'Interview/Interaction' (Index 3)
            const fwdInterview = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Interview/Interaction',
                remark: 'Interaction scheduled with Training & AI Division.'
            });
            assert.strictEqual(fwdInterview.status, 200);
            assert.strictEqual(fwdInterview.body.success, true);

            // 5. Forward to 'Approved' (Index 4)
            const fwdApproved = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Approved',
                mentorId: 'm_1',
                remark: 'Candidate cleared interaction and approved for internship.'
            });
            assert.strictEqual(fwdApproved.status, 200);
            assert.strictEqual(fwdApproved.body.success, true);

            // 6. Same-stage update at 'Approved' (Index 4 -> Index 4) is allowed (e.g. updating mentor or remarks)
            const sameStageUpdate = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Approved',
                mentorId: 'm_3',
                remark: 'Reassigned mentor to Shri Debabrata Dhal.'
            });
            assert.strictEqual(sameStageUpdate.status, 200);
            assert.strictEqual(sameStageUpdate.body.success, true);

            // 7. Reject backward revert from 'Approved' (Index 4) to 'Interview/Interaction' (Index 3)
            const revertToInterview = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Interview/Interaction',
                remark: 'Attempting invalid revert back to Interview/Interaction.'
            });
            assert.strictEqual(revertToInterview.status, 400);
            assert.strictEqual(revertToInterview.body.success, false);
            assert.strictEqual(revertToInterview.body.error, "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated.");

            // 8. Forward to 'Internship Started' (Index 5)
            const fwdStarted = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Internship Started',
                remark: 'Intern joined desk and started project.'
            });
            assert.strictEqual(fwdStarted.status, 200);
            assert.strictEqual(fwdStarted.body.success, true);

            // 9. Reject backward revert from 'Internship Started' (Index 5) to 'Approved' (Index 4)
            const revertToApproved = await makeRequest('POST', "/applications/" + testAppId + "/status", {
                status: 'Approved',
                remark: 'Attempting invalid revert back to Approved.'
            });
            assert.strictEqual(revertToApproved.status, 400);
            assert.strictEqual(revertToApproved.body.success, false);
            assert.strictEqual(revertToApproved.body.error, "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated.");

            // Verify final status is 'Internship Started'
            const checkApp = await makeRequest('GET', "/applications/" + testAppId);
            assert.strictEqual(checkApp.status, 200);
            assert.strictEqual(checkApp.body.status, 'Internship Started');
        });

        // 4. Propose Product Presentation Uploads Test
        let testDemoId = '';
        await test('Demos: Submit product presentation with document upload into Product Presentation folder', async () => {
            const fields = {
                orgName: 'SmartAgri AI Pvt Ltd',
                companyType: 'Startup',
                contactPerson: 'Er. Rajesh Sahoo',
                email: 'rajesh@smartagri.in',
                mobile: '9437123456',
                website: 'https://smartagri.in',
                productName: 'AgriSense Drone AI',
                techCategory: 'Artificial Intelligence',
                division: 'GIS Division',
                productDescription: 'Crop health monitoring using multispectral imaging',
                proposedDemo: 'Live demonstration of crop anomaly detection',
                prefDates: '2026-09-20',
                prefTimeSlot: '11:00 AM',
                mode: 'Physical',
                prevDeployments: 'Piloted with Odisha Agriculture Department'
            };

            const files = {
                document: {
                    filename: 'agrisense_deck.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock pitch deck presentation')
                }
            };

            const res = await makeMultipartRequest('/demos', fields, files);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.success, true);
            assert.ok(res.body.id.startsWith('NITRA-DEMO-'));
            testDemoId = res.body.id;

            const demoCheck = await makeRequest('GET', "/demos/" + testDemoId);
            const deckDiskPath = path.join(config.UPLOAD_DIRS.PRODUCT_PRESENTATION, demoCheck.body.document);
            assert.ok(fs.existsSync(deckDiskPath), 'Pitch deck file must exist in uploads/Product Presentation');
        });

        await test('Demos: Set Clarification Required status and edit/resubmit demo proposal under same ID', async () => {
            // 1. Reviewer marks demo proposal as Clarification Required
            const statusRes = await makeRequest('POST', "/demos/" + testDemoId + "/status", {
                status: 'Clarification Required',
                remark: 'Please update system architecture description and provide revised pitch deck.'
            });
            assert.strictEqual(statusRes.status, 200);
            assert.strictEqual(statusRes.body.success, true);

            const checkClarification = await makeRequest('GET', "/demos/" + testDemoId);
            assert.strictEqual(checkClarification.status, 200);
            assert.strictEqual(checkClarification.body.status, 'Clarification Required');
            assert.strictEqual(checkClarification.body.remarks, 'Please update system architecture description and provide revised pitch deck.');

            // 2. Submitter edits and resubmits proposal under the same ID with replacement deck
            const updateFields = {
                productName: 'AgriSense Drone AI v2 (Enterprise)',
                productDescription: 'Enhanced crop health and soil moisture AI analyzer with satellite integration',
                proposedDemo: 'Live field parcel comparison with automated GIS boundary overlay'
            };
            const updateFiles = {
                document: {
                    filename: 'agrisense_deck_v2_updated.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock updated pitch deck v2')
                }
            };

            const updateRes = await makeMultipartRequest("/demos/" + testDemoId, updateFields, updateFiles, 'POST');
            assert.strictEqual(updateRes.status, 200);
            assert.strictEqual(updateRes.body.success, true);
            assert.strictEqual(updateRes.body.id, testDemoId);

            // 3. Verify proposal has updated details, moved back to Under Review, and retained same ID
            const verifyDemo = await makeRequest('GET', "/demos/" + testDemoId);
            assert.strictEqual(verifyDemo.status, 200);
            assert.strictEqual(verifyDemo.body.id, testDemoId);
            assert.strictEqual(verifyDemo.body.productName, 'AgriSense Drone AI v2 (Enterprise)');
            assert.strictEqual(verifyDemo.body.status, 'Under Review');
            assert.ok(verifyDemo.body.document.includes('agrisense_deck_v2_updated'));

            const updatedDeckPath = path.join(config.UPLOAD_DIRS.PRODUCT_PRESENTATION, verifyDemo.body.document);
            assert.ok(fs.existsSync(updatedDeckPath), 'Updated pitch deck file must exist in uploads/Product Presentation');
        });

        await test('Demos: Forward-only workflow transition enforcement and rejection handling', async () => {
            // Move forward to Slot Proposed
            const forwardRes = await makeRequest('POST', `/demos/${testDemoId}/status`, {
                status: 'Slot Proposed',
                remarks: 'Slot proposed for 2026-09-20'
            });
            assert.strictEqual(forwardRes.status, 200);
            assert.strictEqual(forwardRes.body.success, true);

            // Attempt backward transition to Initial Screening (must be rejected with HTTP 400)
            const backwardRes = await makeRequest('POST', `/demos/${testDemoId}/status`, {
                status: 'Initial Screening',
                remarks: 'Attempting invalid backward reversion'
            });
            assert.strictEqual(backwardRes.status, 400);
            assert.strictEqual(backwardRes.body.success, false);
            assert.ok(backwardRes.body.error.includes('cannot be reverted'));

            // Create another demo to test rejection
            const demoFields = {
                orgName: 'Reject Test Corp',
                companyType: 'Startup (DPIIT Recognized)',
                website: 'https://reject-test.example.com',
                contactPerson: 'Jane Doe',
                designation: 'CEO',
                mobile: '9876543211',
                email: 'reject.test@example.com',
                productName: 'Obsolete Legacy System',
                productDescription: 'Legacy monolithic architecture',
                techCategory: 'Cybersecurity',
                targetDomain: 'e-Governance Services',
                prefDates: '2026-10-10',
                prefTimeSlot: '11:00 AM - 12:00 PM',
                mode: 'Virtual'
            };
            const demoFiles = {
                document: {
                    filename: 'reject_deck.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock pitch deck')
                }
            };
            const createDemoRes = await makeMultipartRequest('/demos', demoFields, demoFiles);
            assert.strictEqual(createDemoRes.status, 200);
            const rejectDemoId = createDemoRes.body.id;

            // Reject with explicit 'Reject Proposal' option
            const rejectRes = await makeRequest('POST', `/demos/${rejectDemoId}/status`, {
                status: 'Reject Proposal',
                remarks: 'Does not meet current technology requirements and architectural guidelines.'
            });
            assert.strictEqual(rejectRes.status, 200);
            assert.strictEqual(rejectRes.body.success, true);

            const verifyReject = await makeRequest('GET', `/demos/${rejectDemoId}`);
            assert.strictEqual(verifyReject.status, 200);
            assert.strictEqual(verifyReject.body.status, 'Rejected');
            assert.ok(verifyReject.body.remarks.includes('technology requirements'));
        });

        // 5. Training Tests
        let testTrainingId = '';
        await test('Training: Create and delete training program', async () => {
            const res = await makeRequest('POST', '/training', {
                title: 'Testing Workshop',
                description: 'Description',
                techDomain: 'Software Engineering',
                date: '2026-09-15',
                startTime: '10:00',
                endTime: '13:00',
                venue: 'Online',
                mode: 'Virtual',
                eligibility: 'All',
                maxParticipants: 50,
                regStartDate: '2026-09-01',
                regClosingDate: '2026-09-14',
                coordinator: 'Test Coordinator',
                contact: 'test@nic.in'
            });
            assert.strictEqual(res.status, 200);
            testTrainingId = res.body.id;

            const del = await makeRequest('DELETE', "/training/" + testTrainingId);
            assert.strictEqual(del.status, 200);
        });

        // 6. Events Tests
        let testEventId = '';
        await test('Events: Create and delete event', async () => {
            const res = await makeRequest('POST', '/events', {
                title: 'Test Tech Expo',
                description: 'Full description',
                date: '2026-10-01',
                time: '10:00 AM',
                venue: 'Main Hall',
                mode: 'Physical',
                eligibility: 'Open'
            });
            assert.strictEqual(res.status, 200);
            testEventId = res.body.id;

            const del = await makeRequest('DELETE', "/events/" + testEventId);
            assert.strictEqual(del.status, 200);
        });

        // 7. Livestream, Notifications, Settings, Feedback, Backup Tests
        await test('Livestream, Notifications, Settings, Feedback & Backup checks', async () => {
            const live = await makeRequest('GET', '/livestream');
            assert.strictEqual(live.status, 200);

            const notifs = await makeRequest('GET', '/notifications');
            assert.strictEqual(notifs.status, 200);

            const settings = await makeRequest('GET', '/settings');
            assert.strictEqual(settings.status, 200);

            const fb = await makeRequest('POST', '/feedback', {
                name: 'Test User',
                email: 'test@example.com',
                category: 'Portal Features',
                item: 'Uploads routing',
                rating: 5,
                experience: 'Excellent folder structure'
            });
            assert.strictEqual(fb.status, 200);

            const backup = await makeRequest('GET', '/system/backup');
            assert.strictEqual(backup.status, 200);

            // Public feedback email masking check (Fix 3)
            const publicFb = await makeRequest('GET', '/feedback');
            assert.strictEqual(publicFb.status, 200);
            assert.ok(Array.isArray(publicFb.body));
            for (const item of publicFb.body) {
                if (item.email) {
                    assert.ok(item.email.includes('*'), 'Public feedback email must be privacy-masked');
                }
            }

            // Public tracking endpoint check with PII removal and name masking (Fix 2)
            const trackRes = await makeRequest('GET', '/applications/' + testAppId + '/track');
            assert.strictEqual(trackRes.status, 200);
            assert.strictEqual(trackRes.body.id, testAppId);
            assert.ok(trackRes.body.name.includes('*'), 'Public tracking candidate name must be masked');
            assert.strictEqual(trackRes.body.mobile, undefined, 'Public tracking must not leak mobile');
            assert.strictEqual(trackRes.body.email, undefined, 'Public tracking must not leak email');
            assert.strictEqual(trackRes.body.address, undefined, 'Public tracking must not leak address');
            assert.strictEqual(trackRes.body.cgpa, undefined, 'Public tracking must not leak CGPA');
            assert.strictEqual(trackRes.body.resume, undefined, 'Public tracking must not leak resume filename');
            assert.strictEqual(trackRes.body.idProof, undefined, 'Public tracking must not leak idProof filename');

            // JWT Auth session check /auth/me and /auth/logout (Phase 4)
            const loginAuth = await makeRequest('POST', '/auth/login', { username: 'admin', password: 'nitra_admin123' });
            assert.strictEqual(loginAuth.status, 200);
            assert.ok(loginAuth.body.token, 'Login must return a signed JWT token');

            const meRes = await makeRequest('GET', '/auth/me', null, { 'Authorization': `Bearer ${loginAuth.body.token}` });
            assert.strictEqual(meRes.status, 200);
            assert.strictEqual(meRes.body.success, true);
            assert.strictEqual(meRes.body.user.username, 'admin');

            const logoutRes = await makeRequest('POST', '/auth/logout', null, { 'Authorization': `Bearer ${loginAuth.body.token}` });
            assert.strictEqual(logoutRes.status, 200);
            assert.strictEqual(logoutRes.body.success, true);

            // Verify that calling /auth/me with the revoked token is immediately rejected with 401 (Fix 1.E)
            const revokedCheck = await makeRequest('GET', '/auth/me', null, { 'Authorization': `Bearer ${loginAuth.body.token}` });
            assert.strictEqual(revokedCheck.status, 401, 'Revoked token must be rejected with 401');
        });

        await test('Admin: Bulk import mentors, auto-provision user accounts, and verify first-time login flag', async () => {
            const baseCode = 3000 + (Date.now() % 1000);
            const mentor1Code = String(baseCode);
            const mentor2Code = String(baseCode + 1);
            const mentor1Name = "Dr. Test Mentor " + mentor1Code;

            const importRes = await makeRequest('POST', '/admin/mentors/bulk-import', {
                rows: [
                    { "Name of Mentor": mentor1Name, "Employee Code": mentor1Code },
                    { "Name of Mentor": "Shri Test Admin " + mentor2Code, "Employee Code": mentor2Code }
                ]
            });
            assert.strictEqual(importRes.status, 200);
            assert.strictEqual(importRes.body.success, true);
            assert.strictEqual(importRes.body.importedCount, 2);

            // Test first-time login with Username: Mentor Name, Password: Employee Code
            const loginRes = await makeRequest('POST', '/auth/login', {
                username: mentor1Name,
                password: mentor1Code
            });
            assert.strictEqual(loginRes.status, 200);
            assert.strictEqual(loginRes.body.success, true);
            assert.strictEqual(loginRes.body.user.must_change_password, 1);
            assert.strictEqual(loginRes.body.user.role, 'mentor');

            // Test first-time login with Username: Employee Code, Password: Employee Code
            const loginRes2 = await makeRequest('POST', '/auth/login', {
                username: mentor2Code,
                password: mentor2Code
            });
            assert.strictEqual(loginRes2.status, 200);
            assert.strictEqual(loginRes2.body.success, true);

            // Test password change for provisioned user
            const changeRes = await makeRequest('POST', '/auth/change-password', {
                username: mentor1Name,
                currentPassword: mentor1Code,
                newPassword: 'SecurePassword@2026'
            });
            assert.strictEqual(changeRes.status, 200);
            assert.strictEqual(changeRes.body.success, true);

            // Verify must_change_password is now 0 on login with new password
            const newLoginRes = await makeRequest('POST', '/auth/login', {
                username: mentor1Name,
                password: 'SecurePassword@2026'
            });
            assert.strictEqual(newLoginRes.status, 200);
            assert.strictEqual(newLoginRes.body.user.must_change_password, 0);
        });

        await test('Admin: Intermediate Evaluation Report rating calculations (10-point scale)', async () => {
            // First intermediate report with all 4s: (20 / 25) * 10 = 8.00 / 10.00
            const eval1Res = await makeRequest('POST', `/applications/${testAppId}/evaluations`, {
                type: 'Intermediate',
                technicalKnowledge: 4,
                practicalApplication: 4,
                problemSolving: 4,
                communication: 4,
                responseToFeedback: 4,
                overallPerformance: 'Very Good',
                remarks: 'Strong mid-term performance.'
            });
            assert.strictEqual(eval1Res.status, 200);
            assert.strictEqual(eval1Res.body.success, true);
            assert.strictEqual(eval1Res.body.evaluations.length, 1);
            assert.strictEqual(eval1Res.body.evaluations[0].scoreOutOf10, 8.00);
            assert.strictEqual(eval1Res.body.evaluations[0].rating, 8.00);

            // Second intermediate report with all 5s: (25 / 25) * 10 = 10.00 / 10.00
            const eval2Res = await makeRequest('POST', `/applications/${testAppId}/evaluations`, {
                type: 'Intermediate',
                technicalKnowledge: 5,
                practicalApplication: 5,
                problemSolving: 5,
                communication: 5,
                responseToFeedback: 5,
                overallPerformance: 'Outstanding',
                remarks: 'Excellent progress across all areas.'
            });
            assert.strictEqual(eval2Res.status, 200);
            assert.strictEqual(eval2Res.body.success, true);
            assert.strictEqual(eval2Res.body.evaluations.length, 2);
            assert.strictEqual(eval2Res.body.evaluations[1].scoreOutOf10, 10.00);
        });

        await test('Admin: Guardrail prevents marking as Completed if Final Report does not exist (Intermediate alone not sufficient)', async () => {
            // Application currently has 2 intermediate reports but no Final report
            const blockedRes = await makeRequest('POST', `/applications/${testAppId}/status`, {
                status: 'Completed',
                remark: 'Attempting to complete before final report'
            });
            assert.strictEqual(blockedRes.status, 400);
            assert.strictEqual(blockedRes.body.success, false);
            assert.strictEqual(blockedRes.body.requiresFinalReport, true);
            assert.ok(blockedRes.body.error.includes('Final Report Required'));
        });

        await test('Admin: Final Evaluation Report calculation (50% Intermediate + 50% Final on 100-point scale)', async () => {
            // Prior intermediates: Avg = (8.00 + 10.00) / 2 = 9.00 / 10.00 -> 45.00 / 50 pts
            // Final metrics: all 4s -> (20 / 25) * 10 = 8.00 / 10.00 -> 40.00 / 50 pts
            // Total Final Score = 45.00 + 40.00 = 85.00 / 100.00 (8.50 / 10.00)
            const finalRes = await makeRequest('POST', `/applications/${testAppId}/evaluations`, {
                type: 'Final',
                technicalKnowledge: 4,
                practicalApplication: 4,
                problemSolving: 4,
                communication: 4,
                responseToFeedback: 4,
                overallPerformance: 'Very Good',
                remarks: 'Completed all internship project deliverables successfully.'
            });
            assert.strictEqual(finalRes.status, 200);
            assert.strictEqual(finalRes.body.success, true);
            assert.strictEqual(finalRes.body.status, 'Completed');
            assert.strictEqual(finalRes.body.evaluations.length, 3);

            const finalEval = finalRes.body.evaluations[2];
            assert.strictEqual(finalEval.type, 'Final');
            assert.strictEqual(finalEval.intermediateContribution, 45.00);
            assert.strictEqual(finalEval.finalMetricsContribution, 40.00);
            assert.strictEqual(finalEval.scoreOutOf100, 85.00);
            assert.strictEqual(finalEval.totalScore100, 85.00);
            assert.strictEqual(finalEval.scoreOutOf10, 8.50);

            // Test evaluation summary API
            const summaryRes = await makeRequest('GET', `/admin/internships/${testAppId}/evaluation-summary`);
            assert.strictEqual(summaryRes.status, 200);
            assert.strictEqual(summaryRes.body.success, true);
            assert.strictEqual(summaryRes.body.finalScore100, 85.00);
            assert.strictEqual(summaryRes.body.totalScore100, 85.00);
            assert.strictEqual(summaryRes.body.finalRating10, 8.50);
            assert.strictEqual(summaryRes.body.intermediateContribution, 45.00);
            assert.strictEqual(summaryRes.body.finalMetricsContribution, 40.00);
            assert.strictEqual(summaryRes.body.intermediateCount, 2);
            assert.strictEqual(summaryRes.body.weightedPercentage, 85);
            assert.strictEqual(summaryRes.body.performanceTier, 'Grade A / Excellent Candidate');

            // Test saving certificate metadata API
            const certRes = await makeRequest('POST', '/admin/certificates/save', {
                appId: testAppId,
                internName: 'Multipart Test Intern',
                domain: 'Generative AI',
                duration: '6 Months',
                mentorName: 'Dr. A. K. Hota',
                weightedScore: 8.50,
                finalScore100: 85.00,
                performanceTier: 'Grade A / Excellent Candidate',
                issueDate: '2026-08-18'
            });
            assert.strictEqual(certRes.status, 200);
            assert.strictEqual(certRes.body.success, true);
            assert.ok(certRes.body.id);

            // Test applicant certificate retrieval API for track application section
            const getCertRes = await makeRequest('GET', `/applications/${testAppId}/certificate`);
            assert.strictEqual(getCertRes.status, 200);
            assert.strictEqual(getCertRes.body.success, true);
            assert.strictEqual(getCertRes.body.certificateExists, true);
            assert.strictEqual(getCertRes.body.isGenerated, true);
            assert.ok(getCertRes.body.certificate);
            assert.strictEqual(getCertRes.body.certificate.appId, testAppId);
            assert.strictEqual(getCertRes.body.candidateName, 'Multipart Test Intern');
        });

        await test('Admin: Final Evaluation fallback when N=0 intermediate reports (100% Final scaling)', async () => {
            // Create a separate application for N=0 test using makeMultipartRequest
            const fields = {
                name: 'Direct Final Intern',
                dob: '2002-08-15',
                gender: 'Female',
                mobile: '9876543219',
                email: 'direct.final@example.com',
                address: 'Cuttack',
                state: 'Odisha',
                district: 'Cuttack',
                qualification: 'B.Tech / B.E.',
                branch: 'Information Technology',
                institution: 'NIT Rourkela',
                semester: '8th Semester',
                cgpa: '8.8',
                sop: 'Cloud infrastructure benchmarking at NIC',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-01',
                endDate: '2026-12-01',
                duration: '3 Months',
                techInterest: 'Cloud Computing'
            };

            const files = {
                resume: {
                    filename: 'direct_resume.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock direct resume')
                },
                idProof: {
                    filename: 'direct_id.pdf',
                    contentType: 'application/pdf',
                    content: Buffer.from('%PDF-1.4 Mock direct ID proof')
                }
            };

            const appN0Res = await makeMultipartRequest('/applications', fields, files);
            assert.strictEqual(appN0Res.status, 200);
            assert.strictEqual(appN0Res.body.success, true);
            const appN0Id = appN0Res.body.id;

            // Submit Final evaluation directly with all 4s: (20 / 25) * 100 = 80.00 / 100.00
            const finalN0Res = await makeRequest('POST', `/applications/${appN0Id}/evaluations`, {
                type: 'Final',
                technicalKnowledge: 4,
                practicalApplication: 4,
                problemSolving: 4,
                communication: 4,
                responseToFeedback: 4,
                overallPerformance: 'Very Good',
                remarks: 'Direct final evaluation.'
            });
            assert.strictEqual(finalN0Res.status, 200);
            assert.strictEqual(finalN0Res.body.success, true);
            assert.strictEqual(finalN0Res.body.status, 'Completed');

            const finalN0Eval = finalN0Res.body.evaluations[0];
            assert.strictEqual(finalN0Eval.intermediateContribution, 0);
            assert.strictEqual(finalN0Eval.finalMetricsContribution, 80.00);
            assert.strictEqual(finalN0Eval.scoreOutOf100, 80.00);
            assert.strictEqual(finalN0Eval.totalScore100, 80.00);
            assert.strictEqual(finalN0Eval.scoreOutOf10, 8.00);
            assert.strictEqual(finalN0Eval.intermediateCount, 0);

            // Verify summary calculation for N=0
            const summaryN0Res = await makeRequest('GET', `/admin/internships/${appN0Id}/evaluation-summary`);
            assert.strictEqual(summaryN0Res.status, 200);
            assert.strictEqual(summaryN0Res.body.success, true);
            assert.strictEqual(summaryN0Res.body.finalScore100, 80.00);
            assert.strictEqual(summaryN0Res.body.totalScore100, 80.00);
            assert.strictEqual(summaryN0Res.body.finalRating10, 8.00);
            assert.strictEqual(summaryN0Res.body.intermediateContribution, 0);
            assert.strictEqual(summaryN0Res.body.finalMetricsContribution, 80.00);
            assert.strictEqual(summaryN0Res.body.intermediateCount, 0);
            assert.strictEqual(summaryN0Res.body.weightedPercentage, 80);
            assert.strictEqual(summaryN0Res.body.performanceTier, 'Grade A / Excellent Candidate');
        });

        await test('Admin: Dynamic Multi-Source Certificate Generation API', async () => {
            // Retrieve certificate data for testAppId (which has 3 evaluations, score 85.00)
            const certRes = await makeRequest('GET', `/admin/interns/${testAppId}/certificate`);
            assert.strictEqual(certRes.status, 200);
            assert.strictEqual(certRes.body.success, true);
            
            const cert = certRes.body;
            assert.strictEqual(cert.appId, testAppId);
            assert.strictEqual(cert.candidateName, 'Multipart Test Intern');
            assert.strictEqual(cert.courseDegree, 'B.Tech / B.E.');
            assert.strictEqual(cert.instituteName, 'National Institute of Technology Rourkela (Updated)');
            assert.strictEqual(cert.domain, 'Artificial Intelligence');
            assert.ok(cert.centre.includes('Bhubaneswar') || cert.centre.includes('Odisha'));
            assert.strictEqual(cert.duration, '2 Months');
            assert.strictEqual(cert.place, 'Bhubaneswar');
            assert.ok(cert.optedCenterName);
            assert.ok(cert.selected_centre);
            assert.strictEqual(cert.score, '85.00');
            assert.strictEqual(cert.remark, 'Very Good');
            assert.ok(cert.startDate);
            assert.ok(cert.endDate);
            assert.ok(cert.certificateNo.startsWith('NITRA-CERT-2026-') || cert.certificateNo.startsWith('NIC/NITRA/2026/'));
            assert.ok(cert.paragraphs.paragraph1.includes('Multipart Test Intern'));

            // Test generate certificate API with QR Code & Serial ID
            const genRes = await makeRequest('POST', '/admin/certificates/generate', {
                appId: testAppId,
                internName: cert.candidateName,
                domain: 'Generative AI',
                duration: '6 Months',
                mentorName: 'Dr. A. K. Hota',
                weightedScore: 8.50,
                performanceTier: 'Grade A / Excellent Candidate',
                issueDate: '2026-08-18'
            });
            assert.strictEqual(genRes.status, 200);
            assert.strictEqual(genRes.body.success, true);
            assert.ok(genRes.body.certificateNo.startsWith('NITRA-CERT-2026-'));
            assert.ok(genRes.body.qrCode.startsWith('data:image/png;base64,'));
            assert.ok(genRes.body.verificationHash);

            // Test Public Certificate Verification Service API
            const verifyRes = await makeRequest('GET', `/public/verify-certificate/${genRes.body.certificateNo}`);
            assert.strictEqual(verifyRes.status, 200);
            assert.strictEqual(verifyRes.body.success, true);
            assert.strictEqual(verifyRes.body.valid, true);
            assert.strictEqual(verifyRes.body.certificate.certificateNo, genRes.body.certificateNo);
            assert.strictEqual(verifyRes.body.certificate.internName, 'Multipart Test Intern');
            assert.ok(verifyRes.body.certificate.qrCode);

            // Test saving full certificate metadata
            const saveRes = await makeRequest('POST', '/admin/certificates/save', {
                appId: testAppId,
                internName: cert.candidateName,
                mentorName: cert.mentorName,
                weightedScore: cert.score,
                performanceTier: cert.remark,
                issueDate: cert.issueDate,
                certificateNo: genRes.body.certificateNo,
                projectName: cert.projectName,
                score: cert.score,
                remark: cert.remark,
                startDate: cert.startDate,
                endDate: cert.endDate
            });
            assert.strictEqual(saveRes.status, 200);
            assert.strictEqual(saveRes.body.success, true);
        });

        await test('Certificate: Preferred Training Centre is properly derived in Place region for all centres', async () => {
            const testCentres = [
                { location: 'NIC Cuttack District Centre', expectedPlace: 'Cuttack' },
                { location: 'NIC Sambalpur District Centre', expectedPlace: 'Sambalpur' },
                { location: 'NIC Puri District Centre', expectedPlace: 'Puri' },
                { location: 'NIC Balasore District Centre', expectedPlace: 'Balasore' },
                { location: 'NIC Rourkela/Sundargarh District Centre', expectedPlace: 'Rourkela' },
                { location: 'NIC Headquarters, New Delhi', expectedPlace: 'New Delhi' },
                { location: 'NIC Kendrapara District Centre', expectedPlace: 'Kendrapara' },
                { location: 'NIC Odisha State Centre, Bhubaneswar', expectedPlace: 'Bhubaneswar' }
            ];

            for (let i = 0; i < testCentres.length; i++) {
                const tc = testCentres[i];
                const customAppId = `app-test-centre-${i + 1}`;
                await database.run(
                    `INSERT INTO applications (id, name, email, mobile, qualification, branch, institution, regNo, location, status, appliedDate, evaluations)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', '2026-08-01', '[]')`,
                    [customAppId, `Candidate ${i + 1}`, `cand${i+1}@test.com`, `987654321${i}`, 'B.Tech', 'CSE', 'Test Institute', `REG-${i+1}`, tc.location]
                );

                const res = await makeRequest('GET', `/admin/interns/${customAppId}/certificate`);
                assert.strictEqual(res.status, 200);
                assert.strictEqual(res.body.success, true);
                assert.ok(res.body.place.toLowerCase().includes(tc.expectedPlace.toLowerCase()), 
                    `Expected place for "${tc.location}" to include "${tc.expectedPlace}", got "${res.body.place}"`);

                // Generate and verify certificate
                const genRes = await makeRequest('POST', '/admin/certificates/generate', {
                    appId: customAppId,
                    internName: `Candidate ${i + 1}`,
                    location: tc.location,
                    place: res.body.place,
                    issueDate: '2026-08-20'
                });
                assert.strictEqual(genRes.status, 200);
                assert.strictEqual(genRes.body.success, true);
                assert.ok(genRes.body.place.toLowerCase().includes(tc.expectedPlace.toLowerCase()));

                const verifyRes = await makeRequest('GET', `/public/verify-certificate/${genRes.body.certificateNo}`);
                assert.strictEqual(verifyRes.status, 200);
                assert.strictEqual(verifyRes.body.success, true);
                assert.ok(verifyRes.body.certificate.place.toLowerCase().includes(tc.expectedPlace.toLowerCase()));
            }
        });

        await test('Live Chat: Live stream comments CRUD, URL separation, and zero mock generation', async () => {
            const streamUrl1 = "https://www.youtube.com/embed/stream_alpha";
            const streamUrl2 = "https://www.youtube.com/embed/stream_beta";

            // 1. Missing URL returns 400
            const errRes = await makeRequest('GET', '/livestream/comments');
            assert.strictEqual(errRes.status, 400);

            // 2. Initial state returns empty array (no mock/generated messages)
            const initialRes = await makeRequest('GET', `/livestream/comments?url=${encodeURIComponent(streamUrl1)}`);
            assert.strictEqual(initialRes.status, 200);
            assert.ok(Array.isArray(initialRes.body));
            assert.strictEqual(initialRes.body.length, 0);

            // 3. Post comment to Stream 1
            const postRes1 = await makeRequest('POST', '/livestream/comments', {
                url: streamUrl1,
                userName: "Suresh Mohanty",
                message: "When will the internship certificates be generated?",
                isModerator: false
            });
            assert.strictEqual(postRes1.status, 200);
            assert.strictEqual(postRes1.body.success, true);
            assert.strictEqual(postRes1.body.comments.length, 1);
            assert.strictEqual(postRes1.body.comments[0].userName, "Suresh Mohanty");
            assert.strictEqual(postRes1.body.comments[0].isModerator, false);

            // 4. Post moderator reply to Stream 1
            const postRes2 = await makeRequest('POST', '/livestream/comments', {
                url: streamUrl1,
                userName: "NIC HOD Training",
                message: "Certificates are generated immediately upon evaluation completion.",
                isModerator: true
            });
            assert.strictEqual(postRes2.status, 200);
            assert.strictEqual(postRes2.body.success, true);
            assert.strictEqual(postRes2.body.comments.length, 2);

            // 5. Fetch comments for Stream 1
            const fetchRes1 = await makeRequest('GET', `/livestream/comments?url=${encodeURIComponent(streamUrl1)}`);
            assert.strictEqual(fetchRes1.status, 200);
            assert.strictEqual(fetchRes1.body.length, 2);
            assert.strictEqual(fetchRes1.body[0].message, "When will the internship certificates be generated?");
            assert.strictEqual(fetchRes1.body[1].isModerator, true);

            // 6. Verify Stream 2 comments are completely separate (URL as primary key)
            const fetchRes2 = await makeRequest('GET', `/livestream/comments?url=${encodeURIComponent(streamUrl2)}`);
            assert.strictEqual(fetchRes2.status, 200);
            assert.strictEqual(fetchRes2.body.length, 0, "Stream 2 should not have Stream 1 comments");

            // 7. Add comment to Stream 2 and verify independence
            const postRes3 = await makeRequest('POST', '/livestream/comments', {
                url: streamUrl2,
                userName: "Anita Rao",
                message: "Greetings from Hyderabad team!",
                isModerator: false
            });
            assert.strictEqual(postRes3.status, 200);
            const stream2Updated = await makeRequest('GET', `/livestream/comments?url=${encodeURIComponent(streamUrl2)}`);
            assert.strictEqual(stream2Updated.body.length, 1);
            assert.strictEqual(stream2Updated.body[0].userName, "Anita Rao");

            // 8. Re-check Stream 1 remains untouched with exactly 2 comments
            const stream1Final = await makeRequest('GET', `/livestream/comments?url=${encodeURIComponent(streamUrl1)}`);
            assert.strictEqual(stream1Final.body.length, 2);
        });

        await test('Internship Window + Master Switch + Duplicate Blocking + Edit Flow', async () => {
            const makeBaseFields = (overrides = {}) => ({
                name: 'Ashutosh Nayak',
                dob: '2004-12-08',
                gender: 'Male',
                mobile: '9876543210',
                email: 'ashutosh.test@example.com',
                address: 'Bhubaneswar',
                state: 'Odisha',
                district: 'Khordha',
                qualification: 'B.Tech / B.E.',
                branch: 'Computer Science & Engineering',
                institution: 'Silicon University',
                semester: '6th Semester',
                cgpa: '8.4',
                sop: 'Interested in AI/ML systems.',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                duration: '6 Months',
                techInterest: 'Generative AI',
                ...overrides
            });
            const mockFiles = {
                resume: { filename: 'r.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1.4 resume') },
                idProof: { filename: 'id.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1.4 id') },
                noc: { filename: 'noc.pdf', contentType: 'application/pdf', content: Buffer.from('%PDF-1.4 noc') }
            };

            const setWindow = async (startDate, endDate, progStart) => {
                await database.run(
                    `UPDATE welcome_popups SET applyStartDate = ?, applyEndDate = ?, programmeStartDate = ?, isActive = 1 WHERE type = 'internship'`,
                    [startDate, endDate, progStart]
                );
            };
            const ensureOpenWindow = async () => {
                const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
                const dt = new Date(today + 'T00:00:00Z');
                const start = new Date(dt.getTime() - 2 * 86400000).toISOString().split('T')[0];
                const end = new Date(dt.getTime() + 10 * 86400000).toISOString().split('T')[0];
                const prog = new Date(dt.getTime() + 20 * 86400000).toISOString().split('T')[0];
                await setWindow(start, end, prog);
                await makeRequest('POST', '/admin/internships/application-switch', { enabled: true });
            };

            // 1. AUTO + before start date -> 403 NOT_STARTED
            await setWindow('2099-01-01', '2099-01-15', '2099-02-01');
            await makeRequest('POST', '/admin/internships/application-switch', { enabled: false });
            const stNotStarted = await makeRequest('GET', '/internships/application-status');
            assert.strictEqual(stNotStarted.status, 200);
            assert.strictEqual(stNotStarted.body.mode, 'AUTO');
            assert.strictEqual(stNotStarted.body.isOpen, false);
            assert.strictEqual(stNotStarted.body.reason, 'NOT_STARTED');
            const resBefore = await makeMultipartRequest('/internships', makeBaseFields(), mockFiles);
            assert.strictEqual(resBefore.status, 403);
            assert.strictEqual(resBefore.body.error, 'APPLICATIONS_CLOSED');

            // 2. AUTO + after end date -> 403 CLOSED
            await setWindow('2020-01-01', '2020-01-15', '2020-02-01');
            const stClosed = await makeRequest('GET', '/internships/application-status');
            assert.strictEqual(stClosed.body.mode, 'AUTO');
            assert.strictEqual(stClosed.body.isOpen, false);
            assert.strictEqual(stClosed.body.reason, 'CLOSED');
            const resAfter = await makeMultipartRequest('/internships', makeBaseFields(), mockFiles);
            assert.strictEqual(resAfter.status, 403);
            assert.strictEqual(resAfter.body.error, 'APPLICATIONS_CLOSED');

            // 3. MANUAL ON + outside window -> OPEN_MANUAL (ignores pop-up dates)
            const onRes = await makeRequest('POST', '/admin/internships/application-switch', { enabled: true });
            assert.strictEqual(onRes.status, 200);
            assert.strictEqual(onRes.body.mode, 'MANUAL');
            const stManual = await makeRequest('GET', '/internships/application-status');
            assert.strictEqual(stManual.body.isOpen, true);
            assert.strictEqual(stManual.body.mode, 'MANUAL');
            assert.strictEqual(stManual.body.reason, 'OPEN_MANUAL');

            // 4. MANUAL ON then OFF -> returns to AUTO window rule (still outside window -> 403)
            const offRes = await makeRequest('POST', '/admin/internships/application-switch', { enabled: false });
            assert.strictEqual(offRes.status, 200);
            assert.strictEqual(offRes.body.mode, 'AUTO');
            const stBackToAuto = await makeRequest('GET', '/internships/application-status');
            assert.strictEqual(stBackToAuto.body.isOpen, false);
            assert.strictEqual(stBackToAuto.body.mode, 'AUTO');
            assert.strictEqual(stBackToAuto.body.reason, 'CLOSED');
            const resBackToClosed = await makeMultipartRequest('/internships', makeBaseFields(), mockFiles);
            assert.strictEqual(resBackToClosed.status, 403);
            assert.strictEqual(resBackToClosed.body.error, 'APPLICATIONS_CLOSED');

            // 5. AUTO + inside window -> OPEN and submission accepted
            await ensureOpenWindow();
            await makeRequest('POST', '/admin/internships/application-switch', { enabled: false });
            const stOpen = await makeRequest('GET', '/internships/application-status');
            assert.strictEqual(stOpen.body.isOpen, true);
            assert.strictEqual(stOpen.body.mode, 'AUTO');
            assert.strictEqual(stOpen.body.reason, 'OPEN');
            const createOk = await makeMultipartRequest('/internships', makeBaseFields(), mockFiles);
            assert.strictEqual(createOk.status, 200);
            assert.strictEqual(createOk.body.success, true);
            const createdAppId = createOk.body.id;

            // 5. Duplicate check endpoint masks ID and returns matchedOn
            const checkDup = await makeRequest('POST', '/internships/check-duplicate', {
                fullName: 'ashutosh   NAYAK.',
                dob: '2004-12-08',
                mobile: '9999988888',
                email: 'different@example.com'
            });
            assert.strictEqual(checkDup.status, 200);
            assert.strictEqual(checkDup.body.duplicate, true);
            assert.ok(checkDup.body.maskedApplicationHint.includes('*'));
            assert.notStrictEqual(checkDup.body.maskedApplicationHint, createdAppId);
            assert.ok(checkDup.body.matchedOn.includes('name+dob'));

            // 6. Second submission with same name+DOB (casing/spacing variant) -> 409
            const dupNameDob = await makeMultipartRequest('/internships', makeBaseFields({
                name: 'ashutosh  NAYAK',
                mobile: '9111122222',
                email: 'other1@example.com'
            }), mockFiles);
            assert.strictEqual(dupNameDob.status, 409);
            assert.strictEqual(dupNameDob.body.error, 'DUPLICATE_APPLICATION');

            // 7. Same email -> 409
            const dupEmail = await makeMultipartRequest('/internships', makeBaseFields({
                name: 'Another Student',
                dob: '2003-01-01',
                mobile: '9222233333',
                email: 'ASHUTOSH.TEST@example.com'
            }), mockFiles);
            assert.strictEqual(dupEmail.status, 409);
            assert.strictEqual(dupEmail.body.error, 'DUPLICATE_APPLICATION');

            // 8. Same mobile -> 409
            const dupMobile = await makeMultipartRequest('/internships', makeBaseFields({
                name: 'Third Student',
                dob: '2002-02-02',
                mobile: '+91 9876543210',
                email: 'other3@example.com'
            }), mockFiles);
            assert.strictEqual(dupMobile.status, 409);
            assert.strictEqual(dupMobile.body.error, 'DUPLICATE_APPLICATION');

            // 9. Edit flow fails with wrong DOB
            const badVerify = await makeRequest('POST', '/internships/verify-edit-access', {
                applicationId: createdAppId,
                dob: '1999-01-01',
                contact: '9876543210'
            });
            assert.strictEqual(badVerify.status, 403);

            // 10. Edit flow succeeds with correct ID + DOB + mobile
            const goodVerify = await makeRequest('POST', '/internships/verify-edit-access', {
                applicationId: createdAppId,
                dob: '2004-12-08',
                contact: '9876543210'
            });
            assert.strictEqual(goodVerify.status, 200);
            assert.ok(goodVerify.body.editToken);
        });

        await test('Admin: Applicant Summary Report (unique counts, duplicate exclusion, auth, no PII)', async () => {
            // Seed 3 submissions for one person + 1 marked DUPLICATE + 1 unique person
            const insertRow = (id, name, dob, mobile, email, status, appliedDate, techInterest, institution) => {
                const { normalizeApplicationIdentity } = require('../utils/internshipNorm.util');
                const norm = normalizeApplicationIdentity({ name, dob, mobile, email });
                return database.run(
                    `INSERT INTO applications (id, name, dob, gender, mobile, email, address, state, district,
                        qualification, branch, institution, semester, cgpa, sop, location, duration, techInterest,
                        status, appliedDate, history, evaluations, name_norm, dob_norm, mobile_norm, email_norm)
                     VALUES (?, ?, ?, 'Male', ?, ?, 'Secret Addr', 'Odisha', 'Khordha',
                        'MCA – Master of Computer Applications', '', ?, '4th', '8.5', 'SOP', 'Bhubaneswar',
                        '6 Months', ?, ?, ?, '[]', '[]', ?, ?, ?, ?)`,
                    [id, name, dob, mobile, email, institution, techInterest, status, appliedDate,
                     norm.name_norm, norm.dob_norm, norm.mobile_norm, norm.email_norm]
                );
            };

            const tag = 'SUMMARYTEST';
            await insertRow(`${tag}-1`, 'Repeat Student', '2004-01-01', '9000011111', 'rep1@example.com', 'Submitted', '2026-12-10', 'Web Technologies', 'Test College A');
            await insertRow(`${tag}-2`, 'repeat   STUDENT', '2004-01-01', '9000011111', 'rep1@example.com', 'Submitted', '2026-12-11', 'Generative AI', 'Test College A');
            await insertRow(`${tag}-3`, 'Repeat Student.', '2004-01-01', '9000011111', 'rep1@example.com', 'DUPLICATE', '2026-12-12', 'Data Science', 'Test College A');
            await insertRow(`${tag}-4`, 'Solo Student', '2003-05-05', '9000022222', 'solo@example.com', 'Submitted', '2026-12-11', 'Cyber Security', 'Test College B');

            // Unauthenticated / non-admin must be rejected (401/403)
            const http = require('http');
            const unauthStatus = await new Promise((resolve, reject) => {
                const req = http.get(`${BASE_URL}/admin/internships/summary`, res => {
                    res.resume();
                    resolve(res.statusCode);
                });
                req.on('error', reject);
            });
            assert.ok(unauthStatus === 401 || unauthStatus === 403, `Expected 401/403 for unauthenticated summary, got ${unauthStatus}`);

            // Admin login token for protected endpoints
            const adminLogin = await makeRequest('POST', '/auth/login', {
                username: process.env.TEST_ADMIN_USER || 'admin',
                password: process.env.TEST_ADMIN_PASSWORD || 'admin123'
            });
            const adminHeaders = (adminLogin.body && adminLogin.body.token)
                ? { Authorization: `Bearer ${adminLogin.body.token}` }
                : {};

            // Admin summary call scoped to the test dates
            const sumRes = await makeRequest('GET', '/admin/internships/summary?from=2026-12-10&to=2026-12-12', null, adminHeaders);
            assert.strictEqual(sumRes.status, 200);
            const s = sumRes.body;
            assert.strictEqual(s.totalSubmissions, 4);
            // Repeat Student (rows 1 & 2, row 3 is DUPLICATE excluded) + Solo Student (row 4) = 2 unique
            assert.strictEqual(s.uniqueApplicants, 2);
            assert.strictEqual(s.duplicateSubmissions, s.totalSubmissions - s.uniqueApplicants);
            // No PII fields anywhere in response
            const serialized = JSON.stringify(s);
            assert.ok(!serialized.includes('9000011111'), 'Must not leak mobile');
            assert.ok(!serialized.includes('rep1@example.com'), 'Must not leak email');
            assert.ok(!serialized.includes('Secret Addr'), 'Must not leak address');
            assert.ok(Array.isArray(s.duplicateGroups) && s.duplicateGroups.length >= 1);
            // Latest eligible row for Repeat Student is Generative AI (row 2, since row 3 is DUPLICATE)
            assert.ok(s.byDomain.some(d => d.label === 'Generative AI' && d.count === 1));

            // PDF export: unauthenticated rejected (401/403)
            const unauthPdfStatus = await new Promise((resolve, reject) => {
                const req = http.get(`${BASE_URL}/admin/internships/summary/export-pdf`, res => {
                    res.resume();
                    resolve(res.statusCode);
                });
                req.on('error', reject);
            });
            assert.ok(unauthPdfStatus === 401 || unauthPdfStatus === 403, `Expected 401/403 for unauthenticated PDF export, got ${unauthPdfStatus}`);

            // PDF export: admin gets 200 application/pdf starting with %PDF
            const pdfResult = await new Promise((resolve, reject) => {
                const req = http.get(`${BASE_URL}/admin/internships/summary/export-pdf?from=2026-12-10&to=2026-12-12`, {
                    headers: adminHeaders
                }, res => {
                    const chunks = [];
                    res.on('data', c => chunks.push(c));
                    res.on('end', () => resolve({
                        status: res.statusCode,
                        contentType: res.headers['content-type'] || '',
                        body: Buffer.concat(chunks)
                    }));
                });
                req.on('error', reject);
            });
            assert.strictEqual(pdfResult.status, 200);
            assert.ok(pdfResult.contentType.includes('application/pdf'), `Expected application/pdf, got ${pdfResult.contentType}`);
            assert.ok(pdfResult.body.slice(0, 4).toString('ascii') === '%PDF', 'PDF body must start with %PDF');
        });

    } finally {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await database.close();

        // 1. Delete test database and all journals
        const dbFiles = [testDbPath, `${testDbPath}-wal`, `${testDbPath}-shm`, `${testDbPath}-journal`];
        for (const f of dbFiles) {
            if (fs.existsSync(f)) {
                try { fs.unlinkSync(f); } catch (e) {}
            }
        }

        // 2. Clean up ONLY files created during this test run in upload directories
        for (const dir of uploadDirs) {
            if (fs.existsSync(dir)) {
                for (const file of fs.readdirSync(dir)) {
                    const fullPath = path.join(dir, file);
                    if (!initialUploadFiles.has(fullPath)) {
                        try { fs.unlinkSync(fullPath); } catch (e) {}
                    }
                }
            }
        }
    }

    console.log('\n==================================================');
    console.log("   TEST SUMMARY: " + passed + " PASSED | " + failed + " FAILED");
    console.log('==================================================\n');

    if (failed > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

if (require.main === module) {
    runTests().catch(err => {
        console.error('Fatal test error:', err);
        process.exit(1);
    });
}

module.exports = { runTests };
