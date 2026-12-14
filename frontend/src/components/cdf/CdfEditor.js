"use client";

import { useState } from "react";
import { BLOOM_DOMAINS, listText, parseList, parseNumbers, unitKey } from "../../lib/cdf";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CellInput, CellSelect, CellText, ItemStatusBadge, ProvenanceBadge, SectionTitle } from "./CdfParts";

// Commits a comma-separated list when the field loses focus, so typing "1, 2" is not interrupted.
function ListInput({ values, parse, onCommit, disabled, placeholder }) {
  const [text, setText] = useState(listText(values) === "—" ? "" : listText(values));
  if (disabled) return <span className="text-sm text-slate-800">{listText(values)}</span>;
  return (
    <input
      value={text}
      placeholder={placeholder}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => onCommit(parse(text))}
      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
    />
  );
}

// CLO identifiers follow their order (theory first, then lab); assessment entries follow their CLO.
function renumberClos(content, clos) {
  return {
    ...content,
    clos: clos.map((clo, index) => ({ ...clo, clo_id: `CLO-${index + 1}` })),
    assessment: clos.map((clo, index) => ({ clo_id: `CLO-${index + 1}`, tools: content.assessment.find((item) => item.clo_id === clo.clo_id)?.tools ?? [] })),
  };
}

function EvidenceTags({ ids }) {
  if (!ids?.length) return <span className="text-[11px] text-slate-400">no evidence</span>;
  return <span className="text-[11px] font-medium text-brand-accent">{ids.join(", ")}</span>;
}

function provenanceOf(provenance, type, id) {
  return provenance?.find((item) => item.type === type && String(item.id) === String(id))?.classification;
}

