// tests/email_config.test.js
// Comprehensive test suite for Email Config, attachments, method assignment, placeholder safety and engine dispatch

const fs = require('fs');
const path = require('path');

const TEST_DB_PATH = path.join(__dirname, 'test_email_config.db');
process.env.DB_PATH = TEST_DB_PATH;
process.env.NODE_ENV = 'test';

const dbHelper = require('../config/database');
const { createSchema } = require('../models/schema');
const { seedDatabase } = require('../models/seed');
const emailTemplateService = require('../services/emailTemplate.service');
const emailService = require('../services/email.service');
const config = require('../config/app.config');
const { METHOD_CATALOG, DEFAULT_TEMPLATES } = require('../config/emailDefaults');
const { hashPassword, generateSalt } = require('../utils/crypto.util');
const { generateToken } = require('../utils/jwt.util');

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

async function runTests() {
    console.log('========================================================================');
    console.log('        EMAIL CONFIG & DYNAMIC NOTIFICATION DISPATCH TEST SUITE         ');
    console.log('========================================================================');

    await cleanupDb();
    await dbHelper.connect();
    await createSchema(dbHelper);
    await seedDatabase(dbHelper);

    const uploadDir = config.UPLOAD_DIRS.EMAIL_ATTACHMENTS || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');
    if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
    }

    try {
        // ---------------------------------------------------------------------
        // SECTION 1: DEFAULT FORMATS & SEEDING LIFECYCLE
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 1: DEFAULTS & SEEDING LIFECYCLE ---');

        const seededTemplates = await emailTemplateService.getAllTemplates();
        assert(seededTemplates.length === DEFAULT_TEMPLATES.length, `Seeded exactly ${DEFAULT_TEMPLATES.length} default formats`);

        const allSetAsNone = seededTemplates.every(t => t.set_as === null && t.set_as_label === null);
        assert(allSetAsNone, 'All default seeded formats start with Set as = None');

        const allMarkedDefault = seededTemplates.every(t => t.is_default === true);
        assert(allMarkedDefault, 'All seeded formats have is_default = true');

        // Verify idempotency: running createSchema again does not duplicate or alter formats
        await createSchema(dbHelper);
        const secondRunTemplates = await emailTemplateService.getAllTemplates();
        assert(secondRunTemplates.length === DEFAULT_TEMPLATES.length, 'Database schema initialization is idempotent (no duplicates)');

        // Test deletion of default format and restart persistence
        const firstTpl = seededTemplates[0];
        await emailTemplateService.deleteTemplate(firstTpl.id);
        const afterDeleteTemplates = await emailTemplateService.getAllTemplates();
        assert(afterDeleteTemplates.length === DEFAULT_TEMPLATES.length - 1, 'Default format deleted successfully');

        // Restart simulation: re-running schema must NOT resurrect deleted default format
        await createSchema(dbHelper);
        const restartedTemplates = await emailTemplateService.getAllTemplates();
        assert(restartedTemplates.length === DEFAULT_TEMPLATES.length - 1, 'Deleted default formats are never resurrected on restart');

        // Restore Defaults recovers only missing formats
        const restoreRes = await emailTemplateService.restoreDefaults();
        assert(restoreRes.restoredCount === 1, 'Restore Defaults recovers exactly the missing format');
        const restoredTemplates = await emailTemplateService.getAllTemplates();
        assert(restoredTemplates.length === DEFAULT_TEMPLATES.length, 'Full set of default formats restored with Set as = None');

        // ---------------------------------------------------------------------
        // SECTION 2: CRUD OPERATIONS & VALIDATION
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 2: CRUD OPERATIONS & VALIDATION ---');

        // Create new format
        const newFormat = await emailTemplateService.createTemplate({
            name: 'Custom Mentor Welcome Notice',
            subject: 'Welcome to NITRA Mentorship — {{internName}}',
            body: '<p>Dear Mentor,</p><p>Welcome candidate {{internName}} (ID: {{applicationId}}).</p>',
            cc: 'supervisor@nic.in',
            bcc: 'audit@nic.in',
            set_as: null
        });
        assert(newFormat && newFormat.id && newFormat.id.startsWith('etpl_'), 'Created custom format with etpl_ sequence ID');
        assert(newFormat.cc === 'supervisor@nic.in' && newFormat.bcc === 'audit@nic.in', 'Cc and Bcc fields stored cleanly');

        // Case-insensitive name uniqueness
        await assertRejects(async () => {
            await emailTemplateService.createTemplate({
                name: 'custom mentor welcome notice',
                subject: 'Duplicate Test',
                body: '<p>Body</p>'
            });
        }, 'Rejects duplicate format name (case-insensitive)');

        // Invalid Cc address format rejection
        await assertRejects(async () => {
            await emailTemplateService.createTemplate({
                name: 'Invalid Email List Test',
                subject: 'Subject',
                body: '<p>Body</p>',
                cc: 'not-an-email, valid@example.com'
            });
        }, 'Rejects malformed Cc / Bcc email address');

        // Empty body rejection
        await assertRejects(async () => {
            await emailTemplateService.createTemplate({
                name: 'Empty Body Test',
                subject: 'Subject',
                body: '   <p>   </p>  '
            });
        }, 'Rejects empty or whitespace-only email body');

        // Update format
        const updatedFormat = await emailTemplateService.updateTemplate(newFormat.id, {
            name: 'Custom Mentor Welcome Notice (Revised)',
            subject: 'Updated: Welcome to NITRA Mentorship — {{internName}}',
            body: '<p>Updated body with {{applicationId}}.</p>',
            cc: 'new_supervisor@nic.in'
        });
        assert(updatedFormat.name === 'Custom Mentor Welcome Notice (Revised)', 'Format name and subject successfully updated');
        assert(updatedFormat.cc === 'new_supervisor@nic.in', 'Cc successfully updated');

        // ---------------------------------------------------------------------
        // SECTION 3: ATTACHMENTS HANDLING & FILE SYSTEM CLEANUP
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 3: ATTACHMENTS HANDLING & CLEANUP ---');

        // Create dummy physical files in uploads
        const sampleFile1 = path.join(uploadDir, `test_att_1_${Date.now()}.pdf`);
        const sampleFile2 = path.join(uploadDir, `test_att_2_${Date.now()}.docx`);
        fs.writeFileSync(sampleFile1, 'Sample PDF content');
        fs.writeFileSync(sampleFile2, 'Sample DOCX content');

        const mockFiles = [
            { originalname: 'Guidelines.pdf', filename: path.basename(sampleFile1), mimetype: 'application/pdf', size: 1024 },
            { originalname: 'Protocol.docx', filename: path.basename(sampleFile2), mimetype: 'application/msword', size: 2048 }
        ];

        const formatWithAtts = await emailTemplateService.createTemplate({
            name: 'Format With Attachments',
            subject: 'Subject with attachments',
            body: '<p>Please find guidelines attached.</p>',
            files: mockFiles
        });

        assert(formatWithAtts.attachments.length === 2, 'Attachments metadata stored in database');
        assert(fs.existsSync(sampleFile1) && fs.existsSync(sampleFile2), 'Attachment files exist on disk');

        // Remove single attachment via update
        const attToRemove = formatWithAtts.attachments[0];
        const updatedAttFormat = await emailTemplateService.updateTemplate(formatWithAtts.id, {
            name: formatWithAtts.name,
            subject: formatWithAtts.subject,
            body: formatWithAtts.body,
            removeAttachmentIds: [attToRemove.id]
        });
        assert(updatedAttFormat.attachments.length === 1, 'Attachment row deleted from database');
        assert(!fs.existsSync(sampleFile1), 'Attachment file deleted from disk upon removal');

        // Delete entire format and ensure remaining files on disk are cleaned up
        await emailTemplateService.deleteTemplate(formatWithAtts.id);
        assert(!fs.existsSync(sampleFile2), 'All attachment files deleted from disk on template deletion');

        // ---------------------------------------------------------------------
        // SECTION 4: SET AS METHOD ASSIGNMENT & 1-TO-1 RULES
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 4: SET AS RULES & CONFLICT RESOLUTION ---');

        // Retrieve a format and assign to intern_assigned
        const mentorFormat = (await emailTemplateService.getAllTemplates()).find(t => t.name.includes('Intern Assigned'));
        assert(mentorFormat, 'Found Intern Assigned default format');

        const assignRes1 = await emailTemplateService.setAsMethod(mentorFormat.id, { method: 'intern_assigned', replace: false });
        assert(assignRes1.success === true && assignRes1.method === 'intern_assigned', 'Assigned format to intern_assigned method');

        // Attempting to assign a second format to intern_assigned without replace returns conflict (409)
        const conflictAttempt = await emailTemplateService.setAsMethod(updatedFormat.id, { method: 'intern_assigned', replace: false });
        assert(conflictAttempt.conflict === true, 'Detects taken method and returns conflict indication');
        assert(conflictAttempt.conflictName === mentorFormat.name, 'Identifies current holding format name in conflict prompt');

        // Assigning with replace: true swaps assignment atomically
        const replaceRes = await emailTemplateService.setAsMethod(updatedFormat.id, { method: 'intern_assigned', replace: true });
        assert(replaceRes.success === true, 'Successfully executed atomic replace swap');

        const oldHolder = await emailTemplateService.getTemplateById(mentorFormat.id);
        assert(oldHolder.set_as === null, 'Previous format set_as became None');

        const newHolder = await emailTemplateService.getTemplateById(updatedFormat.id);
        assert(newHolder.set_as === 'intern_assigned', 'Target format holds intern_assigned method');

        // Releasing method by choosing None
        const releaseRes = await emailTemplateService.setAsMethod(updatedFormat.id, { method: null });
        assert(releaseRes.success === true && releaseRes.method === null, 'Set as = None releases the method assignment');
        const releasedHolder = await emailTemplateService.getTemplateById(updatedFormat.id);
        assert(releasedHolder.set_as === null, 'Format set_as successfully set to NULL in DB');

        // ---------------------------------------------------------------------
        // SECTION 5: PLACEHOLDER VALIDATION & SECURITY DEFENSES
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 5: PLACEHOLDER RULES & SECURITY DEFENSES ---');

        // intern_otp requires {{otp}}
        await assertRejects(async () => {
            const badOtpFormat = await emailTemplateService.createTemplate({
                name: 'Bad OTP Missing Token',
                subject: 'Your Password Code',
                body: '<p>Hello {{name}}, code is missing here.</p>'
            });
            await emailTemplateService.setAsMethod(badOtpFormat.id, { method: 'intern_otp' });
        }, 'Enforces required {{otp}} token when setting format as intern_otp');

        // intern_otp forbids {{password}} and {{loginUrl}}
        await assertRejects(async () => {
            const forbiddenOtpFormat = await emailTemplateService.createTemplate({
                name: 'Forbidden Token OTP',
                subject: 'Your Password Code {{otp}}',
                body: '<p>Here is your {{password}} and {{loginUrl}}</p>'
            });
            await emailTemplateService.setAsMethod(forbiddenOtpFormat.id, { method: 'intern_otp' });
        }, 'Strictly forbids {{password}} and {{loginUrl}} in intern_otp format');

        // Placeholder rendering and XSS defenses
        const renderTestTpl = {
            subject: 'Notice for {{name}}\r\nInjected Header: value',
            body: '<p>Hello {{name}}, welcome to {{domain}}!</p>'
        };
        const rendered = emailTemplateService.renderTemplate(renderTestTpl, {
            name: '<script>alert("XSS")</script>',
            domain: 'Cyber & Cloud'
        });
        assert(!rendered.subject.includes('\r') && !rendered.subject.includes('\n'), 'Subject strips carriage returns and newlines (CRLF injection defense)');
        assert(rendered.body.includes('&lt;script&gt;alert(&quot;XSS&quot;)&lt;&#x2F;script&gt;'), 'Body HTML-escapes placeholder values (XSS defense)');
        assert(!rendered.body.includes('<script>'), 'Raw script tags cannot be injected via placeholder values');

        // Unknown placeholder renders empty string without crash
        const renderedUnknown = emailTemplateService.renderTemplate({
            subject: 'Hi {{nonexistent}}',
            body: '<div>{{unknown_val}}</div>'
        }, {});
        assert(renderedUnknown.subject === 'Hi' && renderedUnknown.body === '<div></div>', 'Unknown placeholder tokens render as empty string without crashing');

        // ---------------------------------------------------------------------
        // SECTION 6: SENDING ENGINE INTEGRATION & NON-BLOCKING BEHAVIOUR
        // ---------------------------------------------------------------------
        console.log('\n--- SECTION 6: SENDING ENGINE & NON-BLOCKING BEHAVIOUR ---');

        // 1. When method has NO format set: sends nothing, returns success: false, does NOT throw
        const unassignedResult = await emailService.internApproved('applicant@example.com', {
            applicationId: 'NITRA-INT-2026-099',
            name: 'Pooja Das'
        });
        assert(unassignedResult.success === false, 'Returns success: false when no format is assigned');
        assert(unassignedResult.reason.includes('No mail format set for intern_approved'), 'Returns informative reason when format is unassigned');

        // 2. Assign format to intern_approved and verify sending logic
        const appTpl = (await emailTemplateService.getAllTemplates()).find(t => t.name.includes('Intern Application Approved'));
        await emailTemplateService.setAsMethod(appTpl.id, { method: 'intern_approved' });

        const assignedResult = await emailService.internApproved('applicant@example.com', {
            applicationId: 'NITRA-INT-2026-099',
            name: 'Pooja Das',
            password: 'nitraintern',
            loginUrl: '/internship.html'
        });
        // In test mode with unconfigured SMTP, it returns mock: true
        assert(assignedResult.mock === true, 'Engine dynamically looked up template, rendered values, and dispatched mail');

        // 3. Internship extension method routing (intern vs mentor)
        const extInternTpl = (await emailTemplateService.getAllTemplates()).find(t => t.name.includes('Internship Extended (to Intern)'));
        const extMentorTpl = (await emailTemplateService.getAllTemplates()).find(t => t.name.includes('Internship Extended (to Mentor)'));
        await emailTemplateService.setAsMethod(extInternTpl.id, { method: 'internship_extended_intern' });
        await emailTemplateService.setAsMethod(extMentorTpl.id, { method: 'internship_extended_mentor' });

        const internExtResult = await emailService.extendInternship('intern@example.com', {
            internName: 'Pooja Das',
            applicationId: 'NITRA-INT-2026-099',
            newEndDate: '2026-12-31',
            recipientType: 'intern'
        });
        assert(internExtResult.mock === true, 'extendInternship routed to internship_extended_intern for intern');

        const mentorExtResult = await emailService.extendInternship('mentor@nic.in', {
            internName: 'Pooja Das',
            applicationId: 'NITRA-INT-2026-099',
            newEndDate: '2026-12-31',
            recipientType: 'mentor'
        });
        assert(mentorExtResult.mock === true, 'extendInternship routed to internship_extended_mentor for mentor');

        // 4. Missing attachment file on disk does NOT crash sending
        const brokenAttFile = path.join(uploadDir, `missing_${Date.now()}.pdf`);
        const brokenFormat = await emailTemplateService.createTemplate({
            name: 'Format With Missing Disk File',
            subject: 'Certificate Ready {{certificateNo}}',
            body: '<p>Certificate {{certificateNo}} is ready.</p>',
            files: [{ originalname: 'Cert.pdf', filename: path.basename(brokenAttFile), mimetype: 'application/pdf', size: 500 }]
        });
        // Delete file on disk intentionally
        if (fs.existsSync(brokenAttFile)) fs.unlinkSync(brokenAttFile);

        await emailTemplateService.setAsMethod(brokenFormat.id, { method: 'intern_certificate' });
        const missingAttResult = await emailService.internCertificate('applicant@example.com', {
            name: 'Pooja Das',
            certificateNo: 'NIC/NITRA/2026/099'
        });
        assert(missingAttResult.mock === true, 'Email dispatch succeeds even if an attachment file is missing on disk');

        // Reset assignment back to None to maintain zero auto-emails post-test
        await emailTemplateService.setAsMethod(appTpl.id, { method: null });
        await emailTemplateService.setAsMethod(extInternTpl.id, { method: null });
        await emailTemplateService.setAsMethod(extMentorTpl.id, { method: null });
        await emailTemplateService.setAsMethod(brokenFormat.id, { method: null });

    } finally {
        await cleanupDb();
    }

    console.log('\n========================================================================');
    console.log(`  EMAIL CONFIG TEST SUMMARY: ${passedTests} PASSED | ${failedTests} FAILED`);
    console.log('========================================================================\n');

    if (failedTests > 0) {
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error('Test Suite Crashed:', err);
    process.exit(1);
});

