-- Coordinator follows its use cases: views department courses, allocates sections and manages focal persons.
-- Courses, curricula and sections are managed by the HOD; faculty accounts by the University Admin.
DELETE FROM "role_permissions"
WHERE "role_code" = 'COORDINATOR' AND "permission_code" IN ('courses.manage', 'accounts.faculty.manage');
