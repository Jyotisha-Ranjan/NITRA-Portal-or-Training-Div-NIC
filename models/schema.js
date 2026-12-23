// models/schema.js
// Database table schemas, indexes & migrations

const TABLES = [
    `CREATE TABLE IF NOT EXISTS users (
        username TEXT PRIMARY KEY,
        passwordHash TEXT NOT NULL,
        salt TEXT NOT NULL,
        name TEXT,
        role TEXT,
        designation TEXT,
        emp_code TEXT,
        must_change_password INTEGER DEFAULT 0,
        security_question TEXT,
        security_answer_hash TEXT,
        security_answer_salt TEXT,
        security_questions TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS master_data (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        dob TEXT,
        gender TEXT,
        mobile TEXT,
        email TEXT,
        address TEXT,
        state TEXT,
        district TEXT,
        qualification TEXT,
        branch TEXT,
        institution TEXT,
        regNo TEXT,
        semester TEXT,
        cgpa TEXT,
        resume TEXT,
        idProof TEXT,
        bonafide TEXT,
        photo TEXT,
        sop TEXT,
        location TEXT,
        startDate TEXT,
        endDate TEXT,
        duration TEXT,
        techInterest TEXT,
        projectDetails TEXT,
        status TEXT,
        appliedDate TEXT,
        mentorId TEXT,
        remarks TEXT,
        rejection_reason TEXT,
        history TEXT,
        noc TEXT DEFAULT '',
        name_norm TEXT DEFAULT '',
        dob_norm TEXT DEFAULT '',
        mobile_norm TEXT DEFAULT '',
        email_norm TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS training (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        techDomain TEXT,
        date TEXT,
        startTime TEXT,
        endTime TEXT,
        venue TEXT,
        mode TEXT,
        eligibility TEXT,
        targetAudience TEXT,
        maxParticipants INTEGER,
        regStartDate TEXT,
        regClosingDate TEXT,
        coordinator TEXT,
        contact TEXT,
        brochure TEXT,
        meetingUrl TEXT,
        registrations TEXT,
        status TEXT,
        category TEXT DEFAULT 'general',
        pptUrl TEXT DEFAULT '',
        images TEXT DEFAULT '[]',
        posterUrl TEXT DEFAULT '',
        brochureUrl TEXT DEFAULT '',
        agendaUrl TEXT DEFAULT '',
        ascenderUrl TEXT DEFAULT '',
        allImagesUrl TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        shortDescription TEXT,
        description TEXT,
        image TEXT,
        date TEXT,
        time TEXT,
        venue TEXT,
        mode TEXT,
        eligibility TEXT,
        regStatus TEXT,
        regClosingDate TEXT,
        joinUrl TEXT,
        speakers TEXT,
        participantsCount INTEGER,
        presentations TEXT,
        photos TEXT,
        videos TEXT,
        youtubeUrl TEXT,
        report TEXT,
        status TEXT,
        posterUrl TEXT DEFAULT '',
        brochureUrl TEXT DEFAULT '',
        agendaUrl TEXT DEFAULT '',
        ascenderUrl TEXT DEFAULT '',
        contact TEXT DEFAULT '',
        pptUrl TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS demos (
        id TEXT PRIMARY KEY,
        orgName TEXT NOT NULL,
        companyType TEXT,
        contactPerson TEXT,
        email TEXT,
        mobile TEXT,
        productName TEXT,
        techCategory TEXT,
        productDescription TEXT,
        proposedDemo TEXT,
        targetDomain TEXT,
        division TEXT,
        prefDates TEXT,
        prefTimeSlot TEXT,
        mode TEXT,
        document TEXT,
        website TEXT,
        prevDeployments TEXT,
        remarks TEXT,
        status TEXT,
        requestDate TEXT,
        officers TEXT,
        venue TEXT,
        meetingLink TEXT,
        minutes TEXT,
        recording TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS livestream (
        id INTEGER PRIMARY KEY,
        title TEXT,
        description TEXT,
        speaker TEXT,
        youtubeUrl TEXT,
        startTime TEXT,
        endTime TEXT,
        isActive INTEGER,
        thumbnail TEXT,
        showOnHome INTEGER DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS livestream_comments (
        url TEXT PRIMARY KEY,
        comments TEXT NOT NULL DEFAULT '[]',
        updatedAt TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        date TEXT NOT NULL,
        type TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY,
        digitalIndiaUrl TEXT,
        livestreamActive INTEGER,
        internshipRegistrationOpen INTEGER DEFAULT 1,
        internshipPopupEnabled INTEGER DEFAULT 1,
        internship_applications_enabled INTEGER DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        entity TEXT,
        entity_id TEXT,
        details TEXT,
        performed_by TEXT,
        created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        email TEXT,
        category TEXT,
        item TEXT,
        rating INTEGER,
        experience TEXT,
        suggestions TEXT,
        date TEXT,
        is_visible INTEGER DEFAULT 0,
        status TEXT DEFAULT 'pending'
    )`,
    `CREATE TABLE IF NOT EXISTS certificates (
        id TEXT PRIMARY KEY,
        appId TEXT NOT NULL,
        internName TEXT NOT NULL,
        domain TEXT,
        duration TEXT,
        mentorName TEXT,
        weightedScore REAL,
        performanceTier TEXT,
        issueDate TEXT,
        certificateNo TEXT,
        evaluationGrade TEXT,
        certificateDate TEXT,
        certificateStatus TEXT DEFAULT 'Generated',
        verificationHash TEXT,
        createdAt TEXT,
        place TEXT,
        centre TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS mentor_reviews (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        emp_code TEXT NOT NULL,
        designation TEXT,
        division TEXT,
        conflicting_user_username TEXT,
        conflicting_user_name TEXT,
        conflicting_user_role TEXT,
        is_exact_duplicate INTEGER DEFAULT 0,
        conflict_reason TEXT,
        source TEXT DEFAULT 'manual',
        created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS interns (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL UNIQUE,
        passwordHash TEXT NOT NULL,
        salt TEXT NOT NULL,
        must_change_password INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        status TEXT DEFAULT 'active'
    )`,
    `CREATE TABLE IF NOT EXISTS attendance (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        date TEXT NOT NULL,
        check_in TEXT,
        check_out TEXT,
        status TEXT DEFAULT 'present',
        remarks TEXT,
        marked_by TEXT DEFAULT 'intern',
        UNIQUE(application_id, date)
    )`,
    `CREATE TABLE IF NOT EXISTS leave_applications (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        reason TEXT NOT NULL,
        leave_type TEXT DEFAULT 'personal',
        total_days INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        mentor_id TEXT,
        mentor_remarks TEXT,
        applied_at TEXT NOT NULL,
        resolved_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS otp_tokens (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        otp_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        purpose TEXT DEFAULT 'password_reset',
        expires_at TEXT NOT NULL,
        used INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS id_sequences (
        seq_name TEXT PRIMARY KEY,
        seq_val INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS venue_bookings (
        id TEXT PRIMARY KEY,
        venue TEXT NOT NULL,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        date TEXT NOT NULL,
        endDate TEXT,
        startTime TEXT,
        endTime TEXT,
        status TEXT DEFAULT 'booked',
        created_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS event_proposals (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        payload TEXT NOT NULL,
        proposed_by TEXT NOT NULL,
        proposed_by_role TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        admin_remarks TEXT,
        submitted_at TEXT NOT NULL,
        reviewed_by TEXT,
        reviewed_at TEXT,
        created_record_id TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS email_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        cc TEXT,
        bcc TEXT,
        set_as TEXT,
        is_default INTEGER DEFAULT 0,
        created_by TEXT,
        created_at TEXT NOT NULL,
        updated_by TEXT,
        updated_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS email_template_attachments (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        mime_type TEXT,
        size INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (template_id) REFERENCES email_templates(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS registration_fields (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL,
        type TEXT NOT NULL,
        options TEXT,
        is_required INTEGER DEFAULT 0,
        is_visible INTEGER DEFAULT 1,
        is_system INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS registrations (
        id TEXT PRIMARY KEY,
        programme_type TEXT NOT NULL,
        programme_id TEXT NOT NULL,
        programme_kind TEXT,
        name TEXT,
        email TEXT,
        phone TEXT,
        answers TEXT NOT NULL,
        dedupe_key TEXT NOT NULL,
        registered_at TEXT NOT NULL,
        UNIQUE (programme_type, programme_id, dedupe_key)
    )`,
    `CREATE TABLE IF NOT EXISTS revoked_tokens (
        token TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL,
        revoked_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_grants (
        grant_token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        account_type TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS used_captchas (
        captcha_id TEXT PRIMARY KEY,
        used_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS system_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS welcome_popups (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL DEFAULT 'general',
        badgeLabel TEXT DEFAULT '',
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        applyStartDate TEXT DEFAULT '',
        applyEndDate TEXT DEFAULT '',
        programmeStartDate TEXT DEFAULT '',
        venue TEXT DEFAULT '',
        mode TEXT DEFAULT '',
        extraNote TEXT DEFAULT '',
        buttonLabel TEXT DEFAULT 'Read more...',
        buttonLink TEXT DEFAULT '#internships',
        showFrom TEXT DEFAULT '',
        showUntil TEXT DEFAULT '',
        isActive INTEGER DEFAULT 1,
        sortOrder INTEGER DEFAULT 0,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
    )`
];

