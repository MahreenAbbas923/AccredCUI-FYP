"use client";

import { useState } from "react";
import { apiDownload } from "../../lib/api";
import { SOURCE_LABELS } from "../../lib/cdf";
import { formatDateTime } from "../../lib/format";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/FormField";
import { Modal } from "../ui/Modal";
import { EmptyState } from "../ui/States";
import { CdfStatusBadge, SectionTitle, TextArea } from "./CdfParts";

const ACTION_LABELS = { SUBMITTED: "Submitted for review", RETURNED: "Returned for correction", APPROVED: "Approved", COMMENTED: "Comment" };
const ACTION_TONES = { SUBMITTED: "blue", RETURNED: "amber", APPROVED: "green", COMMENTED: "gray" };

export function ReviewPanel({ data, busy, onAction }) {
  const [modal, setModal] = useState(null);
  const { actions, current, comments, versions, document } = data;
  const warnings = current?.validationReport?.counts?.warning_issues ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {actions.canSubmit && (
          <Button icon="check" onClick={() => setModal({ action: "submit" })} loading={busy === "submit"}>
            Submit for review
          </Button>
        )}
        {actions.canReview && (
          <>
            <Button icon="check" onClick={() => setModal({ action: "approve" })} loading={busy === "approve"}>
              Approve
            </Button>
            <Button variant="dangerOutline" onClick={() => setModal({ action: "return" })} loading={busy === "return"}>
              Return for correction
            </Button>
          </>
        )}
        {actions.canStartRevision && (
          <Button variant="secondary" icon="plus" onClick={() => onAction("revisions")} loading={busy === "revisions"}>
            Start new revision
          </Button>
        )}
        {actions.canComment && (
          <Button variant="secondary" onClick={() => setModal({ action: "comments" })}>
            Add comment
          </Button>
        )}
      </div>
      {!actions.canSubmit && actions.submitBlockers?.length > 0 && current && ["DRAFT", "RETURNED"].includes(current.status) && (
        <Alert tone="warning">Submission is not possible yet: {actions.submitBlockers.join("; ")}.</Alert>
      )}
      {data.accessNote && <p className="text-xs text-slate-500">{data.accessNote}</p>}

      <SectionTitle>Review comments</SectionTitle>
      {comments.length === 0 ? (
        <EmptyState>No review activity yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-md border border-slate-200 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={ACTION_TONES[comment.action]}>{ACTION_LABELS[comment.action]}</Badge>
                <span className="font-medium">{comment.author.fullName}</span>
                <span className="text-xs text-slate-500">
                  version {comment.versionNumber} · {formatDateTime(comment.createdAt)}
                </span>
              </div>
              {comment.comment && <p className="mt-1 whitespace-pre-wrap text-slate-700">{comment.comment}</p>}
            </li>
          ))}
        </ul>
      )}

      <SectionTitle>Version history</SectionTitle>
      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              {["Version", "Status", "Source", "Created", "Submitted", "Reviewed", ""].map((header) => (
                <th key={header} className="px-3 py-2">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {versions.map((version) => (
              <tr key={version.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium">v{version.versionNumber}</td>
                <td className="px-3 py-2">
                  <CdfStatusBadge status={version.status} />
                </td>
                <td className="px-3 py-2">{SOURCE_LABELS[version.source]}</td>
                <td className="px-3 py-2 text-xs">
                  {version.createdBy?.fullName}
                  <br />
                  {formatDateTime(version.createdAt)}
                </td>
                <td className="px-3 py-2 text-xs">{version.submittedAt ? `${version.submittedBy?.fullName ?? ""} · ${formatDateTime(version.submittedAt)}` : "—"}</td>
                <td className="px-3 py-2 text-xs">{version.reviewedAt ? `${version.reviewedBy?.fullName ?? ""} · ${formatDateTime(version.reviewedAt)}` : "—"}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" variant="secondary" onClick={() => apiDownload(`/cac/cdf/${document.id}/export?versionId=${version.id}`)}>
                    PDF
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <ActionModal
          action={modal.action}
          warnings={warnings}
          confirmations={current?.validationReport?.counts?.faculty_confirmation_required ?? 0}
          busy={busy === modal.action}
          onClose={() => setModal(null)}
          onConfirm={async (body) => {
            const ok = await onAction(modal.action, body);
            if (ok) setModal(null);
          }}
        />
      )}
    </div>
  );
}

const MODAL_TEXT = {
  submit: { title: "Submit for review", button: "Submit", comment: "Note for the reviewer (optional)", required: false },
  return: { title: "Return for correction", button: "Return", comment: "What must be corrected", required: true },
  approve: { title: "Approve this version", button: "Approve", comment: "Approval comment (optional)", required: false },
  comments: { title: "Add a comment", button: "Add comment", comment: "Comment", required: true },
};

function ActionModal({ action, warnings, confirmations, busy, onClose, onConfirm }) {
  const [comment, setComment] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const text = MODAL_TEXT[action];
  const blocked = (text.required && !comment.trim()) || (action === "approve" && warnings > 0 && !acknowledged);
  return (
    <Modal
      title={text.title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={action === "return" ? "danger" : "primary"} disabled={blocked} loading={busy} onClick={() => onConfirm({ comment: comment.trim() || null, acknowledgeWarnings: acknowledged })}>
            {text.button}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {action === "approve" && (
          <Alert tone="info">Approval is your academic decision. The AI validation report is advisory: it is not an approval and its heuristic checks can be wrong.</Alert>
        )}
        <TextArea label={text.comment} required={text.required} value={comment} onChange={(event) => setComment(event.target.value)} maxLength={2000} rows={4} />
        {action === "approve" && warnings > 0 && (
          <Checkbox
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
            label={`I reviewed the ${warnings} validation warning(s) and the ${confirmations} item(s) that need faculty confirmation, including every GA/SO mapping.`}
          />
        )}
      </div>
    </Modal>
  );
}
