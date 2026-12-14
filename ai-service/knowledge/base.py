import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

from ingestion.dataset import load_records, write_json
from .chunks import CHUNK_SCHEMA_VERSION, SECTION_TYPES, build_chunks


def merge_chunks(raw_chunks):
    merged = {}
    for chunk in raw_chunks:
        key = chunk["content_hash"]
        if key not in merged:
            merged[key] = {
                "chunk_id": f"{chunk['course_code']}:{chunk['section_key']}:{key[:10]}",
                "content_hash": key,
                "course_code": chunk["course_code"],
                "course_title": chunk["course_title"],
                "section_type": chunk["section_type"],
                "section_key": chunk["section_key"],
                "text": chunk["text"],
                "data": chunk["data"],
                "sources": [],
            }
        merged[key]["sources"].append(chunk["source"])
    chunks = list(merged.values())
    variants = Counter((c["course_code"], c["section_type"], c["section_key"]) for c in chunks)
    for chunk in chunks:
        sources = chunk["sources"]
        chunk["programs"] = sorted({program for source in sources for program in source["programs"]})
        chunk["cdf_versions"] = sorted({source["cdf_version"] for source in sources if source["cdf_version"]})
        chunk["document_ids"] = sorted(source["document_id"] for source in sources)
        chunk["quality_flags"] = [dict(flag, document_id=source["document_id"]) for source in sources for flag in source["quality_flags"]]
        chunk["variant_count"] = variants[(chunk["course_code"], chunk["section_type"], chunk["section_key"])]
        chunk["char_count"] = len(chunk["text"])
        chunk["word_count"] = len(chunk["text"].split())
    return sorted(chunks, key=lambda c: (c["course_code"], SECTION_TYPES.index(c["section_type"]), c["section_key"], c["chunk_id"]))


def build_relations(records):
    cdfs = [r for r in records if r.get("kind") == "cdf" and (r.get("course") or {}).get("code")]
    known = defaultdict(set)
    for record in cdfs:
        known[record["course"]["code"]].add((record["course"].get("title") or "").lower())
    documents = [{
        "document_id": r["document_id"], "sha256": r["sha256"], "course_code": r["course"]["code"], "course_title": r["course"].get("title"),
        "cdf_version": r["source"]["version"], "extraction_status": r["status"], "parser_version": r.get("parser_version"),
        "pages": r["source"]["pages"], "programs": r["programs"],
        "occurrences": [{"program": o["program"], "path": o["path"], "file": o["file"], "version_from_name": o["version_from_name"]} for o in r["occurrences"]],
    } for r in cdfs]
    prerequisites = []
    for record in cdfs:
        pre = record["course"]["prerequisites"]
        for course in pre["courses"]:
            titles = known.get(course["code"], set())
            prerequisites.append({
                "course_code": record["course"]["code"], "prerequisite_code": course["code"], "prerequisite_title_raw": course["title"],
                "raw": pre["raw"], "document_id": record["document_id"], "programs": record["programs"],
                "resolved": course["code"] in known,
                "title_matches": None if not titles or not course["title"] else course["title"].lower() in titles,
            })
        if pre["raw"] and not pre["courses"] and not pre["raw"].strip().lower() in {"none", "-", "nil", "n/a"}:
            prerequisites.append({
                "course_code": record["course"]["code"], "prerequisite_code": None, "prerequisite_title_raw": None, "raw": pre["raw"],
                "document_id": record["document_id"], "programs": record["programs"], "resolved": False, "title_matches": None,
            })
    excluded = [{"document_id": r["document_id"], "kind": r["kind"], "files": [o["path"] for o in r["occurrences"]]} for r in records if r.get("kind") != "cdf"]
    return {"documents": documents, "prerequisites": prerequisites, "excluded_documents": excluded}


def expected_counts(record):
    return {
        "unit": sum(1 for u in record["units"]["items"] if u.get("topic")),
        "clo": sum(1 for c in record["clos"]["theory"] + record["clos"]["lab"] if c.get("statement")),
        "assessment": len(record["assessment"]["clos"]),
    }


def validate_knowledge_base(records, raw_chunks, chunks):
    cdfs = {r["document_id"]: r for r in records if r.get("kind") == "cdf"}
    problems = []
    ids = Counter(c["chunk_id"] for c in chunks)
    problems += [f"duplicate chunk_id {i}" for i, n in ids.items() if n > 1]
    for chunk in chunks:
        if not chunk["text"].strip() or not chunk["course_code"]:
            problems.append(f"{chunk['chunk_id']}: empty text or course code")
        for source in chunk["sources"]:
            if source["document_id"] not in cdfs:
                problems.append(f"{chunk['chunk_id']}: unknown source {source['document_id']}")
            if not source["files"] or not source["pages"]:
                problems.append(f"{chunk['chunk_id']}: source {source['document_id']} lacks file or page reference")
        if set(chunk["programs"]) != {p for s in chunk["sources"] for p in s["programs"]}:
            problems.append(f"{chunk['chunk_id']}: program associations lost")
    per_document = defaultdict(Counter)
    for chunk in raw_chunks:
        per_document[chunk["source"]["document_id"]][chunk["section_type"]] += 1
    for document_id, record in cdfs.items():
        for section_type, expected in expected_counts(record).items():
            if per_document[document_id][section_type] != expected:
                problems.append(f"{document_id}: {section_type} chunks {per_document[document_id][section_type]} vs {expected} extracted items")
    traced = sum(len(c["sources"]) for c in chunks)
    if traced != len(raw_chunks):
        problems.append(f"source references {traced} vs pre-merge chunks {len(raw_chunks)}")
    return {"passed": not problems, "problems": problems[:100], "problem_count": len(problems)}


