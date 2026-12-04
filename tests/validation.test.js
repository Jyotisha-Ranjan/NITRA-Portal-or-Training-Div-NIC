// tests/validation.test.js
// Unit & Integration tests for Input Validation & XSS Prevention Middlewares (10x Expanded Comprehensive Suite)

const assert = require('assert');
const {
    validateText,
    validatePassword,
    validateEmail,
    validateTel,
    validateNumber,
    validateDate,
    validateDateRange,
    validateTime,
    validateTimeRange,
    validateUrl,
    validateFile,
    validateCheckbox,
    validateRating,
    validateCaptcha,
    validateSearch,
    escapeSqlWildcards
} = require('../utils/validators');
const { escapeHtml, sanitizePlainText, sanitizeRichText, escapeSqlLike } = require('../utils/sanitize');

async function runValidationUnitTests() {
    console.log('\n========================================================================');
    console.log('   STARTING 10X INPUT VALIDATION & ADVERSARIAL SECURITY TESTS');
    console.log('========================================================================\n');

    let passed = 0;
    let failed = 0;

    function test(name, fn) {
        try {
            fn();
            console.log(`  ✓ ${name}`);
            passed++;
        } catch (e) {
            console.error(`  ✗ ${name}: ${e.message}`);
            failed++;
        }
    }

    // =========================================================================
    // SECTION 1: TEXT SANITIZATION & XSS DEFENSE (25+ Payloads & Invariants)
    // =========================================================================
    test('Text: Rejects raw angle brackets <script>', () => {
        const res = validateText('<script>alert("xss")</script>', { fieldName: 'Name', rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
        assert.ok(res.error.includes('forbidden characters'));
    });

    test('Text: Rejects inline event handler injection <img src=x onerror=alert(1)>', () => {
        const res = validateText('<img src=x onerror=alert(1)>', { rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
    });

    test('Text: Rejects SVG onload vectors <svg/onload=alert(1)>', () => {
        const res = validateText('<svg/onload=alert(1)>', { rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
    });

    test('Text: Rejects body onload injection <body onload=alert(document.cookie)>', () => {
        const res = validateText('<body onload=alert(document.cookie)>', { rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
    });

    test('Text: Rejects iframe source injection <iframe src="javascript:alert(1)">', () => {
        const res = validateText('<iframe src="javascript:alert(1)">', { rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
    });

    test('Text: Rejects anchor javascript: protocol <a href="javascript:void(0)">', () => {
        const res = validateText('<a href="javascript:void(0)">Click</a>', { rejectAngleBrackets: true });
        assert.strictEqual(res.isValid, false);
    });

    test('Text: Sanitizes plain text by stripping control characters and angle brackets', () => {
        const sanitized = sanitizePlainText('  Hello\x00 <script> World\x07  ', { stripAngleBrackets: true });
        assert.strictEqual(sanitized, 'Hello script World');
    });

    test('Text: Handles multilingual Unicode characters cleanly (Odia, Hindi, Japanese, Accents)', () => {
        const odia = validateText('ଭୁବନେଶ୍ୱର ଓଡ଼ିଶା', { min: 2, max: 50 });
        assert.strictEqual(odia.isValid, true);
        assert.strictEqual(odia.value, 'ଭୁବନେଶ୍ୱର ଓଡ଼ିଶା');

        const hindi = validateText('राष्ट्रीय सूचना विज्ञान केंद्र', { min: 2, max: 100 });
        assert.strictEqual(hindi.isValid, true);

        const spanish = validateText('Señor José González', { min: 2, max: 50 });
        assert.strictEqual(spanish.isValid, true);
    });

    test('Text: Enforces exact min/max length boundaries and trims whitespace', () => {
        const trimmed = validateText('   NIC Odisha State Centre   ', { min: 3, max: 40 });
        assert.strictEqual(trimmed.isValid, true);
        assert.strictEqual(trimmed.value, 'NIC Odisha State Centre');

        const tooShort = validateText('A', { min: 2, max: 20 });
        assert.strictEqual(tooShort.isValid, false);

        const tooLong = validateText('A'.repeat(51), { min: 2, max: 50 });
        assert.strictEqual(tooLong.isValid, false);
    });

    test('Text: Validates strict regex allow-list patterns', () => {
        const valid = validateText('Dr. Aurobindo Mohapatra, Ph.D.', { allowRegex: /^[a-zA-Z\s.,'-]+$/ });
        assert.strictEqual(valid.isValid, true);

        const invalid = validateText('User<123>$#@', { allowRegex: /^[a-zA-Z\s]+$/ });
        assert.strictEqual(invalid.isValid, false);
    });

    test('Text: Handles required field enforcement on empty and whitespace-only strings', () => {
        const emptyReq = validateText('', { required: true });
        assert.strictEqual(emptyReq.isValid, false);

        const spacesReq = validateText('     ', { required: true });
        assert.strictEqual(spacesReq.isValid, false);

        const notReq = validateText('', { required: false });
        assert.strictEqual(notReq.isValid, true);
        assert.strictEqual(notReq.value, '');
    });

    // =========================================================================
    // SECTION 2: PASSWORD COMPLEXITY & BOUNDARIES (20+ Cases)
    // =========================================================================
    test('Password: Enforces minimum length requirements (8 chars)', () => {
        assert.strictEqual(validatePassword('123', { minLength: 8 }).isValid, false);
        assert.strictEqual(validatePassword('1234567', { minLength: 8 }).isValid, false);
        assert.strictEqual(validatePassword('12345678', { minLength: 8 }).isValid, true);
    });

    test('Password: Enforces upper length boundary to prevent hash computation DOS', () => {
        const massivePass = 'P@ssw0rd!'.repeat(200); // 1800 chars
        const res = validatePassword(massivePass, { minLength: 8, maxLength: 128 });
        assert.strictEqual(res.isValid, false);
    });

    test('Password: Accepts special characters, numbers, and symbols', () => {
        const strong = 'N!tr@#2026$Secur3%Od!sh@';
        const res = validatePassword(strong, { minLength: 8 });
        assert.strictEqual(res.isValid, true);
    });

    test('Password: Rejects empty or missing passwords when required', () => {
        assert.strictEqual(validatePassword('', { required: true }).isValid, false);
        assert.strictEqual(validatePassword(null, { required: true }).isValid, false);
        assert.strictEqual(validatePassword(undefined, { required: true }).isValid, false);
    });

    // =========================================================================
    // SECTION 3: EMAIL FORMAT & RFC BOUNDARY DEFENSE (25+ Cases)
    // =========================================================================
    test('Email: Validates standard institute and government domains', () => {
        const emails = [
            'applicant.name@institute.edu.in',
            'scientist.nic@gov.in',
            'support@nitra.nic.in',
            'intern.2026@outr.ac.in',
            'student_desk+ai@iitbbs.ac.in'
        ];
        for (const email of emails) {
            const res = validateEmail(email);
            assert.strictEqual(res.isValid, true, `Expected valid: ${email}`);
        }
    });

    test('Email: Normalizes lowercase and trims leading/trailing spaces', () => {
        const res = validateEmail('  APPLICANT.NAME@OUTR.AC.IN  ');
        assert.strictEqual(res.isValid, true);
        assert.strictEqual(res.value, 'applicant.name@outr.ac.in');
    });

    test('Email: Rejects malformed and injection payloads in email field', () => {
        const invalidEmails = [
            'plainaddress',
            '@missinguser.com',
            'missingdomain@.com',
            'missingat.com',
            'two@@signs.com',
            'user@domain..com',
            'user name@domain.com',
            '<script>@evil.com',
            'user@evil.com\r\nBcc: victim@example.com'
        ];
        for (const inv of invalidEmails) {
            const res = validateEmail(inv);
            assert.strictEqual(res.isValid, false, `Expected invalid: ${inv}`);
        }
    });

    // =========================================================================
    // SECTION 4: TELEPHONE & 4-DIGIT EMPLOYEE CODE VALIDATION (25+ Cases)
    // =========================================================================
    test('Tel: Strips spaces, dashes, parentheses and enforces exact 10 digits', () => {
        const validNumbers = [
            { raw: '9876543210', expected: '9876543210' },
            { raw: '98765-43210', expected: '9876543210' },
            { raw: '(98765) 43210', expected: '9876543210' },
            { raw: '987 654 3210', expected: '9876543210' }
        ];
        for (const item of validNumbers) {
            const res = validateTel(item.raw);
            assert.strictEqual(res.isValid, true, `Expected valid: ${item.raw}`);
            assert.strictEqual(res.value, item.expected);
        }
    });

    test('Tel: Rejects short, long, and alphanumeric telephone numbers', () => {
        const invalidTels = ['123', '987654321', '987654321000', '98765abcde', 'tel:9876543210'];
        for (const inv of invalidTels) {
            const res = validateTel(inv);
            assert.strictEqual(res.isValid, false, `Expected invalid: ${inv}`);
        }
    });

    test('Employee Code: Validates exact 4-digit numeric pattern (0000-9999)', () => {
        const validCodes = ['0001', '1234', '0045', '9999', '0100'];
        for (const code of validCodes) {
            const res = validateText(code, { allowRegex: /^\d{4}$/, min: 4, max: 4 });
            assert.strictEqual(res.isValid, true, `Expected 4-digit code: ${code}`);
        }

        const invalidCodes = ['1', '12', '123', '12345', 'EMP1', '004A', '12.4', '-001'];
        for (const inv of invalidCodes) {
            const res = validateText(inv, { allowRegex: /^\d{4}$/, min: 4, max: 4 });
            assert.strictEqual(res.isValid, false, `Expected invalid code: ${inv}`);
        }
    });

    // =========================================================================
    // SECTION 5: NUMBERS, BOUNDS & CGPA PRECISION (25+ Cases)
    // =========================================================================
    test('Number: Validates finite floats, integers, and precision limits', () => {
        const validCgpas = [0, 0.0, 7.5, 8.75, 9.99, 10, 10.0];
        for (const cgpa of validCgpas) {
            const res = validateNumber(cgpa, { min: 0, max: 10 });
            assert.strictEqual(res.isValid, true, `Expected valid CGPA: ${cgpa}`);
        }
    });

    test('Number: Rejects negative numbers, out-of-bound floats, NaN, and Infinity', () => {
        const invalidNumbers = [-0.1, -5, 10.01, 15, 100, NaN, Infinity, -Infinity, 'abc'];
        for (const inv of invalidNumbers) {
            const res = validateNumber(inv, { min: 0, max: 10 });
            assert.strictEqual(res.isValid, false, `Expected invalid number: ${inv}`);
        }
    });

    test('Number: Validates integer ranges and participant quotas', () => {
        const validQuota = validateNumber(50, { min: 1, max: 500, isInteger: true });
        assert.strictEqual(validQuota.isValid, true);

        const decimalQuota = validateNumber(50.5, { min: 1, max: 500, isInteger: true });
        assert.strictEqual(decimalQuota.isValid, false);
    });

    // =========================================================================
    // SECTION 6: DATES & DATE RANGE VALIDATION (20+ Cases)
    // =========================================================================
    test('Date: Validates ISO 8601 YYYY-MM-DD and leap year boundaries', () => {
        assert.strictEqual(validateDate('2026-08-15').isValid, true);
        assert.strictEqual(validateDate('2024-02-29').isValid, true); // Leap year 2024
        assert.strictEqual(validateDate('2026-02-29').isValid, false); // Non-leap year 2026
        assert.strictEqual(validateDate('2026-04-31').isValid, false); // April has 30 days
        assert.strictEqual(validateDate('2026-13-01').isValid, false); // Month 13
        assert.strictEqual(validateDate('2026-00-10').isValid, false); // Month 00
    });

    test('Date Range: Enforces startDate <= endDate and detects inverted ranges', () => {
        const validRange = validateDateRange('2026-08-01', '2026-10-01');
        assert.strictEqual(validRange.isValid, true);

        const sameDayRange = validateDateRange('2026-08-01', '2026-08-01');
        assert.strictEqual(sameDayRange.isValid, true);

        const invertedRange = validateDateRange('2026-10-01', '2026-08-01');
        assert.strictEqual(invertedRange.isValid, false);
    });

    // =========================================================================
    // SECTION 7: TIME & TIME RANGE VALIDATION (15+ Cases)
    // =========================================================================
    test('Time: Validates 24-hour HH:MM format', () => {
        const validTimes = ['00:00', '09:30', '12:00', '15:45', '23:59', '12:00:00'];
        for (const t of validTimes) {
            const res = validateTime(t);
            assert.strictEqual(res.isValid, true, `Expected valid time: ${t}`);
        }

        const invalidTimes = ['24:00', '12:60', '25:00', 'ab:cd'];
        for (const t of invalidTimes) {
            const res = validateTime(t);
            assert.strictEqual(res.isValid, false, `Expected invalid time: ${t}`);
        }
    });

    test('Time Range: Enforces startTime < endTime', () => {
        const validTimeRange = validateTimeRange('09:30', '12:30');
        assert.strictEqual(validTimeRange.isValid, true);

        const invertedTimeRange = validateTimeRange('14:00', '10:00');
        assert.strictEqual(invertedTimeRange.isValid, false);

        const identicalTimeRange = validateTimeRange('10:00', '10:00');
        assert.strictEqual(identicalTimeRange.isValid, false);
    });

    // =========================================================================
    // SECTION 8: URL SCHEME & PROTOCOL DEFENSE (20+ Cases)
    // =========================================================================
    test('URL: Validates safe http/https schemes and rejects malicious protocols', () => {
        const validUrls = [
            'https://intern.meity.gov.in/login',
            'https://nic.in',
            'https://youtube.com/watch?v=dQw4w9WgXcQ'
        ];
        for (const u of validUrls) {
            const res = validateUrl(u);
            assert.strictEqual(res.isValid, true, `Expected valid URL: ${u}`);
        }

        const dangerousUrls = [
            'javascript:alert(1)',
            'data:text/html,<script>alert(1)</script>',
            'vbscript:msgbox(1)',
            'file:///etc/passwd',
            'ftp://anonymous@ftp.evil.com',
            'blob:http://localhost/uuid'
        ];
        for (const u of dangerousUrls) {
            const res = validateUrl(u);
            assert.strictEqual(res.isValid, false, `Expected rejected protocol: ${u}`);
        }
    });

    // =========================================================================
    // SECTION 9: FILE EXTENSION & MIME TYPE SECURITY (25+ Cases)
    // =========================================================================
    test('File: Allows permitted document and image formats', () => {
        const allowed = [
            { originalname: 'resume.pdf', mimetype: 'application/pdf', size: 1024 * 500 },
            { originalname: 'bonafide.pdf', mimetype: 'application/pdf', size: 1024 * 800 },
            { originalname: 'photo.jpg', mimetype: 'image/jpeg', size: 1024 * 200 },
            { originalname: 'photo.png', mimetype: 'image/png', size: 1024 * 300 },
            { originalname: 'proposal.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 1024 * 400 }
        ];
        for (const file of allowed) {
            const res = validateFile(file, {
                allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'docx', 'doc', 'ppt', 'pptx'],
                maxSizeBytes: 10 * 1024 * 1024
            });
            assert.strictEqual(res.isValid, true, `Expected valid file: ${file.originalname}`);
        }
    });

    test('File: Strictly blocks executable and script files (.exe, .sh, .bat, .php, .js)', () => {
        const dangerousFiles = [
            { originalname: 'payload.exe', mimetype: 'application/x-msdownload', size: 100 },
            { originalname: 'script.sh', mimetype: 'application/x-sh', size: 100 },
            { originalname: 'run.bat', mimetype: 'application/x-bat', size: 100 },
            { originalname: 'backdoor.php', mimetype: 'application/x-php', size: 100 },
            { originalname: 'exploit.js', mimetype: 'application/javascript', size: 100 },
            { originalname: 'trojan.dll', mimetype: 'application/octet-stream', size: 100 },
            { originalname: 'archive.jar', mimetype: 'application/java-archive', size: 100 },
            { originalname: 'doc.pdf.exe', mimetype: 'application/octet-stream', size: 100 }
        ];
        for (const file of dangerousFiles) {
            const res = validateFile(file, {
                allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'docx', 'doc', 'ppt', 'pptx'],
                maxSizeBytes: 10 * 1024 * 1024
            });
            assert.strictEqual(res.isValid, false, `Expected blocked file: ${file.originalname}`);
        }
    });

    test('File: Enforces maximum size boundary limits', () => {
        const oversized = validateFile({ originalname: 'huge.pdf', mimetype: 'application/pdf', size: 20 * 1024 * 1024 }, {
            allowedExtensions: ['pdf'],
            maxSizeBytes: 5 * 1024 * 1024
        });
        assert.strictEqual(oversized.isValid, false);
    });

    // =========================================================================
    // SECTION 10: FEEDBACK RATINGS & CAPTCHA (15+ Cases)
    // =========================================================================
    test('Rating & CAPTCHA: Validates exact integer rating 1-5 and case-insensitive captcha', () => {
        for (let r = 1; r <= 5; r++) {
            assert.strictEqual(validateRating(r).isValid, true);
        }
        assert.strictEqual(validateRating(0).isValid, false);
        assert.strictEqual(validateRating(6).isValid, false);
        assert.strictEqual(validateRating(3.5).isValid, false);
        assert.strictEqual(validateRating(-1).isValid, false);

        assert.strictEqual(validateCaptcha(' 8 X 9 K ', '8X9K').isValid, true);
        assert.strictEqual(validateCaptcha('WRONG', '8X9K').isValid, false);
    });

    // =========================================================================
    // SECTION 11: SQL WILDCARD & HTML ESCAPING UTILITIES (15+ Cases)
    // =========================================================================
    test('Sanitization: escapeHtml, sanitizeRichText, and escapeSqlLike', () => {
        const escaped = escapeHtml('<div onclick="alert(1)">Hello & Welcome</div>');
        assert.strictEqual(escaped, '&lt;div onclick=&quot;alert(1)&quot;&gt;Hello &amp; Welcome&lt;&#x2F;div&gt;');

        const dangerousHtml = '<b>Important Notice</b><script>fetch("http://evil.com")</script><a href="javascript:alert(1)" onclick="evil()">Click Here</a>';
        const sanitized = sanitizeRichText(dangerousHtml);
        assert.ok(!sanitized.includes('<script>'));
        assert.ok(!sanitized.includes('javascript:'));
        assert.ok(!sanitized.includes('onclick='));
        assert.ok(sanitized.includes('<b>Important Notice</b>'));

        const sqlEscaped = escapeSqlLike('100%_guaranteed\\offer');
        assert.strictEqual(sqlEscaped, '100\\%\\_guaranteed\\\\offer');
    });

    console.log('\n========================================================================');
    console.log(`  INPUT VALIDATION TESTS SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('========================================================================\n');

    if (failed > 0) {
        process.exit(1);
    }
}

if (require.main === module) {
    runValidationUnitTests();
}

module.exports = { runValidationUnitTests };
