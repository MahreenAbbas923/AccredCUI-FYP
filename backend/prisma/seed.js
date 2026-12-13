import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { CURRENT_SEMESTER, DEPARTMENT, FACULTY, PERMISSIONS, PROGRAMS, ROLES } from "./seed-data.js";

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;
const INSTITUTIONAL_EMAIL = /^[a-z0-9._%+-]+@comsats\.edu\.pk$/;
const BCRYPT_ROUNDS = 12;

const prisma = new PrismaClient();

function readAdminConfig() {
  const config = {
    email: process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase(),
    password: process.env.SEED_ADMIN_PASSWORD,
    fullName: process.env.SEED_ADMIN_FULL_NAME?.trim(),
    employeeId: process.env.SEED_ADMIN_EMPLOYEE_ID?.trim(),
    designation: process.env.SEED_ADMIN_DESIGNATION?.trim() || "University Admin",
  };

  const missing = ["email", "password", "fullName", "employeeId"].filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(`Missing seed admin settings: ${missing.join(", ")}`);
  }
  if (!INSTITUTIONAL_EMAIL.test(config.email)) {
    throw new Error("SEED_ADMIN_EMAIL must be an @comsats.edu.pk address");
  }
  if (!PASSWORD_RULE.test(config.password)) {
    throw new Error("SEED_ADMIN_PASSWORD needs 12+ characters with uppercase, lowercase, a number and a symbol");
  }
  return config;
}

async function seedAccessControl(tx) {
  for (const role of ROLES) {
    await tx.role.upsert({ where: { code: role.code }, update: role, create: role });
  }

  for (const { roles, ...permission } of PERMISSIONS) {
    await tx.permission.upsert({ where: { code: permission.code }, update: permission, create: permission });
  }

  await tx.rolePermission.deleteMany({ where: { permissionCode: { in: PERMISSIONS.map(({ code }) => code) } } });
  await tx.rolePermission.createMany({
    data: PERMISSIONS.flatMap(({ code, roles }) => roles.map((roleCode) => ({ roleCode, permissionCode: code }))),
  });
}

async function seedOrganization(tx) {
  const faculty = await tx.academicFaculty.upsert({ where: { code: FACULTY.code }, update: { name: FACULTY.name }, create: FACULTY });

  const department = await tx.department.upsert({
    where: { code: DEPARTMENT.code },
    update: { name: DEPARTMENT.name, facultyId: faculty.id },
    create: { ...DEPARTMENT, facultyId: faculty.id },
  });

  for (const program of PROGRAMS) {
    await tx.program.upsert({
      where: { code: program.code },
      update: { name: program.name, departmentId: department.id },
      create: { ...program, departmentId: department.id },
    });
  }

  const hasCurrentSemester = (await tx.semester.count({ where: { isCurrent: true } })) > 0;
  await tx.semester.upsert({
    where: { term_year: { term: CURRENT_SEMESTER.term, year: CURRENT_SEMESTER.year } },
    update: {},
    create: { ...CURRENT_SEMESTER, isCurrent: hasCurrentSemester ? null : true },
  });
}

async function seedUniversityAdmin(tx, admin) {
  let user = await tx.user.findUnique({ where: { email: admin.email } });

  if (!user) {
    user = await tx.user.create({
      data: {
        email: admin.email,
        fullName: admin.fullName,
        employeeId: admin.employeeId,
        designation: admin.designation,
        passwordHash: await bcrypt.hash(admin.password, BCRYPT_ROUNDS),
        passwordChangedAt: new Date(),
        mustChangePassword: false,
      },
    });
    await tx.auditLog.create({
      data: { action: "USER_CREATED", entityType: "user", entityId: user.id, newValues: { email: user.email, source: "seed" } },
    });
  }

  const activeAdminRole = await tx.roleAssignment.findFirst({
    where: { userId: user.id, roleCode: "UNIVERSITY_ADMIN", status: "ACTIVE" },
  });
  if (!activeAdminRole) {
    const assignment = await tx.roleAssignment.create({ data: { userId: user.id, roleCode: "UNIVERSITY_ADMIN" } });
    await tx.auditLog.create({
      data: { action: "ROLE_ASSIGNED", entityType: "role_assignment", entityId: assignment.id, newValues: { roleCode: "UNIVERSITY_ADMIN", source: "seed" } },
    });
  }

  return user;
}

async function main() {
  const admin = readAdminConfig();

  const user = await prisma.$transaction(
    async (tx) => {
      await seedAccessControl(tx);
      await seedOrganization(tx);
      return seedUniversityAdmin(tx, admin);
    },
    { timeout: 30_000 },
  );

  console.log(`Seed complete: ${ROLES.length} roles, ${PERMISSIONS.length} permissions, ${PROGRAMS.length} programs, admin ${user.email}`);
}

main()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
