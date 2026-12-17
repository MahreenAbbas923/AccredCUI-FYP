"use client";

import { useState } from "react";
import { apiRequest, toQueryString, useApiData } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { SelectInput, TextInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";
import { LoadingState } from "../ui/States";
import { WorkloadBar } from "./AllocationBadges";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Sections of an offering this semester; an older backend may not send them yet.
function sectionsOf(offering) {
  return Array.isArray(offering?.sections) ? offering.sections : [];
}

// The section a new allocation goes to: an existing section without a teacher, otherwise the next free letter.
function suggestedSection(offering) {
  if (!offering) return "A";
  const sections = sectionsOf(offering);
  const free = sections.find((section) => !section.facultyMember);
  if (free) return free.sectionCode;
  const used = new Set(sections.map((section) => section.sectionCode));
  return LETTERS.find((letter) => !used.has(letter)) ?? "";
}

function isAllocated(offering) {
  const sections = sectionsOf(offering);
  return sections.length > 0 && sections.every((section) => section.facultyMember);
}

function allocationText(offering) {
  return sectionsOf(offering)
    .filter((section) => section.facultyMember)
    .map((section) => `${section.sectionCode}: ${section.facultyMember.fullName}`)
    .join(", ");
}

/**
 * "Allocate course": course → program → section → faculty member. A course taught in several programs (BSSE, BSCS, BSAI ...)
 * is allocated separately for each program, so each can have its own teacher.
 */
export function AllocateCourseModal({ semesterId, onClose, onSaved }) {
  const { data, error } = useApiData(`/allocations/courses/options${toQueryString({ semesterId })}`);
  const [courseId, setCourseId] = useState("");
  const [programId, setProgramId] = useState("");
  const [sectionCode, setSectionCode] = useState("A");
  const [facultyMemberId, setFacultyMemberId] = useState("");
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  const offerings = data?.options ?? [];
  // Only courses with at least one program still waiting for a teacher are offered.
  const courses = [...new Map(offerings.filter((offering) => !isAllocated(offering)).map((offering) => [offering.courseId, offering.course])).values()].sort((first, second) =>
    first.code.localeCompare(second.code),
  );
  const programsOfCourse = offerings.filter((offering) => offering.courseId === courseId);
  const offering = programsOfCourse.find((item) => item.programId === programId);
  const code = sectionCode.trim().toUpperCase();
  const candidates = useApiData(
    offering && code ? `/allocations/courses/candidates${toQueryString({ programId, courseId, semesterId, sectionCode: code })}` : null,
  );

  function chooseCourse(value) {
    setCourseId(value);
    const open = offerings.filter((item) => item.courseId === value && !isAllocated(item));
    const first = open.length === 1 ? open[0] : null;
    setProgramId(first?.programId ?? "");
    setSectionCode(suggestedSection(first));
    setFacultyMemberId("");
  }

  function chooseProgram(value) {
    setProgramId(value);
    setSectionCode(suggestedSection(programsOfCourse.find((item) => item.programId === value)));
    setFacultyMemberId("");
  }

  async function save() {
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      await apiRequest("/allocations/courses/allocation", { method: "PUT", body: { programId, courseId, semesterId, sectionCode: code, facultyMemberId } });
      onSaved(`${offering.course.code} (${offering.program.code}, section ${code}) allocated.`);
    } catch (requestError) {
      setErrors(requestError.fields ?? {});
      setMessage(requestError.fields?.facultyMemberId ?? requestError.message);
      setSaving(false);
    }
  }

  const existing = sectionsOf(offering).find((section) => section.sectionCode === code);

  return (
    <Modal
      title="Allocate course"
      subtitle={data ? `${data.semester.name} · the faculty member you choose maintains this course's folder` : undefined}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={saving} disabled={!offering || !code || !facultyMemberId}>
            Allocate
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {!data ? (
        !error && <LoadingState />
      ) : courses.length === 0 ? (
        <Alert tone="info">Every course of your department already has a faculty member this semester. Use Change on a course row to replace one.</Alert>
      ) : (
        <div className="space-y-4">
          {message && <Alert tone="error">{message}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput
              label="Course"
              required
              placeholder="Select course"
              value={courseId}
              onChange={(event) => chooseCourse(event.target.value)}
              options={courses.map((course) => ({ value: course.id, label: `${course.code} — ${course.title} (${course.creditHours} CH)` }))}
              hint={`${courses.length} course${courses.length === 1 ? "" : "s"} still need a faculty member`}
            />
            <SelectInput
              label="Program"
              required
              placeholder={courseId ? "Select program" : "Select a course first"}
              disabled={!courseId}
              value={programId}
              onChange={(event) => chooseProgram(event.target.value)}
              options={programsOfCourse.map((item) => ({
                value: item.programId,
                label: `${item.program.code}${item.semesterNumber ? ` · Semester ${item.semesterNumber}` : ""}${isAllocated(item) ? ` — allocated (${allocationText(item)})` : ""}`,
              }))}
              hint="A course taught in several programs is allocated for each program separately"
            />
            <TextInput
              label="Section"
              required
              value={sectionCode}
              onChange={(event) => {
                setSectionCode(event.target.value);
                setFacultyMemberId("");
              }}
              error={errors.sectionCode}
              placeholder="A"
              maxLength={10}
              hint={
                existing?.facultyMember
                  ? `Section ${code} is taught by ${existing.facultyMember.fullName}; allocating changes it`
                  : sectionsOf(offering).length
                    ? `Existing sections: ${sectionsOf(offering).map((section) => section.sectionCode).join(", ")}. A new code adds a section.`
                    : "Use A for a single section; add B, C ... for more sections"
              }
            />
          </div>

          {offering && code && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-slate-800">Faculty member *</p>
              {candidates.error && <Alert tone="error">{candidates.error.message}</Alert>}
              {!candidates.data ? (
                !candidates.error && <LoadingState />
              ) : (
                <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {candidates.data.candidates.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No active faculty members in this department.</li>}
                  {candidates.data.candidates.map((candidate) => (
                    <li key={candidate.userId}>
                      <label className={`flex items-center gap-3 px-4 py-3 text-sm ${candidate.eligible ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-60"}`}>
                        <input
                          type="radio"
                          name="allocate-faculty"
                          value={candidate.userId}
                          disabled={!candidate.eligible}
                          checked={facultyMemberId === candidate.userId}
                          onChange={() => setFacultyMemberId(candidate.userId)}
                          className="text-brand focus:ring-brand"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-slate-900">{candidate.fullName}</span>
                          <span className="block text-xs text-slate-500">
                            {candidate.designation} · {candidate.sections} course{candidate.sections === 1 ? "" : "s"}
                            {candidate.reason ? ` · ${candidate.reason}` : ` · ${candidate.projectedHours} CH after this`}
                          </span>
                        </span>
                        <WorkloadBar hours={candidate.creditHours} max={candidates.data.maxCreditHours} />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
