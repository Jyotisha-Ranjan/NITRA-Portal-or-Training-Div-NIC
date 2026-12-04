// tests/upload_and_media.test.js
// Automated tests for media uploads, PPT renaming to "<Event name/title> PPT",
// Brochure, Agenda, Ascender document support, non-@nic.in contact email validation,
// and multiple slideshow images management.

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');

const testDbPath = path.join(__dirname, 'test_media_uploads.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) { }
}
process.env.DB_PATH = testDbPath;
process.env.SILENT_LOGS = 'true';

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');

let server;
let port;
let adminCookie;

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
            req.write(body);
        }
        req.end();
    });
}

function buildMultipart(boundary, fields, files) {
    const crlf = '\r\n';
    const parts = [];

    for (const [key, val] of Object.entries(fields)) {
        parts.push(Buffer.from(
            `--${boundary}${crlf}Content-Disposition: form-data; name="${key}"${crlf}${crlf}${val}${crlf}`
        ));
    }

    for (const file of files) {
        parts.push(Buffer.from(
            `--${boundary}${crlf}Content-Disposition: form-data; name="${file.field}"; filename="${file.name}"${crlf}Content-Type: ${file.type}${crlf}${crlf}`
        ));
        parts.push(file.content);
        parts.push(Buffer.from(crlf));
    }

    parts.push(Buffer.from(`--${boundary}--${crlf}`));
    return Buffer.concat(parts);
}

