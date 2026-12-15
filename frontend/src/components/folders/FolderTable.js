import Link from "next/link";
import { formatDate, formatDateTime } from "../../lib/format";
import { Button } from "../ui/Button";
import { DataTable, PersonCell } from "../ui/DataTable";
import { FolderStateBadge, ProgressBar } from "./FolderParts";

export function FolderTable({ rows, loading, emptyMessage, onRequestEvidence }) {
  const columns = [
    { key: "course", header: "Course", render: (row) => <PersonCell name={row.course.code} detail={row.course.title} /> },
    { key: "section", header: "Section", className: "whitespace-nowrap", render: (row) => row.label },
    { key: "teacher", header: "Teacher", render: (row) => row.teacher?.fullName ?? "—" },
    { key: "progress", header: "Completion", render: (row) => <ProgressBar percent={row.progress.percent} /> },
    { key: "state", header: "Status", render: (row) => <FolderStateBadge state={row.state} overdue={row.overdue} /> },
    { key: "deadline", header: "Deadline", className: "whitespace-nowrap", render: (row) => (row.deadline ? formatDate(row.deadline) : "—") },
    { key: "reminder", header: "Last reminder", className: "whitespace-nowrap text-xs", render: (row) => (row.lastReminderAt ? formatDateTime(row.lastReminderAt) : "—") },
    {
      key: "actions",
      header: "",
      render: (row) => (
        <span className="flex justify-end gap-2">
          {onRequestEvidence && row.folderId && ["DRAFT", "RETURNED"].includes(row.status) && row.progress.missingCount > 0 && (
            <Button size="sm" variant="secondary" onClick={() => onRequestEvidence(row)}>
              Request evidence
            </Button>
          )}
          {row.folderId ? (
            <Link href={`/folders/${row.folderId}`} className="text-xs font-semibold text-brand hover:underline">
              Open
            </Link>
          ) : (
            <span className="text-xs text-slate-400">No folder yet</span>
          )}
        </span>
      ),
    },
  ];
  return <DataTable columns={columns} rows={rows} rowKey="sectionId" loading={loading} emptyMessage={emptyMessage} />;
}
