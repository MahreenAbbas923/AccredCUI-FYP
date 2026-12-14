# AccredCUI

Accreditation management platform for COMSATS University Islamabad (CUI).

## Tech stack

| Layer    | Technology                                          |
| -------- | --------------------------------------------------- |
| Frontend | Next.js 16, React 19, JavaScript, Tailwind CSS 3    |
| Backend  | Node.js, Express 4, JavaScript (ES modules)         |
| Database | PostgreSQL with Prisma ORM 6.12                     |

## Prerequisites

- Node.js 20.9 or later (developed on Node.js 24)
- Git
- Access to the project's PostgreSQL database (the team uses Neon) and Neon Object Storage bucket `accredcui-documents`

## Getting started (for team members)

### 1. Clone and configure

```bash
git clone https://github.com/MahreenAbbas923/AccredCUI.git
cd AccredCUI/backend
cp .env.example .env
```

Fill in `backend/.env`. Real credentials are **never** committed: get the Neon `DATABASE_URL` and the `AWS_*` storage keys privately from the project owner, and generate your own `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

| Variable | What to put |
| -------- | ----------- |
| `DATABASE_URL` | Neon connection string (shared) or a local PostgreSQL URL |
| `JWT_SECRET` | 32+ random characters (command above) |
| `SEED_ADMIN_*` | Only needed when seeding a new, empty database |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_BUCKET_NAME` | Neon Object Storage settings for course folder files |

### 2. Backend

Using the **shared Neon database** (already migrated and seeded):

```bash
cd backend
npm install
npx prisma migrate deploy   # applies only new migrations, never resets data
npx prisma generate
npm run dev                 # http://localhost:4000/api/health
```

Do **not** run `npm run prisma:migrate` (`prisma migrate dev`) or `npm run db:seed` against the shared database: `migrate dev` can offer to reset it.

Using your **own empty local database** instead:

```bash
npm install
npx prisma migrate deploy
npm run db:seed             # roles, permissions, CS department, programs, current semester, University Admin
npm run dev
```

