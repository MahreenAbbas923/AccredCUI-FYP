# AccredCUI – Automated Test Cases (ATC-01 – ATC-110)

Every test case below exists in the code with the same ID at the start of its name, so a result in the
terminal, the Playwright/Cypress report and Chapter 5 of the report can all be matched by ID.

Requirement IDs come from the SRS (Chapter 2). FR numbers repeat across role sections, so each FR is written
with its mockup, for example **FR64.3 (M68)**. **SEC-x** are the security requirements (SRS 2.7.4).
**M7 FE-x** are the features of Module 7 (Accreditation Analytics and Reporting, SRS 1.7.7) and **M4 FE-x** of
Module 4 (Course Allocation, SRS 1.7.4), used where no screen-level FR exists.

Scenario types: **P** positive, **N** negative, **B** boundary, **E** exception / unauthorised.

## Summary

| Technique | Test cases | Count | Tool | Folder |
|---|---|---|---|---|
| Unit testing | ATC-01 – ATC-10, ATC-51 – ATC-57 | 17 | Playwright Test (no browser) | `playwright/unit/` |
| Functional and API testing | ATC-11 – ATC-24, ATC-41, ATC-42, ATC-45, ATC-46, ATC-58 – ATC-107 | 68 | Cypress | `cypress/e2e/api/` |
| Business rules (decision tables) | ATC-25 – ATC-34 | 10 | Cypress | `cypress/e2e/business-rules/` |
| Integration testing | ATC-35 – ATC-37, ATC-43, ATC-44, ATC-108 – ATC-110 | 8 | Playwright | `playwright/integration/` |
| UI testing: sign-in, allocation | ATC-38 – ATC-40 | 3 | Playwright (Chrome) | `playwright/e2e/` |
| UI testing: reports | ATC-47 – ATC-50 | 4 | Cypress (Chrome) | `cypress/e2e/ui/` |
| **Total** | | **110** | | |

## 1. Unit testing (Playwright Test, no browser)

| ID | Requirement | Test case | Type | Script |
|---|---|---|---|---|
| ATC-01 | FR2.3 (M2) | Accepts a valid password of exactly 12 characters | P, B | `playwright/unit/password-and-email-rules.spec.js` |
| ATC-02 | FR2.3 (M2) | Rejects a password of 11 characters | N, B | `playwright/unit/password-and-email-rules.spec.js` |
| ATC-03 | FR2.3 (M2) | Rejects passwords missing an uppercase letter, lowercase letter, number or symbol | N | `playwright/unit/password-and-email-rules.spec.js` |
| ATC-04 | FR1.1 (M1) | Accepts an institutional @comsats.edu.pk email | P | `playwright/unit/password-and-email-rules.spec.js` |
| ATC-05 | FR1.1 (M1) | Rejects non-institutional and wrongly formatted emails | N | `playwright/unit/password-and-email-rules.spec.js` |
| ATC-06 | FR72.3 (M81) | An empty folder is 0% complete with all 43 items missing | B | `playwright/unit/folder-progress.spec.js` |
| ATC-07 | FR72.3 (M81) | A full folder is 100%; one sample less drops it below 100%; a paper without its file counts as missing | P, B | `playwright/unit/folder-progress.spec.js` |
| ATC-08 | FR54.1 (M54) | An unfinished task past its deadline is overdue | P | `playwright/unit/task-overdue.spec.js` |
| ATC-09 | FR54.1 (M54) | A done task, or a task due today or later, is not overdue | B | `playwright/unit/task-overdue.spec.js` |
| ATC-10 | FR75.2 (M84) | Recognises PDF, PNG and JPEG content and rejects other content | P, N | `playwright/unit/file-type.spec.js` |
| ATC-51 | FR3.1 (M3), M4 FE-1 | Semester year 2000 and 2100 accepted; 1999 and 2101 rejected | B | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-52 | FR63.2 (M67) | 1 and 10 section codes accepted; 0, 11 and 5-A rejected; lowercase and repeats tidied | P, N, B | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-53 | FR61.2 (M65) | Course codes CSC101, SE-301, CS1234A accepted; C101, CSC10 rejected; semester number 1–8 only | P, N, B | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-54 | FR2.2 (M2), FR9.2 (M9) | Confirmation must match; manual reset needs a valid password, temporary reset does not | P, N | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-55 | FR4.3 (M4), FR8.3 (M8) | 10 rows by default, at most 50 (51 → 50), page 0 → 1; search needs 2+ characters | B | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-56 | M7 FE-5 | Report percentages (3 of 4 = 75%) and averages; no value when there is nothing to count | P, B | `playwright/unit/validators-and-report-helpers.spec.js` |
| ATC-57 | FR34.5 (M40), M7 FE-8 | Builds a valid PDF file and a valid Excel (.xlsx) file | P | `playwright/unit/validators-and-report-helpers.spec.js` |

