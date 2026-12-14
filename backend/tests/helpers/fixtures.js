// Shared fixtures for the CLO/CDF tests: users, organisation, an AI service result and a fake AI service.
export const IDS = {
  faculty: "00000000-0000-4000-8000-000000000001",
  department: "00000000-0000-4000-8000-000000000002",
  otherDepartment: "00000000-0000-4000-8000-000000000003",
  bsse: "00000000-0000-4000-8000-000000000010",
  bscs: "00000000-0000-4000-8000-000000000011",
  course: "00000000-0000-4000-8000-000000000020",
  head: "00000000-0000-4000-8000-000000000030",
  member: "00000000-0000-4000-8000-000000000031",
  otherMember: "00000000-0000-4000-8000-000000000032",
  coordinator: "00000000-0000-4000-8000-000000000033",
  task: "00000000-0000-4000-8000-000000000040",
  cloTask: "00000000-0000-4000-8000-000000000041",
  otherTask: "00000000-0000-4000-8000-000000000042",
  prereq: "00000000-0000-4000-8000-000000000021",
};

// Existing CAC permissions (no new permission codes).
export const PERMISSIONS = {
  UNIVERSITY_ADMIN: ["cac_tasks.view"],
  CAC_HEAD: ["cac_tasks.manage", "cac_reports.view"],
  CAC_MEMBER: ["cac_tasks.view_own", "cac_tasks.update_own"],
  COORDINATOR: ["courses.view"],
  HOD: ["courses.view"],
  FACULTY_MEMBER: [],
};

export function auth(roleCode, userId, { departmentId = IDS.department, programId = null } = {}) {
  return { user: { id: userId }, roleCode, assignments: [{ departmentId, programId, facultyId: null }], permissions: new Set(PERMISSIONS[roleCode]) };
}

export function seed() {
  const person = (id, fullName) => ({ id, fullName, designation: "Lecturer", email: `${id}@comsats.edu.pk` });
  return {
    user: [person(IDS.head, "Dr. Head"), person(IDS.member, "Ms. Member"), person(IDS.otherMember, "Mr. Other"), person(IDS.coordinator, "Dr. Coordinator")],
    department: [{ id: IDS.department, code: "CS", name: "Department of Computer Science", facultyId: IDS.faculty, isActive: true }],
    program: [
      { id: IDS.bsse, code: "BSSE", name: "BS Software Engineering", departmentId: IDS.department, isActive: true },
      { id: IDS.bscs, code: "BSCS", name: "BS Computer Science", departmentId: IDS.department, isActive: true },
    ],
    course: [
      { id: IDS.course, code: "CSE302", title: "Software Quality Engineering", departmentId: IDS.department, theoryCreditHours: 2, labCreditHours: 1, isActive: true },
      { id: IDS.prereq, code: "CSC291", title: "Software Engineering", departmentId: IDS.department, theoryCreditHours: 3, labCreditHours: 0, isActive: true },
    ],
    coursePrerequisite: [{ courseId: IDS.course, prerequisiteCourseId: IDS.prereq }],
    programCourse: [{ programId: IDS.bsse, courseId: IDS.course }],
    cacTask: [
      task(IDS.task, IDS.member, "PREPARE_CDF"),
      task(IDS.cloTask, IDS.member, "WRITE_CLOS"),
      task(IDS.otherTask, IDS.otherMember, "PREPARE_CDF"),
    ],
  };
}

function task(id, assignedToId, taskType) {
  return { id, departmentId: IDS.department, courseId: IDS.course, assignedToId, taskType, status: "IN_PROGRESS", progress: 30, deadline: new Date("2027-01-31") };
}

const UNIT = (unit, topics, hours, status = "retained", evidence = []) => ({ unit, topics, teaching_hours: hours, status, change_note: null, evidence_ids: evidence });
const CLO = (n, type, statement, level, units, status = "retained", evidence = []) => ({
  clo_id: `CLO-${n}`, clo_type: type, statement, bloom_domain: "Cognitive", bloom_level: level, units, mapping: [2], status, evidence_ids: evidence,
});

