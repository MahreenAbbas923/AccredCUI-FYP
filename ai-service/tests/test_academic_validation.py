import copy
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from validation import bloom
from validation.engine import DEFAULTS, validate_draft

try:
    import pydantic  # noqa: F401
    import networkx  # noqa: F401
    from generation import generator
    from knowledge import graph as curriculum
    from tests.test_generation import FakeProvider, enrich, ids_of
    from tests.test_graph import make_processed
    from tests.test_topics import local_corpus
    from generation.context import build_context
    from validation.resources import load_resources
except ImportError:  # pragma: no cover - optional dependencies
    generator = None

DRAFTS = Path(__file__).resolve().parents[1] / "data" / "processed" / "drafts"
CSE302_FILE = DRAFTS / "20261214-172803_CSE302_revision_cdf.json"
CLOUD_FILE = DRAFTS / "20261214-173453_Cloud-Native-Application-Development_new_course_cdf.json"
CREDIT = {"raw": "3(2,1)", "total": 3, "theory": 2, "lab": 1}
CONVENTIONS = {"mapping_type": "GA", "allowed_mapping_numbers": list(range(1, 13)),
               "assessment_tools": ["Quizzes", "Assignments", "Mid Term Exam", "Final Term Exam", "Project", "Lab Assignments"]}


def source(code, doc, page):
    return [{"course_code": code, "document_id": doc, "cdf_version": "4.0", "pages": [page]}]


def evidence(eid, kind, section, text, code="CSE302", doc="d-cse302", page=1):
    return {"id": eid, "kind": kind, "section": section, "text": text, "sources": source(code, doc, page)}


def unit(n, topics, hours, status, ids, note=None):
    return {"unit": n, "topics": topics, "teaching_hours": hours, "status": status, "change_note": note, "evidence_ids": ids}


def clo(n, kind, statement, domain, level, units, mapping, status, ids):
    return {"clo_id": f"CLO-{n}", "clo_type": kind, "statement": statement, "bloom_domain": domain, "bloom_level": level,
            "units": units, "mapping": mapping, "status": status, "evidence_ids": ids}


def draft(mode, code, title, units, clos, assessment, evidence_items, objectives, references=(), additions=(), prereqs=(), version=None):
    return {"status": "DRAFT - requires academic review", "mode": mode, "clo_only": False, "course_code": code,
            "generated_cdf": {"course_information": {"code": code, "title": title, "program": "BSSE", "based_on_cdf_version": version,
                                                     "credit_hours": dict(CREDIT), "prerequisites": list(prereqs), "mapping_type": "GA",
                                                     "total_contact_hours": sum(u["teaching_hours"] for u in units), "target_contact_hours": 30},
                              "clos": clos, "assessment": assessment, "objectives": objectives, "contents": title, "units": units,
                              "references": list(references), "rejected_references": []},
            "supporting_evidence": evidence_items, "retained_content": [], "proposed_additions": list(additions),
            "excluded_recommendations": [], "prerequisite_considerations": [], "warnings": [], "unresolved": [],
            "needs_faculty_confirmation": [], "validation": {"passed": True, "problems": []}}


