import { deflateSync } from "node:zlib";

const PAGE = { width: 842, height: 595, margin: 36 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const ROW_HEIGHT = 16;
const COLORS = { navy: [0.118, 0.227, 0.373], text: [0.12, 0.16, 0.22], muted: [0.39, 0.45, 0.53], stripe: [0.96, 0.97, 0.98], border: [0.85, 0.88, 0.91], white: [1, 1, 1] };
const WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667,
  722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278,
  556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const SPECIAL = { "–": 0x96, "—": 0x97, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "…": 0x85 };

export function textWidth(text, size, bold = false) {
  let units = 0;
  for (const character of String(text)) {
    const code = character.charCodeAt(0);
    units += code >= 32 && code <= 126 ? WIDTHS[code - 32] : 556;
  }
  return (units * size * (bold ? 1.06 : 1)) / 1000;
}

function fit(text, width, size, bold) {
  const value = String(text ?? "");
  if (textWidth(value, size, bold) <= width) return value;
  let cut = value;
  while (cut.length > 1 && textWidth(`${cut}...`, size, bold) > width) cut = cut.slice(0, -1);
  return `${cut}...`;
}

export function encode(text) {
  const bytes = [];
  for (const character of String(text).replace(/→/g, ">")) {
    const code = character.charCodeAt(0);
    const byte = SPECIAL[character] ?? (code < 256 && (code >= 32 || code === 9) ? code : 63);
    if (byte === 40 || byte === 41 || byte === 92) bytes.push(92);
    bytes.push(byte);
  }
  return Buffer.from(bytes).toString("latin1");
}

function createCanvas() {
  const pages = [];
  let ops = null;
  const color = ([r, g, b]) => `${r} ${g} ${b}`;
  return {
    pages,
    addPage() {
      ops = [];
      pages.push(ops);
    },
    text(x, top, value, { size = 9, bold = false, fill = COLORS.text } = {}) {
      ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color(fill)} rg ${x.toFixed(2)} ${(PAGE.height - top).toFixed(2)} Td (${encode(value)}) Tj ET`);
    },
    rect(x, top, width, height, fill) {
      ops.push(`${color(fill)} rg ${x.toFixed(2)} ${(PAGE.height - top - height).toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
    },
    line(x1, top, x2, stroke = COLORS.border) {
      ops.push(`${color(stroke)} RG 0.5 w ${x1.toFixed(2)} ${(PAGE.height - top).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE.height - top).toFixed(2)} l S`);
    },
  };
}

function columnWidths(table) {
  const natural = table.columns.map((column, index) =>
    Math.max(textWidth(column.header, 8, true), ...table.rows.slice(0, 300).map((row) => textWidth(row[index] ?? "", 8))) + 10,
  );
  const total = natural.reduce((sum, width) => sum + width, 0);
  if (total <= CONTENT_WIDTH) return natural.map((width) => width * (CONTENT_WIDTH / total));
  const capped = natural.map((width) => Math.min(width, Math.max(60, CONTENT_WIDTH / natural.length)));
  const flexible = CONTENT_WIDTH - capped.reduce((sum, width) => sum + width, 0);
  const extra = natural.map((width, index) => width - capped[index]);
  const extraTotal = extra.reduce((sum, width) => sum + width, 0);
  return capped.map((width, index) => width + (extraTotal > 0 ? (extra[index] / extraTotal) * Math.max(0, flexible) : 0));
}

export function serialize(pages, title, page = PAGE) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(null);
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const infoId = add(`<< /Title (${encode(title)}) /Producer (AccredCUI) >>`);
  const pageIds = pages.map((ops) => {
    const stream = deflateSync(Buffer.from(ops.join("\n"), "latin1"));
    const contentId = add({ stream, dictionary: `<< /Length ${stream.length} /Filter /FlateDecode >>` });
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
  });
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets = [];
  let length = chunks[0].length;
  objects.forEach((object, index) => {
    offsets.push(length);
    const parts =
      typeof object === "string"
        ? [Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`, "latin1")]
        : [Buffer.from(`${index + 1} 0 obj\n${object.dictionary}\nstream\n`, "latin1"), object.stream, Buffer.from("\nendstream\nendobj\n", "latin1")];
    for (const part of parts) {
      chunks.push(part);
      length += part.length;
    }
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)].join("");
  chunks.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${length}\n%%EOF\n`, "latin1"));
  return Buffer.concat(chunks);
}

export function buildPdf({ title, details = [], summary = [], tables = [], footer = "AccredCUI" }) {
  const canvas = createCanvas();
  const bottom = PAGE.height - PAGE.margin - 20;
  let top = PAGE.margin;

  canvas.addPage();
  canvas.text(PAGE.margin, top + 16, title, { size: 16, bold: true, fill: COLORS.navy });
  top += 30;
  canvas.text(PAGE.margin, top, fit(details.map((item) => `${item.label}: ${item.value}`).join("   |   "), CONTENT_WIDTH, 9), { size: 9, fill: COLORS.muted });
  top += 16;

  const perRow = 4;
  const boxWidth = (CONTENT_WIDTH - (perRow - 1) * 8) / perRow;
  summary.forEach((item, index) => {
    const x = PAGE.margin + (index % perRow) * (boxWidth + 8);
    const boxTop = top + Math.floor(index / perRow) * 50;
    canvas.rect(x, boxTop, boxWidth, 44, COLORS.stripe);
    canvas.text(x + 8, boxTop + 13, fit(item.label, boxWidth - 16, 8), { size: 8, fill: COLORS.muted });
    canvas.text(x + 8, boxTop + 30, fit(item.value, boxWidth - 16, 14, true), { size: 14, bold: true });
    if (item.hint) canvas.text(x + 8, boxTop + 40, fit(item.hint, boxWidth - 16, 6.5), { size: 6.5, fill: COLORS.muted });
  });
  top += Math.ceil(summary.length / perRow) * 50 + 10;

  for (const table of tables) {
    const widths = columnWidths(table);
    const header = (label) => {
      canvas.text(PAGE.margin, top + 10, label, { size: 11, bold: true, fill: COLORS.navy });
      top += 16;
      canvas.rect(PAGE.margin, top, CONTENT_WIDTH, ROW_HEIGHT, COLORS.navy);
      let x = PAGE.margin;
      table.columns.forEach((column, index) => {
        canvas.text(x + 5, top + 11, fit(column.header, widths[index] - 10, 8, true), { size: 8, bold: true, fill: COLORS.white });
        x += widths[index];
      });
      top += ROW_HEIGHT;
    };
    if (top + 16 + ROW_HEIGHT * 2 > bottom) {
      canvas.addPage();
      top = PAGE.margin;
    }
    header(table.title);
    if (table.rows.length === 0) {
      canvas.text(PAGE.margin + 5, top + 12, "No records match these filters.", { size: 8, fill: COLORS.muted });
      top += ROW_HEIGHT + 14;
      continue;
    }
    table.rows.forEach((row, rowIndex) => {
      if (top + ROW_HEIGHT > bottom) {
        canvas.addPage();
        top = PAGE.margin;
        header(`${table.title} (continued)`);
      }
      if (rowIndex % 2 === 1) canvas.rect(PAGE.margin, top, CONTENT_WIDTH, ROW_HEIGHT, COLORS.stripe);
      let x = PAGE.margin;
      row.forEach((cell, index) => {
        canvas.text(x + 5, top + 11, fit(cell ?? "", widths[index] - 10, 8), { size: 8 });
        x += widths[index];
      });
      top += ROW_HEIGHT;
      canvas.line(PAGE.margin, top, PAGE.margin + CONTENT_WIDTH);
    });
    top += 14;
  }

  canvas.pages.forEach((ops, index) => {
    const footerTop = PAGE.height - PAGE.margin + 10;
    ops.push(`BT /F1 7.5 Tf ${COLORS.muted.join(" ")} rg ${PAGE.margin} ${PAGE.height - footerTop} Td (${encode(fit(footer, CONTENT_WIDTH - 80, 7.5))}) Tj ET`);
    const pageLabel = `Page ${index + 1} of ${canvas.pages.length}`;
    ops.push(`BT /F1 7.5 Tf ${COLORS.muted.join(" ")} rg ${(PAGE.width - PAGE.margin - textWidth(pageLabel, 7.5)).toFixed(2)} ${PAGE.height - footerTop} Td (${encode(pageLabel)}) Tj ET`);
  });
  return serialize(canvas.pages, title);
}
