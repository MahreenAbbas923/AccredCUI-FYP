import unittest

from ingestion.normalize import bloom_level, course_code, credit_hours, file_version, hours_value, prerequisites, unit_list


class NormalizeTests(unittest.TestCase):
    def test_course_code_variants(self):
        self.assertEqual(course_code("CSC-495"), "CSC495")
        self.assertEqual(course_code("csc 101"), "CSC101")
        self.assertEqual(course_code("CSE302"), "CSE302")
        self.assertIsNone(course_code("CS303"))

    def test_unit_list_ranges(self):
        self.assertEqual(unit_list("3-5, 9"), [3, 4, 5, 9])
        self.assertEqual(unit_list("1-2"), [1, 2])
        self.assertEqual(unit_list("5, 6"), [5, 6])
        self.assertEqual(unit_list("3- 5,10"), [3, 4, 5, 10])
        self.assertEqual(unit_list(""), [])

    def test_hours_value(self):
        self.assertEqual(hours_value("7.5"), 7.5)
        self.assertEqual(hours_value("06"), 6)
        self.assertIsNone(hours_value("-"))

    def test_credit_hours(self):
        self.assertEqual(credit_hours("3(2, 1)"), {"raw": "3(2, 1)", "total": 3, "theory": 2, "lab": 1})
        self.assertEqual(credit_hours("3 (3,0)")["lab"], 0)
        self.assertIsNone(credit_hours("three")["total"])

    def test_bloom_levels_keep_raw_value(self):
        applying = bloom_level("Application")
        self.assertEqual((applying["level"], applying["raw"], applying["standard_term"]), ("Applying", "Application", False))
        self.assertEqual(bloom_level("Creation")["level"], "Creating")
        self.assertEqual(bloom_level("Analysing")["level"], "Analyzing")
        self.assertEqual(bloom_level("Understanding")["standard_term"], True)
        self.assertEqual(bloom_level("Origination")["domain"], "Psychomotor")
        self.assertIsNone(bloom_level("Remembering stuff")["level"])

    def test_prerequisites(self):
        result = prerequisites("MTH231- Linear Algebra")
        self.assertEqual(result["courses"], [{"code": "MTH231", "raw_code": "MTH231", "title": "Linear Algebra"}])
        self.assertEqual(prerequisites("None")["courses"], [])
        self.assertEqual(prerequisites("CS303-Software Design")["courses"], [])

    def test_file_version(self):
        self.assertEqual(file_version("CSE302_SQE_CDF_V4.0.pdf"), "4.0")
        self.assertEqual(file_version("CSC-495 v3.1.pdf"), "3.1")
        self.assertEqual(file_version("CSC101_ APP_ICT_CDF_V4.pdf"), "4")
        self.assertIsNone(file_version("notes.pdf"))


if __name__ == "__main__":
    unittest.main()
