"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { RequirePermission } from "../../../../components/auth/RequirePermission";
import { ConfirmModal } from "../../../../components/folders/ConfirmModal";
import { EvidenceRequestModal } from "../../../../components/folders/EvidenceRequestModal";
import { FileRow } from "../../../../components/folders/FileRow";
import { FolderStateBadge, ProgressBar } from "../../../../components/folders/FolderParts";
import { UploadModal } from "../../../../components/folders/UploadModal";
import { Alert } from "../../../../components/ui/Alert";
import { Badge } from "../../../../components/ui/Badge";
import { Button } from "../../../../components/ui/Button";
import { Card, StatGrid } from "../../../../components/ui/Card";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "../../../../components/ui/States";
import { apiRequest, apiUpload, useApiData } from "../../../../lib/api";
import { formatDate, formatDateTime } from "../../../../lib/format";

const LEVEL_LABELS = { BEST: "Best sample", AVERAGE: "Average sample", WORST: "Worst sample" };

function slotPath(folderId, assessment) {
  return `/folders/${folderId}/assessments/${assessment.assessmentType}/${assessment.sequenceNumber}`;
}

function MissingItems({ missing }) {
  const [open, setOpen] = useState(false);
  if (missing.length === 0) return <p className="text-sm text-emerald-700">Every required item is uploaded.</p>;
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} className="text-sm font-medium text-brand hover:underline">
        {open ? "Hide" : "Show"} {missing.length} missing items
      </button>
      {open && (
        <ul className="mt-2 grid gap-x-6 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
          {missing.map((item) => (
            <li key={item}>• {item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AssessmentCard({ folderId, assessment, canEdit, setUpload, setRemoval, onError }) {
  const total = assessment.totalMarks;
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 px-3.5 pb-1 pt-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{assessment.label}</h3>
          <p className="text-xs text-slate-500">{assessment.file ? `Held ${formatDate(assessment.heldOn)} · ${total} marks` : "Paper not uploaded"}</p>
        </div>
        <Badge tone={assessment.file && assessment.samples.every((sample) => sample.file) ? "green" : "gray"}>
          {[assessment.file, ...assessment.samples.map((sample) => sample.file)].filter(Boolean).length}/4
        </Badge>
      </div>
      <div className="mt-1.5 divide-y divide-slate-100">
        <FileRow
          label="Question paper"
          file={assessment.file}
          canEdit={canEdit}
          onError={onError}
          onUpload={() =>
            setUpload({
              title: `${assessment.file ? "Replace" : "Upload"} ${assessment.label} paper`,
              kind: "assessment",
              current: assessment,
              path: slotPath(folderId, assessment),
            })
          }
          onDelete={() =>
            setRemoval({
              title: `Delete ${assessment.label} question paper`,
              message: "The question paper will be deleted permanently. Its student samples are kept.",
              path: slotPath(folderId, assessment),
            })
          }
        />
        {assessment.samples.map((sample) => (
          <FileRow
            key={sample.performanceLevel}
            label={LEVEL_LABELS[sample.performanceLevel]}
            detail={sample.file ? (total === null ? `${sample.obtainedMarks} marks` : `${sample.obtainedMarks}/${total}`) : null}
            file={sample.file}
            canEdit={canEdit}
            onError={onError}
            onUpload={() =>
              setUpload({
                title: `${sample.file ? "Replace" : "Upload"} ${LEVEL_LABELS[sample.performanceLevel].toLowerCase()}`,
                subtitle: assessment.label,
                kind: "sample",
                current: sample,
                totalMarks: total,
                path: `${slotPath(folderId, assessment)}/samples/${sample.performanceLevel}`,
              })
            }
            onDelete={() =>
              setRemoval({
                title: `Delete ${LEVEL_LABELS[sample.performanceLevel].toLowerCase()}`,
                message: `The ${sample.performanceLevel.toLowerCase()} sample for ${assessment.label} will be deleted permanently.`,
                path: `${slotPath(folderId, assessment)}/samples/${sample.performanceLevel}`,
              })
            }
          />
        ))}
      </div>
    </div>
  );
}

function FolderWorkspace() {
  const { folderId } = useParams();
  const { data, error, reload } = useApiData(`/folders/${folderId}`);
  const [upload, setUpload] = useState(null);
  const [removal, setRemoval] = useState(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const { folder, section, progress, access } = data;
  const canEdit = access.canEdit;
  const showError = (fileError) => setNotice({ tone: "error", text: fileError.message });

  async function saveUpload(file, params) {
    await apiUpload(upload.path, file, params);
    setUpload(null);
    setNotice({ tone: "success", text: file ? `${file.name} uploaded.` : "Details saved." });
    reload();
  }

  async function confirmRemoval() {
    await apiRequest(removal.path, { method: "DELETE" });
    setRemoval(null);
    setNotice({ tone: "success", text: "Deleted." });
    reload();
  }

  async function submit() {
    setSubmitting(true);
    setNotice(null);
    try {
      await apiRequest(`/folders/${folder.id}/submit`, { method: "POST" });
      setNotice({ tone: "success", text: "Folder submitted." });
      reload();
    } catch (submitError) {
      setNotice({ tone: "error", text: submitError.message });
    } finally {
      setSubmitting(false);
    }
  }

  const backHref = access.role === "OWNER" ? "/folders" : access.role === "FOCAL_PERSON" ? "/assigned-folders" : "/folder-monitoring";

  return (
    <>
      <PageHeader
        title={`${section.course.code} — ${section.course.title}`}
        subtitle={`${section.label} · ${section.semester} · ${section.teacher?.fullName ?? "No teacher"}`}
        actions={
          <>
            <Link href={backHref} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-navy">
              Back
            </Link>
            {access.canRequestEvidence && folder.status === "DRAFT" && progress.missing.length > 0 && (
              <Button variant="secondary" onClick={() => setEvidenceOpen(true)}>
                Request evidence
              </Button>
            )}
            {access.canSubmit && (
              <Button icon="check" disabled={progress.percent < 100} loading={submitting} onClick={submit}>
                Submit folder
              </Button>
            )}
          </>
        }
      />
      <StatGrid
        cards={[
          { label: "Completion", value: `${progress.percent}%`, hint: `${progress.completed} of ${progress.required} items` },
          { label: "Status", value: <FolderStateBadge state={folder.state} overdue={folder.overdue} /> },
          { label: "Deadline", value: folder.deadline ? formatDate(folder.deadline) : "Not set", hint: folder.overdue ? "The deadline has passed" : null },
          { label: "Submitted", value: folder.submittedAt ? formatDate(folder.submittedAt) : "Not yet" },
        ]}
      />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {!canEdit && access.role === "OWNER" && <Alert tone="info">This folder has been submitted and can no longer be changed.</Alert>}
      {access.role !== "OWNER" && <Alert tone="info">You are viewing this folder read-only. Only the course teacher can upload or change files.</Alert>}


      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card title="Folder completion" subtitle="Updated automatically as files are uploaded">
            <div className="space-y-3">
              <ProgressBar percent={progress.percent} wide />
              <MissingItems missing={progress.missing} />
              {access.canSubmit && progress.percent < 100 && <p className="text-xs text-slate-500">You can submit the folder once it reaches 100%.</p>}
            </div>
          </Card>
          <Card title="Reminders and evidence requests" bodyClassName="">
            {data.reminders.length === 0 ? (
              <EmptyState>No reminders yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.reminders.map((reminder) => (
                  <li key={reminder.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={reminder.type === "EVIDENCE_REQUEST" ? "amber" : "blue"}>{reminder.type === "EVIDENCE_REQUEST" ? "Evidence request" : "Automatic reminder"}</Badge>
                      <span className="text-xs text-slate-500">
                        {reminder.sentBy} · {formatDateTime(reminder.sentAt)}
                      </span>
                    </div>
                    {reminder.message && <p className="mt-1.5 text-sm text-slate-700">{reminder.message}</p>}
                    {Array.isArray(reminder.missingItems) && reminder.missingItems.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        {reminder.missingItems.length} items were missing: {reminder.missingItems.slice(0, 4).join(", ")}
                        {reminder.missingItems.length > 4 ? "…" : ""}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card className="lg:col-span-3" title="Course documents" subtitle="CDF, CLO document and course outline">
          <div className="divide-y divide-slate-100">
            {data.documents.map((document) => {
              const path = `/folders/${folder.id}/documents/${document.documentType}`;
              return (
                <FileRow
                  key={document.documentType}
                  label={document.label}
                  file={document.file}
                  canEdit={canEdit}
                  onError={showError}
                  onUpload={() => setUpload({ title: `${document.file ? "Replace" : "Upload"} ${document.label}`, kind: "document", current: document, path })}
                  onDelete={() => setRemoval({ title: `Delete ${document.label}`, message: `${document.file.name} will be deleted permanently.`, path })}
                />
              );
            })}
          </div>
        </Card>

      </div>

      <Card title="Assessments" subtitle="Four quizzes, four assignments, midterm and final, each with best, average and worst samples">
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {data.assessments.map((assessment) => (
            <AssessmentCard
              key={`${assessment.assessmentType}-${assessment.sequenceNumber}`}
              folderId={folder.id}
              assessment={assessment}
              canEdit={canEdit}
              setUpload={setUpload}
              setRemoval={setRemoval}
              onError={showError}
            />
          ))}
        </div>
      </Card>


      {upload && (
        <UploadModal
          title={upload.title}
          subtitle={upload.subtitle ?? `${section.course.code} · ${section.label}`}
          kind={upload.kind}
          current={upload.current}
          totalMarks={upload.totalMarks}
          onClose={() => setUpload(null)}
          onSave={saveUpload}
        />
      )}
      {removal && <ConfirmModal title={removal.title} message={removal.message} onClose={() => setRemoval(null)} onConfirm={confirmRemoval} />}
      {evidenceOpen && (
        <EvidenceRequestModal
          folder={{ folderId: folder.id, course: section.course, label: section.label, teacher: section.teacher, progress: { missingCount: progress.missing.length } }}
          onClose={() => setEvidenceOpen(false)}
          onSent={() => {
            setEvidenceOpen(false);
            setNotice({ tone: "success", text: "Evidence request sent to the teacher." });
            reload();
          }}
        />
      )}
    </>
  );
}

export default function FolderPage() {
  return (
    <RequirePermission anyOf={["folders.manage_own", "folders.monitor", "folders.view_assigned"]}>
      <FolderWorkspace />
    </RequirePermission>
  );
}
