import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import networkx as nx

from ingestion.dataset import read_json
from .retrieval import filter_chunks, normalize_filters, retrieve, version_matches

CONTEXT_SECTIONS = ("unit", "clo")
GENERIC_TOPICS = {
    "overview", "introduction", "intro", "basics", "basic concepts", "concepts", "fundamentals", "challenges", "issues", "applications",
    "application", "types", "tools", "techniques", "tools & techniques", "tools and techniques", "case study", "case studies", "examples",
    "history", "definition", "definitions", "principles", "advantages", "disadvantages", "components", "characteristics", "features",
    "models", "methods", "terminology", "background", "motivation", "scope", "importance", "benefits", "limitations", "practices",
    "algorithm", "algorithms", "analysis", "design", "implementation", "evaluation", "approaches", "trends", "future trends",
    "best practices", "importance", "platforms",
}


def course_node(code):
    return f"course:{code}"


def normalize_code(code):
    return re.sub(r"[\s_-]", "", code or "").upper()


def topic_phrases(text):
    text = re.sub(r"\s+\S*tact Hours$", "", re.sub(r"\s+", " ", text or "").strip()).strip().rstrip(".;")
    head, colon, rest = text.partition(":")
    pieces = [head] + re.split(r"[;,]", rest) if colon else re.split(r"[;,]", text)
    phrases = []
    for piece in pieces:
        label = re.sub(r"^(and|&)\s+", "", piece.strip(" .;:-"), flags=re.IGNORECASE).strip()
        key = re.sub(r"[^a-z0-9+#.\- ]", "", label.lower()).strip(" .-")
        if 3 <= len(key) <= 80 and key not in GENERIC_TOPICS and not key.replace(" ", "").isdigit() and key not in {k for k, _ in phrases}:
            phrases.append((key, label))
    return phrases


def chunk_index(chunks):
    index = {}
    for chunk in chunks:
        for source in chunk["sources"]:
            index[(source["document_id"], chunk["section_key"])] = chunk["chunk_id"]
    return index


def add_course(graph, code, in_dataset):
    node = course_node(code)
    if node not in graph:
        graph.add_node(node, type="course", code=code, in_dataset=in_dataset, titles={})
    elif in_dataset:
        graph.nodes[node]["in_dataset"] = True
    return node


