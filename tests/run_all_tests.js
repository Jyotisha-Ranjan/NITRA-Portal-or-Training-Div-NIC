// tests/run_all_tests.js
// Master test runner for NITRA Portal test suites

const { spawn } = require('child_process');
const path = require('path');

const suites = [
    { name: 'Input Validation & Primitive Security Suite', file: 'validation.test.js' },
    { name: 'Real-Time Password Strength Validator & Popout Suite', file: 'passwordValidator.test.js' },
    { name: 'Backend Integration & Business Workflow Suite', file: 'api.test.js' },
    { name: 'Atomic Concurrency-Safe ID Sequence Stress Suite', file: 'concurrency.test.js' },
    { name: 'User Management & Access Control Suite', file: 'user_management.test.js' },
    { name: 'Profile Management & Security Question Suite', file: 'profile_security_question.test.js' },
    { name: 'Concurrency, Adversarial Injections & Fuzzing Suite', file: 'security_concurrency_fuzzing.test.js' },
    { name: 'Server Status, Load, Storage & Logic Diagnostics Suite', file: 'server_health_metrics.test.js' },
    { name: 'Public User Facilities & End-to-End Combinatorial Suite', file: 'public_user_facilities.test.js' },
    { name: 'Intern Account Lifecycle, Attendance & Leave Suite', file: 'intern_workflow.test.js' },
    { name: 'Venue Master, Scheduler & Propose Event Workflow Suite', file: 'venue_and_proposal_workflow.test.js' },
    { name: 'Designation Independence & Username=emp_code Suite', file: 'username_empcode.test.js' },
    { name: 'Email Config & Dynamic Notification Dispatch Suite', file: 'email_config.test.js' },
    { name: 'Media Upload, PPT Rename & Document Suite', file: 'upload_and_media.test.js' },
    { name: 'Internship Opportunity Pop-up Toggle Suite', file: 'internship_popup_toggle.test.js' },
    { name: 'Registration Workflow, Form Fields & Export Suite', file: 'registration_workflow.test.js' },
    { name: 'Internship Popup, Atomic Delete & Fixture Guard Suite', file: 'internship_popup_and_delete_hardening.test.js' }
];

async function runSuite(suite) {
    return new Promise((resolve) => {
        const fullPath = path.join(__dirname, suite.file);
        const child = spawn(process.execPath, [fullPath], { stdio: 'inherit' });

        child.on('close', (code) => {
            resolve({ name: suite.name, code });
        });
    });
}

async function main() {
    console.log('========================================================================');
    console.log('            NITRA PORTAL COMPREHENSIVE AUTOMATED TEST HARNESS           ');
    console.log('========================================================================');

    const results = [];
    for (const s of suites) {
        const res = await runSuite(s);
        results.push(res);
    }

    console.log('\n========================================================================');
    console.log('                     OVERALL TEST HARNESS SUMMARY                       ');
    console.log('========================================================================');

    let allPassed = true;
    for (const r of results) {
        const status = r.code === 0 ? '✓ PASSED' : '✗ FAILED';
        console.log(`  ${status.padEnd(10)} | ${r.name}`);
        if (r.code !== 0) allPassed = false;
    }

    console.log('========================================================================\n');

    // Post-harness cleanup: Ensure all test databases and journals are completely cleaned up
    const fs = require('fs');
    const testDir = __dirname;
    if (fs.existsSync(testDir)) {
        const testFiles = fs.readdirSync(testDir);
        for (const file of testFiles) {
            if (file.startsWith('test_') && (file.endsWith('.db') || file.endsWith('.db-shm') || file.endsWith('.db-wal'))) {
                try {
                    fs.unlinkSync(path.join(testDir, file));
                } catch (e) {}
            }
        }
    }

    if (!allPassed) {
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = { main };
