import math
import re
from collections import defaultdict

from knowledge.retrieval import tokenize
from .bloom import DOMAINS, check_verb, is_higher_order

# Initial heuristic thresholds. They are NOT calibrated: evaluate them on faculty-reviewed drafts before relying on them.
DEFAULTS = {
    "max_units_per_clo": 4, "max_unit_share": 0.6,
    "alignment_min": {"embeddings": 0.30, "lexical": 0.10},
    "duplicate_min": {"embeddings": 0.88, "lexical": 0.80},
    "repetition_min": {"embeddings": 0.82, "lexical": 0.70},
    "objective_min": {"embeddings": 0.35, "lexical": 0.15},
    "evidence_support_min": {"embeddings": 0.35, "lexical": 0.12},
    "strong_support_min": {"embeddings": 0.60, "lexical": 0.40},
    "requirement_min": {"embeddings": 0.50, "lexical": 1.00},
    "hours_per_theory_credit": 15,
}
ERROR, WARNING, INFO = "Error", "Warning", "Information"
PROVENANCE_LABELS = ("institutional_evidence", "ai_proposal_partially_supported", "ai_proposal_requires_verification", "faculty_authored")
STATUS_NOTE = "Automated validation only. A draft without errors is NOT academically approved; it still requires faculty review."
WRITTEN_TOOLS = re.compile(r"quiz|mid|final|exam|test", re.I)
APPLIED_TOOLS = re.compile(r"assignment|project|lab|presentation|case|report|portfolio", re.I)
LAB_TOOLS = re.compile(r"lab|project|practical", re.I)
REVISION_NOTE = re.compile(r"revision|recap|review of|refresher|foundational", re.I)
GENERIC_REQUIREMENT_WORDS = {"course", "courses", "topic", "topics", "concept", "concepts", "including", "focus", "student", "students", "basic",
                             "advanced", "introduction", "new", "modern", "current"}

RULES = {
    "STR-01": ("structure", "deterministic", "Units are numbered consecutively"),
    "STR-02": ("structure", "deterministic", "CLO identifiers are sequential"),
    "BLM-01": ("bloom", "deterministic", "CLO starts with a measurable action verb"),
    "BLM-02": ("bloom", "deterministic", "Bloom level belongs to the stated domain"),
    "BLM-03": ("bloom", "heuristic", "Action verb is consistent with the assigned Bloom level"),
    "BLM-04": ("bloom", "heuristic", "Course includes higher-order outcomes"),
    "COV-01": ("coverage", "deterministic", "Every teaching unit is covered by at least one CLO"),
    "COV-02": ("coverage", "deterministic", "CLOs map only to existing units"),
    "COV-03": ("coverage", "deterministic", "Every CLO maps to at least one unit"),
    "COV-04": ("coverage", "deterministic", "CLOs are not mapped to an excessive number of units"),
    "COV-05": ("coverage", "heuristic", "CLO statement is semantically aligned with its units"),
    "LAB-01": ("theory_lab", "deterministic", "Lab CLOs exist if and only if the course has lab credit hours"),
    "LAB-02": ("theory_lab", "deterministic", "Theory units are not covered exclusively by lab CLOs"),
    "HRS-01": ("hours", "deterministic", "Credit hours add up (total = theory + lab)"),
    "HRS-02": ("hours", "deterministic", "Unit teaching hours add up to the target contact hours"),
    "HRS-03": ("hours", "deterministic", "Teaching hours are positive"),
    "HRS-04": ("hours", "deterministic", "Teaching hours of existing units are unchanged"),
    "PRE-01": ("prerequisites", "deterministic", "Prerequisites have institutional CDFs"),
    "PRE-02": ("prerequisites", "deterministic", "No circular prerequisite dependency"),
    "PRE-03": ("prerequisites", "deterministic", "Evidence courses do not require knowledge outside the course's foundation"),
    "PRE-04": ("prerequisites", "heuristic", "Units do not unnecessarily repeat prerequisite units"),
    "RED-01": ("redundancy", "heuristic", "No duplicate or overlapping units"),
    "RED-02": ("redundancy", "heuristic", "No duplicate or overlapping CLOs"),
    "OBJ-01": ("objectives", "deterministic", "Course objectives are present"),
    "OBJ-02": ("objectives", "heuristic", "Each objective is reflected in units or CLOs"),
    "ASM-01": ("assessment", "deterministic", "Every CLO has at least one assessment tool"),
    "ASM-02": ("assessment", "deterministic", "Assessment refers only to existing CLOs"),
    "ASM-03": ("assessment", "heuristic", "Assessment tools suit the CLO type and Bloom level"),
    "ASM-04": ("assessment", "deterministic", "Assessment tools follow institutional naming"),
    "GA-01": ("ga_mapping", "deterministic", "Every CLO has a GA/SO mapping without duplicates"),
    "GA-02": ("ga_mapping", "deterministic", "Mapping numbers are used in this program's CDFs"),
    "GA-03": ("ga_mapping", "deterministic", "Mappings of existing CLOs are unchanged"),
    "GA-04": ("ga_mapping", "deterministic", "GA/SO mappings are confirmed by faculty"),
    "REQ-01": ("requirements", "heuristic", "Requested topics are covered"),
    "EVD-01": ("evidence", "deterministic", "Cited evidence IDs exist in the supporting evidence"),
    "EVD-02": ("evidence", "deterministic", "References appear in the evidence they cite"),
    "EVD-03": ("evidence", "heuristic", "Cited evidence supports the item that cites it"),
    "EVD-04": ("evidence", "deterministic", "Evidence items carry source documents and pages"),
    "PRV-01": ("provenance", "heuristic", "AI proposals without institutional evidence are flagged for verification"),
}


