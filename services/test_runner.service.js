// services/test_runner.service.js
// Automated test runner service - DEACTIVATED & ISOLATED
// Tests folder is isolated; automated test execution is disabled.

class TestRunnerService {
    constructor() {
        this.isRunning = false;
        this.suites = [];
    }

    async runSuite() {
        return {
            success: false,
            status: 403,
            error: 'Automated test suite execution has been permanently disabled and isolated.'
        };
    }

    async runAllTests() {
        return {
            success: false,
            status: 403,
            error: 'Automated test suite execution has been permanently disabled and isolated.'
        };
    }
}

module.exports = new TestRunnerService();
