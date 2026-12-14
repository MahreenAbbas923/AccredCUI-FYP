"""Development/test-only provider that replays saved drafts instead of calling Gemini.

It never invents academic content: it replays a draft that Gemini produced earlier for the same course or title, or, for revision
and CLO modes, returns the existing institutional CDF unchanged (every item marked retained). Anything else is refused.
"""
import json
from pathlib import Path

from generation.generator import draft_payload
from generation.providers import ProviderError, ProviderResult

MOCK_WARNING = "MOCK RESPONSE (development/test only): replayed content, not a new Gemini generation."


class MockUnavailable(ProviderError):
    kind = "mock_unavailable"


def saved_drafts(folder):
    for path in sorted(Path(folder).glob("*_cdf.json"), reverse=True) + sorted(Path(folder).glob("*_clos.json"), reverse=True):
        try:
            yield json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue


def matching_draft(folder, context):
    for draft in saved_drafts(folder):
        if draft.get("dry_run") or bool(draft.get("clo_only")) != context["clo_only"] or draft.get("mode") != context["mode"]:
            continue
        info = draft["generated_cdf"]["course_information"]
        same = info.get("code") == context["course"] if context["course"] else (info.get("title") or "").lower() == (context["title"] or "").lower()
        if same and info.get("program") == context["program"]:
            return draft
    return None


def existing_payload(context):
    record = context.get("record")
    if not record:
        return None
    clos = []
    for clo in record["clos"].get("theory", []) + record["clos"].get("lab", []):
        bloom = clo.get("bloom") or {}
        clos.append({"clo_id": clo["id"], "clo_type": clo.get("type", "theory"), "statement": clo["statement"],
                     "bloom_domain": bloom.get("domain") or "Cognitive", "bloom_level": bloom.get("level") or "Understanding",
                     "units": (clo.get("units") or {}).get("list", []), "mapping": (clo.get("mapping") or {}).get("list", []),
                     "status": "retained", "evidence_ids": []})
    tools = {}
    for tool in record.get("assessment", {}).get("tools", []):
        for clo_id, value in tool.get("by_clo", {}).items():
            if value:
                tools.setdefault(clo_id, []).append(tool["tool"])
    payload = {"clos": clos, "assessment": [{"clo_id": c["clo_id"], "tools": tools.get(c["clo_id"], [])} for c in clos],
               "prerequisite_considerations": [], "warnings": [MOCK_WARNING]}
    if not context["clo_only"]:
        payload.update(title=record["course"]["title"], objectives=record.get("objectives") or [], contents=record.get("contents") or "",
                       units=[{"unit": u["unit"], "topics": u["topic"], "teaching_hours": u.get("teaching_hours") or 0, "status": "retained",
                               "change_note": "unchanged", "evidence_ids": []} for u in record["units"]["items"]],
                       references=[], proposed_additions=[])
    return payload


class MockProvider:
    name = "mock"
    model = "mock-replay"
    thinking_budget = None

    def __init__(self, context, drafts_dir):
        self.context = context
        self.drafts_dir = drafts_dir
        self.calls = 0

    def describe(self):
        return {"provider": self.name, "model": self.model}

    def generate(self, system, prompt, schema, max_output_tokens, temperature):
        self.calls += 1
        draft = matching_draft(self.drafts_dir, self.context)
        payload = draft_payload(draft) if draft else existing_payload(self.context)
        if payload is None:
            raise MockUnavailable("mock mode has no saved draft for this request; generate it once with Gemini or turn mock mode off")
        payload["warnings"] = list(payload.get("warnings") or []) + ([MOCK_WARNING] if MOCK_WARNING not in (payload.get("warnings") or []) else [])
        if "evidence_ids" in json.dumps(payload):
            known = {e["id"] for e in self.context["evidence"]}
            for item in payload.get("units", []) + payload.get("clos", []) + payload.get("proposed_additions", []):
                item["evidence_ids"] = [i for i in item.get("evidence_ids") or [] if i in known]
            payload["references"] = [r for r in payload.get("references", []) if r.get("evidence_id") in known]
        return ProviderResult(text=json.dumps(payload), provider=self.name, model=self.model, usage={}, latency_ms=0, attempts=1)
