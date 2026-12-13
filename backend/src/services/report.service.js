import { MAX_SEMESTER_CREDIT_HOURS } from "../config/allocation.js";
import { prisma } from "../config/prisma.js";
import { PLANNED_REPORTS, REPORTS, STATUS_OPTIONS, TREND_SEMESTERS } from "../config/reports.js";
import { findReportSections, findReportTasks, findTrendSemesters } from "../repositories/report.repository.js";
import { addDays, toDateOnly, today } from "../utils/dates.js";
import { createHttpError } from "../utils/http-error.js";
import { loadFacultyWorkloads } from "./allocation-common.js";
import { creditHoursOf, folderFacts, isTaskOverdue, percent, sectionMetrics, taskMetrics } from "./report-metrics.js";
import { getReportOptions, getReportScope, readReportFilters, sectionScopeWhere } from "./report-scope.service.js";

const FOLDER_STATE_LABELS = {
  NOT_CREATED: "Not created",
  IN_PROGRESS: "In progress",
  COMPLETE: "Complete, not submitted",
  SUBMITTED: "Submitted",
  IN_REVIEW: "In review",
  RETURNED: "Returned",
  ACCEPTED: "Accepted",
};
const TASK_LABELS = { WRITE_CLOS: "Write CLOs", MAP_CLOS_TO_PLOS: "Map CLOs to PLOs", PREPARE_CDF: "Prepare CDF", REVIEW_CLO_WORDING: "Review CLO wording" };
const TASK_STATUS_LABELS = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", DONE: "Done" };
const yesNo = (value) => (value === null ? null : value ? "Yes" : "No");

function taskScopeWhere(scope, filters) {
  const where = { semesterId: filters.semester.id };
  if (!scope.all) {
    if (scope.byProgram) where.course = { programCourses: { some: { programId: { in: scope.programIds } } } };
    else where.departmentId = { in: scope.departmentIds };
  }
  if (filters.programId) where.AND = [{ course: { programCourses: { some: { programId: filters.programId } } } }];
  if (filters.courseId) where.courseId = filters.courseId;
  if (filters.facultyId) where.assignedToId = filters.facultyId;
  return where;
}

async function describeFilters(scope, filters, statuses) {
  const [course, faculty] = await Promise.all([
    filters.courseId ? prisma.course.findUnique({ where: { id: filters.courseId }, select: { code: true, title: true } }) : null,
    filters.facultyId ? prisma.user.findUnique({ where: { id: filters.facultyId }, select: { fullName: true } }) : null,
  ]);
  return [
    { label: "Semester", value: filters.semester.name },
    filters.programId && { label: "Program", value: scope.programs.find((program) => program.id === filters.programId)?.code },
    course && { label: "Course", value: `${course.code} ${course.title}` },
    faculty && { label: "Faculty member", value: faculty.fullName },
    filters.status && { label: "Status", value: statuses.find((option) => option.value === filters.status)?.label },
  ].filter(Boolean);
}

async function loadTrend(scope, filters, extraWhere = {}) {
  const semesters = (await findTrendSemesters(filters.semester.startDate, TREND_SEMESTERS)).reverse();
  const sections = await findReportSections({ AND: [sectionScopeWhere(scope, filters), extraWhere, { semesterId: { in: semesters.map((item) => item.id) } }] });
  return { semesters, sections };
}

function trendText(values) {
  return values.some((value) => value !== null) ? values.map((value) => (value === null ? "–" : `${value}%`)).join(" → ") : null;
}

