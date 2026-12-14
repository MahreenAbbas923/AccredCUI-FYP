import re
from pathlib import Path

import pdfplumber

from .layout import cell_center_x, column_ranges, find_sections, load_pages, region_cells, region_text, section_text
from .normalize import bloom_level, clean, course_code, credit_hours, empty_value, file_version, hours_value, number_list, prerequisites, unit_list
from .pdf_document import read_document

INFO_LABELS = [
    ("code", r"Course\s*Code(?:\s*(?:&|and)\s*Title)?"),
    ("title", r"Course\s*Title"),
    ("credit_hours", r"Credit\s*Hours"),
    ("lecture_hours_per_week", r"Lecture\s*Hours\s*/\s*Week"),
    ("lab_hours_per_week", r"Lab\s*Hours\s*/\s*Week"),
    ("prerequisites", r"Pre[\s-]*Requisites?"),
]
CLO_ID = re.compile(r"^CL[O0]\s*[-–]?\s*(\d+)\b", re.IGNORECASE)
NUMBERED_ID = re.compile(r"^(\d+)\s*\.?$")
PARSER_VERSION = "1.8"
REQUIRED_SECTIONS = ["course_information", "objectives", "contents", "units", "clo_mapping", "assessment", "books"]
OPTIONAL_BY_TEMPLATE = {"3": {"objectives"}}


def issue(issues, field, message, severity="warning"):
    issues.append({"field": field, "severity": severity, "message": message})


def section_meta(section):
    return {"heading": section["heading"], "pages": sorted({region["page"] for region in section["regions"]}), "regions": section["regions"]}


def parse_course_information(text, issues):
    flat = clean(text)
    found = []
    for key, pattern in INFO_LABELS:
        match = re.search(pattern + r"\s*:", flat, re.IGNORECASE)
        if match:
            found.append((match.start(), match.end(), key))
        elif key != "title" or not re.search(r"Course\s*Code\s*(?:&|and)\s*Title", flat, re.IGNORECASE):
            issue(issues, f"course.{key}", "Label not found in Course Information")
    found.sort()
    values = {}
    for index, (_, end, key) in enumerate(found):
        stop = found[index + 1][0] if index + 1 < len(found) else len(flat)
        values[key] = clean(flat[end:stop]) or None
    combined = re.match(r"^([A-Z]{3}\s*[-_]?\s*\d{3})\s*[-–:]\s*(.+)$", values.get("code") or "")
    if combined and not values.get("title"):
        values["code"], values["title"] = clean(combined.group(1)), clean(combined.group(2))
    hours = credit_hours(values.get("credit_hours"))
    if values.get("credit_hours") and hours["total"] is None:
        issue(issues, "course.credit_hours", f"Unrecognised credit-hour format '{values['credit_hours']}'")
    course = {
        "code": course_code(values.get("code")),
        "code_raw": values.get("code"),
        "title": values.get("title"),
        "credit_hours": hours,
        "lecture_hours_per_week": int(values["lecture_hours_per_week"]) if (values.get("lecture_hours_per_week") or "").isdigit() else values.get("lecture_hours_per_week"),
        "lab_hours_per_week": int(values["lab_hours_per_week"]) if (values.get("lab_hours_per_week") or "").isdigit() else values.get("lab_hours_per_week"),
        "prerequisites": prerequisites(values.get("prerequisites")),
    }
    if values.get("code") and not course["code"]:
        issue(issues, "course.code", f"Course code not recognised in '{values['code']}'", "error")
    if course["prerequisites"]["raw"] and not course["prerequisites"]["courses"] and not empty_value(course["prerequisites"]["raw"]):
        issue(issues, "course.prerequisites", f"No course code recognised in '{course['prerequisites']['raw']}'")
    return course


def split_items(text):
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    items = []
    for line in lines:
        starts_item = re.match(r"^([•●▪\-–*]|\d+[.)])\s*", line)
        if starts_item or not items:
            items.append(line[starts_item.end():] if starts_item else line)
        else:
            items[-1] = f"{items[-1]} {line}"
    return [clean(item) for item in items if clean(item)]