def words(text):
    return {w[:-1] if w.endswith("s") and len(w) > 3 else w for w in tokenize(text or "") if not w.isdigit()}


class Similarity:
    def __init__(self, embed=None):
        self.embed, self.cache = embed, {}
        self.method = "embeddings" if embed else "lexical"

    def prepare(self, texts):
        missing = sorted({t for t in texts if t and t not in self.cache})
        if self.embed and missing:
            for text, vector in zip(missing, self.embed(missing)):
                self.cache[text] = [float(v) for v in vector]

    def __call__(self, a, b):
        if not a or not b:
            return 0.0
        if self.embed:
            self.prepare([a, b])
            va, vb = self.cache[a], self.cache[b]
            norm = math.sqrt(sum(x * x for x in va)) * math.sqrt(sum(x * x for x in vb)) or 1.0
            return max(0.0, sum(x * y for x, y in zip(va, vb)) / norm)
        wa, wb = words(a), words(b)
        return len(wa & wb) / min(len(wa), len(wb)) if wa and wb else 0.0


class Report:
    def __init__(self, settings, method):
        self.settings, self.method = settings, method
        self.issues, self.ran = [], set()

    def threshold(self, name):
        value = self.settings[name]
        return value[self.method] if isinstance(value, dict) else value

    def run(self, rule_id):
        self.ran.add(rule_id)

    def add(self, rule_id, severity, target, message, suggestion, evidence=None, confirm=False, score=None):
        category, kind, _ = RULES[rule_id]
        self.ran.add(rule_id)
        issue = {"rule_id": rule_id, "category": category, "kind": kind, "severity": severity, "target": target, "message": message,
                 "suggestion": suggestion, "evidence": evidence or [], "faculty_confirmation_required": confirm}
        if score is not None:
            issue["heuristic_score"] = {"value": round(score, 3), "method": self.method,
                                        "note": "similarity estimate, not a measured accuracy"}
        self.issues.append(issue)


def target(kind, ident):
    return {"type": kind, "id": ident}


def unit_text(unit):
    return unit.get("topics") or ""


def check_structure(cdf, units, clos, r):
    for rule in ("STR-01", "STR-02"):
        r.run(rule)
    numbers = [u["unit"] for u in units]
    if units and numbers != list(range(1, len(units) + 1)):
        r.add("STR-01", ERROR, target("units", numbers), f"Units are numbered {numbers}.", "Renumber units consecutively from 1.")
    ids = [c["clo_id"] for c in clos]
    if ids != [f"CLO-{n}" for n in range(1, len(ids) + 1)]:
        r.add("STR-02", ERROR, target("clos", ids), f"CLO identifiers are {ids}.", "Number CLOs CLO-1, CLO-2, ... without gaps.")


