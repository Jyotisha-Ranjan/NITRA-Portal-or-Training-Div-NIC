// models/seed.js
// Database seed data and initialization logic with clean test fixture isolation

const path = require('path');
const config = require('../config/app.config');
const { hashPassword, generateSalt } = require('../utils/crypto.util');

// Test fixtures middle-man loader
let testData = {
    DEFAULT_APPLICATIONS: [],
    DEFAULT_TRAINING: [],
    DEFAULT_EVENTS: [],
    DEFAULT_DEMOS: [],
    DEFAULT_NOTIFICATIONS: [],
    DEFAULT_LIVESTREAM: null,
    DEFAULT_FEEDBACK: []
};

try {
    testData = require('../config/testdata');
} catch (e) {
    testData = {
        DEFAULT_APPLICATIONS: [],
        DEFAULT_TRAINING: [],
        DEFAULT_EVENTS: [],
        DEFAULT_DEMOS: [],
        DEFAULT_NOTIFICATIONS: [],
        DEFAULT_LIVESTREAM: null,
        DEFAULT_FEEDBACK: []
    };
}

const DEFAULT_USERS = [
    {
        username: "admin",
        password: "nitra_admin123",
        name: "Dr. A. K. Hota",
        role: "admin",
        designation: "Scientist-G & HOD",
        emp_code: "0001",
        email: "sio-od@nic.in"
    }
];