async function buildOverview(scope, filters) {
  const semesters = (await findTrendSemesters(filters.semester.startDate, TREND_SEMESTERS)).reverse();
  const semesterIds = semesters.map((item) => item.id);
  const date = today();
  const [sections, tasks, workloads] = await Promise.all([
    findReportSections({ AND: [sectionScopeWhere(scope, filters), { semesterId: { in: semesterIds } }] }),
    findReportTasks({ ...taskScopeWhere(scope, filters), semesterId: { in: semesterIds } }),
    loadWorkloads(scope, filters),
  ]);
  const current = sections.filter((section) => section.semesterId === filters.semester.id);
  const metrics = sectionMetrics(current);
  const tasksNow = taskMetrics(tasks.filter((task) => task.semesterId === filters.semester.id), date);
  const trend = semesters.map((semester) => {
    const own = sectionMetrics(sections.filter((section) => section.semesterId === semester.id));
    const ownTasks = taskMetrics(tasks.filter((task) => task.semesterId === semester.id), date);
    return { semester: semester.name, ...own, cacCompletion: ownTasks.completionRate };
  });
  const visiblePrograms = scope.programs.filter((program) => !filters.programId || program.id === filters.programId);
  const programs = visiblePrograms.map((program) => ({ program: program.code, name: program.name, ...sectionMetrics(current.filter((section) => section.programCourse.program.id === program.id)) }));
  const states = current.filter((section) => section.allocation).map((section) => folderFacts(section).state);
  const departments = [...new Map(visiblePrograms.map((program) => [program.departmentId, program.department])).entries()].map(([departmentId, department]) => {
    const programIds = visiblePrograms.filter((program) => program.departmentId === departmentId).map((program) => program.id);
    return {
      department: department.code,
      name: department.name,
      programs: programIds.length,
      ...sectionMetrics(current.filter((section) => programIds.includes(section.programCourse.program.id))),
    };
  });

  return {
    summary: [
      { label: "Course allocation", value: metrics.allocationRate, type: "percent", hint: `${metrics.allocated} of ${metrics.sections} sections allocated` },
      { label: "Average folder completion", value: metrics.averageCompletion, type: "percent", hint: `${metrics.foldersCreated} folders created` },
      { label: "Folders submitted", value: metrics.submissionRate, type: "percent", hint: `${metrics.submitted} submitted, ${metrics.overdue} overdue` },
      { label: "On-time submission", value: metrics.onTimeRate, type: "percent", hint: "of submitted folders" },
      { label: "CAC task completion", value: tasksNow.completionRate, type: "percent", hint: `${tasksNow.done} of ${tasksNow.tasks} tasks, ${tasksNow.overdue} overdue` },
      { label: "Faculty at the 12 CH limit", value: workloads.filter((item) => item.creditHours >= MAX_SEMESTER_CREDIT_HOURS).length, type: "number", hint: `${workloads.filter((item) => item.sections === 0).length} without courses` },
    ],
    charts: [
      {
        type: "trend",
        title: "Semester-wise performance trend",
        series: [
          { key: "allocationRate", label: "Allocation" },
          { key: "averageCompletion", label: "Folder completion" },
          { key: "submissionRate", label: "Folders submitted" },
          { key: "cacCompletion", label: "CAC tasks done" },
        ],
        points: trend.map((item) => ({ label: item.semester, values: { allocationRate: item.allocationRate, averageCompletion: item.averageCompletion, submissionRate: item.submissionRate, cacCompletion: item.cacCompletion } })),
      },
      ...(departments.length > 1
        ? [{ type: "bars", title: "Average folder completion by department", unit: "%", max: 100, items: departments.map((item) => ({ label: item.department, value: item.averageCompletion, hint: `${item.allocated} sections` })) }]
        : []),
      { type: "bars", title: "Average folder completion by program", unit: "%", max: 100, items: programs.map((item) => ({ label: item.program, value: item.averageCompletion, hint: `${item.allocated} sections` })) },
      { type: "breakdown", title: "Course folder status", items: Object.entries(FOLDER_STATE_LABELS).map(([state, label]) => ({ label, value: states.filter((item) => item === state).length })).filter((item) => item.value > 0) },
    ],
    tables: [
      ...(departments.length > 1
        ? [
            {
              key: "departments",
              title: "Department comparison",
              columns: [
                { key: "department", header: "Department" },
                { key: "name", header: "Name" },
                { key: "programs", header: "Programs", type: "number" },
                { key: "sections", header: "Sections", type: "number" },
                { key: "allocationRate", header: "Allocated", type: "percent" },
                { key: "averageCompletion", header: "Folder completion", type: "percent" },
                { key: "submissionRate", header: "Submitted", type: "percent" },
                { key: "onTimeRate", header: "On time", type: "percent" },
                { key: "overdue", header: "Overdue folders", type: "number" },
              ],
              rows: departments,
            },
          ]
        : []),
      {
        key: "programs",
        title: "Program summary",
        columns: [
          { key: "program", header: "Program" },
          { key: "sections", header: "Sections", type: "number" },
          { key: "allocationRate", header: "Allocated", type: "percent" },
          { key: "averageCompletion", header: "Folder completion", type: "percent" },
          { key: "submissionRate", header: "Submitted", type: "percent" },
          { key: "onTimeRate", header: "On time", type: "percent" },
          { key: "overdue", header: "Overdue folders", type: "number" },
        ],
        rows: programs,
      },
      {
        key: "trend",
        title: "Semester trend",
        columns: [
          { key: "semester", header: "Semester" },
          { key: "sections", header: "Sections", type: "number" },
          { key: "allocationRate", header: "Allocated", type: "percent" },
          { key: "averageCompletion", header: "Folder completion", type: "percent" },
          { key: "submissionRate", header: "Submitted", type: "percent" },
          { key: "onTimeRate", header: "On time", type: "percent" },
          { key: "cacCompletion", header: "CAC tasks done", type: "percent" },
        ],
        rows: trend,
      },
    ],
  };
}

