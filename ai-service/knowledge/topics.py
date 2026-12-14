import math
from collections import defaultdict

from .graph import course_node, detect_issues, normalize_code, prerequisites, topic_phrases
from .retrieval import describe, filter_chunks, normalize_filters, retrieve, tokenize, variant_map

# Heuristic starting values. They have not been tuned or evaluated yet; change them through the CLI flags.
DEFAULTS = {
    "w_relevance": 0.40, "w_compatibility": 0.25, "w_coverage": 0.20, "w_redundancy": 0.35,
    "count": 10, "candidate_chunks": 40, "min_score": 0.10, "min_candidates": 5,
    "overlap_threshold": 0.60, "revision_relevance": 0.50, "max_revision": 2, "revision_discount": 0.25,
    "advanced_compatibility": 0.10, "neutral_compatibility": 0.50, "query_words": 120, "review_existing": False,
}


def clip(value):
    return max(0.0, min(1.0, value))


def min_max(values):
    low, high = min(values.values(), default=0), max(values.values(), default=0)
    return {key: 1.0 if high == low else (value - low) / (high - low) for key, value in values.items()}


def cosine(a, b):
    return clip(sum(x * y for x, y in zip(a, b)))


def jaccard(a, b):
    return len(a & b) / len(a | b) if a and b else 0.0


def topic_tokens(text, prefixes):
    return {t for t in tokenize(text, prefixes) if not t.isdigit()}


def course_units(graph, code, program=None):
    units = []
    node = course_node(code)
    if node not in graph:
        return units
    for _, doc, data in graph.out_edges(node, data=True):
        if data["relation"] != "described_by" or (program and program not in graph.nodes[doc]["programs"]):
            continue
        for _, unit, edge in graph.out_edges(doc, data=True):
            if graph.nodes[unit]["type"] == "unit":
                units.append({"chunk_id": graph.nodes[unit]["chunk_id"], "unit": graph.nodes[unit]["unit"], "text": graph.nodes[unit]["text"],
                              "document_id": graph.nodes[doc]["document_id"], "cdf_version": graph.nodes[doc]["cdf_version"], "pages": edge["pages"]})
    return units


def course_documents(graph, code, program=None):
    node = course_node(code)
    if node not in graph:
        return []
    return [graph.nodes[d] for _, d, e in graph.out_edges(node, data=True)
            if e["relation"] == "described_by" and (not program or program in graph.nodes[d]["programs"])]


def foundation(graph, target, declared, program, version):
    found = {}
    if target:
        for item in prerequisites(graph, target, True, program, version):
            found.setdefault(item["code"] or item["raw"], item)
    for code in declared:
        code = normalize_code(code)
        node = course_node(code)
        in_dataset = node in graph and graph.nodes[node]["in_dataset"]
        found.setdefault(code, {"code": code, "in_dataset": in_dataset, "depth": 1, "path": [code], "evidence": [], "declared": True,
                                "titles": sorted(graph.nodes[node]["titles"]) if in_dataset else []})
        if in_dataset:
            for item in prerequisites(graph, code, True, program):
                found.setdefault(item["code"] or item["raw"], dict(item, depth=item["depth"] + 1, path=[code] + item["path"]))
    return found


def compatibility(graph, course, target, base, program, conflicts, settings, cache):
    if course == target:
        return 1.0, "topic is already part of the course"
    if course in base:
        return 1.0, f"from prerequisite course {course} (depth {base[course]['depth']}); foundational"
    if course not in cache:
        cache[course] = prerequisites(graph, course, True, program) if course_node(course) in graph else []
    required = cache[course]
    names = {item["code"] or item["raw"] for item in required}
    if target and target in names:
        return settings["advanced_compatibility"], f"{course} builds on {target}; topic is likely beyond the course's level"
    if not names:
        return settings["neutral_compatibility"], f"no prerequisite records for {course}; compatibility unknown (neutral value)"
    covered = sorted(names & set(base))
    missing = sorted(names - set(base))
    note = f"{course} requires {len(names)} course(s); {len(covered)} in the foundation" + (f"; missing {', '.join(missing)}" if missing else "")
    if course in conflicts:
        note += f"; {course} lists different prerequisites in different CDF versions (all versions used)"
    return len(covered) / len(names), note


