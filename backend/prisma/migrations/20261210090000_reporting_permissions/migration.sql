INSERT INTO "permissions" ("code", "module", "description")
VALUES ('reports.view', 'Analytics & Reporting', 'View and export accreditation analytics and reports')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_code", "permission_code")
SELECT "roles"."code", 'reports.view'
FROM "roles"
WHERE "roles"."code" IN ('UNIVERSITY_ADMIN', 'DEAN', 'CHAIRMAN', 'HOD', 'COORDINATOR')
ON CONFLICT DO NOTHING;