def parse_units(pages, section, issues):
    units, total, columns = [], None, None
    for region in section["regions"]:
        cells = region_cells(pages, region)
        page = pages[region["page"] - 1]
        header_bottom = region["top"]
        headers = {}
        for cell in cells:
            text = cell["text"].lower()
            if "unit" not in headers and re.match(r"^unit\b", text):
                headers["unit"] = cell
            elif "topic" not in headers and re.match(r"^topics?\b", text):
                headers["topic"] = cell
            elif "hours" not in headers and re.search(r"teaching|hours", text) and "total" not in text:
                headers["hours"] = cell
        if len(headers) == 3:
            columns = column_ranges(list(headers.items()), page["content"][0], page["content"][2])
            header_bottom = max(cell["bbox"][3] for cell in headers.values())
        elif columns is None:
            if cells:
                issue(issues, "units", f"Unit table header not recognised on page {region['page']}")
            continue
        else:
            unit_tops = [c["bbox"][1] for c in cells if columns["unit"][0] <= cell_center_x(c) <= columns["unit"][1] and re.match(r"^\d+\.?$", c["text"])]
            first_top = min(unit_tops, default=region["bottom"])
            spill = clean(region_text(page["page"], (columns["topic"][0], region["top"], columns["topic"][1], first_top)))
            full_row = clean(region_text(page["page"], (page["content"][0], region["top"], page["content"][2], first_top)))
            if units and spill and not re.match(r"^total\b", full_row, re.IGNORECASE):
                units[-1]["topic"] = clean(f"{units[-1]['topic'] or ''} {spill}")
                units[-1]["continued_on_page"] = region["page"]
        for cell in cells:
            top, bottom = cell["bbox"][1], cell["bbox"][3]
            in_unit_column = columns["unit"][0] <= cell_center_x(cell) <= columns["unit"][1]
            if top >= header_bottom - 1 and in_unit_column and re.match(r"^\d+\.?$", cell["text"]):
                topic = clean(region_text(page["page"], (columns["topic"][0], top, columns["topic"][1], bottom)))
                hours_text = clean(region_text(page["page"], (columns["hours"][0], top, columns["hours"][1], bottom)))
                units.append({
                    "unit": int(cell["text"].rstrip(".")),
                    "unit_raw": cell["text"],
                    "topic": topic or None,
                    "teaching_hours": hours_value(hours_text),
                    "teaching_hours_raw": hours_text or None,
                    "page": region["page"],
                })
                if hours_value(hours_text) is None:
                    issue(issues, f"units[{cell['text']}].teaching_hours", f"Teaching hours not numeric: '{hours_text}'")
            elif re.match(r"^total\b", cell["text"], re.IGNORECASE):
                hours_text = clean(region_text(page["page"], (columns["hours"][0], top, columns["hours"][1], bottom)))
                total = hours_value(hours_text)
    if total is None:
        for region in section["regions"]:
            page = pages[region["page"] - 1]
            text = clean(region_text(page["page"], (page["content"][0], region["top"], page["content"][2], region["bottom"])))
            match = re.search(r"total\s+contact\s+hours\s*:?\s*(\d+(?:\.\d+)?)", text, re.IGNORECASE)
            if match:
                total = hours_value(match.group(1))
    units.sort(key=lambda item: item["unit"])
    return {"items": units, "total_contact_hours": total}


def clo_columns(pages, section):
    for region in section["regions"]:
        cells = region_cells(pages, region)
        headers = {}
        for cell in cells:
            text = cell["text"].lower()
            if "id" not in headers and re.match(r"^(sr\.?\s*#?|s\.?\s*no|#)", text):
                headers["id"] = cell
            elif "units" not in headers and re.match(r"^unit", text):
                headers["units"] = cell
            elif "statement" not in headers and re.search(r"learning\s+outcome", text):
                headers["statement"] = cell
            elif "bloom" not in headers and "bloom" in text:
                headers["bloom"] = cell
            elif "mapping" not in headers and re.match(r"^(ga|so|plo)s?\b", text):
                headers["mapping"] = cell
        if {"id", "statement", "bloom"} <= set(headers) and "mapping" not in headers:
            page = pages[region["page"] - 1]
            header_top, header_bottom = min(c["bbox"][1] for c in headers.values()), max(c["bbox"][3] for c in headers.values())
            word = next((w for w in page["page"].extract_words() if re.fullmatch(r"(GA|SO|PLO)s?", w["text"]) and header_top - 1 <= w["top"] <= header_bottom and w["x0"] > headers["bloom"]["bbox"][0]), None)
            if word:
                headers["mapping"] = {"text": word["text"], "bbox": (headers["bloom"]["bbox"][2], word["top"], page["content"][2], word["bottom"])}
        if {"id", "statement", "bloom"} <= set(headers):
            page = pages[region["page"] - 1]
            label = re.match(r"^(ga|so|plo)", headers["mapping"]["text"], re.IGNORECASE).group(1).upper() if "mapping" in headers else None
            header_bottom = max(cell["bbox"][3] for cell in headers.values())
            return column_ranges(list(headers.items()), page["content"][0], page["content"][2]), label, (region["page"], header_bottom)
    return None, None, None