def cse302_fixture():
    """Structure of the saved CSE302 revision draft (gemini-3.5-flash-lite, 2026-12-14); evidence text shortened."""
    names = ["Software Quality: Overview; Challenges; Quality Factor Models", "SQA Organization", "SQA Process Implementation Activities",
             "Product Assurance Activities for Conformance", "Process Assurance Activities for Conformance", "Quality Improvement Models"]
    hours = [5, 3, 5, 5, 4, 3]
    ev = [evidence(f"E{i + 4}", "existing_course", f"unit-{i + 1}", name) for i, name in enumerate(names)]
    ev += [evidence("E10", "existing_course", "CLO-1", "Describe software quality models and its challenges."),
           evidence("E11", "existing_course", "CLO-2", "Develop a software quality plan document."),
           evidence("E12", "existing_course", "CLO-3", "Apply product assurance mechanisms for high quality of operation services."),
           evidence("E13", "existing_course", "CLO-4", "Apply software development process metrics."),
           evidence("E14", "existing_course", "CLO-5", "Analyze software quality improvement models."),
           evidence("E15", "existing_course", "CLO-6", "Apply quality assurance techniques using tools to ensure software reliability.", page=2),
           evidence("E20", "existing_course", "references", "Software Quality: Concepts and Practice, Galin, Wiley, 2018. "
                    "Software Quality Engineering: A Practitioner's Approach, Suryn, Wiley, 2014.", page=2),
           evidence("E23", "recommended_topic", "Manual Testing vs. Automated Testing",
                    "Test Automation: significance of test automation, manual testing vs automated testing, automation frameworks", "CSE482", "d-cse482"),
           evidence("E24", "recommended_topic", "Software Metrics Data Collection & Analysis",
                    "Software metrics data collection and analysis: data collection methods and analysis techniques", "CSE300", "d-cse300"),
           evidence("E35", "reference_evidence", "CSE300 references", "Software Metrics, A Rigorous and Practical Approach, Fenton, CRC, 2014.",
                    "CSE300", "d-cse300", 2)]
    units = [unit(i + 1, name, hours[i], "retained", [f"E{i + 4}"]) for i, name in enumerate(names)]
    units += [unit(7, "Test Automation: Significance of Test Automation, Manual Testing vs. Automated Testing", 2, "added", ["E23"], "new unit"),
              unit(8, "Software Metrics Data Collection & Analysis: Data Collection Methods & Analysis", 3, "added", ["E24"], "new unit")]
    clos = [clo(1, "theory", "Describe software quality models and its challenges.", "Cognitive", "Understanding", [1, 2], [2], "retained", ["E10"]),
            clo(2, "theory", "Develop a software quality plan document.", "Cognitive", "Creating", [3], [3, 4, 6], "retained", ["E11"]),
            clo(3, "theory", "Apply product assurance mechanisms for high quality of operation services.", "Cognitive", "Applying", [4], [3], "retained", ["E12"]),
            clo(4, "theory", "Apply software development process metrics.", "Cognitive", "Applying", [5], [3], "retained", ["E13"]),
            clo(5, "theory", "Analyze software quality improvement models.", "Cognitive", "Analyzing", [6], [3], "retained", ["E14"]),
            clo(6, "lab", "Apply various software quality assurance techniques to ensure the reliability and maintainability of software.",
                "Cognitive", "Applying", list(range(1, 9)), [1, 2, 5], "revised", ["E15", "E23", "E24"])]
    assessment = [{"clo_id": "CLO-1", "tools": ["Quizzes", "Mid Term Exam", "Final Term Exam"]},
                  {"clo_id": "CLO-2", "tools": ["Assignments", "Mid Term Exam", "Final Term Exam"]},
                  {"clo_id": "CLO-3", "tools": ["Assignments", "Mid Term Exam", "Final Term Exam"]},
                  {"clo_id": "CLO-4", "tools": ["Assignments", "Final Term Exam"]}, {"clo_id": "CLO-5", "tools": ["Final Term Exam"]},
                  {"clo_id": "CLO-6", "tools": ["Assignments", "Mid Term Exam", "Project", "Final Term Exam"]}]
    refs = [{"citation": "Software Quality: Concepts and Practice, Galin, Wiley, 2018.", "kind": "textbook", "evidence_id": "E20"},
            {"citation": "Software Metrics, A Rigorous and Practical Approach, Fenton, CRC, 2014.", "kind": "reference", "evidence_id": "E35"}]
    additions = [{"topic": "Manual Testing vs. Automated Testing", "justification": "Test automation is part of modern quality assurance.",
                  "evidence_ids": ["E23"]},
                 {"topic": "Software Metrics Data Collection & Analysis", "justification": "Quantitative assessment of software quality.",
                  "evidence_ids": ["E24"]}]
    objectives = ["To define the skills and knowledge necessary to perform software quality engineering tasks;",
                  "To introduce software testing as a primary means to ensure software quality;",
                  "To introduce measurement and the techniques used to build and check quality in software systems;"]
    result = draft("revision", "CSE302", "Software Quality Engineering", units, clos, assessment, ev, objectives, refs, additions,
                   [{"code": "CSC291", "in_dataset": True, "title": "Software Engineering"}], "4.0")
    original = {"units": {"items": [{"unit": i + 1, "topic": name, "teaching_hours": h} for i, (name, h) in enumerate(zip(names, [6, 3, 6, 6, 6, 3]))]},
                "clos": {"theory": [{"id": c["clo_id"], "mapping": {"list": c["mapping"]}} for c in clos[:5]],
                         "lab": [{"id": "CLO-6", "mapping": {"list": [1, 2, 5]}}]}}
    resources = {"original_record": original, "conventions": CONVENTIONS, "requirements": "automated testing, devops, software metrics",
                 "foundation": ["CSC291", "CSC101"], "prerequisite_units": [], "cycles": [], "course_prerequisites": {}}
    return result, resources


