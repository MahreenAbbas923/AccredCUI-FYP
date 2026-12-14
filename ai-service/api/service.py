"""Framework-independent handlers of the internal AI API. The FastAPI app (api/app.py) only adapts HTTP to these functions.

All generation, retrieval, ranking and validation logic lives in the existing modules; this file only wires them together.
"""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from pathlib import Path

from generation import generator
from generation.context import build_context, choose_document, relations_of
from generation.providers import (ConfigurationError, GeminiProvider, InvalidResponseError, ProviderError, ProviderTimeoutError,
                                  ProviderUnavailableError, QuotaExceededError, RateLimitError, settings_from_env)
from ingestion.dataset import read_json
from knowledge import topics as knowledge_topics
from validation.draft import normalize_draft
from validation.engine import validate_draft
from validation.resources import load_resources

from .mock import MockProvider, MockUnavailable
from .runtime import DuplicateRequest

EXECUTOR = ThreadPoolExecutor(max_workers=4, thread_name_prefix="ai-request")
EVIDENCE_KEYS = ("id", "kind", "section", "text", "sources")


class ServiceError(Exception):
    def __init__(self, status, code, message, retry_after=None):
        super().__init__(message)
        self.status, self.code, self.message, self.retry_after = status, code, message, retry_after

    def body(self):
        body = {"error": {"code": self.code, "message": self.message}}
        if self.retry_after:
            body["error"]["retry_after_seconds"] = self.retry_after
        return body


PROVIDER_ERRORS = [
    (QuotaExceededError, 429, "QUOTA_EXHAUSTED", "The Gemini free-tier quota is exhausted. Try again after the quota resets, or edit and validate the draft manually."),
    (RateLimitError, 429, "RATE_LIMITED", "Gemini is limiting requests right now (429). Wait about a minute and try again."),
    (ProviderTimeoutError, 504, "PROVIDER_TIMEOUT", "Gemini did not answer in time. Try again later."),
    (ProviderUnavailableError, 503, "PROVIDER_UNAVAILABLE", "Gemini is temporarily unavailable (503). Try again in a few minutes."),
    (ConfigurationError, 503, "PROVIDER_NOT_CONFIGURED", "The AI provider is not configured on the AI service."),
    (InvalidResponseError, 502, "INVALID_MODEL_RESPONSE", "Gemini returned an incomplete or invalid response. Try again."),
    (MockUnavailable, 409, "MOCK_UNAVAILABLE", "Mock mode has no saved draft for this request. Generate it once with Gemini or turn mock mode off."),
    (ProviderError, 502, "PROVIDER_ERROR", "The AI provider returned an error."),
]


def provider_error(error):
    for kind, status, code, message in PROVIDER_ERRORS:
        if isinstance(error, kind):
            return ServiceError(status, code, message, getattr(error, "delay", None) if status == 429 else None)
    return ServiceError(502, "PROVIDER_ERROR", "The AI provider returned an error.")


def run_with_timeout(function, seconds):
    future = EXECUTOR.submit(function)
    try:
        return future.result(timeout=seconds)
    except FutureTimeout:
        raise ServiceError(504, "TIMEOUT", f"The request did not finish within {int(seconds)} seconds. Try again later.")


def request_key(name, payload):
    return name + ":" + hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


def compact_topic(entry):
    b = entry.get("breakdown", {})
    compatibility = b.get("prerequisite_compatibility", {})
    redundancy = b.get("redundancy", {})
    return {"topic": entry["topic"], "kind": entry.get("kind"), "classification": entry.get("classification"), "score": entry.get("score"),
            "relevance": b.get("relevance", {}).get("value"),
            "prerequisite_compatibility": {"value": compatibility.get("value"), "course": compatibility.get("course"), "reason": compatibility.get("reason")},
            "coverage": {"value": b.get("curriculum_coverage", {}).get("value"), "new_aspects": b.get("curriculum_coverage", {}).get("new_aspects", [])},
            "redundancy": {"value": redundancy.get("value"), "most_similar": redundancy.get("most_similar_selected"),
                           "prerequisite_overlap": redundancy.get("prerequisite_overlap")},
            "flags": entry.get("flags", []), "sources": entry.get("sources", [])}


