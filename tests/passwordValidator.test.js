// tests/passwordValidator.test.js
// Unit & Integration test suite for passwordValidator.js

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('========================================================================');
console.log('         PASSWORD VALIDATOR & POPOUT TEST SUITE                         ');
console.log('========================================================================\n');

// 1. Load passwordValidator.js in a mock browser context
const scriptContent = fs.readFileSync(path.join(__dirname, '../js/passwordValidator.js'), 'utf8');

const mockWindow = {};
const mockDocument = {
    body: {
        classList: {
            contains: (cls) => cls === 'dark-mode'
        },
        getAttribute: (attr) => attr === 'data-bs-theme' ? 'light' : null
    },
    elements: {},
    getElementById(id) {
        if (!this.elements[id]) {
            this.elements[id] = {
                id: id,
                style: {},
                classList: {
                    add: () => {},
                    remove: () => {},
                    contains: () => false
                },
                textContent: '',
                type: 'password',
                value: '',
                querySelector(sel) {
                    if (sel === 'i') return { className: '' };
                    if (sel === 'span') return { className: '' };
                    return null;
                }
            };
        }
        return this.elements[id];
    }
};

const contextFn = new Function('window', 'document', scriptContent);
contextFn(mockWindow, mockDocument);

const pv = mockWindow.PasswordValidator;
assert(pv, 'PasswordValidator must be attached to window');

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

// -------------------------------------------------------------------------
// SECTION 1: 6 PASS/FAIL CONDITIONS
// -------------------------------------------------------------------------
console.log('--- SECTION 1: 6 PASS/FAIL CONDITIONS & LOGIC ---');

test('Condition: Length >= 8 chars', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'length');
    assert.strictEqual(cond.test('1234567'), false);
    assert.strictEqual(cond.test('12345678'), true);
});

test('Condition: At least one uppercase letter (A-Z)', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'uppercase');
    assert.strictEqual(cond.test('lowercase123!'), false);
    assert.strictEqual(cond.test('Lowercase123!'), true);
});

test('Condition: At least one lowercase letter (a-z)', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'lowercase');
    assert.strictEqual(cond.test('UPPERCASE123!'), false);
    assert.strictEqual(cond.test('UPPERcAse123!'), true);
});

test('Condition: At least one number (0-9)', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'number');
    assert.strictEqual(cond.test('LettersOnly!'), false);
    assert.strictEqual(cond.test('Letters1Only!'), true);
});

test('Condition: At least one special character', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'special');
    assert.strictEqual(cond.test('NoSpecial123'), false);
    assert.strictEqual(cond.test('WithSpecial123@'), true);
});

test('Condition: No spaces', () => {
    const cond = pv.CONDITIONS.find(c => c.id === 'noSpaces');
    assert.strictEqual(cond.test('Has Space123!'), false);
    assert.strictEqual(cond.test('NoSpace123!'), true);
    assert.strictEqual(cond.test(''), false);
});

// -------------------------------------------------------------------------
// SECTION 2: 4-STAGE STRENGTH EVALUATION & EMPTY STATE
// -------------------------------------------------------------------------
console.log('\n--- SECTION 2: 4-STAGE STRENGTH EVALUATION & EMPTY STATE ---');

test('Empty Password State: empty badge, 0 stage, no "Bad" label', () => {
    const res = pv.evaluate('');
    assert.strictEqual(res.isEmpty, true);
    assert.strictEqual(res.stage, 0);
    assert.strictEqual(res.label, '');
    assert.strictEqual(res.badgeColor, 'transparent');
    assert.strictEqual(res.passedCount, 0);
});

test('Stage 1 - Bad (0-2 rules passed)', () => {
    const res = pv.evaluate('abc');
    assert.strictEqual(res.label, 'Bad');
    assert.strictEqual(res.stage, 1);
    assert.strictEqual(res.badgeColor, '#dc3545');
    assert.strictEqual(res.isAllValid, false);
});

test('Stage 2 - Good (3 rules passed)', () => {
    const res = pv.evaluate('Abcd'); // uppercase, lowercase, noSpaces = 3
    assert.strictEqual(res.label, 'Good');
    assert.strictEqual(res.stage, 2);
    assert.strictEqual(res.badgeColor, '#fd7e14');
    assert.strictEqual(res.isAllValid, false);
});

test('Stage 3 - Very Good (4-5 rules passed)', () => {
    const res = pv.evaluate('Abc@123'); // uppercase, lowercase, number, special, noSpaces = 5
    assert.strictEqual(res.label, 'Very Good');
    assert.strictEqual(res.stage, 3);
    assert.strictEqual(res.badgeColor, '#0d6efd');
    assert.strictEqual(res.isAllValid, false);
});

