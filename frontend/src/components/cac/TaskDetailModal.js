"use client";

import { useState } from "react";
import { apiRequest, useApiData } from "../../lib/api";
import { STATUS_LABELS, TASK_TYPE_LABELS } from "../../lib/cac";
import { formatDate, formatDateTime } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { LoadingState } from "../ui/States";
import { PriorityBadge, ProgressBar, TaskStatusBadge } from "./TaskBadges";

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}

export function TaskDetailModal({ taskId, canManage, onClose, onChanged, onEdit, onUpdateStatus }) {
  const { data, error, reload } = useApiData(`/cac/tasks/${taskId}`);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  async function runAction(action, path, method = "POST", success) {
    setBusy(action);
    setMessage(null);
    try {
      await apiRequest(path, { method, body: method === "DELETE" ? undefined : {} });
      setMessage({ tone: "success", text: success });
      onChanged(action);
      if (action !== "delete") reload();
    } catch (requestError) {
      setMessage({ tone: "error", text: requestError.message });
    } finally {
      setBusy(null);
    }
  }

  const task = data?.task;

  return (
    <Modal title="Task details" subtitle={task ? `${task.course.code} — ${task.course.title}` : undefined} onClose={onClose} size="lg">
      {error && <Alert tone="error">{error.message}</Alert>}
      {!task ? (
        !error && <LoadingState />
      ) : (
        <div className="space-y-4">
          {message && <Alert tone={message.tone}>{message.text}</Alert>}
          <dl className="grid gap-4 sm:grid-cols-3">
            <Detail label="Task">{TASK_TYPE_LABELS[task.taskType]}</Detail>
            <Detail label="Assigned to">{task.assignedTo.fullName}</Detail>
            <Detail label="Assigned by">{task.assignedBy.fullName}</Detail>
            <Detail label="Deadline">
              <span className={task.isOverdue ? "text-red-600" : ""}>{formatDate(task.deadline)}</span>
            </Detail>
            <Detail label="Priority">
              <PriorityBadge priority={task.priority} />
            </Detail>
            <Detail label="Status">
              <TaskStatusBadge task={task} />
            </Detail>
            <Detail label="Progress">
              <ProgressBar value={task.progress} tone={task.isOverdue ? "red" : "brand"} />
            </Detail>
            <Detail label="Last reminder">{task.lastReminderAt ? formatDateTime(task.lastReminderAt) : "None"}</Detail>
            <Detail label="Completed">{task.completedAt ? formatDateTime(task.completedAt) : "—"}</Detail>
          </dl>
          {task.note && (
            <div className="rounded-lg bg-slate-50 p-3 text-sm">
              <p className="text-xs font-semibold text-slate-500">CAC Head note</p>
              <p className="mt-1 whitespace-pre-line text-slate-800">{task.note}</p>
            </div>
          )}
          {task.memberNote && (
            <div className="rounded-lg bg-brand-light p-3 text-sm">
              <p className="text-xs font-semibold text-brand">Latest member note</p>
              <p className="mt-1 whitespace-pre-line text-slate-800">{task.memberNote}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {canManage && task.status !== "DONE" && (
              <>
                <Button variant="secondary" icon="file" onClick={() => onEdit(task)}>
                  Edit
                </Button>
                <Button variant="secondary" icon="calendar" loading={busy === "remind"} onClick={() => runAction("remind", `/cac/tasks/${task.id}/remind`, "POST", "Reminder recorded. The member sees it on their dashboard.")}>
                  Send reminder
                </Button>
              </>
            )}
            {canManage && task.status === "DONE" && (
              <Button variant="secondary" icon="swap" loading={busy === "reopen"} onClick={() => runAction("reopen", `/cac/tasks/${task.id}/reopen`, "POST", "Task reopened.")}>
                Reopen task
              </Button>
            )}
            {canManage && task.status === "NOT_STARTED" && (
              <Button variant="dangerOutline" loading={busy === "delete"} onClick={() => runAction("delete", `/cac/tasks/${task.id}`, "DELETE", "Task deleted.")}>
                Delete task
              </Button>
            )}
            {onUpdateStatus && task.status !== "DONE" && (
              <Button icon="check" onClick={() => onUpdateStatus(task)}>
                Update status
              </Button>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-slate-900">Update history</p>
            <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
              {data.history.map((entry) => (
                <li key={entry.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand" />
                  <p className="font-medium text-slate-900">
                    {STATUS_LABELS[entry.status]} · {entry.progress}%
                  </p>
                  {entry.note && <p className="text-slate-600">{entry.note}</p>}
                  <p className="text-xs text-slate-500">
                    {entry.updatedBy.fullName} · {formatDateTime(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
}
