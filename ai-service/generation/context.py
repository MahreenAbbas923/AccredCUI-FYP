import re
from collections import Counter
from pathlib import Path

from ingestion.dataset import read_json
from ingestion.normalize import clean, credit_hours
from knowledge.graph import course_node, normalize_code
from knowledge.retrieval import version_matches
from knowledge.topics import course_units, rank_topics

LIMITS = {"max_item_chars": 700, "max_context_chars": 30000, "max_prerequisite_units": 8, "min_relevance": 0.25, "advanced_compatibility": 0.10}
PRIORITY = {"existing_course": 0, "recommended_topic": 1, "foundational_revision": 2, "reference_evidence": 3, "prerequisite_unit": 4}
BLOOM_LEVELS = {
    "Cognitive": ["Remembering", "Understanding", "Applying", "Analyzing", "Evaluating", "Creating"],
    "Psychomotor": ["Perception", "Set", "Guided Response", "Mechanism", "Complex Overt Response", "Adaptation", "Origination",
                    "Imitation", "Manipulation", "Precision", "Articulation", "Naturalization"],
    "Affective": ["Receiving", "Responding", "Valuing", "Organization", "Characterization"],
}


def safe_text(text, limit):
    text = re.sub(r"</?\s*evidence[^>]*>", "[evidence tag removed]", clean(text), flags=re.IGNORECASE)
    return text if len(text) <= limit else text[: limit - 3] + "..."


def relations_of(processed_dir):
    return read_json(Path(processed_dir) / "knowledge_base" / "relations.json")


def document_source(document, pages=None, chunk_id=None):
    return {"course_code": document["course_code"], "document_id": document["document_id"], "cdf_version": document["cdf_version"],
            "pages": sorted(set(p for p in (pages or []) if p)),
            "programs": list(document["programs"]), "files": [o["path"] for o in document["occurrences"]], "chunk_id": chunk_id}


def choose_document(relations, code, program, version):
    documents = [d for d in relations["documents"] if d["course_code"] == code and (not program or program in d["programs"])]
    if version:
        documents = [d for d in documents if version_matches(version, d["cdf_version"])]
    if not documents:
        raise KeyError(f"no CDF found for {code}" + (f" in {program}" if program else "") + (f" version {version}" if version else ""))
    if len(documents) > 1:
        options = "; ".join(f"V{d['cdf_version']} {d['programs']}" for d in documents)
        raise ValueError(f"{code} has {len(documents)} different CDFs ({options}); choose one with --program and/or --version")
    return documents[0]


def dataset_conventions(processed_dir, program):
    mapping_types, numbers, tools, contact, considered = Counter(), {}, Counter(), Counter(), 0
    for path in sorted((Path(processed_dir) / "documents").glob("*.json")):
        record = read_json(path)
        if record.get("kind", "cdf") != "cdf" or (program and program not in record.get("programs", [])):
            continue
        considered += 1
        clos = record.get("clos", {})
        if clos.get("mapping_type"):
            mapping_types[clos["mapping_type"]] += 1
            for clo in clos.get("theory", []) + clos.get("lab", []):
                numbers.setdefault(clos["mapping_type"], set()).update(clo.get("mapping", {}).get("list", []))
        for tool in record.get("assessment", {}).get("tools", []):
            if tool.get("tool"):
                tools[clean(tool["tool"])] += 1
        hours = (record.get("course") or {}).get("credit_hours") or {}
        total = (record.get("units") or {}).get("total_contact_hours")
        if hours.get("theory") is not None and total is not None:
            contact["15 x theory credit hours" if abs(total - 15 * hours["theory"]) < 0.01 else "other"] += 1
    mapping_type = mapping_types.most_common(1)[0][0] if mapping_types else None
    return {"documents_considered": considered, "mapping_type": mapping_type, "mapping_types_seen": dict(mapping_types),
            "allowed_mapping_numbers": sorted(numbers.get(mapping_type, set())), "assessment_tools": [t for t, _ in tools.most_common(8)],
            "contact_hours_rule": dict(contact), "bloom_levels": BLOOM_LEVELS}


