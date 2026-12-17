"use client";

import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { Alert } from "../../../components/ui/Alert";
import { Badge, StatusBadge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { Checkbox, FilterSelect, SearchInput, SelectInput, TextInput } from "../../../components/ui/FormField";
import { Modal } from "../../../components/ui/Modal";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Pagination } from "../../../components/ui/Pagination";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, toQueryString, useApiData } from "../../../lib/api";
import { useDebouncedValue } from "../../../lib/use-debounced-value";

const SEMESTER_NUMBERS = ["1", "2", "3", "4", "5", "6", "7", "8"];
const CREDIT_OPTIONS = [0, 1, 2, 3, 4, 5, 6].map((value) => ({ value: String(value), label: String(value) }));

function CourseFormModal({ course, departments, programs, onClose, onSaved }) {
  const isEdit = Boolean(course);
  const [form, setForm] = useState({
    code: course?.code ?? "",
    title: course?.title ?? "",
    departmentId: course?.department.id ?? (departments.length === 1 ? departments[0].id : ""),
    theoryCreditHours: String(course?.theoryCreditHours ?? 3),
    labCreditHours: String(course?.labCreditHours ?? 0),
    programIds: course?.programs.map((program) => program.id) ?? [],
    semesterNumbers: Object.fromEntries((course?.programs ?? []).map((program) => [program.id, program.semesterNumber ? String(program.semesterNumber) : ""])),
    isActive: course?.isActive ?? true,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const departmentPrograms = programs.filter((program) => program.departmentId === form.departmentId);

  function toggleProgram(programId) {
    setForm((current) => ({
      ...current,
      programIds: current.programIds.includes(programId) ? current.programIds.filter((id) => id !== programId) : [...current.programIds, programId],
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setMessage(null);
    const { programIds, semesterNumbers, ...fields } = form;
    const body = {
      ...fields,
      theoryCreditHours: Number(form.theoryCreditHours),
      labCreditHours: Number(form.labCreditHours),
      programs: programIds.map((programId) => ({ programId, semesterNumber: semesterNumbers[programId] ? Number(semesterNumbers[programId]) : null })),
    };
    try {
      await (isEdit ? apiRequest(`/courses/${course.id}`, { method: "PATCH", body }) : apiRequest("/courses", { method: "POST", body }));
      onSaved();
    } catch (error) {
      setErrors(error.fields);
      setMessage(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={isEdit ? "Edit course" : "Add course"}
      subtitle={isEdit ? course.code : "Department course catalog"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="course-form" icon="check" loading={saving}>
            {isEdit ? "Save changes" : "Add course"}
          </Button>
        </>
      }
    >
      <form id="course-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {message && !Object.keys(errors).length && <Alert tone="error">{message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Course code" required value={form.code} onChange={update("code")} error={errors.code} disabled={isEdit} placeholder="CSC101" />
          {departments.length > 1 && !isEdit ? (
            <SelectInput label="Department" required placeholder="Select department" options={departments.map((item) => ({ value: item.id, label: item.name }))} value={form.departmentId} onChange={update("departmentId")} error={errors.departmentId} />
          ) : (
            <TextInput label="Department" value={departments.find((item) => item.id === form.departmentId)?.name ?? ""} disabled />
          )}
          <div className="sm:col-span-2">
            <TextInput label="Course title" required value={form.title} onChange={update("title")} error={errors.title} placeholder="Introduction to Computing" />
          </div>
          <SelectInput label="Theory credit hours" required options={CREDIT_OPTIONS} value={form.theoryCreditHours} onChange={update("theoryCreditHours")} error={errors.theoryCreditHours} />
          <SelectInput label="Lab credit hours" required options={CREDIT_OPTIONS} value={form.labCreditHours} onChange={update("labCreditHours")} error={errors.labCreditHours} />
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-800">Programs and semester of study</legend>
          <div className="mt-2 space-y-2">
            {departmentPrograms.map((program) => (
              <div key={program.id} className="flex items-center justify-between gap-3">
                <Checkbox label={`${program.code} — ${program.name}`} checked={form.programIds.includes(program.id)} onChange={() => toggleProgram(program.id)} />
                {form.programIds.includes(program.id) && (
                  <select
                    aria-label={`Semester for ${program.code}`}
                    value={form.semesterNumbers[program.id] ?? ""}
                    onChange={(event) => setForm((current) => ({ ...current, semesterNumbers: { ...current.semesterNumbers, [program.id]: event.target.value } }))}
                    className="control control-select h-9 shrink-0 px-2.5"
                  >
                    <option value="">Semester —</option>
                    {SEMESTER_NUMBERS.map((number) => (
                      <option key={number} value={number}>
                        Semester {number}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          {errors.programIds && <p className="mt-1 text-xs text-red-600">{errors.programIds}</p>}
        </fieldset>
        {isEdit && <Checkbox label="Course is active" checked={form.isActive} onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))} />}
      </form>
    </Modal>
  );
}

function DeleteCourseModal({ course, onClose, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState(null);

  async function remove() {
    setDeleting(true);
    setMessage(null);
    try {
      await apiRequest(`/courses/${course.id}`, { method: "DELETE" });
      onDeleted();
    } catch (error) {
      setMessage(error.message);
      setDeleting(false);
    }
  }

  return (
    <Modal
      title="Delete course"
      subtitle={`${course.code} — ${course.title}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={deleting} onClick={remove}>
            Delete course
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-700">
        {message && <Alert tone="error">{message}</Alert>}
        <p>The course and its program links are removed permanently.</p>
        <p className="text-slate-500">
          A course that already has sections, CAC tasks, CLOs/CDFs or focal person assignments cannot be deleted. Edit it and set it to inactive instead, so its
          records are kept.
        </p>
      </div>
    </Modal>
  );
}

function CourseCatalog() {
  const [search, setSearch] = useState("");
  const [programId, setProgramId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const debouncedSearch = useDebouncedValue(search);
  const term = debouncedSearch.trim().length >= 2 ? debouncedSearch.trim() : "";
  const { data, error, loading, reload } = useApiData(`/courses${toQueryString({ q: term, programId, status, page })}`);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;

  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.code} detail={row.title} /> },
    { key: "credits", header: "Credit hours", render: (row) => `${row.creditHours} (${row.theoryCreditHours}+${row.labCreditHours})` },
    {
      key: "programs",
      header: "Programs",
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.programs.length
            ? row.programs.map((program) => (
                <Badge key={program.id} tone="blue">
                  {program.code}
                  {program.semesterNumber ? ` · S${program.semesterNumber}` : ""}
                </Badge>
              ))
            : "—"}
        </div>
      ),
    },
    { key: "status", header: "Status", render: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} /> },
    ...(data.canManage
      ? [
          {
            key: "actions",
            header: "",
            className: "text-right",
            render: (row) => (
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setModal({ course: row })}>
                  Edit
                </Button>
                <Button size="sm" variant="dangerOutline" onClick={() => setModal({ remove: row })}>
                  Delete
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={data.canManage ? "Manage Courses" : "Department Courses"}
        subtitle={data.canManage ? "Department courses used for CAC tasks, allocations and course folders." : "Courses of your department with their programs and credit hours."}
        actions={
          data.canManage && (
            <Button icon="plus" onClick={() => setModal({ course: null })}>
              Add course
            </Button>
          )
        }
      />
      <Card title="Courses" subtitle={`${data.total} found`} bodyClassName="">
        <div className="filter-bar">
          <SearchInput value={search} onChange={filter(setSearch)} placeholder="Search by code or title" />
          <FilterSelect value={programId} onChange={filter(setProgramId)} allLabel="All programs" options={data.programs.map((program) => ({ value: program.id, label: program.code }))} />
          <FilterSelect value={status} onChange={filter(setStatus)} allLabel="All statuses" options={[{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }]} />
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyMessage="No courses yet." />
        <Pagination {...data} itemLabel="courses" onChange={setPage} />
      </Card>
      {modal?.remove && (
        <DeleteCourseModal
          course={modal.remove}
          onClose={() => setModal(null)}
          onDeleted={() => {
            reload();
            setModal(null);
          }}
        />
      )}
      {modal && !modal.remove && (
        <CourseFormModal
          course={modal.course}
          departments={data.departments}
          programs={data.programs}
          onClose={() => setModal(null)}
          onSaved={() => {
            reload();
            setModal(null);
          }}
        />
      )}
    </>
  );
}

export default function CoursesPage() {
  return (
    <RequirePermission anyOf={["courses.manage", "courses.view"]}>
      <CourseCatalog />
    </RequirePermission>
  );
}
