// models/index.js
// Database initialization coordinator

const fs = require('fs');
const path = require('path');
const config = require('../config/app.config');
const { createSchema } = require('./schema');
const { seedDatabase } = require('./seed');
const dbHelper = require('../config/database');

async function initializeDatabase(forceSeed = false) {
    const activeDb = process.env.DB_PATH || config.DB_PATH || '';
    const isRealNitraDb = path.basename(activeDb).toLowerCase() === 'nitra.db';
    const isTest = !isRealNitraDb && (activeDb.includes('test_') || path.basename(activeDb).toLowerCase().startsWith('test_') || process.env.NODE_ENV === 'test');
    const dbFileExists = fs.existsSync(config.DB_PATH);

    if (forceSeed || !dbFileExists || isTest) {
        console.log(`[DB Init] Database file not found or test environment (${config.DB_PATH}). Executing fresh schema creation and initial seeding...`);
        await dbHelper.connect();
        await createSchema(dbHelper);
        await seedDatabase(dbHelper);
        console.log('[DB Init] Fresh database seeded successfully with Admin credentials and master data.');
    } else {
        console.log(`[DB Init] Existing database detected at ${config.DB_PATH}. Connecting without running seeder.`);
        await dbHelper.connect();
        // Verify schema integrity without re-seeding users or overwriting existing data
        await createSchema(dbHelper);
    }
}

module.exports = {
    initializeDatabase
};
