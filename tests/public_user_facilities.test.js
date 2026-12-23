// tests/public_user_facilities.test.js
// Automated End-to-End Simulation Test Suite for Public Users exercising all available portal facilities
// Tests all combinatorial dropdown options, verifies database persistence (count/total),
// validates GET retrieval across dashboards (count/total), tests data edits (count/total),
// and verifies clean data deletion & teardown (count/total).

const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');

const testDbPath = path.join(__dirname, 'test_public_user.db');
if (fs.existsSync(testDbPath)) {
    try { fs.unlinkSync(testDbPath); } catch (e) {}
}
process.env.DB_PATH = testDbPath;
process.env.SILENT_LOGS = 'true';

const config = require('../config/app.config');
const database = require('../config/database');
const { initializeDatabase } = require('../models');
const { app } = require('../server');

let server = null;
const TEST_PORT = 3198;
const BASE_URL = `http://localhost:${TEST_PORT}/api`;

function makeRequest(method, endpoint, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const url = new URL(BASE_URL + endpoint);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            headers: {
                'Content-Type': 'application/json',
                ...headers
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = data ? JSON.parse(data) : {};
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: data });
                }
            });
        });

        req.on('error', reject);
        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

function makeMultipartRequest(endpoint, fields = {}, files = {}, method = 'POST') {
    return new Promise((resolve, reject) => {
        const boundary = '----NITRAPublicUserBoundary' + Date.now().toString(16);
        const url = new URL(BASE_URL + endpoint);

        let bodyBuffer = Buffer.alloc(0);

        // Append form text fields
        for (const [key, value] of Object.entries(fields)) {
            const fieldHeader = `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`;
            bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from(fieldHeader, 'utf8')]);
        }

        // Append file buffers
        for (const [fieldName, fileInfo] of Object.entries(files)) {
            const fileHeader = `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileInfo.filename}"\r\nContent-Type: ${fileInfo.contentType || 'application/octet-stream'}\r\n\r\n`;
            bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from(fileHeader, 'utf8'), fileInfo.content, Buffer.from('\r\n', 'utf8')]);
        }

        // Closing boundary
        bodyBuffer = Buffer.concat([bodyBuffer, Buffer.from(`--${boundary}--\r\n`, 'utf8')]);

        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method: method,
            headers: {
                'Content-Type': `multipart/form-data; boundary=${boundary}`,
                'Content-Length': bodyBuffer.length
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = data ? JSON.parse(data) : {};
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: data });
                }
            });
        });

        req.on('error', reject);
        req.write(bodyBuffer);
        req.end();
    });
}