def cloud_fixture():
    """Structure of the saved Cloud-Native Application Development new-course draft; evidence text shortened."""
    ev = [evidence("E1", "recommended_topic", "DevOps Cloud Native; Application Modernization",
                   "DevOps cloud native; application modernization; continuous integration and delivery pipelines", "CSC418", "d-csc418"),
          evidence("E2", "recommended_topic", "Microservices", "Microservices: design, implementation and communication of microservices",
                   "CSC418", "d-csc418"),
          evidence("E3", "recommended_topic", "Deployment Models", "Deployment models: public, private and hybrid cloud deployment",
                   "CSC418", "d-csc418"),
          evidence("E4", "recommended_topic", "Security", "Security: cloud security threats and controls, infrastructure security",
                   "CSC337", "d-csc337"),
          evidence("E10", "recommended_topic", "Virtualization & Containerization",
                   "Virtualization and containerization; containers; overview of cloud native architecture", "CSC418", "d-csc418"),
          evidence("E14", "reference_evidence", "CSC418 references", "Cloud Computing with Security: Concepts and Practices, Mishra, Springer, 2020. "
                   "Practical DevOps, Verona, Packt, 2018.", "CSC418", "d-csc418", 2)]
    units = [unit(1, "Virtualization & Containerization; Overview of Cloud-Native Architecture", 6, "added", ["E10", "E3"]),
             unit(2, "Microservices: Design, Implementation, and Communication", 8, "added", ["E2"]),
             unit(3, "DevOps Cloud Native; Application Modernization; CI/CD Pipelines", 8, "added", ["E1", "E2"]),
             unit(4, "Cloud Security, Deployment Models, and Infrastructure as Code (IaC)", 8, "added", ["E3", "E4"])]
    clos = [clo(1, "theory", "Explain the core concepts of virtualization, containerization, and cloud deployment models.", "Cognitive",
                "Understanding", [1], [1, 2], "added", ["E3", "E10"]),
            clo(2, "theory", "Design microservices architectures and containerized applications.", "Cognitive", "Applying", [2], [2, 3], "added", ["E2"]),
            clo(3, "lab", "Implement CI/CD pipelines and deployment strategies using DevOps tools.", "Psychomotor", "Precision", [3], [3, 5], "added",
                ["E1", "E2"])]
    assessment = [{"clo_id": "CLO-1", "tools": ["Quizzes", "Mid Term Exam", "Final Term Exam"]},
                  {"clo_id": "CLO-2", "tools": ["Assignments", "Mid Term Exam", "Final Term Exam"]},
                  {"clo_id": "CLO-3", "tools": ["Project", "Assignments"]}]
    refs = [{"citation": "Cloud Computing with Security: Concepts and Practices, Mishra, Springer, 2020.", "kind": "textbook", "evidence_id": "E14"}]
    additions = [{"topic": "Microservices", "justification": "Core pattern of microservices design and communication.", "evidence_ids": ["E2"]}]
    objectives = ["To understand the fundamental principles and architecture of cloud-native applications.",
                  "To design and implement microservices using containerization.",
                  "To integrate DevOps pipelines for continuous integration and deployment in cloud environments."]
    prereqs = [{"code": "CSC241", "in_dataset": True, "title": "Object Oriented Programming"},
               {"code": "CSC291", "in_dataset": True, "title": "Software Engineering"}]
    result = draft("new_course", "TO BE ASSIGNED", "Cloud-Native Application Development", units, clos, assessment, ev, objectives, refs, additions, prereqs)
    resources = {"original_record": None, "conventions": CONVENTIONS, "requirements": "containers, microservices, cloud deployment, devops, security",
                 "foundation": ["CSC241", "CSC291", "CSC101"], "prerequisite_units": [], "cycles": [], "course_prerequisites": {"CSC337": ["CSC336"]}}
    return result, resources


def issues(report, rule_id, target_id=None):
    return [i for i in report["issues"] if i["rule_id"] == rule_id and (target_id is None or i["target"]["id"] == target_id)]


