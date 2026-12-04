// utils/idGenerator.util.js
// Concurrency-safe atomic sequence ID generators with mutex locking

const crypto = require('crypto');

class Mutex {
    constructor() {
        this._queue = [];
        this._locked = false;
    }

    async acquire() {
        if (!this._locked) {
            this._locked = true;
            return () => this._release();
        }
        return new Promise(resolve => {
            this._queue.push(() => {
                this._locked = true;
                resolve(() => this._release());
            });
        });
    }

    _release() {
        if (this._queue.length > 0) {
            const next = this._queue.shift();
            next();
        } else {
            this._locked = false;
        }
    }
}

const idMutex = new Mutex();

async function getNextSequence(dbHelper, seqName, tableName, idPattern, prefix = '', suffix = '') {
    const release = await idMutex.acquire();
    try {
        // Ensure id_sequences table exists
        try {
            await dbHelper.run(`CREATE TABLE IF NOT EXISTS id_sequences (seq_name TEXT PRIMARY KEY, seq_val INTEGER NOT NULL)`);
        } catch (e) { }

        let row = await dbHelper.get("SELECT seq_val FROM id_sequences WHERE seq_name = ?", [seqName]);
        let nextVal;

        if (!row) {
            // Initialize sequence value by inspecting current max ID in target table
            let maxNum = 0;
            if (tableName) {
                try {
                    const existingRows = await dbHelper.all(`SELECT id FROM ${tableName}`);
                    for (const r of (existingRows || [])) {
                        if (!r.id) continue;
                        let num = NaN;
                        if (r.id.includes('-')) {
                            const parts = r.id.split('-');
                            num = parseInt(parts[parts.length - 1], 10);
                        } else if (r.id.includes('_')) {
                            const parts = r.id.split('_');
                            num = parseInt(parts[parts.length - 1], 10);
                        } else {
                            num = parseInt(r.id.replace(/\D/g, ''), 10);
                        }
                        if (!isNaN(num) && num > maxNum) {
                            maxNum = num;
                        }
                    }
                } catch (e) { }
            }
            nextVal = maxNum + 1;
            await dbHelper.run(
                "INSERT INTO id_sequences (seq_name, seq_val) VALUES (?, ?)",
                [seqName, nextVal]
            );
        } else {
            nextVal = Number(row.seq_val) + 1;
            await dbHelper.run(
                "UPDATE id_sequences SET seq_val = ? WHERE seq_name = ?",
                [nextVal, seqName]
            );
        }

        return nextVal;
    } finally {
        release();
    }
}

async function generateRegistrationId(dbHelper) {
    const currentYear = new Date().getFullYear();
    const seqName = `registrations_${currentYear}`;
    const nextNum = await getNextSequence(dbHelper, seqName, 'registrations');
    const formatted = String(nextNum).padStart(3, '0');
    return `NITRA-REG-${currentYear}-${formatted}`;
}

async function generateAppId(dbHelper) {
    const currentYear = new Date().getFullYear();
    const seqName = `applications_${currentYear}`;
    const nextNum = await getNextSequence(dbHelper, seqName, 'applications');
    const formatted = String(nextNum).padStart(3, '0');
    return `NITRA-INT-${currentYear}-${formatted}`;
}

async function generateTrainingId(dbHelper) {
    const nextNum = await getNextSequence(dbHelper, 'training', 'training');
    return "tr_" + String(nextNum).padStart(3, '0');
}

async function generateEventId(dbHelper) {
    const nextNum = await getNextSequence(dbHelper, 'events', 'events');
    return "ev_" + String(nextNum).padStart(3, '0');
}

async function generateDemoId(dbHelper) {
    const currentYear = new Date().getFullYear();
    const seqName = `demos_${currentYear}`;
    const nextNum = await getNextSequence(dbHelper, seqName, 'demos');
    const formatted = String(nextNum).padStart(3, '0');
    return `NITRA-DEMO-${currentYear}-${formatted}`;
}

function generateNotificationId() {
    const rand = crypto.randomBytes(2).toString('hex');
    return `not_${Date.now()}_${rand}`;
}

async function generateProposalId(dbHelper) {
    const nextNum = await getNextSequence(dbHelper, 'event_proposals', 'event_proposals');
    return "prop_" + String(nextNum).padStart(3, '0');
}

async function generateBookingId(dbHelper) {
    const nextNum = await getNextSequence(dbHelper, 'venue_bookings', 'venue_bookings');
    return "vb_" + String(nextNum).padStart(3, '0');
}

async function generateEmailTemplateId(dbHelper) {
    const nextNum = await getNextSequence(dbHelper, 'email_templates', 'email_templates');
    return "etpl_" + String(nextNum).padStart(3, '0');
}

function generateAttachmentId() {
    const rand = crypto.randomBytes(4).toString('hex');
    return `att_${Date.now()}_${rand}`;
}

module.exports = {
    generateRegistrationId,
    generateEmailTemplateId,
    generateAttachmentId,
    generateAppId,
    generateTrainingId,
    generateEventId,
    generateDemoId,
    generateNotificationId,
    generateProposalId,
    generateBookingId
};