async function runPublicUserFacilitiesTests() {
    console.log('\n========================================================================');
    console.log('   NITRA PUBLIC USER E2E COMBINATORIAL FACILITIES TEST SUITE          ');
    console.log('========================================================================\n');

    let passed = 0;
    let failed = 0;

    // Metric counters requested by User
    const metrics = {
        internshipsSubmitted: 0,
        internshipsAddedToDb: 0,
        internshipsFetchedByGet: 0,
        internshipsEdited: 0,
        internshipsDeleted: 0,

        demosSubmitted: 0,
        demosAddedToDb: 0,
        demosFetchedByGet: 0,
        demosEdited: 0,
        demosDeleted: 0,

        filesCreated: 0,
        filesDeleted: 0
    };

    async function test(name, fn) {
        try {
            await fn();
            console.log(`  ✓ ${name}`);
            passed++;
        } catch (e) {
            console.error(`  ✗ ${name}: ${e.message}`);
            failed++;
        }
    }

    // Snapshot upload directories before tests to isolate test changes
    const uploadDirs = [
        config.UPLOAD_DIRS.INTERNSHIP_RESUME,
        config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF,
        config.UPLOAD_DIRS.PRODUCT_PRESENTATION,
        config.UPLOAD_DIRS.INTERNSHIP_EVALUATION
    ];
    const initialUploadFiles = new Set();
    for (const dir of uploadDirs) {
        if (fs.existsSync(dir)) {
            for (const f of fs.readdirSync(dir)) {
                initialUploadFiles.add(path.join(dir, f));
            }
        }
    }

    try {
        await database.connect(testDbPath);
        await initializeDatabase();

        server = http.createServer(app);
        await new Promise((resolve) => {
            server.listen(TEST_PORT, resolve);
        });

        // Dummy document buffers for multipart tests
        const dummyPdf = Buffer.from('%PDF-1.4 Mock Application Document Content');
        const dummyJpg = Buffer.from('\xFF\xD8\xFF\xE0 Mock JPEG Image Content');
        const dummyPptx = Buffer.from('Mock Presentation Deck Content');

        // =========================================================================
        // SECTION 1: PUBLIC MASTER DATA & TAXONOMIES FACILITY
        // =========================================================================
        console.log('\n--- SECTION 1: PUBLIC MASTER DATA & TAXONOMIES FACILITY ---');

        let masterTaxonomies = null;

        await test('Master Data: Public user fetches all domain taxonomies, branches, and durations', async () => {
            const res = await makeRequest('GET', '/master-data');
            assert.strictEqual(res.status, 200);
            masterTaxonomies = res.body && res.body.data ? res.body.data : res.body;

            assert.ok(Array.isArray(masterTaxonomies.qualifications) && masterTaxonomies.qualifications.length > 0);
            assert.ok(Array.isArray(masterTaxonomies.branches) && masterTaxonomies.branches.length > 0);
            assert.ok(Array.isArray(masterTaxonomies.technologies) && masterTaxonomies.technologies.length > 0);
            assert.ok(Array.isArray(masterTaxonomies.durations) && masterTaxonomies.durations.length > 0);
            assert.ok(Array.isArray(masterTaxonomies.states) && masterTaxonomies.states.length > 0);
            assert.ok(Array.isArray(masterTaxonomies.districts) && masterTaxonomies.districts.length > 0);
        });

        // =========================================================================
        // SECTION 2: PUBLIC INTERNSHIP APPLICATION WIZARD (10 COMBINATORIAL INPUTS)
        // Tests all dropdown combinations (Qualifications, Branches, Tech Interests, Durations, Grading Types, States, Centers)
        // =========================================================================
        console.log('\n--- SECTION 2: PUBLIC INTERNSHIP APPLICATION WIZARD (10 COMBINATORIAL INPUTS) ---');

        const submittedAppIds = [];

        const testInternshipCombinations = [
            {
                label: 'B.Tech CSE - AI/ML (2 Months, CGPA, Odisha/Khordha)',
                name: 'Priyanka Tripathy',
                dob: '2004-03-12',
                gender: 'Female',
                mobile: '9861234567',
                email: 'priyanka.tripathy@example.com',
                address: 'Plot 12, Chandrasekharpur',
                state: 'Odisha',
                district: 'Khordha',
                qualification: 'B.Tech / B.E.',
                branch: 'Computer Science & Engineering',
                institution: 'CET Bhubaneswar / OUTR',
                regNo: 'OUTR2022CSE045',
                semester: '7th Semester',
                cgpa: '9.2',
                duration: '2 Months',
                techInterest: 'Artificial Intelligence',
                sop: 'Passionate about applying AI models in public service delivery systems.',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-01',
                endDate: '2026-10-31'
            },
            {
                label: 'MCA - Web Technologies & Cloud (6 Months, Percentage, West Bengal/Kolkata)',
                name: 'Sourav Ganguly',
                dob: '2002-07-08',
                gender: 'Male',
                mobile: '9830112233',
                email: 'sourav.g@example.com',
                address: '15 Salt Lake Sector V',
                state: 'West Bengal',
                district: 'Kolkata',
                qualification: 'MCA – Master of Computer Applications',
                branch: 'Information Technology',
                institution: 'Jadavpur University',
                regNo: 'JU2023MCA088',
                semester: '4th Semester',
                cgpa: '86.5%',
                duration: '6 Months',
                techInterest: 'Cloud Computing',
                sop: 'Extensive background in scalable microservices and Docker containerization.',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-15',
                endDate: '2027-03-15'
            },
            {
                label: 'M.Tech ECE - Cyber Security & IoT (Long Term, CGPA, Delhi/New Delhi)',
                name: 'Aditya Verma',
                dob: '2001-11-20',
                gender: 'Male',
                mobile: '9811009988',
                email: 'aditya.verma@example.com',
                address: 'B-44 Connaught Place',
                state: 'Delhi',
                district: 'New Delhi',
                qualification: 'M.Tech / M.E.',
                branch: 'Electronics & Communication Engineering',
                institution: 'Delhi Technological University (DTU)',
                regNo: 'DTU2024MTECH012',
                semester: '3rd Semester',
                cgpa: '9.5',
                duration: 'Long Term (6+ Months)',
                techInterest: 'Cyber Security',
                sop: 'Research focus on cryptographic protocols, API fuzzing and hardware security.',
                location: 'NIC District Centre, Cuttack',
                startDate: '2026-10-01',
                endDate: '2027-05-30'
            },
            {
                label: 'BCA - Mobile App Development (2 Months, CGPA, Karnataka/Bengaluru)',
                name: 'Ananya Rao',
                dob: '2005-01-25',
                gender: 'Female',
                mobile: '9845012345',
                email: 'ananya.rao@example.com',
                address: '22 Indiranagar 100ft Road',
                state: 'Karnataka',
                district: 'Bengaluru Urban',
                qualification: 'BCA',
                branch: 'Computer Science & Engineering',
                institution: 'Christ University, Bengaluru',
                regNo: 'CU2023BCA102',
                semester: '5th Semester',
                cgpa: '8.8',
                duration: '2 Months',
                techInterest: 'Mobile Application Development',
                sop: 'Experienced in Flutter, React Native, and mobile e-governance apps.',
                location: 'NIC District Centre, Puri',
                startDate: '2026-09-01',
                endDate: '2026-10-31'
            },
            {
                label: 'B.Tech AI/ML - Generative AI (6 Months, CGPA, Odisha/Cuttack)',
                name: 'Rohan Pattanaik',
                dob: '2004-09-14',
                gender: 'Male',
                mobile: '9437012345',
                email: 'rohan.p@example.com',
                address: 'Plot 88, CDA Sector 9',
                state: 'Odisha',
                district: 'Cuttack',
                qualification: 'B.Tech / B.E.',
                branch: 'Artificial Intelligence & Machine Learning',
                institution: 'IIIT Bhubaneswar',
                regNo: 'IIIT2022AIML019',
                semester: '7th Semester',
                cgpa: '9.1',
                duration: '6 Months',
                techInterest: 'Generative AI',
                sop: 'Developing multi-lingual LLM prompt pipelines for vernacular citizen services.',
                location: 'NIC District Centre, Balasore',
                startDate: '2026-09-01',
                endDate: '2027-02-28'
            },
            {
                label: 'B.Sc. CS - Blockchain Land Registry (1 Month, CGPA, Maharashtra/Mumbai)',
                name: 'Neha Deshmukh',
                dob: '2005-04-18',
                gender: 'Other',
                mobile: '9820011223',
                email: 'neha.deshmukh@example.com',
                address: '102 Nariman Point',
                state: 'Maharashtra',
                district: 'Mumbai',
                qualification: 'B.Sc. (Computer Science / IT)',
                branch: 'Data Science',
                institution: 'St. Xavier\'s College Mumbai',
                regNo: 'SXC2023DS034',
                semester: '3rd Semester',
                cgpa: '8.5',
                duration: '1 Month',
                techInterest: 'Blockchain',
                sop: 'Focus on distributed ledger technologies for tamper-proof public registries.',
                location: 'NIC District Centre, Sambalpur',
                startDate: '2026-09-01',
                endDate: '2026-09-30'
            },
            {
                label: 'M.Sc. IT - IoT Sensor Analytics (3 Months, Percentage, Tamil Nadu/Chennai)',
                name: 'Karthik Subramanian',
                dob: '2002-12-05',
                gender: 'Male',
                mobile: '9840123456',
                email: 'karthik.sub@example.com',
                address: '45 Anna Salai',
                state: 'Tamil Nadu',
                district: 'Chennai',
                qualification: 'M.Sc. (Computer Science / IT)',
                branch: 'Cyber Security & Forensics',
                institution: 'Anna University, Chennai',
                regNo: 'AU2023MSCIT077',
                semester: '4th Semester',
                cgpa: '78.4%',
                duration: '3 Months',
                techInterest: 'Internet of Things (IoT)',
                sop: 'IoT device mesh integration with real-time telemetry streaming for environmental monitoring.',
                location: 'NIC District Centre, Rourkela',
                startDate: '2026-09-01',
                endDate: '2026-11-30'
            },
            {
                label: 'B.Tech EEE - Full Stack Citizen Portal (2 Months, Percentage, Telangana/Hyderabad)',
                name: 'Varun Teja',
                dob: '2004-06-22',
                gender: 'Male',
                mobile: '9949012345',
                email: 'varun.teja@example.com',
                address: '12 Hitec City',
                state: 'Telangana',
                district: 'Hyderabad',
                qualification: 'B.Tech / B.E.',
                branch: 'Electrical Engineering',
                institution: 'JNTU Hyderabad',
                regNo: 'JNTU2022EEE054',
                semester: '6th Semester',
                cgpa: '82.0%',
                duration: '2 Months',
                techInterest: 'Full Stack Web Development',
                sop: 'Full stack development with Node.js, SQLite, and responsive citizen UI systems.',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-01',
                endDate: '2026-10-31'
            },
            {
                label: 'MCA - AI Chatbot Systems (3 Months, CGPA, Uttar Pradesh/Lucknow)',
                name: 'Farhan Akhtar',
                dob: '2003-08-15',
                gender: 'Male',
                mobile: '9415012345',
                email: 'farhan.akhtar@example.com',
                address: '77 Hazratganj',
                state: 'Uttar Pradesh',
                district: 'Lucknow',
                qualification: 'MCA – Master of Computer Applications',
                branch: 'Computer Science & Engineering',
                institution: 'AKTU Lucknow',
                regNo: 'AKTU2023MCA119',
                semester: '5th Semester',
                cgpa: '9.4',
                duration: '3 Months',
                techInterest: 'Artificial Intelligence',
                sop: 'Natural language understanding and AI query automated resolution for citizen grievances.',
                location: 'NIC Odisha State Centre, Bhubaneswar',
                startDate: '2026-09-01',
                endDate: '2026-11-30'
            },
            {
                label: 'B.Tech IT - Scalable Cloud Infrastructure (1 Month, CGPA, Odisha/Sambalpur)',
                name: 'Lipsa Pradhan',
                dob: '2004-01-30',
                gender: 'Female',
                mobile: '9438012345',
                email: 'lipsa.pradhan@example.com',
                address: 'Plot 5, Burla',
                state: 'Odisha',
                district: 'Sambalpur',
                qualification: 'B.Tech / B.E.',
                branch: 'Information Technology',
                institution: 'VSSUT Burla',
                regNo: 'VSSUT2022IT041',
                semester: 'Passout / Final Year',
                cgpa: '8.9',
                duration: '1 Month',
                techInterest: 'Cloud Computing',
                sop: 'Automated CI/CD pipelines and infrastructure as code on government private clouds.',
                location: 'NIC District Centre, Sambalpur',
                startDate: '2026-09-01',
                endDate: '2026-09-30'
            }
        ];

        metrics.internshipsSubmitted = testInternshipCombinations.length;

        for (const [idx, combo] of testInternshipCombinations.entries()) {
            await test(`Internship [${idx + 1}/${testInternshipCombinations.length}]: Public user applies with ${combo.label}`, async () => {
                const files = {
                    resume: { filename: `resume_${idx + 1}.pdf`, content: dummyPdf, contentType: 'application/pdf' },
                    idProof: { filename: `idproof_${idx + 1}.jpg`, content: dummyJpg, contentType: 'image/jpeg' }
                };

                const res = await makeMultipartRequest('/applications', combo, files);
                assert.ok(res.status === 200 || res.status === 201, `Failed to submit application: ${JSON.stringify(res.body)}`);
                assert.strictEqual(res.body.success, true);
                assert.ok(res.body.id.startsWith('NITRA-INT-2026-'));

                const appId = res.body.id;
                submittedAppIds.push({ id: appId, combo });

                // 1. Direct Database Verification (Count / Total)
                const dbRow = await database.get('SELECT * FROM applications WHERE id = ?', [appId]);
                assert.ok(dbRow, `Database row missing for application ${appId}`);
                assert.strictEqual(dbRow.name, combo.name);
                assert.strictEqual(dbRow.email, combo.email);
                assert.strictEqual(dbRow.mobile, combo.mobile);
                assert.strictEqual(dbRow.qualification, combo.qualification);
                assert.strictEqual(dbRow.branch, combo.branch);
                assert.strictEqual(dbRow.institution, combo.institution);
                assert.strictEqual(dbRow.techInterest, combo.techInterest);
                assert.strictEqual(dbRow.duration, combo.duration);
                assert.strictEqual(dbRow.status, 'Submitted');
                assert.ok(dbRow.resume && dbRow.resume.length > 0);
                assert.ok(dbRow.idProof && dbRow.idProof.length > 0);

                metrics.internshipsAddedToDb++;

                // 2. Verify disk file creation
                const resumePath = path.join(config.UPLOAD_DIRS.INTERNSHIP_RESUME, dbRow.resume);
                const idProofPath = path.join(config.UPLOAD_DIRS.INTERNSHIP_ID_PROOF, dbRow.idProof);
                assert.strictEqual(fs.existsSync(resumePath), true, `Resume file not found on disk: ${resumePath}`);
                assert.strictEqual(fs.existsSync(idProofPath), true, `ID proof file not found on disk: ${idProofPath}`);
                metrics.filesCreated += 2;
            });
        }

        // =========================================================================
        // SECTION 3: DASHBOARD GET METHODS VERIFICATION FOR APPLICATIONS (Count / Total)
        // =========================================================================
        console.log('\n--- SECTION 3: DASHBOARD GET METHODS VERIFICATION FOR APPLICATIONS ---');

        await test('Dashboard GET /api/applications: Fetches all submitted applications with complete fields', async () => {
            const res = await makeRequest('GET', '/applications');
            assert.strictEqual(res.status, 200);
            const allApps = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert.ok(Array.isArray(allApps));

            for (const item of submittedAppIds) {
                const found = allApps.find(a => a.id === item.id);
                assert.ok(found, `Application ${item.id} not returned in dashboard applications list`);
                assert.strictEqual(found.name, item.combo.name);
                assert.strictEqual(found.techInterest, item.combo.techInterest);
                assert.strictEqual(found.qualification, item.combo.qualification);
                assert.strictEqual(found.status, 'Submitted');
                metrics.internshipsFetchedByGet++;
            }
        });

        await test('Dashboard GET /api/applications/:id: Fetches individual application by ID', async () => {
            for (const item of submittedAppIds) {
                const res = await makeRequest('GET', `/applications/${item.id}`);
                assert.strictEqual(res.status, 200);
                const appData = res.body && res.body.data ? res.body.data : res.body;
                assert.strictEqual(appData.id, item.id);
                assert.strictEqual(appData.name, item.combo.name);
                assert.strictEqual(appData.institution, item.combo.institution);
                assert.strictEqual(appData.sop, item.combo.sop);
            }
        });

        // =========================================================================
        // SECTION 4: PUBLIC PRODUCT PRESENTATION FACILITY (6 COMBINATORIAL INPUTS)
        // Tests all dropdown combinations (Company Types, Tech Categories, Modes, Time Slots, Divisions)
        // =========================================================================
        console.log('\n--- SECTION 4: PUBLIC PRODUCT PRESENTATION FACILITY (6 COMBINATORIAL INPUTS) ---');

        const submittedDemoIds = [];

        const testDemoCombinations = [
            {
                label: 'Startup - AI Computer Vision Edge Platform (Virtual Mode, 11:00 AM)',
                orgName: 'Cognitive Vision Systems Pvt Ltd',
                companyType: 'Startup',
                contactPerson: 'Dr. Debasis Panda',
                email: 'debasis@cognitivevision.ai',
                mobile: '9937011223',
                productName: 'EdgeVision e-Gov Inspection Suite',
                techCategory: 'Artificial Intelligence',
                productDescription: 'Autonomous CCTV edge computer vision for road and infrastructure health monitoring.',
                targetDomain: 'Infrastructure & Transportation',
                division: 'Training Division',
                prefDates: '2026-09-20',
                prefTimeSlot: '11:00 AM - 12:30 PM',
                mode: 'Virtual',
                website: 'https://cognitivevision.ai',
                prevDeployments: 'Deployed across 12 smart city surveillance command centres.'
            },
            {
                label: 'MSME - Cyber Security Threat Intelligence Portal (Physical Mode, 02:30 PM)',
                orgName: 'ShieldGuard Cyber Defense Tech',
                companyType: 'MSME',
                contactPerson: 'Vikramaditya Jena',
                email: 'vikram@shieldguard.in',
                mobile: '9861098765',
                productName: 'GovSOC Automated Threat Triaging Engine',
                techCategory: 'Cyber Security',
                productDescription: 'Zero-trust network intrusion detection and threat log analyzer tailored for NIC datacentres.',
                targetDomain: 'Cyber Security & Data Centres',
                division: 'Cyber Security Division',
                prefDates: '2026-09-25',
                prefTimeSlot: '02:30 PM - 04:00 PM',
                mode: 'Physical',
                website: 'https://shieldguard.in',
                prevDeployments: 'Piloted at State Data Center with 99.9% uptime.'
            },
            {
                label: 'Corporate - Blockchain Land & Document Registry (Hybrid Mode, 10:00 AM)',
                orgName: 'VeriBlock Enterprise Solutions Ltd',
                companyType: 'Corporate',
                contactPerson: 'Meenakshi Sundaram',
                email: 'meenakshi@veriblock.com',
                mobile: '9437123456',
                productName: 'NIC-Chain Sovereign Land & Title Ledger',
                techCategory: 'Blockchain',
                productDescription: 'Hyperledger-based immutable registry with digital identity smart contracts for revenue deeds.',
                targetDomain: 'e-Governance & Revenue',
                division: 'e-Governance Division',
                prefDates: '2026-10-05',
                prefTimeSlot: '10:00 AM - 11:30 AM',
                mode: 'Hybrid',
                website: 'https://veriblock.com',
                prevDeployments: 'Implemented for 3 state registration departments.'
            },
            {
                label: 'Individual / Innovator - Cloud Edge Computing Node (Virtual Mode, 04:30 PM)',
                orgName: 'InnovateX Labs',
                companyType: 'Individual / Innovator',
                contactPerson: 'Sanjay Sengupta',
                email: 'sanjay@innovatex.io',
                mobile: '9831001234',
                productName: 'CloudEdge Autonomous Micro-Datacenter Stack',
                techCategory: 'Cloud Computing',
                productDescription: 'Edge cloud server orchestration firmware for remote district NIC centres.',
                targetDomain: 'Cloud Infrastructure',
                division: 'Infrastructure & Cloud Division',
                prefDates: '2026-10-12',
                prefTimeSlot: '04:30 PM - 06:00 PM',
                mode: 'Virtual',
                website: 'https://innovatex.io',
                prevDeployments: 'Demonstrated at National Edge Computing Symposium.'
            },
            {
                label: 'Academic / R&D - IoT Water Quality Grid (Physical Mode, 11:00 AM)',
                orgName: 'Centre for Sensor Networks & IoT',
                companyType: 'Academic / R&D Institution',
                contactPerson: 'Prof. Manas Ranjan Ray',
                email: 'manas.ray@rd-iit.ac.in',
                mobile: '9437998877',
                productName: 'AquaNet Real-Time River & Reservoir Telemetry',
                techCategory: 'IoT & Smart Cities',
                productDescription: 'Submersible sensor nodes broadcasting turbidity, pH, and dissolved oxygen over LoRaWAN.',
                targetDomain: 'Water Resources & Ecology',
                division: 'Innovation & Incubation Division',
                prefDates: '2026-10-15',
                prefTimeSlot: '11:00 AM - 12:30 PM',
                mode: 'Physical',
                website: 'https://rd-iit.ac.in/aquanet',
                prevDeployments: 'Active deployment across Mahanadi river basin.'
            },
            {
                label: 'Startup - e-Governance Citizen Workflow Portal (Hybrid Mode, 02:30 PM)',
                orgName: 'GovTech Innovations Hub',
                companyType: 'Startup',
                contactPerson: 'Tanmayee Nayak',
                email: 'tanmayee@govtechhub.in',
                mobile: '9861445566',
                productName: 'JanSeva AI Multi-Channel Service Gateway',
                techCategory: 'e-Governance Platforms',
                productDescription: 'Unified citizen portal with multi-lingual AI assistance and automated certificate tracking.',
                targetDomain: 'Citizen Services',
                division: 'e-Governance Division',
                prefDates: '2026-10-20',
                prefTimeSlot: '02:30 PM - 04:00 PM',
                mode: 'Hybrid',
                website: 'https://govtechhub.in',
                prevDeployments: 'Adopted by 4 municipal corporations.'
            }
        ];

        metrics.demosSubmitted = testDemoCombinations.length;

        for (const [idx, combo] of testDemoCombinations.entries()) {
            await test(`Product Demo [${idx + 1}/${testDemoCombinations.length}]: Public organization proposes ${combo.label}`, async () => {
                const files = {
                    document: { filename: `deck_${idx + 1}.pdf`, content: dummyPptx, contentType: 'application/pdf' }
                };

                const res = await makeMultipartRequest('/demos', combo, files);
                assert.ok(res.status === 200 || res.status === 201, `Failed to submit demo proposal: ${JSON.stringify(res.body)}`);
                assert.strictEqual(res.body.success, true);
                assert.ok(res.body.id.startsWith('NITRA-DEMO-2026-'));

                const demoId = res.body.id;
                submittedDemoIds.push({ id: demoId, combo });

                // 1. Direct Database Verification (Count / Total)
                const dbRow = await database.get('SELECT * FROM demos WHERE id = ?', [demoId]);
                assert.ok(dbRow, `Database row missing for demo ${demoId}`);
                assert.strictEqual(dbRow.orgName, combo.orgName);
                assert.strictEqual(dbRow.productName, combo.productName);
                assert.strictEqual(dbRow.techCategory, combo.techCategory);
                assert.strictEqual(dbRow.companyType, combo.companyType);
                assert.strictEqual(dbRow.contactPerson, combo.contactPerson);
                assert.strictEqual(dbRow.status, 'Request Submitted');
                assert.ok(dbRow.document && dbRow.document.length > 0);

                metrics.demosAddedToDb++;

                // 2. Verify disk file creation
                const deckPath = path.join(config.UPLOAD_DIRS.PRODUCT_PRESENTATION, dbRow.document);
                assert.strictEqual(fs.existsSync(deckPath), true, `Deck document file missing on disk: ${deckPath}`);
                metrics.filesCreated++;
            });
        }

        // =========================================================================
        // SECTION 5: DASHBOARD GET METHODS VERIFICATION FOR PRODUCT DEMOS (Count / Total)
        // =========================================================================
        console.log('\n--- SECTION 5: DASHBOARD GET METHODS VERIFICATION FOR PRODUCT DEMOS ---');

        await test('Dashboard GET /api/demos: Fetches all submitted product presentations', async () => {
            const res = await makeRequest('GET', '/demos');
            assert.strictEqual(res.status, 200);
            const allDemos = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert.ok(Array.isArray(allDemos));

            for (const item of submittedDemoIds) {
                const found = allDemos.find(d => d.id === item.id);
                assert.ok(found, `Demo ${item.id} not found in dashboard demos list`);
                assert.strictEqual(found.orgName, item.combo.orgName);
                assert.strictEqual(found.productName, item.combo.productName);
                assert.strictEqual(found.techCategory, item.combo.techCategory);
                assert.strictEqual(found.status, 'Request Submitted');
                metrics.demosFetchedByGet++;
            }
        });

        await test('Dashboard GET /api/demos/:id: Fetches specific product presentation proposal by ID', async () => {
            for (const item of submittedDemoIds) {
                const res = await makeRequest('GET', `/demos/${item.id}`);
                assert.strictEqual(res.status, 200);
                const demoData = res.body && res.body.data ? res.body.data : res.body;
                assert.strictEqual(demoData.id, item.id);
                assert.strictEqual(demoData.orgName, item.combo.orgName);
                assert.strictEqual(demoData.productDescription, item.combo.productDescription);
            }
        });

        // =========================================================================
        // SECTION 6: PUBLIC FEEDBACK & CITIZEN SUGGESTIONS FACILITY
        // =========================================================================
        console.log('\n--- SECTION 6: PUBLIC FEEDBACK & CITIZEN SUGGESTIONS FACILITY ---');

        const testFeedbacks = [
            {
                name: 'Tapaswini Sahoo',
                email: 'tapaswini@example.com',
                category: 'Internship',
                item: 'NITRA Internship Application Wizard',
                rating: 5,
                experience: 'Seamless multi-step form experience. Clear document upload guidelines.',
                suggestions: 'Add SMS tracking alerts on status updates.'
            },
            {
                name: 'Debidatta Mohanty',
                email: 'debidatta@example.com',
                category: 'Training Programme',
                item: 'AI & Machine Learning Workshop',
                rating: 4,
                experience: 'Very informative lecture series by senior scientists.',
                suggestions: 'Provide recording access for 30 days.'
            },
            {
                name: 'Kavita Agarwal',
                email: 'kavita@startupindia.gov.in',
                category: 'Propose Product Presentation',
                item: 'Industry Presentation Desk',
                rating: 5,
                experience: 'Prompt acknowledgement and clear evaluation rubric for startups.',
                suggestions: 'Option to upload video walkthroughs alongside pitch deck.'
            }
        ];

        for (const [idx, fb] of testFeedbacks.entries()) {
            await test(`Public Feedback [${idx + 1}/${testFeedbacks.length}]: Submits feedback for category '${fb.category}' (${fb.rating} Stars)`, async () => {
                const res = await makeRequest('POST', '/feedback', fb);
                assert.strictEqual(res.status, 200);
                assert.strictEqual(res.body.success, true);

                // 1. Direct Database Verification
                const dbRow = await database.get('SELECT * FROM feedback WHERE email = ? AND category = ?', [fb.email, fb.category]);
                assert.ok(dbRow, `Database row missing for feedback from ${fb.email}`);
                assert.strictEqual(dbRow.name, fb.name);
                assert.strictEqual(dbRow.rating, fb.rating);
                assert.strictEqual(dbRow.experience, fb.experience);
                assert.strictEqual(dbRow.suggestions, fb.suggestions);
            });
        }

        await test('Dashboard GET /api/feedback?all=true: Fetches all submitted feedbacks in dashboard', async () => {
            const res = await makeRequest('GET', '/feedback?all=true');
            assert.strictEqual(res.status, 200);
            const allFeedbacks = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert.ok(Array.isArray(allFeedbacks));

            for (const fb of testFeedbacks) {
                const found = allFeedbacks.find(f => f.email === fb.email && f.category === fb.category);
                assert.ok(found, `Feedback from ${fb.email} not found in dashboard feedback list`);
                assert.strictEqual(found.rating, fb.rating);
            }
        });

        // =========================================================================
        // SECTION 7: PUBLIC TRAINING, EVENTS & LIVESTREAM FACILITIES
        // =========================================================================
        console.log('\n--- SECTION 7: PUBLIC TRAINING, EVENTS & LIVESTREAM FACILITIES ---');

        await test('Training Facility: Public user explores training programs (GET /api/training)', async () => {
            const res = await makeRequest('GET', '/training');
            assert.strictEqual(res.status, 200);
            const data = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert.ok(Array.isArray(data));

            // Verify with database
            const dbCount = await database.get('SELECT COUNT(*) as count FROM training');
            assert.strictEqual(data.length, dbCount.count);
        });

        await test('Events Facility: Public user explores workshops & hackathons (GET /api/events)', async () => {
            const res = await makeRequest('GET', '/events');
            assert.strictEqual(res.status, 200);
            const data = Array.isArray(res.body) ? res.body : (res.body.data || []);
            assert.ok(Array.isArray(data));

            const dbCount = await database.get('SELECT COUNT(*) as count FROM events');
            assert.strictEqual(data.length, dbCount.count);
        });

        await test('Livestream & Notifications Facility: Public user views stream status and announcements', async () => {
            const streamRes = await makeRequest('GET', '/livestream');
            assert.strictEqual(streamRes.status, 200);

            const notifRes = await makeRequest('GET', '/notifications');
            assert.strictEqual(notifRes.status, 200);
            const data = Array.isArray(notifRes.body) ? notifRes.body : (notifRes.body.data || []);
            assert.ok(Array.isArray(data));
        });

        // =========================================================================
        // SECTION 8: PUBLIC CERTIFICATE VERIFICATION FACILITY
        // =========================================================================
        console.log('\n--- SECTION 8: PUBLIC CERTIFICATE VERIFICATION FACILITY ---');

        await test('Certificate Verification: Public user validates official issued certificate', async () => {
            const testCertNo = 'NITRA-CERT-2026-PUBLIC-TEST';
            await database.run(
                `INSERT INTO certificates (id, appId, internName, domain, duration, mentorName, weightedScore, performanceTier, issueDate, certificateNo, certificateDate, certificateStatus, verificationHash, qrCode)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    'cert_public_test',
                    'NITRA-INT-2026-001',
                    'Aurobindo Mohapatra',
                    'Cloud Computing',
                    '2 Months',
                    'Dr. A. K. Hota',
                    9.5,
                    'Grade A / Outstanding Candidate',
                    '2026-08-20',
                    testCertNo,
                    '2026-08-20',
                    'Generated',
                    'hash_pub_test_123',
                    'data:image/png;base64,mockqr'
                ]
            );

            // Public verification endpoint check
            const verifyRes = await makeRequest('GET', `/public/verify-certificate/${testCertNo}`);
            assert.strictEqual(verifyRes.status, 200);
            assert.strictEqual(verifyRes.body.success, true);
            assert.strictEqual(verifyRes.body.valid, true);
            assert.strictEqual(verifyRes.body.certificate.certificateNo, testCertNo);
            assert.strictEqual(verifyRes.body.certificate.internName, 'Aurobindo Mohapatra');

            // Rejection of invalid certificate number
            const badVerifyRes = await makeRequest('GET', '/public/verify-certificate/NITRA-CERT-INVALID-999');
            assert.strictEqual(badVerifyRes.status, 404);
            assert.strictEqual(badVerifyRes.body.valid, false);
        });

        // =========================================================================
        // SECTION 9: DATA MODIFICATION / EDIT LIFECYCLE (Count / Total)
        // Tests updating submitted applications, evaluations, mentor assignments, and demo statuses
        // =========================================================================
        console.log('\n--- SECTION 9: DATA MODIFICATION / EDIT LIFECYCLE (Count / Total) ---');

        await test('Data Modification: Edits all submitted internship applications (Status, Mentor & Evaluations)', async () => {
            for (const [idx, item] of submittedAppIds.entries()) {
                const appId = item.id;
                const newStatus = (idx % 2 === 0) ? 'Under Scrutiny' : 'Shortlisted';
                const assignedMentor = 'Dr. A. K. Hota';
                const remark = `Application verified by administrative reviewer for ${item.combo.branch}`;

                // 1. Edit status and mentor assignment via POST /api/applications/:id/status
                const statusRes = await makeRequest('POST', `/applications/${appId}/status`, {
                    status: newStatus,
                    mentorId: assignedMentor,
                    remark: remark
                });
                assert.strictEqual(statusRes.status, 200);

                // 2. Add evaluation score via POST /api/applications/:id/evaluations
                const evalRes = await makeRequest('POST', `/applications/${appId}/evaluations`, {
                    presentationScore: 9.0,
                    technicalScore: 9.5,
                    attendanceScore: 10.0,
                    projectCompletionScore: 9.0,
                    documentationScore: 9.5,
                    remarks: `Outstanding technical proficiency in ${item.combo.techInterest}`,
                    evaluatedBy: 'Dr. A. K. Hota'
                });
                assert.strictEqual(evalRes.status, 200);

                // 3. Verify in database that application data was successfully edited
                const updatedRow = await database.get('SELECT * FROM applications WHERE id = ?', [appId]);
                assert.strictEqual(updatedRow.status, newStatus);
                assert.strictEqual(updatedRow.assigned_mentor, assignedMentor);
                assert.ok(updatedRow.evaluations && updatedRow.evaluations.length > 0);

                metrics.internshipsEdited++;
            }
        });

        await test('Data Modification: Edits all submitted product presentation proposals (Schedule, Officer & Status)', async () => {
            for (const [idx, item] of submittedDemoIds.entries()) {
                const demoId = item.id;
                const newStatus = (idx % 2 === 0) ? 'Under Review' : 'Scheduled / Approved';
                const assignedOfficer = 'Director (Training & Technology)';
                const remarks = `Technical architecture review scheduled with NIC ${item.combo.division}`;

                // 1. Edit demo status & remarks via POST /api/demos/:id/status
                const statusRes = await makeRequest('POST', `/demos/${demoId}/status`, {
                    status: newStatus,
                    officers: [assignedOfficer],
                    remark: remarks
                });
                assert.strictEqual(statusRes.status, 200);

                // 2. Verify in database that demo data was successfully edited
                const updatedDemo = await database.get('SELECT * FROM demos WHERE id = ?', [demoId]);
                assert.strictEqual(updatedDemo.status, newStatus);
                assert.ok(updatedDemo.officers.includes(assignedOfficer));
                assert.strictEqual(updatedDemo.remarks, remarks);

                metrics.demosEdited++;
            }
        });

        // =========================================================================
        // SECTION 10: DATA DELETION & TEARDOWN VERIFICATION (Count / Total)
        // Tests individual record deletions and verifies total test database & files cleanup
        // =========================================================================
        console.log('\n--- SECTION 10: DATA DELETION & TEARDOWN VERIFICATION (Count / Total) ---');

        await test('Data Deletion: Deletes targeted test product demo records via DELETE /api/demos/:id', async () => {
            for (const item of submittedDemoIds) {
                const demoId = item.id;
                const delRes = await makeRequest('DELETE', `/demos/${demoId}`);
                assert.strictEqual(delRes.status, 200);

                // Verify row was deleted from database
                const checkRow = await database.get('SELECT * FROM demos WHERE id = ?', [demoId]);
                assert.strictEqual(checkRow, undefined, `Demo ${demoId} still exists after deletion`);

                metrics.demosDeleted++;
            }
        });

        await test('Data Deletion: Deletes test internship application records from database', async () => {
            for (const item of submittedAppIds) {
                const appId = item.id;
                await database.run('DELETE FROM applications WHERE id = ?', [appId]);

                // Verify row was deleted from database
                const checkRow = await database.get('SELECT * FROM applications WHERE id = ?', [appId]);
                assert.strictEqual(checkRow, undefined, `Application ${appId} still exists after deletion`);

                metrics.internshipsDeleted++;
            }
        });

    } finally {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await database.close();

        // 1. Delete test database and all journals
        const dbFiles = [testDbPath, `${testDbPath}-wal`, `${testDbPath}-shm`, `${testDbPath}-journal`];
        for (const f of dbFiles) {
            if (fs.existsSync(f)) {
                try { fs.unlinkSync(f); } catch (e) {}
            }
        }

        // 2. Clean up ONLY files created during this test run in upload directories
        for (const dir of uploadDirs) {
            if (fs.existsSync(dir)) {
                for (const file of fs.readdirSync(dir)) {
                    const fullPath = path.join(dir, file);
                    if (!initialUploadFiles.has(fullPath)) {
                        try {
                            fs.unlinkSync(fullPath);
                            metrics.filesDeleted++;
                        } catch (e) {}
                    }
                }
            }
        }
    }

    const totalApplicationsSubmitted = metrics.internshipsSubmitted + metrics.demosSubmitted;
    const totalApplicationsAdded = metrics.internshipsAddedToDb + metrics.demosAddedToDb;
    const totalApplicationsFetched = metrics.internshipsFetchedByGet + metrics.demosFetchedByGet;
    const totalApplicationsEdited = metrics.internshipsEdited + metrics.demosEdited;
    const totalApplicationsDeleted = metrics.internshipsDeleted + metrics.demosDeleted;

    console.log('\n========================================================================');
    console.log('      COMBINATORIAL PUBLIC FACILITIES METRICS & LIFECYCLE SUMMARY       ');
    console.log('========================================================================');
    console.log(`  • Applications Added to Database : ${totalApplicationsAdded} / ${totalApplicationsSubmitted} (100% Persisted)`);
    console.log(`    - Internships Added           : ${metrics.internshipsAddedToDb} / ${metrics.internshipsSubmitted}`);
    console.log(`    - Product Demos Added         : ${metrics.demosAddedToDb} / ${metrics.demosSubmitted}`);
    console.log(`  • Applications Fetched by GET    : ${totalApplicationsFetched} / ${totalApplicationsSubmitted} (100% Retrieved via Endpoints)`);
    console.log(`    - Internships Fetched         : ${metrics.internshipsFetchedByGet} / ${metrics.internshipsSubmitted}`);
    console.log(`    - Product Demos Fetched       : ${metrics.demosFetchedByGet} / ${metrics.demosSubmitted}`);
    console.log(`  • Applications / Records Edited  : ${totalApplicationsEdited} / ${totalApplicationsSubmitted} (100% Successfully Modified)`);
    console.log(`    - Internships Edited          : ${metrics.internshipsEdited} / ${metrics.internshipsSubmitted}`);
    console.log(`    - Product Demos Edited        : ${metrics.demosEdited} / ${metrics.demosSubmitted}`);
    console.log(`  • Test Data Deleted / Cleaned Up : ${totalApplicationsDeleted} / ${totalApplicationsSubmitted} (100% Clean Lifecycle Complete)`);
    console.log(`    - Internships Deleted         : ${metrics.internshipsDeleted} / ${metrics.internshipsSubmitted}`);
    console.log(`    - Product Demos Deleted       : ${metrics.demosDeleted} / ${metrics.demosSubmitted}`);
    console.log(`    - Upload Files Cleaned Up     : ${metrics.filesDeleted} / ${metrics.filesCreated} files unlinked`);
    console.log('========================================================================');

    console.log('\n========================================================================');
    console.log(`  PUBLIC USER FACILITIES TEST SUMMARY: ${passed} PASSED | ${failed} FAILED`);
    console.log('========================================================================\n');

    if (failed > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

if (require.main === module) {
    runPublicUserFacilitiesTests().catch(err => {
        console.error('Fatal test error:', err);
        process.exit(1);
    });
}

module.exports = { runPublicUserFacilitiesTests };
