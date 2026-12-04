// js/intern-dashboard.js - NITRA Intern Portal Client-Side Logic

const API_BASE = window.location.pathname.startsWith('/nitra') ? '/nitra/api' : '/api';
let internProfile = null;
let todayAttendance = null;

// Helpers
function getAuthHeader() {
    const token = localStorage.getItem('nitra_intern_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
}

function showAlert(message, type = 'success') {
    const container = document.getElementById('alertContainer');
    if (!container) return;
    container.style.display = 'block';
    container.style.background = type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)';
    container.style.border = `1px solid ${type === 'success' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`;
    container.style.color = type === 'success' ? '#34d399' : '#f87171';
    container.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-triangle'} me-2"></i> ${message}`;
    setTimeout(() => {
        container.style.display = 'none';
    }, 5000);
}

// Tab Switching
function switchTab(tabName) {
    document.querySelectorAll('.sidebar-link').forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('data-tab') === tabName) link.classList.add('active');
    });

    document.querySelectorAll('.intern-tab-pane').forEach(pane => pane.classList.remove('active'));
    const targetPane = document.getElementById(`tab-${tabName}`);
    if (targetPane) targetPane.classList.add('active');

    const titleEl = document.getElementById('pageTitle');
    if (titleEl) {
        switch (tabName) {
            case 'profile': titleEl.textContent = 'Intern Profile'; break;
            case 'attendance': titleEl.textContent = 'Attendance Management'; break;
            case 'leave': titleEl.textContent = 'Leave Requests'; break;
            case 'projects': titleEl.textContent = 'Project & Mentor Allocation'; break;
            default: titleEl.textContent = 'Intern Portal';
        }
    }

    // Refresh tab data
    if (tabName === 'attendance') {
        loadAttendance();
    } else if (tabName === 'leave') {
        loadLeaves();
    }

    // Close mobile sidebar if open
    const sidebar = document.getElementById('internSidebar');
    if (sidebar && sidebar.classList.contains('open')) {
        sidebar.classList.remove('open');
    }
}

function toggleSidebar() {
    const sidebar = document.getElementById('internSidebar');
    if (sidebar) sidebar.classList.toggle('open');
}

// Live Clock & Date
function startClock() {
    function update() {
        const now = new Date();
        const clockEl = document.getElementById('liveClock');
        const dateEl = document.getElementById('liveDate');
        if (clockEl) {
            clockEl.textContent = now.toLocaleTimeString('en-US', { hour12: true });
        }
        if (dateEl) {
            dateEl.textContent = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        }
    }
    update();
    setInterval(update, 1000);
}

// Authentication Check & Profile Fetch
async function checkAuthAndLoadProfile() {
    try {
        const res = await fetch(`${API_BASE}/intern/profile`, {
            headers: { credentials: 'include', ...getAuthHeader() }
        });

        if (!res.ok) {
            throw new Error('Not authenticated');
        }

        const data = await res.json();
        internProfile = data.data || data;

        renderProfile(internProfile);
        loadAttendance();
        loadLeaves();
    } catch (err) {
        console.warn('Authentication check failed:', err);
        const redirectUrl = window.location.pathname.startsWith('/nitra') ? '/nitra/#track-internship' : '/#track-internship';
        window.location.href = redirectUrl;
    }
}

