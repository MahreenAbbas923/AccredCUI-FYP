import tempfile
import unittest
from pathlib import Path

from ingestion.classify import classify_document
from ingestion.dataset import unique_documents
from ingestion.inventory import build_inventory


class DeduplicationTests(unittest.TestCase):
    def test_identical_files_grouped_with_all_programs_kept(self):
        with tempfile.TemporaryDirectory() as root:
            for program, name, body in [
                ("BSSE", "ABC101_X_CDF_V4.0.pdf", b"same"),
                ("BSCS", "ABC101_X_CDF_V4.0.pdf", b"same"),
                ("BSAI", "ABC101 X CDF v4.0.pdf", b"same"),
                ("BSCS", "ABC102_Y_CDF_V3.1.pdf", b"different"),
            ]:
                folder = Path(root) / program
                folder.mkdir(exist_ok=True)
                (folder / name).write_bytes(body)
            inventory = build_inventory(root)
            groups = dict(unique_documents(inventory))
            self.assertEqual(len(inventory["entries"]), 4)
            self.assertEqual(len(groups), 2)
            shared = max(groups.values(), key=len)
            self.assertEqual(sorted(item["program"] for item in shared), ["BSAI", "BSCS", "BSSE"])
            self.assertIn("ABC101 X CDF v4.0.pdf", [item["file"] for item in shared])
            self.assertEqual({item["version_from_name"] for item in shared}, {"4.0"})


class ClassificationTests(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(classify_document(["Course Description Form (CDF) Course Title: Compilers"])[0], "cdf")
        self.assertEqual(classify_document(["Course Syllabus ... Week wise plan"])[0], "syllabus")
        self.assertEqual(classify_document(["Course Description Form (CDF)"], "Final Year Project-I")[0], "fyp_form")
        self.assertEqual(classify_document(["Random text"])[0], "unknown")


if __name__ == "__main__":
    unittest.main()
