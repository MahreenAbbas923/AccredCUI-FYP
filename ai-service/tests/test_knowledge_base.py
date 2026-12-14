import copy
import unittest

from knowledge.base import build_relations, merge_chunks, validate_knowledge_base
from knowledge.chunks import build_chunks
from ingestion.normalize import bloom_level, credit_hours, prerequisites


def clo(number, kind, statement, units=(1,)):
    return {"id": f"CLO-{number}", "id_raw": f"CLO-{number}", "type": kind, "units": {"raw": ",".join(map(str, units)), "list": list(units)},
            "statement": statement, "bloom": bloom_level("Application"), "mapping": {"raw": "2", "list": [2]}, "page": 2}


def record(document_id="aaaaaaaaaaaa", programs=("BSSE",), version="4.0", status="success", objectives=("Explain testing",)):
    return {
        "document_id": document_id, "sha256": document_id * 5 + "abcd", "kind": "cdf", "status": status, "parser_version": "1.8",
        "programs": list(programs), "occurrences": [{"path": f"{p}/ABC101_T_CDF_V{version}.pdf", "program": p, "file": f"ABC101_T_CDF_V{version}.pdf", "version_from_name": version} for p in programs],
        "source": {"version": version, "pages": 2},
        "course": {"code": "ABC101", "code_raw": "ABC101", "title": "Testing", "credit_hours": credit_hours("3(2,1)"), "lecture_hours_per_week": 2,
                   "lab_hours_per_week": 3, "prerequisites": prerequisites("XYZ100- Basics")},
        "objectives": list(objectives), "contents": "Testing topics.",
        "units": {"items": [{"unit": 1, "unit_raw": "1.", "topic": "Unit testing", "teaching_hours": 30, "teaching_hours_raw": "30", "page": 1}], "total_contact_hours": 30},
        "clos": {"mapping_type": "GA", "theory": [clo(1, "theory", "Explain unit testing.")], "lab": [clo(2, "lab", "Write tests.")]},
        "assessment": {"clos": ["CLO-1", "CLO-2"], "tools": [{"tool": "Quizzes", "by_clo": {"CLO-1": "Quiz 1", "CLO-2": None}, "page": 2}]},
        "books": {"textbooks": ["Testing Book, 2020."], "references": [], "unlabelled": []},
        "sections": {name: {"pages": [1]} for name in ("course_information", "objectives", "contents", "units")} | {name: {"pages": [2]} for name in ("clo_mapping", "lab_clos", "assessment", "books")},
        "issues": [{"field": "clos.CLO-2.bloom", "severity": "info", "message": "Non-standard Bloom term"}],
        "validation": {"failed_checks": [{"check": "lecture hours/week equal theory credits", "passed": False, "detail": "x"}]},
    }


class ChunkingTests(unittest.TestCase):
    def test_one_chunk_per_section_item(self):
        chunks = build_chunks(record())
        types = [c["section_type"] for c in chunks]
        self.assertEqual(types, ["course_information", "prerequisites", "objectives", "contents", "unit", "clo", "clo", "assessment", "assessment", "references"])
        self.assertTrue(all(c["text"].startswith("ABC101 Testing | ") for c in chunks))

    def test_metadata_and_traceability(self):
        chunk = next(c for c in build_chunks(record(programs=("BSSE", "BSCS"))) if c["section_key"] == "CLO-2")
        source = chunk["source"]
        self.assertEqual((source["document_id"], source["cdf_version"], source["pages"]), ("aaaaaaaaaaaa", "4.0", [2]))
        self.assertEqual(sorted(source["programs"]), ["BSCS", "BSSE"])
        self.assertEqual(len(source["files"]), 2)
        self.assertEqual(chunk["data"]["bloom"]["raw"], "Application")
        self.assertIn("stated as Application", chunk["text"])
        self.assertEqual([f["field"] for f in source["quality_flags"]], ["clos.CLO-2.bloom"])
        info = build_chunks(record())[0]
        self.assertEqual(info["source"]["quality_flags"][0]["source"], "validation")

    def test_missing_sections_not_invented(self):
        partial = record(status="partial", objectives=())
        partial["contents"] = None
        types = {c["section_type"] for c in build_chunks(partial)}
        self.assertNotIn("objectives", types)
        self.assertNotIn("contents", types)
        self.assertIn("clo", types)

    def test_non_cdf_documents_are_skipped(self):
        self.assertEqual(build_chunks({"kind": "syllabus"}), [])


class DeduplicationTests(unittest.TestCase):
    def test_identical_sections_merge_and_keep_every_source(self):
        first, second = record("aaaaaaaaaaaa", ("BSSE",)), record("bbbbbbbbbbbb", ("BSCS", "BSAI"))
        second["units"]["items"][0]["topic"] = "Integration testing"
        raw = build_chunks(first) + build_chunks(second)
        merged = merge_chunks(raw)
        self.assertEqual(len(merged), len(raw) - 9)
        shared = next(c for c in merged if c["section_key"] == "CLO-1")
        self.assertEqual(shared["document_ids"], ["aaaaaaaaaaaa", "bbbbbbbbbbbb"])
        self.assertEqual(shared["programs"], ["BSAI", "BSCS", "BSSE"])
        units = [c for c in merged if c["section_type"] == "unit"]
        self.assertEqual(len(units), 2)
        self.assertTrue(all(c["variant_count"] == 2 for c in units))
        self.assertEqual(len({c["chunk_id"] for c in merged}), len(merged))
        self.assertTrue(validate_knowledge_base([first, second], raw, merged)["passed"])

    def test_validation_detects_lost_items(self):
        rec = record()
        raw = build_chunks(rec)
        raw = [c for c in raw if c["section_key"] != "CLO-2"]
        self.assertFalse(validate_knowledge_base([rec], raw, merge_chunks(raw))["passed"])


class RelationTests(unittest.TestCase):
    def test_prerequisites_keep_unresolved_references(self):
        rec = record()
        other = copy.deepcopy(rec)
        other.update(document_id="cccccccccccc")
        other["course"] = dict(rec["course"], code="XYZ100", title="Basics", prerequisites=prerequisites("None"))
        odd = copy.deepcopy(rec)
        odd.update(document_id="dddddddddddd")
        odd["course"] = dict(rec["course"], code="ABC200", prerequisites=prerequisites("CS303-Design"))
        edges = build_relations([rec, other, odd])["prerequisites"]
        self.assertEqual([(e["course_code"], e["prerequisite_code"], e["resolved"]) for e in edges], [("ABC101", "XYZ100", True), ("ABC200", None, False)])
        self.assertEqual(edges[0]["title_matches"], True)


if __name__ == "__main__":
    unittest.main()
