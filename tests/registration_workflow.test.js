// tests/registration_workflow.test.js
// Comprehensive automated test suite for Registration Workflow, Dynamic Form Fields, Guards and Export

const fs = require('fs');
const path = require('path');

const TEST_DB_PATH = path.join(__dirname, 'test_registration_workflow.db');
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';

const dbHelper = require('../config/database');
const { createSchema } = require('../models/schema');
const registrationFieldService = require('../services/registrationField.service');
const registrationService = require('../services/registration.service');
const trainingService = require('../services/training.service');
const eventService = require('../services/event.service');

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName) {
    if (condition) {
        console.log(`  ✓ ${testName}`);
        passedTests++;
    } else {
        console.error(`  ✗ FAILED: ${testName}`);
        failedTests++;
    }
}

async function assertRejects(asyncFn, testName) {
    try {
        await asyncFn();
        console.error(`  ✗ FAILED (Expected rejection): ${testName}`);
        failedTests++;
    } catch (e) {
        console.log(`  ✓ ${testName} (Rejected: ${e.message})`);
        passedTests++;
    }
}

async function cleanupDb() {
    try {
        await dbHelper.close();
    } catch (e) { }
    ['', '-wal', '-shm'].forEach(ext => {
        const p = TEST_DB_PATH + ext;
        if (fs.existsSync(p)) {
            try { fs.unlinkSync(p); } catch (e) { }
        }
    });
}

// Client-side helper simulation for button status logic
function normalizeProgrammeStatus(raw) {
    if (!raw) return 'Upcoming';
    const s = String(raw).trim().toLowerCase();
    if (s === 'completed' || s === 'closed' || s === 'finished') return 'Completed';
    if (s === 'in-progress' || s === 'in_progress' || s === 'ongoing' || s === 'live' || s === 'active') return 'In-Progress';
    return 'Upcoming';
}

function renderProgrammeRegistrationButton(item, category, isDetail = false) {
    const status = normalizeProgrammeStatus(item.status);
    const sizeClass = isDetail ? "px-4" : "btn-sm";

    if (status === 'In-Progress') {
        return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">In-Progress</button>`;
    }
    if (status === 'Completed') {
        return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">Completed</button>`;
    }

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

    if (item.regStatus && String(item.regStatus).trim().toLowerCase() === 'closed') {
        return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">Registration Closed</button>`;
    }

    if (item.regStartDate && String(item.regStartDate).trim()) {
        const start = String(item.regStartDate).trim();
        if (today < start) {
            return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">Registration Opens on ${start}</button>`;
        }
    }

    if (item.regClosingDate && String(item.regClosingDate).trim()) {
        const closing = String(item.regClosingDate).trim();
        if (today > closing) {
            return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">Registration Closed</button>`;
        }
    }

    const maxP = item.maxParticipants ? parseInt(item.maxParticipants, 10) : null;
    const currentCount = item.registrationsCount !== undefined ? parseInt(item.registrationsCount, 10) : (Array.isArray(item.registrations) ? item.registrations.length : 0);
    if (maxP && maxP > 0 && currentCount >= maxP) {
        return `<button class="btn ${sizeClass} btn-secondary" disabled aria-disabled="true">Seats Full</button>`;
    }

    const progType = (category === 'events' || category === 'event' || item.speakers) ? 'event' : 'training';
    return `<button onclick="openDynamicRegistrationModal('${progType}', '${item.id}', '${item.title}')" class="btn ${sizeClass} btn-primary font-medium">Registration Open</button>`;
}

function sanitizeSpreadsheetCell(val) {
    if (val === undefined || val === null) return '';
    const s = String(val);
    if (/^[=+\-@]/.test(s)) {
        return "'" + s;
    }
    return s;
}

