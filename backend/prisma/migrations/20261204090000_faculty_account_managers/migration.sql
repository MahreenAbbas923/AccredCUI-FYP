-- Chairmen and HODs can add faculty accounts; otherwise a department has no faculty members
-- to promote to Coordinator or Focal Person, who are the only other roles allowed to add them.
INSERT INTO "role_permissions" ("role_code", "permission_code")
SELECT "roles"."code", "permissions"."code"
FROM "roles"
CROSS JOIN "permissions"
WHERE "roles"."code" IN ('CHAIRMAN', 'HOD')
  AND "permissions"."code" = 'accounts.faculty.manage'
ON CONFLICT DO NOTHING;
