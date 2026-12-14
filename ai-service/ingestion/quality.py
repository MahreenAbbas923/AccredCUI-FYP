from collections import Counter, defaultdict
from pathlib import Path

from .dataset import load_records, read_json

REQUIRED_FIELDS = {
    "course.code": lambda r: r["course"] and r["course"]["code"],
    "course.title": lambda r: r["course"] and r["course"]["title"],
    "course.credit_hours": lambda r: r["course"] and r["course"]["credit_hours"]["total"] is not None,
    "course.prerequisites": lambda r: r["course"] and r["course"]["prerequisites"]["raw"],
    "contents": lambda r: r["contents"],
    "units": lambda r: r["units"]["items"],
    "units.total_contact_hours": lambda r: r["units"]["total_contact_hours"] is not None,
    "clos": lambda r: r["clos"]["theory"] + r["clos"]["lab"],
    "assessment": lambda r: r["assessment"]["tools"],
    "books.textbooks": lambda r: r["books"]["textbooks"] or r["books"].get("unlabelled"),
}
CONFLICT_FIELDS = {
    "title": lambda r: r["course"]["title"],
    "credit_hours": lambda r: r["course"]["credit_hours"]["raw"],
    "weekly_hours": lambda r: (r["course"]["lecture_hours_per_week"], r["course"]["lab_hours_per_week"]),
    "prerequisites": lambda r: tuple(sorted(c["code"] for c in r["course"]["prerequisites"]["courses"])),
    "units": lambda r: tuple((u["topic"], u["teaching_hours"]) for u in r["units"]["items"]),
    "total_contact_hours": lambda r: r["units"]["total_contact_hours"],
    "clo_statements": lambda r: tuple((c["id"], c["statement"]) for c in r["clos"]["theory"] + r["clos"]["lab"]),
    "bloom_levels": lambda r: tuple((c["id"], c["bloom"]["level"]) for c in r["clos"]["theory"] + r["clos"]["lab"]),
    "outcome_mapping": lambda r: (r["clos"]["mapping_type"], tuple((c["id"], tuple(c["mapping"]["list"])) for c in r["clos"]["theory"] + r["clos"]["lab"])),
    "assessment": lambda r: tuple((t["tool"], tuple(sorted(t["by_clo"].items(), key=lambda i: i[0]))) for t in r["assessment"]["tools"]),
    "textbooks": lambda r: tuple(r["books"]["textbooks"]),
}


def verifiable_fields(record):
    course = record["course"]
    fields = [
        ("course.code", course["code_raw"]), ("course.title", course["title"]), ("course.credit_hours", course["credit_hours"]["raw"]),
        ("course.lecture_hours_per_week", course["lecture_hours_per_week"]), ("course.lab_hours_per_week", course["lab_hours_per_week"]),
        ("course.prerequisites", course["prerequisites"]["raw"]), ("contents", record["contents"]),
        ("units.total_contact_hours", record["units"]["total_contact_hours"]), ("clos.mapping_type", record["clos"]["mapping_type"]),
    ]
    fields += [(f"objectives[{i}]", item) for i, item in enumerate(record["objectives"])]
    for unit in record["units"]["items"]:
        fields += [(f"units[{unit['unit']}].topic", unit["topic"]), (f"units[{unit['unit']}].teaching_hours", unit["teaching_hours_raw"])]
    for clo in record["clos"]["theory"] + record["clos"]["lab"]:
        for name, value in (("units", clo["units"]["raw"]), ("statement", clo["statement"]), ("bloom", clo["bloom"]["raw"]), ("mapping", clo["mapping"]["raw"])):
            fields.append((f"{clo['id']}.{name}", value))
    for tool in record["assessment"]["tools"]:
        fields.append((f"assessment[{tool['tool']}]", tool["tool"]))
        fields += [(f"assessment[{tool['tool']}].{clo}", value) for clo, value in tool["by_clo"].items()]
    fields += [(f"books.textbooks[{i}]", item) for i, item in enumerate(record["books"]["textbooks"])]
    fields += [(f"books.references[{i}]", item) for i, item in enumerate(record["books"]["references"])]
    fields += [(f"books.unlabelled[{i}]", item) for i, item in enumerate(record["books"].get("unlabelled", []))]
    return fields


