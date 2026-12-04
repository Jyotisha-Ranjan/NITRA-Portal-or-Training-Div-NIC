// services/registrationField.service.js
// Business logic for Admin-configurable dynamic Registration Form Fields

const db = require('../config/database');
const crypto = require('crypto');

const ALLOWED_TYPES = ['text', 'email', 'phone', 'number', 'textarea', 'dropdown', 'combobox'];

class RegistrationFieldService {
    async getFields(includeHidden = false) {
        let sql = "SELECT * FROM registration_fields";
        if (!includeHidden) {
            sql += " WHERE is_visible = 1";
        }
        sql += " ORDER BY sort_order ASC, rowid ASC";
        const rows = await db.all(sql);
        const fields = (rows || []).map(r => this._formatRow(r));

        // Connect master data options dynamically for Department and Designation
        try {
            const masterRows = await db.all("SELECT key, value FROM master_data WHERE key IN ('departments', 'designations')");
            const masterMap = {};
            for (const mr of (masterRows || [])) {
                try {
                    masterMap[mr.key] = JSON.parse(mr.value);
                } catch (e) {
                    masterMap[mr.key] = [];
                }
            }
            for (const f of fields) {
                if (f.key === 'department' || (f.label && f.label.toLowerCase() === 'department')) {
                    const depts = (masterMap['departments'] || []).filter(d => d.active !== false && d.isActive !== 0).map(d => d.name);
                    f.options = depts;
                } else if (f.key === 'designation' || (f.label && f.label.toLowerCase() === 'designation')) {
                    const desigs = (masterMap['designations'] || []).filter(d => d.active !== false && d.isActive !== 0).map(d => d.name);
                    f.options = desigs;
                }
            }
        } catch (e) {
            // Non-blocking fallback
        }

        return fields;
    }

    async getFieldById(id) {
        const row = await db.get("SELECT * FROM registration_fields WHERE id = ?", [id]);
        if (!row) return null;
        const field = this._formatRow(row);
        await this._populateMasterOptions(field);
        return field;
    }

    async getFieldByKey(key) {
        const row = await db.get("SELECT * FROM registration_fields WHERE key = ?", [key]);
        if (!row) return null;
        const field = this._formatRow(row);
        await this._populateMasterOptions(field);
        return field;
    }

    async _populateMasterOptions(field) {
        if (!field) return;
        try {
            if (field.key === 'department' || (field.label && field.label.toLowerCase() === 'department')) {
                const row = await db.get("SELECT value FROM master_data WHERE key = 'departments'");
                if (row && row.value) {
                    const list = JSON.parse(row.value);
                    field.options = (list || []).filter(d => d.active !== false && d.isActive !== 0).map(d => d.name);
                }
            } else if (field.key === 'designation' || (field.label && field.label.toLowerCase() === 'designation')) {
                const row = await db.get("SELECT value FROM master_data WHERE key = 'designations'");
                if (row && row.value) {
                    const list = JSON.parse(row.value);
                    field.options = (list || []).filter(d => d.active !== false && d.isActive !== 0).map(d => d.name);
                }
            }
        } catch (e) {}
    }

    async createField(data) {
        const countRow = await db.get("SELECT COUNT(*) as count FROM registration_fields");
        if (countRow && countRow.count >= 15) {
            const err = new Error("Maximum limit of 15 registration form fields reached.");
            err.statusCode = 400;
            throw err;
        }

        const label = (data.label || '').trim();
        if (!label || label.length < 2 || label.length > 100) {
            const err = new Error("Field label is required (2 to 100 characters).");
            err.statusCode = 400;
            throw err;
        }

        const type = (data.type || '').trim().toLowerCase();
        if (!ALLOWED_TYPES.includes(type)) {
            const err = new Error(`Invalid field type '${type}'. Allowed: ${ALLOWED_TYPES.join(', ')}.`);
            err.statusCode = 400;
            throw err;
        }

        let optionsJson = null;
        if (type === 'dropdown') {
            let opts = data.options;
            if (typeof opts === 'string') {
                try {
                    opts = JSON.parse(opts);
                } catch (e) {
                    opts = opts.split(/[\r\n,]+/).map(o => o.trim()).filter(Boolean);
                }
            }
            if (!Array.isArray(opts) || opts.length === 0) {
                const err = new Error("Dropdown field must contain at least one option.");
                err.statusCode = 400;
                throw err;
            }
            optionsJson = JSON.stringify(opts.map(o => String(o).trim()).filter(Boolean));
        }

        const isRequired = (data.is_required === true || data.is_required === 1 || data.is_required === '1' || data.is_required === 'true') ? 1 : 0;
        const isVisible = (data.is_visible === false || data.is_visible === 0 || data.is_visible === '0' || data.is_visible === 'false') ? 0 : 1;

        // Generate clean unique key
        const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20) || 'field';
        const rand = crypto.randomBytes(3).toString('hex');
        const key = `cust_${slug}_${rand}`;
        const id = `fld_${Date.now()}_${rand}`;

        const maxSortRow = await db.get("SELECT MAX(sort_order) as maxSort FROM registration_fields");
        const sortOrder = (maxSortRow && maxSortRow.maxSort ? maxSortRow.maxSort : 0) + 1;
        const nowIso = new Date().toISOString();

