"use client";

import { useState } from "react";
import { apiRequest, useApiData } from "../../lib/api";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { LoadingState } from "../ui/States";
import { WorkloadBar } from "./AllocationBadges";

export function AllocateModal({ section, onClose, onSaved }) {
  const { data, error } = useApiData(`/sections/${section.id}/candidates`);
  const [facultyMemberId, setFacultyMemberId] = useState(section.allocation?.facultyMember.id ?? "");
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await apiRequest(`/sections/${section.id}/allocation`, { method: "PUT", body: { facultyMemberId } });
      onSaved();
    } catch (requestError) {
      setMessage(requestError.fields?.facultyMemberId ?? requestError.message);
      setSaving(false);
    }
  }

  return (
    <Modal
      title={section.allocation ? "Change allocation" : "Allocate course"}
      subtitle={`${section.course.code} — ${section.course.title} · ${section.label} · ${section.course.creditHours} credit hours`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={saving} disabled={!facultyMemberId}>
            Allocate
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {!data ? (
        !error && <LoadingState />
      ) : (
        <div className="space-y-4">
          {message && <Alert tone="error">{message}</Alert>}
          <p className="text-sm text-slate-600">Faculty members are listed with their load this semester. A teacher can carry at most {data.maxCreditHours} credit hours.</p>
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {data.candidates.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No active faculty members in this department.</li>}
            {data.candidates.map((candidate) => (
              <li key={candidate.userId}>
                <label className={`flex items-center gap-3 px-4 py-3 text-sm ${candidate.eligible ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed opacity-60"}`}>
                  <input
                    type="radio"
                    name="faculty"
                    value={candidate.userId}
                    disabled={!candidate.eligible}
                    checked={facultyMemberId === candidate.userId}
                    onChange={() => setFacultyMemberId(candidate.userId)}
                    className="text-brand focus:ring-brand"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-slate-900">{candidate.fullName}</span>
                    <span className="block text-xs text-slate-500">
                      {candidate.designation} · {candidate.sections} section{candidate.sections === 1 ? "" : "s"}
                      {candidate.reason ? ` · ${candidate.reason}` : ` · ${candidate.projectedHours} CH after this`}
                    </span>
                  </span>
                  <WorkloadBar hours={candidate.creditHours} max={data.maxCreditHours} />
                </label>
              </li>
            ))}
          </ul>
          <Alert tone="info">The allocation takes effect immediately; no approval is needed (SRS FR64.4).</Alert>
        </div>
      )}
    </Modal>
  );
}
