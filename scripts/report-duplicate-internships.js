#!/usr/bin/env node
// scripts/report-duplicate-internships.js
// One-off, READ-ONLY script that lists duplicate internship application groups
// grouped by normalized (name_norm + dob_norm) so an admin can review them.
// Never modifies or deletes any database record.

const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { normalizeName, normalizeDob } = require('../utils/internshipNorm.util');

const dbPath = path.resolve(process.argv[2] || path.join(__dirname, '..', 'nitra.db'));
const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
    if (err) {
        console.error(`Failed to open database read-only at ${dbPath}:`, err.message);
        process.exit(1);
    }
});

db.all(
    `SELECT id, name, dob, mobile, email, institution, techInterest, status, appliedDate
     FROM applications
     ORDER BY appliedDate ASC, rowid ASC`,
    [],
    (err, rows) => {
        if (err) {
            console.error('Query failed:', err.message);
            db.close();
            process.exit(1);
        }

        const groups = new Map();
        for (const r of rows || []) {
            const nameNorm = normalizeName(r.name);
            const dobNorm = normalizeDob(r.dob);
            if (!nameNorm || !dobNorm) continue;
            const key = `${nameNorm}||${dobNorm}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(r);
        }

        const dupGroups = [];
        for (const [key, list] of groups.entries()) {
            if (list.length > 1) {
                dupGroups.push({ key, list });
            }
        }
        dupGroups.sort((a, b) => b.list.length - a.list.length);

        const totalDuplicateRows = dupGroups.reduce((sum, g) => sum + (g.list.length - 1), 0);

        console.log('====================================================================');
        console.log('  NITRA Internship Duplicate Applications Report (READ-ONLY)');
        console.log(`  Database: ${dbPath}`);
        console.log(`  Total applications scanned: ${(rows || []).length}`);
        console.log(`  Duplicate groups (same name_norm + dob_norm): ${dupGroups.length}`);
        console.log(`  Extra duplicate records: ${totalDuplicateRows}`);
        console.log('====================================================================\n');

        dupGroups.forEach((g, idx) => {
            const [nameNorm, dobNorm] = g.key.split('||');
            console.log(`${idx + 1}. "${nameNorm}" | DOB: ${dobNorm} | Count: ${g.list.length}`);
            for (const app of g.list) {
                console.log(
                    `   - ${app.id} | status=${app.status || 'Submitted'} | applied=${app.appliedDate || 'N/A'} | email=${app.email || 'N/A'} | mobile=${app.mobile || 'N/A'}`
                );
            }
            console.log('');
        });

        db.close();
    }
);