def check_bloom(clos, r):
    for rule in ("BLM-01", "BLM-02", "BLM-03", "BLM-04"):
        r.run(rule)
    for clo in clos:
        domain, level = clo.get("bloom_domain"), clo.get("bloom_level")
        if level not in DOMAINS.get(domain, {}):
            r.add("BLM-02", ERROR, target("clo", clo["clo_id"]), f"'{level}' is not a {domain} level.",
                  f"Choose one of: {', '.join(DOMAINS.get(domain, {}))}.")
            continue
        verdict = check_verb(clo["statement"], domain, level)
        verb = verdict["verb"]
        if verdict["verdict"] == "non_measurable":
            r.add("BLM-01", ERROR, target("clo", clo["clo_id"]), f"'{verb}' is not observable or measurable.",
                  "Start the CLO with a measurable action verb that matches its level.")
        elif verdict["verdict"] == "mismatch":
            r.add("BLM-03", WARNING, target("clo", clo["clo_id"]),
                  f"The verb '{verb}' is usually classified as {', '.join(verdict['possible_levels'])}, but the CLO is labelled {level}.",
                  f"Either relabel the CLO as {verdict['possible_levels'][-1]} or rewrite it with a {level}-level verb, "
                  "unless the context clearly limits it (for example 'using a given template').", confirm=True)
        elif verdict["verdict"] == "unknown_verb":
            extra = f" It appears under {verdict['other_domains']}." if verdict.get("other_domains") else ""
            r.add("BLM-03", INFO, target("clo", clo["clo_id"]), f"'{verb}' is not in the {domain} verb list, so its level cannot be checked.{extra}",
                  "Confirm the verb and level, or use a listed verb.", confirm=True)
        elif verdict["verdict"] == "context_match":
            r.add("BLM-03", INFO, target("clo", clo["clo_id"]),
                  f"'{verb}' is normally {', '.join(verdict['possible_levels'])}; the wording suggests a lower level ({level}).",
                  "Confirm that the limiting context is intended.", confirm=True)
    theory = [c for c in clos if c.get("clo_type") == "theory"]
    if theory and not any(is_higher_order(c.get("bloom_domain"), c.get("bloom_level")) for c in theory):
        r.add("BLM-04", INFO, target("clos", [c["clo_id"] for c in theory]), "No theory CLO is at Analyzing level or above.",
              "Consider at least one higher-order outcome if appropriate for the course level.")


def check_coverage(units, clos, r, sim):
    for rule in ("COV-01", "COV-02", "COV-03", "COV-04", "COV-05"):
        r.run(rule)
    numbers = {u["unit"] for u in units}
    covering = defaultdict(list)
    for clo in clos:
        mapped = clo.get("units") or []
        if not mapped:
            r.add("COV-03", ERROR, target("clo", clo["clo_id"]), "The CLO is not mapped to any unit.", "Map the CLO to the units it assesses.")
        invalid = sorted(set(mapped) - numbers)
        if invalid:
            r.add("COV-02", ERROR, target("clo", clo["clo_id"]), f"Mapped to unit(s) {invalid}, which do not exist.", "Remove or correct the unit numbers.")
        for number in mapped:
            covering[number].append(clo)
        if units and len(set(mapped) & numbers) > max(r.threshold("max_units_per_clo"), math.ceil(r.threshold("max_unit_share") * len(units))):
            r.add("COV-04", WARNING, target("clo", clo["clo_id"]), f"Mapped to {len(set(mapped) & numbers)} of {len(units)} units.",
                  "Map the CLO to the units it actually assesses, or split it into more specific CLOs.")
        texts = [unit_text(u) for u in units if u["unit"] in mapped]
        if texts and clo.get("clo_type") == "theory":
            score = max(sim(clo["statement"], t) for t in texts)
            if score < r.threshold("alignment_min"):
                r.add("COV-05", WARNING, target("clo", clo["clo_id"]), f"The CLO statement shares little meaning with its mapped units {sorted(mapped)}.",
                      "Check that the CLO reflects the content of the mapped units.", score=score)
    for unit in units:
        if not covering.get(unit["unit"]):
            r.add("COV-01", ERROR, target("unit", unit["unit"]), f"Unit {unit['unit']} ({unit_text(unit)[:80]}) is not covered by any CLO.",
                  "Map an existing CLO to this unit or add a CLO that assesses it.")
    return covering


