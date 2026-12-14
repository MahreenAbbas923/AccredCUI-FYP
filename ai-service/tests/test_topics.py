import json
import math
import tempfile
import unittest

try:
    import networkx  # noqa: F401
    from knowledge import graph as curriculum
    from knowledge import topics
    from tests.test_graph import make_processed
except ImportError:
    curriculum = None
from knowledge import retrieval


def local_corpus(root):
    relations = json.loads((root / "knowledge_base" / "relations.json").read_text())
    occurrences = {d["document_id"]: [{"program": o["program"], "file_path": o["path"]} for o in d["occurrences"]] for d in relations["documents"]}
    chunks = []
    for line in (root / "knowledge_base" / "chunks.jsonl").read_text().splitlines():
        chunk = json.loads(line)
        chunk["sources"] = [dict(s, extraction_status="success", occurrences=occurrences[s["document_id"]]) for s in chunk["sources"]]
        chunks.append(chunk)
    return retrieval.finish_corpus(chunks)


def bag_embedder(texts):
    vocabulary = sorted({w for t in texts for w in t.lower().split()})
    vectors = []
    for text in texts:
        words = text.lower().split()
        raw = [float(words.count(v)) for v in vocabulary]
        norm = math.sqrt(sum(x * x for x in raw)) or 1.0
        vectors.append([x / norm for x in raw])
    return vectors


