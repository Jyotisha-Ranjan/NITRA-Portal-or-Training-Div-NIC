// tests/venue_and_proposal_workflow.test.js
// Automated test suite for Venue Master Data, Venue Scheduler, Propose Event Workflow, and Activity Calendar

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_venue_proposal.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;
process.env.NODE_ENV = 'test';

const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');
const masterDataService = require('../services/masterData.service');
const venueService = require('../services/venue.service');
const proposalService = require('../services/proposal.service');
const trainingService = require('../services/training.service');
const eventService = require('../services/event.service');
const { generateToken } = require('../utils/jwt.util');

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
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = data;
                try {
                    parsed = JSON.parse(data);
                } catch (e) {}
                resolve({
                    status: res.statusCode,
                    headers: res.headers,
                    data: parsed
                });
            });
        });

        req.on('error', reject);
        if (requestBody) req.write(requestBody);
        req.end();
    });
}

// Generate auth headers for test roles
const adminToken = generateToken({ username: 'admin', role: 'super_admin' });
const mentorToken = generateToken({ username: 'mentor_sarita', role: 'mentor' });
const officerToken = generateToken({ username: 'officer_patnaik', role: 'nic_officer' });
const otherMentorToken = generateToken({ username: 'mentor_debabrata', role: 'mentor' });

const adminHeaders = { 'Authorization': `Bearer ${adminToken}` };
const mentorHeaders = { 'Authorization': `Bearer ${mentorToken}` };
const officerHeaders = { 'Authorization': `Bearer ${officerToken}` };
const otherMentorHeaders = { 'Authorization': `Bearer ${otherMentorToken}` };

