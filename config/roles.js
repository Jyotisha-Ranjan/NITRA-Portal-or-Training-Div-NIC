// config/roles.js
// Centralized project roles constants and validation

const ROLES = Object.freeze({
    ADMIN: "admin",
    MENTOR: "mentor",
    NIC_OFFICER: "NIC Officer"
});

const VALID_ROLES = Object.freeze([
    ROLES.ADMIN,
    ROLES.MENTOR,
    ROLES.NIC_OFFICER
]);

function isValidRole(role) {
    return role === ROLES.ADMIN || role === ROLES.MENTOR || role === ROLES.NIC_OFFICER;
}

module.exports = {
    ROLES,
    VALID_ROLES,
    isValidRole
};

