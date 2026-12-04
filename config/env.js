// config/env.js
// Neutral environment loader: loads .env settings into target environment
// Precedence: Host/system environment variables always override .env file entries

const fs = require('fs');
const path = require('path');

/**
 * Parses raw .env file string into a key-value dictionary.
 * Does not set anything in process.env.
 *
 * @param {string} content Raw file content
 * @returns {Record<string, string>}
 */
function parseEnv(content) {
    const result = {};
    if (!content || typeof content !== 'string') return result;

    const lines = content.split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;

        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;

        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();

        // Strip matching outer quotes (single or double)
        if (
            (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
            (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
        ) {
            val = val.slice(1, -1);
        }

        result[key] = val;
    }

    return result;
}

/**
 * Loads environment variables from a file into a target environment dictionary.
 * Never overrides variables that already exist in targetEnv.
 * A missing file is not an error; logs a neutral line and returns safely.
 *
 * @param {string} filePath Absolute or relative path to .env file
 * @param {object} [targetEnv=process.env] Destination dictionary (defaults to process.env)
 * @returns {{ loaded: boolean, path: string }}
 */
function loadEnv(filePath, targetEnv = process.env) {
    if (!filePath) {
        return { loaded: false, path: '' };
    }

    const resolvedPath = path.resolve(filePath);
    const baseName = path.basename(resolvedPath);

    if (!fs.existsSync(resolvedPath)) {
        if (targetEnv && targetEnv.SILENT_LOGS !== 'true' && targetEnv.NODE_ENV !== 'test') {
            console.log(`[Env] Configuration file ${baseName} not found; continuing with system environment.`);
        }
        return { loaded: false, path: resolvedPath };
    }

    try {
        const content = fs.readFileSync(resolvedPath, 'utf8');
        const parsed = parseEnv(content);

        for (const [key, val] of Object.entries(parsed)) {
            // Real environment precedence: never override an already set variable
            if (targetEnv[key] === undefined) {
                targetEnv[key] = val;
            }
        }

        if (targetEnv && targetEnv.SILENT_LOGS !== 'true' && targetEnv.NODE_ENV !== 'test') {
            console.log(`[Env] Configuration loaded from ${baseName}.`);
        }

        return { loaded: true, path: resolvedPath };
    } catch (err) {
        if (targetEnv && targetEnv.SILENT_LOGS !== 'true' && targetEnv.NODE_ENV !== 'test') {
            console.warn(`[Env Warning] Could not read ${baseName}: ${err.message}`);
        }
        return { loaded: false, path: resolvedPath };
    }
}

module.exports = {
    loadEnv,
    parseEnv
};