// Render Profile
function renderProfile(profile) {
    if (!profile) return;

    // Header / sidebar brief
    const avatarEl = document.getElementById('sidebarAvatar');
    if (avatarEl && profile.name) {
        const parts = profile.name.trim().split(/\s+/);
        avatarEl.textContent = (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    const briefName = document.getElementById('userBriefName');
    if (briefName) briefName.textContent = profile.name || 'Intern';
    const briefId = document.getElementById('userBriefId');
    if (briefId) briefId.textContent = profile.applicationId || profile.id || '-';

    // Personal & Academic Fields
    setEl('profAppId', profile.applicationId || profile.id);
    setEl('profName', profile.name);
    setEl('profEmail', profile.email);
    setEl('profMobile', profile.mobile);
    setEl('profInstitution', profile.institution);
    setEl('profBranch', profile.branch);
    setEl('profQualification', profile.qualification);
    setEl('profLocation', profile.location);
    setEl('profStatus', profile.status || 'Active');

    // Tenure & Mentor
    setEl('profDuration', profile.duration);
    setEl('profStartDate', profile.startDate || 'Pending Onboarding');
    setEl('profEndDate', profile.endDate || 'Pending Completion');
    setEl('profDomain', profile.techInterest || profile.domain || 'Digital Systems');
    setEl('profMentor', profile.assigned_mentor_name || profile.assigned_mentor || 'Officer Not Yet Assigned');
    setEl('profMentorDesig', profile.assigned_mentor_designation || 'Scientist / Engineer');

    // Project Tab
    setEl('projTech', profile.techInterest || profile.domain || 'Full Stack & Cloud Systems');
    setEl('projStage', profile.status || 'Internship Started');
    setEl('projEndDate', profile.endDate || '-');
    setEl('mentorName', profile.assigned_mentor_name || profile.assigned_mentor || 'Assigned NIC Officer');
    setEl('mentorDesig', profile.assigned_mentor_designation || 'Principal Scientist / Consultant');
    setEl('mentorEmail', profile.assigned_mentor_email || 'officer.nic@gov.in');
}

function setEl(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val || '-';
}

// Attendance Logic
async function loadAttendance() {
    try {
        const [historyRes, summaryRes] = await Promise.all([
            fetch(`${API_BASE}/intern/attendance`, { headers: { credentials: 'include', ...getAuthHeader() } }),
            fetch(`${API_BASE}/intern/attendance/summary`, { headers: { credentials: 'include', ...getAuthHeader() } })
        ]);

        if (historyRes.ok) {
            const data = await historyRes.json();
            const records = data.data || data || [];
            renderAttendanceTable(records);
            evaluateTodayAttendance(records);
        }

        if (summaryRes.ok) {
            const sumData = await summaryRes.json();
            const summary = sumData.data || sumData || {};
            setEl('metricWorkingDays', summary.totalDays || 0);
            setEl('metricPresentDays', summary.presentDays || 0);
            setEl('metricLeaveDays', summary.leaveDays || 0);
            setEl('metricAbsentDays', summary.absentDays || 0);
            setEl('metricPercentage', `${summary.attendancePercentage || 0}%`);
        }
    } catch (err) {
        console.error('Failed to load attendance:', err);
    }
}

function evaluateTodayAttendance(records) {
    const todayStr = new Date().toISOString().split('T')[0];
    todayAttendance = records.find(r => r.date === todayStr);

    const btnIn = document.getElementById('btnCheckIn');
    const btnOut = document.getElementById('btnCheckOut');

    if (!btnIn || !btnOut) return;

    if (!todayAttendance) {
        // Not checked in yet
        btnIn.disabled = false;
        btnOut.disabled = true;
    } else if (todayAttendance.status === 'leave') {
        btnIn.disabled = true;
        btnOut.disabled = true;
        btnIn.innerHTML = '<i class="fas fa-bed"></i> On Approved Leave';
    } else if (todayAttendance.check_in && !todayAttendance.check_out) {
        // Checked in, ready to check out
        btnIn.disabled = true;
        btnIn.innerHTML = '<i class="fas fa-check"></i> Checked In';
        btnOut.disabled = false;
    } else if (todayAttendance.check_in && todayAttendance.check_out) {
        // Both done for today
        btnIn.disabled = true;
        btnIn.innerHTML = '<i class="fas fa-check"></i> Checked In';
        btnOut.disabled = true;
        btnOut.innerHTML = '<i class="fas fa-check-double"></i> Checked Out';
    }
}

function renderAttendanceTable(records) {
    const tbody = document.getElementById('attendanceTableBody');
    if (!tbody) return;

    if (!records || records.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 2rem;">No attendance records found. Check in to start tracking.</td></tr>';
        return;
    }

    tbody.innerHTML = records.map(r => {
        const d = new Date(r.date + 'T00:00:00');
        const dayName = isNaN(d) ? '-' : d.toLocaleDateString('en-US', { weekday: 'short' });
        const inTime = r.check_in ? new Date(r.check_in).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '-';
        const outTime = r.check_out ? new Date(r.check_out).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '-';

        let duration = '-';
        if (r.check_in && r.check_out) {
            const diffMs = new Date(r.check_out) - new Date(r.check_in);
            const hrs = Math.floor(diffMs / 3600000);
            const mins = Math.floor((diffMs % 3600000) / 60000);
            duration = `${hrs}h ${mins}m`;
        }

        let badgeClass = 'badge-present';
        if (r.status === 'absent') badgeClass = 'badge-absent';
        else if (r.status === 'leave') badgeClass = 'badge-leave';

        return `
            <tr>
                <td class="font-mono">${r.date}</td>
                <td>${dayName}</td>
                <td>${inTime}</td>
                <td>${outTime}</td>
                <td>${duration}</td>
                <td><span class="status-badge ${badgeClass}">${(r.status || 'present').toUpperCase()}</span></td>
            </tr>
        `;
    }).join('');
}

async function recordCheckIn() {
    const btnIn = document.getElementById('btnCheckIn');
    btnIn.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/intern/attendance/check-in`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', credentials: 'include', ...getAuthHeader() }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Check-in failed');
        showAlert('Checked in successfully!');
        loadAttendance();
    } catch (err) {
        btnIn.disabled = false;
        showAlert(err.message, 'error');
    }
}

async function recordCheckOut() {
    const btnOut = document.getElementById('btnCheckOut');
    btnOut.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/intern/attendance/check-out`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', credentials: 'include', ...getAuthHeader() }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Check-out failed');
        showAlert('Checked out successfully!');
        loadAttendance();
    } catch (err) {
        btnOut.disabled = false;
        showAlert(err.message, 'error');
    }
}

