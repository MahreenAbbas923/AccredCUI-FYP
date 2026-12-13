-- Faculty accounts are provisioned centrally by the University Admin and maintained by
-- Coordinators and Focal Persons (SRS FE-5, M79). Department heads assign roles from them.
DELETE FROM "role_permissions"
WHERE "permission_code" = 'accounts.faculty.manage'
  AND "role_code" IN ('CHAIRMAN', 'HOD');

INSERT INTO "role_permissions" ("role_code", "permission_code")
SELECT "roles"."code", "permissions"."code"
FROM "roles"
CROSS JOIN "permissions"
WHERE "roles"."code" IN ('UNIVERSITY_ADMIN', 'COORDINATOR', 'FOCAL_PERSON')
  AND "permissions"."code" = 'accounts.faculty.manage'
ON CONFLICT DO NOTHING;
