"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RequirePermission } from "../../../components/auth/RequirePermission";
import { FolderStateBadge, ProgressBar } from "../../../components/folders/FolderParts";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card, StatGrid } from "../../../components/ui/Card";
import { DataTable, PersonCell } from "../../../components/ui/DataTable";
import { FilterSelect } from "../../../components/ui/FormField";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ErrorState, LoadingState } from "../../../components/ui/States";
import { apiRequest, toQueryString, useApiData } from "../../../lib/api";
import { formatDate } from "../../../lib/format";

function MyFolders() {
  const router = useRouter();
  const [semesterId, setSemesterId] = useState("");
  const [creating, setCreating] = useState(null);
  const [actionError, setActionError] = useState(null);
  const { data, error, loading } = useApiData(`/folders/mine${toQueryString({ semesterId })}`);

  async function create(row) {
    setCreating(row.sectionId);
    setActionError(null);
    try {
      const folder = await apiRequest("/folders", { method: "POST", body: { sectionId: row.sectionId } });
      router.push(`/folders/${folder.id}`);
    } catch (createError) {
      setActionError(createError);
      setCreating(null);
    }
  }

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { summary } = data;

  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "section", header: "Section", className: "whitespace-nowrap", render: (row) => row.label },
    { key: "progress", header: "Completion", render: (row) => (row.folderId ? <ProgressBar percent={row.progress.percent} /> : "—") },
    { key: "state", header: "Status", render: (row) => <FolderStateBadge state={row.state} overdue={row.overdue} /> },
    { key: "deadline", header: "Deadline", className: "whitespace-nowrap", render: (row) => (row.deadline ? formatDate(row.deadline) : "Not set") },
    {
      key: "actions",
      header: "",
      render: (row) =>
        row.folderId ? (
          <Link href={`/folders/${row.folderId}`} className="text-xs font-semibold text-brand hover:underline">
            Open folder
          </Link>
        ) : (
          <Button size="sm" icon="plus" loading={creating === row.sectionId} onClick={() => create(row)}>
            Create folder
          </Button>
        ),
    },
  ];

  return (
    <>
      <PageHeader title="My Course Folders" subtitle={`One folder for each section allocated to you · ${data.semester.name}`} />
      <StatGrid
        cards={[
          { label: "Allocated sections", value: summary.sections, hint: `${summary.created} folders created` },
          { label: "Complete", value: summary.complete, hint: "all required items uploaded" },
          { label: "Submitted", value: summary.submitted },
          { label: "Folder deadline", value: data.semester.folderDeadline ? formatDate(data.semester.folderDeadline) : "Not set", hint: summary.overdue ? `${summary.overdue} overdue` : null },
        ]}
      />
      {actionError && <Alert tone="error">{actionError.message}</Alert>}
      <Card title="Sections" bodyClassName="" actions={<FilterSelect value={semesterId} onChange={setSemesterId} allLabel="Current semester" options={data.semesters.map((item) => ({ value: item.id, label: item.name }))} />}>
        <DataTable columns={columns} rows={data.items} rowKey="sectionId" loading={loading} emptyMessage="No sections are allocated to you for this semester." />
      </Card>
    </>
  );
}

export default function MyFoldersPage() {
  return (
    <RequirePermission anyOf={["folders.manage_own"]}>
      <MyFolders />
    </RequirePermission>
  );
}