class BloomTests(unittest.TestCase):
    def test_design_is_creating_not_applying(self):
        verdict = bloom.check_verb("Design microservices architectures and containerized applications.", "Cognitive", "Applying")
        self.assertEqual(verdict["verb"], "design")
        self.assertEqual(verdict["verdict"], "mismatch")
        self.assertIn("Creating", verdict["possible_levels"])

    def test_valid_and_ambiguous_verbs(self):
        self.assertEqual(bloom.check_verb("Apply software process metrics.", "Cognitive", "Applying")["verdict"], "match")
        self.assertIn(bloom.check_verb("Explain cloud deployment models.", "Cognitive", "Understanding")["verdict"], ("match", "ambiguous_match"))
        self.assertEqual(bloom.check_verb("Understand microservices.", "Cognitive", "Understanding")["verdict"], "non_measurable")

    def test_context_lowers_level(self):
        verdict = bloom.check_verb("Design a test plan using a given template.", "Cognitive", "Applying")
        self.assertEqual(verdict["verdict"], "context_match")


class CloudNativeRegressionTests(unittest.TestCase):
    def setUp(self):
        self.result, self.resources = cloud_fixture()
        self.report = validate_draft(self.result, self.resources)

    def test_uncovered_unit_4_is_an_error(self):
        found = issues(self.report, "COV-01", 4)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["severity"], "Error")
        self.assertEqual(found[0]["kind"], "deterministic")
        self.assertEqual(self.report["status"], "errors_found")

    def test_design_labelled_applying(self):
        found = issues(self.report, "BLM-03", "CLO-2")
        self.assertEqual(len(found), 1)
        self.assertIn("'design'", found[0]["message"])
        self.assertEqual(found[0]["kind"], "heuristic")
        self.assertTrue(found[0]["faculty_confirmation_required"])

    def test_theory_unit_only_covered_by_lab_clo(self):
        found = issues(self.report, "LAB-02", 3)
        self.assertEqual(len(found), 1)
        self.assertIn("CLO-3", found[0]["message"])

    def test_ga_mappings_require_confirmation(self):
        found = issues(self.report, "GA-04")
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0]["faculty_confirmation_required"])
        self.assertEqual(found[0]["target"]["id"], ["CLO-1", "CLO-2", "CLO-3"])

    def test_prerequisite_outside_foundation(self):
        self.assertTrue(any("CSC336" in i["message"] for i in issues(self.report, "PRE-03", 4)))

    def test_invalid_evidence_attribution(self):
        broken = copy.deepcopy(self.result)
        broken["generated_cdf"]["clos"][0]["evidence_ids"] = ["E3", "E99"]
        broken["generated_cdf"]["references"].append({"citation": "Invented Cloud Book, Nobody, 2031.", "kind": "textbook", "evidence_id": "E14"})
        report = validate_draft(broken, self.resources)
        self.assertTrue(any("E99" in i["message"] and i["severity"] == "Error" for i in issues(report, "EVD-01", "CLO-1")))
        self.assertTrue(any(i["severity"] == "Error" for i in issues(report, "EVD-02")))

    def test_unsupported_attribution_is_heuristic_warning(self):
        broken = copy.deepcopy(self.result)
        broken["generated_cdf"]["units"][1]["evidence_ids"] = ["E4"]  # security evidence cited for the microservices unit
        found = issues(validate_draft(broken, self.resources), "EVD-03", 2)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["kind"], "heuristic")
        self.assertIn("note", found[0]["heuristic_score"])

    def test_report_structure_and_never_approved(self):
        report = self.report
        self.assertFalse(report["academically_approved"])
        self.assertIn("NOT academically approved", report["note"])
        for key in ("checks_run", "passed", "failed", "warnings", "errors", "warning_issues", "faculty_confirmation_required"):
            self.assertIn(key, report["counts"])
        self.assertEqual(report["counts"]["checks_run"], report["counts"]["passed"] + report["counts"]["failed"] +
                         report["counts"]["warnings"] + report["counts"]["information_only"])
        for issue in report["issues"]:
            for key in ("rule_id", "category", "severity", "kind", "target", "message", "suggestion", "evidence", "faculty_confirmation_required"):
                self.assertIn(key, issue)
            self.assertIn(issue["severity"], ("Error", "Warning", "Information"))
        self.assertIn("empirical", report["threshold_note"])
        json.dumps(report)

    def test_ai_proposal_without_evidence_is_flagged_not_rejected(self):
        proposal = copy.deepcopy(self.result)
        proposal["generated_cdf"]["units"].append(unit(5, "Serverless Computing and Edge Functions", 0.5, "added", [], "new proposal"))
        proposal["generated_cdf"]["units"][3]["teaching_hours"] = 7.5
        proposal["proposed_additions"].append({"topic": "Serverless Computing", "justification": "Emerging deployment model", "evidence_ids": []})
        report = validate_draft(proposal, self.resources)
        flagged = issues(report, "PRV-01", 5)
        self.assertEqual(len(flagged), 1)
        self.assertEqual(flagged[0]["severity"], "Information")
        self.assertTrue(flagged[0]["faculty_confirmation_required"])
        labels = {(p["type"], p["id"]): p["classification"] for p in report["provenance"]["items"]}
        self.assertEqual(labels[("unit", 5)], "ai_proposal_requires_verification")
        self.assertEqual(labels[("addition", "Serverless Computing")], "ai_proposal_requires_verification")
        self.assertFalse(issues(report, "EVD-01", 5))


