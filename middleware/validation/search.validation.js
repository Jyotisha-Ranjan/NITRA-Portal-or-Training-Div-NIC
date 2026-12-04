// middleware/validation/search.validation.js
// Validation middleware for portal search queries to mitigate Reflected XSS & SQL wildcard injection

const { validateSearch, escapeSqlWildcards } = require('../../utils/validators');
const { badRequest } = require('../../utils/response.util');

/**
 * Validates search query input from query string or body
 * Covers: #global_search_input, #train_search
 */
function validateSearchQuery(req, res, next) {
    const rawQuery = req.query.q || req.query.query || req.body.query || '';

    const searchRes = validateSearch(rawQuery, 100);
    if (!searchRes.isValid) {
        return badRequest(res, searchRes.error);
    }

    // Attach safe sanitized and escaped query strings
    req.searchQuery = searchRes.value;
    req.sqlSafeSearchQuery = escapeSqlWildcards(searchRes.value);

    next();
}

module.exports = {
    validateSearchQuery
};