export function CdfEditor({ content, editable, onChange, newCourse, provenance, mappingType }) {
  const key = unitKey(content);
  const units = content[key] ?? [];
  const isCloSet = key === "units_used_for_mapping";
  const info = content.course_information ?? {};
  const mapping = mappingType ?? info.mapping_type ?? "GA";
  const set = (changes) => onChange({ ...content, ...changes });
  const setInfo = (changes) => set({ course_information: { ...info, ...changes } });
  const setUnit = (index, changes) => set({ [key]: units.map((unit, i) => (i === index ? { ...unit, ...changes } : unit)) });
  const setClo = (index, changes) => set({ clos: content.clos.map((clo, i) => (i === index ? { ...clo, ...changes } : clo)) });
  const unitsEditable = editable && !isCloSet;
  const hours = units.reduce((sum, unit) => sum + (Number(unit.teaching_hours) || 0), 0);
  const target = info.target_contact_hours ?? (info.credit_hours?.theory ? info.credit_hours.theory * 15 : null);

  function addClo(type) {
    const firstLab = content.clos.findIndex((clo) => clo.clo_type === "lab");
    const position = type === "theory" && firstLab >= 0 ? firstLab : content.clos.length;
    const created = { clo_id: "new", clo_type: type, statement: "", bloom_domain: type === "lab" ? "Psychomotor" : "Cognitive", bloom_level: type === "lab" ? "Mechanism" : "Understanding", units: [], mapping: [], status: "added", evidence_ids: [] };
    onChange(renumberClos(content, [...content.clos.slice(0, position), created, ...content.clos.slice(position)]));
  }

  function removeClo(index) {
    onChange(renumberClos(content, content.clos.filter((_, i) => i !== index)));
  }

  return (
    <div className="space-y-2">
      <SectionTitle>Course information</SectionTitle>
      <div className="grid gap-x-6 gap-y-2 rounded-md border border-slate-200 p-4 text-sm sm:grid-cols-2">
        <Info label="Course code" value={info.code_status && info.code === "TO BE ASSIGNED" ? "To be assigned by the department" : info.code} />
        <Info label="Course title" value={editable && newCourse ? <CellInput value={info.title} onChange={(title) => setInfo({ title })} /> : info.title} />
        <Info label="Credit hours" value={info.credit_hours?.raw ?? "—"} />
        <Info label="Program" value={info.program ?? "—"} />
        <Info label="Based on institutional CDF" value={info.based_on_cdf_version ? `Version ${info.based_on_cdf_version}` : "—"} />
        <Info label="Total contact hours" value={isCloSet ? (info.total_contact_hours ?? "—") : `${hours}${target ? ` (target ${target})` : ""}`} warn={!isCloSet && target && hours !== target} />
      </div>

      <SectionTitle>Prerequisites</SectionTitle>
      {editable && newCourse ? (
        <ListInput
          values={(info.prerequisites ?? []).map((item) => item.code)}
          placeholder="Course codes, e.g. CSC241, CSC291"
          parse={(text) => parseList(text).map((code) => code.toUpperCase())}
          onCommit={(codes) => setInfo({ prerequisites: codes.map((code) => (info.prerequisites ?? []).find((item) => item.code === code) ?? { code, title: null, in_dataset: false }) })}
        />
      ) : (
        <p className="text-sm text-slate-800">{(info.prerequisites ?? []).map((item) => `${item.code}${item.title ? ` – ${item.title}` : ""}`).join(", ") || "None"}</p>
      )}

      {!isCloSet && (
        <>
          <SectionTitle actions={editable && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ objectives: [...(content.objectives ?? []), ""] })}>Objective</Button>}>Course objectives</SectionTitle>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            {(content.objectives ?? []).map((objective, index) => (
              <li key={index}>
                <div className="flex items-start gap-2">
                  <div className="flex-1">
                    <CellText value={objective} disabled={!editable} rows={1} onChange={(value) => set({ objectives: content.objectives.map((item, i) => (i === index ? value : item)) })} />
                  </div>
                  {editable && <RemoveButton onClick={() => set({ objectives: content.objectives.filter((_, i) => i !== index) })} />}
                </div>
              </li>
            ))}
          </ol>
          {!(content.objectives ?? []).length && <p className="text-sm text-slate-500">No objectives.</p>}

          <SectionTitle>Course contents</SectionTitle>
          <CellText value={content.contents} disabled={!editable} rows={4} onChange={(contents) => set({ contents })} />
        </>
      )}

      <SectionTitle
        actions={unitsEditable && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ units: [...units, { unit: units.length + 1, topics: "", teaching_hours: 0, status: "added", change_note: null, evidence_ids: [] }] })}>Unit</Button>}
      >
        {isCloSet ? "Units used for CLO mapping" : "Unit-wise major topics and teaching hours"}
      </SectionTitle>
      <Table headers={["Unit", "Topics", "Teaching hours", "Status", "Change note / evidence", ""]}>
        {units.map((unit, index) => (
          <tr key={index} className="border-t border-slate-100 align-top">
            <td className="px-3 py-2 font-medium">{index + 1}</td>
            <td className="min-w-72 px-3 py-2">
              <CellText value={unit.topics} disabled={!unitsEditable} onChange={(topics) => setUnit(index, { topics })} />
            </td>
            <td className="w-28 px-3 py-2">
              <CellInput type="number" min="0" max="60" step="0.5" value={unit.teaching_hours ?? ""} disabled={!unitsEditable} onChange={(value) => setUnit(index, { teaching_hours: value === "" ? null : Number(value) })} />
            </td>
            <td className="px-3 py-2">
              {unitsEditable ? <CellSelect value={unit.status ?? "added"} options={["retained", "revised", "added"]} onChange={(status) => setUnit(index, { status })} /> : <ItemStatusBadge status={unit.status} />}
              <div className="mt-1">
                <ProvenanceBadge classification={provenanceOf(provenance, "unit", unit.unit)} />
              </div>
            </td>
            <td className="min-w-48 px-3 py-2">
              <CellText value={unit.change_note} disabled={!unitsEditable} rows={1} onChange={(change_note) => setUnit(index, { change_note })} />
              <EvidenceTags ids={unit.evidence_ids} />
              {unit.faculty_edited && <Badge tone="blue">Edited by faculty</Badge>}
            </td>
            <td className="px-3 py-2 text-right">{unitsEditable && <RemoveButton onClick={() => set({ [key]: units.filter((_, i) => i !== index).map((item, i) => ({ ...item, unit: i + 1 })) })} />}</td>
          </tr>
        ))}
      </Table>

      {["theory", "lab"].map((type) => {
        const rows = content.clos.map((clo, index) => ({ clo, index })).filter(({ clo }) => clo.clo_type === type);
        return (
          <div key={type}>
            <SectionTitle actions={editable && <Button size="sm" variant="secondary" icon="plus" onClick={() => addClo(type)}>{type === "lab" ? "Lab CLO" : "Theory CLO"}</Button>}>
              {`Mapping of CLOs and ${mapping}s (${type === "lab" ? "lab" : "theory"})`}
            </SectionTitle>
            <Table headers={["CLO", "Unit #", "Course learning outcome", "Bloom domain", "Bloom level", mapping, "Status", ""]}>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-4 text-center text-sm text-slate-500">
                    No {type} CLOs.
                  </td>
                </tr>
              )}
              {rows.map(({ clo, index }) => (
                <tr key={`${clo.clo_id}-${index}`} className="border-t border-slate-100 align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{clo.clo_id}</td>
                  <td className="w-24 px-3 py-2">
                    <ListInput key={`u-${clo.clo_id}-${listText(clo.units)}`} values={clo.units} parse={parseNumbers} disabled={!editable} onCommit={(value) => setClo(index, { units: value })} />
                  </td>
                  <td className="min-w-72 px-3 py-2">
                    <CellText value={clo.statement} disabled={!editable} onChange={(statement) => setClo(index, { statement })} />
                    <EvidenceTags ids={clo.evidence_ids} />
                    {clo.faculty_edited && <Badge tone="blue">Edited by faculty</Badge>}
                  </td>
                  <td className="px-3 py-2">
                    <CellSelect value={clo.bloom_domain} options={Object.keys(BLOOM_DOMAINS)} disabled={!editable} onChange={(bloom_domain) => setClo(index, { bloom_domain, bloom_level: BLOOM_DOMAINS[bloom_domain][0] })} />
                  </td>
                  <td className="px-3 py-2">
                    <CellSelect value={clo.bloom_level} options={BLOOM_DOMAINS[clo.bloom_domain] ?? BLOOM_DOMAINS.Cognitive} disabled={!editable} onChange={(bloom_level) => setClo(index, { bloom_level })} />
                  </td>
                  <td className="w-24 px-3 py-2">
                    <ListInput key={`m-${clo.clo_id}-${listText(clo.mapping)}`} values={clo.mapping} parse={parseNumbers} disabled={!editable} onCommit={(value) => setClo(index, { mapping: value })} />
                    <p className="mt-1 text-[11px] text-amber-700">needs confirmation</p>
                  </td>
                  <td className="px-3 py-2">
                    {editable ? <CellSelect value={clo.status ?? "added"} options={["retained", "revised", "added"]} onChange={(status) => setClo(index, { status })} /> : <ItemStatusBadge status={clo.status} />}
                    <div className="mt-1">
                      <ProvenanceBadge classification={provenanceOf(provenance, "clo", clo.clo_id)} />
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right">{editable && <RemoveButton onClick={() => removeClo(index)} />}</td>
                </tr>
              ))}
            </Table>
          </div>
        );
      })}

      <SectionTitle>CLO assessment mechanism</SectionTitle>
      <Table headers={["CLO", "Assessment tools"]}>
        {content.clos.map((clo) => {
          const entry = content.assessment.find((item) => item.clo_id === clo.clo_id) ?? { clo_id: clo.clo_id, tools: [] };
          return (
            <tr key={clo.clo_id} className="border-t border-slate-100">
              <td className="w-24 px-3 py-2 font-medium">{clo.clo_id}</td>
              <td className="px-3 py-2">
                <ListInput
                  key={`a-${clo.clo_id}-${listText(entry.tools)}`}
                  values={entry.tools}
                  parse={parseList}
                  disabled={!editable}
                  placeholder="e.g. Quizzes, Assignments, Mid Term Exam, Final Term Exam"
                  onCommit={(tools) => set({ assessment: [...content.assessment.filter((item) => item.clo_id !== clo.clo_id), { clo_id: clo.clo_id, tools }].sort((a, b) => a.clo_id.localeCompare(b.clo_id, undefined, { numeric: true })) })}
                />
              </td>
            </tr>
          );
        })}
      </Table>

      {!isCloSet && (
        <>
          <SectionTitle actions={editable && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ references: [...(content.references ?? []), { citation: "", kind: "textbook" }] })}>Reference</Button>}>
            Text and reference books
          </SectionTitle>
          <Table headers={["Type", "Citation", "Evidence", ""]}>
            {(content.references ?? []).map((reference, index) => (
              <tr key={index} className="border-t border-slate-100 align-top">
                <td className="w-32 px-3 py-2">
                  <CellSelect value={reference.kind ?? "textbook"} options={["textbook", "reference"]} disabled={!editable} onChange={(kind) => set({ references: content.references.map((item, i) => (i === index ? { ...item, kind } : item)) })} />
                </td>
                <td className="px-3 py-2">
                  <CellText value={reference.citation} disabled={!editable} rows={1} onChange={(citation) => set({ references: content.references.map((item, i) => (i === index ? { ...item, citation } : item)) })} />
                </td>
                <td className="w-24 px-3 py-2">
                  <EvidenceTags ids={reference.evidence_id ? [reference.evidence_id] : []} />
                </td>
                <td className="px-3 py-2 text-right">{editable && <RemoveButton onClick={() => set({ references: content.references.filter((_, i) => i !== index) })} />}</td>
              </tr>
            ))}
          </Table>
        </>
      )}

      <SectionTitle actions={editable && <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ proposed_additions: [...(content.proposed_additions ?? []), { topic: "", justification: "", evidence_ids: [] }] })}>Addition</Button>}>
        Proposed additions and modifications
      </SectionTitle>
      <Table headers={["Topic", "Justification", "Evidence", ""]}>
        {(content.proposed_additions ?? []).map((addition, index) => (
          <tr key={index} className="border-t border-slate-100 align-top">
            <td className="min-w-48 px-3 py-2">
              <CellText value={addition.topic} disabled={!editable} rows={1} onChange={(topic) => set({ proposed_additions: content.proposed_additions.map((item, i) => (i === index ? { ...item, topic } : item)) })} />
            </td>
            <td className="px-3 py-2">
              <CellText value={addition.justification} disabled={!editable} onChange={(justification) => set({ proposed_additions: content.proposed_additions.map((item, i) => (i === index ? { ...item, justification } : item)) })} />
            </td>
            <td className="px-3 py-2">
              <EvidenceTags ids={addition.evidence_ids} />
              <div className="mt-1">
                <ProvenanceBadge classification={provenanceOf(provenance, "addition", addition.topic)} />
              </div>
            </td>
            <td className="px-3 py-2 text-right">{editable && <RemoveButton onClick={() => set({ proposed_additions: content.proposed_additions.filter((_, i) => i !== index) })} />}</td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function Info({ label, value, warn }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <div className={`font-medium ${warn ? "text-amber-700" : "text-slate-900"}`}>{value ?? "—"}</div>
    </div>
  );
}

function Table({ headers, children }) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            {headers.map((header, index) => (
              <th key={index} className="px-3 py-2">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function RemoveButton({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="text-xs text-red-600 hover:underline" aria-label="Remove">
      Remove
    </button>
  );
}
