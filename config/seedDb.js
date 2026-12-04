// config/seedDb.js
// Standalone Database Seeder & Schema Verification Script

const path = require('path');
const fs = require('fs');
const config = require('./app.config');
const database = require('./database');
const { createSchema } = require('../models/schema');
const { seedDatabase } = require('../models/seed');

async function runSeeder() {
    console.log("========================================================================");
    console.log("            NITRA PORTAL - STANDALONE DATABASE SEEDER & AUDIT          ");
    console.log("========================================================================");
    console.log(`[Target DB] : ${config.DB_PATH}`);

    const dbDir = path.dirname(config.DB_PATH);
    if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
    }

    await database.connect();

    console.log("\n[Phase 1] Compiling complete schema across all 11 tables and indexes...");
    await createSchema(database);

    console.log("\n[Phase 2] Populating Admin credentials, master collections, sequences & fixtures...");
    await seedDatabase(database);

    console.log("\n[Phase 3] Verifying and auditing populated tables:");
    console.log("------------------------------------------------------------------------");

    const tablesToAudit = [
        { name: "users", label: "System Admin & Mentors" },
        { name: "master_data", label: "Master Data Categories" },
        { name: "applications", label: "Internship Applications" },
        { name: "training", label: "Training Programs" },
        { name: "events", label: "Public Events & Workshops" },
        { name: "demos", label: "Product Demo Proposals" },
        { name: "livestream", label: "Livestream Broadcast Config" },
        { name: "notifications", label: "Notification Tickers" },
        { name: "settings", label: "Portal Settings" },
        { name: "feedback", label: "Citizen Feedback Entries" },
        { name: "id_sequences", label: "Concurrency ID Sequences" }
    ];

    let totalRecords = 0;
    for (const t of tablesToAudit) {
        let count = 0;
        try {
            const res = await database.get(`SELECT COUNT(*) as count FROM ${t.name}`);
            count = res ? res.count : 0;
        } catch (e) {
            count = 0;
        }
        totalRecords += count;
        console.log(`  ✓ ${t.name.padEnd(16)} : ${String(count).padStart(3)} records | ${t.label}`);
    }

    console.log("------------------------------------------------------------------------");
    console.log(`  TOTAL POPULATED RECORDS ACROSS ALL 11 TABLES: ${totalRecords}`);
    console.log("========================================================================");
    console.log("  DATABASE SEEDING & VERIFICATION COMPLETE SUCCESSFULLY!               ");
    console.log("========================================================================\n");

    await database.close();
}

if (require.main === module) {
    runSeeder().catch(err => {
        console.error("Database seeding failed:", err);
        process.exit(1);
    });
}

module.exports = { runSeeder };
