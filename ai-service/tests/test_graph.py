import json
import tempfile
import unittest
from pathlib import Path

try:
    import networkx  # noqa: F401
    from knowledge import graph as curriculum
except ImportError:
    curriculum = None
from knowledge import retrieval

DOCS = {
    "a4": ("AAA100", "Programming", "4.0", ["BSSE", "BSCS"], "None", ["Programming Basics: Variables; Loops; Overview"]),
    "b4": ("BBB200", "Data Structures", "4.0", ["BSSE", "BSCS"], "AAA100-Programming", ["Data Structures: Stacks; Queues", "Sorting: Loops"]),
    "c4": ("CCC300", "Algorithms", "4.0", ["BSSE"], "BBB200-Data Structure, MTH999-Calculus", ["Graph Algorithms: Shortest Paths; Stacks"]),
    "c3": ("CCC300", "Algorithms", "3.1", ["BSCS"], "AAA100-Programming", ["Searching: Binary Search. tact Hours"]),
    "d4": ("DDD400", "Design", "4.0", ["BSSE"], "XX12-Odd Course", ["Design: Patterns"]),
}


def prerequisite_rows(document_id, code, raw, known):
    from ingestion.normalize import prerequisites
    parsed = prerequisites(raw)
    rows = [{"document_id": document_id, "course_code": code, "prerequisite_code": c["code"], "prerequisite_title_raw": c["title"], "raw": raw,
             "resolved": c["code"] in known, "title_matches": None if c["code"] not in known else c["title"].lower() == known[c["code"]].lower()}
            for c in parsed["courses"]]
    if raw != "None" and not parsed["courses"]:
        rows.append({"document_id": document_id, "course_code": code, "prerequisite_code": None, "prerequisite_title_raw": None, "raw": raw,
                     "resolved": False, "title_matches": None})
    return parsed, rows


def make_processed(root, docs=DOCS):
    root = Path(root)
    (root / "documents").mkdir(parents=True)
    (root / "knowledge_base").mkdir()
    known = {code: title for code, title, *_ in docs.values()}
    documents, prerequisite_list, chunks = [], [], {}
    for document_id, (code, title, version, programs, raw, units) in docs.items():
        parsed, rows = prerequisite_rows(document_id, code, raw, known)
        prerequisite_list += rows
        unit_items = [{"unit": i, "topic": topic, "page": 1} for i, topic in enumerate(units, start=1)]
        clos = [{"id": "CLO-1", "type": "theory", "units": {"list": [1]}, "bloom": {"level": "Applying"}, "statement": f"Apply {title.lower()}.", "page": 2}]
        record = {"course": {"prerequisites": parsed}, "units": {"items": unit_items}, "clos": {"theory": clos, "lab": []}}
        (root / "documents" / f"{document_id}.json").write_text(json.dumps(record))
        documents.append({"document_id": document_id, "course_code": code, "course_title": title, "cdf_version": version, "extraction_status": "success",
                          "programs": programs, "occurrences": [{"program": p, "path": f"{p}/{code}_V{version}.pdf"} for p in programs]})
        items = [(f"unit-{u['unit']}", "unit", f"{code} {title} | Unit {u['unit']}\n{u['topic']}") for u in unit_items]
        items.append(("CLO-1", "clo", f"{code} {title} | CLO-1\n{clos[0]['statement']}"))
        for key, section, text in items:
            chunk_id = f"{code}:{key}:{abs(hash(text)) % 10**6}"
            chunk = chunks.setdefault(text, {"chunk_id": chunk_id, "content_hash": chunk_id.ljust(64, "0"), "course_code": code, "course_title": title,
                                             "section_type": section, "section_key": key, "text": text, "programs": [], "cdf_versions": [], "sources": []})
            chunk["sources"].append({"document_id": document_id, "cdf_version": version, "pages": [1], "programs": programs})
            chunk["programs"] = sorted(set(chunk["programs"]) | set(programs))
    (root / "knowledge_base" / "relations.json").write_text(json.dumps({"documents": documents, "prerequisites": prerequisite_list}))
    (root / "knowledge_base" / "chunks.jsonl").write_text("".join(json.dumps(c) + "\n" for c in chunks.values()))
    return root