## 2. Functional and API testing (Cypress, real API)

| ID | Requirement | Test case | Type | Script |
|---|---|---|---|---|
| ATC-11 | FR1.4 (M1) | Signs in with valid email, password and role; session cookie set | P | `cypress/e2e/api/auth.cy.js` |
| ATC-12 | FR1.4 (M1) | Wrong password → 401 with a generic message | N | `cypress/e2e/api/auth.cy.js` |
| ATC-13 | FR1.3 (M1) | Correct password with a role the user does not hold → 401 | N | `cypress/e2e/api/auth.cy.js` |
| ATC-14 | SEC-3 | Account locked after 5 failed attempts (4 vs 5) | B, E | `cypress/e2e/api/auth.cy.js` |
| ATC-15 | SEC-2 | Protected API calls without a session → 401 | E | `cypress/e2e/api/auth.cy.js` |
| ATC-16 | FR73.1, FR73.3 (M80) | University Admin creates a faculty account; one-time temporary password returned | P | `cypress/e2e/api/accounts.cy.js` |
| ATC-17 | FR73.2 (M80) | Duplicate email → 409 | N | `cypress/e2e/api/accounts.cy.js` |
| ATC-18 | FR73.2 (M80) | Non-institutional email and 31-character employee ID → 400 | N, B | `cypress/e2e/api/accounts.cy.js` |
| ATC-19 | SEC-1 | Faculty Member cannot create accounts → 403 | E | `cypress/e2e/api/accounts.cy.js` |
| ATC-20 | FR61.2 (M65) | Coordinator adds a 3+1 credit hour course | P | `cypress/e2e/api/courses-and-sections.cy.js` |
| ATC-21 | FR61.2 (M65) | Course code not like CSC101 / SE-301 → 400 | N | `cypress/e2e/api/courses-and-sections.cy.js` |
| ATC-22 | FR61.2 (M65) | Credit hours 0+0 and 7 rejected, 6 accepted | B | `cypress/e2e/api/courses-and-sections.cy.js` |
| ATC-23 | FR63.2 (M67) | Sections 5A and 5B created; duplicate 5A → 409; code 5-A → 400 | P, N | `cypress/e2e/api/courses-and-sections.cy.js` |
| ATC-24 | FR73.1 (M82) | Folder at 0% cannot be submitted; the 43 missing items are listed | N | `cypress/e2e/api/folders.cy.js` |
| ATC-41 | M7 FE-1, M7 FE-8, SEC-1 | Report catalogue: HOD and Coordinator 200 (6 reports); Faculty Member and CAC Head 403; no session 401 | P, E | `cypress/e2e/api/reports.cy.js` |
| ATC-42 | M7 FE-1, SEC-1 | HOD sees only own department, Coordinator only own program; other department's program → 403 | P, E | `cypress/e2e/api/reports.cy.js` |
| ATC-45 | M7 FE-8, FR29.4 (M35), FR34.5 (M40), SEC-4 | PDF export is a valid PDF, Excel export a valid .xlsx; csv → 400; both exports audited | P, N | `cypress/e2e/api/reports.cy.js` |
| ATC-46 | M7 FE-5, M7 FE-8 | Unknown report → 404; planned report → 409; invalid status / semester filter → 400 | N, E | `cypress/e2e/api/reports.cy.js` |
| ATC-58 | FR1.3 (M1) | The 9 sign-in roles are listed without a session | P | `cypress/e2e/api/auth-session.cy.js` |
| ATC-59 | FR1.4 (M1), M1 FE-6 | Session shows user, role and permissions; switch to an assigned role works; unassigned role → 403 | P, E | `cypress/e2e/api/auth-session.cy.js` |
| ATC-60 | SEC-2 | Sign out ends the session; protected data → 401 afterwards | P | `cypress/e2e/api/auth-session.cy.js` |
| ATC-61 | FR6.3 (M6), FR13.3 (M15) | An inactive account is refused even with the correct password (403) | N | `cypress/e2e/api/auth-session.cy.js` |
| ATC-62 | FR2.1 – FR2.4 (M2) | Change password: wrong current and reuse refused; afterwards only the new password works | P, N | `cypress/e2e/api/auth-session.cy.js` |
| ATC-63 | FR9.3 (M9) | A temporary password must be changed before using the system (403 until changed) | P, E | `cypress/e2e/api/auth-session.cy.js` |
| ATC-64 | FR3.6 (M3), FR8.1 (M8) | Forgot password: same answer for known and unknown emails; only one pending request | P, N | `cypress/e2e/api/auth-session.cy.js` |
| ATC-65 | FR8.1, FR8.5 (M8), FR9.2, FR9.3 (M9) | Reset request shown to the admin; temporary password issued; user must change it | P | `cypress/e2e/api/admin.cy.js` |
| ATC-66 | FR9.2, FR9.4 (M9), SEC-3 | Manual reset unlocks a locked account; admin cannot reset own password here | P, N | `cypress/e2e/api/admin.cy.js` |
| ATC-67 | SEC-1, M1 FE-6 | Permission matrix: unknown permission and removing the admin's own permission refused; valid change saved | P, N | `cypress/e2e/api/admin.cy.js` |
| ATC-68 | SEC-4 | Audit log lists the admin's password resets with the actor; filter by action | P | `cypress/e2e/api/admin.cy.js` |
| ATC-69 | SEC-1 | Admin tools refused to a Faculty Member (403) | E | `cypress/e2e/api/admin.cy.js` |
| ATC-70 | FR12.1, FR12.3, FR12.4 (M14), M1 FE-2 | Dean creates a Chairman with a temporary password; second Chairman of the department → 409 | P, N | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-71 | FR28.1 – FR28.4 (M28), FR29.2 (M29) | HOD: past start date and term over 3 years refused; HOD assigned; second HOD → 409 | P, N, B | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-72 | FR33.1 – FR33.4 (M39) | HOD assigns a Coordinator; same program or same person again → 409 | P, N | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-73 | FR66.1 (M70) | A person who is not a faculty member of the department is refused | N | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-74 | FR46.1 – FR46.4 (M46) | CAC Head adds a Secretary and a Member; second Secretary → 409 | P, N | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-75 | SEC-1, M1 FE-6 | Unknown account type → 404; Coordinator cannot manage Dean accounts (403) | E | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-76 | FR72.4 (M79), FR7.3 (M7) | Teacher with sections this semester cannot be deleted; teacher without sections is deleted and cannot sign in | P, N | `cypress/e2e/api/role-accounts.cy.js` |
| ATC-77 | FR3.1 (M3), M4 FE-1 | Admin creates Fall 2095; same term and year again → 409 | P, N | `cypress/e2e/api/semesters.cy.js` |
| ATC-78 | FR3.1 (M3) | End must follow start; deadlines must fall inside the semester; first and last day accepted | N, B | `cypress/e2e/api/semesters.cy.js` |
| ATC-79 | SEC-1 | Semester management refused to an HOD (403) | E | `cypress/e2e/api/semesters.cy.js` |
| ATC-80 | FR64.2 (M68), M4 FE-4 | Candidate teachers with projected load: 0 + 3 eligible, 12 + 3 = 15 not eligible | P, B | `cypress/e2e/api/allocation-management.cy.js` |
| ATC-81 | M4 FE-5, SEC-4 | Allocation removed and recorded in the section history; removing twice → 404 | P, N | `cypress/e2e/api/allocation-management.cy.js` |
| ATC-82 | M4 FE-5 | Allocation cannot be removed once the course folder exists | N | `cypress/e2e/api/allocation-management.cy.js` |
| ATC-83 | FR63.2 (M67) | Open section deleted; allocated section cannot be deleted | P, N | `cypress/e2e/api/allocation-management.cy.js` |
| ATC-84 | M4 FE-5 | New sections and allocations refused in an ended semester | N | `cypress/e2e/api/allocation-management.cy.js` |
| ATC-85 | FR66.1 – FR66.4 (M70), FR65.4 (M69) | Coordinator assigns, changes and removes a course's focal person | P, N | `cypress/e2e/api/focal-persons.cy.js` |
| ATC-86 | FR66.2 (M70) | Person without the focal role, or a focal person who teaches the course, is refused | N | `cypress/e2e/api/focal-persons.cy.js` |
| ATC-87 | FR67.1, FR67.3 (M74), M6 FE-1 | Focal person sees and opens the course's folders but cannot change them | P, E | `cypress/e2e/api/focal-persons.cy.js` |
| ATC-88 | FR61.2 (M65) | Coordinator edits a course's title, credit hours and programs | P | `cypress/e2e/api/course-management.cy.js` |
| ATC-89 | FR61.2 (M65) | Removing a program with sections, unknown course and duplicate code refused | N | `cypress/e2e/api/course-management.cy.js` |
| ATC-90 | M4 FE-8, SEC-1 | HOD views department courses; Faculty Member cannot add courses (403) | P, E | `cypress/e2e/api/course-management.cy.js` |
| ATC-91 | FR74.2 (M83), FR75.2 (M84), REL-2 | Upload refused: not PDF/PNG/JPEG (415), empty file, unknown document, Quiz 5, unknown sample level | N, B | `cypress/e2e/api/folder-files.cy.js` |
| ATC-92 | FR74.2 (M83), REL-2 | File of 10 MB + 1 byte refused (413) | B | `cypress/e2e/api/folder-files.cy.js` |
| ATC-93 | M5 FE-3, SEC-1 | A submitted folder can no longer be changed (409) | N | `cypress/e2e/api/folder-files.cy.js` |
| ATC-94 | FR72.2 (M81), M5 FE-1, SEC-1 | Teacher sees only own folders; folder for another teacher's section and another teacher's folder refused | P, E | `cypress/e2e/api/folder-files.cy.js` |
| ATC-95 | FR30.1 – FR30.4 (M36), M5 FE-5 | HOD sees the folder at 0% with 43 missing; requests evidence; again within 48 hours → 429 | P, N, B | `cypress/e2e/api/folder-files.cy.js` |
| ATC-96 | FR30.4 (M36), SEC-1 | Evidence cannot be requested for a submitted folder, nor by a Faculty Member | N, E | `cypress/e2e/api/folder-files.cy.js` |
| ATC-97 | FR50.2 (M50), SEC-1 | Task cannot be assigned to a non-CAC member; Faculty Member cannot open CAC tasks | N, E | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-98 | FR54.3 (M54), M2 FE-4 | CAC Head edits a task; the member sees the change under My Tasks | P | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-99 | FR54.5 (M54) | A done task must be reopened before it is changed; reopening sets In progress 90% | P, N | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-100 | M2 FE-3, SEC-4 | Reminder sent and audited; not-started task deleted; started task cannot be deleted | P, N | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-101 | FR55.4 (M55) | Updating a task after its deadline needs a note | N, B | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-102 | M2 FE-5, SEC-1 | CAC Head opens the CAC progress report; a CAC member cannot | P, E | `cypress/e2e/api/cac-tasks.cy.js` |
| ATC-103 | USE-3, SEC-4 | Own profile viewed and updated (audited); blank name refused | P, N | `cypress/e2e/api/profile-dashboard-users.cy.js` |
| ATC-104 | FR26.1 (M32), FR60.1 (M64), USE-2 | Dashboards of Admin, Dean, HOD, Coordinator, CAC Head and Faculty open with the current semester | P | `cypress/e2e/api/profile-dashboard-users.cy.js` |
| ATC-105 | FR72.2 (M79), SEC-1 | HOD finds only own department's users; admin finds all; Faculty Member refused | P, E | `cypress/e2e/api/profile-dashboard-users.cy.js` |
| ATC-106 | REL-4 | Health check answers without a session | P | `cypress/e2e/api/profile-dashboard-users.cy.js` |
| ATC-107 | FR34.1 (M40), FR35.1 (M41), M2 FE-5, M7 FE-1 | HOD opens the Overview, Folder Completion, Faculty Performance and CAC Task reports | P | `cypress/e2e/api/profile-dashboard-users.cy.js` |

