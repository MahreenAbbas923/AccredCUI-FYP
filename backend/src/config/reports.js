export const REPORTS = [
  { key: "overview", title: "Academic Quality Overview", filters: ["semesterId", "programId"] },
  { key: "folders", title: "Course Folder Completion Report", filters: ["semesterId", "programId", "courseId", "facultyId", "status"] },
  { key: "faculty", title: "Faculty Performance Report", filters: ["semesterId", "programId", "facultyId"] },
  { key: "allocation", title: "Course Allocation Report", filters: ["semesterId", "programId", "courseId", "facultyId", "status"] },
  { key: "workload", title: "Faculty Workload Report", filters: ["semesterId", "facultyId", "status"] },
  { key: "cac", title: "CAC Task Progress Report", filters: ["semesterId", "programId", "courseId", "facultyId", "status"] },
];

export const STATUS_OPTIONS = {
  folders: [
    { value: "NOT_CREATED", label: "Not created" },
    { value: "IN_PROGRESS", label: "In progress" },
    { value: "COMPLETE", label: "Complete, not submitted" },
    { value: "SUBMITTED", label: "Submitted" },
    { value: "OVERDUE", label: "Overdue" },
  ],
  allocation: [
    { value: "ALLOCATED", label: "Allocated" },
    { value: "UNALLOCATED", label: "Not allocated" },
  ],
  workload: [
    { value: "AT_LIMIT", label: "At the 12 CH limit" },
    { value: "AVAILABLE", label: "Below the limit" },
    { value: "NO_COURSES", label: "No courses" },
  ],
  cac: [
    { value: "NOT_STARTED", label: "Not started" },
    { value: "IN_PROGRESS", label: "In progress" },
    { value: "DONE", label: "Done" },
    { value: "OVERDUE", label: "Overdue" },
  ],
};

export const PLANNED_REPORTS = [
  { key: "clo-attainment", title: "CLO attainment", source: "Module 3 – CLO and CDF management" },
  { key: "course-evaluation", title: "Course evaluation", source: "Module 6 – Course evaluation" },
  { key: "continuous-improvement", title: "Continuous improvement", source: "Module 8 – Continuous improvement feedback loop" },
  { key: "curriculum-similarity", title: "Curriculum similarity", source: "Module 9 – Curriculum similarity analyzer" },
  { key: "clo-risk", title: "CLO risk prediction", source: "Module 10 – Performance prediction and early warning" },
];

export const TREND_SEMESTERS = 4;
export const SUBMITTED_FOLDER_STATUSES = ["SUBMITTED", "IN_REVIEW", "ACCEPTED"];
export const EXPORT_FORMATS = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
