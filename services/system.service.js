// services/system.service.js
// Database snapshot backup streaming and safe database restore with connection drain

const fs = require('fs');
const path = require('path');
const config = require('../config/app.config');
const dbHelper = require('../config/database');
const applicationService = require('./application.service');

class SystemService {
    getBackupPath() {
        return config.DB_PATH;
    }

    async getDashboardStats() {
        // 1. Applications aggregation & tech distribution via shared single-source helper (Part 4)
        const appCounts = await applicationService.getApplicationCounts();

        // 3. Training aggregation
        const trainingRows = await dbHelper.all(`
            SELECT 
                SUM(CASE WHEN status = 'Upcoming' THEN 1 ELSE 0 END) as upcomingTraining,
                SUM(CASE WHEN LOWER(category) = 'bootcamp' AND status = 'Upcoming' THEN 1 ELSE 0 END) as upcomingBootcamps,
                SUM(CASE WHEN LOWER(category) = 'inhouse' AND status = 'Upcoming' THEN 1 ELSE 0 END) as upcomingInhouse
            FROM training
        `);
        const trainStats = (trainingRows && trainingRows[0]) || {};

        // Calculate total registrations across trainings safely
        let totalRegistrations = 0;
        try {
            const regRows = await dbHelper.all(`SELECT registrations FROM training WHERE registrations IS NOT NULL AND registrations != ''`);
            for (const r of (regRows || [])) {
                try {
                    const parsed = JSON.parse(r.registrations);
                    if (Array.isArray(parsed)) totalRegistrations += parsed.length;
                } catch (e) {}
            }
        } catch (e) {}

        // 4. Demos aggregation
        const demoRows = await dbHelper.all(`
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN status IN ('Request Submitted', 'Initial Screening', 'Under Review') THEN 1 ELSE 0 END) as pending
            FROM demos
        `);
        const demoStats = (demoRows && demoRows[0]) || {};

        return {
            apps: {
                total: appCounts.total,
                pending: appCounts.pending,
                shortlisted: appCounts.shortlisted,
                approved: appCounts.approved,
                active: appCounts.active,
                completed: appCounts.completed
            },

            training: {
                upcomingTraining: Number(trainStats.upcomingTraining) || 0,
                upcomingBootcamps: Number(trainStats.upcomingBootcamps) || 0,
                upcomingInhouse: Number(trainStats.upcomingInhouse) || 0,
                totalRegistrations
            },
            demos: {
                total: Number(demoStats.total) || 0,
                pending: Number(demoStats.pending) || 0
            },
            techDistribution: appCounts.techDistribution
        };
    }

    async restoreDatabase(tempFilePath) {
        // Step 1: Drain and close active SQLite connection
        await dbHelper.close();

        // Step 2: Copy uploaded file over existing database file
        await new Promise((resolve, reject) => {
            fs.copyFile(tempFilePath, config.DB_PATH, (err) => {
                // Remove temp upload file regardless
                fs.unlink(tempFilePath, () => {});
                if (err) return reject(err);
                resolve();
            });
        });

        // Step 3: Re-establish connection and verify integrity
        await dbHelper.connect(config.DB_PATH);
        await dbHelper.get("SELECT 1");

        console.log('[System] Database successfully restored from backup.');
        return { success: true, message: 'Database successfully restored.' };
    }
}

module.exports = new SystemService();