class CSE302RegressionTests(unittest.TestCase):
    def setUp(self):
        self.result, self.resources = cse302_fixture()
        self.report = validate_draft(self.result, self.resources)

    def test_missing_devops_coverage(self):
        found = [i for i in issues(self.report, "REQ-01") if i["target"]["id"].lower() == "devops"]
        self.assertEqual(len(found), 1)
        self.assertFalse([i for i in issues(self.report, "REQ-01") if "test" in i["target"]["id"].lower() or "metric" in i["target"]["id"].lower()])

    def test_changed_teaching_hours_of_retained_units(self):
        changed = sorted(i["target"]["id"] for i in issues(self.report, "HRS-04"))
        self.assertEqual(changed, [1, 3, 4, 5])
        first = issues(self.report, "HRS-04", 1)[0]
        self.assertIn("from 6 to 5", first["message"])
        self.assertIn("retained", first["message"])
        self.assertTrue(first["faculty_confirmation_required"])
        self.assertFalse(issues(self.report, "HRS-02"))

    def test_new_theory_units_covered_only_by_lab_clo(self):
        self.assertEqual(sorted(i["target"]["id"] for i in issues(self.report, "LAB-02")), [7, 8])
        self.assertTrue(issues(self.report, "COV-04", "CLO-6"))

    def test_unconfirmed_ga_mappings_and_retained_mapping_unchanged(self):
        self.assertTrue(issues(self.report, "GA-04")[0]["faculty_confirmation_required"])
        self.assertFalse(issues(self.report, "GA-03"))
        changed = copy.deepcopy(self.result)
        changed["generated_cdf"]["clos"][0]["mapping"] = [2, 7]
        self.assertTrue(issues(validate_draft(changed, self.resources), "GA-03", "CLO-1"))

    def test_lab_clo_attribution_to_unrelated_evidence(self):
        self.assertTrue(issues(self.report, "EVD-03", "CLO-6"))

    def test_institutional_content_classified(self):
        labels = {(p["type"], p["id"]): p["classification"] for p in self.report["provenance"]["items"]}
        self.assertEqual(labels[("unit", 1)], "institutional_evidence")
        self.assertEqual(labels[("clo", "CLO-1")], "institutional_evidence")

    def test_no_structural_errors(self):
        self.assertEqual(self.report["counts"]["errors"], 0)
        self.assertEqual(self.report["status"], "warnings_found")


