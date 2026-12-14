import hashlib
import re

from ingestion.normalize import clean, empty_value

CHUNK_SCHEMA_VERSION = "1.0"
SECTION_TYPES = ["course_information", "prerequisites", "objectives", "contents", "unit", "clo", "assessment", "references"]
ISSUE_PREFIXES = {
    "course_information": ("course_information", "course.code", "course.title", "course.credit_hours", "course.lecture", "course.lab"),
    "prerequisites": ("course.prerequisites",),
    "objectives": ("objectives",),
    "contents": ("contents",),
    "unit": ("units",),
    "clo": ("clos", "clo_mapping"),
    "assessment": ("assessment",),
    "references": ("books",),
}
CHECK_KEYWORDS = {
    "course_information": ("credit", "lecture hours", "lab hours", "course code"),
    "unit": ("unit",),
    "clo": ("clo ids", "units exist", "bloom"),
    "assessment": ("assessment", "assessed"),
    "objectives": ("objectives",),
    "references": ("books",),
}


def content_hash(section_type, section_key, text):
    return hashlib.sha256(f"{section_type}|{section_key}|{clean(text).lower()}".encode()).hexdigest()


def section_pages(record, name):
    return (record.get("sections", {}).get(name) or {}).get("pages", [])


def item_pages(item, fallback):
    pages = [page for page in (item.get("page"), item.get("continued_on_page")) if page]
    return sorted(set(pages)) or fallback


def quality_flags(record, section_type, key=None):
    prefixes = ISSUE_PREFIXES[section_type]
    flags = []
    for issue in record.get("issues", []):
        field = issue["field"]
        if not field.startswith(prefixes):
            continue
        if key and re.match(r"^(clos\.CLO-\d+|units\[\d+\])", field) and key not in field:
            continue
        flags.append({"source": "extraction", "severity": issue["severity"], "field": field, "message": issue["message"]})
    for check in record.get("validation", {}).get("failed_checks", []):
        name = check["check"].lower()
        if not any(word in name for word in CHECK_KEYWORDS.get(section_type, ())):
            continue
        if key and re.match(r"^clo-\d+ ", name) and not name.startswith(f"{key.lower()} "):
            continue
        flags.append({"source": "validation", "severity": "warning", "field": check["check"], "message": check["detail"]})
    return flags


def heading(course, label):
    return f"{course['code']} {course.get('title') or ''}".strip() + f" | {label}"


def make_chunk(record, course, section_type, section_key, label, body, pages, data):
    text = f"{heading(course, label)}\n{body}"
    return {
        "section_type": section_type,
        "section_key": section_key,
        "course_code": course["code"],
        "course_title": course.get("title"),
        "text": text,
        "content_hash": content_hash(section_type, section_key, text),
        "data": data,
        "source": {
            "document_id": record["document_id"],
            "sha256": record["sha256"],
            "cdf_version": record["source"]["version"],
            "parser_version": record.get("parser_version"),
            "extraction_status": record["status"],
            "programs": record["programs"],
            "files": [occurrence["path"] for occurrence in record["occurrences"]],
            "pages": pages,
            "quality_flags": quality_flags(record, section_type, section_key if section_type in ("unit", "clo") else None),
        },
    }


def course_information_chunk(record, course):
    hours = course["credit_hours"]
    body = "; ".join([
        f"Credit hours: {hours['raw'] or 'not stated'}",
        f"Lecture hours/week: {course['lecture_hours_per_week'] if course['lecture_hours_per_week'] is not None else 'not stated'}",
        f"Lab hours/week: {course['lab_hours_per_week'] if course['lab_hours_per_week'] is not None else 'not stated'}",
        f"Total contact hours: {record['units']['total_contact_hours'] if record['units']['total_contact_hours'] is not None else 'not stated'}",
    ])
    data = {"code_raw": course["code_raw"], "credit_hours": hours, "lecture_hours_per_week": course["lecture_hours_per_week"],
            "lab_hours_per_week": course["lab_hours_per_week"], "total_contact_hours": record["units"]["total_contact_hours"]}
    return make_chunk(record, course, "course_information", "info", "Course information", body, section_pages(record, "course_information"), data)