On Windows, stop the backend before `npx prisma generate` (the Prisma engine file is locked while it runs).

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                 # http://localhost:3000
```

The frontend forwards `/api/*` to `BACKEND_URL` (default `http://localhost:4000`). Sign in with the account the project owner created for you; temporary passwords must be changed at first sign-in.

## Scripts

| Location | Script            | Purpose                              |
| -------- | ----------------- | ------------------------------------ |
| backend  | `dev`             | Start the API with auto-restart      |
| backend  | `start`           | Start the API                        |
| backend  | `prisma:generate` | Generate the Prisma client           |
| backend  | `prisma:migrate`  | Create and apply a migration         |
| backend  | `prisma:deploy`   | Apply migrations (production)        |
| backend  | `db:seed`         | Seed reference data and the admin    |
| frontend | `dev` / `build` / `start` | Next.js development and production |
| frontend | `lint`            | Run ESLint                           |

## Backend structure

```
backend/src
├── config/        Environment, Prisma, storage and module constants
├── routes/        Route definitions mounted under /api
├── controllers/   HTTP request and response handling
├── validators/    Request body validation
├── services/      Business logic and access rules
├── repositories/  Prisma data access
├── middleware/    Authentication, permissions, not-found and error handling
├── utils/         Shared helpers
├── app.js         Express app setup
└── server.js      Server entry point and scheduled reminders
```

## Database

`backend/prisma/schema.prisma` covers Module 1 (users, roles, permissions, role assignments, password resets, audit logs), Module 2 (CAC tasks and task updates), Module 4 (courses, program curricula, semester sections, allocations, focal person assignments) and Module 5 (course folders, documents, assessments, student samples, stored files, reminders). Business rules that Prisma cannot express (institutional email, role scope, single active role holders, credit hours, folder item limits, sample marks) are enforced by CHECK constraints and triggers in the initial migration.

## User & role management (Module 1)

- Sign in with institutional email, password and role (`/login`). Sessions are JWTs in an httpOnly cookie; bcrypt hashes passwords; 5 failed attempts lock an account for 15 minutes.
- No public registration. Accounts follow the SRS hierarchy: University Admin → Deans; Dean → Chairmen and CAC Heads; Chairman → HODs; Chairman/HOD → Coordinators and Focal Persons; CAC Head → CAC Members; Chairman, HOD, Coordinator and Focal Person → Faculty members.
- New accounts receive a temporary password (shown once to the creator, valid for 72 hours) that must be changed at first sign-in.
- Each role has its own dashboard and sidebar; permissions are stored in the database and editable by the University Admin (`/permissions`). Sensitive actions are written to `audit_logs` (`/audit-logs`).
- The frontend proxies `/api/*` to the backend (`BACKEND_URL`, default `http://localhost:4000`). Place the official logo at `frontend/public/cui-logo.png` to replace the CUI placeholder mark.

## CAC workflow (Module 2)

- CAC Head: `/cac/tasks` to assign, edit, remind, reopen and delete (not yet started) tasks; progress by member; export via the browser's PDF printing.
- CAC Member: `/cac/my-tasks` to view tasks and update status and progress (0–100% in 10% steps; a note is required when late; only the CAC Head reopens done tasks).
- Deadlines must be in the future and no later than the semester's CDF deadline (or semester end). Overdue = deadline passed and not done.
- Reminders: the API scans hourly and records a reminder for open tasks due within 2 days (at most once per 24 hours); members see them on their dashboard. Email delivery is not configured.
- Every assignment, edit, status change, reopen and reminder is kept in `cac_task_updates` and `audit_logs`.
- Reports: `/cac/reports` (University Admin, Dean, CAC Head) shows completion, on-time rate, overdue work, per-member, per-type and weekly progress.
- Tasks need courses: HODs and Coordinators maintain the department course catalog at `/courses`.

## Course folders (Module 5)

- A faculty member creates one folder per allocated section from **My Course Folders**; the deadline comes from the semester's folder deadline.
- Each folder holds the CDF, CLO document and course outline, four quizzes, four assignments, the midterm and the final, each with best, average and worst student samples (43 items). Completion is calculated from what is uploaded, and the folder can be submitted at 100%.
- Files (PDF, PNG or JPEG, up to 10 MB) go to the private `accredcui-documents` bucket; PostgreSQL stores only their metadata. Preview and download use signed URLs that expire after 5 minutes and are issued only after the folder access check.
- Dean, Chairman, HOD and Coordinator monitor folders in their scope; the Chairman and HOD can send an evidence request (once per 48 hours per folder). Focal persons see the folders of their assigned courses read-only. Folders that are incomplete within 3 days of the deadline get an automatic reminder every 48 hours.

## Reports and analytics (Module 7)

- **Reports & Analytics** (`/reports`) is available to the University Admin, Dean, Chairman, HOD and Coordinator through the `reports.view` permission. Every report is limited to the user's scope: the whole university, the Dean's faculty, the department, or the Coordinator's programs.
- Reports: academic quality overview (indicators, 4-semester trend, department and program comparison), course folder completion, faculty performance, course allocation, faculty workload and CAC task progress. Filters: semester, program, course, faculty member and status.
- Each report exports to PDF or Excel (`GET /api/reports/:report/export?format=pdf|xlsx`), generated on the server without extra packages and recorded in the audit log.
- CLO attainment, course evaluation, continuous improvement, curriculum similarity and CLO risk reports are listed as upcoming and connect when Modules 3, 6, 8, 9 and 10 are built; no placeholder data is shown.

## AI-assisted CLO/CDF preparation in CAC tasks (Module 3)

CLO and CDF preparation is part of the CAC task workflow; there is no separate module or role.

- **CAC Member:** opens an assigned task from **My Tasks** or the dashboard (*Prepare CLOs* or *Prepare CDF*).
  - *Write CLOs*, *Map CLOs to PLOs* and *Review CLO wording* tasks prepare the course's CLO set.
  - *Prepare CDF* tasks either revise the course's institutional CDF or, when the course has none, generate a new CDF from related institutional evidence.
- **The workspace** takes the course, credit hours and prerequisites from the task. The member chooses the program, the institutional CDF version, and optional requirements or modernization instructions. The member can then:
  - **Generate with AI** (the only action, with *Refine with AI*, that calls Gemini). Automatic refinement is off by default.
  - **Preview topic recommendations** (retrieval and curriculum graph only, no Gemini).
  - **Start manually**, blank or from the institutional CDF.
- **Results** appear as academic tables:
  - course information and prerequisites, objectives and contents
  - units with teaching hours
  - theory and lab CLOs with Bloom domain and level, unit and GA/SO mappings
  - assessment mapping, references and proposed additions
  - tabs for academic validation (39 rules), evidence and explanation, comparison with the original CDF, and review and history

  Editing and **Validate** use no Gemini quota.
- **Review:** the member submits a validated draft with no errors. The **CAC Head** opens the task from **CAC Tasks → CLOs/CDF**, then returns it for correction or approves it, acknowledging warnings.
  - Nothing is approved automatically.
  - Approved versions are kept when a new revision starts.
  - Each step is added to the task history and `audit_logs`.
- **Permissions** reuse the existing CAC permissions:
  - `cac_tasks.update_own` with task ownership: prepare
  - `cac_tasks.manage`: review
  - `cac_tasks.view`: read-only
- **Database:** migration `20261215090000_clo_cdf_management` adds `cdf_documents`, `cdf_versions` and `cdf_review_comments`. It changes no existing table. Apply it with `npx prisma migrate deploy`.

### Running the three services

```powershell
# 1. AI service (ai-service, Python venv)
cd ai-service
.\.venv\Scripts\Activate.ps1
pip install -r requirements-api.txt          # fastapi + uvicorn (once)
uvicorn api.app:app --host 127.0.0.1 --port 8001

# 2. Backend (backend/.env needs AI_SERVICE_URL=http://127.0.0.1:8001 and the same AI_SERVICE_KEY as ai-service/.env)
cd backend
npx prisma migrate deploy
npx prisma generate
npm run dev

# 3. Frontend
cd frontend
npm run dev
```

`AI_MOCK_PROVIDER=1` (with `AI_ENVIRONMENT=development`) makes the AI service replay saved drafts instead of calling Gemini. It is for development and testing only, it is refused in production, and the interface labels it. Backend tests: `npm test` in `backend` (in-memory database, fake AI service, no Gemini).

## Performance

- Prisma uses the `relationJoins` preview feature, so each query loads its related records in one SQL statement instead of one per relation. After pulling changes to `schema.prisma`, stop the backend and run `npx prisma generate` in `backend` (no migration needed).
- Rarely changing data is cached in the backend process: faculty, department, program and role names (10 minutes), role permissions (60 seconds, cleared as soon as permissions are saved) and the current semester (30 seconds, cleared when semesters change). User status, role assignments and sessions are always read fresh.
- The frontend keeps the last response for each page in memory and shows it instantly on revisits while it fetches fresh data. Hovering over a sidebar link starts loading that page's data. The memory is cleared on sign-in, sign-out, role switch and session expiry.
- For demos and testing speed, run the frontend in production mode: `npm run build` then `npm start` in `frontend`. `npm run dev` compiles every page the first time it is opened and runs effects twice (React Strict Mode), so it is much slower.
- Start the backend with `PERF_LOG=1` (PowerShell: `$env:PERF_LOG=1; npm run dev`) to log each API request's total time, number of database queries and database time.
- `npm run perf:audit` (or `npm run perf:audit -- HOD`) in `backend` measures the Neon round trip, the auth lookup, the dashboard and reports against the real database. It only reads data.
- The database is in Neon's Singapore region and suspends after a few idle minutes, so the first request after a pause can take a second or two while it wakes up.

## Environment variables

See `backend/.env.example`. `DATABASE_URL`, `JWT_SECRET` and the Neon Object Storage settings (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_BUCKET_NAME`) are required; `NODE_ENV`, `PORT`, `CORS_ORIGIN` and `SESSION_HOURS` have defaults. The frontend optionally reads `BACKEND_URL`.