def explanation(context):
    return knowledge_topics.to_native({
        "retrieval_query": context["query"], "requirements": context.get("requirements"),
        "retrieved_evidence": [{k: e[k] for k in EVIDENCE_KEYS} for e in context["evidence"]],
        "topics": {"included": [compact_topic(t) for t in context["included_topics"]],
                   "excluded": context["excluded_recommendations"]},
        "prerequisites": context["prerequisites"], "foundation": context["foundation"], "conventions": context["conventions"],
        "unresolved": context["unresolved"],
        "score_note": "Scores are heuristic ranking values (relevance, prerequisite compatibility, coverage, redundancy). They are not academic accuracy or confidence.",
    })


def present_record(record, document):
    """An institutional CDF record in the same shape as a generated CDF, for display and comparison."""
    course, clos = record["course"], record.get("clos") or {}
    tools = {}
    for tool in (record.get("assessment") or {}).get("tools", []):
        for clo_id, value in (tool.get("by_clo") or {}).items():
            if value:
                tools.setdefault(clo_id, []).append(tool["tool"])
    books = record.get("books") or {}
    units = [{"unit": u["unit"], "topics": u["topic"], "teaching_hours": u.get("teaching_hours"), "status": "retained", "page": u.get("page")}
             for u in (record.get("units") or {}).get("items", [])]
    return {
        "course_information": {"code": course.get("code"), "title": course.get("title"), "program": None, "based_on_cdf_version": document.get("cdf_version"),
                               "credit_hours": course.get("credit_hours"), "mapping_type": clos.get("mapping_type") or "GA",
                               "prerequisites": [{"code": p.get("code"), "title": p.get("title"), "in_dataset": True}
                                                 for p in (course.get("prerequisites") or {}).get("courses", [])],
                               "total_contact_hours": (record.get("units") or {}).get("total_contact_hours") or sum(u["teaching_hours"] or 0 for u in units)},
        "objectives": record.get("objectives") or [], "contents": record.get("contents") or "", "units": units,
        "clos": [{"clo_id": c["id"], "clo_type": c.get("type", "theory"), "statement": c["statement"],
                  "bloom_domain": (c.get("bloom") or {}).get("domain"), "bloom_level": (c.get("bloom") or {}).get("level"),
                  "units": (c.get("units") or {}).get("list", []), "mapping": (c.get("mapping") or {}).get("list", []), "status": "retained", "page": c.get("page")}
                 for c in clos.get("theory", []) + clos.get("lab", [])],
        "assessment": [{"clo_id": c, "tools": tools.get(c, [])} for c in (record.get("assessment") or {}).get("clos", [])],
        "references": [{"citation": b, "kind": "textbook"} for b in books.get("textbooks", [])] +
                      [{"citation": b, "kind": "reference"} for b in books.get("references", []) + books.get("unlabelled", [])],
    }