test('Stage 4 - Excellent (6 rules passed)', () => {
    const res = pv.evaluate('Abcd@1234'); // all 6 rules passed
    assert.strictEqual(res.label, 'Excellent');
    assert.strictEqual(res.stage, 4);
    assert.strictEqual(res.badgeColor, '#198754');
    assert.strictEqual(res.isAllValid, true);
});

// -------------------------------------------------------------------------
// SECTION 3: HTML RENDERING WITH FLOATING POPOUT
// -------------------------------------------------------------------------
console.log('\n--- SECTION 3: HTML RENDERING WITH FLOATING POPOUT ---');

test('HTML Rendering: contains floating popout classes and lifecycle handlers', () => {
    const html = pv.renderFieldHTML({
        inputId: 'sec_pass',
        prefix: 'sec_pass',
        label: 'Security Password',
        showStrength: true,
        showChecklist: true
    });

    assert.ok(html.includes('class="password-validator-container position-relative"'));
    assert.ok(html.includes('class="password-strength-popout shadow-lg"'));
    assert.ok(html.includes('onfocus="PasswordValidator.handleFocus(this, \'sec_pass\')"'));
    assert.ok(html.includes('onblur="PasswordValidator.handleBlur(this, \'sec_pass\')"'));
    assert.ok(html.includes('onchange="PasswordValidator.handleChange(this, \'sec_pass\')"'));
    assert.ok(html.includes('oninput="PasswordValidator.handleChange(this, \'sec_pass\')"'));
    assert.ok(html.includes('style="display: none;"'));
});

// -------------------------------------------------------------------------
// SECTION 4: INTERACTIVE LIFECYCLE (FOCUS, CHANGE, BLUR, TOGGLE)
// -------------------------------------------------------------------------
console.log('\n--- SECTION 4: INTERACTIVE LIFECYCLE (FOCUS, CHANGE, BLUR, TOGGLE) ---');

test('Lifecycle: Popout displays on focus and updates on change', () => {
    const inputEl = mockDocument.getElementById('sec_pass');
    inputEl.value = 'Secret@2026';

    pv.handleFocus(inputEl, 'sec_pass');
    const feedbackEl = mockDocument.getElementById('sec_pass_strength_feedback');
    assert.strictEqual(feedbackEl.style.display, 'block');

    pv.handleChange(inputEl, 'sec_pass');
    assert.strictEqual(feedbackEl.style.display, 'block');
    const labelEl = mockDocument.getElementById('sec_pass_strength_label');
    assert.strictEqual(labelEl.textContent, 'Excellent');
});

test('Lifecycle: Password visibility eye toggle', () => {
    const inputEl = mockDocument.getElementById('sec_pass');
    const btn = { querySelector: () => ({ className: '' }) };
    assert.strictEqual(inputEl.type, 'password');
    pv.toggleVisibility('sec_pass', btn);
    assert.strictEqual(inputEl.type, 'text');
    pv.toggleVisibility('sec_pass', btn);
    assert.strictEqual(inputEl.type, 'password');
});

test('Lifecycle: Confirm Password mismatch displays error message', () => {
    const newPassEl = mockDocument.getElementById('cp_new');
    const confirmPassEl = mockDocument.getElementById('cp_confirm');
    const matchErrorEl = mockDocument.getElementById('cp_confirm_match_error');

    newPassEl.value = 'Secret@123';
    confirmPassEl.value = 'Different@123';

    pv.handleMatchCheck(confirmPassEl, 'cp_new', 'cp_confirm');
    assert.strictEqual(matchErrorEl.textContent, 'Password does not match');
    assert.strictEqual(matchErrorEl.style.display, 'block');

    confirmPassEl.value = 'Secret@123';
    pv.handleMatchCheck(confirmPassEl, 'cp_new', 'cp_confirm');
    assert.strictEqual(matchErrorEl.textContent, '');
    assert.strictEqual(matchErrorEl.style.display, 'none');
});

test('Lifecycle: Popout hides on blur after timer delay', (done) => {
    const inputEl = mockDocument.getElementById('sec_pass');
    const feedbackEl = mockDocument.getElementById('sec_pass_strength_feedback');
    pv.handleBlur(inputEl, 'sec_pass');
    setTimeout(() => {
        assert.strictEqual(feedbackEl.style.display, 'none');
        console.log('\n========================================================================');
        console.log(`  PASSWORD VALIDATOR TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
        console.log('========================================================================\n');
        if (failed > 0) process.exit(1);
    }, 250);
});