def build_graph(processed_dir):
    processed_dir = Path(processed_dir)
    kb = processed_dir / "knowledge_base"
    relations = read_json(kb / "relations.json")
    with open(kb / "chunks.jsonl", encoding="utf-8") as handle:
        chunks = [json.loads(line) for line in handle]
    chunk_ids = chunk_index(chunks)
    graph = nx.DiGraph()
    documents = {d["document_id"]: d for d in relations["documents"]}
    for document in relations["documents"]:
        record = read_json(processed_dir / "documents" / f"{document['document_id']}.json")
        code = document["course_code"]
        course = add_course(graph, code, True)
        if document["course_title"]:
            graph.nodes[course]["titles"].setdefault(document["course_title"], []).append(document["document_id"])
        doc = f"document:{document['document_id']}"
        pre = record["course"]["prerequisites"]
        graph.add_node(doc, type="cdf_document", document_id=document["document_id"], course_code=code, cdf_version=document["cdf_version"],
                       extraction_status=document["extraction_status"], programs=document["programs"],
                       files=[o["path"] for o in document["occurrences"]], prerequisites_raw=pre["raw"],
                       prerequisite_keys=sorted(c["code"] for c in pre["courses"]))
        graph.add_edge(course, doc, relation="described_by")
        for occurrence in document["occurrences"]:
            program = f"program:{occurrence['program']}"
            graph.add_node(program, type="program", code=occurrence["program"])
            files = graph.get_edge_data(doc, program, {}).get("files", [])
            graph.add_edge(doc, program, relation="offered_in", files=files + [occurrence["path"]])
            course_docs = graph.get_edge_data(course, program, {}).get("document_ids", [])
            graph.add_edge(course, program, relation="offered_in", document_ids=sorted(set(course_docs + [document["document_id"]])))
        units = {}
        for unit in record["units"]["items"]:
            chunk_id = chunk_ids.get((document["document_id"], f"unit-{unit['unit']}"))
            if not chunk_id or not unit.get("topic"):
                continue
            node = f"unit:{chunk_id}"
            units[unit["unit"]] = node
            graph.add_node(node, type="unit", chunk_id=chunk_id, course_code=code, unit=unit["unit"], text=unit["topic"])
            pages = graph.get_edge_data(doc, node, {}).get("pages", [])
            graph.add_edge(doc, node, relation="contains", pages=sorted(set(pages + ([unit["page"]] if unit.get("page") else []))))
            for key, label in topic_phrases(unit["topic"]):
                topic = f"topic:{key}"
                if topic not in graph:
                    graph.add_node(topic, type="topic", label=label)
                graph.add_edge(node, topic, relation="covers")
        for clo in record["clos"]["theory"] + record["clos"]["lab"]:
            chunk_id = chunk_ids.get((document["document_id"], clo["id"]))
            if not chunk_id:
                continue
            node = f"clo:{chunk_id}"
            graph.add_node(node, type="clo", chunk_id=chunk_id, course_code=code, clo_id=clo["id"], clo_type=clo["type"],
                           bloom=clo["bloom"]["level"], statement=clo["statement"])
            graph.add_edge(doc, node, relation="contains", pages=[clo["page"]] if clo.get("page") else [])
            for number in clo["units"]["list"]:
                if number in units:
                    graph.add_edge(node, units[number], relation="addresses_unit", document_id=document["document_id"])
    for item in relations["prerequisites"]:
        source = course_node(item["course_code"])
        document = documents[item["document_id"]]
        if item["prerequisite_code"]:
            target = add_course(graph, item["prerequisite_code"], graph.has_node(course_node(item["prerequisite_code"])) and
                                graph.nodes[course_node(item["prerequisite_code"])]["in_dataset"])
        else:
            target = f"reference:{item['raw']}"
            graph.add_node(target, type="unresolved_reference", raw=item["raw"])
        evidence = graph.get_edge_data(source, target, {}).get("evidence", [])
        evidence.append({"document_id": item["document_id"], "cdf_version": document["cdf_version"], "programs": document["programs"],
                         "files": [o["path"] for o in document["occurrences"]], "raw": item["raw"],
                         "title_raw": item["prerequisite_title_raw"], "title_matches": item["title_matches"]})
        graph.add_edge(source, target, relation="requires", evidence=evidence)
    return graph


def requirement_edges(graph, node, program=None, version=None):
    for _, target, data in graph.out_edges(node, data=True):
        if data["relation"] != "requires":
            continue
        evidence = [e for e in data["evidence"] if (not program or program in e["programs"]) and (not version or version_matches(version, e["cdf_version"]))]
        if evidence:
            yield target, evidence


def describe_target(graph, node):
    data = graph.nodes[node]
    if data["type"] == "course":
        return {"code": data["code"], "titles": sorted(data["titles"]), "in_dataset": data["in_dataset"]}
    return {"code": None, "raw": data["raw"], "in_dataset": False}


def prerequisites(graph, code, transitive=False, program=None, version=None):
    start = course_node(normalize_code(code))
    if start not in graph:
        raise KeyError(f"course {code} not in graph")
    found, queue, seen = [], [(start, [start], 1)], {start}
    while queue:
        node, path, depth = queue.pop(0)
        for target, evidence in sorted(requirement_edges(graph, node, program, version if depth == 1 else None)):
            if target in seen:
                continue
            seen.add(target)
            route = path + [target]
            found.append(dict(describe_target(graph, target), depth=depth, path=[graph.nodes[n].get("code") or graph.nodes[n].get("raw") for n in route],
                              evidence=evidence))
            if transitive and graph.nodes[target]["type"] == "course":
                queue.append((target, route, depth + 1))
    return found


def dependents(graph, code, program=None):
    node = course_node(normalize_code(code))
    result = []
    for source, _, data in graph.in_edges(node, data=True):
        if data["relation"] == "requires":
            evidence = [e for e in data["evidence"] if not program or program in e["programs"]]
            if evidence:
                result.append({"code": graph.nodes[source]["code"], "evidence": evidence})
    return sorted(result, key=lambda item: item["code"])