def check_theory_lab(units, clos, hours, covering, r):
    for rule in ("LAB-01", "LAB-02"):
        r.run(rule)
    lab_credit = (hours or {}).get("lab")
    labs = [c for c in clos if c.get("clo_type") == "lab"]
    if lab_credit and not labs:
        r.add("LAB-01", ERROR, target("clos", []), f"The course has {lab_credit} lab credit hour(s) but no lab CLO.", "Add lab CLOs for the lab component.")
    if lab_credit == 0 and labs:
        r.add("LAB-01", ERROR, target("clos", [c["clo_id"] for c in labs]), "Lab CLOs exist but the course has no lab credit hours.",
              "Remove the lab CLOs or correct the credit hours.", confirm=True)
    for unit in units:
        clos_here = covering.get(unit["unit"], [])
        if clos_here and all(c.get("clo_type") == "lab" for c in clos_here):
            r.add("LAB-02", WARNING, target("unit", unit["unit"]),
                  f"Theory unit {unit['unit']} ({unit_text(unit)[:70]}) is covered only by lab CLO(s) {[c['clo_id'] for c in clos_here]}.",
                  "Map a theory CLO to this unit so its theory content is assessed, or confirm that it is lab-only content.", confirm=True)


def check_hours(units, info, original, r, clo_only):
    for rule in ("HRS-01", "HRS-02", "HRS-03", "HRS-04"):
        r.run(rule)
    hours = info.get("credit_hours") or {}
    if hours.get("total") is not None and hours.get("theory") is not None and hours["theory"] + (hours.get("lab") or 0) != hours["total"]:
        r.add("HRS-01", ERROR, target("course", "credit_hours"), f"Credit hours {hours.get('raw')} do not add up.", "Correct the credit-hour split.")
    if clo_only:
        return
    for unit in units:
        if not unit.get("teaching_hours") or unit["teaching_hours"] <= 0:
            r.add("HRS-03", ERROR, target("unit", unit["unit"]), "Teaching hours are missing or not positive.", "Give the unit its teaching hours.")
    total = sum(u.get("teaching_hours") or 0 for u in units)
    target_hours = info.get("target_contact_hours")
    if target_hours is None and hours.get("theory") is not None:
        target_hours = r.threshold("hours_per_theory_credit") * hours["theory"]
    if target_hours is not None and abs(total - target_hours) > 0.01:
        r.add("HRS-02", ERROR, target("units", "teaching_hours"), f"Unit hours add up to {total:g}; the target is {target_hours:g}.",
              f"Adjust unit hours to total {target_hours:g} ({r.threshold('hours_per_theory_credit')} hours per theory credit hour in the dataset).")
    if original:
        old = {u["unit"]: u for u in (original.get("units") or {}).get("items", [])}
        for unit in units:
            before = old.get(unit["unit"])
            if before and before.get("teaching_hours") is not None and abs((unit.get("teaching_hours") or 0) - before["teaching_hours"]) > 0.01:
                label = " although it is marked retained" if unit.get("status") == "retained" else ""
                r.add("HRS-04", WARNING, target("unit", unit["unit"]),
                      f"Unit {unit['unit']} teaching hours changed from {before['teaching_hours']:g} to {unit['teaching_hours']:g}{label}.",
                      "Keep the original hours or record the reason; reallocating hours needs faculty approval.",
                      evidence=[{"original_unit": before.get("topic"), "original_hours": before["teaching_hours"]}], confirm=True)


