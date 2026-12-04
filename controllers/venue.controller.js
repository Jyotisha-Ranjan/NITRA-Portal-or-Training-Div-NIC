// controllers/venue.controller.js
// Venue scheduler and conflict checking HTTP handlers

const venueService = require('../services/venue.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class VenueController {
    async getVenues(req, res) {
        const activeOnly = req.query.active !== 'false';
        const venues = await venueService.getVenues(activeOnly);
        const projected = (venues || []).map(v => ({
            id: v.id,
            name: v.name,
            capacity: v.capacity !== undefined ? v.capacity : null,
            isActive: (v.active !== false && v.isActive !== 0) ? 1 : 0
        }));
        res.json(projected);
    }

    async checkAvailability(req, res) {
        const { venue, date, startTime, endTime, excludeId, endDate } = req.query;
        if (!venue || !date) {
            return sendError(res, 'Venue and date are required query parameters', 400);
        }

        const result = await venueService.checkAvailability(venue, date, startTime, endTime, excludeId, endDate);
        res.json(result);
    }

    async getSchedule(req, res) {
        const { date, venue } = req.query;
        const bookings = await venueService.getSchedule(date, venue);
        res.json({ success: true, count: bookings.length, bookings });
    }
}

module.exports = new VenueController();