        await db.run(
            `INSERT INTO registration_fields (id, key, label, type, options, is_required, is_visible, is_system, sort_order, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
            [id, key, label, type, optionsJson, isRequired, isVisible, sortOrder, nowIso, nowIso]
        );

        return this.getFieldById(id);
    }

    async updateField(id, data) {
        const existing = await this.getFieldById(id);
        if (!existing) {
            const err = new Error("Registration field not found.");
            err.statusCode = 404;
            throw err;
        }

        const isSystem = (existing.is_system === 1 || ['name', 'email', 'phone', 'department', 'designation'].includes(existing.key) || ['department', 'designation'].includes(String(existing.label).toLowerCase()));

        let newLabel = data.label !== undefined ? String(data.label).trim() : existing.label;
        if (!newLabel || newLabel.length < 2 || newLabel.length > 100) {
            const err = new Error("Field label is required (2 to 100 characters).");
            err.statusCode = 400;
            throw err;
        }

        let newType = existing.type;
        if (!isSystem && data.type !== undefined) {
            const t = String(data.type).trim().toLowerCase();
            if (!ALLOWED_TYPES.includes(t)) {
                const err = new Error(`Invalid field type '${t}'. Allowed: ${ALLOWED_TYPES.join(', ')}.`);
                err.statusCode = 400;
                throw err;
            }
            newType = t;
        }

        let newOptionsJson = existing.options ? JSON.stringify(existing.options) : null;
        if (newType === 'dropdown' && data.options !== undefined) {
            let opts = data.options;
            if (typeof opts === 'string') {
                try {
                    opts = JSON.parse(opts);
                } catch (e) {
                    opts = opts.split(/[\r\n,]+/).map(o => o.trim()).filter(Boolean);
                }
            }
            if (!Array.isArray(opts) || opts.length === 0) {
                const err = new Error("Dropdown field must contain at least one option.");
                err.statusCode = 400;
                throw err;
            }
            newOptionsJson = JSON.stringify(opts.map(o => String(o).trim()).filter(Boolean));
        } else if (newType !== 'dropdown') {
            newOptionsJson = null;
        }

        let newRequired = data.is_required !== undefined
            ? (data.is_required === true || data.is_required === 1 || data.is_required === '1' || data.is_required === 'true' ? 1 : 0)
            : existing.is_required;

        let newVisible = data.is_visible !== undefined
            ? (data.is_visible === true || data.is_visible === 1 || data.is_visible === '1' || data.is_visible === 'true' ? 1 : 0)
            : existing.is_visible;

        // Protected system field checks
        if (existing.key === 'name') {
            if (newRequired !== 1 || newVisible !== 1) {
                const err = new Error("Full Name is protected and must always remain mandatory and visible.");
                err.statusCode = 400;
                throw err;
            }
        }

        if (existing.key === 'email' || existing.key === 'phone') {
            const otherKey = existing.key === 'email' ? 'phone' : 'email';
            const otherField = await this.getFieldByKey(otherKey);
            const otherMandatoryAndVisible = otherField && (!!otherField.is_required && !!otherField.is_visible);

            const thisWillBeMandatoryAndVisible = (newRequired === 1 && newVisible === 1);
            if (!thisWillBeMandatoryAndVisible && !otherMandatoryAndVisible) {
                const err = new Error("At least one of Email or Phone Number must always remain visible and mandatory.");
                err.statusCode = 400;
                throw err;
            }
        }

        const nowIso = new Date().toISOString();
        await db.run(
            `UPDATE registration_fields
             SET label = ?, type = ?, options = ?, is_required = ?, is_visible = ?, updated_at = ?
             WHERE id = ?`,
            [newLabel, newType, newOptionsJson, newRequired, newVisible, nowIso, id]
        );

        return this.getFieldById(id);
    }

    async deleteField(id) {
        const existing = await this.getFieldById(id);
        if (!existing) {
            const err = new Error("Registration field not found.");
            err.statusCode = 404;
            throw err;
        }

        if (existing.is_system === 1 || ['name', 'email', 'phone', 'department', 'designation'].includes(existing.key) || ['department', 'designation'].includes(String(existing.label).toLowerCase())) {
            const err = new Error("System fields (Full Name, Email, Phone Number, Department, Designation) are protected and cannot be deleted.");
            err.statusCode = 400;
            throw err;
        }

        await db.run("DELETE FROM registration_fields WHERE id = ?", [id]);
        return { success: true, message: `Field '${existing.label}' deleted successfully.` };
    }

    async reorderFields(orderedIds) {
        if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
            const err = new Error("Ordered IDs array is required.");
            err.statusCode = 400;
            throw err;
        }

        for (let i = 0; i < orderedIds.length; i++) {
            await db.run("UPDATE registration_fields SET sort_order = ? WHERE id = ?", [i + 1, orderedIds[i]]);
        }

        return this.getFields(true);
    }

    _formatRow(row) {
        let opts = null;
        if (row.options) {
            try {
                opts = JSON.parse(row.options);
            } catch (e) {
                opts = [];
            }
        }
        const isLockedSystem = row.is_system === 1 || 
            ['name', 'email', 'phone', 'department', 'designation'].includes(row.key) || 
            ['department', 'designation'].includes(String(row.label).toLowerCase());

        return {
            id: row.id,
            key: row.key,
            label: row.label,
            type: row.type,
            options: opts,
            is_required: row.is_required === 1,
            is_visible: row.is_visible === 1,
            is_system: isLockedSystem,
            sort_order: row.sort_order,
            created_at: row.created_at,
            updated_at: row.updated_at
        };
    }
}

module.exports = new RegistrationFieldService();
