// PDF export of a CLO/CDF version in the layout of the institutional COMSATS CDF (portrait A4, wrapped tables).
// Reuses the PDF primitives of utils/pdf-writer.js; no extra packages.
import { encode, serialize, textWidth } from "../utils/pdf-writer.js";

const PAGE = { width: 595, height: 842, margin: 40 };
const WIDTH = PAGE.width - PAGE.margin * 2;
const COLORS = { navy: [0.118, 0.227, 0.373], text: [0.12, 0.16, 0.22], muted: [0.39, 0.45, 0.53], border: [0.75, 0.79, 0.84], head: [0.91, 0.93, 0.96], red: [0.75, 0.1, 0.1], green: [0.05, 0.45, 0.3] };
const color = ([r, g, b]) => `${r} ${g} ${b}`;

function wrap(text, width, size, bold = false) {
  const lines = [];
  for (const paragraph of String(text ?? "").split(/\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= width) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      while (textWidth(line, size, bold) > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && textWidth(line.slice(0, cut), size, bold) > width) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

function createDocument({ banner, bannerTone, footer }) {
  const pages = [];
  let ops;
  let top;
  const bottom = PAGE.height - PAGE.margin - 18;
  const y = (value) => (PAGE.height - value).toFixed(2);

  function text(x, at, value, { size = 9, bold = false, fill = COLORS.text } = {}) {
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color(fill)} rg ${x.toFixed(2)} ${y(at)} Td (${encode(value)}) Tj ET`);
  }
  function rect(x, at, w, h, fill) {
    ops.push(`${color(fill)} rg ${x.toFixed(2)} ${y(at + h)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
  function box(x, at, w, h) {
    ops.push(`${color(COLORS.border)} RG 0.5 w ${x.toFixed(2)} ${y(at + h)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }
  function addPage() {
    ops = [];
    pages.push(ops);
    top = PAGE.margin;
    text(PAGE.margin, top + 8, banner, { size: 8, bold: true, fill: bannerTone });
    top += 18;
  }
  function ensure(height) {
    if (top + height > bottom) addPage();
  }

  addPage();
  return {
    title(value, subtitle) {
      text(PAGE.margin, top + 14, value, { size: 15, bold: true, fill: COLORS.navy });
      top += 22;
      if (subtitle) {
        text(PAGE.margin, top + 8, subtitle, { size: 9, fill: COLORS.muted });
        top += 16;
      }
    },
    heading(value) {
      ensure(40);
      top += 8;
      text(PAGE.margin, top + 10, value, { size: 11, bold: true, fill: COLORS.navy });
      top += 16;
    },
    paragraph(value, { size = 9, fill = COLORS.text } = {}) {
      for (const line of wrap(value, WIDTH, size)) {
        ensure(size + 4);
        text(PAGE.margin, top + size, line, { size, fill });
        top += size + 3;
      }
      top += 3;
    },
    table(columns, rows) {
      const widths = columns.map((column) => column.width * WIDTH);
      const size = 8;
      const lineHeight = size + 3;
      const header = () => {
        const height = Math.max(...columns.map((column, index) => wrap(column.header, widths[index] - 8, size, true).length)) * lineHeight + 6;
        ensure(height + lineHeight + 6);
        let x = PAGE.margin;
        columns.forEach((column, index) => {
          rect(x, top, widths[index], height, COLORS.head);
          box(x, top, widths[index], height);
          wrap(column.header, widths[index] - 8, size, true).forEach((line, lineIndex) => text(x + 4, top + 4 + size + lineIndex * lineHeight, line, { size, bold: true }));
          x += widths[index];
        });
        top += height;
      };
      header();
      if (rows.length === 0) {
        this.paragraph("None.", { fill: COLORS.muted });
        return;
      }
      for (const row of rows) {
        const cells = row.map((cell, index) => wrap(cell ?? "", widths[index] - 8, size));
        const height = Math.max(...cells.map((lines) => lines.length)) * lineHeight + 6;
        if (top + height > bottom) {
          addPage();
          header();
        }
        let x = PAGE.margin;
        cells.forEach((lines, index) => {
          box(x, top, widths[index], height);
          lines.forEach((line, lineIndex) => text(x + 4, top + 4 + size + lineIndex * lineHeight, line, { size }));
          x += widths[index];
        });
        top += height;
      }
      top += 6;
    },
    finish(title) {
      pages.forEach((page, index) => {
        const label = `Page ${index + 1} of ${pages.length}`;
        page.push(`BT /F1 7.5 Tf ${color(COLORS.muted)} rg ${PAGE.margin} ${PAGE.margin - 14} Td (${encode(footer)}) Tj ET`);
        page.push(`BT /F1 7.5 Tf ${color(COLORS.muted)} rg ${(PAGE.width - PAGE.margin - textWidth(label, 7.5)).toFixed(2)} ${PAGE.margin - 14} Td (${encode(label)}) Tj ET`);
      });
      return serialize(pages, title, PAGE);
    },
  };
}

const list = (values) => (values?.length ? values.join(", ") : "—");
const dateText = (date) => (date ? new Date(date).toISOString().slice(0, 10) : "—");

export function buildCdfPdf({ document, version }) {
  const content = version.content ?? {};
  const info = content.course_information ?? {};
  const approved = version.status === "APPROVED";
  const banner = approved
    ? `APPROVED VERSION ${version.versionNumber} - approved by ${version.reviewedBy?.fullName ?? "reviewer"} on ${dateText(version.reviewedAt)}`
    : `DRAFT - NOT ACADEMICALLY APPROVED (version ${version.versionNumber}, ${version.status.toLowerCase()})${version.source?.startsWith("AI") ? " - contains AI-generated content requiring academic review" : ""}`;
  const pdf = createDocument({ banner, bannerTone: approved ? COLORS.green : COLORS.red, footer: `COMSATS University Islamabad - ${document.department?.name ?? "Department of Computer Science"} - AccredCUI` });
  const isCloSet = document.kind === "CLO_SET";
  pdf.title(isCloSet ? "Course Learning Outcomes" : "Course Description Form (CDF)", `${document.program?.name ?? ""} (${document.program?.code ?? ""})`);

  pdf.heading("Course Information");
  pdf.table(
    [{ header: "Field", width: 0.3 }, { header: "Value", width: 0.7 }],
    [
      ["Course Code", document.course?.code ?? `${info.code ?? "TO BE ASSIGNED"} (to be assigned by the department)`],
      ["Course Title", info.title ?? document.title],
      ["Credit Hours", info.credit_hours?.raw ?? "—"],
      ["Lecture Hours/Week", info.credit_hours?.theory != null ? String(info.credit_hours.theory) : "—"],
      ["Lab Hours/Week", info.credit_hours?.lab != null ? String(info.credit_hours.lab * 3) : "—"],
      ["Pre-Requisites", (info.prerequisites ?? []).map((item) => `${item.code}${item.title ? ` - ${item.title}` : ""}`).join(", ") || "None"],
      ["Based on CDF version", info.based_on_cdf_version ?? document.basedOnCdfVersion ?? "—"],
    ],
  );

  if (!isCloSet) {
    pdf.heading("Course Objectives");
    (content.objectives ?? []).forEach((objective) => pdf.paragraph(`• ${objective}`));
    if (!(content.objectives ?? []).length) pdf.paragraph("None recorded.");
    pdf.heading("Course Contents");
    pdf.paragraph(content.contents || "—");
  }

  const units = isCloSet ? content.units_used_for_mapping ?? [] : content.units ?? [];
  pdf.heading(isCloSet ? "Units used for CLO mapping" : "Unit-wise Major Topics");
  pdf.table(
    [{ header: "Unit", width: 0.08 }, { header: "Topic", width: 0.62 }, { header: "No. of Teaching Hours", width: 0.15 }, { header: "Status", width: 0.15 }],
    units.map((unit) => [String(unit.unit), unit.topics, unit.teaching_hours != null ? String(unit.teaching_hours) : "—", unit.status ?? ""]),
  );
  if (!isCloSet) pdf.paragraph(`Total Contact Hours: ${units.reduce((sum, unit) => sum + (Number(unit.teaching_hours) || 0), 0)}`, { size: 9 });

  const clos = content.clos ?? [];
  const mappingType = info.mapping_type ?? "GA";
  for (const [label, type] of [["Theory", "theory"], ["Lab", "lab"]]) {
    const rows = clos.filter((clo) => clo.clo_type === type);
    if (!rows.length) continue;
    pdf.heading(`Mapping of CLOs and ${mappingType}s (${label})`);
    pdf.table(
      [{ header: "Sr.#", width: 0.07 }, { header: "Unit #", width: 0.1 }, { header: "Course Learning Outcomes", width: 0.48 }, { header: "Bloom Taxonomy Learning Level", width: 0.2 }, { header: mappingType, width: 0.15 }],
      rows.map((clo) => [clo.clo_id, list(clo.units), clo.statement, `${clo.bloom_level} (${clo.bloom_domain})`, list(clo.mapping)]),
    );
  }

  pdf.heading("CLO Assessment Mechanism");
  pdf.table(
    [{ header: "CLO", width: 0.15 }, { header: "Assessment Tools", width: 0.85 }],
    (content.assessment ?? []).map((item) => [item.clo_id, list(item.tools)]),
  );

  if (!isCloSet) {
    pdf.heading("Text and Reference Books");
    const references = content.references ?? [];
    references.filter((item) => item.kind !== "reference").forEach((item, index) => pdf.paragraph(`Textbook ${index + 1}: ${item.citation}`));
    references.filter((item) => item.kind === "reference").forEach((item, index) => pdf.paragraph(`Reference ${index + 1}: ${item.citation}`));
    if (!references.length) pdf.paragraph("None recorded.");
  }

  const additions = content.proposed_additions ?? [];
  if (additions.length) {
    pdf.heading("Proposed Additions and Modifications");
    pdf.table(
      [{ header: "Topic", width: 0.35 }, { header: "Justification", width: 0.5 }, { header: "Evidence", width: 0.15 }],
      additions.map((item) => [item.topic, item.justification ?? "", item.evidence_ids?.length ? item.evidence_ids.join(", ") : "New proposal - requires verification"]),
    );
  }

  if (!approved) {
    pdf.heading("Review Status");
    pdf.paragraph("This document is a draft. It has not been approved by the authorized academic reviewer and must not be used as an official CDF. GA/SO mappings are proposals that require faculty confirmation.", { fill: COLORS.red });
  }
  return pdf.finish(`${document.title} - version ${version.versionNumber}`);
}
