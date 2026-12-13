import { SUBMITTED_FOLDER_STATUSES } from "../config/reports.js";
import { addDays } from "../utils/dates.js";
import { folderProgress, folderState, isFolderOverdue } from "./folder-progress.js";

export function percent(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

export function average(values) {
  const numbers = values.filter((value) => typeof value === "number");
  return numbers.length ? Math.round(numbers.reduce((total, value) => total + value, 0) / numbers.length) : null;
}

export function folderFacts(section) {
  const { folder } = section;
  const deadline = folder?.deadline ?? section.semester.folderDeadline ?? null;
  const submitted = Boolean(folder && SUBMITTED_FOLDER_STATUSES.includes(folder.status) && folder.submittedAt);
  const progress = folderProgress(folder);
  return {
    state: folderState(folder),
    created: Boolean(folder),
    completion: progress.percent,
    completed: progress.completed,
    required: progress.required,
    deadline,
    submitted,
    submittedAt: submitted ? folder.submittedAt : null,
    onTime: submitted && deadline ? folder.submittedAt < addDays(deadline, 1) : null,
    overdue: isFolderOverdue(folder, deadline),
  };
}

export function sectionMetrics(sections) {
  const allocated = sections.filter((section) => section.allocation);
  const facts = allocated.map(folderFacts);
  const submitted = facts.filter((fact) => fact.submitted);
  const timed = submitted.filter((fact) => fact.onTime !== null);
  return {
    sections: sections.length,
    allocated: allocated.length,
    allocationRate: percent(allocated.length, sections.length),
    foldersCreated: facts.filter((fact) => fact.created).length,
    averageCompletion: average(facts.map((fact) => fact.completion)),
    complete: facts.filter((fact) => fact.completion === 100).length,
    submitted: submitted.length,
    submissionRate: percent(submitted.length, allocated.length),
    onTimeRate: percent(timed.filter((fact) => fact.onTime).length, timed.length),
    overdue: facts.filter((fact) => fact.overdue).length,
  };
}

export function isTaskOverdue(task, date) {
  return task.status !== "DONE" && task.deadline < date;
}

export function taskMetrics(tasks, date) {
  const done = tasks.filter((task) => task.status === "DONE");
  const timed = done.filter((task) => task.completedAt);
  return {
    tasks: tasks.length,
    done: done.length,
    inProgress: tasks.filter((task) => task.status === "IN_PROGRESS").length,
    notStarted: tasks.filter((task) => task.status === "NOT_STARTED").length,
    overdue: tasks.filter((task) => isTaskOverdue(task, date)).length,
    completionRate: percent(done.length, tasks.length),
    onTimeRate: percent(timed.filter((task) => task.completedAt < addDays(task.deadline, 1)).length, timed.length),
    averageProgress: average(tasks.map((task) => task.progress)),
  };
}

export function creditHoursOf(course) {
  return course.theoryCreditHours + course.labCreditHours;
}