def check_prerequisites(result, units, resources, r, sim):
    for rule in ("PRE-01", "PRE-02", "PRE-03", "PRE-04"):
        r.run(rule)
    info = result["generated_cdf"]["course_information"]
    foundation = set(resources.get("foundation") or [p["code"] for p in info.get("prerequisites", [])])
    for item in info.get("prerequisites", []):
        if not item.get("in_dataset"):
            r.add("PRE-01", WARNING, target("prerequisite", item["code"]), f"Prerequisite {item['code']} has no CDF in the dataset.",
                  "Confirm the prerequisite and its content manually.", confirm=True)
    course = info.get("code")
    for cycle in resources.get("cycles", []):
        if course in cycle or foundation & set(cycle):
            r.add("PRE-02", ERROR, target("prerequisites", cycle), f"Circular prerequisite dependency: {' -> '.join(cycle)}.",
                  "Break the cycle in the curriculum's prerequisite records.")
    requirements = resources.get("course_prerequisites", {})
    for unit in units:
        for source in unit.get("_sources", []):
            needed = set(requirements.get(source, [])) - foundation - {course}
            if source not in foundation and source != course and needed:
                r.add("PRE-03", WARNING, target("unit", unit["unit"]),
                      f"Unit {unit['unit']} draws on {source}, which requires {', '.join(sorted(needed))}; that is outside this course's prerequisites.",
                      "Add the missing prerequisite, include the background material, or reduce the unit's depth.", confirm=True)
    for unit in units:
        best = max(((sim(unit_text(unit), p["text"]), p) for p in resources.get("prerequisite_units", [])), default=(0.0, None), key=lambda x: x[0])
        if best[1] and best[0] >= r.threshold("repetition_min") and not REVISION_NOTE.search(unit.get("change_note") or "") and unit.get("status") != "retained":
            p = best[1]
            r.add("PRE-04", WARNING, target("unit", unit["unit"]),
                  f"Unit {unit['unit']} closely repeats {p['course']} unit {p['unit']} ({p['text'][:70]}).",
                  "Remove the repetition or mark it explicitly as a brief foundational revision.",
                  evidence=[{"course": p["course"], "document_id": p["document_id"], "pages": p["pages"]}], score=best[0])


def check_redundancy(units, clos, r, sim):
    for rule in ("RED-01", "RED-02"):
        r.run(rule)
    for i, a in enumerate(units):
        for b in units[i + 1:]:
            score = sim(unit_text(a), unit_text(b))
            if score >= r.threshold("duplicate_min"):
                r.add("RED-01", WARNING, target("units", [a["unit"], b["unit"]]), f"Units {a['unit']} and {b['unit']} overlap strongly.",
                      "Merge the units or differentiate their content.", score=score)
    for i, a in enumerate(clos):
        for b in clos[i + 1:]:
            score = sim(a["statement"], b["statement"])
            if score >= r.threshold("duplicate_min"):
                r.add("RED-02", WARNING, target("clos", [a["clo_id"], b["clo_id"]]), f"{a['clo_id']} and {b['clo_id']} overlap strongly.",
                      "Merge the CLOs or differentiate them by content or level.", score=score)


def check_objectives(cdf, units, clos, r, sim, revision):
    for rule in ("OBJ-01", "OBJ-02"):
        r.run(rule)
    objectives = cdf.get("objectives")
    if objectives is None:
        return
    if not objectives:
        r.add("OBJ-01", INFO if revision else WARNING, target("objectives", []),
              "No course objectives." + (" The source CDF template may not include them." if revision else ""), "Add course objectives.")
        return
    texts = [unit_text(u) for u in units] + [c["statement"] for c in clos]
    for index, objective in enumerate(objectives, start=1):
        score = max((sim(objective, t) for t in texts), default=0.0)
        if score < r.threshold("objective_min"):
            r.add("OBJ-02", WARNING, target("objective", index), f"Objective {index} is weakly reflected in the units and CLOs: '{objective[:90]}'.",
                  "Add content or an outcome for this objective, or revise the objective.", score=score)


def check_assessment(clos, assessment, conventions, r):
    for rule in ("ASM-01", "ASM-02", "ASM-03", "ASM-04"):
        r.run(rule)
    ids = {c["clo_id"] for c in clos}
    tools = defaultdict(list)
    for item in assessment:
        if item["clo_id"] not in ids:
            r.add("ASM-02", ERROR, target("assessment", item["clo_id"]), f"Assessment refers to {item['clo_id']}, which does not exist.",
                  "Remove the entry or correct the CLO identifier.")
        tools[item["clo_id"]] += item.get("tools") or []
    known = {t.lower() for t in conventions.get("assessment_tools", [])}
    for clo in clos:
        used = tools.get(clo["clo_id"], [])
        if not used:
            r.add("ASM-01", ERROR, target("clo", clo["clo_id"]), "The CLO has no assessment tool.", "Assign at least one assessment tool.")
            continue
        higher = is_higher_order(clo.get("bloom_domain"), clo.get("bloom_level")) or clo.get("bloom_level") == "Creating"
        if clo.get("clo_type") == "lab" and not any(LAB_TOOLS.search(t) for t in used):
            r.add("ASM-03", WARNING, target("clo", clo["clo_id"]), f"Lab CLO assessed only by {used}.", "Add a lab task, lab exam or project.")
        elif higher and not any(APPLIED_TOOLS.search(t) for t in used):
            r.add("ASM-03", WARNING, target("clo", clo["clo_id"]), f"{clo['bloom_level']}-level CLO assessed only by {used}.",
                  "Add an assignment, project or similar task where students produce or evaluate work.")
        elif clo.get("bloom_domain") == "Psychomotor" and all(WRITTEN_TOOLS.search(t) for t in used):
            r.add("ASM-03", WARNING, target("clo", clo["clo_id"]), "Psychomotor CLO assessed only by written tests.", "Add a practical assessment.")
        unknown = [t for t in used if known and t.lower() not in known]
        if unknown:
            r.add("ASM-04", INFO, target("clo", clo["clo_id"]), f"Tool name(s) {unknown} are not used in the program's CDFs.",
                  f"Use institutional tool names where possible: {', '.join(conventions.get('assessment_tools', [])[:6])}.")