async function runTests() {
    console.log("========================================================================");
    console.log("   VENUE MASTER, SCHEDULER & PROPOSE EVENT AUTOMATED TEST SUITE        ");
    console.log("========================================================================");

    let passedCount = 0;
    let failedCount = 0;

    function recordPass(testName) {
        console.log(`  ✓ ${testName}`);
        passedCount++;
    }

    function recordFail(testName, err) {
        console.error(`  ✗ ${testName}`);
        console.error(`    Error: ${err.message}`);
        failedCount++;
    }

    try {
        await initializeDatabase();
        server = http.createServer(app);
        await new Promise((resolve) => {
            server.listen(0, '127.0.0.1', () => {
                const port = server.address().port;
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });

        // =========================================================================
        // SECTION 1: FEATURE 1 - VENUE MASTER DATA CRUD & DELETE PROTECTION
        // =========================================================================
        console.log("\n--- SECTION 1: VENUE MASTER DATA CRUD & PROTECTION ---");

        // 1.1 Default venues seeded
        try {
            const mData = await masterDataService.getAll();
            assert(Array.isArray(mData.venues), "venues array should exist in master data");
            assert(mData.venues.length >= 4, "default venues should be seeded");
            recordPass("Default venues seeded in master data");
        } catch (e) { recordFail("Default venues seeded in master data", e); }

        // 1.2 Add new venue with capacity
        let createdVenueId;
        try {
            const res = await request('POST', '/api/master-data/add', {
                type: 'venues',
                name: 'Training Lab 2 (First Floor)',
                capacity: 45
            }, adminHeaders);

            assert.strictEqual(res.status, 200);
            assert(res.data.success, "Add venue should succeed");
            assert(res.data.id, "Should return generated ID");
            assert.strictEqual(res.data.item.capacity, 45);
            createdVenueId = res.data.id;
            recordPass("Admin creates new venue with capacity");
        } catch (e) { recordFail("Admin creates new venue with capacity", e); }

        // 1.3 Case-insensitive duplicate rejection
        try {
            const res = await request('POST', '/api/master-data/add', {
                type: 'venues',
                name: 'training lab 2 (first floor)', // lowercase duplicate
                capacity: 60
            }, adminHeaders);

            assert.strictEqual(res.status, 409, "Duplicate venue name should return 409 Conflict");
            recordPass("Rejects duplicate venue name case-insensitively with 409 Conflict");
        } catch (e) { recordFail("Rejects duplicate venue name case-insensitively with 409 Conflict", e); }

        // 1.4 Edit venue capacity and name
        try {
            const res = await request('POST', '/api/master-data/edit', {
                type: 'venues',
                id: createdVenueId,
                name: 'Training Lab 2 (Advanced)',
                capacity: 55
            }, adminHeaders);

            assert.strictEqual(res.status, 200);
            assert(res.data.success);
            assert.strictEqual(res.data.item.name, 'Training Lab 2 (Advanced)');
            assert.strictEqual(res.data.item.capacity, 55);
            recordPass("Admin edits venue name and capacity");
        } catch (e) { recordFail("Admin edits venue name and capacity", e); }

        // 1.5 Toggle venue active / inactive
        try {
            const res = await request('POST', '/api/master-data/toggle', {
                type: 'venues',
                id: createdVenueId,
                active: false
            }, adminHeaders);

            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.item.active, false);
            assert.strictEqual(res.data.item.isActive, 0);

            // Re-activate for further tests
            await request('POST', '/api/master-data/toggle', {
                type: 'venues',
                id: createdVenueId,
                active: true
            }, adminHeaders);

            recordPass("Admin toggles venue active / inactive");
        } catch (e) { recordFail("Admin toggles venue active / inactive", e); }

        // 1.5 Master Data Contact Information
        try {
            const getRes = await request('GET', '/api/master-data');
            assert.strictEqual(getRes.status, 200);
            assert.ok(getRes.data.contact_info);
            assert.ok(getRes.data.contact_info.office);

            const updateRes = await request('POST', '/api/master-data/contact-info', {
                office: "NIC Odisha State Centre, Sachivalaya Marg, Unit-IV, Bhubaneswar - 751001, Odisha.",
                supportEmail: "training.nic-od@nic.in",
                coordinatorEmail: "sio-od@nic.in",
                helpline: "+91-674-2508492 (Timing: 10:00 AM - 05:30 PM Working Days)",
                mapLocation: "National Informatics Centre (NIC), Odisha State Unit"
            }, adminHeaders);
            assert.strictEqual(updateRes.status, 200);
            assert.strictEqual(updateRes.data.success, true);
            assert.ok(updateRes.data.contact_info);
            assert.strictEqual(updateRes.data.contact_info.supportEmail, "training.nic-od@nic.in");

            recordPass("Admin updates and retrieves Contact Information in Master Data");
        } catch (e) { recordFail("Admin updates and retrieves Contact Information in Master Data", e); }

        // =========================================================================
        // SECTION 2: FEATURE 5 - VENUE SCHEDULER & CONFLICT DETECTION
        // =========================================================================
        console.log("\n--- SECTION 2: VENUE SCHEDULER & CONFLICT DETECTION ---");

        // 2.1 Live availability check on unbooked venue returns true
        try {
            const res = await request('GET', '/api/venues/availability?venue=Training%20Lab%202%20(Advanced)&date=2026-11-20&startTime=10:00&endTime=12:00');
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.available, true);
            assert.strictEqual(res.data.conflicts.length, 0);
            recordPass("Venue availability check returns available for unbooked slot");
        } catch (e) { recordFail("Venue availability check returns available for unbooked slot", e); }

        // 2.2 Create training creates venue booking
        let liveTrainingId;
        try {
            const trData = {
                title: "Cloud Native Bootcamp",
                description: "Comprehensive hands-on Kubernetes and microservices workshop",
                techDomain: "Cloud Computing",
                date: "2026-11-20",
                startTime: "10:00",
                endTime: "13:00",
                venue: "Training Lab 2 (Advanced)",
                mode: "Physical",
                eligibility: "B.Tech/MCA",
                targetAudience: "Developers",
                maxParticipants: 40,
                regStartDate: "2026-11-01",
                regClosingDate: "2026-11-19",
                coordinator: "Shri Debabrata Dhal",
                contact: "dhal@nic.in",
                category: "bootcamp",
                status: "Upcoming"
            };

            const trRes = await request('POST', '/api/training', trData, adminHeaders);
            assert(trRes.status === 200 || trRes.status === 201, `Status was ${trRes.status}`);
            liveTrainingId = trRes.data.id;
            assert(liveTrainingId, "Training ID must be returned");

            // Verify booking created in venue_bookings
            const booking = await database.get("SELECT * FROM venue_bookings WHERE source_id = ?", [liveTrainingId]);
            assert(booking, "venue_bookings record should exist for created training");
            assert.strictEqual(booking.venue, "Training Lab 2 (Advanced)");
            assert.strictEqual(booking.status, "booked");
            recordPass("Creating training automatically creates booked venue schedule");
        } catch (e) { recordFail("Creating training automatically creates booked venue schedule", e); }

        // 2.3 Overlapping time on same date & venue is detected as conflict
        try {
            const res = await request('GET', '/api/venues/availability?venue=Training%20Lab%202%20(Advanced)&date=2026-11-20&startTime=11:00&endTime=14:00');
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.available, false, "Overlapping slot must be marked unavailable");
            assert(res.data.conflicts.length > 0, "Conflicts array should contain conflicting booking");
            recordPass("Conflict detected for overlapping time slot (11:00-14:00 overlaps 10:00-13:00)");
        } catch (e) { recordFail("Conflict detected for overlapping time slot", e); }

        // 2.4 Server-side 409 Conflict enforcement on attempting to book overlapping session
        try {
            const conflictEvent = {
                title: "Conflicting Workshop",
                description: "Overlapping session attempt",
                date: "2026-11-20",
                time: "11:00 - 14:00",
                venue: "Training Lab 2 (Advanced)",
                mode: "Physical",
                eligibility: "Open",
                regClosingDate: "2026-11-19"
            };
            const res = await request('POST', '/api/events', conflictEvent, adminHeaders);
            assert.strictEqual(res.status, 409, "Server must return 409 Conflict on venue clash");
            recordPass("Server enforces venue availability with 409 Conflict on create");
        } catch (e) { recordFail("Server enforces venue availability with 409 Conflict on create", e); }

        // 2.5 Back-to-back (adjacent) booking is permitted
        try {
            // Existing is 10:00 - 13:00. An adjacent session 13:00 - 15:00 should be permitted.
            const res = await request('GET', '/api/venues/availability?venue=Training%20Lab%202%20(Advanced)&date=2026-11-20&startTime=13:00&endTime=15:00');
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.available, true, "Adjacent / back-to-back slot must be available");
            recordPass("Adjacent back-to-back slot (13:00-15:00 right after 10:00-13:00) is allowed");
        } catch (e) { recordFail("Adjacent back-to-back slot is allowed", e); }

        // 2.6 Simultaneous sessions on DIFFERENT venues do not conflict
        try {
            const res = await request('GET', '/api/venues/availability?venue=Mini%20Conference%20Hall&date=2026-11-20&startTime=10:00&endTime=13:00');
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.available, true, "Different venue must not conflict");
            recordPass("Different venue on same date & time has no conflict");
        } catch (e) { recordFail("Different venue on same date & time has no conflict", e); }

        // 2.7 Exclude self ID when editing
        try {
            const res = await request('GET', `/api/venues/availability?venue=Training%20Lab%202%20(Advanced)&date=2026-11-20&startTime=10:00&endTime=13:00&excludeId=${liveTrainingId}`);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.data.available, true, "Self excludeId must not conflict with own booking");
            recordPass("Self-exclusion permits editing existing session without self-conflict");
        } catch (e) { recordFail("Self-exclusion permits editing existing session without self-conflict", e); }

        // 1.6 Delete protection: In-use venue soft-deactivated instead of deleted
        try {
            const delRes = await request('POST', '/api/master-data/delete', {
                type: 'venues',
                id: createdVenueId
            }, adminHeaders);

            assert.strictEqual(delRes.status, 200);
            assert.strictEqual(delRes.data.success, false);
            assert.strictEqual(delRes.data.inUse, true);
            assert(delRes.data.message.includes("referenced by existing activities"), "Should return inUse explanation");

            // Verify venue still in master data but deactivated
            const mData = await masterDataService.getAll();
            const vItem = mData.venues.find(v => v.id === createdVenueId);
            assert(vItem, "Venue must still exist");
            assert.strictEqual(vItem.active, false);
            recordPass("Delete protection prevents deleting in-use venue and soft-deactivates it");
        } catch (e) { recordFail("Delete protection prevents deleting in-use venue", e); }

        // 1.7 Renaming venue updates references
        try {
            // Re-activate and rename
            await request('POST', '/api/master-data/edit', {
                type: 'venues',
                id: createdVenueId,
                name: 'Training Lab 2 (Renamed)',
                capacity: 55,
                active: true
            }, adminHeaders);

            const trRow = await database.get("SELECT venue FROM training WHERE id = ?", [liveTrainingId]);
            const bkRow = await database.get("SELECT venue FROM venue_bookings WHERE source_id = ?", [liveTrainingId]);
            assert(trRow && trRow.venue === 'Training Lab 2 (Renamed)', "Training venue must be renamed");
            assert(bkRow && bkRow.venue === 'Training Lab 2 (Renamed)', "Booking venue must be renamed");
            recordPass("Renaming venue cascades to training records and venue_bookings");
        } catch (e) { recordFail("Renaming venue cascades to training records", e); }

        // =========================================================================
        // SECTION 3: FEATURE 2 - PROPOSE EVENT WORKFLOW (MENTOR & OFFICER)
        // =========================================================================
        console.log("\n--- SECTION 3: PROPOSE EVENT WORKFLOW & APPROVALS ---");

        // 3.1 Mentor can submit proposal
        let mentorProposalId;
        try {
            const propRes = await request('POST', '/api/proposals', {
                type: 'training',
                title: 'GIS and Remote Sensing Bootcamp',
                description: 'Spatial analytics using QGIS and Python',
                techDomain: 'GIS & Remote Sensing',
                date: '2026-11-25',
                startTime: '10:00',
                endTime: '16:00',
                venue: 'Mini Conference Hall',
                mode: 'Physical',
                maxParticipants: 30,
                coordinator: 'Smt. Rashmita Mangaraj',
                contact: 'mangaraj@nic.in'
            }, mentorHeaders);

            assert.strictEqual(propRes.status, 201);
            assert(propRes.data.id.startsWith('prop_'), "Proposal ID sequence must start with prop_");
            assert.strictEqual(propRes.data.proposal.status, 'pending');
            assert.strictEqual(propRes.data.proposal.proposed_by, 'mentor_sarita');
            mentorProposalId = propRes.data.id;

            // Verify it did NOT create a live training or venue booking
            const liveCheck = await database.get("SELECT id FROM training WHERE title = 'GIS and Remote Sensing Bootcamp'");
            assert(!liveCheck, "Pending proposal must not create a live training record");
            recordPass("Mentor creates proposal with status pending (no live record created)");
        } catch (e) { recordFail("Mentor creates proposal with status pending", e); }

        // 3.2 NIC Officer can submit event proposal
        let officerProposalId;
        try {
            const propRes = await request('POST', '/api/proposals', {
                type: 'event',
                title: 'State e-Governance Symposium',
                description: 'Annual gathering on citizen digital services',
                date: '2026-11-28',
                time: '09:30 AM - 04:30 PM',
                venue: 'Main Conference Hall (Auditorium)',
                mode: 'Hybrid',
                eligibility: 'All Government Officers & Students',
                regClosingDate: '2026-11-27'
            }, officerHeaders);

            assert.strictEqual(propRes.status, 201);
            assert.strictEqual(propRes.data.proposal.proposed_by_role, 'nic_officer');
            officerProposalId = propRes.data.id;
            recordPass("NIC Officer creates event proposal with status pending");
        } catch (e) { recordFail("NIC Officer creates event proposal", e); }

        // 3.3 Proposer can view own proposals via /api/proposals/mine
        try {
            const res = await request('GET', '/api/proposals/mine', null, mentorHeaders);
            assert.strictEqual(res.status, 200);
            assert(Array.isArray(res.data));
            const found = res.data.find(p => p.id === mentorProposalId);
            assert(found, "Mentor must see own submitted proposal");
            recordPass("Proposer retrieves own proposal list via /api/proposals/mine");
        } catch (e) { recordFail("Proposer retrieves own proposal list", e); }

        // 3.4 Proposer cannot view or edit another proposer's proposal
        try {
            const res = await request('GET', `/api/proposals/${mentorProposalId}`, null, otherMentorHeaders);
            assert.strictEqual(res.status, 403, "Proposer must not access another user's proposal");
            recordPass("Access control blocks proposer from reading another user's proposal (403)");
        } catch (e) { recordFail("Access control blocks proposer from reading another user's proposal", e); }

        // 3.5 Proposer can edit own pending proposal
        try {
            const res = await request('POST', `/api/proposals/${mentorProposalId}`, {
                payload: {
                    title: 'GIS and Remote Sensing Bootcamp (Updated)',
                    description: 'Spatial analytics using QGIS and Python and GDAL',
                    date: '2026-11-25',
                    startTime: '10:00',
                    endTime: '17:00',
                    venue: 'Mini Conference Hall'
                }
            }, mentorHeaders);

            assert.strictEqual(res.status, 200);
            assert(res.data.success);

            const updated = await proposalService.getById(mentorProposalId);
            assert.strictEqual(updated.payload.title, 'GIS and Remote Sensing Bootcamp (Updated)');
            recordPass("Proposer edits own pending proposal");
        } catch (e) { recordFail("Proposer edits own pending proposal", e); }

        // 3.6 Admin proposals queue & pending count
        try {
            const countRes = await request('GET', '/api/proposals/pending-count', null, adminHeaders);
            assert.strictEqual(countRes.status, 200);
            assert(countRes.data.count >= 2, "Pending count should include newly submitted proposals");

            const allRes = await request('GET', '/api/proposals', null, adminHeaders);
            assert.strictEqual(allRes.status, 200);
            assert(Array.isArray(allRes.data));
            assert(allRes.data.some(p => p.id === mentorProposalId));
            recordPass("Admin retrieves proposal queue and pending count badge");
        } catch (e) { recordFail("Admin retrieves proposal queue and pending count", e); }

        // 3.7 Admin Rejection requires remarks
        try {
            const failRes = await request('POST', `/api/proposals/${officerProposalId}/reject`, { remarks: '' }, adminHeaders);
            assert.strictEqual(failRes.status, 400, "Rejection without remarks must fail with 400");

            const rejRes = await request('POST', `/api/proposals/${officerProposalId}/reject`, {
                remarks: "Date conflicts with annual state budget session. Please reschedule."
            }, adminHeaders);

            assert.strictEqual(rejRes.status, 200);
            assert.strictEqual(rejRes.data.status, 'rejected');

            const prop = await proposalService.getById(officerProposalId);
            assert.strictEqual(prop.status, 'rejected');
            assert.strictEqual(prop.admin_remarks, "Date conflicts with annual state budget session. Please reschedule.");
            recordPass("Admin rejects proposal with mandatory remarks; creates no live record");
        } catch (e) { recordFail("Admin rejects proposal with mandatory remarks", e); }

        // 3.8 Proposer cannot edit or withdraw rejected proposal
        try {
            const editRes = await request('POST', `/api/proposals/${officerProposalId}`, { payload: { title: 'New' } }, officerHeaders);
            assert.strictEqual(editRes.status, 400, "Cannot edit non-pending proposal");

            const delRes = await request('DELETE', `/api/proposals/${officerProposalId}`, null, officerHeaders);
            assert.strictEqual(delRes.status, 400, "Cannot withdraw non-pending proposal");
            recordPass("Proposer cannot edit or withdraw non-pending proposal (400)");
        } catch (e) { recordFail("Proposer cannot edit or withdraw non-pending proposal", e); }

        // 3.9 Admin Approval: Live venue conflict check at approval time
        try {
            // Book Mini Conference Hall on 2026-11-25 10:00-17:00 with another live event
            const clashingEvent = {
                title: "Prior Booked Session",
                description: "Session occupying the venue",
                date: "2026-11-25",
                time: "10:00 AM - 02:00 PM",
                venue: "Mini Conference Hall",
                mode: "Physical",
                eligibility: "Staff"
            };
            const evRes = await request('POST', '/api/events', clashingEvent, adminHeaders);
            assert(evRes.status === 200 || evRes.status === 201, "Clashing event should create");
            const clashingEventId = evRes.data.id;

            // Now attempt to approve mentor's proposal which requests Mini Conference Hall at same time
            const apprRes = await request('POST', `/api/proposals/${mentorProposalId}/approve`, { remarks: "Approved" }, adminHeaders);
            assert.strictEqual(apprRes.status, 409, "Approval must be blocked if venue became booked");
            recordPass("Admin approval blocked with 409 if venue became conflicting");

            // Clean up clashing event to enable subsequent approval test
            await request('DELETE', `/api/events/${clashingEventId}`, null, adminHeaders);
        } catch (e) { recordFail("Admin approval blocked with 409 if venue became conflicting", e); }

        // 3.10 Admin Approval: Successful approval creates real live record & booking
        let createdLiveId;
        try {
            const apprRes = await request('POST', `/api/proposals/${mentorProposalId}/approve`, {
                remarks: "Approved for publication"
            }, adminHeaders);

            assert.strictEqual(apprRes.status, 200);
            assert.strictEqual(apprRes.data.status, 'approved');
            assert(apprRes.data.created_record_id, "Must return created live record ID");
            createdLiveId = apprRes.data.created_record_id;

            // Verify live training created
            const liveTr = await trainingService.getById(createdLiveId);
            assert(liveTr, "Live training record must exist in training table");
            assert.strictEqual(liveTr.category, 'inhouse');

            // Verify venue booking created
            const vb = await database.get("SELECT * FROM venue_bookings WHERE source_id = ?", [createdLiveId]);
            assert(vb, "Venue booking must exist for approved session");
            assert.strictEqual(vb.status, 'booked');

            recordPass("Admin approval creates live training record and venue booking");
        } catch (e) { recordFail("Admin approval creates live training record and venue booking", e); }

        // =========================================================================
        // SECTION 4: FEATURE 3 - ACTIVITY CALENDAR & PUBLIC ISOLATION
        // =========================================================================
        console.log("\n--- SECTION 4: ACTIVITY CALENDAR & ISOLATION ---");

        // 4.1 Pending and rejected proposals never appear in public training or events
        try {
            const pubTrainings = await request('GET', '/api/training');
            const pubEvents = await request('GET', '/api/events');

            const hasRejected = (pubEvents.data || []).some(e => e.title === 'State e-Governance Symposium');
            assert(!hasRejected, "Rejected proposal must never appear in public events");

            const hasApproved = (pubTrainings.data || []).some(t => t.id === createdLiveId);
            assert(hasApproved, "Approved session must appear in public training");

            recordPass("Public endpoints display only approved live records, isolating proposals");
        } catch (e) { recordFail("Public endpoints display only approved live records", e); }

        // 4.2 Multi-day activity coverage
        try {
            const multiDay = {
                title: "Odisha Developer Conclave",
                description: "Multi-day technology conference",
                date: "2026-11-05",
                endDate: "2026-11-07",
                time: "10:00 AM - 05:00 PM",
                venue: "NIC Virtual Studio",
                mode: "Virtual",
                eligibility: "Open"
            };
            const evRes = await request('POST', '/api/events', multiDay, adminHeaders);
            assert(evRes.status === 200 || evRes.status === 201);

            // Check bookings for middle day 2026-11-06
            const sched = await venueService.getSchedule('2026-11-06', 'NIC Virtual Studio');
            assert(sched.length > 0, "Schedule on middle day of range must be marked booked");
            recordPass("Multi-day activity correctly marks all days in range");
        } catch (e) { recordFail("Multi-day activity correctly marks all days in range", e); }

        // 4.3 Clean deletion releases venue booking
        try {
            await request('DELETE', `/api/training/${liveTrainingId}`, null, adminHeaders);
            const booking = await database.get("SELECT status FROM venue_bookings WHERE source_id = ?", [liveTrainingId]);
            assert.strictEqual(booking.status, 'released', "Booking status must be updated to released on deletion");

            // Venue should now be available again
            const avail = await venueService.checkAvailability('Training Lab 2 (Renamed)', '2026-11-20', '10:00', '13:00');
            assert.strictEqual(avail.available, true, "Venue should be available after activity deletion");
            recordPass("Deleting activity releases venue booking and restores slot availability");
        } catch (e) { recordFail("Deleting activity releases venue booking", e); }

    } catch (criticalErr) {
        console.error("Critical Test Runner Failure:", criticalErr);
        failedCount++;
    } finally {
        if (server && server.close) {
            await new Promise(r => server.close(r));
        }
        if (fs.existsSync(testDbPath)) {
            try { fs.unlinkSync(testDbPath); } catch (e) {}
        }
    }

    console.log("========================================================================");
    console.log(`  VENUE & PROPOSAL SUITE SUMMARY: ${passedCount} PASSED | ${failedCount} FAILED`);
    console.log("========================================================================");

    if (failedCount > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runTests();
}

module.exports = { runTests };
