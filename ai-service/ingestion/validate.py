import re
from collections import Counter

from .normalize import COURSE_CODE

LAYOUT_WORDS = {
    "comsats", "university", "islamabad", "department", "of", "computer", "science", "course", "description", "form", "cdf",
    "information", "code", "title", "credit", "hours", "lecture", "week", "lab", "pre", "requisites", "objectives", "contents",
    "unit", "wise", "major", "topics", "topic", "no", "teaching", "total", "contact", "mapping", "clos", "and", "gas", "sr",
    "learning", "outcomes", "blooms", "taxonomy", "level", "ga", "so", "plo", "for", "assessment", "mechanism", "tools",
    "text", "reference", "books", "textbooks",
}


def tokens(text):
    return re.findall(r"[a-z0-9]+", (text or "").lower().replace("’", "'"))


def collect_strings(value):
    if isinstance(value, dict):
        return [s for key, item in value.items() if key not in {"sections", "issues", "source"} for s in collect_strings(item)]
    if isinstance(value, list):
        return [s for item in value for s in collect_strings(item)]
    if isinstance(value, (str, int)) and not isinstance(value, bool):
        return [str(value)]
    return []


def text_coverage(record, page_text):
    document_tokens = Counter(token for token in tokens(" ".join(page_text)) if token not in LAYOUT_WORDS)
    extracted_tokens = Counter(token for text in collect_strings(record) for token in tokens(text))
    missing = {token: count - extracted_tokens.get(token, 0) for token, count in document_tokens.items() if count > extracted_tokens.get(token, 0)}
    total = sum(document_tokens.values())
    lost = sum(missing.values())
    return {
        "document_tokens": total,
        "covered_tokens": total - lost,
        "coverage_percent": round(100 * (total - lost) / total, 1) if total else None,
        "uncovered": sorted(missing.items(), key=lambda item: -item[1])[:40],
    }


def consistency_checks(record):
    checks = []

    def check(name, passed, detail):
        checks.append({"check": name, "passed": bool(passed), "detail": detail})

    course = record.get("course") or {}
    hours = course.get("credit_hours") or {}
    if hours.get("total") is not None:
        check("credit split adds up", hours["theory"] + hours["lab"] == hours["total"], f"{hours['raw']}")
        if isinstance(course.get("lecture_hours_per_week"), int):
            check("lecture hours/week equal theory credits", course["lecture_hours_per_week"] == hours["theory"], f"lecture {course['lecture_hours_per_week']} vs theory {hours['theory']}")
        if isinstance(course.get("lab_hours_per_week"), int):
            check("lab hours/week equal 3 x lab credits", course["lab_hours_per_week"] == 3 * hours["lab"], f"lab {course['lab_hours_per_week']} vs lab credits {hours['lab']}")
    code = course.get("code") or ""
    check("course code format", bool(COURSE_CODE.fullmatch(code)), code)
    check("course code matches file name", code.replace(" ", "") in record["source"]["file"].replace(" ", "").replace("_", "").replace("-", ""), f"{code} / {record['source']['file']}")

    units = record["units"]["items"]
    total = record["units"]["total_contact_hours"]
    unit_numbers = [unit["unit"] for unit in units]
    check("units numbered consecutively", unit_numbers == list(range(1, len(units) + 1)), str(unit_numbers))
    if total is not None:
        check("unit hours add up to total contact hours", abs(sum(unit["teaching_hours"] or 0 for unit in units) - total) < 0.01, f"sum {sum(unit['teaching_hours'] or 0 for unit in units)} vs total {total}")

    clos = record["clos"]["theory"] + record["clos"]["lab"]
    clo_ids = [clo["id"] for clo in clos]
    check("CLO ids unique and sequential", clo_ids == [f"CLO-{n}" for n in range(1, len(clo_ids) + 1)], str(clo_ids))
    for clo in record["clos"]["theory"]:
        unknown = [unit for unit in clo["units"]["list"] if unit not in unit_numbers]
        check(f"{clo['id']} units exist", not unknown, f"{clo['units']['raw']}")
    check("every Bloom level recognised", all(clo["bloom"]["level"] for clo in clos), ", ".join(str(clo["bloom"]["raw"]) for clo in clos))
    assessed = record["assessment"]["clos"]
    check("assessment table covers every CLO", sorted(assessed) == sorted(clo_ids), f"table {assessed} vs CLOs {clo_ids}")
    for clo_id in assessed:
        tools = [tool["tool"] for tool in record["assessment"]["tools"] if tool["by_clo"].get(clo_id)]
        check(f"{clo_id} assessed by at least one tool", bool(tools), ", ".join(t or "(unlabelled)" for t in tools) or "none")
    objectives_optional = any(item["field"] == "objectives" and item["severity"] == "info" for item in record["issues"])
    if not objectives_optional:
        check("objectives present", bool(record["objectives"]), f"{len(record['objectives'])} items")
    books = record["books"]
    check("books listed", bool(books["textbooks"] or books.get("unlabelled")), f"{len(books['textbooks'])} textbooks, {len(books['references'])} references, {len(books.get('unlabelled', []))} unlabelled")
    return checks


def validate_record(record, page_text):
    checks = consistency_checks(record)
    return {"coverage": text_coverage(record, page_text), "checks": checks, "failed_checks": [c for c in checks if not c["passed"]]}
