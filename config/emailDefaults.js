// config/emailDefaults.js
// Default email templates and system method catalog for NITRA Email Config subsystem

const METHOD_CATALOG = {
    intern_approved: {
        key: 'intern_approved',
        label: 'Intern Application Approved',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an internship application is approved by Administrator.',
        placeholders: ['{{name}}', '{{applicationId}}', '{{password}}', '{{loginUrl}}'],
        requiredPlaceholders: ['{{applicationId}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            name: 'Ananya Sharma',
            applicationId: 'NITRA-INT-2026-042',
            password: 'nitraintern',
            loginUrl: '/internship.html'
        }
    },
    product_approved: {
        key: 'product_approved',
        label: 'Product Presentation Approved',
        recipient: 'Product contact email',
        description: 'Dispatched when a vendor product presentation proposal is approved.',
        placeholders: ['{{orgName}}', '{{productName}}', '{{contactPerson}}'],
        requiredPlaceholders: ['{{productName}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            orgName: 'CyberShield Technologies Ltd.',
            productName: 'SafeShield AI Endpoint Security',
            contactPerson: 'Vikram Seth'
        }
    },
    intern_assigned: {
        key: 'intern_assigned',
        label: 'Intern Assigned to Mentor',
        recipient: 'Assigned mentor email',
        description: 'Dispatched to the mentor when an approved intern is assigned to them.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{techInterest}}', '{{duration}}', '{{startDate}}', '{{endDate}}', '{{mentorName}}'],
        requiredPlaceholders: ['{{internName}}', '{{applicationId}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            internName: 'Ananya Sharma',
            applicationId: 'NITRA-INT-2026-042',
            techInterest: 'Artificial Intelligence & Machine Learning',
            duration: '6 Months',
            startDate: '2026-06-01',
            endDate: '2026-11-30',
            mentorName: 'Dr. Rajesh Nayak'
        }
    },
    intern_certificate: {
        key: 'intern_certificate',
        label: 'Certificate Ready',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an internship completion certificate is issued.',
        placeholders: ['{{name}}', '{{certificateNo}}', '{{domain}}', '{{duration}}'],
        requiredPlaceholders: ['{{certificateNo}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            name: 'Ananya Sharma',
            certificateNo: 'NIC/NITRA/2026/042',
            domain: 'Artificial Intelligence & Machine Learning',
            duration: '6 Months'
        }
    },
    intern_otp: {
        key: 'intern_otp',
        label: 'Password Reset OTP',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an intern requests a password reset one-time password.',
        placeholders: ['{{name}}', '{{otp}}', '{{expiryMinutes}}'],
        requiredPlaceholders: ['{{otp}}'],
        forbiddenPlaceholders: ['{{password}}', '{{loginUrl}}'],
        sampleData: {
            name: 'Ananya Sharma',
            otp: '482910',
            expiryMinutes: '15'
        }
    },
    internship_extended_intern: {
        key: 'internship_extended_intern',
        label: 'Internship Extended (to Intern)',
        recipient: 'Intern email',
        description: 'Dispatched to the intern when their internship tenure is extended.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{previousEndDate}}', '{{newEndDate}}', '{{duration}}', '{{reason}}', '{{mentorName}}', '{{techInterest}}', '{{division}}'],
        requiredPlaceholders: ['{{applicationId}}', '{{newEndDate}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            internName: 'Ananya Sharma',
            applicationId: 'NITRA-INT-2026-042',
            previousEndDate: '2026-11-30',
            prevEndDate: '2026-11-30',
            newEndDate: '2027-01-31',
            duration: '8 Months',
            newDuration: '8 Months',
            reason: 'Extended to complete Advanced LLM Module and State Pilot Integration',
            mentorName: 'Dr. Rajesh Nayak',
            techInterest: 'AI & Data Science',
            division: 'NITRA Training Division'
        }
    },
    internship_extended_mentor: {
        key: 'internship_extended_mentor',
        label: 'Internship Extended (to Mentor)',
        recipient: 'Assigned mentor email',
        description: 'Dispatched to the mentor when an intern assigned to them has their tenure extended.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{previousEndDate}}', '{{newEndDate}}', '{{duration}}', '{{reason}}', '{{mentorName}}', '{{techInterest}}', '{{division}}'],
        requiredPlaceholders: ['{{applicationId}}', '{{newEndDate}}'],
        forbiddenPlaceholders: [],
        sampleData: {
            internName: 'Ananya Sharma',
            applicationId: 'NITRA-INT-2026-042',
            previousEndDate: '2026-11-30',
            prevEndDate: '2026-11-30',
            newEndDate: '2027-01-31',
            duration: '8 Months',
            newDuration: '8 Months',
            reason: 'Extended to complete Advanced LLM Module and State Pilot Integration',
            mentorName: 'Dr. Rajesh Nayak',
            techInterest: 'AI & Data Science',
            division: 'NITRA Training Division'
        }
    }
};

