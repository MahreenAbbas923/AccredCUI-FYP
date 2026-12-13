export const ROLES = [
  { code: "UNIVERSITY_ADMIN", name: "University Admin", scope: "UNIVERSITY", rank: 1, description: "Manages Dean accounts, user passwords and university-wide quality oversight" },
  { code: "DEAN", name: "Dean", scope: "FACULTY", rank: 2, description: "Oversees academic quality and manages Chairman and CAC Head accounts of the faculty" },
  { code: "CHAIRMAN", name: "Chairman", scope: "DEPARTMENT", rank: 3, description: "Coordinates department quality assurance and manages HODs" },
  { code: "HOD", name: "Head of Department", scope: "DEPARTMENT", rank: 4, description: "Monitors department courses, allocations and folders and manages coordinators" },
  { code: "CAC_HEAD", name: "CAC Head / Convener", scope: "DEPARTMENT", rank: 5, description: "Leads the CAC, manages CAC members and assigns CAC tasks" },
  { code: "CAC_MEMBER", name: "CAC Member", scope: "DEPARTMENT", rank: 6, description: "Prepares and reviews academic documents through assigned CAC tasks" },
  { code: "COORDINATOR", name: "Coordinator", scope: "PROGRAM", rank: 7, description: "Allocates program courses to faculty and manages focal persons" },
  { code: "FOCAL_PERSON", name: "Focal Person", scope: "DEPARTMENT", rank: 8, description: "Evaluates assigned course folders and manages faculty member accounts" },
  { code: "FACULTY_MEMBER", name: "Faculty Member", scope: "DEPARTMENT", rank: 9, description: "Teaches allocated courses and maintains their course folders" },
];

const ALL_ROLES = ROLES.map((role) => role.code);
const DEPARTMENT_MONITORS = ["DEAN", "CHAIRMAN", "HOD", "COORDINATOR"];

export const PERMISSIONS = [
  { code: "accounts.dean.manage", module: "User Management", description: "Create, edit, activate and remove Dean accounts", roles: ["UNIVERSITY_ADMIN"] },
  { code: "accounts.chairman.manage", module: "User Management", description: "Create, edit, activate and remove Chairman accounts of the faculty", roles: ["DEAN"] },
  { code: "accounts.cac_head.manage", module: "User Management", description: "Create, edit, activate and remove CAC Head accounts of the faculty", roles: ["DEAN"] },
  { code: "roles.hod.manage", module: "User Management", description: "Assign, edit and remove HODs of own departments", roles: ["CHAIRMAN"] },
  { code: "roles.coordinator.manage", module: "User Management", description: "Assign and remove program coordinators of the department", roles: ["CHAIRMAN", "HOD"] },
  { code: "roles.focal_person.manage", module: "User Management", description: "Assign and remove focal persons and their courses", roles: ["CHAIRMAN", "HOD", "COORDINATOR"] },
  { code: "accounts.cac_member.manage", module: "User Management", description: "Add, edit and remove CAC members and the CAC Secretary", roles: ["CAC_HEAD"] },
  { code: "accounts.faculty.manage", module: "User Management", description: "Create, edit, activate and deactivate faculty member accounts", roles: ["UNIVERSITY_ADMIN", "COORDINATOR", "FOCAL_PERSON"] },
  { code: "users.view.all", module: "User Management", description: "View all user accounts", roles: ["UNIVERSITY_ADMIN"] },
  { code: "users.view.faculty", module: "User Management", description: "View user accounts of own faculty", roles: ["DEAN"] },
  { code: "users.view.department", module: "User Management", description: "View user accounts of own department", roles: ["CHAIRMAN", "HOD", "CAC_HEAD", "COORDINATOR", "FOCAL_PERSON"] },
  { code: "passwords.manage", module: "User Management", description: "Set and reset user passwords", roles: ["UNIVERSITY_ADMIN"] },
  { code: "permissions.manage", module: "User Management", description: "Change role permissions", roles: ["UNIVERSITY_ADMIN"] },
  { code: "audit_logs.view", module: "User Management", description: "View audit logs", roles: ["UNIVERSITY_ADMIN"] },
  { code: "organization.manage", module: "User Management", description: "Manage faculties, departments, programs and semesters", roles: ["UNIVERSITY_ADMIN"] },
  { code: "profile.manage_own", module: "User Management", description: "View own profile and change own password", roles: ALL_ROLES },
  { code: "cac_tasks.manage", module: "CAC Workflow", description: "Assign, reassign and reopen CAC tasks", roles: ["CAC_HEAD"] },
  { code: "cac_tasks.view", module: "CAC Workflow", description: "View and track CAC task progress", roles: ["UNIVERSITY_ADMIN", "CAC_HEAD"] },
  { code: "cac_tasks.view_own", module: "CAC Workflow", description: "View own assigned CAC tasks and deadlines", roles: ["CAC_MEMBER"] },
  { code: "cac_tasks.update_own", module: "CAC Workflow", description: "Update status and progress of own CAC tasks", roles: ["CAC_MEMBER"] },
  { code: "cac_reports.view", module: "CAC Workflow", description: "View and export CAC task progress reports", roles: ["UNIVERSITY_ADMIN", "DEAN", "CAC_HEAD"] },
  { code: "courses.view", module: "Course Allocation", description: "View department courses and sections", roles: [...DEPARTMENT_MONITORS, "CAC_HEAD", "CAC_MEMBER", "FOCAL_PERSON"] },
  { code: "courses.manage", module: "Course Allocation", description: "Manage department courses, program curricula and semester sections", roles: ["HOD", "COORDINATOR"] },
  { code: "allocations.manage", module: "Course Allocation", description: "Allocate and change course allocations", roles: ["COORDINATOR"] },
  { code: "allocations.view", module: "Course Allocation", description: "View and export department course allocations", roles: DEPARTMENT_MONITORS },
  { code: "allocations.view_own", module: "Course Allocation", description: "View own allocated courses", roles: ["FACULTY_MEMBER"] },
  { code: "folders.manage_own", module: "Course Folders", description: "Create own course folders and upload papers and samples", roles: ["FACULTY_MEMBER"] },
  { code: "folders.monitor", module: "Course Folders", description: "Monitor department folder completion and view folder files", roles: DEPARTMENT_MONITORS },
  { code: "folders.request_evidence", module: "Course Folders", description: "Request missing evidence from faculty members", roles: ["CHAIRMAN", "HOD"] },
  { code: "folders.view_assigned", module: "Course Folders", description: "View course folders assigned for evaluation", roles: ["FOCAL_PERSON"] },
  { code: "reports.view", module: "Analytics & Reporting", description: "View and export accreditation analytics and reports", roles: ["UNIVERSITY_ADMIN", ...DEPARTMENT_MONITORS] },
];

export const FACULTY = { code: "FIST", name: "Faculty of Information Sciences & Technology" };

export const DEPARTMENT = { code: "CS", name: "Department of Computer Science" };

export const PROGRAMS = [
  { code: "BSSE", name: "BS Software Engineering" },
  { code: "BSCS", name: "BS Computer Science" },
  { code: "BSAI", name: "BS Artificial Intelligence" },
  { code: "BSDS", name: "BS Data Science" },
  { code: "BSCYS", name: "BS Cyber Security" },
];

export const CURRENT_SEMESTER = {
  term: "FALL",
  year: 2026,
  name: "Fall 2026",
  startDate: new Date("2026-09-01"),
  endDate: new Date("2027-01-31"),
};
