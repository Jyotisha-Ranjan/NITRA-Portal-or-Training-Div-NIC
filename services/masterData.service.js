// services/masterData.service.js
// Master data retrieval, item additions, toggles, and updates

const db = require('../config/database');

class MasterDataService {
    async getAll() {
        const rows = await db.all("SELECT * FROM master_data");
        const data = {};
        for (const r of rows) {
            try {
                data[r.key] = JSON.parse(r.value);
            } catch (e) {
                data[r.key] = r.value;
            }
        }
        if (!data.faqs) {
            data.faqs = [
                { id: "faq_1", question: "Who is eligible for NITRA Internship?", answer: "B.Tech/M.Tech (CSE, IT, ECE, EE), MCA, BCA, and MSc CS students looking for academic credits or projects.", active: true },
                { id: "faq_2", question: "Is there an application fee?", answer: "No. The internship, training, and demo requests are completely free of charge.", active: true },
                { id: "faq_3", question: "What is the selection process?", answer: "Applications are scrutinized based on CGPA and Statement of Purpose, followed by a brief technical interaction before approval.", active: true }
            ];
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['faqs', JSON.stringify(data.faqs)]);
        }
        if (!data.venues) {
            data.venues = [
                { id: "ven_1", name: "Mini Conference Hall", capacity: 40, active: true, isActive: 1 },
                { id: "ven_2", name: "Main Conference Hall (Auditorium)", capacity: 120, active: true, isActive: 1 },
                { id: "ven_3", name: "Training Lab 1 (Ground Floor)", capacity: 35, active: true, isActive: 1 },
                { id: "ven_4", name: "NIC Virtual Studio", capacity: 200, active: true, isActive: 1 }
            ];
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['venues', JSON.stringify(data.venues)]);
        }
        if (!data.training_domains) {
            data.training_domains = [
                { id: "td_ai", name: "Artificial Intelligence", active: true },
                { id: "td_cyber", name: "Cyber Security", active: true },
                { id: "td_cloud", name: "Cloud Computing", active: true },
                { id: "td_ds", name: "Data Science", active: true },
                { id: "td_web", name: "Web Technologies", active: true }
            ];
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['training_domains', JSON.stringify(data.training_domains)]);
        }
        if (!data.departments) {
            data.departments = [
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
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['departments', JSON.stringify(data.departments)]);
        }
        if (!data.designations) {
            data.designations = [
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
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['designations', JSON.stringify(data.designations)]);
        }
        if (!data.contact_info) {
            data.contact_info = {
                office: "NIC Odisha State Centre,\nGovernment of India, MeitY,\nSachivalaya Marg, Unit-IV,\nBhubaneswar - 751001, Odisha.",
                supportEmail: "training.nic-od@nic.in",
                coordinatorEmail: "sio-od@nic.in",
                helpline: "+91-674-2508492 (Timing: 10:00 AM - 05:30 PM Working Days)",
                mapLocation: "National Informatics Centre (NIC), Odisha State Unit"
            };
            await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['contact_info', JSON.stringify(data.contact_info)]);
        }
        return data;
    }

    async addItem(type, nameOrData) {
        if (!type || !nameOrData) {
            throw new Error('List key and item data are required');
        }

        let row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        let list = [];
        if (row && row.value) {
            try {
                list = JSON.parse(row.value);
            } catch (e) {
                list = [];
            }
        }

        const newId = type.substring(0, 3) + '_' + String(Date.now());
        let itemObj = {};

        if (type === 'venues') {
            const venueName = (typeof nameOrData === 'object' && nameOrData.name !== undefined ? nameOrData.name : nameOrData).toString().trim();
            if (!venueName) {
                const err = new Error('Venue name is required');
                err.status = 400;
                throw err;
            }
            const isDuplicate = list.some(v => v.name && v.name.toLowerCase() === venueName.toLowerCase());
            if (isDuplicate) {
                const err = new Error('A venue with this name already exists');
                err.status = 409;
                throw err;
            }
            let cap = null;
            if (typeof nameOrData === 'object' && nameOrData.capacity !== undefined && nameOrData.capacity !== null && nameOrData.capacity !== '') {
                const parsedCap = parseInt(nameOrData.capacity, 10);
                if (isNaN(parsedCap) || parsedCap < 0) {
                    const err = new Error('Venue capacity must be a non-negative integer');
                    err.status = 400;
                    throw err;
                }
                cap = parsedCap;
            }
            itemObj = {
                id: newId,
                name: venueName,
                capacity: Number.isFinite(cap) ? cap : null,
                active: true,
                isActive: 1
            };
        } else if (typeof nameOrData === 'object' && nameOrData !== null) {
            itemObj = { id: newId, active: true, ...nameOrData };
        } else {
            itemObj = { id: newId, name: String(nameOrData).trim(), active: true };
        }
        list.push(itemObj);

        if (!row) {
            await db.run("INSERT INTO master_data (key, value) VALUES (?, ?)", [type, JSON.stringify(list)]);
        } else {
            await db.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(list), type]);
        }
        return { success: true, id: newId, item: itemObj };
    }

    async toggleItem(type, id, active) {
        if (!type || !id) {
            throw new Error('List key and item id are required');
        }

        let row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        if (!row) {
            await this.getAll();
            row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        }
        if (!row) {
            return { success: false, notFound: true };
        }

        const list = JSON.parse(row.value || '[]');
        const idx = list.findIndex(item => String(item.id) === String(id) || (item.emp_code && String(item.emp_code) === String(id)));
        if (idx === -1) {
            return { success: false, notFound: true };
        }

        list[idx].active = Boolean(active);
        if (type === 'venues') {
            list[idx].isActive = Boolean(active) ? 1 : 0;
        }
        await db.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(list), type]);
        return { success: true, item: list[idx] };
    }

    async editItem(type, id, newNameOrData) {
        if (!type || !id || !newNameOrData) {
            throw new Error('List key, item id, and new name/data are required');
        }

        let row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        if (!row) {
            await this.getAll();
            row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        }
        if (!row) {
            return { success: false, notFound: true };
        }

        const list = JSON.parse(row.value || '[]');
        const idx = list.findIndex(item => String(item.id) === String(id) || (item.emp_code && String(item.emp_code) === String(id)));
        if (idx === -1) {
            return { success: false, notFound: true };
        }

        if (type === 'venues') {
            const newName = (typeof newNameOrData === 'object' && newNameOrData.name !== undefined ? newNameOrData.name : newNameOrData).toString().trim();
            if (!newName) {
                const err = new Error('Venue name is required');
                err.status = 400;
                throw err;
            }
            const isDuplicate = list.some(item => String(item.id) !== String(id) && item.name && item.name.toLowerCase() === newName.toLowerCase());
            if (isDuplicate) {
                const err = new Error('A venue with this name already exists');
                err.status = 409;
                throw err;
            }
            const oldName = list[idx].name;
            let cap = list[idx].capacity;
            if (typeof newNameOrData === 'object' && newNameOrData.capacity !== undefined) {
                if (newNameOrData.capacity !== null && newNameOrData.capacity !== '') {
                    const parsedCap = parseInt(newNameOrData.capacity, 10);
                    if (isNaN(parsedCap) || parsedCap < 0) {
                        const err = new Error('Venue capacity must be a non-negative integer');
                        err.status = 400;
                        throw err;
                    }
                    cap = parsedCap;
                } else {
                    cap = null;
                }
            }

            list[idx] = {
                ...list[idx],
                ...(typeof newNameOrData === 'object' ? newNameOrData : {}),
                id: list[idx].id,
                name: newName,
                capacity: Number.isFinite(cap) ? cap : null,
                active: typeof newNameOrData === 'object' && newNameOrData.active !== undefined ? Boolean(newNameOrData.active) : list[idx].active
            };
            list[idx].isActive = list[idx].active ? 1 : 0;

            await db.transaction(async (tx) => {
                await tx.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(list), type]);

                if (oldName && oldName.toLowerCase() !== newName.toLowerCase()) {
                    await tx.run("UPDATE training SET venue = ? WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?))", [newName, oldName]);
                    await tx.run("UPDATE events SET venue = ? WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?))", [newName, oldName]);
                    await tx.run("UPDATE venue_bookings SET venue = ? WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?))", [newName, oldName]);

                    // Update pending proposals' JSON payload in the same transaction
                    const pendingProps = await tx.all("SELECT id, payload FROM event_proposals WHERE status = 'pending'");
                    for (const prop of (pendingProps || [])) {
                        try {
                            const pObj = typeof prop.payload === 'string' ? JSON.parse(prop.payload) : prop.payload;
                            if (pObj && pObj.venue && pObj.venue.trim().toLowerCase() === oldName.trim().toLowerCase()) {
                                pObj.venue = newName;
                                await tx.run("UPDATE event_proposals SET payload = ? WHERE id = ?", [JSON.stringify(pObj), prop.id]);
                            }
                        } catch (e) {}
                    }
                }
            });
            return { success: true, item: list[idx] };
        }

        if (typeof newNameOrData === 'object' && newNameOrData !== null) {
            list[idx] = { ...list[idx], ...newNameOrData, id: list[idx].id };
        } else {
            list[idx].name = String(newNameOrData).trim();
        }
        await db.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(list), type]);
        return { success: true, item: list[idx] };
    }

    async deleteItem(type, id) {
        if (!type || !id) {
            throw new Error('List key and item id are required');
        }

        let row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        if (!row) {
            await this.getAll();
            row = await db.get("SELECT value FROM master_data WHERE key = ?", [type]);
        }
        if (!row) {
            return { success: false, notFound: true };
        }

        const list = JSON.parse(row.value || '[]');
        const idx = list.findIndex(item => String(item.id) === String(id) || (item.emp_code && String(item.emp_code) === String(id)));
        if (idx === -1) {
            return { success: false, notFound: true, status: 404 };
        }

        if (type === 'venues') {
            const venueItem = list[idx];
            const venueName = venueItem.name;

            const refTr = await db.all("SELECT id FROM training WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?))", [venueName]);
            const refEv = await db.all("SELECT id FROM events WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?))", [venueName]);
            const refBk = await db.all("SELECT id FROM venue_bookings WHERE LOWER(TRIM(venue)) = LOWER(TRIM(?)) AND status = 'booked'", [venueName]);

            // Check pending proposals referencing this venue
            let refPropCount = 0;
            try {
                const pendingProps = await db.all("SELECT id, payload FROM event_proposals WHERE status = 'pending'");
                for (const prop of (pendingProps || [])) {
                    const pObj = typeof prop.payload === 'string' ? JSON.parse(prop.payload) : prop.payload;
                    if (pObj && pObj.venue && pObj.venue.trim().toLowerCase() === venueName.trim().toLowerCase()) {
                        refPropCount++;
                    }
                }
            } catch (e) {}

            const totalRefs = (refTr ? refTr.length : 0) + (refEv ? refEv.length : 0) + (refBk ? refBk.length : 0) + refPropCount;

            if (totalRefs > 0) {
                list[idx].active = false;
                list[idx].isActive = 0;
                await db.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(list), type]);
                return {
                    success: false,
                    inUse: true,
                    status: 409,
                    message: `Cannot delete venue "${venueName}" because it is referenced by existing activities, bookings, or pending proposals (${totalRefs} reference(s)). It has been deactivated instead.`
                };
            }
        }

        const filtered = list.filter(item => String(item.id) !== String(id) && (!item.emp_code || String(item.emp_code) !== String(id)));
        const delRes = await db.run("UPDATE master_data SET value = ? WHERE key = ?", [JSON.stringify(filtered), type]);
        if (!delRes || delRes.changes === 0) {
            const err = new Error('Failed to delete master item: database record not modified.');
            err.status = 500;
            throw err;
        }
        return { success: true };
    }

    async updateContactInfo(info) {
        if (!info || typeof info !== 'object') {
            const err = new Error('Contact information payload is required');
            err.status = 400;
            throw err;
        }
        const currentData = await this.getAll();
        const current = currentData.contact_info || {};
        const updated = {
            office: (info.office !== undefined ? info.office : (current.office || '')).toString().trim(),
            supportEmail: (info.supportEmail !== undefined ? info.supportEmail : (current.supportEmail || '')).toString().trim(),
            coordinatorEmail: (info.coordinatorEmail !== undefined ? info.coordinatorEmail : (current.coordinatorEmail || '')).toString().trim(),
            helpline: (info.helpline !== undefined ? info.helpline : (current.helpline || '')).toString().trim(),
            mapLocation: (info.mapLocation !== undefined ? info.mapLocation : (current.mapLocation || '')).toString().trim()
        };
        const runRes = await db.run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", ['contact_info', JSON.stringify(updated)]);
        if (!runRes || (runRes.changes === 0 && !runRes.lastID)) {
            const err = new Error('Failed to update contact information: database record not modified.');
            err.status = 500;
            throw err;
        }
        // Read-after-write verification
        const savedRow = await db.get("SELECT value FROM master_data WHERE key = ?", ['contact_info']);
        const savedData = savedRow ? JSON.parse(savedRow.value) : updated;
        return { success: true, contact_info: savedData };
    }

    async saveAll(data) {
        await db.transaction(async ({ run }) => {
            for (const [key, val] of Object.entries(data)) {
                await run("INSERT OR REPLACE INTO master_data (key, value) VALUES (?, ?)", [key, JSON.stringify(val)]);
            }
        });
        return { success: true };
    }
}

module.exports = new MasterDataService();