def manual_accuracy(out_dir, records_by_id):
    path = Path(out_dir) / "verification" / "manual_verification.json"
    if not path.exists():
        return None
    reviews = read_json(path)
    documents, total, wrong = [], 0, 0
    for review in reviews["documents"]:
        record = records_by_id[review["document_id"]]
        count = len(verifiable_fields(record))
        errors = review.get("errors", [])
        missed = review.get("missed_fields", [])
        documents.append({
            "document_id": review["document_id"], "file": record["occurrences"][0]["path"], "version": record["source"]["version"],
            "fields_checked": count + len(missed), "incorrect": len(errors), "missed": len(missed),
            "accuracy_percent": round(100 * (count - len(errors)) / (count + len(missed)), 1), "notes": review.get("notes"),
            "errors": errors, "missed_fields": missed,
        })
        total += count + len(missed)
        wrong += len(errors) + len(missed)
    return {"documents": documents, "fields_checked": total, "incorrect_or_missed": wrong, "accuracy_percent": round(100 * (total - wrong) / total, 2) if total else None}


def build_quality_report(out_dir, index):
    records = load_records(out_dir)
    records_by_id = {record["document_id"]: record for record in records}
    cdfs = [record for record in records if record["kind"] == "cdf" and record["status"] != "failed"]
    code_titles = defaultdict(set)
    for record in cdfs:
        code_titles[record["course"]["code"]].add(record["course"]["title"])

    missing = defaultdict(list)
    inconsistencies = defaultdict(list)
    bloom_terms = Counter()
    for record in cdfs:
        label = f"{record['course']['code']} ({record['document_id']}, {', '.join(record['programs'])})"
        for field, present in REQUIRED_FIELDS.items():
            if not present(record):
                missing[field].append(label)
        for check in record["validation"]["failed_checks"]:
            inconsistencies[check["check"]].append(f"{label}: {check['detail']}")
        hours = record["course"]["credit_hours"]
        total = record["units"]["total_contact_hours"]
        if hours["theory"] and total and abs(total - 15 * hours["theory"]) > 0.01:
            inconsistencies["total contact hours differ from 15 x theory credits (heuristic)"].append(f"{label}: {total} h for {hours['raw']}")
        for clo in record["clos"]["theory"] + record["clos"]["lab"]:
            bloom_terms[(clo["bloom"]["raw"], clo["bloom"]["level"], clo["bloom"]["standard_term"])] += 1

    edges, unresolved, title_mismatches = [], [], []
    for record in cdfs:
        for prerequisite in record["course"]["prerequisites"]["courses"]:
            edge = {"course": record["course"]["code"], "prerequisite": prerequisite["code"], "reference": record["course"]["prerequisites"]["raw"], "document_id": record["document_id"], "programs": record["programs"]}
            edges.append(edge)
            if prerequisite["code"] not in code_titles:
                unresolved.append(edge)
            elif prerequisite["title"] and not any(
                prerequisite["title"].lower() in (title or "").lower() or (title or "").lower() in prerequisite["title"].lower() for title in code_titles[prerequisite["code"]]
            ):
                title_mismatches.append({**edge, "referenced_title": prerequisite["title"], "dataset_titles": sorted(t for t in code_titles[prerequisite["code"]] if t)})
        if record["course"]["prerequisites"]["raw"] and not record["course"]["prerequisites"]["courses"]:
            raw = record["course"]["prerequisites"]["raw"]
            if raw.strip().lower() not in {"none", "-", "nil", "n/a"}:
                unresolved.append({"course": record["course"]["code"], "prerequisite": None, "reference": raw, "document_id": record["document_id"], "programs": record["programs"]})

    by_code = defaultdict(list)
    for record in cdfs:
        by_code[record["course"]["code"]].append(record)
    conflicts = []
    for code, group in sorted(by_code.items()):
        if len(group) < 2:
            continue
        differing = [name for name, read in CONFLICT_FIELDS.items() if len({repr(read(record)) for record in group}) > 1]
        conflicts.append({
            "course": code,
            "documents": [{"document_id": r["document_id"], "versions": r["versions_from_names"], "programs": r["programs"], "files": [o["path"] for o in r["occurrences"]]} for r in group],
            "differing_fields": differing,
            "resolution": "not resolved automatically; all versions retained",
        })

    excluded = [record for record in records if record["kind"] != "cdf"]
    statuses = Counter(record["status"] for record in records if record["kind"] == "cdf")
    return {
        "totals": {
            **index["totals"],
            "excluded_documents": len(excluded),
            "excluded_files": sum(len(r["occurrences"]) for r in excluded),
            "standard_cdfs": len([r for r in records if r["kind"] == "cdf"]),
            "extraction": {"success": statuses.get("success", 0), "partial": statuses.get("partial", 0), "failed": statuses.get("failed", 0)},
            "distinct_courses": len(by_code),
        },
        "excluded": [{"document_id": r["document_id"], "kind": r["kind"], "reason": r["classification_reason"], "files": [o["path"] for o in r["occurrences"]]} for r in excluded],
        "partial_or_failed": [
            {"document_id": r["document_id"], "status": r["status"], "files": [o["path"] for o in r["occurrences"]], "errors": [i for i in r.get("issues", []) if i["severity"] == "error"], "error": r.get("error")}
            for r in records if r["kind"] == "cdf" and r["status"] != "success"
        ],
        "manual_verification": manual_accuracy(out_dir, records_by_id),
        "missing_fields": {field: sorted(items) for field, items in sorted(missing.items())},
        "inconsistencies": {name: sorted(items) for name, items in sorted(inconsistencies.items())},
        "bloom_terms": [{"raw": raw, "level": level, "standard": standard, "count": count} for (raw, level, standard), count in bloom_terms.most_common()],
        "prerequisites": {"edges": edges, "unresolved": unresolved, "title_mismatches": title_mismatches},
        "program_associations": {
            "courses_per_program": dict(Counter(program for r in cdfs for program in {p for p in r["programs"]})),
            "shared_courses": sorted(code for code, info in index["courses"].items() if len(info["programs"]) > 1),
        },
        "version_conflicts": conflicts,
    }


