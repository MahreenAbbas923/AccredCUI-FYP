import { findRoles } from "../repositories/permission.repository.js";
import { findUsersPage } from "../repositories/user.repository.js";
import { createHttpError } from "../utils/http-error.js";
import { readPagination, readSearchTerm, toPage } from "../utils/pagination.js";
import { presentAssignment, presentUser } from "../utils/presenters.js";
import { getAccessScope } from "./access-scope.service.js";

const VIEW_PERMISSIONS = ["users.view.all", "users.view.faculty", "users.view.department"];

export function userSearchWhere(term) {
  if (!term) return {};
  const contains = { contains: term, mode: "insensitive" };
  return { OR: [{ fullName: contains }, { email: contains }, { employeeId: contains }] };
}

export function roleFilterWhere(roleCode) {
  return roleCode ? { roleAssignments: { some: { roleCode, status: { not: "ENDED" } } } } : {};
}

export async function listDirectoryUsers(auth, query) {
  if (!VIEW_PERMISSIONS.some((permission) => auth.permissions.has(permission))) {
    throw createHttpError(403, "You are not allowed to view users");
  }

  const scope = await getAccessScope(auth);
  const pagination = readPagination(query);
  const roles = await findRoles();
  const roleCode = roles.some((role) => role.code === query.role) ? query.role : null;

  const scopeWhere = scope.all
    ? {}
    : {
        roleAssignments: {
          some: {
            status: { not: "ENDED" },
            OR: [{ facultyId: { in: scope.facultyIds } }, { departmentId: { in: scope.departmentIds } }],
          },
        },
      };

  const where = {
    deletedAt: null,
    ...(["ACTIVE", "INACTIVE"].includes(query.status) ? { status: query.status } : {}),
    AND: [scopeWhere, roleFilterWhere(roleCode), userSearchWhere(readSearchTerm(query))],
  };

  const [users, total] = await findUsersPage({ where, skip: pagination.skip, take: pagination.take });

  return {
    ...toPage(
      users.map((user) => ({ ...presentUser(user), roles: user.roleAssignments.map(presentAssignment) })),
      total,
      pagination,
    ),
    roles: roles.map(({ code, name }) => ({ code, name })),
  };
}