async function runTests() {
    console.log('========================================================================');
    console.log('        REGISTRATION WORKFLOW & DYNAMIC FORM FIELDS TEST SUITE          ');
    console.log('========================================================================');

    await cleanupDb();

    try {
        await dbHelper.connect(TEST_DB_PATH);
        await createSchema(dbHelper);

        // ---------------------------------------------------------------------
        // 1. Status-to-Button Helper Logic (All 6 rows of Prompt 2.1 Table)
        // ---------------------------------------------------------------------
        console.log('\n--- 1. Status-to-Button Helper Logic (All 6 Rows) ---');
        const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

        // Row 1: Upcoming, window open, seats available -> "Registration Open" button
        const r1 = renderProgrammeRegistrationButton({
            id: 'tr_001',
            title: 'Sample Bootcamp',
            status: 'Upcoming',
            regStartDate: '2020-01-01',
            regClosingDate: '2030-12-31',
            maxParticipants: 50,
            registrationsCount: 10
        }, 'training');
        assert(r1.includes('Registration Open') && !r1.includes('disabled'), 'Row 1: Upcoming, open window, seats available -> Clickable "Registration Open" button');

        // Row 2: Upcoming, start date still in the future -> Disabled "Registration Opens on <date>"
        const r2 = renderProgrammeRegistrationButton({
            id: 'tr_002',
            title: 'Future Bootcamp',
            status: 'Upcoming',
            regStartDate: '2099-01-01',
            regClosingDate: '2099-12-31',
            maxParticipants: 50,
            registrationsCount: 0
        }, 'training');
        assert(r2.includes('disabled') && r2.includes('Registration Opens on 2099-01-01'), 'Row 2: Upcoming, start date in future -> Disabled "Registration Opens on 2099-01-01"');

        // Row 3: Upcoming, closing date passed -> Disabled "Registration Closed"
        const r3 = renderProgrammeRegistrationButton({
            id: 'tr_003',
            title: 'Past Closing Bootcamp',
            status: 'Upcoming',
            regStartDate: '2020-01-01',
            regClosingDate: '2020-01-02',
            maxParticipants: 50,
            registrationsCount: 10
        }, 'training');
        assert(r3.includes('disabled') && r3.includes('Registration Closed'), 'Row 3: Upcoming, closing date passed -> Disabled "Registration Closed"');

        // Row 4: Upcoming, all seats taken -> Disabled "Seats Full"
        const r4 = renderProgrammeRegistrationButton({
            id: 'tr_004',
            title: 'Full Bootcamp',
            status: 'Upcoming',
            regStartDate: '2020-01-01',
            regClosingDate: '2030-12-31',
            maxParticipants: 20,
            registrationsCount: 20
        }, 'training');
        assert(r4.includes('disabled') && r4.includes('Seats Full'), 'Row 4: Upcoming, all seats taken -> Disabled "Seats Full"');

        // Row 5: In-Progress -> View-only button labelled "In-Progress"
        const r5 = renderProgrammeRegistrationButton({
            id: 'tr_005',
            title: 'Live Workshop',
            status: 'In-Progress',
            maxParticipants: 50,
            registrationsCount: 10
        }, 'training');
        assert(r5.includes('disabled') && r5.includes('aria-disabled="true"') && r5.includes('>In-Progress<'), 'Row 5: In-Progress -> View-only button labelled "In-Progress"');

        // Row 5b: Various in-progress aliases normalized
        assert(normalizeProgrammeStatus('in_progress') === 'In-Progress', 'Helper normalizes "in_progress" to "In-Progress"');
        assert(normalizeProgrammeStatus('live') === 'In-Progress', 'Helper normalizes "live" to "In-Progress"');
        assert(normalizeProgrammeStatus('ongoing') === 'In-Progress', 'Helper normalizes "ongoing" to "In-Progress"');

        // Row 6: Completed -> View-only button labelled "Completed"
        const r6 = renderProgrammeRegistrationButton({
            id: 'tr_006',
            title: 'Finished Event',
            status: 'Completed',
            maxParticipants: 50,
            registrationsCount: 10
        }, 'event');
        assert(r6.includes('disabled') && r6.includes('aria-disabled="true"') && r6.includes('>Completed<'), 'Row 6: Completed -> View-only button labelled "Completed"');

        // Event explicit regStatus = 'closed'
        const rEventClosed = renderProgrammeRegistrationButton({
            id: 'ev_001',
            title: 'Closed Event',
            status: 'Upcoming',
            regStatus: 'closed'
        }, 'event');
        assert(rEventClosed.includes('disabled') && rEventClosed.includes('Registration Closed'), 'Event with regStatus=closed -> Disabled "Registration Closed"');

        // ---------------------------------------------------------------------
        // 2. Registration Fields Management & Protected Rules (Section 2.3)
        // ---------------------------------------------------------------------
        console.log('\n--- 2. Registration Fields Management & Protected Rules ---');

        const initialFields = await registrationFieldService.getFields(true);
        assert(initialFields.length >= 3, 'Initial registration fields exist in database');
        const nameField = initialFields.find(f => f.key === 'name');
        const emailField = initialFields.find(f => f.key === 'email');
        const phoneField = initialFields.find(f => f.key === 'phone');

        assert(nameField && nameField.is_system && nameField.is_required && nameField.is_visible, 'Full Name is system field, mandatory, and visible');
        assert(emailField && emailField.is_system && emailField.is_required && emailField.is_visible, 'Email is system field, mandatory, and visible');
        assert(phoneField && phoneField.is_system && phoneField.is_required && phoneField.is_visible, 'Phone Number is system field, mandatory, and visible');

        // Protected Rule 1: Cannot delete system fields
        await assertRejects(() => registrationFieldService.deleteField(nameField.id), 'Cannot delete system field Full Name');
        await assertRejects(() => registrationFieldService.deleteField(emailField.id), 'Cannot delete system field Email');
        await assertRejects(() => registrationFieldService.deleteField(phoneField.id), 'Cannot delete system field Phone Number');

        // Protected Rule 2: Cannot make Full Name non-mandatory or hidden
        await assertRejects(() => registrationFieldService.updateField(nameField.id, { is_required: false }), 'Cannot make Full Name non-mandatory');
        await assertRejects(() => registrationFieldService.updateField(nameField.id, { is_visible: false }), 'Cannot make Full Name hidden');

        // Protected Rule 3: Cannot make both Email and Phone non-mandatory / hidden
        await registrationFieldService.updateField(phoneField.id, { is_required: false });
        assert(true, 'Can make Phone non-mandatory while Email is mandatory');
        await assertRejects(() => registrationFieldService.updateField(emailField.id, { is_required: false }), 'Cannot make Email non-mandatory when Phone is already non-mandatory');
        // Restore phone requirement
        await registrationFieldService.updateField(phoneField.id, { is_required: true });

        // Add custom fields
        const customFld = await registrationFieldService.createField({
            label: 'College / University',
            type: 'text',
            is_required: true,
            is_visible: true
        });
        assert(customFld && customFld.key.startsWith('cust_'), 'Custom field created with generated key');

        const dropdownFld = await registrationFieldService.createField({
            label: 'Degree Programme',
            type: 'dropdown',
            options: ['B.Tech', 'M.Tech', 'MCA', 'PhD'],
            is_required: false,
            is_visible: true
        });
        assert(dropdownFld && Array.isArray(dropdownFld.options) && dropdownFld.options.length === 4, 'Custom dropdown field created with options');

        // Delete custom field
        const delRes = await registrationFieldService.deleteField(customFld.id);
        assert(delRes && delRes.success, 'Custom field can be deleted');

        // Reorder fields
        const allFlds = await registrationFieldService.getFields(true);
        const reversedIds = allFlds.map(f => f.id).reverse();
        await registrationFieldService.reorderFields(reversedIds);
        const reordered = await registrationFieldService.getFields(true);
        assert(reordered[0].id === reversedIds[0], 'Fields reordering saved and applied correctly');

        // Max 15 fields limit check
        const currentCount = (await registrationFieldService.getFields(true)).length;
        for (let i = currentCount; i < 15; i++) {
            await registrationFieldService.createField({ label: `Field ${i}`, type: 'text' });
        }
        await assertRejects(() => registrationFieldService.createField({ label: 'Field 16', type: 'text' }), 'Reject creating field when maximum 15 limit is reached');

        // ---------------------------------------------------------------------
        // 3. Programme Registration Backend Guards & Atomic Execution
        // ---------------------------------------------------------------------
        console.log('\n--- 3. Registration Guards & Atomic Execution ---');

        // Insert test training programmes
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_open', 'Open Cloud Bootcamp', 'bootcamp', 'Upcoming', '2020-01-01', '2030-12-31', 3, '2030-12-31')`
        );
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_inprogress', 'In-Progress Training', 'inhouse', 'In-Progress', '2020-01-01', '2030-12-31', 50, '2030-12-31')`
        );
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_completed', 'Completed Training', 'bootcamp', 'Completed', '2020-01-01', '2030-12-31', 50, '2026-01-01')`
        );
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_future', 'Future Training', 'bootcamp', 'Upcoming', '2099-01-01', '2099-12-31', 50, '2099-12-31')`
        );
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_past_close', 'Past Close Training', 'bootcamp', 'Upcoming', '2020-01-01', '2020-01-02', 50, '2020-01-02')`
        );

        // Guard: In-Progress rejection
        await assertRejects(() => registrationService.register('training', 'tr_test_inprogress', {
            name: 'Test User',
            email: 'test@example.com',
            phone: '9876543210'
        }), 'Server rejects registration for In-Progress programme');

        // Guard: Completed rejection
        await assertRejects(() => registrationService.register('training', 'tr_test_completed', {
            name: 'Test User',
            email: 'test@example.com',
            phone: '9876543210'
        }), 'Server rejects registration for Completed programme');

        // Guard: Start date in future rejection
        await assertRejects(() => registrationService.register('training', 'tr_test_future', {
            name: 'Test User',
            email: 'test@example.com',
            phone: '9876543210'
        }), 'Server rejects registration when start date is in the future');

        // Guard: Closing date passed rejection
        await assertRejects(() => registrationService.register('training', 'tr_test_past_close', {
            name: 'Test User',
            email: 'test@example.com',
            phone: '9876543210'
        }), 'Server rejects registration when closing date has passed');

        // Guard: Honeypot silent discard
        const hpRes = await registrationService.register('training', 'tr_test_open', {
            name: 'Bot User',
            email: 'bot@spam.com',
            phone: '9876543210',
            _hp_company: 'Evil Corp Spam'
        });
        assert(hpRes && hpRes.success, 'Honeypot returns success to deceptive client');
        const hpDbCheck = await dbHelper.get("SELECT id FROM registrations WHERE dedupe_key = 'bot@spam.com'");
        assert(!hpDbCheck, 'Honeypot submission is silently discarded without database insertion');

        // Successful registration #1
        const reg1 = await registrationService.register('training', 'tr_test_open', {
            name: 'Alice Johnson',
            email: 'alice@example.com',
            phone: '9876543210'
        });
        assert(reg1 && reg1.success && reg1.referenceNo.startsWith('NITRA-REG-'), 'Registration 1 successful with atomic ID ' + (reg1 && reg1.referenceNo));

        // Duplicate prevention
        await assertRejects(() => registrationService.register('training', 'tr_test_open', {
            name: 'Alice Johnson Duplicate',
            email: 'alice@example.com',
            phone: '9876543210'
        }), 'Duplicate registration with same email is prevented');

        // Successful registration #2
        const reg2 = await registrationService.register('training', 'tr_test_open', {
            name: 'Bob Smith',
            email: 'bob@example.com',
            phone: '9876543211'
        });
        assert(reg2 && reg2.success, 'Registration 2 successful');

        // Successful registration #3 (Seats reach maxParticipants = 3)
        const reg3 = await registrationService.register('training', 'tr_test_open', {
            name: 'Charlie Brown',
            email: 'charlie@example.com',
            phone: '9876543212'
        });
        assert(reg3 && reg3.success, 'Registration 3 successful (seats full now)');

        // Capacity guard: registration #4 rejected as seats are full
        await assertRejects(() => registrationService.register('training', 'tr_test_open', {
            name: 'David Miller',
            email: 'david@example.com',
            phone: '9876543213'
        }), 'Server rejects registration when all seats are full');

        // ---------------------------------------------------------------------
        // 4. Concurrent Registration Stress & Atomic Capacity Guarantee
        // ---------------------------------------------------------------------
        console.log('\n--- 4. Concurrency & Overbooking Protection ---');

        await dbHelper.run(
            `INSERT INTO events (id, title, status, regClosingDate, regStatus, date)
             VALUES ('ev_test_concurrent', 'Cyber Summit 2026', 'Upcoming', '2030-12-31', 'open', '2030-12-31')`
        );
        // Set maxParticipants to 2 for event
        await dbHelper.run("UPDATE events SET participantsCount = 0 WHERE id = 'ev_test_concurrent'");

        // Programme with maxParticipants = 2
        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_test_conc', 'Strict Limit Workshop', 'bootcamp', 'Upcoming', '2020-01-01', '2030-12-31', 2, '2030-12-31')`
        );

        // Fire 10 parallel registration attempts
        const parallelAttempts = Array.from({ length: 10 }, (_, i) => ({
            name: `User ${i}`,
            email: `concurrent_user_${i}@example.com`,
            phone: `911122233${i}`
        }));

        let successCount = 0;
        let rejectCount = 0;

        await Promise.all(
            parallelAttempts.map(async (data) => {
                try {
                    await registrationService.register('training', 'tr_test_conc', data);
                    successCount++;
                } catch (e) {
                    rejectCount++;
                }
            })
        );

        assert(successCount === 2, `Concurrency test: exactly 2 registrations succeeded (Actual: ${successCount})`);
        assert(rejectCount === 8, `Concurrency test: exactly 8 registrations rejected with capacity error (Actual: ${rejectCount})`);

        const storedRows = await dbHelper.all("SELECT id FROM registrations WHERE programme_id = 'tr_test_conc'");
        assert(storedRows.length === 2, `Concurrency test: exactly 2 rows inserted into database (Actual: ${storedRows.length})`);

        // ---------------------------------------------------------------------
        // 5. Admin Registrations Count Subquery Sync
        // ---------------------------------------------------------------------
        console.log('\n--- 5. Admin Registrations Count Sync ---');

        const trainItem = await trainingService.getById('tr_test_open');
        assert(trainItem.registrationsCount === 3, 'trainingService.getById exposes registrationsCount === 3 via COUNT(*) subquery');

        const allTrainings = await trainingService.getAll();
        const foundOpen = allTrainings.find(t => t.id === 'tr_test_open');
        assert(foundOpen && foundOpen.registrationsCount === 3, 'trainingService.getAll exposes correct registrationsCount for list view');

        // ---------------------------------------------------------------------
        // 6. Admin Registrant Retrieval & Data Separation
        // ---------------------------------------------------------------------
        console.log('\n--- 6. Admin Registrant Retrieval & PII Protection ---');

        const adminData = await registrationService.getRegistrations('training', 'tr_test_open');
        assert(adminData && adminData.registrations.length === 3, 'Admin retrieval returns complete registrations list (length: 3)');
        assert(adminData.programme.registrationsCount === 3, 'Admin programme metadata has matching registrationsCount');
        assert(adminData.registrations[0].answers.length > 0, 'Each registration retains answers JSON with field labels');

        // Verify public registration response never leaks registrant list
        assert(!reg1.registrations && !reg1.attendees, 'Public registration response contains only reference number and message, no other registrants');

        // ---------------------------------------------------------------------
        // 7. Spreadsheet Formula Injection Protection
        // ---------------------------------------------------------------------
        console.log('\n--- 7. Spreadsheet Formula Injection Protection ---');

        assert(sanitizeSpreadsheetCell('=SUM(A1:A10)') === "'=SUM(A1:A10)", 'Formula starting with = is prefixed with single quote');
        assert(sanitizeSpreadsheetCell('+123456') === "'+123456", 'Cell starting with + is prefixed with single quote');
        assert(sanitizeSpreadsheetCell('-1000') === "'-1000", 'Cell starting with - is prefixed with single quote');
        assert(sanitizeSpreadsheetCell('@admin_call()') === "'@admin_call()", 'Cell starting with @ is prefixed with single quote');
        assert(sanitizeSpreadsheetCell('Normal Name') === 'Normal Name', 'Normal string cell is unchanged');

        // ---------------------------------------------------------------------
        // 8. Backward Compatibility: Old training registration shape
        // ---------------------------------------------------------------------
        console.log('\n--- 8. Backward Compatibility ---');

        await dbHelper.run(
            `INSERT INTO training (id, title, category, status, regStartDate, regClosingDate, maxParticipants, date)
             VALUES ('tr_compat', 'Legacy Format Training', 'bootcamp', 'Upcoming', '2020-01-01', '2030-12-31', 50, '2030-12-31')`
        );

        const compatRes = await registrationService.register('training', 'tr_compat', {
            email: 'compat@example.com',
            name: 'Compat User',
            mobile: '9876543299'
        });
        assert(compatRes && compatRes.success, 'Backward compatible registration succeeded');
        const legacyTrainingRow = await dbHelper.get("SELECT registrations FROM training WHERE id = 'tr_compat'");
        assert(legacyTrainingRow.registrations.includes('compat@example.com'), 'Legacy training.registrations column also updated for backward compatibility');

    } finally {
        await cleanupDb();
    }

    console.log('\n========================================================================');
    console.log(`TOTAL TESTS: ${passedTests + failedTests} | PASSED: ${passedTests} | FAILED: ${failedTests}`);
    console.log('========================================================================\n');

    if (failedTests > 0) {
        process.exit(1);
    }
}

runTests();
