// config/emailCatalog.js
// System email method catalog defining supported automated email triggers and placeholder rules.
// Contains NO sample or default data.

const METHOD_CATALOG = {
    intern_approved: {
        key: 'intern_approved',
        label: 'Intern Application Approved',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an internship application is approved by Administrator.',
        placeholders: ['{{name}}', '{{applicationId}}', '{{password}}', '{{loginUrl}}'],
        requiredPlaceholders: ['{{applicationId}}'],
        forbiddenPlaceholders: []
    },
    product_approved: {
        key: 'product_approved',
        label: 'Product Presentation Approved',
        recipient: 'Product contact email',
        description: 'Dispatched when a vendor product presentation proposal is approved.',
        placeholders: ['{{orgName}}', '{{productName}}', '{{contactPerson}}'],
        requiredPlaceholders: ['{{productName}}'],
        forbiddenPlaceholders: []
    },
    intern_assigned: {
        key: 'intern_assigned',
        label: 'Intern Assigned to Mentor',
        recipient: 'Assigned mentor email',
        description: 'Dispatched to the mentor when an approved intern is assigned to them.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{techInterest}}', '{{duration}}', '{{startDate}}', '{{endDate}}', '{{mentorName}}'],
        requiredPlaceholders: ['{{internName}}', '{{applicationId}}'],
        forbiddenPlaceholders: []
    },
    intern_certificate: {
        key: 'intern_certificate',
        label: 'Certificate Ready',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an internship completion certificate is issued.',
        placeholders: ['{{name}}', '{{certificateNo}}', '{{domain}}', '{{duration}}'],
        requiredPlaceholders: ['{{certificateNo}}'],
        forbiddenPlaceholders: []
    },
    intern_otp: {
        key: 'intern_otp',
        label: 'Password Reset OTP',
        recipient: 'Intern (applicant email)',
        description: 'Dispatched when an intern requests a password reset one-time password.',
        placeholders: ['{{name}}', '{{otp}}', '{{expiryMinutes}}'],
        requiredPlaceholders: ['{{otp}}'],
        forbiddenPlaceholders: ['{{password}}', '{{loginUrl}}']
    },
    internship_extended_intern: {
        key: 'internship_extended_intern',
        label: 'Internship Extended (to Intern)',
        recipient: 'Intern email',
        description: 'Dispatched to the intern when their internship tenure is extended.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{previousEndDate}}', '{{newEndDate}}', '{{duration}}', '{{reason}}', '{{mentorName}}', '{{techInterest}}', '{{division}}'],
        requiredPlaceholders: ['{{applicationId}}', '{{newEndDate}}'],
        forbiddenPlaceholders: []
    },
    internship_extended_mentor: {
        key: 'internship_extended_mentor',
        label: 'Internship Extended (to Mentor)',
        recipient: 'Assigned mentor email',
        description: 'Dispatched to the mentor when an intern assigned to them has their tenure extended.',
        placeholders: ['{{internName}}', '{{applicationId}}', '{{previousEndDate}}', '{{newEndDate}}', '{{duration}}', '{{reason}}', '{{mentorName}}', '{{techInterest}}', '{{division}}'],
        requiredPlaceholders: ['{{applicationId}}', '{{newEndDate}}'],
        forbiddenPlaceholders: []
    },
    staff_otp: {
        key: 'staff_otp',
        label: 'Staff Password Reset OTP',
        recipient: 'Staff member (registered email)',
        description: 'Dispatched when an administrator, mentor, or NIC officer requests a password reset OTP.',
        placeholders: ['{{name}}', '{{username}}', '{{otp}}', '{{expiryMinutes}}'],
        requiredPlaceholders: ['{{otp}}'],
        forbiddenPlaceholders: ['{{password}}']
    },
    password_changed: {
        key: 'password_changed',
        label: 'Password Changed Notification',
        recipient: 'Account owner email',
        description: 'Dispatched immediately when an account password is changed or reset.',
        placeholders: ['{{name}}', '{{username}}', '{{date}}'],
        requiredPlaceholders: ['{{username}}'],
        forbiddenPlaceholders: ['{{password}}', '{{otp}}']
    }
};

module.exports = {
    METHOD_CATALOG
};