// Leave Application Logic
function updateLeaveEndDateMin() {
    const startInput = document.getElementById('leaveStartDate');
    const endInput = document.getElementById('leaveEndDate');
    if (startInput && endInput && startInput.value) {
        endInput.min = startInput.value;
        if (endInput.value && endInput.value < startInput.value) {
            endInput.value = startInput.value;
        }
    }
}

async function loadLeaves() {
    try {
        const res = await fetch(`${API_BASE}/intern/leave`, {
            headers: { credentials: 'include', ...getAuthHeader() }
        });
        if (res.ok) {
            const data = await res.json();
            const leaves = data.data || data || [];
            renderLeavesTable(leaves);
        }
    } catch (err) {
        console.error('Failed to load leave history:', err);
    }
}

function renderLeavesTable(leaves) {
    const tbody = document.getElementById('leaveTableBody');
    if (!tbody) return;

    if (!leaves || leaves.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 2rem;">No leave applications found.</td></tr>';
        return;
    }

    tbody.innerHTML = leaves.map(l => {
        const appliedDate = (l.created_at || '').split('T')[0] || '-';
        let badgeClass = 'badge-pending';
        if (l.status === 'approved') badgeClass = 'badge-approved';
        else if (l.status === 'rejected') badgeClass = 'badge-rejected';

        const canCancel = l.status === 'pending';
        const cancelBtn = canCancel ? `<button class="btn-danger-sm" onclick="cancelLeave('${l.id}')"><i class="fas fa-trash"></i> Cancel</button>` : '-';

        return `
            <tr>
                <td class="font-mono">${appliedDate}</td>
                <td class="font-mono">${l.start_date} to ${l.end_date}</td>
                <td><strong>${l.total_days}</strong> Day(s)</td>
                <td>${escapeHtml(l.reason || '-')}</td>
                <td><span class="status-badge ${badgeClass}">${(l.status || 'pending').toUpperCase()}</span></td>
                <td>${escapeHtml(l.mentor_remarks || '-')}</td>
                <td>${cancelBtn}</td>
            </tr>
        `;
    }).join('');
}

