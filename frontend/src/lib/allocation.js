export const ALLOCATION_STATUS_LABELS = {
  ALLOCATED: "Allocated",
  UNALLOCATED: "Not allocated",
};

export const ALLOCATION_ACTION_LABELS = {
  COURSE_ALLOCATED: "Allocated",
  ALLOCATION_CHANGED: "Re-allocated",
  ALLOCATION_REMOVED: "Allocation removed",
};

export function statusOptions() {
  return Object.entries(ALLOCATION_STATUS_LABELS).map(([value, label]) => ({ value, label }));
}