const INDEXES = [
    `CREATE INDEX IF NOT EXISTS idx_apps_appliedDate ON applications(appliedDate)`,
    `CREATE INDEX IF NOT EXISTS idx_apps_status ON applications(status)`,
    `CREATE INDEX IF NOT EXISTS idx_training_date ON training(date)`,
    `CREATE INDEX IF NOT EXISTS idx_training_status ON training(status)`,
    `CREATE INDEX IF NOT EXISTS idx_events_date ON events(date)`,
    `CREATE INDEX IF NOT EXISTS idx_demos_requestDate ON demos(requestDate)`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_date ON notifications(date)`,
    `CREATE INDEX IF NOT EXISTS idx_feedback_date ON feedback(date)`,
    `CREATE INDEX IF NOT EXISTS idx_mentor_reviews_created ON mentor_reviews(created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_mentor_reviews_emp_code ON mentor_reviews(emp_code)`,
    `CREATE INDEX IF NOT EXISTS idx_interns_app_id ON interns(application_id)`,
    `CREATE INDEX IF NOT EXISTS idx_attendance_app_id ON attendance(application_id)`,
    `CREATE INDEX IF NOT EXISTS idx_welcome_popups_sort ON welcome_popups(sortOrder)`,
    `CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date)`,
    `CREATE INDEX IF NOT EXISTS idx_leave_app_id ON leave_applications(application_id)`,
    `CREATE INDEX IF NOT EXISTS idx_leave_status ON leave_applications(status)`,
    `CREATE INDEX IF NOT EXISTS idx_otp_app_id ON otp_tokens(application_id)`,
    `CREATE INDEX IF NOT EXISTS idx_vb_venue_date ON venue_bookings(venue, date)`,
    `CREATE INDEX IF NOT EXISTS idx_vb_source ON venue_bookings(source_id)`,
    `CREATE INDEX IF NOT EXISTS idx_ep_status ON event_proposals(status)`,
    `CREATE INDEX IF NOT EXISTS idx_ep_proposer ON event_proposals(proposed_by)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_email_templates_name ON email_templates(LOWER(name))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_email_templates_set_as ON email_templates(set_as) WHERE set_as IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS idx_email_tpl_att_tpl ON email_template_attachments(template_id)`,
    `CREATE INDEX IF NOT EXISTS idx_registrations_programme ON registrations(programme_type, programme_id)`,
    `CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_grants_user ON password_reset_grants(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_grants_expires ON password_reset_grants(expires_at)`
];

async function createSchema(dbHelper) {
    for (const sql of TABLES) {
        await dbHelper.run(sql);
    }
    for (const sql of INDEXES) {
        await dbHelper.run(sql);
    }

    // Column migrations
    try {
        const trainInfo = await dbHelper.all("PRAGMA table_info(training)");
        const hasCategory = trainInfo.some(col => col.name === 'category');
        if (!hasCategory) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN category TEXT DEFAULT 'general'");
            console.log("[DB Migration] Added category column to training table");
        }
        const hasPptUrl = trainInfo.some(col => col.name === 'pptUrl');
        if (!hasPptUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN pptUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added pptUrl column to training table");
        }
        const hasImages = trainInfo.some(col => col.name === 'images');
        if (!hasImages) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN images TEXT DEFAULT '[]'");
            console.log("[DB Migration] Added images column to training table");
        }
        const hasPosterUrl = trainInfo.some(col => col.name === 'posterUrl');
        if (!hasPosterUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN posterUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added posterUrl column to training table");
        }
        const hasBrochureUrl = trainInfo.some(col => col.name === 'brochureUrl');
        if (!hasBrochureUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN brochureUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added brochureUrl column to training table");
        }
        const hasAgendaUrl = trainInfo.some(col => col.name === 'agendaUrl');
        if (!hasAgendaUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN agendaUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added agendaUrl column to training table");
        }
        const hasAscenderUrl = trainInfo.some(col => col.name === 'ascenderUrl');
        if (!hasAscenderUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN ascenderUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added ascenderUrl column to training table");
        }
        const hasEndDate = trainInfo.some(col => col.name === 'endDate');
        if (!hasEndDate) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN endDate TEXT");
            console.log("[DB Migration] Added endDate column to training table");
        }
        const hasAllImagesUrl = trainInfo.some(col => col.name === 'allImagesUrl');
        if (!hasAllImagesUrl) {
            await dbHelper.run("ALTER TABLE training ADD COLUMN allImagesUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added allImagesUrl column to training table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying training columns:", e.message);
    }

    try {
        const appInfo = await dbHelper.all("PRAGMA table_info(applications)");
        const hasNoc = appInfo.some(col => col.name === 'noc');
        if (!hasNoc) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN noc TEXT DEFAULT ''");
            console.log("[DB Migration] Added noc column to applications table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying applications columns:", e.message);
    }

    try {
        const eventInfo = await dbHelper.all("PRAGMA table_info(events)");
        const hasEventPoster = eventInfo.some(col => col.name === 'posterUrl');
        if (!hasEventPoster) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN posterUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added posterUrl column to events table");
        }
        const hasEvBrochureUrl = eventInfo.some(col => col.name === 'brochureUrl');
        if (!hasEvBrochureUrl) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN brochureUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added brochureUrl column to events table");
        }
        const hasEvAgendaUrl = eventInfo.some(col => col.name === 'agendaUrl');
        if (!hasEvAgendaUrl) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN agendaUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added agendaUrl column to events table");
        }
        const hasEvAscenderUrl = eventInfo.some(col => col.name === 'ascenderUrl');
        if (!hasEvAscenderUrl) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN ascenderUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added ascenderUrl column to events table");
        }
        const hasEvEndDate = eventInfo.some(col => col.name === 'endDate');
        if (!hasEvEndDate) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN endDate TEXT");
            console.log("[DB Migration] Added endDate column to events table");
        }
        const hasEvContact = eventInfo.some(col => col.name === 'contact');
        if (!hasEvContact) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN contact TEXT DEFAULT ''");
            console.log("[DB Migration] Added contact column to events table");
        }
        const hasEvPptUrl = eventInfo.some(col => col.name === 'pptUrl');
        if (!hasEvPptUrl) {
            await dbHelper.run("ALTER TABLE events ADD COLUMN pptUrl TEXT DEFAULT ''");
            console.log("[DB Migration] Added pptUrl column to events table");
        }
        await dbHelper.run("UPDATE training SET brochure = '', brochureUrl = '' WHERE brochure = 'brochure.pdf' OR brochureUrl = 'brochure.pdf' OR brochure = 'brochure_attached.pdf' OR brochureUrl = 'brochure_attached.pdf'");
    } catch (e) {
        console.warn("[DB Migration] Error verifying events posterUrl column:", e.message);
    }

    try {
        const settingsInfo = await dbHelper.all("PRAGMA table_info(settings)");
        const hasInternToggle = settingsInfo.some(col => col.name === 'internshipRegistrationOpen');
        if (!hasInternToggle) {
            await dbHelper.run("ALTER TABLE settings ADD COLUMN internshipRegistrationOpen INTEGER DEFAULT 1");
            console.log("[DB Migration] Added internshipRegistrationOpen column to settings table");
        }
        await dbHelper.run("UPDATE settings SET internshipRegistrationOpen = 1 WHERE internshipRegistrationOpen IS NULL");
        const hasPopupToggle = settingsInfo.some(col => col.name === 'internshipPopupEnabled');
        if (!hasPopupToggle) {
            await dbHelper.run("ALTER TABLE settings ADD COLUMN internshipPopupEnabled INTEGER DEFAULT 1");
            console.log("[DB Migration] Added internshipPopupEnabled column to settings table");
        }
        await dbHelper.run("UPDATE settings SET internshipPopupEnabled = 1 WHERE internshipPopupEnabled IS NULL");
        const hasAppsEnabled = settingsInfo.some(col => col.name === 'internship_applications_enabled');
        if (!hasAppsEnabled) {
            await dbHelper.run("ALTER TABLE settings ADD COLUMN internship_applications_enabled INTEGER DEFAULT 0");
            console.log("[DB Migration] Added internship_applications_enabled column to settings table");
        }
        await dbHelper.run("UPDATE settings SET internship_applications_enabled = 0 WHERE internship_applications_enabled IS NULL");

        // One-time migration: switch internship_applications_enabled to MANUAL OVERRIDE default (0 = AUTO)
        await dbHelper.run(`CREATE TABLE IF NOT EXISTS system_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
        const manualDefaultMigrated = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'internship_manual_override_default_off'");
        if (!manualDefaultMigrated) {
            await dbHelper.run("UPDATE settings SET internship_applications_enabled = 0 WHERE id = 1");
            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('internship_manual_override_default_off', '1')");
            console.log("[DB Migration] Set internship_applications_enabled to 0 (AUTO mode) as one-time default migration");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying settings columns:", e.message);
    }

    try {
        const tableInfo = await dbHelper.all("PRAGMA table_info(applications)");
        const hasIdProof = tableInfo.some(col => col.name === 'idProof');
        if (!hasIdProof) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN idProof TEXT");
            console.log("[DB Migration] Added idProof column to applications table");
        }
        const hasEvaluations = tableInfo.some(col => col.name === 'evaluations');
        if (!hasEvaluations) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN evaluations TEXT");
            console.log("[DB Migration] Added evaluations column to applications table");
        }
        const hasRegNo = tableInfo.some(col => col.name === 'regNo');
        if (!hasRegNo) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN regNo TEXT");
            console.log("[DB Migration] Added regNo column to applications table");
        }
        const hasRejectionReason = tableInfo.some(col => col.name === 'rejection_reason');
        if (!hasRejectionReason) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN rejection_reason TEXT");
            console.log("[DB Migration] Added rejection_reason column to applications table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying applications columns:", e.message);
    }

    try {
        const userInfo = await dbHelper.all("PRAGMA table_info(users)");
        const hasMustChange = userInfo.some(col => col.name === 'must_change_password');
        if (!hasMustChange) {
            await dbHelper.run("ALTER TABLE users ADD COLUMN must_change_password INTEGER DEFAULT 0");
            console.log("[DB Migration] Added must_change_password column to users table");
        }
        const hasEmail = userInfo.some(col => col.name === 'email');
        if (!hasEmail) {
            await dbHelper.run("ALTER TABLE users ADD COLUMN email TEXT");
            console.log("[DB Migration] Added email column to users table");
        }
        try {
            await dbHelper.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_emp_code ON users(emp_code)");
        } catch (idxErr) {
            console.warn("[DB Migration] Warning creating idx_users_emp_code:", idxErr.message);
        }
        const hasEmpCode = userInfo.some(col => col.name === 'emp_code');
        if (!hasEmpCode) {
            await dbHelper.run("ALTER TABLE users ADD COLUMN emp_code TEXT");
            console.log("[DB Migration] Added emp_code column to users table");
        }
        const hasSecQ = userInfo.some(col => col.name === 'security_question');
        if (!hasSecQ) {
            await dbHelper.run("ALTER TABLE users ADD COLUMN security_question TEXT");
            await dbHelper.run("ALTER TABLE users ADD COLUMN security_answer_hash TEXT");
            await dbHelper.run("ALTER TABLE users ADD COLUMN security_answer_salt TEXT");
            console.log("[DB Migration] Added security question columns to users table");
        }
        const hasSecQuestions = userInfo.some(col => col.name === 'security_questions');
        if (!hasSecQuestions) {
            await dbHelper.run("ALTER TABLE users ADD COLUMN security_questions TEXT");
            console.log("[DB Migration] Added security_questions column to users table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying users columns:", e.message);
    }

    try {
        const feedbackInfo = await dbHelper.all("PRAGMA table_info(feedback)");
        const hasIsVisible = feedbackInfo.some(col => col.name === 'is_visible');
        if (!hasIsVisible) {
            await dbHelper.run("ALTER TABLE feedback ADD COLUMN is_visible INTEGER DEFAULT 0");
            console.log("[DB Migration] Added is_visible column to feedback table");
        }
        const hasStatus = feedbackInfo.some(col => col.name === 'status');
        if (!hasStatus) {
            await dbHelper.run("ALTER TABLE feedback ADD COLUMN status TEXT DEFAULT 'pending'");
            console.log("[DB Migration] Added status column to feedback table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying feedback columns:", e.message);
    }

    try {
        const appInfo = await dbHelper.all("PRAGMA table_info(applications)");
        const hasAssignedMentor = appInfo.some(col => col.name === 'assigned_mentor');
        if (!hasAssignedMentor) {
            await dbHelper.run("ALTER TABLE applications ADD COLUMN assigned_mentor TEXT");
            console.log("[DB Migration] Added assigned_mentor column to applications table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying applications columns:", e.message);
    }

    try {
        const certInfo = await dbHelper.all("PRAGMA table_info(certificates)");
        const hasPerfTier = certInfo.some(col => col.name === 'performanceTier');
        if (!hasPerfTier) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN performanceTier TEXT");
            console.log("[DB Migration] Added performanceTier column to certificates table");
        }
        const hasIssueDate = certInfo.some(col => col.name === 'issueDate');
        if (!hasIssueDate) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN issueDate TEXT");
            console.log("[DB Migration] Added issueDate column to certificates table");
        }
        const hasCertNo = certInfo.some(col => col.name === 'certificateNo');
        if (!hasCertNo) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN certificateNo TEXT");
            console.log("[DB Migration] Added certificateNo column to certificates table");
        }
        const hasProjectName = certInfo.some(col => col.name === 'projectName');
        if (!hasProjectName) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN projectName TEXT");
            console.log("[DB Migration] Added projectName column to certificates table");
        }
        const hasScore = certInfo.some(col => col.name === 'score');
        if (!hasScore) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN score REAL");
            console.log("[DB Migration] Added score column to certificates table");
        }
        const hasRemark = certInfo.some(col => col.name === 'remark');
        if (!hasRemark) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN remark TEXT");
            console.log("[DB Migration] Added remark column to certificates table");
        }
        const hasStartDate = certInfo.some(col => col.name === 'startDate');
        if (!hasStartDate) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN startDate TEXT");
            console.log("[DB Migration] Added startDate column to certificates table");
        }
        const hasEndDate = certInfo.some(col => col.name === 'endDate');
        if (!hasEndDate) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN endDate TEXT");
            console.log("[DB Migration] Added endDate column to certificates table");
        }
        const hasHash = certInfo.some(col => col.name === 'verificationHash');
        if (!hasHash) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN verificationHash TEXT");
            console.log("[DB Migration] Added verificationHash column to certificates table");
        }
        const hasQrCode = certInfo.some(col => col.name === 'qrCode');
        if (!hasQrCode) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN qrCode TEXT");
            console.log("[DB Migration] Added qrCode column to certificates table");
        }
        const hasPlace = certInfo.some(col => col.name === 'place');
        if (!hasPlace) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN place TEXT");
            console.log("[DB Migration] Added place column to certificates table");
        }
        const hasCentre = certInfo.some(col => col.name === 'centre');
        if (!hasCentre) {
            await dbHelper.run("ALTER TABLE certificates ADD COLUMN centre TEXT");
            console.log("[DB Migration] Added centre column to certificates table");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying certificates columns:", e.message);
    }

    try {
        await dbHelper.run(`CREATE TABLE IF NOT EXISTS livestream_comments (
            url TEXT PRIMARY KEY,
            comments TEXT NOT NULL DEFAULT '[]',
            updatedAt TEXT
        )`);
    } catch (e) {
        console.warn("[DB Migration] Error verifying livestream_comments table:", e.message);
    }

    try {
        const streamInfo = await dbHelper.all("PRAGMA table_info(livestream)");
        const hasShowOnHome = streamInfo.some(col => col.name === 'showOnHome');
        if (!hasShowOnHome) {
            await dbHelper.run("ALTER TABLE livestream ADD COLUMN showOnHome INTEGER DEFAULT 0");
            await dbHelper.run("UPDATE livestream SET showOnHome = 1 WHERE isActive = 1");
            console.log("[DB Migration] Added showOnHome column to livestream table and synced active streams");
        }
    } catch (e) {
        console.warn("[DB Migration] Error verifying livestream columns:", e.message);
    }
    try {
        const venueService = require('../services/venue.service');
        const bfResult = await venueService.backfillBookings(dbHelper);
        if (bfResult && bfResult.createdCount > 0) {
            console.log(`[DB Migration] Backfilled ${bfResult.createdCount} venue bookings (skipped: ${bfResult.skippedCount})`);
        }
    } catch (e) {
        console.warn("[DB Migration] Error backfilling venue_bookings:", e.message);
    }

    // Migration: One-time idempotent cleanup of unedited, unassigned default-origin email templates (D4)
    try {
        await dbHelper.run(`CREATE TABLE IF NOT EXISTS system_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
        const cleanedRow = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'default_email_templates_cleaned'");
        if (!cleanedRow) {
            const fs = require('fs');
            const path = require('path');
            const config = require('../config/app.config');

            // Find unedited, unassigned default-origin rows
            const uneditedUnassigned = await dbHelper.all(
                `SELECT id, name FROM email_templates 
                 WHERE is_default = 1 
                   AND set_as IS NULL 
                   AND (
                       (updated_at IS NULL AND updated_by IS NULL)
                       OR (updated_by = 'system' AND (updated_at IS NULL OR updated_at = created_at))
                   )`
            );

            const uploadDir = (config.UPLOAD_DIRS && config.UPLOAD_DIRS.EMAIL_ATTACHMENTS) || path.join(config.ROOT_DIR, 'uploads', 'Email Attachments');

            for (const tpl of (uneditedUnassigned || [])) {
                // Delete attachment rows and files strictly inside upload folder
                const attachments = await dbHelper.all("SELECT stored_name FROM email_template_attachments WHERE template_id = ?", [tpl.id]);
                for (const att of (attachments || [])) {
                    if (att.stored_name) {
                        const safePath = path.resolve(uploadDir, path.basename(att.stored_name));
                        if (safePath.startsWith(path.resolve(uploadDir)) && fs.existsSync(safePath)) {
                            try {
                                fs.unlinkSync(safePath);
                            } catch (e) { }
                        }
                    }
                }
                await dbHelper.run("DELETE FROM email_template_attachments WHERE template_id = ?", [tpl.id]);
                await dbHelper.run("DELETE FROM email_templates WHERE id = ?", [tpl.id]);
            }

            // Find edited or assigned default-origin rows to preserve
            const preservedRows = await dbHelper.all(
                `SELECT id, name, set_as FROM email_templates 
                 WHERE is_default = 1 
                   AND (
                       set_as IS NOT NULL 
                       OR (updated_by IS NOT NULL AND updated_by != 'system') 
                       OR (updated_at IS NOT NULL AND updated_at != created_at)
                   )`
            );

            if (preservedRows && preservedRows.length > 0) {
                console.log('[DB Migration] Preserved edited/assigned default-origin email formats:', preservedRows.map(r => `${r.name} (${r.id}, set_as: ${r.set_as})`).join(', '));
            }

            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('default_email_templates_cleaned', '1')");
        }
    } catch (err) {
        console.warn('[DB Migration] Error in email templates cleanup migration:', err.message);
    }

    // Migration: Ensure users.username = users.emp_code (where valid 4-digit code and unique)
    try {
        const allUsers = await dbHelper.all("SELECT username, name, role, emp_code FROM users");
        const valid4DigitRegex = /^\d{4}$/;

        const empCounts = {};
        for (const u of (allUsers || [])) {
            if (u.emp_code && valid4DigitRegex.test(String(u.emp_code).trim())) {
                const codeVal = String(u.emp_code).trim();
                empCounts[codeVal] = (empCounts[codeVal] || 0) + 1;
            }
        }

        for (const u of (allUsers || [])) {
            const currentUsername = String(u.username || '').trim();
            const currentEmpCode = u.emp_code ? String(u.emp_code).trim() : '';

            // If username already equals emp_code, nothing to migrate
            if (currentEmpCode && currentUsername === currentEmpCode) {
                continue;
            }

            // As per requirements: skip users without a valid or unique emp_code (e.g. default Admin)
            const isValidEmpCode = currentEmpCode && valid4DigitRegex.test(currentEmpCode);
            const isUniqueEmpCode = isValidEmpCode && empCounts[currentEmpCode] === 1;

            if (!isValidEmpCode || !isUniqueEmpCode || currentUsername === 'admin' || u.role === 'admin') {
                continue; // Kept intact, can still log in with their username
            }

            const oldUsername = currentUsername;
            const newUsername = currentEmpCode;

            // Check if target username is already taken by another account
            const existingTarget = await dbHelper.get("SELECT username FROM users WHERE username = ? AND username != ?", [newUsername, oldUsername]);
            if (existingTarget) {
                console.warn(`[DB Migration] Skipping migration for user '${oldUsername}' -> '${newUsername}' (Target already exists)`);
                continue;
            }

            // Execute safe atomic update across users and all referencing tables
            await dbHelper.transaction(async (tx) => {
                await tx.run("UPDATE users SET username = ? WHERE username = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE applications SET mentorId = ? WHERE mentorId = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE applications SET assigned_mentor = ? WHERE assigned_mentor = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE leave_applications SET mentor_id = ? WHERE mentor_id = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE event_proposals SET proposed_by = ? WHERE proposed_by = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE event_proposals SET reviewed_by = ? WHERE reviewed_by = ?", [newUsername, oldUsername]);
                await tx.run("UPDATE mentor_reviews SET conflicting_user_username = ? WHERE conflicting_user_username = ?", [newUsername, oldUsername]);
            });

            console.log(`[DB Migration] Migrated user username: '${oldUsername}' -> '${newUsername}' (emp_code)`);
        }
    } catch (e) {
        console.warn("[DB Migration] Error migrating user usernames to emp_code:", e.message);
    }


    // Migration: Normalize legacy role values to canonical ROLES constants (exact case-sensitive: admin, mentor, NIC Officer)
    try {
        await dbHelper.run("UPDATE users SET role = 'NIC Officer' WHERE role = 'nic_officer' OR role = 'nic officer' OR role = 'Nic Officer'");
        await dbHelper.run("UPDATE users SET role = 'admin' WHERE LOWER(role) = 'super_admin' OR LOWER(role) = 'superadmin' OR role = 'Admin'");
    } catch (e) {
        console.warn("[DB Migration] Error normalizing user roles:", e.message);
    }

    // Migration: One-time seed for default registration fields (Full Name, Email, Phone Number, Department, Designation)
    try {
        await dbHelper.run('CREATE TABLE IF NOT EXISTS system_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
        const seededRow = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'registration_fields_seeded'");
        if (!seededRow) {
            const countRow = await dbHelper.get("SELECT COUNT(*) as cnt FROM registration_fields");
            if (!countRow || countRow.cnt === 0) {
                const now = new Date().toISOString();
                const initialFields = [
                    { id: 'fld_sys_name', key: 'name', label: 'Full Name', type: 'text', options: null, is_required: 1, is_visible: 1, is_system: 1, sort_order: 1 },
                    { id: 'fld_sys_email', key: 'email', label: 'Email', type: 'email', options: null, is_required: 1, is_visible: 1, is_system: 1, sort_order: 2 },
                    { id: 'fld_sys_phone', key: 'phone', label: 'Phone Number', type: 'phone', options: null, is_required: 1, is_visible: 1, is_system: 1, sort_order: 3 },
                    { id: 'fld_sys_department', key: 'department', label: 'Department', type: 'combobox', options: null, is_required: 0, is_visible: 1, is_system: 1, sort_order: 4 },
                    { id: 'fld_sys_designation', key: 'designation', label: 'Designation', type: 'combobox', options: null, is_required: 0, is_visible: 1, is_system: 1, sort_order: 5 }
                ];
                for (const f of initialFields) {
                    await dbHelper.run(
                        "INSERT INTO registration_fields (id, key, label, type, options, is_required, is_visible, is_system, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        [f.id, f.key, f.label, f.type, f.options, f.is_required, f.is_visible, f.is_system, f.sort_order, now, now]
                    );
                }
                console.log('[DB Migration] Seeded default registration fields (Full Name, Email, Phone Number, Department, Designation)');
            }
            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('registration_fields_seeded', '1')");
        }
    } catch (err) {
        console.warn('[DB Migration] Error in registration fields initial seeding:', err.message);
    }

    // Migration: Ensure Department and Designation system registration fields exist and are locked
    try {
        const now = new Date().toISOString();

        // 1. Department registration field
        const deptField = await dbHelper.get("SELECT id, is_required, is_visible FROM registration_fields WHERE key = 'department' OR LOWER(label) = 'department'");
        if (deptField) {
            await dbHelper.run("UPDATE registration_fields SET key = 'department', label = 'Department', is_system = 1, type = 'combobox', updated_at = ? WHERE id = ?", [now, deptField.id]);
        } else {
            const maxSortRow = await dbHelper.get("SELECT MAX(sort_order) as maxSort FROM registration_fields");
            const sortOrder = (maxSortRow && maxSortRow.maxSort ? maxSortRow.maxSort : 3) + 1;
            await dbHelper.run(
                "INSERT INTO registration_fields (id, key, label, type, options, is_required, is_visible, is_system, sort_order, created_at, updated_at) VALUES (?, 'department', 'Department', 'combobox', NULL, 0, 1, 1, ?, ?, ?)",
                ['fld_sys_department', sortOrder, now, now]
            );
        }

        // 2. Designation registration field
        const desigField = await dbHelper.get("SELECT id, is_required, is_visible FROM registration_fields WHERE key = 'designation' OR LOWER(label) = 'designation'");
        if (desigField) {
            await dbHelper.run("UPDATE registration_fields SET key = 'designation', label = 'Designation', is_system = 1, type = 'combobox', updated_at = ? WHERE id = ?", [now, desigField.id]);
        } else {
            const maxSortRow = await dbHelper.get("SELECT MAX(sort_order) as maxSort FROM registration_fields");
            const sortOrder = (maxSortRow && maxSortRow.maxSort ? maxSortRow.maxSort : 4) + 1;
            await dbHelper.run(
                "INSERT INTO registration_fields (id, key, label, type, options, is_required, is_visible, is_system, sort_order, created_at, updated_at) VALUES (?, 'designation', 'Designation', 'combobox', NULL, 0, 1, 1, ?, ?, ?)",
                ['fld_sys_designation', sortOrder, now, now]
            );
        }

        // 3. Departments master list in master_data
        const deptMaster = await dbHelper.get("SELECT value FROM master_data WHERE key = 'departments'");
        if (!deptMaster) {
            const defaultDepts = [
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
            ];
            await dbHelper.run("INSERT OR REPLACE INTO master_data (key, value) VALUES ('departments', ?)", [JSON.stringify(defaultDepts)]);
        }

        // 4. Designations master list in master_data
        const desigMaster = await dbHelper.get("SELECT value FROM master_data WHERE key = 'designations'");
        if (!desigMaster) {
            const defaultDesigs = [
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
            ];
            await dbHelper.run("INSERT OR REPLACE INTO master_data (key, value) VALUES ('designations', ?)", [JSON.stringify(defaultDesigs)]);
        }
    } catch (err) {
        console.warn('[DB Migration] Error ensuring Department and Designation fields and master data:', err.message);
    }

    // Migration: Idempotent copy of legacy training.registrations into registrations table
    try {
        const migratedRow = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'training_registrations_migrated'");
        if (!migratedRow) {
            const legacyTrainings = await dbHelper.all(
                "SELECT id, category, registrations FROM training WHERE registrations IS NOT NULL AND registrations != '' AND registrations != '[]'"
            );
            const { generateRegistrationId } = require('../utils/idGenerator.util');
            for (const t of (legacyTrainings || [])) {
                let regList = [];
                try {
                    regList = JSON.parse(t.registrations);
                } catch (e) {
                    continue;
                }
                if (!Array.isArray(regList)) continue;

                const kind = t.category || 'training';
                for (const item of regList) {
                    let email = '';
                    let name = '';
                    let phone = '';
                    let registeredAt = new Date().toISOString();

                    if (typeof item === 'string') {
                        email = item.trim();
                    } else if (item && typeof item === 'object') {
                        email = (item.email || '').trim();
                        name = (item.name || '').trim();
                        phone = (item.phone || item.mobile || '').trim();
                        if (item.registeredAt || item.registered_at) {
                            registeredAt = item.registeredAt || item.registered_at;
                        }
                    }

                    const dedupeKey = email ? email.toLowerCase() : (phone || name || 'unknown');
                    if (!dedupeKey) continue;

                    const existing = await dbHelper.get(
                        "SELECT id FROM registrations WHERE programme_type = 'training' AND programme_id = ? AND dedupe_key = ?",
                        [t.id, dedupeKey]
                    );
                    if (!existing) {
                        const regId = await generateRegistrationId(dbHelper);
                        const answers = [
                            { key: 'name', label: 'Full Name', value: name || email },
                            { key: 'email', label: 'Email', value: email },
                            { key: 'phone', label: 'Phone Number', value: phone }
                        ];
                        await dbHelper.run(
                            "INSERT INTO registrations (id, programme_type, programme_id, programme_kind, name, email, phone, answers, dedupe_key, registered_at) VALUES (?, 'training', ?, ?, ?, ?, ?, ?, ?, ?)",
                            [regId, t.id, kind, name || email, email, phone, JSON.stringify(answers), dedupeKey, registeredAt]
                        );
                    }
                }
            }
            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('training_registrations_migrated', '1')");
            console.log('[DB Migration] Migrated legacy training registrations to registrations table');
            // User account hardening columns
            try {
                const userInfo = await dbHelper.all("PRAGMA table_info(users)");
                const hasTokenVer = userInfo.some(col => col.name === 'token_version');
                if (!hasTokenVer) {
                    await dbHelper.run("ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 1");
                    console.log("[DB Migration] Added token_version column to users table");
                }
                const hasIsActive = userInfo.some(col => col.name === 'is_active');
                if (!hasIsActive) {
                    await dbHelper.run("ALTER TABLE users ADD COLUMN is_active INTEGER DEFAULT 1");
                    console.log("[DB Migration] Added is_active column to users table");
                }
                const hasFailedAtt = userInfo.some(col => col.name === 'failed_attempts');
                if (!hasFailedAtt) {
                    await dbHelper.run("ALTER TABLE users ADD COLUMN failed_attempts INTEGER DEFAULT 0");
                    console.log("[DB Migration] Added failed_attempts column to users table");
                }
                const hasLockedUntil = userInfo.some(col => col.name === 'locked_until');
                if (!hasLockedUntil) {
                    await dbHelper.run("ALTER TABLE users ADD COLUMN locked_until INTEGER DEFAULT 0");
                    console.log("[DB Migration] Added locked_until column to users table");
                }
            } catch (e) {
                console.warn("[DB Migration] Error checking users security columns:", e.message);
            }

            // Intern account hardening columns
            try {
                const internInfo = await dbHelper.all("PRAGMA table_info(interns)");
                const hasInternTokenVer = internInfo.some(col => col.name === 'token_version');
                if (!hasInternTokenVer) {
                    await dbHelper.run("ALTER TABLE interns ADD COLUMN token_version INTEGER DEFAULT 1");
                    console.log("[DB Migration] Added token_version column to interns table");
                }
                const hasInternFailedAtt = internInfo.some(col => col.name === 'failed_attempts');
                if (!hasInternFailedAtt) {
                    await dbHelper.run("ALTER TABLE interns ADD COLUMN failed_attempts INTEGER DEFAULT 0");
                    console.log("[DB Migration] Added failed_attempts column to interns table");
                }
                const hasInternLockedUntil = internInfo.some(col => col.name === 'locked_until');
                if (!hasInternLockedUntil) {
                    await dbHelper.run("ALTER TABLE interns ADD COLUMN locked_until INTEGER DEFAULT 0");
                    console.log("[DB Migration] Added locked_until column to interns table");
                }
            } catch (e) {
                console.warn("[DB Migration] Error checking interns security columns:", e.message);
            }

            // OTP token columns
            try {
                const otpInfo = await dbHelper.all("PRAGMA table_info(otp_tokens)");
                const hasAccType = otpInfo.some(col => col.name === 'account_type');
                if (!hasAccType) {
                    await dbHelper.run("ALTER TABLE otp_tokens ADD COLUMN account_type TEXT DEFAULT 'intern'");
                    console.log("[DB Migration] Added account_type column to otp_tokens table");
                }
                const hasAccKey = otpInfo.some(col => col.name === 'account_key');
                if (!hasAccKey) {
                    await dbHelper.run("ALTER TABLE otp_tokens ADD COLUMN account_key TEXT");
                    console.log("[DB Migration] Added account_key column to otp_tokens table");
                }
                const hasOtpAttempts = otpInfo.some(col => col.name === 'attempts');
                if (!hasOtpAttempts) {
                    await dbHelper.run("ALTER TABLE otp_tokens ADD COLUMN attempts INTEGER DEFAULT 0");
                    console.log("[DB Migration] Added attempts column to otp_tokens table");
                }
            } catch (e) {
                console.warn("[DB Migration] Error checking otp_tokens columns:", e.message);
            }

        }
    } catch (err) {
        console.warn('[DB Migration] Error migrating legacy training registrations:', err.message);
    }

    // Migration: One-time seed of default welcome_popups record (never resurrected if deleted)
    try {
        const popupsSeeded = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'welcome_popups_seeded'");
        if (!popupsSeeded) {
            const countRow = await dbHelper.get("SELECT COUNT(*) AS cnt FROM welcome_popups");
            if (!countRow || Number(countRow.cnt) === 0) {
                const nowIso = new Date().toISOString();
                await dbHelper.run(
                    `INSERT INTO welcome_popups (
                        id, type, badgeLabel, title, description,
                        applyStartDate, applyEndDate, programmeStartDate,
                        venue, mode, extraNote, buttonLabel, buttonLink,
                        showFrom, showUntil, isActive, sortOrder, createdAt, updatedAt
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        'POPUP-2026-001',
                        'internship',
                        'Internship Opportunity',
                        'NITRA Internship Programme 2026',
                        'Hands-on research and live e-Governance engineering projects under direct mentorship of NIC Odisha senior scientists.',
                        '2026-12-01',
                        '2026-12-15',
                        '2027-01-06',
                        'NIC Odisha State Centre, Bhubaneswar',
                        'Physical / Hybrid',
                        '',
                        'Apply on NITRA',
                        '#internships',
                        '',
                        '',
                        1,
                        0,
                        nowIso,
                        nowIso
                    ]
                );
            }
            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('welcome_popups_seeded', '1')");
            console.log('[DB Migration] Seeded default internship welcome pop-up');
        }
    } catch (err) {
        console.warn('[DB Migration] Error seeding welcome_popups:', err.message);
    }

    // One-time migration: update default POPUP-2026-001 link from #apply-internship to #internships (only if unedited)
    try {
        const linkMigrated = await dbHelper.get("SELECT value FROM system_meta WHERE key = 'welcome_popup_default_link_internships'");
        if (!linkMigrated) {
            const nowIso = new Date().toISOString();
            const res = await dbHelper.run(
                "UPDATE welcome_popups SET buttonLink = '#internships', updatedAt = ? WHERE id = 'POPUP-2026-001' AND buttonLink = '#apply-internship'",
                [nowIso]
            );
            await dbHelper.run("INSERT OR REPLACE INTO system_meta (key, value) VALUES ('welcome_popup_default_link_internships', '1')");
            if (res && res.changes > 0) {
                console.log('[DB Migration] Updated POPUP-2026-001 default buttonLink to #internships');
            }
        }
    } catch (err) {
        console.warn('[DB Migration] Error migrating welcome_popups default link:', err.message);
    }
    // One-time/idempotent migration: normalized duplicate-detection columns + indexes + backfill on applications
    try {
        const appInfoNorm = await dbHelper.all("PRAGMA table_info(applications)");
        for (const colName of ['name_norm', 'dob_norm', 'mobile_norm', 'email_norm']) {
            if (!appInfoNorm.some(col => col.name === colName)) {
                await dbHelper.run(`ALTER TABLE applications ADD COLUMN ${colName} TEXT DEFAULT ''`);
                console.log(`[DB Migration] Added ${colName} column to applications table`);
            }
        }
        await dbHelper.run("CREATE INDEX IF NOT EXISTS idx_apps_name_dob_norm ON applications(name_norm, dob_norm)");
        await dbHelper.run("CREATE INDEX IF NOT EXISTS idx_apps_email_norm ON applications(email_norm)");
        await dbHelper.run("CREATE INDEX IF NOT EXISTS idx_apps_mobile_norm ON applications(mobile_norm)");

        // Backfill normalized identity columns for existing rows missing them
        const rowsToBackfill = await dbHelper.all(
            `SELECT id, name, dob, mobile, email, name_norm, dob_norm, mobile_norm, email_norm
             FROM applications
             WHERE name_norm IS NULL OR name_norm = ''
                OR dob_norm IS NULL OR dob_norm = ''
                OR mobile_norm IS NULL OR mobile_norm = ''
                OR email_norm IS NULL OR email_norm = ''`
        );
        if (rowsToBackfill && rowsToBackfill.length > 0) {
            const { normalizeApplicationIdentity } = require('../utils/internshipNorm.util');
            let updatedCount = 0;
            for (const row of rowsToBackfill) {
                const norm = normalizeApplicationIdentity(row);
                if (
                    norm.name_norm !== (row.name_norm || '') ||
                    norm.dob_norm !== (row.dob_norm || '') ||
                    norm.mobile_norm !== (row.mobile_norm || '') ||
                    norm.email_norm !== (row.email_norm || '')
                ) {
                    await dbHelper.run(
                        `UPDATE applications SET name_norm = ?, dob_norm = ?, mobile_norm = ?, email_norm = ? WHERE id = ?`,
                        [norm.name_norm, norm.dob_norm, norm.mobile_norm, norm.email_norm, row.id]
                    );
                    updatedCount++;
                }
            }
            if (updatedCount > 0) {
                console.log(`[DB Migration] Backfilled normalized identity columns for ${updatedCount} applications`);
            }
        }
    } catch (err) {
        console.warn('[DB Migration] Error migrating applications normalized columns:', err.message);
    }
}


module.exports = {
    createSchema
};
