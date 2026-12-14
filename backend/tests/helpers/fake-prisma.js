// Minimal in-memory stand-in for the Prisma client, covering only the queries used by the CLO/CDF module.
// It lets the real service code run in tests without a database. It is not a general Prisma emulator.
import { randomUUID } from "node:crypto";

const RELATIONS = {
  cdfDocument: {
    program: ["program", "programId"], course: ["course", "courseId"], department: ["department", "departmentId"], createdBy: ["user", "createdById"],
    cacTask: ["cacTask", "cacTaskId"], versions: ["cdfVersion", "documentId", true],
  },
  cdfVersion: { createdBy: ["user", "createdById"], submittedBy: ["user", "submittedById"], reviewedBy: ["user", "reviewedById"], document: ["cdfDocument", "documentId"] },
  cdfReviewComment: { author: ["user", "authorId"], version: ["cdfVersion", "versionId"] },
  course: { programCourses: ["programCourse", "courseId", true], department: ["department", "departmentId"], prerequisites: ["coursePrerequisite", "courseId", true] },
  coursePrerequisite: { prerequisiteCourse: ["course", "prerequisiteCourseId"] },
  programCourse: { program: ["program", "programId"] },
  program: { department: ["department", "departmentId"] },
  cacTask: { course: ["course", "courseId"], assignedTo: ["user", "assignedToId"] },
};

const isPlain = (value) => value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);

export function createFakePrisma(seed = {}) {
  const tables = { user: [], department: [], program: [], course: [], coursePrerequisite: [], programCourse: [], cacTask: [], cacTaskUpdate: [], cdfDocument: [], cdfVersion: [], cdfReviewComment: [], auditLog: [], ...structuredClone(seed) };

  function related(model, record, key) {
    const [target, foreignKey, many] = RELATIONS[model]?.[key] ?? [];
    if (!target) return undefined;
    if (many) return tables[target].filter((row) => row[foreignKey] === record.id);
    return tables[target].find((row) => row.id === record[foreignKey]) ?? null;
  }

  function scalarMatches(value, condition) {
    if (!isPlain(condition)) return condition === null ? value === null || value === undefined : value === condition;
    const insensitive = condition.mode === "insensitive";
    const norm = (v) => (insensitive && typeof v === "string" ? v.toLowerCase() : v);
    return Object.entries(condition).every(([operator, operand]) => {
      switch (operator) {
        case "in": return operand.includes(value);
        case "not": return isPlain(operand) ? !scalarMatches(value, operand) : value !== operand;
        case "equals": return norm(value) === norm(operand);
        case "contains": return typeof value === "string" && norm(value).includes(norm(operand));
        case "mode": return true;
        case "gte": return value >= operand;
        case "lte": return value <= operand;
        default: throw new Error(`fake prisma: unsupported operator ${operator}`);
      }
    });
  }

  function matches(model, record, where = {}) {
    return Object.entries(where).every(([key, condition]) => {
      if (key === "AND") return condition.every((part) => matches(model, record, part));
      if (key === "OR") return condition.some((part) => matches(model, record, part));
      if (RELATIONS[model]?.[key]) {
        const value = related(model, record, key);
        const [target] = RELATIONS[model][key];
        if (Array.isArray(value)) return condition.some ? value.some((row) => matches(target, row, condition.some)) : true;
        return value ? matches(target, value, condition) : false;
      }
      return scalarMatches(record[key], condition);
    });
  }

  function shape(model, record, include) {
    if (!record) return record;
    const out = { ...record };
    for (const [key, spec] of Object.entries(include ?? {})) {
      if (!RELATIONS[model]?.[key] || !spec) continue;
      const [target] = RELATIONS[model][key];
      let value = related(model, record, key);
      const nested = spec === true ? null : (spec.include ?? spec.select ?? null);
      if (Array.isArray(value)) {
        if (spec.where) value = value.filter((row) => matches(target, row, spec.where));
        if (spec.orderBy) value = order(value, spec.orderBy);
        out[key] = value.map((row) => shape(target, row, nested));
      } else {
        out[key] = value ? shape(target, value, nested) : null;
      }
    }
    return structuredClone(out);
  }

  function order(rows, orderBy) {
    const rules = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((rule) => Object.entries(rule)).filter(([, direction]) => typeof direction === "string");
    return [...rows].sort((a, b) => {
      for (const [key, direction] of rules) {
        if (a[key] < b[key]) return direction === "asc" ? -1 : 1;
        if (a[key] > b[key]) return direction === "asc" ? 1 : -1;
      }
      return 0;
    });
  }

  function delegate(model) {
    const rows = () => tables[model];
    return {
      findMany: async ({ where, include, select, orderBy, skip = 0, take } = {}) => {
        let found = rows().filter((row) => matches(model, row, where));
        if (orderBy) found = order(found, orderBy);
        found = found.slice(skip, take === undefined ? undefined : skip + take);
        return found.map((row) => shape(model, row, include ?? select));
      },
      findFirst: async ({ where, include, select, orderBy } = {}) => {
        let found = rows().filter((row) => matches(model, row, where));
        if (orderBy) found = order(found, orderBy);
        return found[0] ? shape(model, found[0], include ?? select) : null;
      },
      findUnique: async ({ where, include }) => shape(model, rows().find((row) => matches(model, row, where)) ?? null, include),
      count: async ({ where } = {}) => rows().filter((row) => matches(model, row, where)).length,
      create: async ({ data, include }) => {
        const now = new Date();
        const record = { id: randomUUID(), createdAt: now, updatedAt: now, ...structuredClone(data) };
        if (model === "cdfVersion") checkVersionRules(record);
        rows().push(record);
        return shape(model, record, include);
      },
      update: async ({ where, data, include }) => {
        const record = rows().find((row) => matches(model, row, where));
        if (!record) throw Object.assign(new Error("Record not found"), { code: "P2025" });
        const next = { ...record, ...structuredClone(data), updatedAt: new Date() };
        if (model === "cdfVersion") checkVersionRules(next, record);
        Object.assign(record, next);
        return shape(model, record, include);
      },
      updateMany: async ({ where, data }) => {
        const found = rows().filter((row) => matches(model, row, where));
        for (const record of found) {
          const next = { ...record, ...structuredClone(data), updatedAt: new Date() };
          if (model === "cdfVersion") checkVersionRules(next, record);
          Object.assign(record, next);
        }
        return { count: found.length };
      },
    };
  }

  // Mirrors the cdf_versions trigger of the migration.
  function checkVersionRules(record, previous) {
    const others = tables.cdfVersion.filter((row) => row.documentId === record.documentId && row.id !== record.id);
    if (["DRAFT", "SUBMITTED", "RETURNED"].includes(record.status) && others.some((row) => ["DRAFT", "SUBMITTED", "RETURNED"].includes(row.status))) {
      throw new Error("CDF version rejected: the document already has an open version");
    }
    if (record.status === "APPROVED" && others.some((row) => row.status === "APPROVED")) throw new Error("CDF version rejected: the document already has an approved version");
    if (previous && ["APPROVED", "SUPERSEDED"].includes(previous.status) && JSON.stringify(previous.content) !== JSON.stringify(record.content)) {
      throw new Error("CDF version rejected: approved versions cannot be edited");
    }
  }

  const client = { tables };
  for (const model of Object.keys(tables)) client[model] = delegate(model);
  client.$transaction = async (work) => work(client);
  client.$executeRaw = async () => 1;
  return client;
}
