// js/passwordValidator.js
// Real-Time Password Strength Validator & Password Matching Component for NITRA Portal
// Pure client-side validator with instant keystroke evaluation, 6-condition checklist, show/hide toggle, segmented progress bar, floating popout dropdown, and zero-shift confirm password matching

(function (window) {
    'use strict';

    const PASSWORD_CONDITIONS = [
        {
            id: 'length',
            label: 'Minimum 8 characters length',
            test: (pwd) => (pwd || '').length >= 8
        },
        {
            id: 'uppercase',
            label: 'Contains at least one uppercase letter (A–Z)',
            test: (pwd) => /[A-Z]/.test(pwd || '')
        },
        {
            id: 'lowercase',
            label: 'Contains at least one lowercase letter (a–z)',
            test: (pwd) => /[a-z]/.test(pwd || '')
        },
        {
            id: 'number',
            label: 'Contains at least one number (0–9)',
            test: (pwd) => /[0-9]/.test(pwd || '')
        },
        {
            id: 'special',
            label: 'Contains at least one special character (!@#$%^&*)',
            test: (pwd) => /[!@#$%^&*(),.?":{}|<>_\-+=[\]\\/`~]/.test(pwd || '')
        },
        {
            id: 'noSpaces',
            label: 'No spaces',
            test: (pwd) => (pwd || '').length > 0 && !/\s/.test(pwd || '')
        }
    ];

    const blurTimers = {};

    function evaluatePasswordStrength(password) {
        const pwd = password || '';
        const isEmpty = pwd.length === 0;

        const results = PASSWORD_CONDITIONS.map(cond => ({
            id: cond.id,
            label: cond.label,
            passed: cond.test(pwd)
        }));

        const passedCount = results.filter(r => r.passed).length;

        let label = '';
        let badgeColor = 'transparent';
        let stage = 0;

        if (isEmpty) {
            label = '';
            badgeColor = 'transparent';
            stage = 0;
        } else if (passedCount >= 6) {
            label = 'Excellent';
            badgeColor = '#198754'; // green
            stage = 4;
        } else if (passedCount >= 4) {
            label = 'Very Good';
            badgeColor = '#0d6efd'; // blue
            stage = 3;
        } else if (passedCount === 3) {
            label = 'Good';
            badgeColor = '#fd7e14'; // orange
            stage = 2;
        } else {
            label = 'Bad';
            badgeColor = '#dc3545'; // red
            stage = 1;
        }

        return {
            isEmpty,
            passedCount,
            results,
            label,
            badgeColor,
            stage,
            isAllValid: passedCount === 6
        };
    }

    function toggleVisibility(inputId, btnEl) {
        const input = document.getElementById(inputId);
        if (!input) return;
        const isPassword = input.type === 'password';
        input.type = isPassword ? 'text' : 'password';
        const icon = btnEl ? btnEl.querySelector('i') : null;
        if (icon) {
            icon.className = isPassword ? 'fas fa-eye-slash' : 'fas fa-eye';
        }
    }

    function showPopout(prefix) {
        if (blurTimers[prefix]) {
            clearTimeout(blurTimers[prefix]);
            delete blurTimers[prefix];
        }
        const popout = document.getElementById(`${prefix}_strength_feedback`);
        if (popout) {
            popout.style.display = 'block';
        }
    }

    function hidePopout(prefix) {
        const popout = document.getElementById(`${prefix}_strength_feedback`);
        if (popout) {
            popout.style.display = 'none';
        }
    }

    function handleFocus(inputEl, prefix) {
        if (!inputEl) return;
        showPopout(prefix);
        handleChange(inputEl, prefix);
    }

    function handleBlur(inputEl, prefix) {
        if (blurTimers[prefix]) {
            clearTimeout(blurTimers[prefix]);
        }
        blurTimers[prefix] = setTimeout(() => {
            hidePopout(prefix);
            delete blurTimers[prefix];
        }, 200);
    }

    function resolveTargetId(id) {
        if (!id) return '';
        if (id === 'cp_confirm' || id.startsWith('cp_confirm')) return 'cp_new';
        if (id === 'prof_confirm_pass' || id.startsWith('prof_confirm_pass')) return 'prof_new_pass';
        if (id === 'afp_confirm_pass' || id.startsWith('afp_confirm_pass')) return 'afp_new_pass';
        if (id === 'sys_cp_confirm' || id.startsWith('sys_cp_confirm')) return 'sys_cp_new';
        if (id === 'fp_confirm' || id.startsWith('fp_confirm')) return 'fp_new';
        return '';
    }

    function findCorrespondingConfirmInput(newPassId) {
        if (!newPassId) return null;
        const mapping = {
            'cp_new': { confirmId: 'cp_confirm', prefix: 'cp_confirm' },
            'prof_new_pass': { confirmId: 'prof_confirm_pass', prefix: 'prof_confirm_pass' },
            'afp_new_pass': { confirmId: 'afp_confirm_pass', prefix: 'afp_confirm_pass' },
            'sys_cp_new': { confirmId: 'sys_cp_confirm', prefix: 'sys_cp_confirm' },
            'fp_new': { confirmId: 'fp_confirm', prefix: 'fp_confirm' }
        };
        const match = mapping[newPassId];
        if (match) {
            const confirmEl = document.getElementById(match.confirmId);
            if (confirmEl) return { confirmEl, targetId: newPassId, prefix: match.prefix };
        }
        return null;
    }

    function handleMatchCheck(confirmInputEl, targetInputId, prefix) {
        if (!confirmInputEl) return;
        const targetId = targetInputId || resolveTargetId(confirmInputEl.id || prefix);
        const targetEl = targetId ? document.getElementById(targetId) : null;
        const matchErrorEl = document.getElementById(`${prefix}_match_error`);
        if (!matchErrorEl) return;

        const newPassword = targetEl ? targetEl.value : '';
        const confirmPassword = confirmInputEl.value;

        if (confirmPassword && newPassword !== confirmPassword) {
            matchErrorEl.textContent = "Password does not match";
            matchErrorEl.style.display = "block";
        } else {
            matchErrorEl.textContent = "";
            matchErrorEl.style.display = "none";
        }
    }

    function handleChange(inputEl, prefix) {
        if (!inputEl) return;
        showPopout(prefix);
        const password = inputEl.value || '';
        const evaluation = evaluatePasswordStrength(password);

        // 1. Update Strength Label (with aria-live region)
        const labelEl = document.getElementById(`${prefix}_strength_label`);
        if (labelEl) {
            if (evaluation.isEmpty) {
                labelEl.textContent = '';
                labelEl.style.display = 'none';
                labelEl.style.backgroundColor = 'transparent';
            } else {
                labelEl.textContent = evaluation.label;
                labelEl.style.backgroundColor = evaluation.badgeColor;
                labelEl.style.display = 'inline-block';
            }
        }

        // 2. Update 4-Stage Segmented Progress Bar
        const isDark = document.body && (document.body.classList.contains('dark-mode') || document.body.getAttribute('data-bs-theme') === 'dark');
        const neutralColor = isDark ? '#343a40' : '#e9ecef';
        for (let i = 1; i <= 4; i++) {
            const barEl = document.getElementById(`${prefix}_bar_${i}`);
            if (barEl) {
                if (!evaluation.isEmpty && i <= evaluation.stage) {
                    barEl.style.backgroundColor = evaluation.badgeColor;
                    barEl.style.opacity = '1';
                } else {
                    barEl.style.backgroundColor = neutralColor;
                    barEl.style.opacity = '0.35';
                }
            }
        }

        // 3. Update the 6 Conditions Checklist Items
        evaluation.results.forEach(cond => {
            const itemEl = document.getElementById(`${prefix}_cond_${cond.id}`);
            if (itemEl) {
                const icon = itemEl.querySelector('i');
                const text = itemEl.querySelector('span');
                if (!evaluation.isEmpty && cond.passed) {
                    if (icon) icon.className = 'fas fa-check-circle text-success me-1';
                    if (text) text.className = 'text-success fw-semibold';
                } else {
                    if (icon) icon.className = 'fas fa-times-circle text-muted me-1';
                    if (text) text.className = 'text-muted';
                }
            }
        });

        // 4. If this is a New Password field, sync with any corresponding Confirm Password field
        const corr = findCorrespondingConfirmInput(inputEl.id || prefix);
        if (corr && corr.confirmEl && corr.confirmEl.value) {
            handleMatchCheck(corr.confirmEl, corr.targetId, corr.prefix);
        }
    }

    function renderFieldHTML(options = {}) {
        const {
            inputId = 'ad_pass',
            prefix = 'ad_pass',
            name = 'password',
            placeholder = '••••••••',
            required = true,
            label = 'Password',
            extraClasses = '',
            showStrength = true,
            showChecklist = true,
            matchWith = ''
        } = options;

        const targetMatchId = matchWith || resolveTargetId(inputId);
        const isConfirmField = Boolean(targetMatchId);

        let eventHandlers = '';
        if (showStrength) {
            eventHandlers = `
                onfocus="PasswordValidator.handleFocus(this, '${prefix}')"
                onblur="PasswordValidator.handleBlur(this, '${prefix}')"
                onchange="PasswordValidator.handleChange(this, '${prefix}')" 
                oninput="PasswordValidator.handleChange(this, '${prefix}')"
            `;
        } else if (isConfirmField) {
            eventHandlers = `
                onfocus="PasswordValidator.handleMatchCheck(this, '${targetMatchId}', '${prefix}')"
                onblur="PasswordValidator.handleMatchCheck(this, '${targetMatchId}', '${prefix}')"
                onchange="PasswordValidator.handleMatchCheck(this, '${targetMatchId}', '${prefix}')" 
                oninput="PasswordValidator.handleMatchCheck(this, '${targetMatchId}', '${prefix}')"
            `;
        }

        return `
            <div class="password-validator-container position-relative" id="${prefix}_validator_wrap">
                ${label ? `<label for="${inputId}" class="text-xs fw-bold d-block mb-1">${label} ${required ? '<span class="text-danger">*</span>' : ''}</label>` : ''}
                
                <!-- Input Field with Show/Hide Toggle -->
                <div class="position-relative password-input-wrap">
                    <input 
                        type="password" 
                        id="${inputId}" 
                        name="${name}" 
                        class="form-control form-control-sm pe-5 ${extraClasses}" 
                        placeholder="${placeholder}" 
                        ${required ? 'required' : ''}
                        autocomplete="new-password"
                        ${eventHandlers}
                    >
                    <button 
                        type="button" 
                        class="btn btn-link position-absolute end-0 top-50 translate-middle-y text-muted pe-3 text-decoration-none border-0 bg-transparent password-toggle-btn" 
                        onclick="PasswordValidator.toggleVisibility('${inputId}', this)" 
                        title="Show/Hide Password"
                        aria-label="Toggle password visibility"
                        tabindex="-1"
                        style="cursor: pointer; font-size: 0.85rem;"
                    >
                        <i class="fas fa-eye"></i>
                    </button>
                </div>

                ${isConfirmField ? `
                <!-- Password Match Feedback Label (Zero Layout Shift) -->
                <div 
                    id="${prefix}_match_error" 
                    class="password-match-error text-danger" 
                    role="alert" 
                    aria-live="polite" 
                    style="display: none;"
                ></div>
                ` : ''}

                ${showStrength ? `
                <!-- Live Strength Feedback Popout Card (Positioned below input) -->
                <div 
                    class="password-strength-popout shadow-lg" 
                    id="${prefix}_strength_feedback" 
                    role="tooltip" 
                    aria-live="polite"
                    style="display: none;"
                    onmousedown="event.preventDefault();"
                >
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <span class="text-xs text-secondary fw-semibold">Password Strength:</span>
                        <span 
                            id="${prefix}_strength_label" 
                            class="badge rounded-pill text-xs fw-bold px-2 py-1 strength-badge" 
                            aria-live="polite" 
                            aria-atomic="true"
                            style="background-color: transparent; color: #fff; transition: background-color 0.25s ease, opacity 0.25s ease; display: none;"
                        ></span>
                    </div>

                    <!-- 4-Stage Segmented Progress Bar (Starts Empty) -->
                    <div class="password-progress-track d-flex gap-1" style="height: 5px; border-radius: 4px; overflow: hidden; background: transparent;">
                        <div id="${prefix}_bar_1" class="progress-segment flex-fill" style="background-color: #e9ecef; border-radius: 2px; transition: background-color 0.25s ease, opacity 0.25s ease; opacity: 0.35;"></div>
                        <div id="${prefix}_bar_2" class="progress-segment flex-fill" style="background-color: #e9ecef; border-radius: 2px; transition: background-color 0.25s ease, opacity 0.25s ease; opacity: 0.35;"></div>
                        <div id="${prefix}_bar_3" class="progress-segment flex-fill" style="background-color: #e9ecef; border-radius: 2px; transition: background-color 0.25s ease, opacity 0.25s ease; opacity: 0.35;"></div>
                        <div id="${prefix}_bar_4" class="progress-segment flex-fill" style="background-color: #e9ecef; border-radius: 2px; transition: background-color 0.25s ease, opacity 0.25s ease; opacity: 0.35;"></div>
                    </div>

                    ${showChecklist ? `
                    <!-- 6 Conditions Live Remarks / Checklist -->
                    <div class="password-checklist mt-2 p-2 bg-theme-soft rounded border" id="${prefix}_checklist" style="font-size: 11px;">
                        <div class="row g-1">
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_length">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">Minimum 8 characters length</span>
                            </div>
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_uppercase">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">At least one uppercase letter (A–Z)</span>
                            </div>
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_lowercase">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">At least one lowercase letter (a–z)</span>
                            </div>
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_number">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">At least one number (0–9)</span>
                            </div>
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_special">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">At least one special char (!@#$%^&*)</span>
                            </div>
                            <div class="col-12 col-sm-6 checklist-item" id="${prefix}_cond_noSpaces">
                                <i class="fas fa-times-circle text-muted me-1"></i>
                                <span class="text-muted">No spaces</span>
                            </div>
                        </div>
                    </div>
                    ` : ''}
                </div>
                ` : ''}
            </div>
        `;
    }

    // Attach to window namespace
    window.PasswordValidator = {
        CONDITIONS: PASSWORD_CONDITIONS,
        evaluate: evaluatePasswordStrength,
        toggleVisibility: toggleVisibility,
        showPopout: showPopout,
        hidePopout: hidePopout,
        handleFocus: handleFocus,
        handleBlur: handleBlur,
        handleChange: handleChange,
        handleInput: handleChange,
        handleMatchCheck: handleMatchCheck,
        resolveTargetId: resolveTargetId,
        renderFieldHTML: renderFieldHTML
    };

})(window);