def check_ga(clos, conventions, original, mapping_type, r):
    for rule in ("GA-01", "GA-02", "GA-03", "GA-04"):
        r.run(rule)
    allowed = set(conventions.get("allowed_mapping_numbers") or [])
    previous = {}
    if original:
        old = original.get("clos") or {}
        previous = {c["id"]: (c.get("mapping") or {}).get("list", []) for c in old.get("theory", []) + old.get("lab", [])}
    for clo in clos:
        mapping = clo.get("mapping") or []
        if not mapping:
            r.add("GA-01", ERROR, target("clo", clo["clo_id"]), f"No {mapping_type} mapping.", f"Propose {mapping_type} numbers for faculty confirmation.")
        elif len(set(mapping)) != len(mapping):
            r.add("GA-01", ERROR, target("clo", clo["clo_id"]), f"Duplicate mapping numbers {mapping}.", "Remove duplicates.")
        outside = sorted(set(mapping) - allowed) if allowed else []
        if outside:
            r.add("GA-02", WARNING, target("clo", clo["clo_id"]), f"{mapping_type} number(s) {outside} are not used in this program's CDFs.",
                  "Check the number against the program's official list.", confirm=True)
        if clo["clo_id"] in previous and sorted(previous[clo["clo_id"]]) != sorted(mapping) and clo.get("status") in ("retained", "revised"):
            r.add("GA-03", WARNING, target("clo", clo["clo_id"]), f"Mapping changed from {previous[clo['clo_id']]} to {mapping}.",
                  "Keep the approved mapping or confirm the change with faculty.", confirm=True)
    if clos:
        r.add("GA-04", WARNING, target("clos", [c["clo_id"] for c in clos]),
              f"{mapping_type} definitions are not in the dataset, so no mapping can be verified automatically; all mappings are proposals.",
              f"Faculty must confirm every CLO-to-{mapping_type} mapping against the official definitions.", confirm=True)


def requirement_concepts(text):
    parts = [p.strip() for p in re.split(r"[,;\n]|\band\b", text or "") if p.strip()]
    if len(parts) <= 1:
        parts = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9+#.\-]*", text or "")]
    return [p for p in dict.fromkeys(parts) if p.lower() not in GENERIC_REQUIREMENT_WORDS and len(p) > 2 and words(p)]


def check_requirements(result, units, clos, cdf, requirements, r, sim):
    r.run("REQ-01")
    if not requirements:
        return
    texts = [unit_text(u) for u in units] + [c["statement"] for c in clos] + list(cdf.get("objectives") or []) + [cdf.get("contents") or ""]
    texts += [a.get("topic", "") for a in result.get("proposed_additions", [])]
    draft_words = set().union(*(words(t) for t in texts)) if texts else set()
    excluded = result.get("excluded_recommendations", [])
    candidates = result.get("candidate_topics") or []
    for concept in requirement_concepts(requirements):
        concept_words = words(concept)
        if concept_words and concept_words <= draft_words:
            continue
        score = max((sim(concept, t) for t in texts if t), default=0.0) if sim.method == "embeddings" else 0.0
        if sim.method == "embeddings" and score >= r.threshold("requirement_min"):
            continue
        reason = next((f"topic ranking excluded '{e['topic']}' ({e['reason']})" for e in excluded if concept_words & words(e["topic"])), None)
        if not reason:
            offered = [c for c in candidates if concept_words & words(c["topic"])]
            reason = (f"it was offered to the model as candidate {offered[0].get('evidence_id')} ('{offered[0]['topic']}') but not used" if offered else
                      "no explanation is recorded; the model did not include it and the draft does not store the candidate list")
        r.add("REQ-01", WARNING, target("requirement", concept), f"Requested topic '{concept}' is not covered by the draft: {reason}.",
              f"Add '{concept}' as a unit topic or CLO, or record why it is out of scope.",
              score=score if sim.method == "embeddings" else None, confirm=True)