def course_topics(graph, code):
    node = course_node(normalize_code(code))
    topics = defaultdict(set)
    for _, doc, data in graph.out_edges(node, data=True):
        if data["relation"] != "described_by":
            continue
        for _, unit, edge in graph.out_edges(doc, data=True):
            if graph.nodes[unit]["type"] == "unit":
                for _, topic in graph.out_edges(unit):
                    topics[topic].add(graph.nodes[unit]["chunk_id"])
    return topics


def course_programs(graph, code):
    node = course_node(normalize_code(code))
    return {graph.nodes[t]["code"] for _, t, d in graph.out_edges(node, data=True) if d["relation"] == "offered_in"}


def related_courses(graph, code, program=None, limit=10):
    code = normalize_code(code)
    own = course_topics(graph, code)
    shared = defaultdict(set)
    for topic in own:
        for unit, _ in graph.in_edges(topic):
            other = graph.nodes[unit]["course_code"]
            if other != code and (not program or program in course_programs(graph, other)):
                shared[other].add(graph.nodes[topic]["label"])
    linked = {p["code"]: "prerequisite" for p in prerequisites(graph, code, program=program) if p["code"]}
    linked.update({d["code"]: "dependent" for d in dependents(graph, code, program)})
    names = set(shared) | set(linked)
    related = [{"code": other, "relations": sorted(filter(None, [linked.get(other), "shared_topics" if shared.get(other) else None])),
                "shared_topics": sorted(shared.get(other, ()))} for other in names]
    return sorted(related, key=lambda item: (-len(item["shared_topics"]), item["code"]))[:limit]


def prerequisite_topics(graph, code, transitive=False, program=None, version=None):
    result = []
    for item in prerequisites(graph, code, transitive, program, version):
        if not item["code"] or not item["in_dataset"]:
            result.append(dict(item, units=[], note="prerequisite course has no CDF in the dataset"))
            continue
        units = []
        for _, doc, data in graph.out_edges(course_node(item["code"]), data=True):
            if data["relation"] != "described_by" or (program and program not in graph.nodes[doc]["programs"]):
                continue
            for _, unit, edge in graph.out_edges(doc, data=True):
                if graph.nodes[unit]["type"] == "unit":
                    units.append({"chunk_id": graph.nodes[unit]["chunk_id"], "unit": graph.nodes[unit]["unit"], "text": graph.nodes[unit]["text"],
                                  "document_id": graph.nodes[doc]["document_id"], "cdf_version": graph.nodes[doc]["cdf_version"], "pages": edge["pages"]})
        result.append(dict(item, units=sorted(units, key=lambda u: (u["document_id"], u["unit"]))))
    return result


def loose_title(title):
    return " ".join(word[:-1] if word.endswith("s") else word for word in re.findall(r"[a-z0-9]+", (title or "").lower()))


def requires_subgraph(graph):
    return graph.edge_subgraph([(u, v) for u, v, d in graph.edges(data=True) if d["relation"] == "requires"])