class ValidDraftTests(unittest.TestCase):
    def corrected_cloud(self):
        result, resources = cloud_fixture()
        cdf = result["generated_cdf"]
        cdf["clos"][0].update(units=[1, 4])
        cdf["clos"][1].update(bloom_level="Creating", units=[2, 3])
        cdf["clos"][2].update(units=[3, 4])
        resources["course_prerequisites"] = {}
        resources["requirements"] = "microservices, devops, security"
        return result, resources

    def test_corrected_draft_has_no_errors_but_is_not_approved(self):
        result, resources = self.corrected_cloud()
        report = validate_draft(result, resources)
        self.assertEqual(report["counts"]["errors"], 0, [i for i in report["issues"] if i["severity"] == "Error"])
        for rule in ("COV-01", "BLM-03", "LAB-02", "HRS-02", "HRS-04", "EVD-01", "EVD-02", "REQ-01", "PRE-03"):
            self.assertFalse(issues(report, rule), rule)
        self.assertEqual(report["status"], "warnings_found")  # GA mappings always need faculty confirmation
        self.assertFalse(report["academically_approved"])

    def test_structural_and_hour_errors(self):
        result, resources = self.corrected_cloud()
        cdf = result["generated_cdf"]
        cdf["units"][0]["teaching_hours"] = 0
        cdf["clos"][0]["units"] = [1, 9]
        cdf["assessment"].append({"clo_id": "CLO-9", "tools": ["Quizzes"]})
        cdf["assessment"][1]["tools"] = []
        cdf["course_information"]["credit_hours"] = {"raw": "3(2,2)", "total": 3, "theory": 2, "lab": 2}
        report = validate_draft(result, resources)
        for rule in ("HRS-01", "HRS-02", "HRS-03", "COV-02", "ASM-01", "ASM-02"):
            self.assertTrue(any(i["severity"] == "Error" for i in issues(report, rule)), rule)

    def test_bloom_domain_and_measurability(self):
        result, resources = self.corrected_cloud()
        result["generated_cdf"]["clos"][0]["statement"] = "Understand cloud-native concepts."
        result["generated_cdf"]["clos"][2]["bloom_level"] = "Analyzing"
        report = validate_draft(result, resources)
        self.assertTrue(issues(report, "BLM-01", "CLO-1"))
        self.assertTrue(issues(report, "BLM-02", "CLO-3"))

    def test_redundant_units_and_cycles(self):
        result, resources = self.corrected_cloud()
        result["generated_cdf"]["units"][2]["topics"] = result["generated_cdf"]["units"][1]["topics"]
        resources["cycles"] = [["CSC291", "CSC999"]]
        report = validate_draft(result, resources)
        self.assertTrue(issues(report, "RED-01"))
        self.assertTrue(issues(report, "PRE-02"))

    def test_thresholds_are_configurable(self):
        result, resources = self.corrected_cloud()
        strict = validate_draft(result, resources, settings={"max_units_per_clo": 1, "max_unit_share": 0.1})
        self.assertTrue(issues(strict, "COV-04"))
        self.assertEqual(DEFAULTS["max_units_per_clo"], 4)

    def test_embedding_similarity_is_used_when_supplied(self):
        result, resources = self.corrected_cloud()
        calls = []

        def embed(texts):
            calls.append(len(texts))
            return [[1.0, float(len(t) % 7)] for t in texts]
        report = validate_draft(result, resources, embed=embed)
        self.assertEqual(report["similarity_method"], "embeddings")
        self.assertTrue(calls)


@unittest.skipUnless(CSE302_FILE.exists() and CLOUD_FILE.exists(), "saved real drafts not present (Git-ignored data)")
class SavedDraftTests(unittest.TestCase):
    def test_saved_drafts(self):
        cloud = json.loads(CLOUD_FILE.read_text(encoding="utf-8"))
        _, resources = cloud_fixture()
        report = validate_draft(cloud, resources)
        self.assertTrue(issues(report, "COV-01", 4))
        self.assertTrue(issues(report, "BLM-03", "CLO-2"))
        cse = json.loads(CSE302_FILE.read_text(encoding="utf-8"))
        _, resources = cse302_fixture()
        report = validate_draft(cse, resources)
        self.assertEqual(sorted(i["target"]["id"] for i in issues(report, "HRS-04")), [1, 3, 4, 5])
        self.assertTrue([i for i in issues(report, "REQ-01") if i["target"]["id"].lower() == "devops"])


