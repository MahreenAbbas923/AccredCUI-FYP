# AccredCUI – Automated Test Suite

All automated tests live in this folder. They do **not** change any application code, and they never touch the
application's database (`accredcui_db`): every run uses the separate Neon PostgreSQL database `accredcui_test`.
A built-in safety guard stops the run unless the database name ends in `_test` and differs from the one in
`backend/.env`.

## Which tool runs which tests

| Testing type | Test IDs | Tool | Folder |
|---|---|---|---|
| Unit testing | ATC-01 – ATC-10, ATC-51 – ATC-57 | Playwright Test (Node.js, no browser) | `playwright/unit/` |
| Functional and API testing | ATC-11 – ATC-24, ATC-41, 42, 45, 46, ATC-58 – ATC-107 | Cypress (`cy.request`) | `cypress/e2e/api/` |
| Business rules testing (decision tables) | ATC-25 – ATC-34 | Cypress (`cy.request`) | `cypress/e2e/business-rules/` |
| Integration testing | ATC-35 – ATC-37, ATC-43, 44, ATC-108 – ATC-110 | Playwright (API client) | `playwright/integration/` |
| UI end-to-end testing | ATC-38 – ATC-40 | Playwright (Google Chrome) | `playwright/e2e/` |
| UI testing of reports | ATC-47 – ATC-50 | Cypress (Google Chrome) | `cypress/e2e/ui/` |

The full list of test cases with their SRS requirements is in [`docs/TEST-CASES.md`](docs/TEST-CASES.md).

## Folder layout

```
tests/
├── playwright/
│   ├── unit/                  ATC-01 – ATC-10, ATC-51 – ATC-57
│   ├── integration/           ATC-35 – ATC-37, ATC-43, ATC-44, ATC-108 – ATC-110 (+ global-setup.js: rebuilds the test database)
│   ├── e2e/                   ATC-38 – ATC-40 (+ setup-data.js, helpers.js)
│   └── helpers/api.js         Starts the real API in the test process and signs users in
├── cypress/
│   ├── e2e/api/               ATC-11 – ATC-24, ATC-41, 42, 45, 46, ATC-58 – ATC-107
│   ├── e2e/business-rules/    ATC-25 – ATC-34
│   ├── e2e/ui/                ATC-47 – ATC-50
│   ├── support/               Commands (cy.api, cy.loginAs, cy.make, cy.db) and helpers
│   └── setup-data.js          Test data for the UI tests
├── helpers/fixtures.js        Test data builders (write to accredcui_test only)
├── setup/                     Safety guard, test-database preparation, network-tolerance.js (see below)
├── scripts/
│   ├── api-test-server.js     Test API for the Cypress API / business-rule tests (port 4200)
│   ├── run-cypress.js         Starts a private copy of the app, then runs the Cypress UI tests
│   └── prepare-e2e.js         Prepares the database for the Playwright UI tests
├── docs/                      TEST-CASES.md and the Chapter 5 report
├── playwright.unit.config.js
├── playwright.integration.config.js
├── playwright.e2e.config.js
├── cypress.api.config.js
├── cypress.ui.config.js
└── .env.example               Template for tests/.env (test database settings)
```

## Tools and environment

| Tool | Version | Purpose |
|---|---|---|
| Playwright Test | 1.65.2 | Unit tests (no browser), integration tests (API client), UI tests in Google Chrome |
| Cypress | 16.5.1 | API and decision-table tests (`cy.request`), UI tests of Reports & Analytics in Google Chrome |
| Node.js | 26 | Runtime |
| Neon PostgreSQL | 16.16 | Separate `accredcui_test` database in the team's Neon project |
| Prisma | 6.12.0 | Applies the project's migrations and seed data to the test database |

## One-time setup

1. In the Neon console, create an empty database named `accredcui_test` in the AccredCUI project
   (Databases -> New database, or in the SQL Editor: `CREATE DATABASE accredcui_test;`).
2. Copy `.env.example` to `.env` and put the Neon connection string of `accredcui_test` in `DATABASE_URL`
   (the same login as the app's `DATABASE_URL`, with the database name `accredcui_test`).
   `tests/.env` is git-ignored: never commit it.
3. Install the test tools: `npm install` (inside this `tests` folder).

## Running the tests

Run inside the `tests` folder, **one command at a time** (each run rebuilds the same test database):

| Command | Runs | Tool |
|---|---|---|
| `npm run test:unit` | ATC-01 – ATC-10, ATC-51 – ATC-57 | Playwright Test |
| `npm run test:api` | ATC-11 – ATC-24, ATC-41, 42, 45, 46, ATC-58 – ATC-107 | Cypress |
| `npm run test:business-rules` | ATC-25 – ATC-34 | Cypress |
| `npm run test:integration` | ATC-35 – ATC-37, ATC-43, 44, ATC-108 – ATC-110 | Playwright |
| `npm run test:e2e` | ATC-38 – ATC-40 in Chrome | Playwright |
| `npm run test:ui-reports` | ATC-47 – ATC-50 in Chrome | Cypress |
| `npm run test:all` | All of the above, one after the other | both |

To **watch** the tests run (for the demonstration):

| Command | Opens |
|---|---|
| `npm run open:cypress` | The Cypress app for the API and decision-table tests: click a spec to run it |
| `npm run open:cypress-ui` | The Cypress app for the Reports UI tests in Chrome |
| `npm run open:playwright` | Playwright's UI mode for the browser tests; press ▶ to run |
| `npm run report:playwright` | The HTML report of the last Playwright UI run |

Results and evidence are saved in `reports/`: `playwright-unit/`, `playwright-integration/` and `playwright-e2e/`
(HTML reports), `screenshots/` (Playwright) and `cypress/` (Cypress screenshots and downloaded PDF/Excel files).

Each run empties and rebuilds `accredcui_test` from the project's own migrations and seed script, so results are
repeatable. The set-up waits and retries while Neon wakes up; if a run still says "Can't reach database server", the
internet connection dropped: run it again.

The test database is in Singapore, so each query takes about 100 ms. The application's database transactions have
Prisma's default limit of 5 seconds, which larger transactions can pass over that distance. `setup/network-tolerance.js`
gives transactions 20 seconds **inside the test servers only**; the application's code is not changed.
The UI tests start their own copy of the app on ports 4100 (API) and 3100 (website), and the Cypress API tests use a
test API on port 4200, so the normal app on ports 3000/4000 keeps working.

## Kept as manual tests (and why)

- Successful file upload, preview and download: they would write to the project's shared file storage. The automated
  tests send only uploads the system must refuse (wrong type, empty, too large, locked folder), which never reach storage.
- Visual layout and the look of the exported PDF/Excel files: needs human judgement (the tests check the files are valid).
- Hourly reminder scans: time-based background jobs.
