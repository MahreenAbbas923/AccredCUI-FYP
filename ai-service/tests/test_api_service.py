import json
import tempfile
import threading
import time
import unittest
from pathlib import Path

try:
    import pydantic  # noqa: F401
    import networkx  # noqa: F401
    from api.mock import MOCK_WARNING
    from api.runtime import Runtime
    from api.schemas import GenerateRequest, RefineRequest, TopicRequest, ValidateRequest
    from api.service import AIService, ServiceError, provider_error, run_with_timeout
    from api.settings import Settings, SettingsError, load_settings
    from generation import providers
    from knowledge import graph as curriculum
    from tests.test_generation import FakeProvider, enrich, ids_of
    from tests.test_graph import make_processed
    from tests.test_topics import local_corpus
except ImportError:  # pragma: no cover
    AIService = None

KEY = "k" * 32


def settings(root, **extra):
    return Settings(service_key=KEY, environment=extra.pop("environment", "test"), processed_dir=Path(root), retrieval_mode="bm25", **extra)


def payload(context, cover_unit_2=True):
    topic = ids_of(context, "recommended_topic")[:1]
    return {"title": "Advanced Data Handling", "objectives": ["To develop skills in applying stacks and queues"], "contents": "Stacks and queues.",
            "units": [{"unit": 1, "topics": "Stacks and Queues: Operations; Applications", "teaching_hours": 15, "status": "added", "change_note": "new",
                       "evidence_ids": topic},
                      {"unit": 2, "topics": "Sorting with Stacks and Queues; Loops", "teaching_hours": 15, "status": "added", "change_note": "new",
                       "evidence_ids": topic}],
            "clos": [{"clo_id": "CLO-1", "clo_type": "theory", "statement": "Explain stack and queue operations.", "bloom_domain": "Cognitive",
                      "bloom_level": "Understanding", "units": [1, 2] if cover_unit_2 else [1], "mapping": [2], "status": "added", "evidence_ids": topic},
                     {"clo_id": "CLO-2", "clo_type": "lab", "statement": "Implement stacks and queues for sorting problems.", "bloom_domain": "Cognitive",
                      "bloom_level": "Applying", "units": [1, 2] if cover_unit_2 else [1], "mapping": [2], "status": "added", "evidence_ids": topic}],
            "assessment": [{"clo_id": "CLO-1", "tools": ["Quizzes", "Final Term Exam"]}, {"clo_id": "CLO-2", "tools": ["Lab Assignments", "Project"]}],
            "references": [], "proposed_additions": [], "prerequisite_considerations": [], "warnings": []}


NEW_COURSE = dict(mode="new_course", title="Advanced Data Handling", program="BSSE", credit_hours="3(2,1)", prerequisites=["AAA100"],
                  requirements="queues, stacks, data structures")


class ProviderFactory:
    def __init__(self, provider=None, error=None):
        self.provider, self.error, self.calls = provider, error, 0

    def __call__(self):
        self.calls += 1
        if self.error:
            raise self.error
        return self.provider