function folderRow(section) {
  const facts = folderFacts(section);
  return {
    id: section.id,
    course: section.programCourse.course.code,
    title: section.programCourse.course.title,
    program: section.programCourse.program.code,
    section: `${section.programCourse.program.code}-${section.sectionCode}`,
    teacher: section.allocation.facultyMember.fullName,
    completion: facts.completion,
    items: `${facts.completed}/${facts.required}`,
    status: facts.overdue ? `${FOLDER_STATE_LABELS[facts.state]} (overdue)` : FOLDER_STATE_LABELS[facts.state],
    deadline: toDateOnly(facts.deadline),
    submittedOn: toDateOnly(facts.submittedAt),
    onTime: yesNo(facts.onTime),
    facts,
  };
}

function matchesFolderStatus(facts, status) {
  if (!status) return true;
  if (status === "OVERDUE") return facts.overdue;
  if (status === "SUBMITTED") return facts.submitted;
  return facts.state === status;
}

async function buildFolders(scope, filters) {
  const sections = await findReportSections({
    AND: [sectionScopeWhere(scope, filters), { semesterId: filters.semester.id }, { allocation: filters.facultyId ? { is: { facultyMemberId: filters.facultyId } } : { isNot: null } }],
  });
  const rows = sections.map(folderRow).filter((row) => matchesFolderStatus(row.facts, filters.status));
  const shown = sections.filter((section) => rows.some((row) => row.id === section.id));
  const metrics = sectionMetrics(shown);
  return {
    summary: [
      { label: "Course folders", value: rows.length, type: "number", hint: `${metrics.foldersCreated} created` },
      { label: "Average completion", value: metrics.averageCompletion, type: "percent" },
      { label: "Submitted", value: metrics.submitted, type: "number", hint: `${metrics.complete} at 100%` },
      { label: "On-time submission", value: metrics.onTimeRate, type: "percent" },
      { label: "Overdue", value: metrics.overdue, type: "number" },
    ],
    charts: [
      { type: "bars", title: "Completion by course section", unit: "%", max: 100, items: rows.map((row) => ({ label: `${row.course} ${row.section}`, value: row.completion, hint: row.teacher })) },
      { type: "breakdown", title: "Folder status", items: Object.entries(FOLDER_STATE_LABELS).map(([state, label]) => ({ label, value: rows.filter((row) => row.facts.state === state).length })).filter((item) => item.value > 0) },
    ],
    tables: [
      {
        key: "folders",
        title: "Course folders",
        columns: [
          { key: "course", header: "Course" },
          { key: "title", header: "Title" },
          { key: "section", header: "Section" },
          { key: "teacher", header: "Teacher" },
          { key: "completion", header: "Completion", type: "percent" },
          { key: "items", header: "Items" },
          { key: "status", header: "Status" },
          { key: "deadline", header: "Deadline", type: "date" },
          { key: "submittedOn", header: "Submitted on", type: "date" },
          { key: "onTime", header: "On time" },
        ],
        rows: rows.map(({ facts, ...row }) => row),
      },
    ],
  };
}