async function handleApplyLeave(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitLeave');
    const startDate = document.getElementById('leaveStartDate').value;
    const endDate = document.getElementById('leaveEndDate').value;
    const reason = document.getElementById('leaveReason').value.trim();

    if (!startDate || !endDate || !reason) {
        showAlert('Please fill all required leave fields', 'error');
        return;
    }

    btn.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/intern/leave`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', credentials: 'include', ...getAuthHeader() },
            body: JSON.stringify({ start_date: startDate, end_date: endDate, reason })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to apply for leave');

        showAlert('Leave application submitted successfully for mentor approval!');
        document.getElementById('leaveReason').value = '';
        loadLeaves();
    } catch (err) {
        showAlert(err.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

async function cancelLeave(leaveId) {
    if (!confirm('Are you sure you want to cancel this pending leave request?')) return;
    try {
        const res = await fetch(`${API_BASE}/intern/leave/${leaveId}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', credentials: 'include', ...getAuthHeader() },
            body: JSON.stringify({})
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to cancel leave');
        showAlert('Leave request cancelled successfully');
        loadLeaves();
    } catch (err) {
        showAlert(err.message, 'error');
    }
}

// Password Management
function openPasswordModal() {
    const modal = document.getElementById('passwordModal');
    if (modal) modal.classList.add('show');
}

function closePasswordModal() {
    const modal = document.getElementById('passwordModal');
    if (modal) modal.classList.remove('show');
    const alertBox = document.getElementById('passwordAlert');
    if (alertBox) alertBox.style.display = 'none';
}

async function handleChangePassword(e) {
    e.preventDefault();
    const currentPass = document.getElementById('currentPass').value;
    const newPass = document.getElementById('newPass').value;
    const confirmNewPass = document.getElementById('confirmNewPass').value;
    const alertBox = document.getElementById('passwordAlert');

    if (newPass.length < 8) {
        alertBox.style.display = 'block';
        alertBox.style.background = 'rgba(239, 68, 68, 0.15)';
        alertBox.style.color = '#f87171';
        alertBox.textContent = 'New password must be at least 8 characters long.';
        return;
    }

    if (newPass !== confirmNewPass) {
        alertBox.style.display = 'block';
        alertBox.style.background = 'rgba(239, 68, 68, 0.15)';
        alertBox.style.color = '#f87171';
        alertBox.textContent = 'New password and confirm password do not match.';
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/intern/change-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', credentials: 'include', ...getAuthHeader() },
            body: JSON.stringify({ oldPassword: currentPass, newPassword: newPass })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Password change failed');

        showAlert('Password updated successfully!');
        closePasswordModal();
    } catch (err) {
        alertBox.style.display = 'block';
        alertBox.style.background = 'rgba(239, 68, 68, 0.15)';
        alertBox.style.color = '#f87171';
        alertBox.textContent = err.message;
    }
}

// Logout
async function handleInternLogout() {
    try {
        await fetch(`${API_BASE}/intern/logout`, {
            method: 'POST',
            headers: { credentials: 'include', ...getAuthHeader() }
        });
    } catch (e) {}
    localStorage.removeItem('nitra_intern_token');
    const redirectUrl = window.location.pathname.startsWith('/nitra') ? '/nitra/#track-internship' : '/#track-internship';
    window.location.href = redirectUrl;
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[m]);
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    startClock();
    checkAuthAndLoadProfile();
    const today = new Date().toISOString().split('T')[0];
    const startEl = document.getElementById('leaveStartDate');
    if (startEl) startEl.min = today;
});

