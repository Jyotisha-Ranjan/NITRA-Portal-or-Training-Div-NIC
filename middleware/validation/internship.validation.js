// middleware/validation/internship.validation.js
// Validation middleware for NITRA Internship application submission, tracking, and status workflow

const {
    validateText,
    validateEmail,
    validateTel,
    validateNumber,
    validateDate,
    validateDateRange,
    validateCheckbox,
    validateCaptcha
} = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates complete Internship Application submission (POST /) or resubmission edits (POST /:id)
 */
function validateInternshipApplication(req, res, next) {
    const body = req.body || {};
    const isCreate = req.method === 'POST' && !(req.params && req.params.id);

    // File validation for multipart requests
    if (req.is && req.is('multipart/form-data')) {
        if (isCreate && (!req.files || !req.files.resume || req.files.resume.length === 0)) {
            return badRequest(res, 'Resume document is mandatory for internship application.');
        }
        if (req.files && req.files.resume && req.files.resume[0] && req.files.resume[0].size === 0) {
            return badRequest(res, 'Uploaded resume file cannot be empty (0 bytes).');
        }
        if (isCreate && (!req.files || (!req.files.idProof && !req.files.id_proof))) {
            return badRequest(res, 'ID Proof document is mandatory for internship application.');
        }
        const idFile = (req.files && req.files.idProof && req.files.idProof[0]) || (req.files && req.files.id_proof && req.files.id_proof[0]);
        if (idFile && idFile.size === 0) {
            return badRequest(res, 'Uploaded ID proof file cannot be empty (0 bytes).');
        }
        if (isCreate && (!req.files || (!req.files.noc && !req.files.bonafide))) {
            return badRequest(res, 'NOC document is mandatory for internship application.');
        }
        const nocFile = (req.files && req.files.noc && req.files.noc[0]) || (req.files && req.files.bonafide && req.files.bonafide[0]);
        if (nocFile && nocFile.size === 0) {
            return badRequest(res, 'Uploaded NOC file cannot be empty (0 bytes).');
        }
    }

    // 1. Personal Information Validation
    if (isCreate || body.name !== undefined) {
        const nameRes = validateText(body.name, {
            fieldName: 'Candidate Full Name',
            min: 2,
            max: 100,
            required: isCreate,
            allowRegex: /^[a-zA-Z0-9\s.'\-()&,]+$/
        });
        if (!nameRes.isValid) return badRequest(res, nameRes.error);
        if (body.name !== undefined) req.body.name = nameRes.value;
    }

    if (isCreate || body.dob !== undefined) {
        const dobRes = validateDate(body.dob, {
            fieldName: 'Date of Birth',
            required: isCreate,
            isPast: false
        });
        if (!dobRes.isValid) return badRequest(res, dobRes.error);
        if (body.dob !== undefined) req.body.dob = dobRes.value;
    }

    if (isCreate || body.gender !== undefined) {
        const genderRes = validateText(body.gender, {
            fieldName: 'Gender',
            min: 1,
            max: 20,
            required: isCreate,
            allowRegex: /^(Male|Female|Other)$/i
        });
        if (!genderRes.isValid) return badRequest(res, genderRes.error);
        if (body.gender !== undefined) req.body.gender = genderRes.value;
    }

    if (isCreate || body.mobile !== undefined) {
        const mobileRes = validateTel(body.mobile, {
            fieldName: 'Mobile Number',
            required: isCreate
        });
        if (!mobileRes.isValid) return badRequest(res, mobileRes.error);
        if (body.mobile !== undefined) req.body.mobile = mobileRes.value;
    }

    if (isCreate || body.email !== undefined) {
        const emailRes = validateEmail(body.email, {
            fieldName: 'Email Address',
            required: isCreate
        });
        if (!emailRes.isValid) return badRequest(res, emailRes.error);
        if (body.email !== undefined) req.body.email = emailRes.value;
    }

    if (isCreate || body.state !== undefined) {
        const stateRes = validateText(body.state, {
            fieldName: 'State / UT',
            min: 2,
            max: 60,
            required: isCreate
        });
        if (!stateRes.isValid) return badRequest(res, stateRes.error);
        if (body.state !== undefined) req.body.state = stateRes.value;
    }

    if (body.district !== undefined) {
        const districtRes = validateText(body.district, {
            fieldName: 'District',
            min: 1,
            max: 60,
            required: false
        });
        if (!districtRes.isValid) return badRequest(res, districtRes.error);
        req.body.district = districtRes.value;
    }

    if (isCreate || body.address !== undefined) {
        const addressRes = validateText(body.address, {
            fieldName: 'Residential Address',
            min: 2,
            max: 500,
            required: isCreate
        });
        if (!addressRes.isValid) return badRequest(res, addressRes.error);
        if (body.address !== undefined) req.body.address = addressRes.value;
    }

    // 2. Academic Information Validation
    if (isCreate || body.qualification !== undefined) {
        const qualRes = validateText(body.qualification, {
            fieldName: 'Qualifying Degree',
            min: 2,
            max: 100,
            required: isCreate
        });
        if (!qualRes.isValid) return badRequest(res, qualRes.error);
        if (body.qualification !== undefined) req.body.qualification = qualRes.value;
    }

    if (body.branch !== undefined) {
        const branchRes = validateText(body.branch, {
            fieldName: 'Branch / Discipline',
            min: 0,
            max: 100,
            required: false
        });
        if (!branchRes.isValid) return badRequest(res, branchRes.error);
        req.body.branch = branchRes.value;
    }

    if (isCreate || body.institution !== undefined) {
        const instRes = validateText(body.institution, {
            fieldName: 'College / Institute Name',
            min: 2,
            max: 200,
            required: isCreate
        });
        if (!instRes.isValid) return badRequest(res, instRes.error);
        if (body.institution !== undefined) req.body.institution = instRes.value;
    }

    if (isCreate || body.semester !== undefined) {
        const semRes = validateText(body.semester, {
            fieldName: 'Current Semester / Year',
            min: 1,
            max: 50,
            required: isCreate
        });
        if (!semRes.isValid) return badRequest(res, semRes.error);
        if (body.semester !== undefined) req.body.semester = semRes.value;
    }

    if (isCreate || body.cgpa !== undefined) {
        const cgpaRes = validateNumber(body.cgpa, {
            fieldName: 'CGPA / Percentage',
            min: 0,
            max: 100,
            required: isCreate,
            allowDecimal: true,
            maxDecimals: 2
        });
        if (!cgpaRes.isValid) return badRequest(res, cgpaRes.error);
        if (body.cgpa !== undefined) req.body.cgpa = cgpaRes.value;
    }

    if (body.projectDetails !== undefined) {
        const projectRes = validateText(body.projectDetails, {
            fieldName: 'Academic / Personal Projects Details',
            min: 0,
            max: 2000,
            required: false
        });
        if (!projectRes.isValid) return badRequest(res, projectRes.error);
        req.body.projectDetails = projectRes.value;
    }

    // 3. Internship Preferences & SOP
    if (isCreate || body.techInterest !== undefined) {
        const techRes = validateText(body.techInterest, {
            fieldName: 'Technology Interest',
            min: 2,
            max: 100,
            required: isCreate
        });
        if (!techRes.isValid) return badRequest(res, techRes.error);
        if (body.techInterest !== undefined) req.body.techInterest = techRes.value;
    }

    if (isCreate || body.duration !== undefined) {
        const durationRes = validateText(body.duration, {
            fieldName: 'Preferred Duration',
            min: 2,
            max: 50,
            required: isCreate
        });
        if (!durationRes.isValid) return badRequest(res, durationRes.error);
        if (body.duration !== undefined) req.body.duration = durationRes.value;
    }

    if (isCreate || body.location !== undefined) {
        const locRes = validateText(body.location, {
            fieldName: 'Training Centre Location',
            min: 2,
            max: 100,
            required: isCreate
        });
        if (!locRes.isValid) return badRequest(res, locRes.error);
        if (body.location !== undefined) req.body.location = locRes.value;
    }

    if (body.startDate !== undefined && body.startDate !== '') {
        const startRes = validateDate(body.startDate, {
            fieldName: 'Preferred Start Date',
            required: false
        });
        if (!startRes.isValid) return badRequest(res, startRes.error);
        if (body.startDate !== undefined) req.body.startDate = body.startDate;

        let finalEndDate = body.endDate;
        if (!finalEndDate && body.startDate) {
            const sDate = new Date(body.startDate);
            let mToAdd = 2;
            if (/6\s*Month/i.test(body.duration || '')) mToAdd = 6;
            else if (/Long\s*Term/i.test(body.duration || '')) mToAdd = 6;
            sDate.setMonth(sDate.getMonth() + mToAdd);
            finalEndDate = sDate.toISOString().split('T')[0];
        } else if (finalEndDate) {
            const dateRangeRes = validateDateRange(body.startDate, finalEndDate, {
                startFieldName: 'Internship Start Date',
                endFieldName: 'Internship End Date'
            });
            if (!dateRangeRes.isValid) return badRequest(res, dateRangeRes.error);
        }
        if (finalEndDate) req.body.endDate = finalEndDate;
    }

    if (isCreate || body.sop !== undefined) {
        const sopRes = validateText(body.sop, {
            fieldName: 'Statement of Purpose (SOP)',
            min: 2,
            max: 3000,
            required: isCreate
        });
        if (!sopRes.isValid) return badRequest(res, sopRes.error);
        if (body.sop !== undefined) req.body.sop = sopRes.value;
    }

    // Declaration Check
    if (body.declaration !== undefined) {
        const declRes = validateCheckbox(body.declaration, { fieldName: 'Rules Declaration', required: true });
        if (!declRes.isValid) return badRequest(res, declRes.error);
    }

    // CAPTCHA verification
    if (body.captcha !== undefined && body.captcha !== '') {
        const captchaRes = validateCaptcha(body.captcha);
        if (!captchaRes.isValid) return badRequest(res, captchaRes.error);
    }

    next();
}

/**
 * Validates Internship Status Workflow Updates
 * Covers: #wf_status, #wf_mentor, #wf_remark
 */
function validateInternshipStatusUpdate(req, res, next) {
    const { status, remark, mentorId } = req.body || {};

    const allowedStatuses = [
        'Submitted',
        'Under Scrutiny',
        'Correction Needed',
        'Shortlisted',
        'Interview/Interaction',
        'Approved',
        'Internship Started',
        'Completed',
        'Certificate Issued / Closed',
        'Rejected',
        'DUPLICATE'
    ];

    if (!status || !allowedStatuses.includes(status)) {
        return badRequest(res, `Invalid workflow status. Allowed: ${allowedStatuses.join(', ')}`);
    }

    if (remark !== undefined && remark !== null) {
        const remarkRes = validateText(remark, {
            fieldName: 'Workflow Remark',
            min: 0,
            max: 500,
            required: false
        });
        if (!remarkRes.isValid) return badRequest(res, remarkRes.error);
        req.body.remark = remarkRes.value;
    }

    if (mentorId !== undefined && mentorId !== null && mentorId !== '') {
        const mentorRes = validateText(mentorId, {
            fieldName: 'Mentor ID',
            min: 1,
            max: 50,
            required: false
        });
        if (!mentorRes.isValid) return badRequest(res, mentorRes.error);
        req.body.mentorId = mentorRes.value;
    }

    next();
}

/**
 * Validates Application Reference ID lookup (e.g. #track_id_input)
 */
function validateApplicationId(req, res, next) {
    const rawId = req.params.id || req.query.id;
    const id = typeof rawId === 'string' ? rawId.trim() : rawId;
    const idRes = validateText(id, {
        fieldName: 'Application ID',
        min: 3,
        max: 50,
        required: true,
        allowRegex: /^[a-zA-Z0-9_\-]+$/
    });

    if (!idRes.isValid) {
        return badRequest(res, idRes.error);
    }
    if (req.params.id !== undefined) req.params.id = idRes.value;
    if (req.query.id !== undefined) req.query.id = idRes.value;
    next();
}

module.exports = {
    validateInternshipApplication,
    validateInternshipStatusUpdate,
    validateApplicationId
};
