"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect, SelectInput } from "../../../components/ui/FormField";
import { Modal } from "../../../components/ui/Modal";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, toQueryString, useApiData } from "../../../lib/api";

function AssignFocalModal({ course, semester, focalPersons, onClose, onSaved }) {
  const teacherIds = new Set(course.teachers.map((teacher) => teacher.id));
  const options = focalPersons
    .filter((person) => person.departmentId === course.departmentId)
    .map((person) => ({
      value: person.userId,
      label: `${person.fullName} — ${person.assignedCourses} course${person.assignedCourses === 1 ? "" : "s"}${teacherIds.has(person.userId) ? " (teaches this course)" : ""}`,
      disabled: teacherIds.has(person.userId),
    }));
  const [focalPersonId, setFocalPersonId] = useState(course.focalPerson?.id ?? "");
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await apiRequest("/focal-assignments", { method: "PUT", body: { courseId: course.courseId, semesterId: semester.id, focalPersonId } });
      onSaved();
    } catch (error) {
      setMessage(error.fields?.focalPersonId ?? error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={course.focalPerson ? "Change focal person" : "Assign focal person"}
      subtitle={`${course.code} — ${course.title} · ${semester.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={saving} disabled={!focalPersonId}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {message && <Alert tone="error">{message}</Alert>}
        <SelectInput
          label="Focal person"
          required
          placeholder={options.length ? "Select focal person" : "No focal persons in this department"}
          options={options}
          value={focalPersonId}
          onChange={(event) => setFocalPersonId(event.target.value)}
          hint="Teachers of this course cannot evaluate its folders"
        />
        <Alert tone="info">The focal person evaluates the course folders of every section of this course this semester.</Alert>
      </div>
    </Modal>
  );
}

function FocalAssignments() {
  const [semesterId, setSemesterId] = useState("");
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const { data, error, loading, reload } = useApiData(`/focal-assignments${toQueryString({ semesterId })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const assigned = data.items.filter((item) => item.focalPerson).length;

  async function remove(course) {
    if (!window.confirm(`Remove ${course.focalPerson.fullName} as focal person for ${course.code}?`)) return;
    try {
      await apiRequest(`/focal-assignments/${course.courseId}/${data.semester.id}`, { method: "DELETE" });
      setNotice({ tone: "success", text: `Focal person removed from ${course.code}.` });
      reload();
    } catch (requestError) {
      setNotice({ tone: "error", text: requestError.message });
    }
  }

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.code} detail={row.title} /> },
    { key: "sections", header: "Sections", render: (row) => <span className="text-xs">{row.sections.join(", ")}</span> },
    { key: "teachers", header: "Teachers", render: (row) => (row.teachers.length ? row.teachers.map((teacher) => teacher.fullName).join(", ") : <span className="text-slate-400">Not allocated</span>) },
    { key: "focal", header: "Focal person", render: (row) => (row.focalPerson ? <span className="font-medium text-slate-900">{row.focalPerson.fullName}</span> : <Badge tone="red">Not assigned</Badge>) },
    ...(data.canManage
      ? [
          {
            key: "actions",
            header: "",
            className: "text-right whitespace-nowrap",
            render: (row) => (
              <div className="flex justify-end gap-2">
                <Button size="sm" variant={row.focalPerson ? "secondary" : "primary"} onClick={() => setModal({ course: row })}>
                  {row.focalPerson ? "Change" : "Assign"}
                </Button>
                {row.focalPerson && (
                  <Button size="sm" variant="dangerOutline" onClick={() => remove(row)}>
                    Remove
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="Focal Person Courses" subtitle={`Course-wise folder evaluators · ${data.semester.name} · ${assigned} of ${data.items.length} courses covered`} />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Card title="Offered courses" bodyClassName="">
        <div className="flex flex-wrap gap-3 px-5 py-4">
          <FilterSelect value={semesterId} onChange={setSemesterId} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />
        </div>
        <DataTable rowKey="courseId" columns={columns} rows={data.items} loading={loading} emptyMessage="No courses have sections this semester yet." />
      </Card>
      {modal && (
        <AssignFocalModal
          course={modal.course}
          semester={data.semester}
          focalPersons={data.focalPersons}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            setNotice({ tone: "success", text: `Focal person saved for ${modal.course.code}.` });
            reload();
          }}
        />
      )}
    </>
  );
}

export default function FocalAssignmentsPage() {
  return (
    <RequirePermission anyOf={["roles.focal_person.manage", "allocations.view"]}>
      <FocalAssignments />
    </RequirePermission>
  );
}
