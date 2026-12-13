import { MEMBER_NOTE_MAX, PROGRESS_STEP, TASK_NOTE_MAX, TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from "../config/cac.js";
import { createFieldReader } from "./field-reader.js";

export function validateTaskCreate(body) {
  const fields = createFieldReader(body);
  return fields.result({
    taskType: fields.oneOf("taskType", TASK_TYPES, { label: "Task type" }),
    courseId: fields.uuid("courseId", { label: "Course" }),
    assignedToId: fields.uuid("assignedToId", { label: "Member" }),
    deadline: fields.date("deadline", { label: "Deadline" }),
    priority: fields.oneOf("priority", TASK_PRIORITIES, { label: "Priority" }),
    note: fields.text("note", { label: "Note", required: false, max: TASK_NOTE_MAX }) ?? null,
  });
}

export function validateTaskUpdate(body) {
  const fields = createFieldReader(body);
  const optional = (field, read) => (fields.has(field) ? read() : undefined);
  return fields.result({
    taskType: optional("taskType", () => fields.oneOf("taskType", TASK_TYPES, { label: "Task type" })),
    courseId: optional("courseId", () => fields.uuid("courseId", { label: "Course" })),
    assignedToId: optional("assignedToId", () => fields.uuid("assignedToId", { label: "Member" })),
    deadline: optional("deadline", () => fields.date("deadline", { label: "Deadline" })),
    priority: optional("priority", () => fields.oneOf("priority", TASK_PRIORITIES, { label: "Priority" })),
    note: optional("note", () => fields.text("note", { label: "Note", required: false, max: TASK_NOTE_MAX }) ?? null),
  });
}

export function validateStatusUpdate(body) {
  const fields = createFieldReader(body);
  const status = fields.oneOf("status", TASK_STATUSES, { label: "Status" });
  const progress = Number(body?.progress);
  if (!Number.isInteger(progress) || progress < 0 || progress > 100 || progress % PROGRESS_STEP !== 0) {
    fields.fail("progress", `Progress must be 0–100 in steps of ${PROGRESS_STEP}%`);
  } else if (status === "NOT_STARTED" && progress !== 0) {
    fields.fail("progress", "A task that has not started must be at 0%");
  } else if (status === "IN_PROGRESS" && (progress === 0 || progress === 100)) {
    fields.fail("progress", "A task in progress must be between 10% and 90%");
  } else if (status === "DONE" && progress !== 100) {
    fields.fail("progress", "A finished task must be at 100%");
  }
  return fields.result({
    status,
    progress,
    note: fields.text("note", { label: "Note", required: false, max: MEMBER_NOTE_MAX }) ?? null,
  });
}

export function validateReopen(body) {
  const fields = createFieldReader(body);
  return fields.result({ note: fields.text("note", { label: "Reason", required: false, max: MEMBER_NOTE_MAX }) ?? null });
}
