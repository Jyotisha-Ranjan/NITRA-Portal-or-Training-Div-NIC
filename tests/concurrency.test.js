// tests/concurrency.test.js
// Concurrency stress test for atomic sequential ID generation

const assert = require('assert');
const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_concurrency.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;
process.env.SILENT_LOGS = 'true';

const database = require('../config/database');
const { createSchema } = require('../models/schema');
const { generateAppId, generateTrainingId, generateEventId, generateDemoId } = require('../utils/idGenerator.util');

async function runConcurrencyTests() {
    console.log("========================================================================");
    console.log("   NITRA CONCURRENCY-SAFE ATOMIC ID GENERATOR STRESS TEST (50 BURSTS)  ");
    console.log("========================================================================");

    await database.connect();
    await createSchema(database);

    const BURST_COUNT = 50;

    // 1. Stress Test generateAppId under 50 simultaneous bursts
    console.log(`\n[Burst 1/4] Spawning ${BURST_COUNT} concurrent generateAppId() requests...`);
    const appPromises = Array.from({ length: BURST_COUNT }, () => generateAppId(database));
    const appIds = await Promise.all(appPromises);

    const uniqueAppIds = new Set(appIds);
    assert.strictEqual(appIds.length, BURST_COUNT, `Expected ${BURST_COUNT} IDs returned`);
    assert.strictEqual(uniqueAppIds.size, BURST_COUNT, `All ${BURST_COUNT} generated App IDs must be 100% unique`);
    
    // Verify monotonic sequential ordering
    const appNums = appIds.map(id => parseInt(id.split('-').pop(), 10)).sort((a, b) => a - b);
    for (let i = 0; i < BURST_COUNT; i++) {
        assert.strictEqual(appNums[i], i + 1, `Expected monotonic sequence index ${i + 1}`);
    }
    console.log(`  ✓ generateAppId: ${BURST_COUNT}/${BURST_COUNT} Unique Sequential IDs generated without collisions.`);

    // 2. Stress Test generateTrainingId under 50 simultaneous bursts
    console.log(`\n[Burst 2/4] Spawning ${BURST_COUNT} concurrent generateTrainingId() requests...`);
    const trainingPromises = Array.from({ length: BURST_COUNT }, () => generateTrainingId(database));
    const trainingIds = await Promise.all(trainingPromises);
    const uniqueTrainingIds = new Set(trainingIds);
    assert.strictEqual(uniqueTrainingIds.size, BURST_COUNT, `All ${BURST_COUNT} generated Training IDs must be 100% unique`);
    console.log(`  ✓ generateTrainingId: ${BURST_COUNT}/${BURST_COUNT} Unique Sequential IDs generated.`);

    // 3. Stress Test generateEventId under 50 simultaneous bursts
    console.log(`\n[Burst 3/4] Spawning ${BURST_COUNT} concurrent generateEventId() requests...`);
    const eventPromises = Array.from({ length: BURST_COUNT }, () => generateEventId(database));
    const eventIds = await Promise.all(eventPromises);
    const uniqueEventIds = new Set(eventIds);
    assert.strictEqual(uniqueEventIds.size, BURST_COUNT, `All ${BURST_COUNT} generated Event IDs must be 100% unique`);
    console.log(`  ✓ generateEventId: ${BURST_COUNT}/${BURST_COUNT} Unique Sequential IDs generated.`);

    // 4. Stress Test generateDemoId under 50 simultaneous bursts
    console.log(`\n[Burst 4/4] Spawning ${BURST_COUNT} concurrent generateDemoId() requests...`);
    const demoPromises = Array.from({ length: BURST_COUNT }, () => generateDemoId(database));
    const demoIds = await Promise.all(demoPromises);
    const uniqueDemoIds = new Set(demoIds);
    assert.strictEqual(uniqueDemoIds.size, BURST_COUNT, `All ${BURST_COUNT} generated Demo IDs must be 100% unique`);
    console.log(`  ✓ generateDemoId: ${BURST_COUNT}/${BURST_COUNT} Unique Sequential IDs generated.`);

    console.log("\n========================================================================");
    console.log(`  CONCURRENCY STRESS TESTS SUMMARY: 4/4 PASSED (200 IDs, 0 Collisions)   `);
    console.log("========================================================================\n");

    await database.close();
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}

if (require.main === module) {
    runConcurrencyTests().catch(err => {
        console.error("Concurrency test failed:", err);
        process.exit(1);
    });
}

module.exports = { runConcurrencyTests };