def markdown_report(report):
    t = report["totals"]
    lines = [
        "# CDF dataset quality report", "",
        "## Documents", "",
        f"- Files: {t['files']} | unique (by SHA-256): {t['unique_documents']} | duplicate files: {t['duplicate_files']}",
        f"- Standard CDFs: {t['standard_cdfs']} | excluded documents: {t['excluded_documents']} ({t['excluded_files']} files) | distinct course codes: {t['distinct_courses']}",
        f"- Extraction: {t['extraction']['success']} success, {t['extraction']['partial']} partial, {t['extraction']['failed']} failed", "",
        "## Excluded documents", "",
    ]
    lines += [f"- {e['kind']}: {', '.join(e['files'])} ({e['reason']})" for e in report["excluded"]]
    lines += ["", "## Partial or failed extractions", ""]
    lines += [f"- {p['status']}: {', '.join(p['files'])} — {'; '.join(e['field'] + ': ' + e['message'] for e in p['errors']) or p.get('error')}" for p in report["partial_or_failed"]] or ["- None"]
    manual = report["manual_verification"]
    lines += ["", "## Manual verification (field level)", ""]
    if manual:
        lines.append(f"Overall: {manual['accuracy_percent']}% of {manual['fields_checked']} fields correct ({manual['incorrect_or_missed']} incorrect or missed).")
        lines += ["", "| Document | Version | Fields | Incorrect | Missed | Accuracy |", "|---|---|---|---|---|---|"]
        lines += [f"| {d['file']} | {d['version']} | {d['fields_checked']} | {d['incorrect']} | {d['missed']} | {d['accuracy_percent']}% |" for d in manual["documents"]]
    else:
        lines.append("Not yet recorded.")
    lines += ["", "## Missing fields", ""]
    lines += [f"- {field}: {len(items)} — " + "; ".join(items) for field, items in report["missing_fields"].items()] or ["- None"]
    lines += ["", "## Inconsistencies (flagged, not corrected)", ""]
    lines += [f"- {name} ({len(items)}): " + "; ".join(items) for name, items in report["inconsistencies"].items()] or ["- None"]
    lines += ["", "## Bloom terms", ""]
    lines += [f"- {b['raw']} → {b['level']}{'' if b['standard'] else ' (non-standard term)'}: {b['count']}" for b in report["bloom_terms"]]
    pre = report["prerequisites"]
    lines += ["", "## Prerequisite relationships", "", f"- Edges: {len(pre['edges'])} | unresolved references: {len(pre['unresolved'])} | title mismatches: {len(pre['title_mismatches'])}", ""]
    lines += [f"- Unresolved: {u['course']} → {u['prerequisite'] or '?'} (\"{u['reference']}\")" for u in pre["unresolved"]]
    lines += [f"- Title mismatch: {m['course']} → {m['prerequisite']} referenced as \"{m['referenced_title']}\", dataset title(s): {', '.join(m['dataset_titles'])}" for m in pre["title_mismatches"]]
    lines += ["", "## Program associations", "", "- Courses per program: " + ", ".join(f"{k} {v}" for k, v in sorted(report["program_associations"]["courses_per_program"].items())),
              f"- Courses shared by more than one program: {len(report['program_associations']['shared_courses'])}", "", "## Version conflicts", ""]
    for conflict in report["version_conflicts"]:
        docs = "; ".join(f"{d['document_id']} V{'/'.join(d['versions']) or '?'} [{', '.join(d['programs'])}]" for d in conflict["documents"])
        lines.append(f"- {conflict['course']}: {docs} — differs in: {', '.join(conflict['differing_fields']) or 'formatting only (identical extracted content)'}")
    return "\n".join(lines) + "\n"
