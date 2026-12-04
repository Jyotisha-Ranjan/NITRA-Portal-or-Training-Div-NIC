// config/database.js
// SQLite database connection manager with WAL mode, busy timeout & Promise helpers

const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const config = require('./app.config');

let dbInstance = null;
let activeDbPath = null;

function connect(dbPath = (process.env.DB_PATH || config.DB_PATH)) {
    return new Promise(async (resolve, reject) => {
        const resolvedTarget = path.resolve(dbPath);
        const targetBase = path.basename(resolvedTarget).toLowerCase();
        const realNitraDb = path.resolve(config.ROOT_DIR, 'nitra.db').toLowerCase();

        // Hard database guard (Part 2)
        const isTestMode = process.env.NODE_ENV === 'test' || Boolean(process.env.NITRA_TEST_RUNNER);
        if (isTestMode) {
            if (resolvedTarget.toLowerCase() === realNitraDb || !targetBase.includes('test_')) {
                const guardErr = new Error(`[Database Guard] Refusing to open real/non-test database (${resolvedTarget}) in test mode. Tests must run on an isolated database containing "test_".`);
                console.error(guardErr.message);
                return reject(guardErr);
            }
        }

        const isProduction = process.env.NODE_ENV === 'production';
        if (isProduction && Boolean(process.env.NITRA_SEED_TEST_DATA)) {
            const prodErr = new Error('[Database Guard] Refusing to start in production with test-seeding flag set: NITRA_SEED_TEST_DATA');
            console.error(prodErr.message);
            return reject(prodErr);
        }

        if (dbInstance) {
            if (activeDbPath && path.resolve(activeDbPath).toLowerCase() !== resolvedTarget.toLowerCase()) {
                try {
                    await close();
                } catch (closeErr) {
                    return reject(closeErr);
                }
            } else {
                return resolve(dbInstance);
            }
        }

        const db = new sqlite3.Database(resolvedTarget, (err) => {
            if (err) {
                console.error('[DB] Error opening database at', resolvedTarget, ':', err);
                return reject(err);
            }
            activeDbPath = resolvedTarget;
            const displayPath = path.relative(config.ROOT_DIR, resolvedTarget) || resolvedTarget;
            console.log('[DB] Connected to SQLite database (' + (displayPath.startsWith('.') ? displayPath : './' + displayPath) + ')');

            // Enable WAL mode, set busy timeout, and enforce foreign keys
            db.exec(`
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA busy_timeout = 5000;
                PRAGMA foreign_keys = ON;
            `, (execErr) => {
                if (execErr) {
                    console.warn('[DB] Warning setting PRAGMAs:', execErr.message);
                }
                dbInstance = db;
                resolve(dbInstance);
            });
        });
    });
}

function getDb() {
    if (!dbInstance) {
        throw new Error("Database not initialized. Call connect() first.");
    }
    return dbInstance;
}

function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        getDb().get(sql, params, (err, row) => {
            if (err) return reject(err);
            resolve(row);
        });
    });
}

function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        getDb().all(sql, params, (err, rows) => {
            if (err) return reject(err);
            resolve(rows);
        });
    });
}

function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        getDb().run(sql, params, function (err) {
            if (err) return reject(err);
            resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

let txQueue = Promise.resolve();

function transaction(callback) {
    const nextTx = txQueue.then(async () => {
        await run("BEGIN IMMEDIATE TRANSACTION");
        try {
            const result = await callback({ get, all, run });
            await run("COMMIT");
            return result;
        } catch (err) {
            try { await run("ROLLBACK"); } catch (e) {}
            throw err;
        }
    });

    txQueue = nextTx.catch(() => {});
    return nextTx;
}

function close() {
    return new Promise((resolve, reject) => {
        if (!dbInstance) {
            activeDbPath = null;
            return resolve();
        }
        dbInstance.close((err) => {
            if (err) return reject(err);
            dbInstance = null;
            activeDbPath = null;
            resolve();
        });
    });
}

async function reconnect(newPath = config.DB_PATH) {
    await close();
    return connect(newPath);
}

module.exports = {
    connect,
    getDb,
    get,
    all,
    run,
    transaction,
    close,
    reconnect
};