## 3. Business rules testing – decision tables (Cypress, real API)

Decision tables are written at the top of each script file.

| ID | Requirement | Rule | Test case | Type | Script |
|---|---|---|---|---|---|
| ATC-25 | FR64.3 (M68) | Allocation R1 | Allocates when the teacher reaches exactly 12 CH (10 + 2) | P, B | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-26 | FR64.2 (M68) | Allocation R2 | Inactive teacher or teacher of another department → 400 | N | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-27 | FR64.3 (M68) | Allocation R3 | Would exceed 12 CH (10 + 3 = 13) → 409 | N, B | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-28 | FR66.2 (M70) | Allocation R4 | Course's own focal person → 409 | N | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-29 | SEC-1 | Allocation R5 | HOD tries to allocate → 403 | E | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-30 | FR63.3 (M67) | Allocation R6 | Same section to the same teacher again → 409 | N | `cypress/e2e/business-rules/allocation-decision-table.cy.js` |
| ATC-31 | FR55.2, FR55.3 (M55) | CAC R1, R2 | NOT_STARTED accepts 0%, rejects 20% | P, N | `cypress/e2e/business-rules/cac-progress-decision-table.cy.js` |
| ATC-32 | FR55.3 (M55) | CAC R3–R5 | IN_PROGRESS accepts 10% and 90%; rejects 100% and 15% | B, N | `cypress/e2e/business-rules/cac-progress-decision-table.cy.js` |
| ATC-33 | FR55.2 (M55), FR54.5 (M54) | CAC R6, R7 | DONE rejects 90%, accepts 100%; member cannot change a done task | P, N, E | `cypress/e2e/business-rules/cac-progress-decision-table.cy.js` |
| ATC-34 | FR50.3 (M50) | Deadline rule | Yesterday, today, after semester end rejected; semester end accepted | B | `cypress/e2e/business-rules/cac-progress-decision-table.cy.js` |

