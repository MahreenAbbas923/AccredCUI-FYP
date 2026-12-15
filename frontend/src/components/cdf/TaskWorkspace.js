"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { apiDownload, apiRequest, useApiData } from "../../lib/api";
import { TASK_TYPE_LABELS } from "../../lib/cac";
import { GENERATION_MODES, KIND_LABELS, SOURCE_LABELS, aiErrorMessage } from "../../lib/cdf";
import { formatDate, formatDateTime } from "../../lib/format";
import { ProgressBar, TaskStatusBadge } from "../cac/TaskBadges";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Checkbox, SelectInput } from "../ui/FormField";
import { Modal } from "../ui/Modal";
import { PageHeader } from "../ui/PageHeader";
import { ErrorState, LoadingState } from "../ui/States";
import { CdfEditor } from "./CdfEditor";
import { CdfStatusBadge, DraftNotice, Tabs, TextArea } from "./CdfParts";
import { ComparisonView } from "./ComparisonView";
import { ExplanationPanel } from "./ExplanationPanel";
import { ReviewPanel } from "./ReviewPanel";
import { TopicPreview } from "./TopicPreview";
import { ValidationReport } from "./ValidationReport";

// Runs one request at a time; a second click while a request is running is ignored.
function useSingleFlight() {
  const running = useRef(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  async function run(name, work) {
    if (running.current) return null;
    running.current = true;
    setBusy(name);
    setError(null);
    try {
      return await work();
    } catch (caught) {
      setError(caught);
      return null;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }
  return { busy, error, setError, run };
}

function ErrorMessage({ error }) {
  if (!error) return null;
  return (
    <Alert tone="error">
      {aiErrorMessage(error)}
      {error.problems?.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {error.problems.slice(0, 8).map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
}

function AiStatus({ ai }) {
  if (!ai.configured || !ai.ready) return <Alert tone="warning">AI service unavailable: {ai.message ?? "not ready"} Manual preparation and the review workflow still work; validation needs the AI service.</Alert>;
  if (ai.mock) return <Alert tone="warning">The AI service is in mock mode (development/testing only): Generate replays saved drafts and does not call Gemini.</Alert>;
  if (!ai.providerConfigured) return <Alert tone="warning">Gemini is not configured on the AI service (GEMINI_API_KEY / GEMINI_MODEL). Validation and topic preview still work.</Alert>;
  return null;
}

function TaskSummary({ task, kind }) {
  return (
    <Card title="Assigned task" subtitle={`${TASK_TYPE_LABELS[task.taskType]} · prepares the course ${KIND_LABELS[kind]}`}>
      <div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Course</p>
          <p className="font-medium text-slate-900">
            {task.course.code} – {task.course.title}
          </p>
          <p className="text-xs text-slate-500">
            {task.course.creditHours} · prerequisites: {task.course.prerequisites.map((item) => item.code).join(", ") || "none"}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Assigned to</p>
          <p className="font-medium text-slate-900">{task.assignedTo.fullName}</p>
          <p className="text-xs text-slate-500">due {formatDate(task.deadline)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Task status</p>
          <div className="mt-1 flex items-center gap-3">
            <TaskStatusBadge task={task} />
            <ProgressBar value={task.progress} />
          </div>
        </div>
        <div>
          <p className="text-xs text-slate-500">CAC Head&apos;s note</p>
          <p className="text-slate-700">{task.note ?? "—"}</p>
        </div>
      </div>
    </Card>
  );
}

function GeneratePanel({ data, onCreated }) {
  const { task, kind, programs, institutional, ai } = data;
  const [programId, setProgramId] = useState(programs[0]?.id ?? "");
  const program = programs.find((item) => item.id === programId);
  const versions = institutional.items.filter((item) => item.course_code === task.course.code && (!program || item.programs.includes(program.aiCode)));
  const [mode, setMode] = useState(kind === "CLO_SET" ? "clos" : versions.length ? "revision" : "new_course");
  const [version, setVersion] = useState("");
  const [requirements, setRequirements] = useState("");
  const [refineAttempts, setRefineAttempts] = useState(0);
  const [useCache, setUseCache] = useState(true);
  const [topics, setTopics] = useState(null);
  const { busy, error, run } = useSingleFlight();
  const needsInstitutional = mode !== "new_course";
  const missingCdf = needsInstitutional && versions.length === 0;
  const aiUsable = ai.ready && (ai.mock || ai.providerConfigured);

  const generate = () =>
    run("generate", async () => {
      const result = await apiRequest(`/cac/tasks/${task.id}/cdf/generate`, { method: "POST", body: { mode, programId, version: version || null, requirements, refineAttempts, useCache } });
      onCreated(result);
    });
  const manual = (startFrom) =>
    run(`manual-${startFrom}`, async () => {
      const result = await apiRequest(`/cac/tasks/${task.id}/cdf/manual`, { method: "POST", body: { startFrom, programId, version: version || null } });
      onCreated(result);
    });
  const preview = () =>
    run("topics", async () => {
      setTopics(await apiRequest(`/cac/tasks/${task.id}/cdf/topics`, { method: "POST", body: { mode, programId, version: version || null, query: requirements || task.course.title } }));
    });

  return (
    <>
      <Card title={kind === "CLO_SET" ? "Prepare the CLOs" : "Prepare the CDF"} subtitle="AI-assisted or manual. Every result is a draft for CAC Head review.">
        <div className="space-y-4">
          <AiStatus ai={ai} />
          {kind === "CDF" && (
            <div className="grid gap-3 md:grid-cols-2">
              {["revision", "new_course"].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={`rounded-lg border p-4 text-left transition-colors ${mode === value ? "border-brand bg-brand-light ring-1 ring-brand" : "border-slate-200 bg-white hover:border-slate-300"}`}
                >
                  <p className="text-sm font-semibold text-slate-900">{GENERATION_MODES[value].label}</p>
                  <p className="mt-1 text-xs text-slate-600">{GENERATION_MODES[value].help}</p>
                </button>
              ))}
            </div>
          )}
          {kind === "CLO_SET" && <p className="text-sm text-slate-600">{GENERATION_MODES.clos.help}</p>}
          <div className="grid gap-4 md:grid-cols-3">
            <SelectInput label="Program" value={programId} options={programs.map((item) => ({ value: item.id, label: `${item.code} – ${item.name}` }))} onChange={(event) => setProgramId(event.target.value)} />
            {needsInstitutional && (
              <SelectInput
                label="Institutional CDF version"
                value={version}
                placeholder={versions.length ? "Latest available" : "No institutional CDF found"}
                options={versions.map((item) => ({ value: item.cdf_version ?? "", label: `Version ${item.cdf_version ?? "?"}` }))}
                hint={institutional.error ?? undefined}
                onChange={(event) => setVersion(event.target.value)}
              />
            )}
            <SelectInput
              label="Automatic refinement"
              value={String(refineAttempts)}
              hint="Off by default. Each attempt is one extra Gemini request."
              options={[{ value: "0", label: "Off" }, { value: "1", label: "1 attempt" }, { value: "2", label: "2 attempts" }]}
              onChange={(event) => setRefineAttempts(Number(event.target.value))}
            />
          </div>
          {missingCdf && <Alert tone="info">This course has no institutional CDF for the selected program. {kind === "CDF" ? "Use “Generate a CDF (no institutional CDF)” or start manually." : "Start the CLOs manually."}</Alert>}
          <TextArea
            label={mode === "new_course" ? "Desired topics" : "Additional academic requirements and modernization instructions (optional)"}
            required={mode === "new_course"}
            value={requirements}
            rows={4}
            maxLength={2000}
            hint="Separate topics with commas, e.g. automated testing, DevOps, software metrics. Validation checks that each requested topic is covered."
            onChange={(event) => setRequirements(event.target.value)}
          />
          <Checkbox checked={useCache} onChange={(event) => setUseCache(event.target.checked)} label="Reuse the saved response if this exact request was generated before (saves quota)" />
          <ErrorMessage error={error} />
          {busy === "generate" && <Alert tone="info">Retrieving institutional evidence, generating with Gemini and validating. This can take one to two minutes – keep this page open.</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button icon="chart" onClick={generate} loading={busy === "generate"} disabled={Boolean(busy) || !aiUsable || missingCdf || (mode === "new_course" && !requirements.trim())}>
              Generate with AI
            </Button>
            <Button variant="secondary" onClick={preview} loading={busy === "topics"} disabled={Boolean(busy) || !ai.ready || missingCdf}>
              Preview topic recommendations (no Gemini quota)
            </Button>
            <span className="mx-1 hidden w-px bg-slate-200 sm:block" />
            {!missingCdf && (
              <Button variant="secondary" onClick={() => manual("institutional")} loading={busy === "manual-institutional"} disabled={Boolean(busy) || !ai.ready}>
                Start manually from the institutional CDF
              </Button>
            )}
            <Button variant="secondary" onClick={() => manual("blank")} loading={busy === "manual-blank"} disabled={Boolean(busy)}>
              Start manually (blank)
            </Button>
          </div>
        </div>
      </Card>
      {topics && (
        <Card title="Topic recommendations" subtitle="hybrid retrieval and curriculum graph · no Gemini call">
          <TopicPreview result={topics} />
        </Card>
      )}
    </>
  );
}

function RefineModal({ busy, onClose, onConfirm }) {
  const [attempts, setAttempts] = useState(1);
  return (
    <Modal
      title="Refine with AI"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => onConfirm(attempts)}>
            Refine
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <p>The current validation errors and warnings are sent to Gemini with this draft, asking it to correct them and keep everything else. A new version is kept only if it has fewer issues; the current version stays in the history.</p>
        <Alert tone="warning">This uses Gemini API quota ({attempts} request{attempts > 1 ? "s" : ""}). Manual edits and validation do not.</Alert>
        <SelectInput label="Attempts" value={String(attempts)} options={[{ value: "1", label: "1" }, { value: "2", label: "2" }]} onChange={(event) => setAttempts(Number(event.target.value))} />
      </div>
    </Modal>
  );
}

// Remounted (key) whenever the saved version changes, so the edit copy always starts from the saved content.
// Tab and notice live in the parent so they survive that remount.
function DocumentWorkspace({ detail, onDetail, tab, setTab, notice, setNotice }) {
  const { current, document, actions } = detail;
  const [content, setContent] = useState(current.content);
  const [refineOpen, setRefineOpen] = useState(false);
  const { busy, error, run } = useSingleFlight();
  const dirty = JSON.stringify(content) !== JSON.stringify(current.content);
  const report = current.validationReport;
  const base = `/cac/cdf/${document.id}`;

  async function save() {
    const next = await apiRequest(`${base}/content`, { method: "PUT", body: { versionId: current.id, baseHash: current.contentHash, content } });
    return next;
  }

  const saveOnly = () =>
    run("save", async () => {
      const next = await save();
      setNotice("Changes saved. Validate again before submitting.");
      onDetail(next);
    });
  const validate = () =>
    run("validate", async () => {
      if (dirty) await save();
      const next = await apiRequest(`${base}/validate`, { method: "POST" });
      setNotice("Validation finished (no Gemini quota used).");
      setTab("validation");
      onDetail(next);
    });
  const refine = (attempts) =>
    run("refine", async () => {
      const result = await apiRequest(`${base}/refine`, { method: "POST", body: { versionId: current.id, attempts } });
      setRefineOpen(false);
      setNotice(result.refined ? `Refined: version ${result.current.versionNumber} created.` : "Refinement did not reduce the issues; the draft was kept unchanged.");
      onDetail(result);
    });
  const action = async (name, body) => {
    const result = await run(name, async () => apiRequest(`${base}/${name}`, { method: "POST", body: body ?? {} }));
    if (result) {
      onDetail(result);
      setNotice(null);
    }
    return Boolean(result);
  };

  const tabs = [
    { value: "document", label: document.kind === "CLO_SET" ? "CLOs" : "CDF" },
    { value: "validation", label: "Academic validation", count: report ? report.counts.issues : null },
    { value: "explanation", label: "Evidence & explanation" },
    { value: "comparison", label: "Comparison" },
    { value: "review", label: "Review & history", count: detail.comments.length || null },
  ];

  return (
    <Card bodyClassName="">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-slate-900">
            {KIND_LABELS[document.kind]} · {document.program.code}
          </span>
          <CdfStatusBadge status={current.status} />
          <span className="text-xs text-slate-500">
            version {current.versionNumber} · {SOURCE_LABELS[current.source]} · updated {formatDateTime(current.updatedAt)}
          </span>
          {document.hasApprovedVersion && current.status !== "APPROVED" && <span className="text-xs text-emerald-700">an approved version is kept</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.canEdit && dirty && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setContent(current.content)} disabled={Boolean(busy)}>
                Discard changes
              </Button>
              <Button size="sm" onClick={saveOnly} loading={busy === "save"} disabled={Boolean(busy)}>
                Save changes
              </Button>
            </>
          )}
          {actions.canValidate && (
            <Button size="sm" variant="secondary" icon="check" onClick={validate} loading={busy === "validate"} disabled={Boolean(busy)}>
              {dirty ? "Save and validate" : "Validate"}
            </Button>
          )}
          {actions.canRefine && document.origin !== "MANUAL" && (
            <Button size="sm" variant="secondary" onClick={() => setRefineOpen(true)} disabled={Boolean(busy) || dirty} title={dirty ? "Save your changes first" : undefined}>
              Refine with AI
            </Button>
          )}
          <Button size="sm" variant="secondary" icon="file" onClick={() => apiDownload(`${base}/export`)} disabled={Boolean(busy)}>
            Export PDF
          </Button>
        </div>
      </div>
      <div className="space-y-3 px-4 pt-4">
        <DraftNotice status={current.status} />
        {current.aiResult?.mock && <Alert tone="warning">This version came from mock mode (replayed content), not a new Gemini generation.</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}
        <ErrorMessage error={error} />
        {dirty && <Alert tone="info">You have unsaved changes. Validation results refer to the saved version.</Alert>}
      </div>
      <div className="mt-3">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </div>
      <div className="p-5">
        {tab === "document" && (
          <CdfEditor content={content} editable={actions.canEdit} onChange={setContent} newCourse={false} provenance={report?.provenance?.items} mappingType={content.course_information?.mapping_type} />
        )}
        {tab === "validation" && <ValidationReport report={report} fresh={current.validationFresh} canValidate={actions.canValidate} validating={busy === "validate"} onValidate={validate} />}
        {tab === "explanation" && <ExplanationPanel aiResult={current.aiResult} report={report} />}
        {tab === "comparison" && <ComparisonView comparison={detail.comparison} originalLabel={detail.originalLabel} />}
        {tab === "review" && <ReviewPanel data={detail} busy={busy} onAction={action} />}
      </div>
      {refineOpen && <RefineModal busy={busy === "refine"} onClose={() => setRefineOpen(false)} onConfirm={refine} />}
    </Card>
  );
}

export function TaskWorkspace({ taskId, backHref, backLabel }) {
  const { data, error, reload } = useApiData(`/cac/tasks/${taskId}/cdf`);
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState("document");
  const [notice, setNotice] = useState(null);
  if (!data) return error ? <ErrorState error={error} /> : <LoadingState />;
  const document = detail ?? data.document;
  const { task, kind } = data;

  return (
    <>
      <PageHeader
        title={`${TASK_TYPE_LABELS[task.taskType]} · ${task.course.code}`}
        subtitle={`${task.course.title} · AI-assisted CLO/CDF preparation`}
        actions={
          <Link href={backHref} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-navy">
            {backLabel}
          </Link>
        }
      />
      <TaskSummary task={task} kind={kind} />
      {data.accessNote && !data.canReview && <Alert tone="info">{data.accessNote}</Alert>}
      {document ? (
        <DocumentWorkspace key={`${document.current.id}-${document.current.contentHash}-${document.current.status}`} detail={document} onDetail={setDetail} tab={tab} setTab={setTab} notice={notice} setNotice={setNotice} />
      ) : data.canPrepare ? (
        <GeneratePanel
          data={data}
          onCreated={() => {
            setDetail(null);
            setNotice("Draft created. Review the tables, edit where needed, validate and submit it to the CAC Head.");
            reload();
          }}
        />
      ) : (
        <Card>
          <p className="text-sm text-slate-600">The assigned CAC member has not started the {KIND_LABELS[kind]} for this task yet.</p>
        </Card>
      )}
    </>
  );
}
