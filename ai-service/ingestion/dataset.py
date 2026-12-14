import json
import time
from collections import Counter, defaultdict
from pathlib import Path

from .cdf_parser import PARSER_VERSION, parse_cdf
from .classify import KINDS, classify_document
from .inventory import build_inventory
from .pdf_document import read_document
from .validate import validate_record


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def unique_documents(inventory):
    groups = defaultdict(list)
    for entry in inventory["entries"]:
        groups[entry["sha256"]].append({
            "path": entry["path"],
            "program": entry["program"],
            "file": Path(entry["path"]).name,
            "course_code_from_name": entry["course_code"],
            "version_from_name": entry["version"],
        })
    return sorted(groups.items(), key=lambda item: item[1][0]["path"])


def template_version(occurrences):
    versions = Counter(item["version_from_name"] for item in occurrences if item["version_from_name"])
    return versions.most_common(1)[0][0] if versions else None


def process_document(raw_dir, sha, occurrences):
    path = Path(raw_dir) / occurrences[0]["path"]
    document = read_document(path)
    kind, reason = classify_document(document["page_text"])
    base = {
        "document_id": sha[:12],
        "sha256": sha,
        "kind": kind,
        "classification_reason": reason,
        "occurrences": occurrences,
        "versions_from_names": sorted({item["version_from_name"] for item in occurrences if item["version_from_name"]}),
        "programs": sorted({item["program"] for item in occurrences}),
    }
    if kind != "cdf":
        return {**base, "parser_version": PARSER_VERSION, "status": "excluded", "pages": document["pages"], "page_text": document["page_text"]}
    try:
        record = parse_cdf(path, template_version(occurrences))
        record["validation"] = validate_record(record, document["page_text"])
        return {**base, **record}
    except Exception as error:
        return {**base, "parser_version": PARSER_VERSION, "status": "failed", "error": f"{type(error).__name__}: {error}"}


def process_dataset(raw_dir, out_dir, force=False, max_seconds=None):
    out_dir = Path(out_dir)
    started = time.monotonic()
    inventory = build_inventory(raw_dir)
    write_json(out_dir / "inventory.json", inventory)
    documents = unique_documents(inventory)
    processed = skipped = 0
    for sha, occurrences in documents:
        folder = "documents"
        target = out_dir / folder / f"{sha[:12]}.json"
        excluded_target = out_dir / "excluded" / f"{sha[:12]}.json"
        existing = target if target.exists() else excluded_target if excluded_target.exists() else None
        if existing and not force and read_json(existing).get("parser_version") == PARSER_VERSION:
            skipped += 1
            continue
        if max_seconds and time.monotonic() - started > max_seconds:
            return {"complete": False, "processed": processed, "skipped": skipped, "remaining": len(documents) - processed - skipped}
        record = process_document(raw_dir, sha, occurrences)
        write_json(excluded_target if record["kind"] != "cdf" else target, record)
        processed += 1
    write_json(out_dir / "dataset_index.json", build_index(inventory, out_dir))
    return {"complete": True, "processed": processed, "skipped": skipped, "remaining": 0}


def load_records(out_dir):
    out_dir = Path(out_dir)
    return [read_json(path) for folder in ("documents", "excluded") for path in sorted((out_dir / folder).glob("*.json"))]


def build_index(inventory, out_dir):
    records = load_records(out_dir)
    entries = []
    for record in records:
        course = record.get("course") or {}
        validation = record.get("validation") or {}
        entries.append({
            "document_id": record["document_id"],
            "sha256": record["sha256"],
            "kind": record["kind"],
            "status": record["status"],
            "course_code": course.get("code") or next((o["course_code_from_name"] for o in record["occurrences"]), None),
            "course_title": course.get("title"),
            "versions_from_names": record["versions_from_names"],
            "programs": record["programs"],
            "files": [occurrence["path"] for occurrence in record["occurrences"]],
            "output": f"{'documents' if record['kind'] == 'cdf' else 'excluded'}/{record['document_id']}.json",
            "issue_counts": dict(Counter(item["severity"] for item in record.get("issues", []))),
            "text_coverage_percent": (validation.get("coverage") or {}).get("coverage_percent"),
            "failed_checks": [check["check"] for check in validation.get("failed_checks", [])],
            "error": record.get("error"),
        })
    courses = defaultdict(lambda: {"documents": [], "programs": set()})
    for entry in entries:
        if entry["kind"] == "cdf" and entry["course_code"]:
            courses[entry["course_code"]]["documents"].append(entry["document_id"])
            courses[entry["course_code"]]["programs"].update(entry["programs"])
    return {
        "parser_version": PARSER_VERSION,
        "document_kinds": KINDS,
        "totals": {
            "files": inventory["files"],
            "unique_documents": inventory["unique_documents"],
            "duplicate_files": inventory["files"] - inventory["unique_documents"],
            "by_kind": dict(Counter(entry["kind"] for entry in entries)),
            "by_status": dict(Counter(entry["status"] for entry in entries)),
        },
        "courses": {code: {"documents": value["documents"], "programs": sorted(value["programs"])} for code, value in sorted(courses.items())},
        "documents": entries,
    }