def ruling_band(page, left, right, top, bottom):
    middle = (left + right) / 2
    lines = sorted({round(edge["top"], 1) for edge in page["page"].edges if edge["orientation"] == "h" and left - 8 <= edge["x0"] <= middle <= edge["x1"]})
    above = [y for y in lines if y <= top + 0.5]
    below = [y for y in lines if y >= bottom - 0.5]
    return (above[-1], below[0]) if above and below else None


def id_rows(pages, region, columns):
    page = pages[region["page"] - 1]
    rows = []
    for cell in region_cells(pages, region):
        match = CLO_ID.match(cell["text"]) or NUMBERED_ID.match(cell["text"])
        if match and columns["id"][0] <= cell_center_x(cell) <= columns["id"][1]:
            rows.append((cell["bbox"][1], cell["bbox"][3], match, cell["text"]))
    left, right = columns["id"]
    for word in page["page"].extract_words():
        center_x, center_y = (word["x0"] + word["x1"]) / 2, (word["top"] + word["bottom"]) / 2
        match = CLO_ID.match(word["text"])
        if not match or not (left <= center_x <= right) or not (region["top"] <= center_y <= region["bottom"]):
            continue
        if any(top - 0.5 <= center_y <= bottom + 0.5 for top, bottom, _, _ in rows):
            continue
        band = ruling_band(page, left, right, word["top"], word["bottom"])
        if band:
            rows.append((band[0], band[1], match, word["text"]))
    return sorted(rows, key=lambda row: row[0])


def parse_clo_rows(pages, section, columns, kind, issues, after=None):
    clos = []
    for index, region in enumerate(section["regions"]):
        page = pages[region["page"] - 1]
        rows = id_rows(pages, region, columns)
        if index > 0 and clos and clos[-1]["statement"]:
            first_top = rows[0][0] if rows else region["bottom"]
            spill = clean(region_text(page["page"], (columns["statement"][0], region["top"], columns["statement"][1], first_top)))
            if spill and not re.search(r"CLO.?s?\s+for", spill, re.IGNORECASE):
                clos[-1]["statement"] = f"{clos[-1]['statement']} {spill}"
                clos[-1]["continued_on_page"] = region["page"]
        for top, bottom, match, id_raw in rows:
            if after and region["page"] == after[0] and top < after[1] - 1:
                continue
            value = lambda name: clean(region_text(page["page"], (columns[name][0], top, columns[name][1], bottom)))
            clo_id = f"CLO-{int(match.group(1))}"
            units_raw = value("units") if "units" in columns else ""
            statement, bloom_raw = value("statement"), value("bloom")
            mapping_raw = value("mapping") if "mapping" in columns else ""
            if "units" not in columns and not any(i["field"] == "clos.units" for i in issues):
                issue(issues, "clos.units", "CLO table has no unit column; CLO units left empty", "info")
            if "mapping" not in columns and not any(i["field"] == "clos.mapping" for i in issues):
                issue(issues, "clos.mapping", "CLO table has no GA/SO mapping column; mappings left empty")
            bloom = bloom_level(bloom_raw)
            clos.append({
                "id": clo_id,
                "id_raw": id_raw,
                "type": kind,
                "units": {"raw": units_raw or None, "list": unit_list(units_raw)},
                "statement": statement or None,
                "bloom": bloom,
                "mapping": {"raw": mapping_raw or None, "list": unit_list(mapping_raw)},
                "page": region["page"],
            })
            if not statement:
                issue(issues, f"clos.{clo_id}.statement", "Empty CLO statement", "error")
            if not bloom["level"]:
                issue(issues, f"clos.{clo_id}.bloom", f"Unrecognised Bloom level '{bloom_raw}'", "error")
            elif not bloom["standard_term"]:
                issue(issues, f"clos.{clo_id}.bloom", f"Non-standard Bloom term '{bloom['raw']}' normalised to '{bloom['level']}'", "info")
            if "mapping" in columns and not number_list(mapping_raw):
                issue(issues, f"clos.{clo_id}.mapping", "No graduate attribute mapping found")
    return clos