def length_stats(values):
    return {"min": min(values), "median": median(values), "max": max(values)} if values else None


def build_report(records, raw_chunks, chunks, relations, validation):
    cdfs = [r for r in records if r.get("kind") == "cdf"]
    by_section = defaultdict(list)
    for chunk in chunks:
        by_section[chunk["section_type"]].append(chunk)
    absent = Counter()
    for record in cdfs:
        present = {c["section_type"] for c in raw_chunks if c["source"]["document_id"] == record["document_id"]}
        absent.update(section for section in SECTION_TYPES if section not in present)
    pre = relations["prerequisites"]
    return {
        "chunk_schema_version": CHUNK_SCHEMA_VERSION,
        "documents": {"cdfs": len(cdfs), "by_status": dict(Counter(r["status"] for r in cdfs)), "excluded": len(relations["excluded_documents"])},
        "chunks": {
            "before_merge": len(raw_chunks), "unique": len(chunks), "merged_duplicates": len(raw_chunks) - len(chunks),
            "shared_across_documents": sum(1 for c in chunks if len(c["sources"]) > 1),
            "with_conflicting_variants": sum(1 for c in chunks if c["variant_count"] > 1),
            "with_quality_flags": sum(1 for c in chunks if c["quality_flags"]),
            "from_partial_documents": sum(1 for c in chunks if any(s["extraction_status"] == "partial" for s in c["sources"])),
        },
        "sections": {
            section: {"chunks": len(items), "chars": length_stats([c["char_count"] for c in items]), "words": length_stats([c["word_count"] for c in items])}
            for section, items in ((s, by_section[s]) for s in SECTION_TYPES)
        },
        "sections_absent_in_documents": dict(absent),
        "chars_overall": length_stats([c["char_count"] for c in chunks]),
        "programs": dict(sorted(Counter(p for c in chunks for p in c["programs"]).items())),
        "prerequisites": {"edges": len(pre), "resolved": sum(1 for p in pre if p["resolved"]), "unresolved": [
            {"course": p["course_code"], "prerequisite": p["prerequisite_code"], "raw": p["raw"]} for p in pre if not p["resolved"]]},
        "validation": validation,
    }


def markdown(report):
    c = report["chunks"]
    lines = ["# Knowledge base report", "",
             f"- CDF documents: {report['documents']['cdfs']} {report['documents']['by_status']} | excluded: {report['documents']['excluded']}",
             f"- Chunks: {c['unique']} unique from {c['before_merge']} ({c['merged_duplicates']} duplicates merged; {c['shared_across_documents']} shared by several documents)",
             f"- Chunks with conflicting variants: {c['with_conflicting_variants']} | with quality flags: {c['with_quality_flags']} | from partial documents: {c['from_partial_documents']}",
             f"- Validation: {'passed' if report['validation']['passed'] else 'FAILED'} ({report['validation']['problem_count']} problems)", "",
             "| Section | Chunks | Chars min/median/max | Documents without it |", "|---|---|---|---|"]
    for section, stats in report["sections"].items():
        chars = stats["chars"]
        lines.append(f"| {section} | {stats['chunks']} | {chars['min']}/{chars['median']}/{chars['max'] if chars else ''} | {report['sections_absent_in_documents'].get(section, 0)} |" if chars else f"| {section} | 0 | - | {report['sections_absent_in_documents'].get(section, 0)} |")
    pre = report["prerequisites"]
    lines += ["", f"- Prerequisite edges: {pre['edges']} ({pre['resolved']} resolved, {len(pre['unresolved'])} unresolved)", f"- Chunks per program: {report['programs']}"]
    lines += [f"- Problem: {p}" for p in report["validation"]["problems"]]
    return "\n".join(lines) + "\n"


def build_knowledge_base(processed_dir):
    processed_dir = Path(processed_dir)
    out = processed_dir / "knowledge_base"
    records = load_records(processed_dir)
    raw_chunks = [chunk for record in records for chunk in build_chunks(record)]
    chunks = merge_chunks(raw_chunks)
    relations = build_relations(records)
    validation = validate_knowledge_base(records, raw_chunks, chunks)
    report = build_report(records, raw_chunks, chunks, relations, validation)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "chunks.jsonl", "w", encoding="utf-8") as handle:
        for chunk in chunks:
            handle.write(json.dumps(chunk, ensure_ascii=False) + "\n")
    write_json(out / "relations.json", relations)
    write_json(out / "kb_report.json", report)
    (out / "kb_report.md").write_text(markdown(report), encoding="utf-8")
    return report