def existing_items(record, document):
    items = []
    sections = record.get("sections", {})
    pages = lambda name: (sections.get(name) or {}).get("pages", [])
    course = record.get("course") or {}
    hours = (course.get("credit_hours") or {}).get("raw")
    info = f"Course code {course.get('code')}; title {course.get('title')}; credit hours {hours}; prerequisites {(course.get('prerequisites') or {}).get('raw')}"
    items.append(("existing_course", "course_information", info, [document_source(document, pages("course_information"))], None))
    if record.get("objectives"):
        items.append(("existing_course", "objectives", " | ".join(record["objectives"]), [document_source(document, pages("objectives"))], None))
    if record.get("contents"):
        items.append(("existing_course", "contents", record["contents"], [document_source(document, pages("contents"))], None))
    for unit in (record.get("units") or {}).get("items", []):
        text = f"Unit {unit['unit']} ({unit.get('teaching_hours_raw') or unit.get('teaching_hours')} hours): {unit.get('topic')}"
        items.append(("existing_course", f"unit-{unit['unit']}", text, [document_source(document, [unit.get("page")])], {"unit": unit}))
    clos = record.get("clos") or {}
    for clo in clos.get("theory", []) + clos.get("lab", []):
        text = (f"{clo['id']} ({clo.get('type')}): {clo.get('statement')} | Bloom {((clo.get('bloom') or {}).get('level'))} | units "
                f"{(clo.get('units') or {}).get('raw')} | {clos.get('mapping_type')} {(clo.get('mapping') or {}).get('raw')}")
        items.append(("existing_course", clo["id"], text, [document_source(document, [clo.get("page")])], {"clo": clo}))
    for tool in (record.get("assessment") or {}).get("tools", []):
        used = "; ".join(f"{k}: {v}" for k, v in tool.get("by_clo", {}).items() if v)
        items.append(("existing_course", "assessment", f"{tool.get('tool')}: {used}", [document_source(document, pages("assessment"))], None))
    books = record.get("books") or {}
    listed = [f"Textbook: {b}" for b in books.get("textbooks", [])] + [f"Reference: {b}" for b in books.get("references", [])] + \
             [f"Book: {b}" for b in books.get("unlabelled", [])]
    if listed:
        items.append(("existing_course", "references", " | ".join(listed), [document_source(document, pages("books"))], None))
    return items


def topic_item(kind, entry, chunks_by_id):
    unit_text = " / ".join(dict.fromkeys(chunks_by_id[s["chunk_id"]]["text"].split("\n", 1)[-1] for s in entry["sources"] if s["chunk_id"] in chunks_by_id))
    breakdown = entry["breakdown"]
    text = (f"Candidate topic: {entry['topic']} (score {entry['score']:.3f}, relevance {breakdown['relevance']['value']:.2f}, "
            f"prerequisite compatibility {breakdown['prerequisite_compatibility']['value']:.2f}). Source unit: {unit_text}")
    sources = [{k: s[k] for k in ("course_code", "document_id", "cdf_version", "pages", "programs", "files", "chunk_id")} for s in entry["sources"]]
    return (kind, entry["topic"], text, sources, {"entry": entry})