def row_bands(page, cells, label_right, top_limit, bottom_limit):
    label_cells = [cell for cell in cells if cell["bbox"][2] <= label_right + 2]
    left = min((cell["bbox"][0] for cell in label_cells), default=page["content"][0])
    rulings = sorted(
        edge["top"] for edge in page["page"].edges
        if edge["orientation"] == "h" and edge["x0"] <= left + 2 and edge["x1"] >= label_right - 2 and top_limit - 2 <= edge["top"] <= bottom_limit + 2
    )
    groups = []
    for y in rulings:
        if groups and y - groups[-1][-1] <= 2.5:
            groups[-1].append(y)
        else:
            groups.append([y])
    bands = [(groups[index][-1], groups[index + 1][0]) for index in range(len(groups) - 1) if groups[index + 1][0] - groups[index][-1] > 4]
    if bands:
        return bands
    outer_labels = sorted(
        (cell["bbox"][1], cell["bbox"][3]) for cell in label_cells
        if cell["bbox"][0] <= left + 2 and cell["bbox"][1] >= top_limit - 1 and cell["bbox"][3] <= bottom_limit + 1
    )
    return [band for index, band in enumerate(outer_labels) if index == 0 or band[0] >= outer_labels[index - 1][1] - 1]


def parse_assessment(pages, section, issues):
    tools = []
    clo_ids = []
    columns, first_left = None, None
    for region in section["regions"]:
        page = pages[region["page"] - 1]
        cells = region_cells(pages, region)
        headers = {}
        for cell in cells:
            text = cell["text"]
            if re.fullmatch(r"CLO\s*[-–]?", text, re.IGNORECASE):
                below = next((other for other in cells if abs(other["bbox"][0] - cell["bbox"][0]) <= 2 and abs(other["bbox"][1] - cell["bbox"][3]) <= 2 and re.fullmatch(r"[-–]?\s*\d+", other["text"])), None)
                if below:
                    text = f"CLO-{re.sub(r'[^0-9]', '', below['text'])}"
                    cell = {**cell, "text": text, "bbox": (cell["bbox"][0], cell["bbox"][1], cell["bbox"][2], below["bbox"][3])}
            match = CLO_ID.match(text)
            if match and re.fullmatch(r"CL[O0]\s*[-–]?\s*\d+", text, re.IGNORECASE):
                headers.setdefault(f"CLO-{int(match.group(1))}", cell)
        if headers:
            first_left = min(cell["bbox"][0] for cell in headers.values())
            columns = column_ranges(list(headers.items()), first_left, page["content"][2])
            clo_ids = sorted(columns, key=lambda name: columns[name][0])
            header_bottom = max(cell["bbox"][3] for cell in headers.values())
        elif columns:
            header_bottom = region["top"]
        else:
            continue
        bands = row_bands(page, cells, first_left, header_bottom, region["bottom"])
        for top, bottom in bands:
            label = clean(region_text(page["page"], (page["content"][0], top, first_left, bottom)))
            by_clo = {}
            for cell in cells:
                center_y = (cell["bbox"][1] + cell["bbox"][3]) / 2
                if not (top <= center_y <= bottom) or cell["bbox"][2] <= first_left:
                    continue
                covered = [
                    name for name, (start, end) in columns.items()
                    if min(cell["bbox"][2], end) - max(cell["bbox"][0], start) >= 0.6 * (end - start)
                ]
                if len(covered) > 1:
                    for name in covered:
                        by_clo[name] = cell["text"]
            for name, (start, end) in columns.items():
                if name not in by_clo:
                    by_clo[name] = clean(region_text(page["page"], (start, top, end, bottom)))
            values = {name: (None if empty_value(by_clo[name]) else by_clo[name]) for name in clo_ids}
            if not label and not any(values.values()):
                continue
            if not label and not headers and tools:
                previous = tools[-1]["by_clo"]
                for name, text in values.items():
                    if text:
                        previous[name] = clean(f"{previous.get(name) or ''} {text}")
                tools[-1]["continued_on_page"] = region["page"]
                continue
            tools.append({
                "tool": label or None,
                "by_clo": {name: (None if empty_value(by_clo[name]) else by_clo[name]) for name in clo_ids},
                "page": region["page"],
            })
    if not tools:
        issue(issues, "assessment", "Assessment table not recognised", "error")
    return {"clos": clo_ids, "tools": tools}