## 4. Integration testing (Playwright, real API)

| ID | Requirement | Scenario | Test case | Script |
|---|---|---|---|---|
| ATC-35 | FR64.4 (M68), FR72.1 (M81), FR30.2 (M36) | IT-01 | Allocated course reaches the teacher, the teacher's folder and the HOD's monitoring view | `playwright/integration/allocation-to-folder.spec.js` |
| ATC-37 | SEC-4 | IT-01 | Every step is in the audit log with the user who did it | `playwright/integration/allocation-to-folder.spec.js` |
| ATC-36 | FR50.5 (M50), FR55.5 (M55), FR49.1 (M49) | IT-02 | Task assigned by the CAC Head and completed by the member appears as done in the CAC report | `playwright/integration/cac-task-to-report.spec.js` |
| ATC-43 | FR29.1 – FR29.3 (M35) | IT-03 | After the Coordinator allocates 3 of 4 sections, the HOD's Course Allocation report shows 4 / 3 / 1 / 75% and the open section | `playwright/integration/allocation-to-reports.spec.js` |
| ATC-44 | FR63.1, FR63.4 (M67), M4 FE-4 | IT-03 | Faculty Workload report: 12 CH at the limit, 4 CH with 8 remaining, teacher with no courses | `playwright/integration/allocation-to-reports.spec.js` |
| ATC-108 | FR73.1 – FR73.3 (M80), FR9.3 (M9), FR64.4 (M68), FR72.2 (M81) | IT-04 | New faculty account signs in with the temporary password, must change it, then sees the allocated course | `playwright/integration/account-to-my-courses.spec.js` |
| ATC-109 | SEC-1, M1 FE-6, M7 FE-1 | IT-05 | A permission removed by the admin takes effect at once for a signed-in Coordinator and returns when restored | `playwright/integration/permission-change.spec.js` |
| ATC-110 | FR66.4 (M70), FR30.4 (M36), FR67.1 (M74) | IT-06 | Folder created by the teacher reaches the HOD (evidence request) and the focal person's evaluation list | `playwright/integration/folder-evaluation-flow.spec.js` |

