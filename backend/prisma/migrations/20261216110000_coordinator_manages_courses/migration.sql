-- The Coordinator manages courses (add, update, delete, semester sections) and course allocation.
-- The HOD keeps view access to courses and allocations.
INSERT INTO "role_permissions" ("role_code", "permission_code")
VALUES ('COORDINATOR', 'courses.manage')
ON CONFLICT DO NOTHING;

DELETE FROM "role_permissions"
WHERE "role_code" = 'HOD' AND "permission_code" = 'courses.manage';
