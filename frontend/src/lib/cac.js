export const TASK_TYPE_LABELS = {
  WRITE_CLOS: "Write CLOs",
  MAP_CLOS_TO_PLOS: "Map CLOs to PLOs",
  PREPARE_CDF: "Prepare CDF",
  REVIEW_CLO_WORDING: "Review CLO wording",
};

export const PRIORITY_LABELS = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };

export const STATUS_LABELS = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", DONE: "Done" };

export const TASK_TABS = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "overdue", label: "Overdue" },
  { value: "done", label: "Done" },
];

export const PROGRESS_STEPS = Array.from({ length: 11 }, (_, index) => index * 10);

export function optionsFrom(labels) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}
