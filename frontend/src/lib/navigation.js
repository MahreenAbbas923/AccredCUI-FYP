const PROFILE_SECTION = { title: "Account", items: [{ href: "/profile", label: "Profile", icon: "user", permission: "profile.manage_own" }] };

const DASHBOARD = { href: "/dashboard", label: "Dashboard", icon: "home" };
const COURSES = { href: "/courses", label: "Courses", icon: "book", permission: "courses.view" };
const COURSE_CATALOG = { ...COURSES, label: "Course Catalog" };
const ALLOCATIONS = { href: "/allocations", label: "Course Allocation", icon: "layers", permission: "allocations.view" };
const FOCAL_COURSES = { href: "/focal-assignments", label: "Focal Person Courses", icon: "userCheck", permission: "roles.focal_person.manage" };
const FOLDER_MONITORING = { href: "/folder-monitoring", label: "Folder Monitoring", icon: "folder", permission: "folders.monitor" };
const REPORTS = { href: "/reports", label: "Reports & Analytics", icon: "chart", permission: "reports.view" };
const CAC_REPORT = { href: "/cac/reports", label: "CAC Report", icon: "chart", permission: "cac_reports.view" };

export const ROLE_NAVIGATION = {
  UNIVERSITY_ADMIN: [
    {
      title: "University",
      items: [
        DASHBOARD,
        { href: "/accounts/deans", label: "Manage Dean Accounts", icon: "users", permission: "accounts.dean.manage" },
        { href: "/accounts/faculty", label: "Faculty Accounts", icon: "graduation", permission: "accounts.faculty.manage" },
        { href: "/passwords", label: "Manage User Passwords", icon: "shield", permission: "passwords.manage" },
      ],
    },
    {
      title: "Administration",
      items: [
        { href: "/semesters", label: "Semesters", icon: "calendar", permission: "organization.manage" },
        { href: "/users", label: "User Directory", icon: "list", permission: "users.view.all" },
        { href: "/permissions", label: "Role Permissions", icon: "key", permission: "permissions.manage" },
        { href: "/audit-logs", label: "Audit Logs", icon: "history", permission: "audit_logs.view" },
      ],
    },
    {
      title: "Reports",
      items: [REPORTS, { href: "/cac/tasks", label: "CAC Tasks", icon: "clipboard", permission: "cac_tasks.view" }, CAC_REPORT],
    },
  ],
  DEAN: [
    {
      title: "Faculty",
      items: [
        DASHBOARD,
        { href: "/accounts/chairmen", label: "Manage Chairman Accounts", icon: "users", permission: "accounts.chairman.manage" },
        { href: "/accounts/cac-heads", label: "Manage CAC Head Accounts", icon: "clipboard", permission: "accounts.cac_head.manage" },
        { href: "/users", label: "Faculty Users", icon: "list", permission: "users.view.faculty" },
        COURSES,
        ALLOCATIONS,
        FOLDER_MONITORING,
      ],
    },
    { title: "Reports", items: [REPORTS, CAC_REPORT] },
  ],
  CHAIRMAN: [
    {
      title: "Department",
      items: [
        DASHBOARD,
        { href: "/accounts/hods", label: "Manage HOD", icon: "userCheck", permission: "roles.hod.manage" },
        { href: "/accounts/coordinators", label: "Manage Coordinators", icon: "users", permission: "roles.coordinator.manage" },
        { href: "/accounts/focal-persons", label: "Manage Focal Persons", icon: "user", permission: "roles.focal_person.manage" },
        { href: "/users", label: "Department Users", icon: "list", permission: "users.view.department" },
        COURSES,
        ALLOCATIONS,
        FOCAL_COURSES,
        FOLDER_MONITORING,
      ],
    },
    { title: "Reports", items: [REPORTS] },
  ],
  HOD: [
    {
      title: "Department",
      items: [
        DASHBOARD,
        { href: "/accounts/coordinators", label: "Manage Coordinators", icon: "users", permission: "roles.coordinator.manage" },
        { href: "/accounts/focal-persons", label: "Manage Focal Persons", icon: "user", permission: "roles.focal_person.manage" },
        { href: "/users", label: "Department Users", icon: "list", permission: "users.view.department" },
        COURSE_CATALOG,
        ALLOCATIONS,
        FOCAL_COURSES,
        FOLDER_MONITORING,
      ],
    },
    { title: "Reports", items: [REPORTS] },
  ],
  CAC_HEAD: [
    {
      title: "Course Assessment Committee",
      items: [
        DASHBOARD,
        { href: "/cac/tasks", label: "Tasks", icon: "clipboard", permission: "cac_tasks.manage" },
        { href: "/accounts/cac-members", label: "CAC Members", icon: "users", permission: "accounts.cac_member.manage" },
        COURSES,
        { href: "/users", label: "Department Users", icon: "list", permission: "users.view.department" },
      ],
    },
    { title: "Reports", items: [{ ...CAC_REPORT, label: "Task Progress Report" }] },
  ],
  CAC_MEMBER: [
    {
      title: "Course Assessment Committee",
      items: [DASHBOARD, { href: "/cac/my-tasks", label: "My Tasks", icon: "clipboard", permission: "cac_tasks.view_own" }, COURSES],
    },
  ],
  COORDINATOR: [
    {
      title: "Program",
      items: [
        DASHBOARD,
        { href: "/accounts/focal-persons", label: "Manage Focal Persons", icon: "user", permission: "roles.focal_person.manage" },
        { href: "/accounts/faculty", label: "Manage Faculty", icon: "graduation", permission: "accounts.faculty.manage" },
        { href: "/users", label: "Department Users", icon: "list", permission: "users.view.department" },
        COURSE_CATALOG,
        { ...ALLOCATIONS, permission: "allocations.manage" },
        FOCAL_COURSES,
        FOLDER_MONITORING,
      ],
    },
    { title: "Reports", items: [REPORTS] },
  ],
  FOCAL_PERSON: [
    {
      title: "Evaluation",
      items: [
        DASHBOARD,
        { href: "/accounts/faculty", label: "Manage Faculty", icon: "graduation", permission: "accounts.faculty.manage" },
        { href: "/users", label: "Department Users", icon: "list", permission: "users.view.department" },
        COURSES,
        { href: "/assigned-folders", label: "Assigned Folders", icon: "folder", permission: "folders.view_assigned" },
      ],
    },
  ],
  FACULTY_MEMBER: [
    {
      title: "Teaching",
      items: [
        DASHBOARD,
        { href: "/my-courses", label: "My Courses", icon: "book", permission: "allocations.view_own" },
        { href: "/folders", label: "My Course Folders", icon: "folder", permission: "folders.manage_own" },
      ],
    },
  ],
};

export function navigationFor(roleCode, permissions) {
  const granted = new Set(permissions);
  return [...(ROLE_NAVIGATION[roleCode] ?? []), PROFILE_SECTION]
    .map((section) => ({ ...section, items: section.items.filter((item) => !item.permission || granted.has(item.permission)) }))
    .filter((section) => section.items.length > 0);
}

export function findNavigationItem(roleCode, permissions, pathname) {
  for (const section of navigationFor(roleCode, permissions)) {
    const item = section.items.find((entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`));
    if (item) return { section, item };
  }
  return null;
}