async function buildFaculty(scope, filters) {
  const teacherWhere = { allocation: filters.facultyId ? { is: { facultyMemberId: filters.facultyId } } : { isNot: null } };
  const { semesters, sections } = await loadTrend(scope, filters, teacherWhere);
  const current = sections.filter((section) => section.semesterId === filters.semester.id);
  const teachers = [...new Map(current.map((section) => [section.allocation.facultyMemberId, section.allocation.facultyMember])).values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  const rows = teachers.map((teacher) => {
    const own = current.filter((section) => section.allocation.facultyMemberId === teacher.id);
    const metrics = sectionMetrics(own);
    const trend = semesters.map((semester) => sectionMetrics(sections.filter((section) => section.semesterId === semester.id && section.allocation.facultyMemberId === teacher.id)).averageCompletion);
    return {
      id: teacher.id,
      teacher: teacher.fullName,
      sections: own.length,
      creditHours: own.reduce((total, section) => total + creditHoursOf(section.programCourse.course), 0),
      foldersCreated: metrics.foldersCreated,
      averageCompletion: metrics.averageCompletion,
      submitted: metrics.submitted,
      onTimeRate: metrics.onTimeRate,
      overdue: metrics.overdue,
      trend: trendText(trend),
    };
  });
  const metrics = sectionMetrics(current);
  return {
    summary: [
      { label: "Faculty members", value: rows.length, type: "number", hint: `${current.length} allocated sections` },
      { label: "Average folder completion", value: metrics.averageCompletion, type: "percent" },
      { label: "Average on-time submission", value: metrics.onTimeRate, type: "percent" },
      { label: "Faculty with overdue folders", value: rows.filter((row) => row.overdue > 0).length, type: "number" },
    ],
    charts: [
      { type: "bars", title: "Folder completion by faculty member", unit: "%", max: 100, items: rows.map((row) => ({ label: row.teacher, value: row.averageCompletion, hint: `${row.sections} sections` })) },
      { type: "bars", title: "On-time folder submission by faculty member", unit: "%", max: 100, items: rows.filter((row) => row.onTimeRate !== null).map((row) => ({ label: row.teacher, value: row.onTimeRate, hint: `${row.submitted} submitted` })) },
    ],
    tables: [
      {
        key: "faculty",
        title: "Faculty performance",
        columns: [
          { key: "teacher", header: "Faculty member" },
          { key: "sections", header: "Sections", type: "number" },
          { key: "creditHours", header: "Credit hours", type: "number" },
          { key: "foldersCreated", header: "Folders created", type: "number" },
          { key: "averageCompletion", header: "Folder completion", type: "percent" },
          { key: "submitted", header: "Submitted", type: "number" },
          { key: "onTimeRate", header: "On time", type: "percent" },
          { key: "overdue", header: "Overdue", type: "number" },
          { key: "trend", header: `Completion trend (${semesters.map((item) => item.name).join(", ")})` },
        ],
        rows,
      },
    ],
  };
}

async function buildAllocation(scope, filters) {
  const allocationWhere = filters.facultyId
    ? { allocation: { is: { facultyMemberId: filters.facultyId } } }
    : filters.status === "ALLOCATED"
      ? { allocation: { isNot: null } }
      : filters.status === "UNALLOCATED"
        ? { allocation: { is: null } }
        : {};
  const sections = (await findReportSections({ AND: [sectionScopeWhere(scope, filters), { semesterId: filters.semester.id }, allocationWhere] })).filter(
    (section) => !filters.status || (filters.status === "ALLOCATED") === Boolean(section.allocation),
  );
  const rows = sections.map((section) => ({
    id: section.id,
    course: section.programCourse.course.code,
    title: section.programCourse.course.title,
    program: section.programCourse.program.code,
    section: `${section.programCourse.program.code}-${section.sectionCode}`,
    creditHours: creditHoursOf(section.programCourse.course),
    status: section.allocation ? "Allocated" : "Not allocated",
    teacher: section.allocation?.facultyMember.fullName ?? null,
    allocatedOn: toDateOnly(section.allocation?.createdAt),
  }));
  const metrics = sectionMetrics(sections);
  const programs = scope.programs.filter((program) => sections.some((section) => section.programCourse.program.id === program.id));
  return {
    summary: [
      { label: "Sections", value: metrics.sections, type: "number" },
      { label: "Allocated", value: metrics.allocated, type: "number" },
      { label: "Not allocated", value: metrics.sections - metrics.allocated, type: "number" },
      { label: "Allocation rate", value: metrics.allocationRate, type: "percent" },
    ],
    charts: [
      {
        type: "bars",
        title: "Allocation rate by program",
        unit: "%",
        max: 100,
        items: programs.map((program) => {
          const own = sectionMetrics(sections.filter((section) => section.programCourse.program.id === program.id));
          return { label: program.code, value: own.allocationRate, hint: `${own.allocated}/${own.sections} sections` };
        }),
      },
    ],
    tables: [
      {
        key: "sections",
        title: "Course sections",
        columns: [
          { key: "course", header: "Course" },
          { key: "title", header: "Title" },
          { key: "section", header: "Section" },
          { key: "creditHours", header: "Credit hours", type: "number" },
          { key: "status", header: "Status" },
          { key: "teacher", header: "Faculty member" },
          { key: "allocatedOn", header: "Allocated on", type: "date" },
        ],
        rows,
      },
    ],
  };
}

async function loadWorkloads(scope, filters) {
  const all = await loadFacultyWorkloads(scope.departmentIds, filters.semester.id);
  return [...new Map(all.map((item) => [item.userId, item])).values()];
}

function workloadStatus(item) {
  if (item.sections === 0) return "NO_COURSES";
  return item.creditHours >= MAX_SEMESTER_CREDIT_HOURS ? "AT_LIMIT" : "AVAILABLE";
}

async function buildWorkload(scope, filters) {
  const labels = Object.fromEntries(STATUS_OPTIONS.workload.map((option) => [option.value, option.label]));
  const items = (await loadWorkloads(scope, filters))
    .filter((item) => !filters.facultyId || item.userId === filters.facultyId)
    .filter((item) => !filters.status || workloadStatus(item) === filters.status)
    .sort((a, b) => b.creditHours - a.creditHours || a.fullName.localeCompare(b.fullName));
  const rows = items.map((item) => ({
    id: item.userId,
    teacher: item.fullName,
    designation: item.designation,
    sections: item.sections,
    creditHours: item.creditHours,
    remainingHours: Math.max(0, item.remainingHours),
    load: percent(item.creditHours, MAX_SEMESTER_CREDIT_HOURS),
    status: labels[workloadStatus(item)],
  }));
  return {
    summary: [
      { label: "Faculty members", value: rows.length, type: "number" },
      { label: "Average credit hours", value: rows.length ? Math.round((rows.reduce((total, row) => total + row.creditHours, 0) / rows.length) * 10) / 10 : null, type: "number", hint: `limit ${MAX_SEMESTER_CREDIT_HOURS} CH` },
      { label: "At the 12 CH limit", value: items.filter((item) => workloadStatus(item) === "AT_LIMIT").length, type: "number" },
      { label: "Without courses", value: items.filter((item) => item.sections === 0).length, type: "number" },
    ],
    charts: [{ type: "bars", title: "Credit hours by faculty member", unit: " CH", max: MAX_SEMESTER_CREDIT_HOURS, items: rows.map((row) => ({ label: row.teacher, value: row.creditHours, hint: `${row.sections} sections` })) }],
    tables: [
      {
        key: "workload",
        title: "Faculty workload",
        columns: [
          { key: "teacher", header: "Faculty member" },
          { key: "designation", header: "Designation" },
          { key: "sections", header: "Sections", type: "number" },
          { key: "creditHours", header: "Credit hours", type: "number" },
          { key: "remainingHours", header: "Remaining", type: "number" },
          { key: "load", header: "Load", type: "percent" },
          { key: "status", header: "Status" },
        ],
        rows,
      },
    ],
  };
}

async function buildCac(scope, filters) {
  const date = today();
  const where = taskScopeWhere(scope, filters);
  if (filters.status === "OVERDUE") Object.assign(where, { status: { not: "DONE" }, deadline: { lt: date } });
  else if (filters.status) where.status = filters.status;
  const tasks = await findReportTasks(where);
  const metrics = taskMetrics(tasks, date);
  const members = [...new Map(tasks.map((task) => [task.assignedToId, task.assignedTo])).values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  return {
    summary: [
      { label: "Tasks", value: metrics.tasks, type: "number", hint: `${metrics.inProgress} in progress, ${metrics.notStarted} not started` },
      { label: "Completion", value: metrics.completionRate, type: "percent", hint: `${metrics.done} done` },
      { label: "Completed on time", value: metrics.onTimeRate, type: "percent" },
      { label: "Average progress", value: metrics.averageProgress, type: "percent" },
      { label: "Overdue", value: metrics.overdue, type: "number" },
    ],
    charts: [
      {
        type: "breakdown",
        title: "Task status",
        items: [
          { label: "Done", value: metrics.done },
          { label: "In progress", value: metrics.inProgress },
          { label: "Not started", value: metrics.notStarted },
        ].filter((item) => item.value > 0),
      },
      {
        type: "bars",
        title: "Task completion by CAC member",
        unit: "%",
        max: 100,
        items: members.map((member) => {
          const own = taskMetrics(tasks.filter((task) => task.assignedToId === member.id), date);
          return { label: member.fullName, value: own.completionRate, hint: `${own.done}/${own.tasks} done${own.overdue ? `, ${own.overdue} overdue` : ""}` };
        }),
      },
    ],
    tables: [
      {
        key: "tasks",
        title: "CAC tasks",
        columns: [
          { key: "course", header: "Course" },
          { key: "task", header: "Task" },
          { key: "assignedTo", header: "Assigned to" },
          { key: "priority", header: "Priority" },
          { key: "deadline", header: "Deadline", type: "date" },
          { key: "status", header: "Status" },
          { key: "progress", header: "Progress", type: "percent" },
          { key: "completedOn", header: "Completed on", type: "date" },
          { key: "onTime", header: "On time" },
        ],
        rows: tasks.map((task) => ({
          id: task.id,
          course: task.course.code,
          task: TASK_LABELS[task.taskType] ?? task.taskType,
          assignedTo: task.assignedTo.fullName,
          priority: task.priority.charAt(0) + task.priority.slice(1).toLowerCase(),
          deadline: toDateOnly(task.deadline),
          status: isTaskOverdue(task, date) ? `${TASK_STATUS_LABELS[task.status]} (overdue)` : TASK_STATUS_LABELS[task.status],
          progress: task.progress,
          completedOn: toDateOnly(task.completedAt),
          onTime: task.completedAt ? yesNo(task.completedAt < addDays(task.deadline, 1)) : null,
        })),
      },
    ],
  };
}

const BUILDERS = { overview: buildOverview, folders: buildFolders, faculty: buildFaculty, allocation: buildAllocation, workload: buildWorkload, cac: buildCac };

export async function getReport(auth, key, query) {
  const definition = REPORTS.find((report) => report.key === key);
  if (!definition) {
    const planned = PLANNED_REPORTS.find((report) => report.key === key);
    throw createHttpError(planned ? 409 : 404, planned ? `The ${planned.title} report becomes available with ${planned.source}` : "Report not found");
  }
  const statuses = STATUS_OPTIONS[key] ?? [];
  const loadScope = () => getReportScope(auth).then((scope) => ({ ...scope, byProgram: auth.roleCode === "COORDINATOR" }));
  const { scope, filters } = await readReportFilters(loadScope, definition.filters.includes("status") ? query : { ...query, status: undefined }, statuses);
  for (const name of ["programId", "courseId", "facultyId"]) if (!definition.filters.includes(name)) filters[name] = null;
  const [report, appliedFilters] = await Promise.all([BUILDERS[key](scope, filters), describeFilters(scope, filters, statuses)]);
  return {
    key,
    title: definition.title,
    semester: { id: filters.semester.id, name: filters.semester.name },
    generatedAt: new Date(),
    appliedFilters,
    ...report,
  };
}

export async function getReportCatalog(auth) {
  const options = await getReportOptions(auth);
  return {
    ...options,
    reports: REPORTS.map((report) => ({ ...report, statuses: STATUS_OPTIONS[report.key] ?? [] })),
    planned: PLANNED_REPORTS,
  };
}