def collect_candidates(results, prefixes, target):
    topics = {}
    for result in results:
        if result["section_type"] != "unit":
            continue
        body = result["text"].split("\n", 1)[-1]
        for key, label in topic_phrases(body):
            topic = topics.setdefault(key, {"key": key, "label": label, "tokens": topic_tokens(label, prefixes), "evidence": [], "chunk_score": 0.0})
            topic["chunk_score"] = max(topic["chunk_score"], result["score"])
            for source in result["sources"]:
                topic["evidence"].append({"chunk_id": result["chunk_id"], "course_code": result["course_code"], "course_title": result["course_title"],
                                          "unit": result["section_key"], "document_id": source["document_id"], "cdf_version": source["cdf_version"],
                                          "extraction_status": source["extraction_status"], "pages": source["pages"], "programs": source["programs"],
                                          "files": source["files"], "retrieval_score": result["score"]})
    for topic in topics.values():
        topic["courses"] = sorted({e["course_code"] for e in topic["evidence"]})
        topic["origin"] = "existing" if target in topic["courses"] else "new"
    return topics


def prerequisite_phrases(graph, base, program, prefixes):
    phrases = []
    for code, item in base.items():
        if not item.get("in_dataset"):
            continue
        for unit in course_units(graph, code, program):
            for key, label in topic_phrases(unit["text"]):
                phrases.append({"key": key, "label": label, "tokens": topic_tokens(label, prefixes), "course": code, "depth": item["depth"],
                                "document_id": unit["document_id"], "cdf_version": unit["cdf_version"], "unit": unit["unit"], "pages": unit["pages"]})
    return phrases


def similarity(a, b, vectors):
    if vectors is not None and a["key"] in vectors and b["key"] in vectors:
        return cosine(vectors[a["key"]], vectors[b["key"]])
    return jaccard(a["tokens"], b["tokens"])


def version_flags(graph, topic, program):
    flags = []
    for course in topic["courses"]:
        documents = course_documents(graph, course, program)
        versions = {d["cdf_version"] for d in documents}
        seen = {e["document_id"] for e in topic["evidence"] if e["course_code"] == course}
        if len(documents) > 1 and len(seen) < len(documents):
            found = sorted({e["cdf_version"] for e in topic["evidence"] if e["course_code"] == course})
            flags.append(f"in {course} the topic appears only in CDF version(s) {', '.join(found)} of {', '.join(sorted(versions))}")
    if all(e["extraction_status"] == "partial" for e in topic["evidence"]):
        flags.append("all evidence comes from partially extracted CDFs")
    if len({e["document_id"] for e in topic["evidence"]}) == 1:
        flags.append("supported by a single CDF")
    return flags


def score_round(topic, selected, state, settings):
    w = settings
    similar = max(((similarity(topic, s, state["vectors"]), s) for s in selected), default=(0.0, None), key=lambda item: item[0])
    overlap = max(((similarity(topic, p, state["vectors"]), p) for p in state["prerequisite_phrases"]), default=(0.0, None), key=lambda item: item[0])
    revisions = sum(1 for s in selected if s["classification"] == "foundational_revision")
    if overlap[0] >= w["overlap_threshold"]:
        already_covered = similar[0] >= w["overlap_threshold"]
        if topic["relevance"] >= w["revision_relevance"] and revisions < w["max_revision"] and not already_covered:
            classification, penalty = "foundational_revision", overlap[0] * w["revision_discount"]
        else:
            classification, penalty = "repetition", overlap[0]
    else:
        classification, penalty = ("existing" if topic["origin"] == "existing" else "new_content"), overlap[0]
    redundancy = max(similar[0], penalty)
    gain = sorted((topic["tokens"] & state["aspects"]) - state["covered"])
    return classification, redundancy, gain, similar, overlap


