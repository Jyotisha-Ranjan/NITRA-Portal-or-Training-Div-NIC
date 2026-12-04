// controllers/proposal.controller.js
// Event proposal workflow HTTP handlers

const proposalService = require('../services/proposal.service');
const { sendSuccess, sendError } = require('../utils/response.util');

class ProposalController {
    async create(req, res) {
        const result = await proposalService.createProposal(req.user, req.body);
        res.status(201).json(result);
    }

    async getMine(req, res) {
        const username = req.user ? req.user.username : null;
        if (!username) {
            return sendError(res, 'Proposer username not found in session', 400);
        }
        const proposals = await proposalService.getMyProposals(username);
        res.json(proposals);
    }

    async getById(req, res) {
        const proposal = await proposalService.getById(req.params.id, req.user);
        if (!proposal) {
            return sendError(res, 'Proposal not found', 404);
        }
        res.json(proposal);
    }

    async update(req, res) {
        const result = await proposalService.updateProposal(req.params.id, req.user, req.body);
        res.json(result);
    }

    async withdraw(req, res) {
        const result = await proposalService.withdrawProposal(req.params.id, req.user);
        res.json(result);
    }

    async getAll(req, res) {
        const proposals = await proposalService.getAll(req.query);
        res.json(proposals);
    }

    async getPendingCount(req, res) {
        const count = await proposalService.getPendingCount();
        res.json({ count });
    }

    async approve(req, res) {
        const remarks = (req.body && req.body.remarks) || '';
        const result = await proposalService.approveProposal(req.params.id, req.user, remarks);
        res.json(result);
    }

    async reject(req, res) {
        const remarks = (req.body && req.body.remarks) || '';
        const result = await proposalService.rejectProposal(req.params.id, req.user, remarks);
        res.json(result);
    }
}

module.exports = new ProposalController();

