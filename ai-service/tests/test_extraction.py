import unittest
from pathlib import Path

from ingestion.cdf_parser import parse_cdf
from ingestion.validate import consistency_checks

RAW = Path(__file__).resolve().parent.parent / "data" / "raw" / "CDFs"


def sample(relative):
    path = RAW / relative
    if not path.exists():
        raise unittest.SkipTest(f"institutional PDF not available: {relative}")
    return parse_cdf(path)


class ExtractionTests(unittest.TestCase):
    def test_v4_document_structure(self):
        record = sample("BSSE/CSE302_SQE_CDF_V4.0.pdf")
        self.assertEqual(record["status"], "success")
        self.assertEqual(record["course"]["code"], "CSE302")
        self.assertEqual(record["clos"]["mapping_type"], "GA")
        self.assertEqual([c["id"] for c in record["clos"]["theory"] + record["clos"]["lab"]], [f"CLO-{n}" for n in range(1, 7)])
        self.assertEqual(record["units"]["total_contact_hours"], 30)
        self.assertEqual(record["clos"]["theory"][-1]["bloom"]["level"], "Analyzing")
        self.assertEqual(record["clos"]["lab"][0]["bloom"]["raw"], "Application")
        self.assertEqual([c for c in consistency_checks(record) if not c["passed"]], [])

    def test_v31_document_without_objectives(self):
        record = sample("BSAI/CSC353_CG_CDF_V3.1.pdf")
        self.assertEqual(record["status"], "success")
        self.assertEqual(record["objectives"], [])
        self.assertEqual(record["clos"]["mapping_type"], "SO")
        self.assertEqual(record["clos"]["lab"][-1]["mapping"]["list"], [3, 4, 5, 9])
        final = next(t for t in record["assessment"]["tools"] if t["tool"] == "Final Term Exam")
        self.assertEqual([final["by_clo"][f"CLO-{n}"] for n in range(1, 5)], ["Final Term Exam"] * 4)

    def test_tables_continuing_across_pages(self):
        record = sample("BSCYC/CYC466_MA_CDF_V4.0.pdf")
        self.assertEqual(len(record["clos"]["theory"] + record["clos"]["lab"]), 6)
        self.assertTrue(record["clos"]["theory"][2]["statement"].endswith("clustering problems."))
        self.assertTrue(all(tool["tool"] for tool in record["assessment"]["tools"]))

    def test_numbered_clo_ids_keep_raw_value(self):
        record = sample("BSAI/AIC456_RL_CDF_V4.0.pdf")
        first = record["clos"]["theory"][0]
        self.assertEqual((first["id"], first["id_raw"]), ("CLO-1", "1."))
        self.assertEqual(len(record["books"]["textbooks"]), 1)


if __name__ == "__main__":
    unittest.main()