def rank_topics(graph, query, corpus, target=None, declared=(), program=None, version=None, settings=None, embed_texts=None, **retrieval_options):
    settings = dict(DEFAULTS, **(settings or {}))
    target = normalize_code(target) if target else None
    program = program.upper() if program else None
    warnings, prefixes = [], corpus["bm25"]["prefixes"]
    if target and (course_node(target) not in graph or not graph.nodes[course_node(target)]["in_dataset"]):
        raise KeyError(f"course {target} has no CDF in the dataset; use new-course mode instead")
    if not target and not query:
        raise ValueError("new-course mode needs a description (--query)")
    issues = detect_issues(graph)
    conflicts = {c["course"] for c in issues["prerequisite_conflicts"]}
    if target:
        title = sorted(graph.nodes[course_node(target)]["titles"])
        documents = course_documents(graph, target, program)
        if not documents:
            raise KeyError(f"course {target} has no CDF for program {program}")
        if len({d["cdf_version"] for d in documents}) > 1 and not version:
            warnings.append(f"{target} has CDF versions {', '.join(sorted({d['cdf_version'] for d in documents}))}; topics from all versions are considered")
        if target in conflicts:
            warnings.append(f"{target} lists different prerequisites in different CDF versions; the foundation uses the selected program and version")
        contents = next((c["text"].split("\n", 1)[-1] for c in corpus["chunks"] if c["course_code"] == target and c["section_type"] == "contents"), "")
        query = " ".join(f"{' '.join(title)} {query or contents}".split()[:settings["query_words"]])
    base = foundation(graph, target, declared, program, version)
    unresolved = sorted(code for code, item in base.items() if not item.get("in_dataset"))
    if unresolved:
        warnings.append(f"prerequisite(s) without a CDF in the dataset: {', '.join(unresolved)}; their topics cannot be checked for repetition")
    if not base:
        warnings.append("no prerequisite records: foundational knowledge and repetition cannot be assessed")

    filters = normalize_filters(programs=[program] if program else None, sections=["unit"])
    results = retrieve(query, corpus, top_k=settings["candidate_chunks"], filters=filters, **retrieval_options)["results"]
    existing_results = []
    if target:
        own_filters = normalize_filters(courses=[target], programs=[program] if program else None, versions=[version] if version else None, sections=["unit"])
        scores = {r["chunk_id"]: r["score"] for r in results}
        scores.update({r["chunk_id"]: r["score"] for r in retrieve(query, corpus, top_k=settings["candidate_chunks"], filters=own_filters,
                                                                    **retrieval_options)["results"]})
        allowed = filter_chunks(corpus["chunks"], own_filters)
        variants = variant_map(corpus["chunks"])
        for chunk in corpus["chunks"]:
            if chunk["chunk_id"] in allowed:
                result = describe(chunk, allowed[chunk["chunk_id"]], variants[(chunk["course_code"], chunk["section_type"], chunk["section_key"])])
                existing_results.append(dict(result, score=scores.get(chunk["chunk_id"], 0.0)))
        results = [r for r in results if r["course_code"] != target]
    candidates = collect_candidates(results + existing_results, prefixes, target)
    response = {"mode": "revision" if target else "new_course", "course": target, "query": query, "declared_prerequisites": sorted(declared),
                "program": program, "version": version, "settings": settings, "warnings": warnings, "foundation": [
                    {"code": code, "depth": item["depth"], "in_dataset": item.get("in_dataset", False), "path": item["path"]} for code, item in sorted(base.items())],
                "not_selected": []}
    if target:
        response.update(existing_core=[], recommended_additions=[], foundational_revision=[], review_suggestions=[] if settings["review_existing"] else None,
                        note="Existing course topics are retained. Recommended additions complement them and do not replace the curriculum.")
    else:
        response.update(selected=[], foundational_revision=[])
    additions_key = "recommended_additions" if target else "selected"
    new_candidates = [k for k, t in candidates.items() if t["origin"] != "existing"]
    if len(new_candidates) < settings["min_candidates"]:
        warnings.append(f"insufficient academic evidence: only {len(new_candidates)} candidate topic(s) outside the course found")
    if not candidates:
        return to_native(response)

    phrases = prerequisite_phrases(graph, base, program, prefixes)
    vectors, query_vector = None, None
    if embed_texts is not None:
        keys = sorted(candidates)
        encoded = [[float(x) for x in vector] for vector in embed_texts([candidates[k]["label"] for k in keys] + [p["label"] for p in phrases] + [query])]
        vectors = dict(zip(keys + [p["key"] for p in phrases], encoded))
        query_vector = encoded[-1]
    query_tokens = topic_tokens(query, prefixes) - ({target.lower()} if target else set())
    chunk_scores = min_max({k: t["chunk_score"] for k, t in candidates.items()})
    phrase_scores = min_max({k: cosine(vectors[k], query_vector) if vectors else (len(t["tokens"] & query_tokens) / len(t["tokens"]) if t["tokens"] else 0.0)
                             for k, t in candidates.items()})
    cache = {}
    for key, topic in candidates.items():
        topic["chunk_component"], topic["phrase_component"] = chunk_scores[key], phrase_scores[key]
        topic["relevance"] = (chunk_scores[key] + phrase_scores[key]) / 2
        best = max(((compatibility(graph, c, target, base, program, conflicts, settings, cache), c) for c in topic["courses"]), key=lambda item: item[0][0])
        topic["compatibility"], topic["compatibility_reason"], topic["compatibility_course"] = best[0][0], best[0][1], best[1]
        topic["flags"] = version_flags(graph, topic, program)

    state = {"vectors": vectors, "prerequisite_phrases": phrases, "aspects": query_tokens, "covered": set()}
    w = settings
    existing = sorted((t for t in candidates.values() if t["origin"] == "existing"), key=lambda t: (min_unit(t), t["key"]))
    for topic in existing:
        overlap = max(((similarity(topic, p, vectors), p) for p in phrases), default=(0.0, None), key=lambda item: item[0])
        entry = {"topic": topic["label"], "key": topic["key"], "status": "retained", "sources": attribution(topic), "flags": list(topic["flags"])}
        if overlap[0] >= w["overlap_threshold"]:
            entry["flags"].append(f"overlaps prerequisite topic '{overlap[1]['label']}' in {overlap[1]['course']} (similarity {overlap[0]:.2f}); "
                                  "kept, review whether it is needed foundational revision")
        response["existing_core"].append(entry)
        topic["classification"] = "existing"
        state["covered"] |= topic["tokens"] & state["aspects"]
    if target and w["review_existing"]:
        for topic in existing:
            classification, redundancy, gain, similar, overlap = score_round(topic, [], state, settings)
            if classification == "repetition" or topic["relevance"] < w["revision_relevance"] / 2:
                response["review_suggestions"].append({"topic": topic["label"], "key": topic["key"], "action": "review only; not removed automatically",
                                                       "reason": "repeats prerequisite content" if classification == "repetition" else "low relevance to the requested focus",
                                                       "sources": attribution(topic)})

    remaining = {k: candidates[k] for k in new_candidates}
    selected, chosen, last = list(existing), [], {}
    while remaining and sum(1 for t in chosen if t["classification"] != "foundational_revision") < w["count"]:
        scored = []
        rows = {key: score_round(topic, selected, state, settings) for key, topic in remaining.items()}
        top_gain = max((len(row[2]) for row in rows.values()), default=0)
        for key, (classification, redundancy, gain, similar, overlap) in rows.items():
            topic = remaining[key]
            coverage = len(gain) / top_gain if top_gain else 0.0
            parts = {"relevance": w["w_relevance"] * topic["relevance"], "prerequisite_compatibility": w["w_compatibility"] * topic["compatibility"],
                     "curriculum_coverage": w["w_coverage"] * coverage, "redundancy": -w["w_redundancy"] * redundancy}
            score = sum(parts.values())
            last[key] = explain(topic, classification, coverage, gain, redundancy, similar, overlap, parts, score)
            if classification != "repetition" and last[key]["sources"]:
                scored.append((score, key))
        if not scored:
            break
        scored.sort(key=lambda item: (-item[0], item[1]))
        score, key = scored[0]
        if score < w["min_score"]:
            break
        topic = remaining.pop(key)
        topic["classification"] = last[key]["classification"]
        selected.append(topic)
        chosen.append(topic)
        state["covered"] |= topic["tokens"] & state["aspects"]
        bucket = "foundational_revision" if topic["classification"] == "foundational_revision" else additions_key
        response[bucket].append(dict(last[key], order=len(response[bucket]) + 1))
    for key in sorted(remaining, key=lambda k: -last.get(k, {}).get("score", -math.inf))[:w["count"]]:
        if key in last:
            entry = dict(last[key])
            entry["reason"] = ("repeats prerequisite or existing content (never selected automatically)" if entry["classification"] == "repetition" else
                               "incomplete source attribution" if not entry["sources"] else
                               "score below the minimum" if entry["score"] < w["min_score"] else "lower score than the selected topics")
            response["not_selected"].append(entry)
    added = len(response[additions_key])
    if added < min(w["count"], len(new_candidates)):
        warnings.append(f"only {added} new topic(s) were selected; the rest repeat prerequisite content or score below {w['min_score']}")
    return to_native(response)