export function report({ errors = 0, warnings = 0 } = {}) {
  const issues = [
    ...Array.from({ length: errors }, () => ({ rule_id: "COV-01", severity: "Error", kind: "deterministic", target: { type: "unit", id: 3 }, message: "Unit 3 is not covered", suggestion: "Map a CLO", evidence: [], faculty_confirmation_required: false, category: "coverage" })),
    ...Array.from({ length: warnings }, () => ({ rule_id: "GA-04", severity: "Warning", kind: "deterministic", target: { type: "clos", id: ["CLO-1"] }, message: "GA needs confirmation", suggestion: "Confirm", evidence: [], faculty_confirmation_required: true, category: "ga_mapping" })),
  ];
  return {
    status: errors ? "errors_found" : warnings ? "warnings_found" : "no_issues_found",
    academically_approved: false,
    counts: { checks_run: 39, passed: 39 - errors - warnings, failed: errors ? 1 : 0, warnings: warnings ? 1 : 0, information_only: 0, issues: errors + warnings, errors, warning_issues: warnings, information_issues: 0, faculty_confirmation_required: warnings },
    issues,
    checks: [],
    provenance: { items: [], summary: {} },
  };
}

export function aiResult({ errors = 1, warnings = 1, mode = "revision" } = {}) {
  return {
    status: "DRAFT - requires academic review",
    mode,
    clo_only: false,
    course_code: "CSE302",
    generated_cdf: {
      course_information: { code: "CSE302", title: "Software Quality Engineering", program: "BSSE", based_on_cdf_version: "4.0", credit_hours: { raw: "3(2,1)", total: 3, theory: 2, lab: 1 }, prerequisites: [{ code: "CSC291", title: "Software Engineering", in_dataset: true }], mapping_type: "GA", total_contact_hours: 30, target_contact_hours: 30 },
      objectives: ["To introduce software testing"],
      contents: "Software quality.",
      units: [UNIT(1, "Software Quality", 10), UNIT(2, "SQA Organization", 10), UNIT(3, "Test Automation", 10, "added", ["E1"])],
      clos: [CLO(1, "theory", "Describe software quality models.", "Understanding", [1, 2]), CLO(2, "lab", "Apply test automation tools.", "Applying", [1, 2], "revised", ["E1"])],
      assessment: [{ clo_id: "CLO-1", tools: ["Quizzes"] }, { clo_id: "CLO-2", tools: ["Lab Assignments"] }],
      references: [],
      rejected_references: [],
    },
    proposed_additions: [{ topic: "Test Automation", justification: "Modern practice", evidence_ids: ["E1"] }],
    supporting_evidence: [{ id: "E1", kind: "recommended_topic", section: "Test Automation", text: "Test automation", sources: [{ course_code: "CSE482", document_id: "06a4654134b3", cdf_version: "4.0", pages: [1] }] }],
    excluded_recommendations: [],
    candidate_topics: [{ topic: "Test Automation", kind: "recommended_topic", evidence_id: "E1" }],
    request: { query: "automated testing, devops", program: "BSSE" },
    provider: { name: "gemini", model: "gemini-test" },
    usage: { total_tokens: 1234 },
    explanation: { topics: { included: [], excluded: [] }, retrieved_evidence: [] },
    academic_validation: report({ errors, warnings }),
    mock: false,
  };
}

export const ORIGINAL = {
  document: { document_id: "030135ee5631", course_code: "CSE302", cdf_version: "4.0", programs: ["BSSE"] },
  cdf: {
    course_information: { code: "CSE302", title: "Software Quality Engineering", based_on_cdf_version: "4.0", credit_hours: { raw: "3(2,1)", total: 3, theory: 2, lab: 1 }, prerequisites: [], mapping_type: "GA" },
    objectives: ["To introduce software testing"], contents: "Software quality.",
    units: [{ unit: 1, topics: "Software Quality", teaching_hours: 15, status: "retained", page: 1 }, { unit: 2, topics: "SQA Organization", teaching_hours: 15, status: "retained", page: 1 }],
    clos: [{ ...CLO(1, "theory", "Describe software quality models.", "Understanding", [1, 2]), page: 1 }],
    assessment: [{ clo_id: "CLO-1", tools: ["Quizzes"] }],
    references: [{ citation: "Software Quality, Galin, 2018.", kind: "textbook" }],
  },
};

// Routes requests to a fake AI service. handlers: { "POST /generate": (body) => [status, json] }
export function fakeAiService(handlers) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const path = new URL(url).pathname;
    const key = `${options.method ?? "GET"} ${path}`;
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ key, body, headers: options.headers });
    const handler = handlers[key];
    if (!handler) return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: "No handler" } }), { status: 404 });
    const result = await handler(body, url);
    if (result instanceof Error) throw result;
    const [status, json] = result;
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  };
  return { fetchImpl, calls };
}