@unittest.skipIf(AIService is None, "pydantic or networkx not installed")
class APIServiceTests(unittest.TestCase):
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

    def setUp(self):
        import shutil
        shutil.rmtree(Path(self.root) / "generation_cache", ignore_errors=True)
        shutil.rmtree(Path(self.root) / "drafts", ignore_errors=True)

    def service(self, provider=None, error=None, **extra):
        runtime = Runtime(settings(self.root, **extra), graph=self.graph, corpus=self.corpus)
        factory = ProviderFactory(provider, error)
        return AIService(runtime, factory), factory

    def context_for(self, service, request):
        return service.build_context(GenerateRequest(**request).as_context_request())

    def test_health_and_readiness_never_expose_secrets(self):
        service, _ = self.service()
        self.assertEqual(service.health(), {"status": "ok"})
        ready = service.readiness()
        self.assertTrue(ready["ready"])
        self.assertNotIn(KEY, json.dumps(ready))
        self.assertNotIn("AIza", json.dumps(ready))
        unloaded = AIService(Runtime(settings(self.root)), ProviderFactory())
        with self.assertRaises(ServiceError) as caught:
            unloaded.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(caught.exception.status, 503)

    def test_list_and_read_institutional_cdfs(self):
        service, _ = self.service()
        items = service.list_cdfs(program="bsse")["items"]
        self.assertTrue(items and all("BSSE" in i["programs"] for i in items))
        found = service.find_cdf("CCC300", "BSSE")
        cdf = found["cdf"]
        self.assertEqual(cdf["course_information"]["code"], "CCC300")
        self.assertEqual(cdf["units"][0]["teaching_hours"], 30)
        self.assertEqual(cdf["clos"][0]["mapping"], [2, 3])
        self.assertIn("Final Term Exam", cdf["assessment"][0]["tools"])
        self.assertEqual(cdf["references"][0]["kind"], "textbook")
        with self.assertRaises(ServiceError) as caught:
            service.get_cdf("doesnotexist")
        self.assertEqual(caught.exception.status, 404)

    def test_topics(self):
        service, _ = self.service()
        result = service.topics(TopicRequest(query="queues stacks", program="BSSE", prerequisites=["AAA100"]))
        self.assertIn("selected", json.dumps(result) + "recommended")
        json.dumps(result)

    def test_generate_new_course_with_validation_and_explanation(self):
        service, _ = self.service()
        context = self.context_for(service, NEW_COURSE)
        provider = FakeProvider([payload(context)])
        service, factory = self.service(provider)
        result = service.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(provider.calls, 1)
        self.assertEqual(result["status"], "DRAFT - requires academic review")
        self.assertFalse(result["academic_validation"]["academically_approved"])
        self.assertIn("topics", result["explanation"])
        self.assertIn("not academic accuracy", result["explanation"]["score_note"])
        self.assertTrue(result["explanation"]["retrieved_evidence"])
        self.assertEqual(result["request"]["query"], "queues, stacks, data structures")
        self.assertFalse(result["mock"])
        json.dumps(result)

    def test_generate_with_refinement_is_bounded(self):
        service, _ = self.service()
        context = self.context_for(service, NEW_COURSE)
        provider = FakeProvider([payload(context, False), payload(context, True), payload(context, True)])
        service, _ = self.service(provider)
        result = service.generate(GenerateRequest(**NEW_COURSE, refine_attempts=2))
        self.assertLessEqual(provider.calls, 3)
        self.assertEqual(result["refinement"]["history"][0]["outcome"], "accepted")

    def test_dry_run_makes_no_provider_call(self):
        service, factory = self.service(error=AssertionError("provider must not be created"))
        result = service.generate(GenerateRequest(**NEW_COURSE, dry_run=True))
        self.assertTrue(result["dry_run"])
        self.assertEqual(factory.calls, 0)

    def test_provider_errors_are_mapped_safely(self):
        for error, status, code in [
            (providers.QuotaExceededError("429 PerDay quota AIzaSECRET"), 429, "QUOTA_EXHAUSTED"),
            (providers.RateLimitError("429"), 429, "RATE_LIMITED"),
            (providers.ProviderUnavailableError("503"), 503, "PROVIDER_UNAVAILABLE"),
            (providers.ProviderTimeoutError("t"), 504, "PROVIDER_TIMEOUT"),
            (providers.ConfigurationError("GEMINI_API_KEY is not set"), 503, "PROVIDER_NOT_CONFIGURED"),
            (providers.InvalidResponseError("MAX_TOKENS"), 502, "INVALID_MODEL_RESPONSE"),
        ]:
            mapped = provider_error(error)
            self.assertEqual((mapped.status, mapped.code), (status, code))
            self.assertNotIn("AIza", json.dumps(mapped.body()))

    def test_failed_live_generation_is_not_replaced_by_mock(self):
        class Failing(FakeProvider):
            def generate(self, *args):
                self.calls += 1
                raise providers.ProviderUnavailableError("503 overloaded")
        provider = Failing([])
        service, _ = self.service(provider)
        with self.assertRaises(ServiceError) as caught:
            service.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(caught.exception.status, 503)
        self.assertEqual(provider.calls, 1)

    def test_configuration_error_when_key_missing(self):
        service, _ = self.service(error=providers.ConfigurationError("GEMINI_API_KEY is not set"))
        with self.assertRaises(ServiceError) as caught:
            service.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(caught.exception.code, "PROVIDER_NOT_CONFIGURED")

    def test_duplicate_requests_are_rejected(self):
        started, release = threading.Event(), threading.Event()
        service, _ = self.service()
        context = self.context_for(service, NEW_COURSE)

        class Slow(FakeProvider):
            def generate(self, *args):
                started.set()
                release.wait(5)
                return super().generate(*args)
        service, _ = self.service(Slow([payload(context)]))
        outcome = {}
        thread = threading.Thread(target=lambda: outcome.setdefault("first", service.generate(GenerateRequest(**NEW_COURSE))))
        thread.start()
        started.wait(5)
        with self.assertRaises(ServiceError) as caught:
            service.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(caught.exception.code, "DUPLICATE_REQUEST")
        release.set()
        thread.join(5)
        self.assertIn("first", outcome)

    def test_timeout(self):
        with self.assertRaises(ServiceError) as caught:
            run_with_timeout(lambda: time.sleep(1.5), 0.2)
        self.assertEqual(caught.exception.status, 504)

    def test_mock_mode_replays_saved_draft_and_is_labelled(self):
        service, _ = self.service()
        context = self.context_for(service, NEW_COURSE)
        live = FakeProvider([payload(context)])
        service, _ = self.service(live)
        saved = service.generate(GenerateRequest(**NEW_COURSE))
        drafts = Path(self.root) / "drafts"
        drafts.mkdir(exist_ok=True)
        (drafts / "20260101-000000_Advanced_new_course_cdf.json").write_text(json.dumps(saved))
        mock_service, factory = self.service(mock_provider=True)
        result = mock_service.generate(GenerateRequest(**NEW_COURSE))
        self.assertEqual(factory.calls, 0)
        self.assertTrue(result["mock"])
        self.assertEqual(result["provider"]["name"], "mock")
        self.assertIn(MOCK_WARNING, result["warnings"])
        other = dict(NEW_COURSE, title="Completely Different Course")
        with self.assertRaises(ServiceError) as caught:
            mock_service.generate(GenerateRequest(**other))
        self.assertEqual(caught.exception.code, "MOCK_UNAVAILABLE")

    def test_mock_mode_retains_existing_cdf_for_revision(self):
        service, factory = self.service(mock_provider=True)
        result = service.generate(GenerateRequest(mode="revision", course="CCC300", program="BSSE", requirements="queues"))
        self.assertEqual(factory.calls, 0)
        self.assertTrue(all(u["status"] == "retained" for u in result["generated_cdf"]["units"]))
        self.assertEqual(result["generated_cdf"]["clos"][0]["statement"], "Apply shortest path algorithms.")

    def test_validate_manual_draft_without_any_api_call(self):
        service, factory = self.service(error=AssertionError("no provider"))
        manual = {"origin": "manual", "mode": "manual", "clo_only": False, "generated_cdf": {
            "course_information": {"code": "CCC300", "title": "Algorithms", "program": "BSSE", "credit_hours": "3(2,1)", "prerequisites": []},
            "objectives": ["To explain graph algorithms"], "contents": "Graphs.",
            "units": [{"unit": 1, "topics": "Graph Algorithms", "teaching_hours": "30"}],
            "clos": [{"clo_id": "CLO-1", "clo_type": "theory", "statement": "Explain graph algorithms.", "bloom_domain": "Cognitive",
                      "bloom_level": "Understanding", "units": [1], "mapping": [2]},
                     {"clo_id": "CLO-2", "clo_type": "lab", "statement": "Implement graph algorithms.", "bloom_domain": "Psychomotor",
                      "bloom_level": "Mechanism", "units": [1], "mapping": [3]}],
            "assessment": [{"clo_id": "CLO-1", "tools": ["Quizzes"]}, {"clo_id": "CLO-2", "tools": ["Lab Assignments"]}], "references": []}}
        report = service.validate(ValidateRequest(draft=manual))
        self.assertEqual(factory.calls, 0)
        self.assertFalse(report["academically_approved"])
        self.assertEqual(report["counts"]["errors"], 0, [i for i in report["issues"] if i["severity"] == "Error"])
        labels = {p["classification"] for p in report["provenance"]["items"]}
        self.assertEqual(labels, {"faculty_authored"})
        self.assertFalse([i for i in report["issues"] if i["rule_id"] == "PRV-01"])

    def test_refine_existing_draft(self):
        service, _ = self.service()
        context = self.context_for(service, NEW_COURSE)
        first = FakeProvider([payload(context, False)])
        service, _ = self.service(first)
        draft = service.generate(GenerateRequest(**NEW_COURSE))
        self.assertTrue([i for i in draft["academic_validation"]["issues"] if i["rule_id"] == "COV-01"])
        refiner = FakeProvider([payload(context, True)])
        service, _ = self.service(refiner)
        refined = service.refine(RefineRequest(draft=draft, attempts=1))
        self.assertEqual(refiner.calls, 1)
        self.assertEqual(refined["refinement"]["history"][0]["outcome"], "accepted")
        manual = dict(draft, mode="manual", origin="manual")
        with self.assertRaises(ServiceError) as caught:
            service.refine(RefineRequest(draft=manual))
        self.assertEqual(caught.exception.code, "NOT_REFINABLE")

    def test_request_validation(self):
        with self.assertRaises(pydantic.ValidationError):
            GenerateRequest(mode="new_course", program="BSSE", unknown=True)
        with self.assertRaises(pydantic.ValidationError):
            GenerateRequest(mode="revision", program="BSSE", course="not a code")
        with self.assertRaises(pydantic.ValidationError):
            GenerateRequest(mode="new_course", program="BSSE", title="X", credit_hours="three", requirements="a")
        with self.assertRaises(ValueError):
            GenerateRequest(mode="revision", program="BSSE").as_context_request()
        with self.assertRaises(ValueError):
            GenerateRequest(mode="new_course", program="BSSE", title="X", requirements="topics").as_context_request()
        with self.assertRaises(pydantic.ValidationError):
            GenerateRequest(mode="clos", program="BSSE", course="CSE302", refine_attempts=5)


@unittest.skipIf(AIService is None, "pydantic or networkx not installed")
class SettingsTests(unittest.TestCase):
    def test_settings(self):
        with self.assertRaises(SettingsError):
            load_settings({"AI_SERVICE_KEY": "short"})
        with self.assertRaises(SettingsError):
            load_settings({"AI_SERVICE_KEY": KEY, "AI_ENVIRONMENT": "production", "AI_MOCK_PROVIDER": "1"})
        with self.assertRaises(SettingsError):
            load_settings({"AI_SERVICE_KEY": KEY, "AI_RETRIEVAL_MODE": "magic"})
        ok = load_settings({"AI_SERVICE_KEY": KEY, "AI_ENVIRONMENT": "development", "AI_MOCK_PROVIDER": "1", "AI_MAX_REFINE_ATTEMPTS": "1"})
        self.assertTrue(ok.mock_provider and ok.mock_allowed)
        self.assertEqual(ok.max_refine_attempts, 1)


if __name__ == "__main__":
    unittest.main()
