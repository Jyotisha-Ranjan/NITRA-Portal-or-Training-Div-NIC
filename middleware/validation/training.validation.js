// middleware/validation/training.validation.js
// Validation middleware for Training programs and workshops scheduling & registration

const {
    validateText,
    validateEmail,
    validateTel,
    validateNumber,
    validateDate,
    validateTime,
    validateTimeRange,
    validateUrl
} = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates Training / Workshop creation and editing
 * Covers: #adm_tr_title, #adm_tr_desc, #adm_tr_domain, #adm_tr_mode,
 *         #adm_tr_date, #adm_tr_start, #adm_tr_end, #adm_tr_venue,
 *         #adm_tr_seats (#et_max, #nt_max), #adm_tr_elig, #adm_tr_coord, #et_link (#nt_link)
 */
function validateTrainingPayload(req, res, next) {
    const body = req.body || {};

    const titleRes = validateText(body.title, {
        fieldName: 'Training Title',
        min: 3,
        max: 200,
        required: true
    });
    if (!titleRes.isValid) return badRequest(res, titleRes.error);

    const descRes = validateText(body.description, {
        fieldName: 'Training Description',
        min: 5,
        max: 3000,
        required: true
    });
    if (!descRes.isValid) return badRequest(res, descRes.error);

    const domainRes = validateText(body.techDomain, {
        fieldName: 'Technology Domain',
        min: 2,
        max: 100,
        required: true
    });
    if (!domainRes.isValid) return badRequest(res, domainRes.error);

    const modeRes = validateText(body.mode, {
        fieldName: 'Training Delivery Mode',
        min: 2,
        max: 20,
        required: true,
        allowRegex: /^(Physical|Virtual|Hybrid)$/i
    });
    if (!modeRes.isValid) return badRequest(res, modeRes.error);

    const dateRes = validateDate(body.date, {
        fieldName: 'Session Date',
        required: true
    });
    if (!dateRes.isValid) return badRequest(res, dateRes.error);

    const timeRangeRes = validateTimeRange(body.startTime, body.endTime, {
        startFieldName: 'Start Time',
        endFieldName: 'End Time'
    });
    if (!timeRangeRes.isValid) return badRequest(res, timeRangeRes.error);

    const venueRes = validateText(body.venue, {
        fieldName: 'Venue / Meeting URL',
        min: 2,
        max: 300,
        required: true
    });
    if (!venueRes.isValid) return badRequest(res, venueRes.error);

    const maxParticipantsRes = validateNumber(body.maxParticipants, {
        fieldName: 'Max Participants Capacity',
        min: 1,
        max: 5000,
        isInteger: true,
        required: true
    });
    if (!maxParticipantsRes.isValid) return badRequest(res, maxParticipantsRes.error);

    if (body.meetingUrl) {
        const urlRes = validateUrl(body.meetingUrl, {
            fieldName: 'Meeting URL',
            required: false,
            allowedProtocols: ['https:']
        });
        if (!urlRes.isValid) return badRequest(res, urlRes.error);
        req.body.meetingUrl = urlRes.value;
    }

    if (body.allImagesUrl) {
        const imgUrlRes = validateUrl(body.allImagesUrl, {
            fieldName: 'All Images URL',
            required: false,
            allowedProtocols: ['https:', 'http:']
        });
        if (!imgUrlRes.isValid) return badRequest(res, imgUrlRes.error);
        req.body.allImagesUrl = imgUrlRes.value;
    } else if (body.allImagesUrl === '') {
        req.body.allImagesUrl = '';
    }

    req.body.title = titleRes.value;
    req.body.description = descRes.value;
    req.body.techDomain = domainRes.value;
    req.body.mode = modeRes.value;
    req.body.date = dateRes.value;
    req.body.venue = venueRes.value;
    req.body.maxParticipants = maxParticipantsRes.value;

    next();
}

/**
 * Validates Training / Workshop seat reservation
 * Covers: #modal-train-id, #tr_name, #tr_email (#reg_email), #tr_mobile, #tr_org, #tr_idproof
 */
function validateTrainingRegistration(req, res, next) {
    const body = req.body || {};

    const emailRes = validateEmail(body.email, {
        fieldName: 'Email Address',
        required: true
    });
    if (!emailRes.isValid) return badRequest(res, emailRes.error);
    req.body.email = emailRes.value;

    if (body.name !== undefined && body.name !== '') {
        const nameRes = validateText(body.name, {
            fieldName: 'Participant Name',
            min: 2,
            max: 100,
            required: false,
            allowRegex: /^[a-zA-Z\s.'\-]+$/
        });
        if (!nameRes.isValid) return badRequest(res, nameRes.error);
        req.body.name = nameRes.value;
    }

    if (body.mobile !== undefined && body.mobile !== '') {
        const mobileRes = validateTel(body.mobile, {
            fieldName: 'Mobile Number',
            required: false
        });
        if (!mobileRes.isValid) return badRequest(res, mobileRes.error);
        req.body.mobile = mobileRes.value;
    }

    if (body.org !== undefined && body.org !== '') {
        const orgRes = validateText(body.org, {
            fieldName: 'Designation / Department / College',
            min: 2,
            max: 150,
            required: false
        });
        if (!orgRes.isValid) return badRequest(res, orgRes.error);
        req.body.org = orgRes.value;
    }

    if (body.idProof !== undefined && body.idProof !== '') {
        const idProofRes = validateText(body.idProof, {
            fieldName: 'Govt Employee ID / Student Roll Number',
            min: 1,
            max: 50,
            required: false
        });
        if (!idProofRes.isValid) return badRequest(res, idProofRes.error);
        req.body.idProof = idProofRes.value;
    }

    next();
}

module.exports = {
    validateTrainingPayload,
    validateTrainingRegistration
};
