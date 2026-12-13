import { createFieldReader } from "./field-reader.js";

export function validatePasswordReset(body) {
  const fields = createFieldReader(body);
  const method = fields.oneOf("method", ["TEMPORARY", "MANUAL"], { label: "Reset method" });
  return fields.result({
    method,
    password: method === "MANUAL" ? fields.password("password", { label: "New password" }) : undefined,
    mustChangePassword: fields.boolean("mustChangePassword", { defaultValue: true }),
  });
}