const DEFAULT_TEMPLATES = [
    {
        name: 'Default: Intern Application Approved',
        subject: 'NITRA Internship — Your Application Has Been Approved',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #0284c7;">Congratulations, {{name}}!</h2>
    <p>We are pleased to inform you that your internship application has been <strong>Approved</strong> at the National Informatics Centre (NIC) Odisha State Centre / NITRA Division.</p>
    
    <div style="background: #f8fafc; padding: 15px; border-left: 4px solid #0284c7; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Application ID (Login Username):</strong> <code style="font-size: 14px; color: #0f172a;">{{applicationId}}</code></p>
        <p style="margin: 5px 0;"><strong>Temporary Password:</strong> <code style="font-size: 14px; color: #0f172a;">{{password}}</code></p>
        <p style="margin: 5px 0;"><strong>Portal Login URL:</strong> <a href="{{loginUrl}}">{{loginUrl}}</a></p>
    </div>

    <p style="color: #e11d48;"><strong>Security Notice:</strong> Please log in using the credentials above and change your password immediately upon your first login.</p>
    <p>Welcome aboard!</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Training Division · National Informatics Centre, Odisha State Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Product Presentation Approved',
        subject: 'NITRA — Product Presentation Approved',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #059669;">Product Presentation Approved</h2>
    <p>Dear {{contactPerson}},</p>
    <p>We are pleased to inform you that your proposed product demonstration for <strong>{{productName}}</strong> on behalf of <strong>{{orgName}}</strong> has been approved by the NITRA Committee.</p>
    <p>Our designated coordinator will reach out to you with the schedule details, venue/meeting link, and presentation protocol.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Division · National Informatics Centre, Odisha</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Intern Assigned to Mentor',
        subject: 'NITRA — New Intern Assigned to You',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #4f46e5;">New Intern Assignment</h2>
    <p>Hello,</p>
    <p>A new candidate has been assigned to your profile for project mentorship at NITRA / NIC:</p>
    
    <div style="background: #f8fafc; padding: 15px; border-left: 4px solid #4f46e5; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Intern Name:</strong> {{internName}}</p>
        <p style="margin: 5px 0;"><strong>Application ID:</strong> {{applicationId}}</p>
        <p style="margin: 5px 0;"><strong>Domain / Tech Interest:</strong> {{techInterest}}</p>
        <p style="margin: 5px 0;"><strong>Tenure:</strong> {{duration}} ({{startDate}} to {{endDate}})</p>
    </div>

    <p>Please log in to the <a href="/#admin?tab=assigned_interns">Assigned Interns Dashboard</a> to review their profile, assign project modules, and manage their attendance and evaluations.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Mentorship Coordination · NIC Odisha State Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Certificate Ready',
        subject: 'NITRA Internship — Certificate Ready for Collection',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #0284c7;">Internship Certificate Issued</h2>
    <p>Dear {{name}},</p>
    <p>Congratulations on the successful completion of your internship tenure at NITRA / National Informatics Centre!</p>
    
    <div style="background: #f0fdf4; padding: 15px; border-left: 4px solid #16a34a; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Certificate Number:</strong> <code style="font-size: 15px; color: #15803d; font-weight: bold;">{{certificateNo}}</code></p>
        <p style="margin: 5px 0;"><strong>Domain:</strong> {{domain}}</p>
        <p style="margin: 5px 0;"><strong>Duration:</strong> {{duration}}</p>
    </div>

    <p>Your official signed completion certificate is ready. You may verify and collect your certificate credentials, or present the Certificate Number above for online verification on the public verification portal.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Certification Division · National Informatics Centre, Odisha State Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Password Reset OTP',
        subject: 'NITRA — Password Reset OTP',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #dc2626;">Password Reset Request</h2>
    <p>Hello {{name}},</p>
    <p>You have requested a one-time password (OTP) to reset your NITRA intern account password.</p>
    
    <div style="text-align: center; margin: 25px 0;">
        <div style="display: inline-block; background: #fee2e2; border: 2px dashed #dc2626; padding: 12px 30px; border-radius: 8px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #991b1b; font-family: monospace;">
            {{otp}}
        </div>
    </div>

    <p style="color: #64748b; font-size: 13px;">This OTP is valid for <strong>{{expiryMinutes}} minutes</strong>. If you did not request this password reset, please ignore this email. Never share your OTP with anyone.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Security Subsystem · National Informatics Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Internship Extended (to Intern)',
        subject: 'NITRA Internship — Schedule Extended for {{internName}} ({{applicationId}})',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #0284c7;">Internship Schedule Extended</h2>
    <p>The internship tenure for <strong>{{internName}}</strong> (Application ID: <code>{{applicationId}}</code>) has been officially extended.</p>
    
    <div style="background: #f8fafc; padding: 15px; border-left: 4px solid #0284c7; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Previous End Date:</strong> {{previousEndDate}}</p>
        <p style="margin: 5px 0;"><strong>New Extended End Date:</strong> <span style="color: #16a34a; font-weight: bold;">{{newEndDate}}</span></p>
        <p style="margin: 5px 0;"><strong>Updated Duration:</strong> {{duration}}</p>
        <p style="margin: 5px 0;"><strong>Reason / Remarks:</strong> {{reason}}</p>
        <p style="margin: 5px 0;"><strong>Assigned Mentor:</strong> {{mentorName}}</p>
        <p style="margin: 5px 0;"><strong>Division / Project:</strong> {{division}}</p>
    </div>

    <p>Both the intern and project mentor records have been updated in the portal.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Training Division · National Informatics Centre, Odisha State Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    },
    {
        name: 'Default: Internship Extended (to Mentor)',
        subject: 'NITRA Internship — Schedule Extended for {{internName}} ({{applicationId}})',
        body: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
    <h2 style="color: #0284c7;">Internship Schedule Extended</h2>
    <p>The internship tenure for <strong>{{internName}}</strong> (Application ID: <code>{{applicationId}}</code>) under your project mentorship has been officially extended.</p>
    
    <div style="background: #f8fafc; padding: 15px; border-left: 4px solid #0284c7; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Previous End Date:</strong> {{previousEndDate}}</p>
        <p style="margin: 5px 0;"><strong>New Extended End Date:</strong> <span style="color: #16a34a; font-weight: bold;">{{newEndDate}}</span></p>
        <p style="margin: 5px 0;"><strong>Updated Duration:</strong> {{duration}}</p>
        <p style="margin: 5px 0;"><strong>Reason / Remarks:</strong> {{reason}}</p>
        <p style="margin: 5px 0;"><strong>Assigned Mentor:</strong> {{mentorName}}</p>
        <p style="margin: 5px 0;"><strong>Division / Project:</strong> {{division}}</p>
    </div>

    <p>Please update your mentorship milestones and evaluation schedule accordingly in the portal.</p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">
    <p style="font-size: 12px; color: #64748b;">NITRA Mentorship Coordination · National Informatics Centre, Odisha State Centre</p>
</div>`,
        cc: '',
        bcc: '',
        set_as: null,
        is_default: 1
    }
];

module.exports = {
    METHOD_CATALOG,
    DEFAULT_TEMPLATES
};

