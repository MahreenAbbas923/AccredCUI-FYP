import { DESIGNATIONS } from "../config/managed-roles.js";
import { createFieldReader } from "./field-reader.js";

const ASSIGNMENT_STATUSES = ["ACTIVE", "INACTIVE"];
const CAC_POSITIONS = ["MEMBER", "SECRETARY"];

function readProfileFields(fields, policy, { partial }) {
  const optional = (field) => !partial || fields.has(field);
  return {
    fullName: optional("fullName") ? fields.text("fullName", { label: "Full name" }) : undefined,
    designation: optional("designation") ? fields.oneOf("designation", DESIGNATIONS, { label: "Designation" }) : undefined,
    specialization:
      policy.facultyProfile && optional("specialization")
        ? fields.text("specialization", { label: "Specialization", required: !partial }) ?? null
        : undefined,
    joiningDate:
      policy.facultyProfile && optional("joiningDate") ? fields.date("joiningDate", { label: "Joining date", required: !partial }) : undefined,
  };
}

export function validateManagedCreate(body, policy) {
  const fields = createFieldReader(body);

  if (policy.createsAccount && policy.allowsExistingFaculty && fields.has("userId")) {
    return fields.result({
      userId: fields.uuid("userId", { label: "Faculty member" }),
      scopeId: fields.uuid("scopeId", { label: policy.scopeType === "FACULTY" ? "Faculty" : "Department" }),
      endDate: policy.termEndRequired ? fields.date("endDate", { label: "Term end date" }) : undefined,
      replaceHolder: policy.singleHolder ? fields.boolean("replaceHolder") : undefined,
    });
  }

  if (policy.createsAccount) {
    return fields.result({
      ...readProfileFields(fields, policy, { partial: false }),
      email: fields.email("email", { label: "Institutional email" }),
      employeeId: fields.text("employeeId", { label: "Employee ID", max: 30 })?.toUpperCase(),
      scopeId: fields.uuid("scopeId", { label: policy.scopeType === "FACULTY" ? "Faculty" : "Department" }),
      endDate: policy.termEndRequired ? fields.date("endDate", { label: "Term end date" }) : undefined,
      replaceHolder: policy.singleHolder ? fields.boolean("replaceHolder") : undefined,
    });
  }

  return fields.result({
    userId: fields.uuid("userId", { label: "Faculty member" }),
    scopeId: fields.uuid("scopeId", { label: policy.scopeType === "PROGRAM" ? "Program" : "Department" }),
    startDate: fields.date("startDate", { label: "Start date" }),
    endDate: policy.hasTerm ? fields.date("endDate", { label: "Term end date", required: false }) : undefined,
    cacPosition: policy.hasPosition ? fields.oneOf("cacPosition", CAC_POSITIONS, { label: "CAC role" }) : undefined,
  });
}

export function validateManagedUpdate(body, policy) {
  const fields = createFieldReader(body);
  const optional = (field) => fields.has(field);

  return fields.result({
    ...(policy.createsAccount ? readProfileFields(fields, policy, { partial: true }) : {}),
    scopeId: policy.createsAccount && optional("scopeId") ? fields.uuid("scopeId", { label: "Scope" }) : undefined,
    status: optional("status") ? fields.oneOf("status", ASSIGNMENT_STATUSES, { label: "Status" }) : undefined,
    startDate: policy.hasTerm && !policy.hasPosition && optional("startDate") ? fields.date("startDate", { label: "Start date" }) : undefined,
    endDate:
      (policy.hasTerm || policy.termEndRequired) && optional("endDate")
        ? fields.date("endDate", { label: "Term end date", required: Boolean(policy.termEndRequired) }) ?? null
        : undefined,
    cacPosition: policy.hasPosition && optional("cacPosition") ? fields.oneOf("cacPosition", CAC_POSITIONS, { label: "CAC role" }) : undefined,
  });
}

export function validateManagedRemoval(body) {
  const fields = createFieldReader(body);
  return fields.result({ transferToUserId: fields.uuid("transferToUserId", { label: "Member to take over tasks", required: false }) });
}