def parse_books(text, issues):
    textbooks, references, unlabelled, current = [], [], [], "unlabelled"
    for line in (text or "").splitlines():
        stripped = line.strip()
        if re.match(r"^text\s*books?\s*:?", stripped, re.IGNORECASE):
            current = "text"
            stripped = re.sub(r"^text\s*books?\s*:?", "", stripped, flags=re.IGNORECASE).strip()
        elif re.match(r"^reference\s*books?\s*:?", stripped, re.IGNORECASE):
            current = "reference"
            stripped = re.sub(r"^reference\s*books?\s*:?", "", stripped, flags=re.IGNORECASE).strip()
        if not stripped:
            continue
        target = {"text": textbooks, "reference": references, "unlabelled": unlabelled}[current]
        if re.match(r"^\d{1,2}[.)]\s*\S", stripped) or not target:
            target.append(re.sub(r"^\d{1,2}[.)]\s*", "", stripped))
        else:
            target[-1] = f"{target[-1]} {stripped}"
    if unlabelled:
        issue(issues, "books.unlabelled", "Books listed without a Textbooks/Reference label; kept as unlabelled", "info")
    if not textbooks and not unlabelled:
        issue(issues, "books.textbooks", "No textbooks found")
    return {"textbooks": [clean(item) for item in textbooks], "references": [clean(item) for item in references], "unlabelled": [clean(item) for item in unlabelled]}


def extraction_status(record):
    if not (record.get("course") or {}).get("code") or not record["clos"]["theory"] + record["clos"]["lab"]:
        return "failed"
    return "partial" if any(item["severity"] == "error" for item in record["issues"]) else "success"


def parse_cdf(path, template_version=None):
    path = Path(path)
    document = read_document(path)
    issues = []
    version = template_version or file_version(document["file"])
    optional = OPTIONAL_BY_TEMPLATE.get((version or "").split(".")[0], set())
    with pdfplumber.open(path) as pdf:
        pages = load_pages(pdf)
        sections = find_sections(pages)
        for name in REQUIRED_SECTIONS:
            if name not in sections:
                if name in optional:
                    issue(issues, name, f"Section not part of the V{version} template; left empty", "info")
                else:
                    issue(issues, name, "Section heading not found", "error")
        get = lambda name: sections.get(name)

        course = parse_course_information(section_text(pages, get("course_information")), issues) if get("course_information") else None
        objectives = split_items(section_text(pages, get("objectives"))) if get("objectives") else []
        contents = clean(section_text(pages, get("contents"))) if get("contents") else None
        units = parse_units(pages, get("units"), issues) if get("units") else {"items": [], "total_contact_hours": None}

        columns, mapping_label, header_end = clo_columns(pages, get("clo_mapping")) if get("clo_mapping") else (None, None, None)
        theory, lab = [], []
        if columns:
            theory = parse_clo_rows(pages, get("clo_mapping"), columns, "theory", issues, after=header_end)
            if get("lab_clos"):
                lab = parse_clo_rows(pages, get("lab_clos"), columns, "lab", issues)
        elif get("clo_mapping"):
            issue(issues, "clos", "CLO table header not recognised", "error")

        assessment = parse_assessment(pages, get("assessment"), issues) if get("assessment") else {"clos": [], "tools": []}
        books = parse_books(section_text(pages, get("books")), issues) if get("books") else {"textbooks": [], "references": []}

    record = {
        "parser_version": PARSER_VERSION,
        "source": {
            "file": document["file"],
            "sha256": document["sha256"],
            "pages": document["pages"],
            "producer": document["producer"],
            "document_type": "CDF" if re.search(r"course description form", " ".join(document["page_text"][:1]), re.IGNORECASE) else None,
            "version": version,
            "version_source": "file name" if version else None,
        },
        "course": course,
        "objectives": objectives,
        "contents": contents,
        "units": units,
        "clos": {"mapping_type": mapping_label, "theory": theory, "lab": lab},
        "assessment": assessment,
        "books": books,
        "sections": {name: section_meta(section) for name, section in sections.items()},
        "issues": issues,
    }
    record["status"] = extraction_status(record)
    return record
