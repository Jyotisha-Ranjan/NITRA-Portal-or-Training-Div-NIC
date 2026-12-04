// controllers/user.controller.js
// HTTP request handler for user management & access control

const userService = require('../services/user.service');
const { sendSuccess, sendError, badRequest } = require('../utils/response.util');

class UserController {
    async getUsers(req, res) {
        const users = await userService.getUsers();
        return res.status(200).json(users);
    }

    async getUser(req, res) {
        const { username } = req.params;
        const user = await userService.getUser(username);
        if (!user) {
            return sendError(res, 'User not found', 404);
        }
        return res.status(200).json(user);
    }

    async createUser(req, res) {
        const { name, emp_code, empCode, designation, role, email, password } = req.body || {};
        const code = emp_code || empCode;

        if (!name || !code) {
            return badRequest(res, 'Name and Employee Code are required.');
        }

        try {
            const result = await userService.createUser({
                name,
                emp_code: code,
                designation,
                role,
                email,
                password
            });
            if (result.inReview) return res.status(200).json(result);
            return res.status(201).json({ success: true, ...result.user });
        } catch (err) {
            return sendError(res, err.message, err.status || (err.message && err.message.includes('not found') ? 404 : 400));
        }
    }

    async updateUser(req, res) {
        const { username } = req.params;
        const { name, designation, role, emp_code, empCode, email, new_username, newUsername, username: bodyUsername } = req.body || {};
        const code = emp_code || empCode;
        const targetUsername = new_username || newUsername || bodyUsername;

        try {
            const result = await userService.updateUser(username, {
                new_username: targetUsername,
                name,
                designation,
                role,
                email,
                emp_code: code
            });
            return res.status(200).json({ success: true, ...result.user });
        } catch (err) {
            return sendError(res, err.message, err.status || (err.message && err.message.includes('not found') ? 404 : 400));
        }
    }

    async setUserPassword(req, res) {
        const { username } = req.params;
        const { newPassword, password } = req.body || {};
        const passToSet = newPassword || password;

        if (!passToSet || typeof passToSet !== 'string' || passToSet.trim().length === 0) {
            return badRequest(res, 'New password is required.');
        }

        try {
            const result = await userService.setUserPassword(username, passToSet.trim());
            return res.status(200).json({ success: true, ...result });
        } catch (err) {
            return sendError(res, err.message, err.status || (err.message && err.message.includes('not found') ? 404 : 400));
        }
    }

    async deleteUser(req, res) {
        const username = req.params.username || (req.body && req.body.username);

        if (!username) {
            return badRequest(res, 'Username or Employee Code is required.');
        }

        try {
            const result = await userService.deleteUser(username);
            return res.status(200).json({ success: true, ...result });
        } catch (err) {
            return sendError(res, err.message, err.status || (err.message && err.message.includes('not found') ? 404 : 400));
        }
    }
}

module.exports = new UserController();
