import unittest

from knowledge import retrieval
from knowledge.embeddings import model_dimension
from tests.fakes import FakeModel, LegacyFakeModel


def source(document_id, version, programs, pages=(1,)):
    return {"document_id": document_id, "cdf_version": version, "extraction_status": "success", "pages": list(pages),
            "occurrences": [{"program": p, "file_path": f"{p}/{document_id}.pdf"} for p in programs]}


def chunk(chunk_id, code, section, key, text, sources):
    return {"chunk_id": chunk_id, "content_hash": chunk_id.ljust(64, "0"), "course_code": code, "course_title": "T", "section_type": section,
            "section_key": key, "text": text, "programs": sorted({o["program"] for s in sources for o in s["occurrences"]}),
            "cdf_versions": sorted({s["cdf_version"] for s in sources}), "quality_flags": [], "sources": sources}


CHUNKS = [
    chunk("AIC380:CLO-1:old", "AIC380", "clo", "CLO-1", "AIC380 Neural Networks | CLO-1\nDescribe fundamentals of neural networks.",
          [source("d31", "3.1", ["BSAI"], (2,))]),
    chunk("AIC380:CLO-1:new", "AIC380", "clo", "CLO-1", "AIC380 Neural Networks | CLO-1\nDescribe neural networks and deep learning.",
          [source("d40", "4.0", ["BSAI", "BSCS", "BSDS"], (2,))]),
    chunk("CSC103:unit-1:a", "CSC103", "unit", "unit-1", "CSC103 Programming | Unit 1\nC++ basics: variables and loops.",
          [source("p1", "4.0", ["BSSE"]), source("p2", "3.1", ["BSCS"], (1, 2))]),
    chunk("CSE302:CLO-2:x", "CSE302", "clo", "CLO-2", "CSE302 Software Quality Engineering | CLO-2\nDevelop a software quality plan document.",
          [source("q1", "4.0", ["BSSE"])]),
]
VECTORS = {"AIC380:CLO-1:old": [1.0, 0.0], "AIC380:CLO-1:new": [0.8, 0.6], "CSC103:unit-1:a": [0.0, 1.0], "CSE302:CLO-2:x": [0.6, 0.8]}


def corpus():
    return retrieval.finish_corpus([dict(c) for c in CHUNKS])


def vector_search(vector, chunk_ids, limit):
    scored = [(cid, sum(a * b for a, b in zip(vector, VECTORS[cid]))) for cid in chunk_ids]
    return sorted(scored, key=lambda item: (-item[1], item[0]))[:limit]


def search(query, mode="hybrid", **filters):
    return retrieval.retrieve(query, corpus(), mode=mode, top_k=4, filters=retrieval.normalize_filters(**filters),
                              vector_search=vector_search, embed_query=lambda q: [1.0, 0.0])


class TokenizerTests(unittest.TestCase):
    def test_course_codes_and_technical_terms(self):
        tokens = retrieval.tokenize("cse-302 uses C++, Node.js and the Q-learning method", {"cse"})
        for expected in ("cse302", "c++", "node.js", "q-learning", "learning"):
            self.assertIn(expected, tokens)
        self.assertNotIn("the", tokens)
        self.assertNotIn("and123", retrieval.tokenize("and 123", {"cse"}))


class RankingTests(unittest.TestCase):
    def test_bm25_prefers_matching_course_code(self):
        ids = [r["chunk_id"] for r in search("CSE302 quality plan", "bm25")["results"]]
        self.assertEqual(ids, ["CSE302:CLO-2:x"])

    def test_rrf_combines_rankings(self):
        fused = retrieval.reciprocal_rank_fusion({"semantic": [("a", 0.9), ("b", 0.8)], "bm25": [("b", 5.0), ("c", 1.0)]}, k=60)
        self.assertEqual([item[0] for item in fused], ["b", "a", "c"])
        self.assertEqual(fused[0][2], {"semantic": 2, "bm25": 1})
        weighted = retrieval.reciprocal_rank_fusion({"semantic": [("a", 0.9), ("b", 0.8)], "bm25": [("b", 5.0)]}, k=60, weights={"bm25": 0.0})
        self.assertEqual(weighted[0][0], "a")

    def test_modes_differ_and_hybrid_reports_both_ranks(self):
        semantic = search("C++ programming", "semantic")["results"]
        self.assertEqual(semantic[0]["chunk_id"], "AIC380:CLO-1:old")
        hybrid = search("C++ programming", "hybrid")["results"]
        unit = next(r for r in hybrid if r["chunk_id"] == "CSC103:unit-1:a")
        self.assertEqual(set(unit["ranks"]), {"semantic", "bm25"})
        self.assertIsNotNone(unit["bm25_score"])
        self.assertIsNotNone(unit["semantic_similarity"])

    def test_invalid_arguments(self):
        with self.assertRaises(ValueError):
            search("x", "graph")
        with self.assertRaises(ValueError):
            retrieval.normalize_filters(sections=["summary"])


class FilterAndAttributionTests(unittest.TestCase):
    def test_program_and_version_must_match_the_same_source(self):
        self.assertEqual(search("C++", "bm25", programs=["BSSE"], versions=["3.1"])["results"], [])
        result = search("C++", "bm25", programs=["BSCS"], versions=["3.1"])["results"][0]
        self.assertEqual([(s["document_id"], s["files"], s["pages"]) for s in result["sources"]], [("p2", ["BSCS/p2.pdf"], [1, 2])])

    def test_version_numbers_compare_numerically(self):
        ids = [r["chunk_id"] for r in search("neural networks", "bm25", versions=["4"])["results"]]
        self.assertEqual(ids, ["AIC380:CLO-1:new"])

    def test_course_and_section_filters(self):
        results = search("neural networks", "hybrid", courses=["aic-380"], sections=["clo"])["results"]
        self.assertEqual({r["course_code"] for r in results}, {"AIC380"})

    def test_conflicting_variants_are_reported(self):
        result = search("neural networks deep learning", "bm25", courses=["AIC380"])["results"][0]
        self.assertEqual(result["chunk_id"], "AIC380:CLO-1:new")
        self.assertEqual(result["variant_count"], 2)
        self.assertEqual(result["other_variants"][0]["chunk_id"], "AIC380:CLO-1:old")
        self.assertEqual(result["other_variants"][0]["cdf_versions"], ["3.1"])


class EmptyResultTests(unittest.TestCase):
    def test_no_chunk_matches_filters(self):
        response = search("anything", programs=["BSXX"])
        self.assertEqual((response["results"], response["reason"]), ([], "no chunks match the filters"))

    def test_no_lexical_match(self):
        response = search("blockchain", "bm25")
        self.assertEqual((response["results"], response["reason"]), ([], "no query terms matched"))

    def test_only_stopwords(self):
        self.assertEqual(search("the and of", "bm25")["results"], [])


class ModelCompatibilityTests(unittest.TestCase):
    def test_dimension_uses_new_api_when_available(self):
        self.assertEqual(model_dimension(FakeModel()), 384)
        self.assertEqual(model_dimension(LegacyFakeModel()), 384)


if __name__ == "__main__":
    unittest.main()
