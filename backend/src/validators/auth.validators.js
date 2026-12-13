import { createFieldReader } from "./field-reader.js";

const ROLE_CODES = ["UNIVERSITY_ADMIN", "DEAN", "CHAIRMAN", "HOD", "CAC_HEAD", "CAC_MEMBER", "COORDINATOR", "FOCAL_PERSON", "FACULTY_MEMBER"];

export function validateLogin(body) {
  const fields = createFieldReader(body);
  return fields.result({
    email: fields.email("email", { label: "Institutional email" }),
    password: fields.rawString("password", { label: "Password" }),
    roleCode: fields.oneOf("role", ROLE_CODES, { label: "Role" }),
    rememberMe: fields.boolean("rememberMe"),
  });
}

export function validateRoleSwitch(body) {
  const fields = createFieldReader(body);
  return fields.result({ roleCode: fields.oneOf("role", ROLE_CODES, { label: "Role" }) });
}

export function validateForgotPassword(body) {
  const fields = createFieldReader(body);
  return fields.result({ email: fields.email("email", { label: "Institutional email" }) });
}

export function validatePasswordChange(body, { requireCurrentPassword }) {
  const fields = createFieldReader(body);
  const currentPassword = requireCurrentPassword ? fields.rawString("currentPassword", { label: "Current password" }) : undefined;
  const newPassword = fields.password("newPassword", { label: "New password" });
  if (newPassword !== undefined && body?.confirmPassword !== newPassword) {
    fields.fail("confirmPassword", "Passwords do not match");
  }
  return fields.result({ currentPassword, newPassword });
}