@unittest.skipIf(generator is None, "pydantic or networkx not installed")
class RefinementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = make_processed(cls.temp.name)
        enrich(cls.root)
        cls.graph = curriculum.build_graph(cls.root)
        cls.corpus = local_corpus(cls.root)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def context(self):
        return build_context(self.root, self.corpus, self.graph, {"title": "Advanced Data Handling", "query": "queues stacks data structures",
                                                                  "program": "BSSE", "credit_hours": "3(2,1)", "prerequisites": ["AAA100"]},
                             {"mode": "bm25"})

    def payload(self, context, cover_unit_2):
        topic = ids_of(context, "recommended_topic")[:1]
        clos = [{"clo_id": "CLO-1", "clo_type": "theory", "statement": "Explain stack and queue operations.", "bloom_domain": "Cognitive",
                 "bloom_level": "Understanding", "units": [1], "mapping": [2], "status": "added", "evidence_ids": topic},
                {"clo_id": "CLO-2", "clo_type": "lab", "statement": "Implement stacks and queues for sorting problems.", "bloom_domain": "Cognitive",
                 "bloom_level": "Applying", "units": [1, 2] if cover_unit_2 else [1], "mapping": [2], "status": "added", "evidence_ids": topic}]
        if cover_unit_2:
            clos[0]["units"] = [1, 2]
        return {"title": "Advanced Data Handling", "objectives": ["To develop skills in applying stacks and queues"],
                "contents": "Stacks, queues and sorting.",
                "units": [{"unit": 1, "topics": "Stacks and Queues: Operations; Applications", "teaching_hours": 15, "status": "added",
                           "change_note": "new unit", "evidence_ids": topic},
                          {"unit": 2, "topics": "Sorting with Stacks and Queues; Loops", "teaching_hours": 15, "status": "added",
                           "change_note": "new unit", "evidence_ids": topic}],
                "clos": clos, "assessment": [{"clo_id": "CLO-1", "tools": ["Quizzes", "Final Term Exam"]},
                                             {"clo_id": "CLO-2", "tools": ["Lab Assignments", "Project"]}],
                "references": [], "proposed_additions": [], "prerequisite_considerations": [], "warnings": []}

    def validator(self):
        return lambda result: validate_draft(result, load_resources(self.root, result, self.graph))

    def test_refinement_fixes_uncovered_unit_and_revalidates(self):
        context = self.context()
        provider = FakeProvider([self.payload(context, False), self.payload(context, True), self.payload(context, True)])
        result = generator.generate(context, provider, validator=self.validator(), refine_attempts=2)
        self.assertIn(provider.calls, (2, 3))
        self.assertFalse(issues(result["academic_validation"], "COV-01"))
        self.assertEqual(result["refinement"]["history"][0]["outcome"], "accepted")
        self.assertEqual(result["status"], "DRAFT - requires academic review")
        self.assertFalse(result["academic_validation"]["academically_approved"])
        self.assertEqual(result["request"]["query"], "queues stacks data structures")

    def test_refinement_is_bounded_and_keeps_better_draft(self):
        context = self.context()
        bad = self.payload(context, False)
        provider = FakeProvider([bad, bad, bad, bad])
        result = generator.generate(context, provider, validator=self.validator(), refine_attempts=5)
        self.assertLessEqual(provider.calls, 1 + generator.MAX_REFINE_ATTEMPTS)
        self.assertIn("no improvement", result["refinement"]["history"][-1]["outcome"])
        self.assertTrue(any(i["rule_id"] == "COV-01" for i in result["refinement"]["unresolved_issues"]))
        self.assertEqual(len(result["generated_cdf"]["units"]), 2)

    def test_refinement_prompt_lists_issues_and_previous_draft(self):
        context = self.context()
        provider = FakeProvider([self.payload(context, False)])
        result = generator.generate(context, provider, validator=self.validator())
        prompt = generator.refine_prompt(context, result, generator.refinable_issues(result["academic_validation"]))
        self.assertIn("COV-01", prompt)
        self.assertIn("Never remove existing units or CLOs", prompt)
        self.assertIn("PREVIOUS DRAFT", prompt)
        self.assertNotIn("GA-04", prompt.split("VALIDATION ISSUES:")[1].split("PREVIOUS DRAFT")[0])
        self.assertNotIn("refinement", result)
        self.assertEqual(provider.calls, 1)

    def test_validate_draft_cli_makes_no_api_call(self):
        import main
        context = self.context()
        result = generator.generate(context, FakeProvider([self.payload(context, False)]))
        path = Path(self.temp.name) / "draft.json"
        out = Path(self.temp.name) / "report.json"
        path.write_text(json.dumps(result), encoding="utf-8")
        args = SimpleNamespace(draft=str(path), requirements="stacks, queues, graphs", similarity="lexical", json=False,
                               report_out=str(out), out=str(self.root))
        with mock.patch("generation.providers.gemini_client", side_effect=AssertionError("API used")), \
                mock.patch("generation.providers.GeminiProvider.generate", side_effect=AssertionError("API used")), \
                mock.patch("builtins.print"):
            main.run_validate_draft(args)
        report = json.loads(out.read_text(encoding="utf-8"))
        self.assertTrue(issues(report, "COV-01", 2))
        self.assertTrue([i for i in issues(report, "REQ-01") if i["target"]["id"] == "graphs"])
        self.assertEqual(report["similarity_method"], "lexical")


if __name__ == "__main__":
    unittest.main()
