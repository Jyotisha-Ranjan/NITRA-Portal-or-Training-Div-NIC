# NITRA Portal

A full-stack web portal for the Training Division of NIC Odisha. It manages internship applications and intern workflows, training programmes and events, registrations, venues and proposals, attendance and leave, and email notifications, with role-based admin and mentor dashboards.

Deployed on NIC Odisha servers.

## Tech Stack

- **Backend:** Node.js, Express
- **Database:** SQLite (WAL mode) via `sqlite3`
- **Frontend:** Single Page Application in vanilla JavaScript with hash routing, Bootstrap 5.3, Font Awesome 6
- **Auth and security:** JWT cookie sessions with revocation, PBKDF2 password hashing, role-based route protection, rate limiting, security headers, input validation and sanitisation, CAPTCHA
- **Uploads:** Multer with file validation
- **Email:** SMTP notifications with editable email templates

## Features

- Internship application form with cascading State and District dropdowns (all 36 States/UTs and 790 districts)
- Intern dashboard, mentor review queue, attendance and leave tracking
- Training, workshop and event management with registration forms
- Venue and proposal workflows
- Admin panel for master data, users, settings, popups and email templates
- Livestream and feedback modules
- Server health metrics and an automated backend test suite
- Light and dark theme

## Project Structure

```
server.js          Express entry point
config/            App configuration, environment, seed scripts
controllers/       Request handlers
routes/            API routes (mounted at /api)
services/          Business logic
middleware/        Auth, validation, rate limiting, uploads, security
models/            Database schema and seed data
utils/             Crypto, JWT, CAPTCHA, sanitising, ID generation
js/ css/ assets/   Frontend SPA
public/data/       Static datasets (India states and districts)
tests/             Automated test suite
```

## Getting Started

Requires Node.js 18 or later.

```bash
git clone https://github.com/Jyotisha-Ranjan/NITRA-Portal-or-Training-Div-NIC.git
cd NITRA-Portal-or-Training-Div-NIC
npm install
npm start
```

The server runs on port 5000 by default. The SQLite database is created and seeded automatically on first start.

### Environment Variables

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` or `production` |
| `PORT` | Server port (default 5000) |
| `JWT_SECRET` | Required in production, minimum 32 characters |
| `DB_PATH` | Custom SQLite file path |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins |
| `TRUST_PROXY` | Set `true` behind a reverse proxy |
| `SMTP_SERVER`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` | Outgoing email |

### Tests

```bash
npm test
```

## Security Note

The default accounts and passwords created by the seed data are for local development only. Change them immediately in any real deployment. The database, uploads and environment files are excluded from this repository.

## Author and Acknowledgements

Extended, hardened and deployed by **Jyotisha Ranjan Dash** during an internship at NIC Odisha.

The initial version of the portal was started by fellow interns **Subrat Sahoo** and **Shubham Acharya**. Thanks to them for the foundation this work built on.

## Disclaimer

Built for the NIC Odisha Training Division. NIC branding and assets belong to their respective owners.
