import { createFieldReader } from "./field-reader.js";

export function validateProfileUpdate(body) {
  const fields = createFieldReader(body);
  return fields.result({
    fullName: fields.text("fullName", { label: "Full name" }),
    specialization: fields.text("specialization", { label: "Specialization", required: false }) ?? null,
  });
}