const MASTER_DEFAULTS = {
    durations: [
        { id: "dur_2m", name: "2 Months", active: true },
        { id: "dur_6m", name: "6 Months", active: true },
        { id: "dur_lt", name: "Long Term (6+ Months)", active: true }
    ],
    qualifications: [
        { id: "q_btech", name: "B.Tech / B.E.", active: true, showBranch: true },
        { id: "q_mtech", name: "M.Tech / M.E.", active: true, showBranch: true },
        { id: "q_mca", name: "MCA – Master of Computer Applications", active: true, showBranch: false },
        { id: "q_bca", name: "BCA", active: true, showBranch: false },
        { id: "q_msc", name: "MSc Computer Science", active: true, showBranch: false },
        { id: "q_other", name: "Other", active: true, showBranch: false }
    ],
    branches: [
        { id: "br_cse", name: "Computer Science & Engineering", active: true },
        { id: "br_it", name: "Information Technology", active: true },
        { id: "br_ece", name: "Electronics & Communication Engineering", active: true },
        { id: "br_ee", name: "Electrical Engineering", active: true },
        { id: "br_eee", name: "Electronics & Electrical Engineering", active: true },
        { id: "br_aiml", name: "Artificial Intelligence & Machine Learning", active: true },
        { id: "br_ds", name: "Data Science", active: true },
        { id: "br_other", name: "Other", active: true }
    ],
    technologies: [
        { id: "t_ai", name: "Artificial Intelligence", active: true },
        { id: "t_ml", name: "Machine Learning", active: true },
        { id: "t_genai", name: "Generative AI", active: true },
        { id: "t_ds", name: "Data Science", active: true },
        { id: "t_cyber", name: "Cyber Security", active: true },
        { id: "t_cloud", name: "Cloud Computing", active: true },
        { id: "t_devops", name: "DevOps", active: true },
        { id: "t_web", name: "Web Technologies", active: true },
        { id: "t_mobile", name: "Mobile Application Development", active: true },
        { id: "t_gis", name: "GIS & Remote Sensing", active: true },
        { id: "t_blockchain", name: "Blockchain", active: true },
        { id: "t_iot", name: "IoT", active: true },
        { id: "t_micro", name: "Microservices", active: true },
        { id: "t_quantum", name: "Quantum Computing", active: true },
        { id: "t_db", name: "Database Technologies", active: true },
        { id: "t_net", name: "Networking", active: true },
        { id: "t_se", name: "Software Engineering", active: true },
        { id: "t_egov", name: "e-Governance", active: true }
    ],
    training_domains: [
        { id: "td_ai", name: "Artificial Intelligence", active: true },
        { id: "td_cyber", name: "Cyber Security", active: true },
        { id: "td_cloud", name: "Cloud Computing", active: true },
        { id: "td_ds", name: "Data Science", active: true },
        { id: "td_web", name: "Web Technologies", active: true }
    ],
    departments: [
        { id: "dept_1", name: "Information Technology", active: true },
        { id: "dept_2", name: "Electronics & Communication", active: true },
        { id: "dept_3", name: "Cyber Security & CERT", active: true },
        { id: "dept_4", name: "Software Development Unit", active: true },
        { id: "dept_5", name: "Cloud & Infrastructure Division", active: true },
        { id: "dept_6", name: "Finance & Accounts", active: true },
        { id: "dept_7", name: "General Administration", active: true },
        { id: "dept_8", name: "Health & Family Welfare", active: true },
        { id: "dept_9", name: "Higher Education", active: true },
        { id: "dept_10", name: "Revenue & Disaster Management", active: true }
    ],
    designations: [
        { id: "desig_1", name: "Scientist-B", active: true },
        { id: "desig_2", name: "Scientist-C", active: true },
        { id: "desig_3", name: "Scientist-D", active: true },
        { id: "desig_4", name: "Scientist-E", active: true },
        { id: "desig_5", name: "Scientist-F", active: true },
        { id: "desig_6", name: "Technical Director", active: true },
        { id: "desig_7", name: "Joint Director", active: true },
        { id: "desig_8", name: "Systems Analyst", active: true },
        { id: "desig_9", name: "Scientific Officer", active: true },
        { id: "desig_10", name: "Under Secretary", active: true }
    ],
    districts: [],
    states: [],
    orgTypes: ["Government Institute", "State University", "Central University", "Private University", "Deemed University", "Autonomous College"],
    locations: [
        "NIC Odisha State Centre, Bhubaneswar",
        "NIC Cuttack District Centre",
        "NIC Puri District Centre",
        "NIC Sambalpur District Centre",
        "NIC Rourkela/Sundargarh District Centre"
    ].map((l, i) => ({ id: `loc_${i + 1}`, name: l, active: true })),
    mentors: [
        { id: "m_1", name: "Dr. A. K. Hota", designation: "Scientist-G & HOD (Training)", division: "Training Division", emp_code: "0001", email: "sio-od@nic.in" },
        { id: "m_2", name: "Smt. Sarita Sahoo", designation: "Scientist-F", division: "e-Governance Division", emp_code: "1001", email: "sarita.sahoo@nic.in" },
        { id: "m_3", name: "Shri Debabrata Dhal", designation: "Scientist-E", division: "Cloud & DC Division", emp_code: "1002", email: "d.dhal@nic.in" },
        { id: "m_4", name: "Shri Manoj Pattanayak", designation: "Scientist-E", division: "Cyber Security Division", emp_code: "1003", email: "manoj.p@nic.in" },
        { id: "m_5", name: "Smt. Rashmita Mangaraj", designation: "Scientist-D", division: "GIS Division", emp_code: "1004", email: "rashmita.m@nic.in" }
    ],
    feedbackCategories: ["Internship", "Training Programme", "Events Gallery", "Propose Product Presentation", "Portal Features", "Other"],
    programModes: ["Physical", "Virtual", "Hybrid"],
    faqs: [
        { id: "faq_1", question: "Who is eligible for NITRA Internship?", answer: "B.Tech/M.Tech (CSE, IT, ECE, EE), MCA, BCA, and MSc CS students looking for academic credits or projects.", active: true },
        { id: "faq_2", question: "Is there an application fee?", answer: "No. The internship, training, and demo requests are completely free of charge.", active: true },
        { id: "faq_3", question: "What is the selection process?", answer: "Applications are scrutinized based on CGPA and Statement of Purpose, followed by a brief technical interaction before approval.", active: true }
    ],
    venues: [
        { id: "ven_1", name: "Mini Conference Hall", capacity: 40, active: true, isActive: 1 },
        { id: "ven_2", name: "Main Conference Hall (Auditorium)", capacity: 120, active: true, isActive: 1 },
        { id: "ven_3", name: "Training Lab 1 (Ground Floor)", capacity: 35, active: true, isActive: 1 },
        { id: "ven_4", name: "NIC Virtual Studio", capacity: 200, active: true, isActive: 1 }
    ]
};

