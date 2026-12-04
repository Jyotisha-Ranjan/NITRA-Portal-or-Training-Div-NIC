// routes/venue.routes.js
// Venue availability, schedule, and listing routes

const express = require('express');
const router = express.Router();
const venueController = require('../controllers/venue.controller');
const { asyncHandler } = require('../middleware/error.middleware');
const { generalLimiter } = require('../middleware/rateLimit.middleware');

router.get('/', asyncHandler(venueController.getVenues.bind(venueController)));
router.get('/availability', generalLimiter, asyncHandler(venueController.checkAvailability.bind(venueController)));
router.get('/schedule', asyncHandler(venueController.getSchedule.bind(venueController)));

module.exports = router;