def check_evidence(result, units, clos, additions, references, r, sim):
    for rule in ("EVD-01", "EVD-02", "EVD-03", "EVD-04", "PRV-01"):
        r.run(rule)
    evidence = {e["id"]: e for e in result.get("supporting_evidence", [])}
    for item in evidence.values():
        if not item.get("sources") or not all(s.get("document_id") and s.get("pages") for s in item["sources"]):
            r.add("EVD-04", WARNING, target("evidence", item["id"]), "Evidence item lacks a source document or page reference.",
                  "Check the source of this evidence manually.")
    provenance = []

    manual = result.get("origin") == "manual"

    def classify(kind, ident, text, ids, status, extra=None, faculty=False):
        faculty = faculty or manual
        valid = [i for i in ids if i in evidence]
        for bad in sorted(set(ids) - set(valid)):
            r.add("EVD-01", ERROR, target(kind, ident), f"Cites evidence {bad}, which is not in the supporting evidence.",
                  "Remove the citation or cite a supplied evidence item.")
        scores = {i: sim(text, evidence[i]["text"]) for i in valid}
        weak = [i for i, s in scores.items() if s < r.threshold("evidence_support_min")]
        best = max(scores.values(), default=0.0)
        existing = any(evidence[i]["kind"] == "existing_course" for i in valid)
        if status in ("retained",) or (status == "revised" and existing):
            label = "institutional_evidence"
        elif valid and best >= r.threshold("strong_support_min"):
            label = "institutional_evidence"
        elif valid and best >= r.threshold("evidence_support_min"):
            label = "ai_proposal_partially_supported"
        elif faculty:
            label = "faculty_authored"
        else:
            label = "ai_proposal_requires_verification"
        if weak and status not in ("retained",):
            r.add("EVD-03", WARNING, target(kind, ident), f"Cited evidence {weak} shares little content with the {kind}.",
                  "Cite evidence that supports this item, or mark it as a new proposal.", evidence=[{"id": i, "score": round(scores[i], 3)} for i in weak],
                  score=min(scores[i] for i in weak))
        if label == "ai_proposal_requires_verification":
            r.add("PRV-01", INFO, target(kind, ident), f"'{text[:80]}' is an AI proposal without supporting institutional evidence.",
                  "Verify its academic relevance and level before adopting it; it is not rejected automatically.", confirm=True)
        sources = [s for i in valid for s in evidence[i]["sources"]]
        provenance.append({"type": kind, "id": ident, "classification": label, "evidence_ids": valid,
                           "best_support": round(best, 3) if valid else None, "sources": sources, **(extra or {})})

    for unit in units:
        classify("unit", unit["unit"], unit_text(unit), unit.get("evidence_ids") or [], unit.get("status"), faculty=bool(unit.get("faculty_edited")))
    for clo in clos:
        classify("clo", clo["clo_id"], clo["statement"], clo.get("evidence_ids") or [], clo.get("status"), faculty=bool(clo.get("faculty_edited")))
    for addition in additions:
        classify("addition", addition["topic"], f"{addition['topic']}. {addition.get('justification', '')}", addition.get("evidence_ids") or [], "added",
                 faculty=bool(addition.get("faculty_edited")))
    for reference in references:
        source = evidence.get(reference.get("evidence_id"))
        if not source:
            r.add("EVD-01", ERROR, target("reference", reference["citation"][:60]), f"Reference cites unknown evidence {reference.get('evidence_id')}.",
                  "Remove the reference or cite the evidence that lists it.")
            continue
        key = re.sub(r"[^a-z0-9]", "", reference["citation"].lower())[:30]
        found = key and key in re.sub(r"[^a-z0-9]", "", source["text"].lower())
        if not found:
            truncated = source["text"].rstrip().endswith("...")
            r.add("EVD-02", INFO if truncated else ERROR, target("reference", reference["citation"][:60]),
                  f"The reference is not found in evidence {source['id']}" + (" (the stored evidence text is truncated, so this cannot be confirmed)." if truncated else "."),
                  "Use the reference exactly as it appears in the institutional CDF, or remove it.", confirm=truncated)
    return provenance


