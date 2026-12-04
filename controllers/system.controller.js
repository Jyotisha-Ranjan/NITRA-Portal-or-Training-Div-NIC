// controllers/system.controller.js
// HTTP request handler for backup downloads and database restores

const systemService = require('../services/system.service');
const healthMetricsService = require('../services/health_metrics.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class SystemController {
    async getDashboardStats(req, res) {
        try {
            const stats = await systemService.getDashboardStats();
            return res.json({ success: true, data: stats });
        } catch (err) {
            console.error('[System] Dashboard stats error:', err);
            return sendError(res, 'Failed to fetch dashboard statistics: ' + err.message, 500);
        }
    }

    async getUptime(req, res) {
        try {
            const serverStatus = healthMetricsService.getServerStatus();
            return res.json({ success: true, server: serverStatus });
        } catch (err) {
            console.error('[System] Uptime error:', err);
            return sendError(res, 'Failed to fetch server uptime: ' + err.message, 500);
        }
    }

    async getHealthMetrics(req, res) {
        try {
            const report = await healthMetricsService.getComprehensiveHealthReport();
            return res.json(report);
        } catch (err) {
            console.error('[System] Health metrics error:', err);
            return sendError(res, 'Failed to collect system health diagnostics: ' + err.message, 500);
        }
    }

    async backup(req, res) {
        const dbPath = systemService.getBackupPath();
        res.download(dbPath, 'nitra_backup.db', (err) => {
            if (err) {
                console.error('[System] Backup download error:', err);
                if (!res.headersSent) {
                    res.status(500).send('Failed to compile backup database file.');
                }
            }
        });
    }

    async restore(req, res) {
        if (!req.file) {
            return sendError(res, 'No backup file selected for restore.', 400);
        }

        const tempPath = req.file.path;
        try {
            const result = await systemService.restoreDatabase(tempPath);
            res.json(result);
        } catch (err) {
            console.error('[System] Restore error:', err);
            sendError(res, 'Failed to restore database from backup file: ' + err.message, 500);
        }
    }
}

module.exports = new SystemController();
