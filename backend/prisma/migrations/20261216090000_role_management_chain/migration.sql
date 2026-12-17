-- Role management follows the department chain:
-- Chairman manages HODs, HOD manages Coordinators, Coordinator manages Focal Persons.
-- Existing Coordinator and Focal Person assignments are not changed.
DELETE FROM "role_permissions"
WHERE ("role_code" = 'CHAIRMAN' AND "permission_code" IN ('roles.coordinator.manage', 'roles.focal_person.manage'))
   OR ("role_code" = 'HOD' AND "permission_code" = 'roles.focal_person.manage');