def detect_issues(graph):
    requires = requires_subgraph(graph)
    cycles = [[graph.nodes[n]["code"] for n in cycle] for cycle in nx.simple_cycles(requires)]
    unresolved, title_mismatches = [], []
    for source, target, data in requires.edges(data=True):
        if not describe_target(graph, target)["in_dataset"]:
            unresolved += [{"course": graph.nodes[source]["code"], "reference": e["raw"], "code": graph.nodes[target].get("code"),
                            "document_id": e["document_id"], "programs": e["programs"]} for e in data["evidence"]]
        for e in data["evidence"]:
            if e["title_matches"] is False:
                titles = sorted(graph.nodes[target]["titles"])
                minor = any(loose_title(t) == loose_title(e["title_raw"]) for t in titles)
                title_mismatches.append({"course": graph.nodes[source]["code"], "prerequisite": graph.nodes[target]["code"], "title_raw": e["title_raw"],
                                         "dataset_titles": titles, "document_id": e["document_id"],
                                         "severity": "minor (singular/plural only)" if minor else "different title"})
    prerequisite_conflicts, title_conflicts = [], []
    for node, data in graph.nodes(data=True):
        if data["type"] != "course" or not data["in_dataset"]:
            continue
        docs = [graph.nodes[d] for _, d, e in graph.out_edges(node, data=True) if e["relation"] == "described_by"]
        sets = {}
        for doc in docs:
            key = tuple(doc["prerequisite_keys"]) or (doc["prerequisites_raw"] or "None",)
            sets.setdefault(key, []).append({"document_id": doc["document_id"], "cdf_version": doc["cdf_version"], "programs": doc["programs"],
                                             "raw": doc["prerequisites_raw"]})
        if len(sets) > 1:
            prerequisite_conflicts.append({"course": data["code"], "variants": list(sets.values())})
        if len(data["titles"]) > 1:
            title_conflicts.append({"course": data["code"], "titles": data["titles"]})
    return {"cycles": cycles, "self_requirements": [c[0] for c in cycles if len(c) == 1], "unresolved": unresolved,
            "title_mismatches": title_mismatches, "prerequisite_conflicts": prerequisite_conflicts, "title_conflicts": title_conflicts}


def graph_stats(graph):
    requires = requires_subgraph(graph)
    courses = [n for n, d in graph.nodes(data=True) if d["type"] == "course"]
    evidence = sum(len(d["evidence"]) for _, _, d in requires.edges(data=True))
    issues = detect_issues(graph)
    chain = nx.dag_longest_path(requires) if requires.number_of_nodes() and nx.is_directed_acyclic_graph(requires) else []
    return {
        "nodes": dict(Counter(d["type"] for _, d in graph.nodes(data=True))),
        "edges": dict(Counter(d["relation"] for _, _, d in graph.edges(data=True))),
        "courses_in_dataset": sum(1 for n in courses if graph.nodes[n]["in_dataset"]),
        "courses_referenced_only": sorted(graph.nodes[n]["code"] for n in courses if not graph.nodes[n]["in_dataset"]),
        "prerequisite_records": evidence,
        "prerequisite_links": requires.number_of_edges(),
        "courses_with_prerequisites": sum(1 for n in courses if any(d["relation"] == "requires" for _, _, d in graph.out_edges(n, data=True))),
        "longest_prerequisite_chain": [graph.nodes[n].get("code") or graph.nodes[n].get("raw") for n in chain],
        "shared_topics": sum(1 for n, d in graph.nodes(data=True) if d["type"] == "topic" and
                             len({graph.nodes[u]["course_code"] for u, _ in graph.in_edges(n)}) > 1),
        "issues": {key: len(value) for key, value in issues.items()},
    }


def course_analysis(graph, code, transitive=True, program=None, version=None):
    code = normalize_code(code)
    node = graph.nodes[course_node(code)]
    issues = detect_issues(graph)
    concerned = lambda item: code in (item.get("course"), item.get("prerequisite"))
    return {
        "course": code, "titles": node["titles"], "in_dataset": node["in_dataset"], "programs": sorted(course_programs(graph, code)),
        "filters": {"program": program, "version": version},
        "prerequisites": prerequisites(graph, code, transitive, program, version),
        "dependents": dependents(graph, code, program),
        "related_courses": related_courses(graph, code, program),
        "prerequisite_topics": prerequisite_topics(graph, code, transitive, program, version),
        "issues": {key: [i for i in value if isinstance(i, dict) and concerned(i)] if value and isinstance(value[0], dict) else [c for c in value if code in c]
                   for key, value in issues.items()},
    }


def graph_context(query, corpus, graph, focus_courses, filters, top_k=5, transitive=False, **options):
    version = sorted(filters["versions"])[0] if len(filters["versions"]) == 1 else None
    programs = sorted(filters["programs"]) or [None]
    chains, codes = [], set()
    for course in sorted(focus_courses):
        if course_node(course) not in graph:
            continue
        for program in programs:
            for item in prerequisites(graph, course, transitive, program, version):
                chains.append(dict(item, focus_course=course))
                if item["code"] and item["in_dataset"]:
                    codes.add(item["code"])
    context = {"focus_courses": sorted(focus_courses), "prerequisites": chains, "results": []}
    if codes:
        context_filters = normalize_filters(sorted(codes), sorted(filters["programs"]), None, list(CONTEXT_SECTIONS))
        if filter_chunks(corpus["chunks"], context_filters):
            context["results"] = retrieve(query, corpus, filters=context_filters, top_k=top_k, **options)["results"]
    return context