@unittest.skipIf(curriculum is None, "networkx not installed")
class GraphTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = make_processed(cls.temp.name)
        cls.graph = curriculum.build_graph(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_structure_and_associations(self):
        stats = curriculum.graph_stats(self.graph)
        self.assertEqual(stats["courses_in_dataset"], 4)
        self.assertEqual(stats["courses_referenced_only"], ["MTH999"])
        self.assertEqual(stats["prerequisite_records"], 5)
        self.assertEqual(stats["nodes"]["cdf_document"], 5)
        self.assertEqual(stats["nodes"]["program"], 2)
        doc = self.graph.nodes["document:c3"]
        self.assertEqual((doc["cdf_version"], doc["programs"], doc["files"]), ("3.1", ["BSCS"], ["BSCS/CCC300_V3.1.pdf"]))
        self.assertTrue(any(d["relation"] == "addresses_unit" for _, _, d in self.graph.out_edges(
            [n for n, d in self.graph.nodes(data=True) if d["type"] == "clo"], data=True)))

    def test_direct_and_transitive_prerequisites(self):
        direct = curriculum.prerequisites(self.graph, "CCC300")
        self.assertEqual(sorted(p["code"] for p in direct), ["AAA100", "BBB200", "MTH999"])
        transitive = curriculum.prerequisites(self.graph, "ccc-300", transitive=True)
        self.assertEqual(len(transitive), 3)
        bbb = next(p for p in transitive if p["code"] == "BBB200")
        self.assertEqual((bbb["depth"], bbb["path"], [e["document_id"] for e in bbb["evidence"]]), (1, ["CCC300", "BBB200"], ["c4"]))
        odd = curriculum.prerequisites(self.graph, "DDD400")[0]
        self.assertEqual((odd["code"], odd["raw"], odd["in_dataset"], odd["evidence"][0]["document_id"]), (None, "XX12-Odd Course", False, "d4"))

    def test_program_and_version_filters_use_source_documents(self):
        self.assertEqual([p["code"] for p in curriculum.prerequisites(self.graph, "CCC300", program="BSCS")], ["AAA100"])
        self.assertEqual(sorted(p["code"] for p in curriculum.prerequisites(self.graph, "CCC300", version="4")), ["BBB200", "MTH999"])
        self.assertEqual(curriculum.prerequisites(self.graph, "CCC300", program="BSCS", version="4.0"), [])
        deep = curriculum.prerequisites(self.graph, "CCC300", transitive=True, program="BSSE", version="4.0")
        self.assertEqual({(p["code"], p["depth"]) for p in deep}, {("BBB200", 1), ("MTH999", 1), ("AAA100", 2)})

    def test_issues_detected_without_invention(self):
        issues = curriculum.detect_issues(self.graph)
        self.assertEqual(issues["cycles"], [])
        self.assertEqual(sorted((u["course"], u["code"]) for u in issues["unresolved"]), [("CCC300", "MTH999"), ("DDD400", None)])
        conflict = issues["prerequisite_conflicts"]
        self.assertEqual([c["course"] for c in conflict], ["CCC300"])
        self.assertEqual(sorted(v[0]["cdf_version"] for v in conflict[0]["variants"]), ["3.1", "4.0"])
        mismatch = issues["title_mismatches"]
        self.assertEqual([(m["prerequisite"], m["severity"]) for m in mismatch], [("BBB200", "minor (singular/plural only)")])
        self.assertNotIn("course:XX12", self.graph)

    def test_cycle_detection(self):
        docs = {"e4": ("EEE500", "E", "4.0", ["BSSE"], "FFF600-F", ["E: x"]), "f4": ("FFF600", "F", "4.0", ["BSSE"], "EEE500-E", ["F: y"])}
        with tempfile.TemporaryDirectory() as root:
            graph = curriculum.build_graph(make_processed(root, docs))
        self.assertEqual([sorted(c) for c in curriculum.detect_issues(graph)["cycles"]], [["EEE500", "FFF600"]])
        self.assertEqual(len(curriculum.prerequisites(graph, "EEE500", transitive=True)), 1)

    def test_related_courses_and_prerequisite_topics(self):
        related = {r["code"]: r for r in curriculum.related_courses(self.graph, "BBB200")}
        self.assertEqual(related["CCC300"]["shared_topics"], ["Stacks"])
        self.assertIn("dependent", related["CCC300"]["relations"])
        self.assertEqual(related["AAA100"]["relations"], ["prerequisite", "shared_topics"])
        self.assertNotIn("Overview", str(related))
        topics = {t["code"]: t for t in curriculum.prerequisite_topics(self.graph, "CCC300")}
        self.assertEqual([(u["document_id"], u["unit"], u["pages"]) for u in topics["BBB200"]["units"]], [("b4", 1, [1]), ("b4", 2, [1])])
        self.assertEqual(topics["MTH999"]["units"], [])
        self.assertIn("no CDF", topics["MTH999"]["note"])

    def test_topic_phrases(self):
        self.assertEqual(curriculum.topic_phrases("Software Quality: Overview; Challenges; Quality Factor Models."),
                         [("software quality", "Software Quality"), ("quality factor models", "Quality Factor Models")])
        self.assertEqual(curriculum.topic_phrases("Searching: Binary Search. tact Hours"), [("searching", "Searching"), ("binary search", "Binary Search")])

    def test_unknown_course(self):
        with self.assertRaises(KeyError):
            curriculum.prerequisites(self.graph, "ZZZ999")

    def test_graph_context_in_retrieval(self):
        corpus = self.local_corpus()
        filters = retrieval.normalize_filters(courses=["CCC300"], programs=["BSSE"])
        response = curriculum.retrieve_with_graph("stacks queues", corpus, self.graph, filters, top_k=3, graph_k=5, mode="bm25")
        context = response["graph_context"]
        self.assertEqual(context["focus_courses"], ["CCC300"])
        self.assertEqual(sorted(p["code"] for p in context["prerequisites"]), ["BBB200", "MTH999"])
        self.assertTrue(context["results"])
        self.assertTrue(all(r["course_code"] == "BBB200" for r in context["results"]))
        self.assertTrue(all("BSSE" in s["programs"] for r in context["results"] for s in r["sources"]))
        none = curriculum.retrieve_with_graph("variables", corpus, self.graph, retrieval.normalize_filters(courses=["AAA100"]), mode="bm25")
        self.assertEqual((none["graph_context"]["prerequisites"], none["graph_context"]["results"]), ([], []))

    def local_corpus(self):
        chunks = []
        relations = json.loads((self.root / "knowledge_base" / "relations.json").read_text())
        occurrences = {d["document_id"]: [{"program": o["program"], "file_path": o["path"]} for o in d["occurrences"]] for d in relations["documents"]}
        for line in (self.root / "knowledge_base" / "chunks.jsonl").read_text().splitlines():
            chunk = json.loads(line)
            chunk["sources"] = [dict(s, extraction_status="success", occurrences=occurrences[s["document_id"]]) for s in chunk["sources"]]
            chunks.append(chunk)
        return retrieval.finish_corpus(chunks)


if __name__ == "__main__":
    unittest.main()