def min_unit(topic):
    numbers = [int(e["unit"].split("-")[-1]) for e in topic["evidence"] if e["unit"].split("-")[-1].isdigit()]
    return min(numbers, default=0)


def attribution(topic):
    sources, seen = [], set()
    for e in topic["evidence"]:
        key = (e["chunk_id"], e["document_id"])
        if key in seen or not (e["document_id"] and e["pages"] and e["files"] and e["programs"] and e["cdf_version"]):
            continue
        seen.add(key)
        sources.append({"course_code": e["course_code"], "course_title": e["course_title"], "chunk_id": e["chunk_id"], "unit": e["unit"],
                        "document_id": e["document_id"], "cdf_version": e["cdf_version"], "extraction_status": e["extraction_status"],
                        "pages": list(e["pages"]), "programs": list(e["programs"]), "files": list(e["files"])})
    return sorted(sources, key=lambda s: (s["course_code"], s["document_id"], s["unit"]))


def to_native(value):
    if isinstance(value, dict):
        return {str(k): to_native(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        items = [to_native(v) for v in value]
        return sorted(items) if isinstance(value, set) else items
    if hasattr(value, "tolist") and not isinstance(value, (str, bytes)):
        return to_native(value.tolist())
    if hasattr(value, "item") and not isinstance(value, (str, bytes, int, float, bool)):
        return value.item()
    if isinstance(value, float):
        return float(value)
    return value


def explain(topic, classification, coverage, gain, redundancy, similar, overlap, parts, score):
    return {
        "topic": topic["label"], "key": topic["key"], "classification": classification, "origin": topic["origin"], "score": round(score, 4),
        "breakdown": {
            "relevance": {"value": round(topic["relevance"], 4), "retrieval_score": round(topic["chunk_component"], 4),
                          "phrase_match": round(topic["phrase_component"], 4), "weighted": round(parts["relevance"], 4)},
            "prerequisite_compatibility": {"value": round(topic["compatibility"], 4), "course": topic["compatibility_course"],
                                           "reason": topic["compatibility_reason"], "weighted": round(parts["prerequisite_compatibility"], 4)},
            "curriculum_coverage": {"value": round(coverage, 4), "new_aspects": gain, "weighted": round(parts["curriculum_coverage"], 4)},
            "redundancy": {"value": round(redundancy, 4), "weighted": round(parts["redundancy"], 4),
                           "most_similar_selected": {"topic": similar[1]["label"], "similarity": round(similar[0], 4)} if similar[1] else None,
                           "prerequisite_overlap": {"topic": overlap[1]["label"], "course": overlap[1]["course"], "depth": overlap[1]["depth"],
                                                    "document_id": overlap[1]["document_id"], "pages": overlap[1]["pages"],
                                                    "similarity": round(overlap[0], 4)} if overlap[1] else None},
        },
        "sources": attribution(topic),
        "flags": topic["flags"],
    }


def format_topics(response):
    head = f"{response['mode']} | course {response['course'] or '(new)'} | program {response['program'] or 'all'} | version {response['version'] or 'all'}"
    lines = [head, f"query: {response['query'][:160]}"]
    lines.append("foundation: " + (", ".join(f"{f['code']}(d{f['depth']}{'' if f['in_dataset'] else ', no CDF'})" for f in response["foundation"]) or "none recorded"))
    lines += [f"warning: {w}" for w in response["warnings"]]
    if response["mode"] == "revision":
        lines.append(f"\n{response['note']}")
        lines.append(f"\nExisting core topics (retained, {len(response['existing_core'])}):")
        for item in response["existing_core"]:
            source = item["sources"][0] if item["sources"] else None
            where = f" [{source['unit']}, {source['document_id']} V{source['cdf_version']} p{source['pages']}]" if source else ""
            lines.append(f"- {item['topic']}{where}")
            lines += [f"    flag: {flag}" for flag in item["flags"] if not flag.startswith("supported by a single")]
        if response.get("review_suggestions"):
            lines.append("\nReview suggestions (not removed automatically):")
            lines += [f"- {item['topic']}: {item['reason']}" for item in response["review_suggestions"]]
    items = response["recommended_additions"] if response["mode"] == "revision" else response["selected"]
    title = "Recommended additions" if response["mode"] == "revision" else "Recommended topics"
    lines.append(f"\n{title}:" if items else f"\n{title}: none")
    for item in items:
        b = item["breakdown"]
        lines.append(f"{item['order']}. {item['topic']}  [{item['classification']}]  S = {item['score']:.3f}")
        lines.append(f"   relevance {b['relevance']['value']:.2f} (+{b['relevance']['weighted']:.3f}) | compatibility {b['prerequisite_compatibility']['value']:.2f} "
                     f"(+{b['prerequisite_compatibility']['weighted']:.3f}) | coverage {b['curriculum_coverage']['value']:.2f} (+{b['curriculum_coverage']['weighted']:.3f}) "
                     f"| redundancy {b['redundancy']['value']:.2f} ({b['redundancy']['weighted']:.3f})")
        lines.append(f"   compatibility: {b['prerequisite_compatibility']['reason']}")
        overlap = b["redundancy"]["prerequisite_overlap"]
        if overlap and overlap["similarity"] > 0:
            lines.append(f"   closest prerequisite topic: '{overlap['topic']}' in {overlap['course']} (similarity {overlap['similarity']:.2f})")
        for source in item["sources"][:4]:
            lines.append(f"   source {source['course_code']} {source['unit']} | {source['document_id']} V{source['cdf_version']} pages {source['pages']} "
                         f"{source['programs']}: {'; '.join(source['files'])}")
        lines += [f"   flag: {flag}" for flag in item["flags"]]
    if response["foundational_revision"]:
        lines.append(f"\nFoundational revision (brief recap of prerequisite content, at most {response['settings']['max_revision']}; not new content):")
        for item in response["foundational_revision"]:
            overlap = item["breakdown"]["redundancy"]["prerequisite_overlap"]
            source = item["sources"][0]
            lines.append(f"- {item['topic']} S = {item['score']:.3f}: recaps '{overlap['topic']}' from {overlap['course']} "
                         f"[{source['course_code']} {source['unit']}, {source['document_id']} V{source['cdf_version']} p{source['pages']}]")
    if response["not_selected"]:
        lines.append("\nNot selected (highest scores):")
        lines += [f"- {item['topic']} [{item['classification']}] S = {item['score']:.3f}: {item['reason']}" for item in response["not_selected"][:8]]
    return "\n".join(lines)