@unittest.skipIf(curriculum is None, "networkx not installed")
class TopicRankingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = make_processed(cls.temp.name)
        cls.graph = curriculum.build_graph(cls.root)
        cls.corpus = local_corpus(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def rank(self, **kwargs):
        kwargs.setdefault("mode", "bm25")
        return topics.rank_topics(self.graph, kwargs.pop("query", None), self.corpus, **kwargs)

    def all_entries(self, response):
        return self.picked(response) + response["foundational_revision"] + response["not_selected"]

    def picked(self, response):
        return response["recommended_additions"] if response["mode"] == "revision" else response["selected"]

    def test_scores_are_normalised_and_explained(self):
        response = self.rank(query="stacks queues shortest paths loops", target="CCC300", program="BSSE", settings={"min_score": -1})
        self.assertTrue(self.all_entries(response))
        self.assertEqual(response["recommended_additions"], [])
        for entry in self.all_entries(response):
            parts = entry["breakdown"]
            for name in ("relevance", "prerequisite_compatibility", "curriculum_coverage", "redundancy"):
                self.assertTrue(0.0 <= parts[name]["value"] <= 1.0, (entry["topic"], name))
            total = sum(parts[name]["weighted"] for name in parts)
            self.assertAlmostEqual(total, entry["score"], places=3)

    def test_sources_keep_documents_pages_programs_and_versions(self):
        response = self.rank(query="stacks queues data structures", declared=["AAA100"], program="BSSE")
        self.assertTrue(response["selected"])
        for entry in response["selected"] + response["foundational_revision"]:
            self.assertTrue(entry["sources"])
            for source in entry["sources"]:
                for key in ("course_code", "chunk_id", "unit", "document_id", "cdf_version", "extraction_status", "pages", "programs", "files"):
                    self.assertTrue(source[key], (entry["topic"], key))
                self.assertIn("BSSE", source["programs"])

    def test_foundation_and_missing_prerequisites(self):
        response = self.rank(query="stacks", target="CCC300", program="BSSE")
        self.assertEqual({(f["code"], f["depth"], f["in_dataset"]) for f in response["foundation"]},
                         {("BBB200", 1, True), ("MTH999", 1, False), ("AAA100", 2, True)})
        self.assertTrue(any("MTH999" in w for w in response["warnings"]))
        alone = self.rank(query="variables loops", target="AAA100")
        self.assertTrue(any("no prerequisite records" in w for w in alone["warnings"]))

    def test_foundational_revision_versus_repetition(self):
        allowed = self.rank(query="queues data structures", target="CCC300", program="BSSE")
        queues = next(e for e in self.all_entries(allowed) if e["key"] == "queues")
        self.assertEqual(queues["classification"], "foundational_revision")
        self.assertIn(queues["key"], [e["key"] for e in allowed["foundational_revision"]])
        self.assertNotIn(queues["key"], [e["key"] for e in allowed["recommended_additions"]])
        self.assertEqual(queues["breakdown"]["redundancy"]["prerequisite_overlap"]["course"], "BBB200")
        self.assertAlmostEqual(queues["breakdown"]["redundancy"]["value"], topics.DEFAULTS["revision_discount"], places=3)
        self.assertLessEqual(len(allowed["foundational_revision"]), topics.DEFAULTS["max_revision"])
        strict = self.rank(query="queues data structures", target="CCC300", program="BSSE", settings={"max_revision": 0, "min_score": -1})
        queues = next(e for e in self.all_entries(strict) if e["key"] == "queues")
        self.assertEqual(queues["classification"], "repetition")
        self.assertEqual(queues["breakdown"]["redundancy"]["value"], 1.0)
        self.assertEqual(strict["foundational_revision"], [])

    def test_iterative_redundancy_against_selected_topics(self):
        topic = {"key": "graph search", "label": "Graph Search", "tokens": {"graph", "search"}, "origin": "new", "relevance": 1.0}
        chosen = {"key": "binary search", "label": "Binary Search", "tokens": {"binary", "search"}, "classification": "new_content"}
        state = {"vectors": None, "prerequisite_phrases": [], "aspects": {"graph", "search"}, "covered": {"search"}}
        classification, redundancy, gain, similar, _ = topics.score_round(topic, [chosen], state, topics.DEFAULTS)
        self.assertEqual((classification, gain), ("new_content", ["graph"]))
        self.assertAlmostEqual(redundancy, 1 / 3)
        self.assertEqual(similar[1]["label"], "Binary Search")

    def test_compatibility_uses_prerequisite_chain(self):
        response = self.rank(query="data structures stacks graph algorithms", declared=["AAA100"], program="BSSE",
                             settings={"count": 10, "min_score": -1})
        by_course = {e["breakdown"]["prerequisite_compatibility"]["course"]: e["breakdown"]["prerequisite_compatibility"] for e in self.all_entries(response)}
        self.assertEqual(by_course["BBB200"]["value"], 1.0)
        self.assertAlmostEqual(by_course["CCC300"]["value"], 1 / 3, places=3)
        self.assertIn("missing BBB200, MTH999", by_course["CCC300"]["reason"])
        advanced = self.rank(query="graph algorithms shortest paths", target="BBB200", program="BSSE", settings={"min_score": -1})
        ccc = next(e for e in self.all_entries(advanced) if e["breakdown"]["prerequisite_compatibility"]["course"] == "CCC300")
        self.assertEqual(ccc["breakdown"]["prerequisite_compatibility"]["value"], topics.DEFAULTS["advanced_compatibility"])

    def test_weights_are_configurable(self):
        base = self.rank(query="stacks queues loops", declared=["AAA100"], program="BSSE", settings={"min_score": -1})
        heavy = self.rank(query="stacks queues loops", declared=["AAA100"], program="BSSE",
                          settings={"min_score": -1, "w_relevance": 0, "w_compatibility": 0, "w_coverage": 0, "w_redundancy": 1})
        self.assertTrue(all(e["score"] <= 0 for e in self.all_entries(heavy)))
        self.assertNotEqual([e["score"] for e in base["selected"]], [e["score"] for e in heavy["selected"]])

    def test_version_specific_topics_are_flagged(self):
        response = self.rank(query="binary search", target="CCC300", settings={"min_score": -1})
        entry = next(e for e in response["existing_core"] if e["key"] == "binary search")
        self.assertTrue(any("only in CDF version(s) 3.1" in f for f in entry["flags"]))
        self.assertTrue(any("CDF versions" in w for w in response["warnings"]))

    def test_insufficient_evidence_and_invalid_targets(self):
        response = self.rank(query="quantum teleportation", declared=["AAA100"])
        self.assertEqual(response["selected"], [])
        self.assertTrue(any("insufficient academic evidence" in w for w in response["warnings"]))
        with self.assertRaises(KeyError):
            self.rank(query="x", target="MTH999")
        with self.assertRaises(ValueError):
            self.rank(query=None, declared=["AAA100"])

    def test_semantic_phrase_similarity_path(self):
        response = topics.rank_topics(self.graph, "stacks queues data structures", self.corpus, declared=["AAA100"], program="BSSE",
                                      embed_texts=bag_embedder, mode="bm25")
        self.assertTrue(response["selected"])
        self.assertTrue(all(0.0 <= e["breakdown"]["relevance"]["phrase_match"] <= 1.0 for e in self.all_entries(response)))


class NumpyLikeScalar(float):
    def item(self):
        return float(self)


class NumpyLikeVector(list):
    def tolist(self):
        return [NumpyLikeScalar(v) for v in self]


@unittest.skipIf(curriculum is None, "networkx not installed")
class RegressionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = make_processed(cls.temp.name)
        cls.graph = curriculum.build_graph(cls.root)
        cls.corpus = local_corpus(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    rank = TopicRankingTests.rank
    all_entries = TopicRankingTests.all_entries
    picked = TopicRankingTests.picked

    def test_json_serialisation_of_numpy_like_values(self):
        def embed(texts):
            return [NumpyLikeVector(NumpyLikeScalar(v) for v in vector) for vector in bag_embedder(texts)]
        response = topics.rank_topics(self.graph, "stacks queues", self.corpus, target="CCC300", program="BSSE", embed_texts=embed, mode="bm25")
        text = json.dumps(response)
        entries = self.all_entries(json.loads(text))
        self.assertTrue(entries)
        self.assertTrue(all(isinstance(e["score"], float) and isinstance(e["breakdown"]["relevance"]["phrase_match"], float) for e in entries))
        self.assertIs(type(topics.to_native(NumpyLikeScalar(0.5))), float)
        self.assertEqual(topics.to_native({"a": {1, 2}, "b": (NumpyLikeScalar(1.5),)}), {"a": [1, 2], "b": [1.5]})

    def test_existing_core_is_retained_and_separate(self):
        response = self.rank(query="queues data structures binary search", target="CCC300", program="BSSE", settings={"min_score": -1})
        core = {e["key"] for e in response["existing_core"]}
        self.assertEqual(core, {"graph algorithms", "shortest paths", "stacks"})
        self.assertTrue(all(e["status"] == "retained" and e["sources"] for e in response["existing_core"]))
        self.assertFalse(core & {e["key"] for e in response["recommended_additions"] + response["foundational_revision"] + response["not_selected"]})
        self.assertIn("do not replace", response["note"])
        stacks = next(e for e in response["existing_core"] if e["key"] == "stacks")
        self.assertTrue(any("overlaps prerequisite topic" in f for f in stacks["flags"]))
        reviewed = self.rank(query="queues data structures binary search", target="CCC300", program="BSSE", settings={"min_score": -1, "review_existing": True})
        self.assertEqual(reviewed["existing_core"], response["existing_core"])
        self.assertIsNotNone(reviewed["review_suggestions"])
        self.assertTrue(all("not removed" in item["action"] for item in reviewed["review_suggestions"]))
        self.assertIsNone(response["review_suggestions"])

    def test_repetition_is_never_selected(self):
        for settings in ({"min_score": -5}, {"min_score": -5, "max_revision": 0}, {"min_score": -5, "w_redundancy": 0}):
            for kwargs in ({"target": "CCC300", "program": "BSSE"}, {"declared": ["AAA100"], "program": "BSSE"}):
                response = self.rank(query="queues data structures stacks variables loops", settings=settings, **kwargs)
                picked = self.picked(response) + response["foundational_revision"]
                self.assertFalse([e["topic"] for e in picked if e["classification"] == "repetition"], (settings, kwargs))
                self.assertTrue(all(e["classification"] == "foundational_revision" for e in response["foundational_revision"]))

    def test_prerequisite_topic_already_covered_counts_as_repetition(self):
        topic = {"key": "stack basics", "label": "Stack Basics", "tokens": {"stack", "basics"}, "origin": "new", "relevance": 1.0}
        existing = {"key": "stack basics", "label": "Stack Basics", "tokens": {"stack", "basics"}, "classification": "existing"}
        prerequisite = {"key": "stack basics", "label": "Stack Basics", "tokens": {"stack", "basics"}, "course": "BBB200", "depth": 1}
        state = {"vectors": None, "prerequisite_phrases": [prerequisite], "aspects": set(), "covered": set()}
        self.assertEqual(topics.score_round(topic, [], state, topics.DEFAULTS)[0], "foundational_revision")
        self.assertEqual(topics.score_round(topic, [existing], state, topics.DEFAULTS)[0], "repetition")


if __name__ == "__main__":
    unittest.main()
