"""Normalisation of drafts from any source (Gemini, faculty edits, manual entry) before validation."""
import copy

from generation.schemas import DRAFT_STATUS
from ingestion.normalize import credit_hours as parse_credit_hours

UNIT_STATUSES = ("retained", "revised", "added")


def _list(value):
    return list(value) if isinstance(value, (list, tuple)) else []


def _ints(value):
    out = []
    for item in _list(value):
        try:
            out.append(int(item))
        except (TypeError, ValueError):
            continue
    return out


def _number(value):
    try:
        return float(value) if value is not None and value != "" else None
    except (TypeError, ValueError):
        return None


def _text(value):
    return value.strip() if isinstance(value, str) else ""


def credit_hours(value):
    if isinstance(value, dict) and value.get("total") is not None:
        return value
    raw = value.get("raw") if isinstance(value, dict) else value
    return parse_credit_hours(raw) if raw else {"raw": None, "total": None, "theory": None, "lab": None}


def normalize_draft(result):
    """Return a copy of a draft with every field the validation engine reads present and typed."""
    draft = copy.deepcopy(result or {})
    cdf = draft.setdefault("generated_cdf", {})
    info = cdf.setdefault("course_information", {})
    info["credit_hours"] = credit_hours(info.get("credit_hours"))
    info["prerequisites"] = [{"code": _text(p.get("code")), "title": p.get("title"), "in_dataset": bool(p.get("in_dataset"))}
                             for p in _list(info.get("prerequisites")) if isinstance(p, dict) and _text(p.get("code"))]
    info.setdefault("mapping_type", "GA")
    clo_only = bool(draft.get("clo_only"))
    unit_key = "units_used_for_mapping" if clo_only else "units"
    units = []
    for unit in _list(cdf.get(unit_key)):
        if not isinstance(unit, dict):
            continue
        units.append(dict(unit, unit=int(unit.get("unit") or len(units) + 1), topics=_text(unit.get("topics")),
                          teaching_hours=_number(unit.get("teaching_hours")),
                          status=unit.get("status") if unit.get("status") in UNIT_STATUSES else "added",
                          evidence_ids=_list(unit.get("evidence_ids"))))
    cdf[unit_key] = units
    cdf["clos"] = [dict(c, clo_id=_text(c.get("clo_id")), statement=_text(c.get("statement")),
                        clo_type=c.get("clo_type") if c.get("clo_type") in ("theory", "lab") else "theory",
                        units=_ints(c.get("units")), mapping=_ints(c.get("mapping")),
                        status=c.get("status") if c.get("status") in UNIT_STATUSES else "added", evidence_ids=_list(c.get("evidence_ids")))
                   for c in _list(cdf.get("clos")) if isinstance(c, dict)]
    cdf["assessment"] = [{"clo_id": _text(a.get("clo_id")), "tools": [t for t in _list(a.get("tools")) if _text(t)]}
                         for a in _list(cdf.get("assessment")) if isinstance(a, dict)]
    if not clo_only:
        cdf["objectives"] = [o for o in (_text(x) for x in _list(cdf.get("objectives"))) if o]
        cdf["contents"] = _text(cdf.get("contents"))
        cdf["references"] = [dict(r, citation=_text(r.get("citation"))) for r in _list(cdf.get("references")) if isinstance(r, dict) and _text(r.get("citation"))]
        if info.get("total_contact_hours") is None:
            info["total_contact_hours"] = sum(u["teaching_hours"] or 0 for u in units)
    draft["proposed_additions"] = [dict(a, topic=_text(a.get("topic")), evidence_ids=_list(a.get("evidence_ids")))
                                   for a in _list(draft.get("proposed_additions")) if isinstance(a, dict) and _text(a.get("topic"))]
    for key in ("supporting_evidence", "excluded_recommendations", "prerequisite_considerations", "warnings"):
        draft[key] = _list(draft.get(key))
    draft.setdefault("mode", "manual" if draft.get("origin") == "manual" else "new_course")
    draft["status"] = DRAFT_STATUS
    return draft
