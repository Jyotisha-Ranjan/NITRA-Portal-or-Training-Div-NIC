// middleware/validation/demo.validation.js
// Validation middleware for Startup / OEM Product Presentation Demo proposals and review workflow

const {
    validateText,
    validateEmail,
    validateTel,
    validateDate,
    validateUrl
} = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates Product Presentation Proposal submission
 * Covers: #dem_org, #dem_type, #dem_contact, #dem_email, #dem_mobile,
 *         #dem_website, #dem_prod, #dem_category, #dem_division,
 *         #dem_desc, #dem_proposed, #dem_date, #dem_slot, #dem_mode, #dem_deploy
 */
function validateDemoProposal(req, res, next) {
    const body = req.body || {};

    const orgRes = validateText(body.orgName, {
        fieldName: 'Organisation / Company Name',
        min: 2,
        max: 150,
        required: true
    });
    if (!orgRes.isValid) return badRequest(res, orgRes.error);

    const typeRes = validateText(body.companyType, {
        fieldName: 'Entity Category',
        min: 2,
        max: 80,
        required: true
    });
    if (!typeRes.isValid) return badRequest(res, typeRes.error);

    const contactRes = validateText(body.contactPerson, {
        fieldName: 'Contact Person Name',
        min: 2,
        max: 100,
        required: true,
        allowRegex: /^[a-zA-Z\s.'\-()]+$/
    });
    if (!contactRes.isValid) return badRequest(res, contactRes.error);

    const emailRes = validateEmail(body.email, {
        fieldName: 'Official Email ID',
        required: true
    });
    if (!emailRes.isValid) return badRequest(res, emailRes.error);

    const mobileRes = validateTel(body.mobile, {
        fieldName: 'Contact Mobile Number',
        required: true
    });
    if (!mobileRes.isValid) return badRequest(res, mobileRes.error);

    if (body.website) {
        const webRes = validateUrl(body.website, {
            fieldName: 'Website URL',
            required: false,
            allowedProtocols: ['https:', 'http:']
        });
        if (!webRes.isValid) return badRequest(res, webRes.error);
        req.body.website = webRes.value;
    }

    const prodRes = validateText(body.productName, {
        fieldName: 'Product / Platform Name',
        min: 2,
        max: 150,
        required: true
    });
    if (!prodRes.isValid) return badRequest(res, prodRes.error);

    const catRes = validateText(body.techCategory, {
        fieldName: 'Technology Category',
        min: 2,
        max: 100,
        required: true
    });
    if (!catRes.isValid) return badRequest(res, catRes.error);

    const divRes = validateText(body.division, {
        fieldName: 'Target NIC Division',
        min: 2,
        max: 100,
        required: false
    });
    if (!divRes.isValid) return badRequest(res, divRes.error);

    const descRes = validateText(body.productDescription, {
        fieldName: 'Product Summary',
        min: 10,
        max: 3000,
        required: true
    });
    if (!descRes.isValid) return badRequest(res, descRes.error);

    const propRes = validateText(body.proposedDemo, {
        fieldName: 'Proposed Demonstration Objectives',
        min: 5,
        max: 2000,
        required: true
    });
    if (!propRes.isValid) return badRequest(res, propRes.error);

    const dateRes = validateDate(body.prefDates, {
        fieldName: 'Preferred Demo Date',
        required: true,
        isFuture: true
    });
    if (!dateRes.isValid) return badRequest(res, dateRes.error);

    const slotRes = validateText(body.prefTimeSlot, {
        fieldName: 'Preferred Time Slot',
        min: 2,
        max: 100,
        required: true
    });
    if (!slotRes.isValid) return badRequest(res, slotRes.error);

    const modeRes = validateText(body.mode, {
        fieldName: 'Mode of Demo',
        min: 2,
        max: 50,
        required: true,
        allowRegex: /^(Physical|Virtual|Hybrid)$/i
    });
    if (!modeRes.isValid) return badRequest(res, modeRes.error);

    req.body.orgName = orgRes.value;
    req.body.companyType = typeRes.value;
    req.body.contactPerson = contactRes.value;
    req.body.email = emailRes.value;
    req.body.mobile = mobileRes.value;
    req.body.productName = prodRes.value;
    req.body.techCategory = catRes.value;
    req.body.division = divRes.value || 'NIC Training Division';
    req.body.productDescription = descRes.value;
    req.body.proposedDemo = propRes.value;
    req.body.prefDates = dateRes.value;
    req.body.prefTimeSlot = slotRes.value;
    req.body.mode = modeRes.value;

    next();
}

/**
 * Validates Product Presentation Proposal Status & Schedule Updates
 * Covers: #dw_status, #dw_venue, #dw_link, #dw_remarks
 */
function validateDemoStatusUpdate(req, res, next) {
    const { status, venue, meetingLink, remarks } = req.body || {};

    const allowedStatuses = [
        'Request Submitted',
        'Initial Screening',
        'Under Review',
        'Clarification Required',
        'Slot Proposed',
        'Approved',
        'Scheduled',
        'Completed',
        'Pilot Approved',
        'Feedback/Closure',
        'Rejected'
    ];

    let normalizedStatus = status;
    if (status && (status === 'Reject Proposal' || status === 'PROPOSAL_REJECTED' || status === 'REJECTED')) {
        normalizedStatus = 'Rejected';
        req.body.status = 'Rejected';
    }

    if (normalizedStatus && !allowedStatuses.includes(normalizedStatus)) {
        return badRequest(res, `Invalid demo status. Allowed: ${allowedStatuses.join(', ')}`);
    }

    if (venue) {
        const venueRes = validateText(venue, { fieldName: 'Venue', min: 2, max: 200, required: false });
        if (!venueRes.isValid) return badRequest(res, venueRes.error);
        req.body.venue = venueRes.value;
    }

    if (meetingLink) {
        const linkRes = validateUrl(meetingLink, { fieldName: 'VC Meeting Link', required: false, allowedProtocols: ['https:'] });
        if (!linkRes.isValid) return badRequest(res, linkRes.error);
        req.body.meetingLink = linkRes.value;
    }

    if (remarks) {
        const remarkRes = validateText(remarks, { fieldName: 'Panel Remarks', min: 0, max: 2000, required: false });
        if (!remarkRes.isValid) return badRequest(res, remarkRes.error);
        req.body.remarks = remarkRes.value;
    }

    next();
}

module.exports = {
    validateDemoProposal,
    validateDemoStatusUpdate
};