def retrieve_with_graph(query, corpus, graph, filters, top_k=5, graph_k=5, transitive=False, **options):
    response = retrieve(query, corpus, filters=filters, top_k=top_k, **options)
    focus = set(filters["courses"]) or {r["course_code"] for r in response["results"][:3]}
    response["graph_context"] = graph_context(query, corpus, graph, focus, filters, graph_k, transitive, **options)
    return response


def export_graph(graph, path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(nx.node_link_data(graph, edges="edges"), ensure_ascii=False, default=list), encoding="utf-8")


def format_stats(report):
    lines = [f"Nodes: {report['nodes']}", f"Edges: {report['edges']}",
             f"Courses in dataset: {report['courses_in_dataset']} | referenced only: {', '.join(report['courses_referenced_only']) or 'none'}",
             f"Prerequisite records: {report['prerequisite_records']} -> {report['prerequisite_links']} distinct links; "
             f"{report['courses_with_prerequisites']} courses have prerequisites",
             f"Longest prerequisite chain: {' -> '.join(report['longest_prerequisite_chain']) or 'none'}",
             f"Topics shared by more than one course: {report['shared_topics']}", f"Issues: {report['issues']}"]
    details = report["details"]
    lines += [f"  cycle: {' -> '.join(c)}" for c in details["cycles"]]
    lines += [f"  unresolved: {u['course']} -> {u['reference']} ({u['document_id']}, {', '.join(u['programs'])})" for u in details["unresolved"]]
    lines += [f"  title mismatch ({m['severity']}): {m['course']} -> {m['prerequisite']} '{m['title_raw']}' vs {m['dataset_titles']}" for m in details["title_mismatches"]]
    for conflict in details["prerequisite_conflicts"]:
        lines.append(f"  prerequisite conflict {conflict['course']}: " + " | ".join(
            "; ".join(f"V{d['cdf_version']} {d['programs']} '{d['raw']}'" for d in variant) for variant in conflict["variants"]))
    return "\n".join(lines)


def format_analysis(analysis):
    lines = [f"{analysis['course']} {', '.join(analysis['titles']) or ''} | programs {analysis['programs']} | filters {analysis['filters']}"]
    if not analysis["in_dataset"]:
        lines.append("  (referenced as a prerequisite only; no CDF in the dataset)")
    lines.append("Prerequisites:" if analysis["prerequisites"] else "Prerequisites: none recorded")
    for item in analysis["prerequisites"]:
        name = item["code"] or f"'{item['raw']}' (no course code)"
        status = "" if item["in_dataset"] else "  [unresolved: not in dataset]"
        evidence = "; ".join(f"{e['document_id']} V{e['cdf_version']} {e['programs']}" for e in item["evidence"])
        lines.append(f"  {'  ' * (item['depth'] - 1)}{name} (depth {item['depth']}, via {' -> '.join(item['path'])}){status}  evidence: {evidence}")
    lines.append("Required by: " + (", ".join(d["code"] for d in analysis["dependents"]) or "none recorded"))
    lines.append("Related courses:")
    for item in analysis["related_courses"]:
        lines.append(f"  {item['code']} {item['relations']} {('shared: ' + ', '.join(item['shared_topics'][:5])) if item['shared_topics'] else ''}")
    for item in analysis["prerequisite_topics"]:
        lines.append(f"Topics from prerequisite {item['code'] or item.get('raw')}:" + (f" {item['note']}" if item.get("note") else ""))
        lines += [f"  [{u['document_id']} V{u['cdf_version']} p{u['pages']}] Unit {u['unit']}: {u['text'][:150]}" for u in item["units"]]
    issues = {k: v for k, v in analysis["issues"].items() if v}
    lines.append(f"Issues: {json.dumps(issues, ensure_ascii=False) if issues else 'none'}")
    return "\n".join(lines)