async function run() {
    console.log('========================================================================');
    console.log('       MEDIA UPLOAD, PPT RENAME & DOCUMENT WORKFLOW TEST SUITE          ');
    console.log('========================================================================\n');

    await database.connect();
    await initializeDatabase();

    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
            port = server.address().port;
            resolve();
        });
    });

    const token = jwt.sign(
        { id: 'usr_admin', username: 'admin', role: 'admin', emp_code: '0001' },
        config.JWT.SECRET,
        { expiresIn: '1h' }
    );
    adminCookie = `jwt=${token}`;

    const validPdf = Buffer.from('%PDF-1.5 Sample test document content');
    const validJpg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46]);

    // TEST 1: Training scheduling with non-@nic.in Contact Email
    console.log('--- SECTION 1: NON-@NIC.IN CONTACT EMAIL ACCEPTANCE ---');
    const createTrainingRes = await request('POST', '/api/training', {
        'Content-Type': 'application/json',
        'Cookie': adminCookie
    }, JSON.stringify({
        title: 'Full Stack Web Architecture Bootcamp',
        description: 'Comprehensive bootcamp covering NodeJS, SQLite, and Frontend SPAs.',
        techDomain: 'Web Technologies',
        mode: 'Physical',
        date: '2026-12-10',
        startTime: '09:30',
        endTime: '16:30',
        venue: 'Training Lab 1 (Ground Floor)',
        eligibility: 'All Engineering Students',
        maxParticipants: 80,
        regStartDate: '2026-11-15',
        regClosingDate: '2026-12-05',
        coordinator: 'Prof. Ananya Sen',
        contact: 'ananya.sen@gmail.com', // Non-@nic.in email
        category: 'bootcamp'
    }));

    assert.strictEqual(createTrainingRes.status, 200, 'Should accept non-@nic.in email in training create');
    assert.ok(createTrainingRes.data && createTrainingRes.data.id, 'Training ID should be returned');
    const trId = createTrainingRes.data.id;
    console.log('  ✓ Scheduled bootcamp accepts generic email (ananya.sen@gmail.com)');

    // TEST 2: Upload Brochure, Agenda, Ascender, PPT and multiple Images
    console.log('\n--- SECTION 2: BROCHURE, AGENDA, ASCENDER, PPT RENAME & MULTIPLE IMAGES ---');
    const boundary = '----NITRAMultipartBoundary' + Date.now();
    const multipartBody = buildMultipart(boundary, {
        category: 'bootcamp',
        title: 'Full Stack Web Architecture Bootcamp'
    }, [
        { field: 'brochure', name: 'Official_Brochure.pdf', type: 'application/pdf', content: validPdf },
        { field: 'agenda', name: 'Detailed_Schedule.pdf', type: 'application/pdf', content: validPdf },
        { field: 'ascender', name: 'Ascender_Doc.pdf', type: 'application/pdf', content: validPdf },
        { field: 'ppt', name: 'raw_presentation_slides.pdf', type: 'application/pdf', content: validPdf },
        { field: 'images', name: 'photo1.jpg', type: 'image/jpeg', content: validJpg },
        { field: 'images', name: 'photo2.jpg', type: 'image/jpeg', content: validJpg }
    ]);

    const uploadRes = await request('POST', `/api/training/${trId}/upload`, {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Cookie': adminCookie
    }, multipartBody);

    assert.strictEqual(uploadRes.status, 200, 'Upload should succeed with status 200: ' + JSON.stringify(uploadRes.data));
    assert.strictEqual(uploadRes.data.success, true, 'Upload response should indicate success');
    console.log('  ✓ Upload endpoint processed Brochure, Agenda, Ascender, PPT, and multiple images');

    // TEST 3: Verify PPT was renamed to "<Event name/title> PPT"
    const getTrRes = await request('GET', `/api/training/${trId}`);
    assert.strictEqual(getTrRes.status, 200);
    const trData = getTrRes.data;

    console.log('  Stored PPT URL:', trData.pptUrl);
    assert.ok(trData.pptUrl.includes('Full Stack Web Architecture Bootcamp PPT'), 'PPT URL must include title and "PPT"');
    assert.ok(trData.brochureUrl.includes('/nitra/uploads/Brochures/'), 'Brochure URL must be valid /nitra/uploads/Brochures/ path');
    assert.ok(trData.agendaUrl.includes('/uploads/Agendas/'), 'Agenda URL must be valid /uploads/Agendas/ path');
    assert.ok(trData.ascenderUrl.includes('/uploads/Ascenders/'), 'Ascender URL must be valid /uploads/Ascenders/ path');

    const images = Array.isArray(trData.images) ? trData.images : JSON.parse(trData.images || '[]');
    assert.strictEqual(images.length, 2, 'Should have exactly 2 uploaded images');
    console.log('  ✓ PPT successfully renamed on disk and database to "Full Stack Web Architecture Bootcamp PPT.pdf"');
    console.log('  ✓ Brochure, Agenda, and Ascender paths properly stored in database');
    console.log('  ✓ Both slideshow photos correctly added to training images array');

    // TEST 4: Event creation with non-@nic.in Contact Email & PPT/Document uploads
    console.log('\n--- SECTION 3: PUBLIC EVENT WORKFLOW & DOCUMENTS ---');
    const createEvRes = await request('POST', '/api/events', {
        'Content-Type': 'application/json',
        'Cookie': adminCookie
    }, JSON.stringify({
        title: 'National e-Gov Conclave 2026',
        shortDescription: 'Annual national conference on government digital transformation.',
        description: 'Keynotes, breakout workshops, and demonstration stalls from leading tech providers.',
        mode: 'Physical',
        date: '2026-12-20',
        time: '10:00 AM - 05:00 PM',
        venue: 'Main Conference Hall (Auditorium)',
        eligibility: 'Open to All Public Officials and Delegates',
        regClosingDate: '2026-12-15',
        contact: 'convenor.conclave@external-domain.org' // Non-@nic.in email
    }));

    assert.strictEqual(createEvRes.status, 200, 'Event creation should succeed');
    assert.ok(createEvRes.data && createEvRes.data.id);
    const evId = createEvRes.data.id;
    console.log('  ✓ Event creation accepted non-@nic.in email (convenor.conclave@external-domain.org)');

    const evBoundary = '----EventBoundary' + Date.now();
    const evMultipart = buildMultipart(evBoundary, {
        title: 'National e-Gov Conclave 2026'
    }, [
        { field: 'brochure', name: 'Conclave_Brochure.pdf', type: 'application/pdf', content: validPdf },
        { field: 'agenda', name: 'Conclave_Agenda.pdf', type: 'application/pdf', content: validPdf },
        { field: 'ascender', name: 'Conclave_Ascender.pdf', type: 'application/pdf', content: validPdf },
        { field: 'ppt', name: 'Keynote_Deck.pdf', type: 'application/pdf', content: validPdf }
    ]);

    const evUploadRes = await request('POST', `/api/events/${evId}/upload`, {
        'Content-Type': `multipart/form-data; boundary=${evBoundary}`,
        'Cookie': adminCookie
    }, evMultipart);

    assert.strictEqual(evUploadRes.status, 200, 'Event upload should succeed');
    const getEvRes = await request('GET', `/api/events/${evId}`);
    assert.strictEqual(getEvRes.status, 200);
    const evData = getEvRes.data;

    assert.ok(evData.pptUrl.includes('National e-Gov Conclave 2026 PPT'), 'Event PPT must be renamed to "<Event title> PPT"');
    assert.ok(evData.brochureUrl.includes('/nitra/uploads/Brochures/'), 'Event Brochure URL set');
    assert.ok(evData.agendaUrl.includes('/uploads/Agendas/'), 'Event Agenda URL set');
    assert.ok(evData.ascenderUrl.includes('/uploads/Ascenders/'), 'Event Ascender URL set');
    assert.strictEqual(evData.contact, 'convenor.conclave@external-domain.org', 'Event contact email persisted');
    console.log('  ✓ Event PPT renamed to "National e-Gov Conclave 2026 PPT.pdf"');
    console.log('  ✓ Event documents (Brochure, Agenda, Ascender) stored cleanly');

    server.close();
    await database.close();

    if (fs.existsSync(testDbPath)) {
        try { fs.unlinkSync(testDbPath); } catch (e) { }
    }

    console.log('\n========================================================================');
    console.log('  ALL MEDIA UPLOAD, PPT RENAME & DOCUMENT WORKFLOW TESTS PASSED!       ');
    console.log('========================================================================\n');
}

run().catch((err) => {
    console.error('Test suite failed:', err);
    if (server && server.close) server.close();
    process.exit(1);
});