def summarize(r):
    counts = {"checks_run": len(r.ran), "passed": 0, "failed": 0, "warnings": 0, "information_only": 0}
    checks = []
    for rule_id in sorted(r.ran):
        severities = {i["severity"] for i in r.issues if i["rule_id"] == rule_id}
        outcome = "failed" if ERROR in severities else "warning" if WARNING in severities else "information" if INFO in severities else "passed"
        counts[{"failed": "failed", "warning": "warnings", "information": "information_only", "passed": "passed"}[outcome]] += 1
        category, kind, description = RULES[rule_id]
        checks.append({"rule_id": rule_id, "category": category, "kind": kind, "description": description, "outcome": outcome})
    return counts, checks


def validate_draft(result, resources=None, settings=None, embed=None):
    from .draft import normalize_draft
    result = normalize_draft(result)
    resources = resources or {}
    settings = {**DEFAULTS, **(settings or {})}
    sim = Similarity(embed)
    r = Report(settings, sim.method)
    cdf = result["generated_cdf"]
    info = cdf["course_information"]
    clo_only = result.get("clo_only", False)
    units = [dict(u) for u in (cdf.get("units_used_for_mapping") if clo_only else cdf.get("units")) or []]
    evidence = {e["id"]: e for e in result.get("supporting_evidence", [])}
    for unit in units:
        unit["_sources"] = sorted({s.get("course_code") for i in unit.get("evidence_ids") or [] if i in evidence for s in evidence[i]["sources"]} - {None})
    clos = cdf.get("clos", [])
    if sim.embed:
        sim.prepare([unit_text(u) for u in units] + [c["statement"] for c in clos] + list(cdf.get("objectives") or []) +
                    [e["text"] for e in evidence.values()] + [p["text"] for p in resources.get("prerequisite_units", [])])
    original = resources.get("original_record")
    check_structure(cdf, units, clos, r)
    check_bloom(clos, r)
    covering = check_coverage(units, clos, r, sim)
    check_theory_lab(units, clos, info.get("credit_hours"), covering, r)
    check_hours(units, info, original, r, clo_only)
    check_prerequisites(result, units, resources, r, sim)
    check_redundancy(units, clos, r, sim)
    if not clo_only:
        check_objectives(cdf, units, clos, r, sim, result.get("mode") == "revision")
    check_assessment(clos, cdf.get("assessment", []), resources.get("conventions", {}), r)
    check_ga(clos, resources.get("conventions", {}), original, info.get("mapping_type") or "GA", r)
    requirements = resources.get("requirements") or (result.get("request") or {}).get("query")
    check_requirements(result, units, clos, cdf, requirements, r, sim)
    provenance = check_evidence(result, units if not clo_only else [], clos, result.get("proposed_additions", []), cdf.get("references", []), r, sim)
    counts, checks = summarize(r)
    errors = sum(1 for i in r.issues if i["severity"] == ERROR)
    warnings = sum(1 for i in r.issues if i["severity"] == WARNING)
    order = {ERROR: 0, WARNING: 1, INFO: 2}
    return {
        "status": "errors_found" if errors else "warnings_found" if warnings else "no_issues_found",
        "academically_approved": False, "note": STATUS_NOTE, "draft_status": result.get("status"),
        "similarity_method": sim.method, "requirements_checked": requirements,
        "counts": dict(counts, issues=len(r.issues), errors=errors, warning_issues=warnings,
                       information_issues=len(r.issues) - errors - warnings,
                       faculty_confirmation_required=sum(1 for i in r.issues if i["faculty_confirmation_required"])),
        "issues": sorted(r.issues, key=lambda i: (order[i["severity"]], i["rule_id"])),
        "checks": checks,
        "provenance": {"items": provenance, "summary": {label: sum(1 for p in provenance if p["classification"] == label)
                                                        for label in PROVENANCE_LABELS}},
        "thresholds": {k: v for k, v in settings.items()},
        "threshold_note": "Heuristic thresholds are initial values that require empirical evaluation; heuristic scores are similarity estimates, not accuracy.",
    }