def build_context(processed_dir, corpus, graph, request, retrieval_options, embed_texts=None, topic_settings=None, limits=None):
    limits = dict(LIMITS, **(limits or {}))
    program = request.get("program").upper() if request.get("program") else None
    target = normalize_code(request["course"]) if request.get("course") else None
    relations = relations_of(processed_dir)
    warnings, unresolved = [], []
    document = record = None
    if target:
        document = choose_document(relations, target, program, request.get("version"))
        record = read_json(Path(processed_dir) / "documents" / f"{document['document_id']}.json")
        if record.get("status") == "partial":
            warnings.append(f"the existing CDF {document['document_id']} was only partially extracted; missing sections are not invented")
        query = request.get("query")
        version = document["cdf_version"]
    else:
        if not request.get("title") or not request.get("query"):
            raise ValueError("new-course generation needs --title and --query (course requirements and academic focus)")
        query = f"{request['title']}. {request['query']}"
        version = None
    ranked = rank_topics(graph, query, corpus, target, request.get("prerequisites", []), program, version, topic_settings, embed_texts, **retrieval_options)
    warnings += ranked["warnings"]
    chunks_by_id = {c["chunk_id"]: c for c in corpus["chunks"]}
    items = existing_items(record, document) if record else []
    included, excluded = [], []
    picks = [("recommended_topic", e) for e in (ranked.get("recommended_additions") if target else ranked.get("selected")) or []]
    picks += [("foundational_revision", e) for e in ranked.get("foundational_revision", [])]
    for kind, entry in picks:
        breakdown = entry["breakdown"]
        if breakdown["relevance"]["value"] < limits["min_relevance"]:
            excluded.append({"topic": entry["topic"], "reason": f"relevance {breakdown['relevance']['value']:.2f} below {limits['min_relevance']}",
                             "sources": entry["sources"]})
        elif breakdown["prerequisite_compatibility"]["value"] <= limits["advanced_compatibility"]:
            excluded.append({"topic": entry["topic"], "reason": breakdown["prerequisite_compatibility"]["reason"], "sources": entry["sources"]})
        else:
            items.append(topic_item(kind, entry, chunks_by_id))
            included.append(dict(entry, kind=kind))
    for entry in ranked.get("not_selected", []):
        if entry["classification"] == "repetition":
            excluded.append({"topic": entry["topic"], "reason": entry["reason"], "sources": entry["sources"]})
    foundation = ranked["foundation"]
    documents = {d["document_id"]: d for d in relations["documents"]}
    for item in foundation:
        if not item["in_dataset"]:
            unresolved.append(f"prerequisite {item['code']} has no CDF in the dataset; its content cannot be checked")
            continue
        if item["depth"] != 1:
            continue
        for unit in course_units(graph, item["code"], program)[: limits["max_prerequisite_units"]]:
            items.append(("prerequisite_unit", f"{item['code']} unit-{unit['unit']}", f"{item['code']} Unit {unit['unit']}: {unit['text']}",
                          [document_source(documents[unit["document_id"]], unit["pages"], unit["chunk_id"])], None))
    reference_courses = sorted({s["course_code"] for e in included for s in e["sources"] if s["course_code"] != target})
    for chunk in corpus["chunks"]:
        if chunk["section_type"] == "references" and chunk["course_code"] in reference_courses:
            source = next((s for s in chunk["sources"] if not program or any(o["program"] == program for o in s["occurrences"])), None)
            if source:
                items.append(("reference_evidence", f"{chunk['course_code']} references", chunk["text"].split("\n", 1)[-1],
                              [document_source(documents[source["document_id"]], source["pages"], chunk["chunk_id"])], None))
    items.sort(key=lambda item: PRIORITY[item[0]])
    evidence, total, dropped = [], 0, Counter()
    for kind, section, text, sources, extra in items:
        text = safe_text(text, limits["max_item_chars"])
        if total + len(text) > limits["max_context_chars"] and kind != "existing_course":
            dropped[kind] += 1
            continue
        total += len(text)
        evidence.append({"id": f"E{len(evidence) + 1}", "kind": kind, "section": section, "text": text, "sources": sources, "extra": extra})
    if dropped:
        warnings.append("context limit reached; left out " + ", ".join(f"{n} {k} item(s)" for k, n in dropped.items()))
    hours = credit_hours(request.get("credit_hours")) if request.get("credit_hours") else ((record or {}).get("course") or {}).get("credit_hours") or credit_hours(None)
    if request.get("credit_hours") and hours["total"] is None:
        raise ValueError(f"credit hours '{request['credit_hours']}' not understood; use the CDF form, e.g. 3(2,1)")
    conventions = dataset_conventions(processed_dir, program)
    if record:
        conventions["mapping_type"] = (record.get("clos") or {}).get("mapping_type") or conventions["mapping_type"]
        target_hours = (record.get("units") or {}).get("total_contact_hours")
    else:
        rule = conventions["contact_hours_rule"]
        target_hours = 15 * hours["theory"] if hours.get("theory") is not None and rule.get("15 x theory credit hours", 0) > rule.get("other", 0) else None
        if hours["total"] is None:
            unresolved.append("credit hours were not given; pass --credit-hours, e.g. 3(2,1)")
    if target_hours is None:
        unresolved.append("total contact hours could not be determined from the dataset")
    prerequisites = [{"code": f["code"], "in_dataset": f["in_dataset"],
                      "title": (sorted(graph.nodes[course_node(f["code"])]["titles"]) or [None])[0] if f["in_dataset"] else None}
                     for f in foundation if f["depth"] == 1]
    return {
        "mode": "revision" if target else "new_course", "clo_only": bool(request.get("clo_only")), "course": target,
        "title": ((record or {}).get("course") or {}).get("title") or request.get("title"), "program": program, "version": version,
        "query": query, "requirements": request.get("query"), "credit_hours": hours, "target_contact_hours": target_hours, "prerequisites": prerequisites, "foundation": foundation,
        "conventions": conventions, "document": document, "record": record, "evidence": evidence, "included_topics": included,
        "excluded_recommendations": excluded, "warnings": warnings, "unresolved": unresolved, "limits": limits,
        "context_chars": total, "estimated_prompt_tokens": None,
    }
