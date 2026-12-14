import re

BLOOM_COGNITIVE = {
    "remembering": "Remembering", "remember": "Remembering", "knowledge": "Remembering",
    "understanding": "Understanding", "understand": "Understanding", "comprehension": "Understanding",
    "applying": "Applying", "apply": "Applying", "application": "Applying",
    "analyzing": "Analyzing", "analysing": "Analyzing", "analyze": "Analyzing", "analyse": "Analyzing", "analysis": "Analyzing",
    "evaluating": "Evaluating", "evaluate": "Evaluating", "evaluation": "Evaluating",
    "creating": "Creating", "create": "Creating", "creation": "Creating", "synthesis": "Creating",
}
BLOOM_OTHER_DOMAINS = {
    "imitation": "Psychomotor", "manipulation": "Psychomotor", "precision": "Psychomotor",
    "articulation": "Psychomotor", "naturalization": "Psychomotor", "naturalisation": "Psychomotor",
    "perception": "Psychomotor", "set": "Psychomotor", "guided response": "Psychomotor", "mechanism": "Psychomotor",
    "complex overt response": "Psychomotor", "adaptation": "Psychomotor", "origination": "Psychomotor",
    "receiving": "Affective", "responding": "Affective", "valuing": "Affective",
    "organization": "Affective", "organisation": "Affective", "characterization": "Affective",
}
STANDARD_COGNITIVE_LEVELS = set(BLOOM_COGNITIVE.values())
COURSE_CODE = re.compile(r"\b([A-Z]{3})\s*[-_]?\s*(\d{3})\b")


def clean(text):
    return re.sub(r"\s+", " ", text or "").strip()


def empty_value(text):
    return clean(text) in {"", "-", "–", "—", "N/A", "n/a", "None", "none", "Nil", "nil"}


def course_code(raw):
    match = COURSE_CODE.search((raw or "").upper())
    return f"{match.group(1)}{match.group(2)}" if match else None


def number_list(text):
    return [int(value) for value in re.findall(r"\d+", text or "")]


def hours_value(text):
    value = clean(text)
    return float(value) if re.fullmatch(r"\d+(\.\d+)?", value) and "." in value else int(value) if value.isdigit() else None


def unit_list(text):
    units = []
    for start, end in re.findall(r"(\d+)\s*(?:[-–]\s*(\d+))?", text or ""):
        first, last = int(start), int(end or start)
        units.extend(range(first, last + 1) if last >= first else [first])
    return sorted(set(units))


def bloom_level(raw):
    key = clean(raw).lower()
    if key in BLOOM_COGNITIVE:
        level = BLOOM_COGNITIVE[key]
        return {"raw": clean(raw), "domain": "Cognitive", "level": level, "standard_term": clean(raw) in STANDARD_COGNITIVE_LEVELS}
    if key in BLOOM_OTHER_DOMAINS:
        return {"raw": clean(raw), "domain": BLOOM_OTHER_DOMAINS[key], "level": clean(raw).title(), "standard_term": True}
    return {"raw": clean(raw) or None, "domain": None, "level": None, "standard_term": False}


def credit_hours(raw):
    match = re.match(r"^\s*(\d+)\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)", raw or "")
    if not match:
        return {"raw": clean(raw) or None, "total": None, "theory": None, "lab": None}
    total, theory, lab = (int(value) for value in match.groups())
    return {"raw": clean(raw), "total": total, "theory": theory, "lab": lab}


def prerequisites(raw):
    text = clean(raw)
    if empty_value(text):
        return {"raw": text or None, "courses": []}
    matches = list(COURSE_CODE.finditer(text))
    courses = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        title = clean(re.sub(r"^[\s\-–:]+|[\s,;&]+(and)?\s*$", "", text[match.end():end]))
        courses.append({"code": f"{match.group(1)}{match.group(2)}", "raw_code": match.group(0), "title": title or None})
    return {"raw": text, "courses": courses}


def file_version(file_name):
    match = re.search(r"(?:ver|v|_)\s*(\d+(?:\.\d+)?)\.pdf$", file_name, re.IGNORECASE)
    return match.group(1) if match else None