async function seedDatabase(dbHelper) {
    // 1. Seed Users (Default Admin)
    const adminUser = await dbHelper.get("SELECT * FROM users WHERE LOWER(username) = 'admin'");
    if (!adminUser) {
        console.log("[DB Seed] Seeding default users...");
        for (const u of DEFAULT_USERS) {
            const salt = generateSalt();
            const hash = hashPassword(u.password, salt);
            await dbHelper.run("INSERT INTO users (username, passwordHash, salt, name, role, designation, emp_code, email, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)", [
                u.username, hash, salt, u.name, u.role, u.designation, u.emp_code || null, u.email || null
            ]);
        }
    } else {
        // Ensure emp_code and admin role are present
        if (!adminUser.emp_code) {
            await dbHelper.run("UPDATE users SET emp_code = '0001' WHERE LOWER(username) = 'admin'");
        }
        if (!adminUser.email) {
            await dbHelper.run("UPDATE users SET email = 'sio-od@nic.in' WHERE LOWER(username) = 'admin'");
        }
    }
    await dbHelper.run("UPDATE users SET role = 'admin' WHERE username = 'admin'");

    // 2. Seed Master Data
    console.log("[DB Seed] Seeding master data...");
    for (const [key, val] of Object.entries(MASTER_DEFAULTS)) {
        await dbHelper.run("INSERT OR IGNORE INTO master_data VALUES (?, ?)", [key, JSON.stringify(val)]);
    }

    // 3. Seed ID Sequences
    const currentYear = new Date().getFullYear();
    // Strict production guard: NEVER seed mock/fixture data into the real nitra.db database
    const activeDbPath = process.env.DB_PATH || (config && config.DB_PATH) || '';
    const activeDbName = path.basename(activeDbPath).toLowerCase();
    const isRealNitraDb = activeDbName === 'nitra.db';
    const isTestDbFile = !isRealNitraDb && (activeDbName.startsWith('test_') || activeDbPath.includes('test_'));
    const isTestEnv = isTestDbFile && (process.env.NODE_ENV === 'test' || Boolean(process.env.NITRA_SEED_TEST_DATA));
    try {
        await dbHelper.run("INSERT OR IGNORE INTO id_sequences (seq_name, seq_val) VALUES (?, ?)", [`applications_${currentYear}`, isTestEnv ? 5 : 0]);
        await dbHelper.run("INSERT OR IGNORE INTO id_sequences (seq_name, seq_val) VALUES (?, ?)", ['training', 0]);
        await dbHelper.run("INSERT OR IGNORE INTO id_sequences (seq_name, seq_val) VALUES (?, ?)", ['events', 0]);
        await dbHelper.run("INSERT OR IGNORE INTO id_sequences (seq_name, seq_val) VALUES (?, ?)", [`demos_${currentYear}`, isTestEnv ? 2 : 0]);
    } catch (e) {}

    // 4. Seed Applications (via isolated test fixtures if present in test environment)
    const applications = testData.DEFAULT_APPLICATIONS || [];
    const appsCount = await dbHelper.get("SELECT COUNT(*) as count FROM applications");
    if (isTestEnv && (!appsCount || appsCount.count === 0) && applications.length > 0) {
        console.log("[DB Seed] Seeding applications (test mode)...");
        for (const a of applications) {
            await dbHelper.run(`INSERT INTO applications (
                id, name, dob, gender, mobile, email, address, state, district,
                qualification, branch, institution, regNo, semester, cgpa, resume,
                idProof, bonafide, photo, sop, location, startDate, endDate, duration,
                techInterest, projectDetails, status, appliedDate, mentorId, remarks, history, evaluations
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                a.id, a.name, a.dob, a.gender, a.mobile, a.email, a.address, a.state, a.district,
                a.qualification, a.branch, a.institution, a.regNo || 'REG-2026-' + a.id.slice(-3), a.semester, a.cgpa, a.resume,
                a.idProof || a.bonafide || "uploaded_idproof.pdf", a.bonafide,
                a.photo, a.sop, a.location, a.startDate, a.endDate, a.duration, a.techInterest,
                a.projectDetails, a.status, a.appliedDate, a.mentorId, a.remarks, JSON.stringify(a.history || []),
                JSON.stringify(a.evaluations || [])
            ]);
        }
    }

    // Clean up any orphan/mock reports for NITRA-DEMO-2026-006 or un-evaluated records
    try {
        await dbHelper.run("UPDATE applications SET evaluations = '[]' WHERE id = 'NITRA-DEMO-2026-006' OR id LIKE 'NITRA-DEMO%'");
        await dbHelper.run("DELETE FROM intern_reports WHERE application_id = 'NITRA-DEMO-2026-006'");
    } catch (e) {}

    // 5. Seed Training
    const trainings = testData.DEFAULT_TRAINING || [];
    const trainCount = await dbHelper.get("SELECT COUNT(*) as count FROM training");
    if ((!trainCount || trainCount.count === 0) && trainings.length > 0) {
        console.log("[DB Seed] Seeding training programs...");
        for (const t of trainings) {
            await dbHelper.run(`INSERT INTO training (id, title, description, techDomain, date, startTime, endTime, venue, mode, eligibility, targetAudience, maxParticipants, regStartDate, regClosingDate, coordinator, contact, brochure, meetingUrl, registrations, status, category, pptUrl, images, allImagesUrl) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                t.id, t.title, t.description, t.techDomain, t.date, t.startTime, t.endTime,
                t.venue, t.mode, t.eligibility, t.targetAudience, t.maxParticipants, t.regStartDate,
                t.regClosingDate, t.coordinator, t.contact, t.brochure, t.meetingUrl,
                JSON.stringify(t.registrations || []), t.status,
                t.category || 'general', t.pptUrl || '', JSON.stringify(t.images || []), t.allImagesUrl || ''
            ]);
        }
    }

    // 6. Seed Events
    const events = testData.DEFAULT_EVENTS || [];
    const eventsCount = await dbHelper.get("SELECT COUNT(*) as count FROM events");
    if ((!eventsCount || eventsCount.count === 0) && events.length > 0) {
        console.log("[DB Seed] Seeding events...");
        for (const e of events) {
            await dbHelper.run(`INSERT INTO events (
                id, title, shortDescription, description, image, date, time,
                venue, mode, eligibility, regStatus, regClosingDate, joinUrl,
                speakers, participantsCount, presentations, photos, videos, youtubeUrl, report, status, posterUrl, brochureUrl, agendaUrl, ascenderUrl
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                e.id, e.title, e.shortDescription, e.description, e.image, e.date, e.time,
                e.venue, e.mode, e.eligibility, e.regStatus, e.regClosingDate, e.joinUrl,
                JSON.stringify(e.speakers || []), e.participantsCount, JSON.stringify(e.presentations || []),
                JSON.stringify(e.photos || []), JSON.stringify(e.videos || []), e.youtubeUrl, e.report, e.status,
                e.posterUrl || '', e.brochureUrl || '', e.agendaUrl || '', e.ascenderUrl || ''
            ]);
        }
    }

    // 7. Seed Demos
    const demos = testData.DEFAULT_DEMOS || [];
    const demosCount = await dbHelper.get("SELECT COUNT(*) as count FROM demos");
    if (isTestEnv && (!demosCount || demosCount.count === 0) && demos.length > 0) {
        console.log("[DB Seed] Seeding demo proposals (test mode)...");
        for (const d of demos) {
            await dbHelper.run(`INSERT INTO demos VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                d.id, d.orgName, d.companyType, d.contactPerson, d.email, d.mobile, d.productName,
                d.techCategory, d.productDescription, d.proposedDemo, d.targetDomain, d.division,
                d.prefDates, d.prefTimeSlot, d.mode, d.document, d.website, d.prevDeployments,
                d.remarks, d.status, d.requestDate, JSON.stringify(d.officers || []), d.venue,
                d.meetingLink, d.minutes, d.recording
            ]);
        }
    }

    // 8. Seed Livestream
    const livestream = testData.DEFAULT_LIVESTREAM;
    const liveCount = await dbHelper.get("SELECT COUNT(*) as count FROM livestream");
    if ((!liveCount || liveCount.count === 0) && livestream) {
        console.log("[DB Seed] Seeding livestream configuration...");
        await dbHelper.run(`INSERT INTO livestream (id, title, description, speaker, youtubeUrl, startTime, endTime, isActive, thumbnail, showOnHome)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
            livestream.id || 1, livestream.title, livestream.description, livestream.speaker,
            livestream.youtubeUrl, livestream.startTime, livestream.endTime, livestream.isActive ? 1 : 0, livestream.thumbnail,
            (livestream.showOnHome !== undefined ? (livestream.showOnHome ? 1 : 0) : 1)
        ]);
    }

    // 9. Seed Notifications
    const notifications = testData.DEFAULT_NOTIFICATIONS || [];
    const notifsCount = await dbHelper.get("SELECT COUNT(*) as count FROM notifications");
    if ((!notifsCount || notifsCount.count === 0) && notifications.length > 0) {
        console.log("[DB Seed] Seeding notifications...");
        for (const n of notifications) {
            await dbHelper.run("INSERT INTO notifications VALUES (?, ?, ?, ?)", [n.id, n.text, n.date, n.type]);
        }
    }

    // 10. Seed Settings
    const settingsCount = await dbHelper.get("SELECT COUNT(*) as count FROM settings");
    if (!settingsCount || settingsCount.count === 0) {
        console.log("[DB Seed] Seeding portal settings...");
        await dbHelper.run(`INSERT INTO settings (id, digitalIndiaUrl, livestreamActive, internshipRegistrationOpen)
            VALUES (1, 'https://intern.meity.gov.in/login', 0, 1)`);
    }

    // 11. Seed Feedback
    const feedbacks = testData.DEFAULT_FEEDBACK || [];
    const fbCount = await dbHelper.get("SELECT COUNT(*) as count FROM feedback");
    if ((!fbCount || fbCount.count === 0) && feedbacks.length > 0) {
        console.log("[DB Seed] Seeding initial feedback entries...");
        for (const fb of feedbacks) {
            await dbHelper.run(`INSERT INTO feedback (name, email, category, item, rating, experience, suggestions, date, is_visible, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                fb.name, fb.email, fb.category, fb.item, fb.rating, fb.experience, fb.suggestions, fb.date, fb.is_visible || 1, fb.status || 'approved'
            ]);
        }
    }
}

module.exports = {
    seedDatabase
};
