-- The University Admin provisions staff accounts centrally, so faculty can exist before
-- department roles (HOD, Coordinator, Focal Person, CAC Member) are assigned from them.
INSERT INTO "role_permissions" ("role_code", "permission_code")
SELECT "roles"."code", "permissions"."code"
FROM "roles"
CROSS JOIN "permissions"
WHERE "roles"."code" = 'UNIVERSITY_ADMIN'
  AND "permissions"."code" = 'accounts.faculty.manage'
ON CONFLICT DO NOTHING;
