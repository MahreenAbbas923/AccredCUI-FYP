"use client";

import { useApiData } from "../../lib/api";
import { ALLOCATION_ACTION_LABELS } from "../../lib/allocation";
import { formatDateTime } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Modal } from "../ui/Modal";
import { EmptyState, LoadingState } from "../ui/States";

export function SectionHistoryModal({ section, onClose }) {
  const { data, error } = useApiData(`/sections/${section.id}/history`);

  return (
    <Modal title="Allocation history" subtitle={`${section.course.code} · ${section.label} · ${section.semester.name}`} onClose={onClose}>
      {error && <Alert tone="error">{error.message}</Alert>}
      {!data ? (
        !error && <LoadingState />
      ) : data.history.length === 0 ? (
        <EmptyState>No allocation activity yet.</EmptyState>
      ) : (
        <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
          {data.history.map((entry) => (
            <li key={entry.id} className="relative text-sm">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand" />
              <p className="font-medium text-slate-900">
                {ALLOCATION_ACTION_LABELS[entry.action] ?? entry.action}
                {entry.newValues?.facultyMember ? ` — ${entry.newValues.facultyMember}` : entry.oldValues?.facultyMember ? ` — ${entry.oldValues.facultyMember}` : ""}
              </p>
              {entry.oldValues?.facultyMember && entry.action === "ALLOCATION_CHANGED" && <p className="text-slate-600">Previously {entry.oldValues.facultyMember}</p>}
              <p className="text-xs text-slate-500">
                {entry.actor?.fullName ?? "System"} · {formatDateTime(entry.createdAt)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
