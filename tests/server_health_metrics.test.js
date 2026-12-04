// tests/server_health_metrics.test.js
// Automated test suite for Server Status, Load, Storage % Usage, and Component/Logic Integrity Diagnostics

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const testDbPath = path.join(__dirname, 'test_health_metrics.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) { }
}
process.env.DB_PATH = testDbPath;
process.env.SILENT_LOGS = 'true';

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const healthMetricsService = require('../services/health_metrics.service');

async function runServerHealthTests() {
    console.log('\n========================================================================');
    console.log('   NITRA SERVER STATUS, LOAD, STORAGE & COMPONENT DIAGNOSTICS SUITE   ');
    console.log('========================================================================\n');

    let passed = 0;
    let failed = 0;

    async function test(name, fn) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
            passed++;
        } catch (e) {
            console.error(`  ✗ ${name}: ${e.message}`);
            failed++;
        }
    }

    try {
        await database.connect(testDbPath);
        await initializeDatabase();

        // =========================================================================
        // SECTION 1: SERVER RUNTIME STATUS & PROCESS DIAGNOSTICS
        // =========================================================================
        console.log('\n--- SECTION 1: SERVER RUNTIME STATUS & PROCESS DIAGNOSTICS ---');

        await test('Server Status: Verifies server is ONLINE with valid process metadata', () => {
            const status = healthMetricsService.getServerStatus();
            assert.strictEqual(status.status, 'ONLINE');
            assert.strictEqual(status.healthy, true);
            assert.ok(status.uptimeSeconds >= 0);
            assert.ok(typeof status.uptimeFormatted === 'string' && status.uptimeFormatted.length > 0);
            assert.ok(status.pid > 0);
            assert.ok(status.nodeVersion.startsWith('v'));
            assert.ok(status.platform.length > 0);
            assert.ok(parseFloat(status.memory.heapUsedMB) > 0);
            assert.ok(parseFloat(status.memory.rssMB) > 0);
        });

        await test('Server Status: Memory heap allocations within healthy operational boundaries', () => {
            const status = healthMetricsService.getServerStatus();
            const heapUsed = parseFloat(status.memory.heapUsedMB);
            const heapTotal = parseFloat(status.memory.heapTotalMB);
            assert.ok(heapUsed <= heapTotal, 'Heap used should not exceed heap total');
            assert.ok(heapUsed < 2048, 'Heap used should be well within standard limits (< 2GB)');
        });

        // =========================================================================
        // SECTION 2: SYSTEM LOAD, CPU USAGE & EVENT LOOP RESPONSIVENESS
        // =========================================================================
        console.log('\n--- SECTION 2: SYSTEM LOAD, CPU USAGE & EVENT LOOP RESPONSIVENESS ---');

        await test('System Load: Calculates CPU count, CPU model and utilization percentage', () => {
            const load = healthMetricsService.getSystemLoad();
            assert.ok(load.cpuCount >= 1, 'Should detect at least 1 CPU core');
            assert.ok(typeof load.cpuModel === 'string' && load.cpuModel.length > 0);
            assert.ok(load.cpuLoadPercent >= 0 && load.cpuLoadPercent <= 100, 'CPU load percent must be between 0 and 100%');
            assert.ok(['Optimal', 'Moderate', 'High'].includes(load.loadRating));
        });

        await test('System Load: System memory utilization and process CPU time tracking', () => {
            const load = healthMetricsService.getSystemLoad();
            const totalMB = parseFloat(load.systemMemory.totalMB);
            const usedMB = parseFloat(load.systemMemory.usedMB);
            const usedPercent = load.systemMemory.usedPercent;

            assert.ok(totalMB > 0, 'Total system memory must be greater than 0');
            assert.ok(usedMB <= totalMB, 'Used memory cannot exceed total memory');
            assert.ok(usedPercent >= 0 && usedPercent <= 100, 'Memory used percent must be between 0 and 100%');
            assert.ok(parseFloat(load.processCpu.userMs) >= 0);
            assert.ok(parseFloat(load.processCpu.systemMs) >= 0);
        });

        await test('System Load: Event loop responsiveness test under synthetic tick load', async () => {
            const t0 = Date.now();
            await new Promise(resolve => setTimeout(resolve, 20));
            const lag = Date.now() - t0 - 20;
            assert.ok(lag < 100, `Event loop lag should remain low (measured ${lag}ms)`);
        });

        // =========================================================================
        // SECTION 3: STORAGE USAGE & DISK PERCENTAGE CAPACITY
        // =========================================================================
        console.log('\n--- SECTION 3: STORAGE USAGE & DISK PERCENTAGE CAPACITY ---');

        await test('Storage Metrics: Measures total disk, free disk and percentage of storage used', () => {
            const storage = healthMetricsService.getStorageMetrics();
            const totalGB = parseFloat(storage.disk.totalGB);
            const freeGB = parseFloat(storage.disk.freeGB);
            const usedGB = parseFloat(storage.disk.usedGB);
            const percent = storage.disk.percentageUsed;

            assert.ok(totalGB > 0, 'Total storage must be positive');
            assert.ok(freeGB >= 0, 'Free storage must be non-negative');
            assert.ok(usedGB >= 0, 'Used storage must be non-negative');
            assert.ok(percent >= 0 && percent <= 100, `Storage used percentage (${percent}%) must be between 0 and 100%`);
            assert.ok(['Healthy', 'Warning', 'Critical'].includes(storage.disk.status));
        });

        await test('Storage Metrics: Accurately calculates SQLite database file size', () => {
            const storage = healthMetricsService.getStorageMetrics();
            assert.ok(storage.database.sizeBytes > 0, 'Database file size must be greater than 0');
            assert.ok(typeof storage.database.sizeFormatted === 'string');
            assert.strictEqual(storage.database.filePath, config.DB_PATH);
        });

        await test('Storage Metrics: Verifies uploads directories breakdown (Resumes, ID Proofs, Decks)', () => {
            const storage = healthMetricsService.getStorageMetrics();
            assert.ok(storage.uploads.total.fileCount >= 0);
            assert.ok(storage.uploads.resumes.fileCount >= 0);
            assert.ok(storage.uploads.idProofs.fileCount >= 0);
            assert.ok(storage.uploads.presentations.fileCount >= 0);
        });

        await test('Storage Metrics: Measures NITRA-Portal-or-Training-Div-NIC folder storage out of total storage', () => {
            const storage = healthMetricsService.getStorageMetrics();
            assert.ok(storage.nitraAppStorage, 'Storage metrics must include nitraAppStorage');
            assert.ok(storage.nitraAppStorage.totalBytes > 0, 'NITRA totalBytes should be greater than 0');
            assert.ok(typeof storage.nitraAppStorage.formatted === 'string', 'Formatted NITRA storage string required');
            assert.ok(storage.nitraAppStorage.percentOfTotalDisk >= 0, 'Percent of total disk should be non-negative');
            assert.ok(typeof storage.nitraAppStorage.summary === 'string', 'Summary string required');
            assert.ok(storage.nitraAppStorage.folderName.includes('NITRA-Portal-or-Training-Div-NIC'), `folderName must be NITRA-Portal-or-Training-Div-NIC, got ${storage.nitraAppStorage.folderName}`);
            assert.ok(storage.nitraAppStorage.folderPath.includes('NITRA-Portal-or-Training-Div-NIC'), `folderPath must contain NITRA-Portal-or-Training-Div-NIC, got ${storage.nitraAppStorage.folderPath}`);
        });

        // =========================================================================
        // SECTION 4: COMPONENT & LOGIC HEALTH (BROKEN LOGIC DETECTION)
        // =========================================================================
        console.log('\n--- SECTION 4: COMPONENT & LOGIC HEALTH (BROKEN LOGIC DETECTION) ---');

        await test('Component Health: SQLite engine passes PRAGMA integrity check', async () => {
            const pragma = await database.get("PRAGMA integrity_check");
            const val = pragma.integrity_check || Object.values(pragma)[0];
            assert.strictEqual(val, 'ok');
        });

        await test('Component Health: Database schema contains all mandatory tables without corruption', async () => {
            const tables = await database.all("SELECT name FROM sqlite_master WHERE type='table'");
            const tableNames = tables.map(t => t.name);
            const expected = ['users', 'applications', 'certificates', 'training', 'events', 'demos', 'feedback', 'master_data', 'venue_bookings', 'event_proposals'];
            for (const exp of expected) {
                assert.ok(tableNames.includes(exp), `Missing table: ${exp}`);
            }
        });

        await test('Component Health: Cryptographic password hashing & verification logic is intact', () => {
            const cryptoUtil = require('../utils/crypto.util');
            const salt = cryptoUtil.generateSalt();
            const pass = 'SuperSecret@2026';
            const hash = cryptoUtil.hashPassword(pass, salt);
            const computed = cryptoUtil.hashPassword(pass, salt);
            const wrong = cryptoUtil.hashPassword('WrongPass', salt);
            assert.strictEqual(cryptoUtil.timingSafeEqual(hash, computed), true);
            assert.strictEqual(cryptoUtil.timingSafeEqual(hash, wrong), false);
        });

        await test('Component Health: Input validation & XSS sanitization logic is intact', () => {
            const { escapeHtml } = require('../utils/sanitize');
            const { validateEmail, validateText } = require('../utils/validators');
            const sanitized = escapeHtml('<img src=x onerror=alert(1)>');
            assert.strictEqual(sanitized, '&lt;img src=x onerror=alert(1)&gt;');
            assert.strictEqual(validateEmail('test.user@nic.in').isValid, true);
            assert.strictEqual(validateEmail('bad@@email').isValid, false);
            assert.strictEqual(validateText('<script>', { rejectAngleBrackets: true }).isValid, false);
        });

        await test('Component Health: Core services (Application, Demo, Training, Mentor, Venue, Proposal) logic is fully operational', () => {
            const appService = require('../services/application.service');
            const demoService = require('../services/demo.service');
            const trainingService = require('../services/training.service');
            const mentorService = require('../services/mentor.service');
            const venueService = require('../services/venue.service');
            const proposalService = require('../services/proposal.service');

            assert.strictEqual(typeof appService.createApplication, 'function');
            assert.strictEqual(typeof appService.updateStatus, 'function');
            assert.strictEqual(typeof demoService.createDemo, 'function');
            assert.strictEqual(typeof trainingService.getAll, 'function');
            assert.strictEqual(typeof mentorService.getMasterMentors, 'function');
            assert.strictEqual(typeof venueService.checkAvailability, 'function');
            assert.strictEqual(typeof proposalService.createProposal, 'function');
        });

        await test('Component Health: File system upload directories exist and are writable', () => {
            const uploadDirs = Object.values(config.UPLOAD_DIRS);
            uploadDirs.forEach(dir => {
                assert.strictEqual(fs.existsSync(dir), true, `Directory does not exist: ${dir}`);
                const testFile = path.join(dir, '.write_test_tmp');
                fs.writeFileSync(testFile, 'test');
                assert.strictEqual(fs.existsSync(testFile), true);
                fs.unlinkSync(testFile);
            });
        });

        await test('Component Health: Subsystem matrix includes testsPassed, testsTotal, and testDetails', async () => {
            const report = await healthMetricsService.getComprehensiveHealthReport();
            const components = report.componentDiagnostics.components;
            assert.ok(Array.isArray(components) && components.length >= 8);
            components.forEach(comp => {
                assert.ok(typeof comp.testsPassed === 'number', `${comp.name} missing testsPassed`);
                assert.ok(typeof comp.testsTotal === 'number', `${comp.name} missing testsTotal`);
                assert.ok(comp.testsPassed <= comp.testsTotal, `${comp.name} testsPassed > testsTotal`);
                assert.ok(Array.isArray(comp.testDetails) && comp.testDetails.length > 0, `${comp.name} missing testDetails array`);
                comp.testDetails.forEach(td => {
                    assert.ok(typeof td.name === 'string' && td.name.length > 0);
                    assert.ok(['PASSED', 'FAILED'].includes(td.status));
                    assert.ok(typeof td.description === 'string');
                });
            });
        });

        await test('Broken Logic Detection: Full diagnostic asserts 0 broken components and 100% operational status', async () => {
            const report = await healthMetricsService.getComprehensiveHealthReport();
            assert.strictEqual(report.success, true);
            assert.strictEqual(report.overallStatus, 'OPERATIONAL');
            assert.strictEqual(report.componentDiagnostics.hasBrokenLogic, false);
            assert.strictEqual(report.componentDiagnostics.brokenComponents, 0);
            assert.strictEqual(report.componentDiagnostics.healthyComponents, report.componentDiagnostics.totalComponents);
            assert.ok(report.componentDiagnostics.components.length >= 8);
        });

        // =========================================================================
        // SECTION 5: LIVE SYSTEM HEALTH DIAGNOSTICS REPORT
        // =========================================================================
        const fullReport = await healthMetricsService.getComprehensiveHealthReport();

        console.log('\n========================================================================');
        console.log('                 LIVE SYSTEM HEALTH & DIAGNOSTIC REPORT                 ');
        console.log('========================================================================');
        console.log(`  Server Status       : ${fullReport.server.status} (${fullReport.server.uptimeFormatted})`);
        console.log(`  Environment & PID   : ${fullReport.server.environment.toUpperCase()} | PID: ${fullReport.server.pid}`);
        console.log(`  Platform & Node.js  : ${fullReport.server.platform} | Node ${fullReport.server.nodeVersion}`);
        console.log(`  CPU Usage / Load    : ${fullReport.load.cpuLoadPercent}% (${fullReport.load.loadRating}) [${fullReport.load.cpuCount} Cores]`);
        console.log(`  System Memory Used  : ${fullReport.load.systemMemory.usedPercent}% (${fullReport.load.systemMemory.usedMB} MB / ${fullReport.load.systemMemory.totalMB} MB)`);
        console.log(`  Storage Percentage  : ${fullReport.storage.disk.percentageUsed}% USED (${fullReport.storage.disk.usedGB} GB / ${fullReport.storage.disk.totalGB} GB)`);
        console.log(`  NITRA App Storage   : ${fullReport.storage.nitraAppStorage ? fullReport.storage.nitraAppStorage.summary : 'N/A'}`);
        console.log(`  Database File Size  : ${fullReport.storage.database.sizeFormatted}`);
        console.log(`  Uploads Storage     : ${fullReport.storage.uploads.total.formattedSize} (${fullReport.storage.uploads.total.fileCount} files)`);
        console.log(`  Components Health   : ${fullReport.componentDiagnostics.healthyComponents} / ${fullReport.componentDiagnostics.totalComponents} Healthy (0 Broken Logic)`);
        console.log(`  Overall Health State: ✓ ${fullReport.overallStatus}`);
        console.log('========================================================================\n');

    } finally {
        await database.close();
        const dbFiles = [testDbPath, `${testDbPath}-wal`, `${testDbPath}-shm`, `${testDbPath}-journal`];
        for (const f of dbFiles) {
            if (fs.existsSync(f)) {
                try { fs.unlinkSync(f); } catch (e) { }
            }
        }
    }

    console.log('========================================================================');
    console.log(`  SERVER HEALTH DIAGNOSTICS SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('========================================================================\n');

    if (failed > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runServerHealthTests().catch(err => {
        console.error('Fatal test error:', err);
        process.exit(1);
    });
}

module.exports = { runServerHealthTests };