class AIService:
    def __init__(self, runtime, provider_factory=None):
        self.runtime = runtime
        self.settings = runtime.settings
        self.provider_factory = provider_factory or (lambda: GeminiProvider.from_env())

    # ---- status -------------------------------------------------------------------------------------------------------------
    def health(self):
        return {"status": "ok"}

    def readiness(self):
        runtime = self.runtime
        gemini = settings_from_env()
        return {
            "ready": runtime.ready, "environment": self.settings.environment,
            "load_error": runtime.load_error,
            "retrieval": {"source": self.settings.retrieval_source, "mode": self.settings.retrieval_mode,
                          "chunks": len(runtime.corpus["chunks"]) if runtime.corpus else 0, "embedding_model_loaded": runtime.model is not None},
            "graph": {"nodes": runtime.graph.number_of_nodes() if runtime.graph is not None else 0},
            "provider": {"mock": self.settings.mock_provider, "configured": bool(gemini.get("GEMINI_API_KEY") and gemini.get("GEMINI_MODEL")),
                         "model": "mock-replay" if self.settings.mock_provider else gemini.get("GEMINI_MODEL")},
        }

    def require_ready(self):
        if not self.runtime.ready:
            raise ServiceError(503, "NOT_READY", "The AI service is still loading or failed to load its knowledge base.")

    # ---- institutional CDFs -------------------------------------------------------------------------------------------------
    def list_cdfs(self, program=None, course=None):
        documents = relations_of(self.settings.processed_dir)["documents"]
        program = (program or "").upper() or None
        course = (course or "").upper().replace(" ", "") or None
        items = [{"document_id": d["document_id"], "course_code": d["course_code"], "course_title": d.get("course_title"), "cdf_version": d.get("cdf_version"),
                  "programs": d["programs"], "extraction_status": d.get("extraction_status")}
                 for d in documents if (not program or program in d["programs"]) and (not course or d["course_code"] == course)]
        return {"items": sorted(items, key=lambda d: (d["course_code"], str(d["cdf_version"])))}

    def get_cdf(self, document_id):
        documents = {d["document_id"]: d for d in relations_of(self.settings.processed_dir)["documents"]}
        document = documents.get(document_id)
        path = Path(self.settings.processed_dir) / "documents" / f"{document_id}.json"
        if not document or not path.exists():
            raise ServiceError(404, "CDF_NOT_FOUND", "No institutional CDF with this identifier.")
        record = read_json(path)
        return {"document": {k: document.get(k) for k in ("document_id", "course_code", "course_title", "cdf_version", "programs", "extraction_status")},
                "cdf": present_record(record, document), "issues": record.get("issues", [])}

    def find_cdf(self, course, program, version=None):
        try:
            document = choose_document(relations_of(self.settings.processed_dir), course, program, version)
        except KeyError as error:
            raise ServiceError(404, "CDF_NOT_FOUND", str(error).strip("'\""))
        except ValueError as error:
            raise ServiceError(409, "CDF_AMBIGUOUS", str(error))
        return self.get_cdf(document["document_id"])

    # ---- topics -------------------------------------------------------------------------------------------------------------
    def topics(self, request):
        self.require_ready()
        runtime = self.runtime

        def work():
            with runtime.retrieval_options() as options:
                try:
                    return knowledge_topics.to_native(knowledge_topics.rank_topics(
                        runtime.graph, request.query, runtime.corpus, request.course, request.prerequisites, request.program, request.version,
                        None, runtime.embed_texts(), **options))
                except KeyError as error:
                    raise ServiceError(404, "NOT_FOUND", str(error).strip("'\""))
                except ValueError as error:
                    raise ServiceError(400, "INVALID_REQUEST", str(error))
        return run_with_timeout(work, self.settings.request_timeout_seconds)

    # ---- generation ---------------------------------------------------------------------------------------------------------
    def build_context(self, context_request):
        runtime = self.runtime
        with runtime.retrieval_options() as options:
            try:
                return build_context(self.settings.processed_dir, runtime.corpus, runtime.graph, context_request, options, runtime.embed_texts())
            except KeyError as error:
                raise ServiceError(404, "NOT_FOUND", str(error).strip("'\""))
            except ValueError as error:
                raise ServiceError(400, "INVALID_REQUEST", str(error))

    def provider_for(self, context):
        if self.settings.mock_provider and self.settings.mock_allowed:
            return MockProvider(context, Path(self.settings.processed_dir) / "drafts")
        try:
            return self.provider_factory()
        except ProviderError as error:
            raise provider_error(error)

    def validator(self, requirements=None):
        graph, processed = self.runtime.graph, self.settings.processed_dir
        embed = self.runtime.embed_texts()
        return lambda draft: validate_draft(draft, load_resources(processed, draft, graph, requirements), embed=embed)

    def cache_dir(self):
        return Path(self.settings.processed_dir) / "generation_cache"

    def generate(self, request):
        self.require_ready()
        try:
            context_request = request.as_context_request()
        except ValueError as error:
            raise ServiceError(400, "INVALID_REQUEST", str(error))
        key = request_key("generate", request.model_dump())

        def work():
            context = self.build_context(context_request)
            if request.dry_run:
                return knowledge_topics.to_native(dict(generator.generate(context, dry_run=True), explanation=explanation(context)))
            if not context["evidence"]:
                raise ServiceError(422, "NO_EVIDENCE", "No institutional evidence was found for this request; nothing was sent to the model.")
            provider = self.provider_for(context)
            if not self.runtime.generation_lock.acquire(timeout=2):
                raise ServiceError(409, "BUSY", "Another AI generation is running. Try again when it finishes.")
            try:
                result = generator.generate(context, provider, cache_dir=self.cache_dir() if request.use_cache else None, validator=self.validator(context_request["query"]),
                                            refine_attempts=min(request.refine_attempts, self.settings.max_refine_attempts))
            except ProviderError as error:
                raise provider_error(error)
            except generator.GenerationError as error:
                raise ServiceError(422, "GENERATION_REJECTED", str(error))
            finally:
                self.runtime.generation_lock.release()
            result["explanation"] = explanation(context)
            result["mock"] = provider.name == "mock"
            return knowledge_topics.to_native(result)

        try:
            with self.runtime.claim(key):
                return run_with_timeout(work, self.settings.request_timeout_seconds)
        except DuplicateRequest:
            raise ServiceError(409, "DUPLICATE_REQUEST", "This request is already being processed.")

    # ---- validation and refinement ------------------------------------------------------------------------------------------
    def validate(self, request):
        self.require_ready()
        draft = normalize_draft(request.draft)
        embed = self.runtime.embed_texts() if request.similarity == "auto" else None

        def work():
            resources = load_resources(self.settings.processed_dir, draft, self.runtime.graph, request.requirements)
            return knowledge_topics.to_native(validate_draft(draft, resources, embed=embed))
        try:
            return run_with_timeout(work, self.settings.request_timeout_seconds)
        except (KeyError, TypeError, ValueError) as error:
            raise ServiceError(400, "INVALID_DRAFT", f"The draft could not be validated: {type(error).__name__}")

    def context_request_for(self, draft, requirements):
        stored = draft.get("request") or {}
        info = draft["generated_cdf"]["course_information"]
        mode = draft.get("mode")
        if mode not in ("revision", "new_course"):
            raise ServiceError(400, "NOT_REFINABLE", "Only AI-generated drafts can be refined with AI.")
        query = requirements if requirements is not None else stored.get("query")
        return {"course": info.get("code") if mode == "revision" else None, "title": info.get("title") if mode == "new_course" else None,
                "query": query or None, "program": info.get("program") or stored.get("program"), "version": info.get("based_on_cdf_version"),
                "credit_hours": (info.get("credit_hours") or {}).get("raw") if mode == "new_course" else None,
                "prerequisites": [p["code"] for p in info.get("prerequisites", [])] if mode == "new_course" else [],
                "clo_only": bool(draft.get("clo_only"))}

    def refine(self, request):
        self.require_ready()
        draft = normalize_draft(request.draft)
        context_request = self.context_request_for(draft, request.requirements)
        key = request_key("refine", {"draft": request.draft, "requirements": request.requirements})

        def work():
            context = self.build_context(context_request)
            provider = self.provider_for(context)
            if not self.runtime.generation_lock.acquire(timeout=2):
                raise ServiceError(409, "BUSY", "Another AI generation is running. Try again when it finishes.")
            try:
                result = generator.refine(context, draft, provider, self.validator(context_request["query"]),
                                          min(request.attempts, self.settings.max_refine_attempts), cache_dir=self.cache_dir())
            except ProviderError as error:
                raise provider_error(error)
            finally:
                self.runtime.generation_lock.release()
            result["explanation"] = explanation(context)
            result["mock"] = provider.name == "mock"
            return knowledge_topics.to_native(result)

        try:
            with self.runtime.claim(key):
                return run_with_timeout(work, self.settings.request_timeout_seconds)
        except DuplicateRequest:
            raise ServiceError(409, "DUPLICATE_REQUEST", "This request is already being processed.")
