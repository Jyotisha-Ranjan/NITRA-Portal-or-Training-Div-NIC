// services/demo.service.js
// Propose product presentation workflow logic

const db = require('../config/database');
const { generateDemoId, generateNotificationId } = require('../utils/idGenerator.util');

class DemoService {
    async getAll() {
        const rows = await db.all("SELECT * FROM demos ORDER BY rowid DESC");
        return rows.map(r => {
            try {
                r.officers = JSON.parse(r.officers || '[]');
            } catch (e) {
                r.officers = [];
            }
            return r;
        });
    }

    async getById(id) {
        if (!id) return null;
        const cleanId = String(id).trim();
        const row = await db.get("SELECT * FROM demos WHERE LOWER(id) = LOWER(?)", [cleanId]);
        if (!row) return null;
        try {
            row.officers = JSON.parse(row.officers || '[]');
        } catch (e) {
            row.officers = [];
        }
        return row;
    }

    async createDemo(d) {
        return await db.transaction(async (tx) => {
            const id = await generateDemoId(tx);
            const today = new Date().toISOString().split('T')[0];
            await tx.run(`INSERT INTO demos (
                    id, orgName, companyType, contactPerson, email, mobile, productName,
                    techCategory, productDescription, proposedDemo, targetDomain, division,
                    prefDates, prefTimeSlot, mode, document, website, prevDeployments,
                    remarks, status, requestDate, officers, venue, meetingLink, minutes, recording
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id,
                    d.orgName || 'N/A',
                    d.companyType || 'Private Limited',
                    d.contactPerson || 'N/A',
                    d.email || '',
                    d.mobile || '',
                    d.productName || d.orgName || 'Solution Demo',
                    d.techCategory || 'General',
                    d.productDescription || '',
                    d.proposedDemo || '',
                    d.targetDomain || d.techCategory || 'e-Governance',
                    d.division || 'NIC Training Division',
                    d.prefDates || today,
                    d.prefTimeSlot || '10:00 AM - 12:00 PM',
                    d.mode || 'Virtual',
                    d.document || 'pitch_deck.pdf',
                    d.website || '',
                    d.prevDeployments || '',
                    d.remarks || '',
                    d.status || 'Request Submitted',
                    today,
                    JSON.stringify([]),
                    '', '', '', ''
                ]
            );

            return id;
        });
    }

    async updateDemo(id, d) {
        return await db.transaction(async (tx) => {
            const existing = await tx.get("SELECT * FROM demos WHERE id = ?", [id]);
            if (!existing) return null;

            const today = new Date().toISOString().split('T')[0];
            const documentFile = d.document || existing.document || 'pitch_deck.pdf';
            const isResubmission = d.orgName !== undefined || d.productName !== undefined;
            const newStatus = d.status !== undefined ? d.status : (isResubmission ? 'Under Review' : existing.status);

            await tx.run(`UPDATE demos SET
                orgName=?, companyType=?, contactPerson=?, email=?, mobile=?,
                productName=?, techCategory=?, productDescription=?, proposedDemo=?,
                targetDomain=?, division=?, prefDates=?, prefTimeSlot=?, mode=?,
                document=?, website=?, prevDeployments=?, remarks=?, status=?,
                officers=?, venue=?, meetingLink=?, minutes=?, recording=?
                WHERE id=?`,
                [
                    d.orgName !== undefined ? d.orgName : existing.orgName,
                    d.companyType !== undefined ? d.companyType : existing.companyType,
                    d.contactPerson !== undefined ? d.contactPerson : existing.contactPerson,
                    d.email !== undefined ? d.email : existing.email,
                    d.mobile !== undefined ? d.mobile : existing.mobile,
                    d.productName !== undefined ? d.productName : existing.productName,
                    d.techCategory !== undefined ? d.techCategory : existing.techCategory,
                    d.productDescription !== undefined ? d.productDescription : existing.productDescription,
                    d.proposedDemo !== undefined ? d.proposedDemo : existing.proposedDemo,
                    d.targetDomain !== undefined ? d.targetDomain : existing.targetDomain,
                    d.division !== undefined ? d.division : existing.division,
                    d.prefDates !== undefined ? d.prefDates : existing.prefDates,
                    d.prefTimeSlot !== undefined ? d.prefTimeSlot : existing.prefTimeSlot,
                    d.mode !== undefined ? d.mode : existing.mode,
                    documentFile,
                    d.website !== undefined ? d.website : existing.website,
                    d.prevDeployments !== undefined ? d.prevDeployments : existing.prevDeployments,
                    d.remarks !== undefined ? d.remarks : existing.remarks,
                    newStatus,
                    d.officers !== undefined ? JSON.stringify(d.officers || []) : existing.officers,
                    d.venue !== undefined ? d.venue : existing.venue,
                    d.meetingLink !== undefined ? d.meetingLink : existing.meetingLink,
                    d.minutes !== undefined ? d.minutes : existing.minutes,
                    d.recording !== undefined ? d.recording : existing.recording,
                    id
                ]
            );

            return { success: true, id };
        });
    }

    async updateStatus(id, { status, remark, remarks, venue, meetingLink, minutes, officers }) {
        return await db.transaction(async (tx) => {
            const existing = await tx.get("SELECT * FROM demos WHERE id = ?", [id]);
            if (!existing) return null;

            let targetStatus = status || existing.status;
            if (targetStatus === 'Reject Proposal' || targetStatus === 'PROPOSAL_REJECTED' || targetStatus === 'REJECTED') {
                targetStatus = 'Rejected';
            }

            const DEMO_LINEAR_STAGES = [
                'Request Submitted',
                'Initial Screening',
                'Under Review',
                'Slot Proposed',
                'Approved',
                'Scheduled',
                'Completed',
                'Feedback/Closure'
            ];

            let currentStageIndex = DEMO_LINEAR_STAGES.indexOf(existing.status);
            if (currentStageIndex === -1) {
                if (existing.status === 'Clarification Required' || existing.status === 'Rejected') {
                    currentStageIndex = 2; // Under Review stage index
                } else if (existing.status === 'Pilot Approved') {
                    currentStageIndex = 6; // Completed index
                } else {
                    currentStageIndex = 0;
                }
            }

            let newStageIndex = DEMO_LINEAR_STAGES.indexOf(targetStatus);
            if (newStageIndex === -1) {
                if (targetStatus === 'Clarification Required' || targetStatus === 'Rejected') {
                    newStageIndex = 2;
                } else if (targetStatus === 'Pilot Approved') {
                    newStageIndex = 6;
                } else {
                    newStageIndex = 0;
                }
            }

            if (newStageIndex < currentStageIndex && targetStatus !== 'Rejected' && targetStatus !== 'Clarification Required') {
                return {
                    success: false,
                    error: "Invalid Transition: Workflow stage cannot be reverted to a previous step once updated."
                };
            }

            const today = new Date().toISOString().split('T')[0];
            const newOfficers = officers !== undefined ? JSON.stringify(officers || []) : existing.officers;
            const remarkVal = remark !== undefined ? remark : (remarks !== undefined ? remarks : existing.remarks);

            await tx.run(`UPDATE demos SET status=?, remarks=?, venue=?, meetingLink=?, minutes=?, officers=? WHERE id=?`,
                [
                    targetStatus,
                    remarkVal,
                    venue !== undefined ? venue : existing.venue,
                    meetingLink !== undefined ? meetingLink : existing.meetingLink,
                    minutes !== undefined ? minutes : existing.minutes,
                    newOfficers,
                    id
                ]
            );

            return { success: true, id };
        });
    }

    async deleteDemo(id) {
        const res = await db.run("DELETE FROM demos WHERE id = ?", [id]);
        return { success: true, changes: res.changes };
    }
}

module.exports = new DemoService();
