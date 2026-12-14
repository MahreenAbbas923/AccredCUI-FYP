import copy
import unittest

from ingestion.normalize import bloom_level, credit_hours
from ingestion.validate import consistency_checks, text_coverage


def clo(number, units, kind="theory"):
    return {"id": f"CLO-{number}", "type": kind, "units": {"raw": str(units), "list": units}, "statement": "Explain things",
            "bloom": bloom_level("Understanding"), "mapping": {"raw": "2", "list": [2]}}


BASE = {
    "source": {"file": "ABC101_Test_CDF_V4.0.pdf"},
    "course": {"code": "ABC101", "credit_hours": credit_hours("3(2,1)"), "lecture_hours_per_week": 2, "lab_hours_per_week": 3},
    "objectives": ["Objective"],
    "units": {"items": [{"unit": 1, "teaching_hours": 10}, {"unit": 2, "teaching_hours": 20}], "total_contact_hours": 30},
    "clos": {"theory": [clo(1, [1]), clo(2, [2])], "lab": [clo(3, [1, 2], "lab")]},
    "assessment": {"clos": ["CLO-1", "CLO-2", "CLO-3"], "tools": [{"tool": "Quizzes", "by_clo": {"CLO-1": "Quiz 1", "CLO-2": "Quiz 2", "CLO-3": "Lab"}}]},
    "books": {"textbooks": ["Book"], "references": [], "unlabelled": []},
    "issues": [],
}


def failed(record):
    return {check["check"] for check in consistency_checks(record) if not check["passed"]}


class ValidationTests(unittest.TestCase):
    def test_consistent_record_passes(self):
        self.assertEqual(failed(BASE), set())

    def test_hour_and_credit_inconsistencies_are_flagged(self):
        record = copy.deepcopy(BASE)
        record["course"]["lecture_hours_per_week"] = 3
        record["units"]["total_contact_hours"] = 45
        self.assertTrue({"lecture hours/week equal theory credits", "unit hours add up to total contact hours"} <= failed(record))

    def test_missing_clo_and_unknown_unit_are_flagged(self):
        record = copy.deepcopy(BASE)
        record["clos"]["theory"] = [clo(1, [1]), clo(3, [9])]
        record["clos"]["lab"] = []
        result = failed(record)
        self.assertIn("CLO ids unique and sequential", result)
        self.assertIn("CLO-3 units exist", result)
        self.assertIn("assessment table covers every CLO", result)

    def test_optional_objectives_not_required(self):
        record = copy.deepcopy(BASE)
        record["objectives"] = []
        self.assertIn("objectives present", failed(record))
        record["issues"] = [{"field": "objectives", "severity": "info", "message": "Section not part of the V3.1 template"}]
        self.assertNotIn("objectives present", failed(record))

    def test_text_coverage_reports_missing_tokens(self):
        coverage = text_coverage({"contents": "alpha beta"}, ["Course Contents alpha beta gamma"])
        self.assertEqual(coverage["uncovered"], [("gamma", 1)])


if __name__ == "__main__":
    unittest.main()