## 5. UI testing in Google Chrome

### Playwright

| ID | Requirement | Test case | Script |
|---|---|---|---|
| ATC-38 | FR1.4 (M1) | Signs in through the login page and opens the role's dashboard | `playwright/e2e/login.spec.js` |
| ATC-39 | FR1.4 (M1) | Wrong password shows an error and stays signed out | `playwright/e2e/login.spec.js` |
| ATC-40 | FR64.4 (M68), FR72.1 (M81) | Coordinator allocates a section in the UI; the teacher sees it under My Courses | `playwright/e2e/allocate-course.spec.js` |

### Cypress

| ID | Requirement | Test case | Script |
|---|---|---|---|
| ATC-47 | FR29.1 – FR29.3 (M35), M7 FE-1 | HOD opens Course allocation report: 2 sections, 1 allocated, 50%; Not allocated filter shows 1 row | `cypress/e2e/ui/reports.cy.js` |
| ATC-48 | FR29.4 (M35), FR34.5 (M40), M7 FE-8 | Export PDF and Export Excel download valid files | `cypress/e2e/ui/reports.cy.js` |
| ATC-49 | SEC-1, M7 FE-1 | Faculty Member has no Reports link; /reports shows the no-access message | `cypress/e2e/ui/reports.cy.js` |
| ATC-50 | M7 FE-5, M7 FE-6 | Upcoming tab lists the 5 planned reports, without data or export | `cypress/e2e/ui/reports.cy.js` |

## Differences between the SRS and the implemented system (found while testing)

These are reported, not changed; the tests check the system as it is built.

- Successful file uploads to the folder are not automated: they would write to the project's shared file storage. The
  automated tests send only uploads the system must refuse (ATC-91 – ATC-93), which are rejected before storage.
- Semester management (creating semesters and deadlines) has no own mockup in the SRS; it is traced to FR3.1 (M3).

- FR72.2: the SRS says folders are created automatically; in the system the teacher creates the folder.
- FR74.2: the SRS mentions PDF/DOCX; the system accepts PDF, PNG and JPEG (ATC-10).
- Course creation by the Coordinator is not a separate FR in the SRS; it is traced to FR61.2 (M65).
- The SRS report screens (M40, M41, M43) are based on CLO attainment, which comes from modules not built yet; the
  system shows those reports as "Upcoming" (ATC-46, ATC-50) and tests the reports that are built.