def prerequisites_chunk(record, course):
    pre = course["prerequisites"]
    if pre["raw"] is None:
        return None
    body = "Prerequisites: None" if empty_value(pre["raw"]) else f"Prerequisites: {pre['raw']}"
    return make_chunk(record, course, "prerequisites", "prerequisites", "Prerequisites", body, section_pages(record, "course_information"), pre)


def list_chunk(record, course, section_type, name, label, items):
    if not items:
        return None
    body = "\n".join(f"- {item}" for item in items)
    return make_chunk(record, course, section_type, section_type, label, body, section_pages(record, name), {"items": items})


def contents_chunk(record, course):
    if not record.get("contents"):
        return None
    return make_chunk(record, course, "contents", "contents", "Course contents", record["contents"], section_pages(record, "contents"), {})


def unit_chunks(record, course):
    fallback = section_pages(record, "units")
    chunks = []
    for unit in record["units"]["items"]:
        if not unit.get("topic"):
            continue
        hours = unit["teaching_hours_raw"] or "not stated"
        label = f"Unit {unit['unit']} ({hours} teaching hours)"
        data = {key: unit.get(key) for key in ("unit", "unit_raw", "teaching_hours", "teaching_hours_raw")}
        chunks.append(make_chunk(record, course, "unit", f"unit-{unit['unit']}", label, unit["topic"], item_pages(unit, fallback), data))
    return chunks


def clo_chunks(record, course):
    mapping_type = record["clos"]["mapping_type"] or "Outcome mapping"
    chunks = []
    for clo in record["clos"]["theory"] + record["clos"]["lab"]:
        if not clo.get("statement"):
            continue
        name = "clo_mapping" if clo["type"] == "theory" else "lab_clos"
        bloom = clo["bloom"]
        parts = [f"{clo['id']} ({clo['type']})", f"Units: {clo['units']['raw'] or 'not stated'}",
                 f"Bloom: {bloom['level'] or bloom['raw'] or 'not stated'}" + (f" (stated as {bloom['raw']})" if bloom["level"] and not bloom["standard_term"] else ""),
                 f"{mapping_type}: {clo['mapping']['raw'] or 'not stated'}"]
        data = {"clo_id": clo["id"], "clo_id_raw": clo.get("id_raw"), "type": clo["type"], "units": clo["units"], "bloom": bloom,
                "mapping_type": record["clos"]["mapping_type"], "mapping": clo["mapping"]}
        chunks.append(make_chunk(record, course, "clo", clo["id"], " | ".join(parts), clo["statement"], item_pages(clo, section_pages(record, name)), data))
    return chunks


def assessment_chunks(record, course):
    tools = record["assessment"]["tools"]
    pages = section_pages(record, "assessment")
    chunks = []
    for clo_id in record["assessment"]["clos"]:
        used = [(tool["tool"] or "Unlabelled tool", tool["by_clo"].get(clo_id)) for tool in tools if tool["by_clo"].get(clo_id)]
        body = "\n".join(f"- {tool}: {value}" for tool, value in used) if used else "No assessment tool listed"
        data = {"clo_id": clo_id, "tools": [{"tool": tool, "item": value} for tool, value in used]}
        chunks.append(make_chunk(record, course, "assessment", f"assessment-{clo_id}", f"Assessment of {clo_id}", body, pages, data))
    return chunks


def references_chunk(record, course):
    books = record["books"]
    groups = [("Textbooks", books["textbooks"]), ("Reference books", books["references"]), ("Books (unlabelled in source)", books.get("unlabelled", []))]
    lines = [f"{title}:\n" + "\n".join(f"- {item}" for item in items) for title, items in groups if items]
    if not lines:
        return None
    return make_chunk(record, course, "references", "references", "Text and reference books", "\n".join(lines), section_pages(record, "books"), books)


def build_chunks(record):
    course = record.get("course")
    if record.get("kind") != "cdf" or not course or not course.get("code"):
        return []
    chunks = [
        course_information_chunk(record, course),
        prerequisites_chunk(record, course),
        list_chunk(record, course, "objectives", "objectives", "Course objectives", record.get("objectives")),
        contents_chunk(record, course),
        *unit_chunks(record, course),
        *clo_chunks(record, course),
        *assessment_chunks(record, course),
        references_chunk(record, course),
    ]
    return [chunk for chunk in chunks if chunk]
