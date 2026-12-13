import { createFieldReader } from "./field-reader.js";

export function validateFolderCreate(body) {
  const fields = createFieldReader(body);
  return fields.result({ sectionId: fields.uuid("sectionId", { label: "Section" }) });
}

export function validateEvidenceRequest(body) {
  const fields = createFieldReader(body);
  return fields.result({ message: fields.text("message", { label: "Message", required: false, max: 1000 }) ?? null });
}
