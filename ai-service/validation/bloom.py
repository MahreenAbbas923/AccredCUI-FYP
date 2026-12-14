import re

# Verb lexicon compiled from commonly used revised-Bloom (Anderson & Krathwohl) and psychomotor (Dave / Simpson) verb lists.
# A verb may belong to several levels; the context rules below can widen the accepted levels.
COGNITIVE = {
    "Remembering": "define list recall identify name state recognize label match memorize reproduce select describe",
    "Understanding": "explain describe discuss summarize classify interpret illustrate outline paraphrase exemplify infer identify compare "
                     "distinguish relate report review translate express locate",
    "Applying": "apply use implement execute solve demonstrate compute calculate perform operate employ illustrate practice configure deploy "
                "program build develop construct write prepare modify manipulate show utilize conduct carry",
    "Analyzing": "analyze analyse compare contrast differentiate distinguish examine investigate organize deconstruct attribute categorize "
                 "test debug troubleshoot inspect diagnose break",
    "Evaluating": "evaluate assess critique judge justify validate verify recommend select defend appraise test argue prioritize rate review",
    "Creating": "create design develop construct formulate plan produce compose devise generate propose build architect model integrate "
                "invent synthesize author",
}
PSYCHOMOTOR = {
    "Perception": "detect identify observe recognize distinguish",
    "Set": "prepare position arrange show begin",
    "Guided Response": "imitate follow copy reproduce replicate respond",
    "Imitation": "imitate copy follow replicate repeat reproduce",
    "Mechanism": "assemble configure operate use implement manipulate measure set",
    "Manipulation": "perform execute implement carry operate build complete",
    "Precision": "demonstrate perform implement calibrate complete show execute control",
    "Complex Overt Response": "operate construct demonstrate deploy assemble manipulate",
    "Articulation": "adapt integrate combine construct solve develop coordinate",
    "Adaptation": "adapt modify adjust revise rearrange",
    "Naturalization": "design create invent manage specify automate",
    "Origination": "create design develop compose originate invent construct",
}
AFFECTIVE = {
    "Receiving": "attend acknowledge listen accept",
    "Responding": "participate respond comply discuss contribute",
    "Valuing": "value appreciate justify support commit",
    "Organization": "organize integrate prioritize arrange",
    "Characterization": "act display influence practice demonstrate",
}
DOMAINS = {"Cognitive": COGNITIVE, "Psychomotor": PSYCHOMOTOR, "Affective": AFFECTIVE}
ORDER = list(COGNITIVE)
NON_MEASURABLE = {"understand", "know", "learn", "appreciate", "familiarize", "familiarise", "realize", "comprehend", "grasp", "study", "become"}
# Wording that signals the verb is used at a lower level than its usual one, e.g. "design ... using a given template".
LOWER_LEVEL_CONTEXT = re.compile(r"\b(using (a |an |the )?(given|existing|standard|provided)|following|according to|based on (a |the )?given|from (a |the )?template)\b", re.I)
IRREGULAR = {"analyse": "analyze", "carries": "carry", "carried": "carry"}


def lemma(word):
    word = word.lower().strip(",.;:()")
    if word in IRREGULAR:
        return IRREGULAR[word]
    for suffix, replacement in (("ies", "y"), ("es", ""), ("s", "")):
        if word.endswith(suffix) and len(word) > 4 and word[: -len(suffix)] + replacement in ALL_VERBS:
            return word[: -len(suffix)] + replacement
    return word


ALL_VERBS = {v for domain in DOMAINS.values() for verbs in domain.values() for v in verbs.split()} | NON_MEASURABLE


def levels_for(verb, domain):
    return [level for level, verbs in DOMAINS.get(domain, {}).items() if verb in verbs.split()]


def action_verbs(statement):
    words = re.findall(r"[A-Za-z]+", statement or "")
    if not words:
        return []
    verbs = [lemma(words[0])]
    for index, word in enumerate(words[:-1]):
        if word.lower() in ("and", "or") and lemma(words[index + 1]) in ALL_VERBS:
            verbs.append(lemma(words[index + 1]))
    return verbs


def check_verb(statement, domain, level):
    """Return a dict: verb, possible levels, verdict (match, ambiguous_match, context_match, mismatch, non_measurable, unknown_verb)."""
    verbs = action_verbs(statement)
    if not verbs:
        return {"verb": None, "possible_levels": [], "verdict": "unknown_verb"}
    verb = verbs[0]
    if verb in NON_MEASURABLE:
        return {"verb": verb, "possible_levels": [], "verdict": "non_measurable", "all_verbs": verbs}
    possible = levels_for(verb, domain)
    if not possible:
        other = {d: levels_for(verb, d) for d in DOMAINS if d != domain and levels_for(verb, d)}
        return {"verb": verb, "possible_levels": [], "verdict": "unknown_verb", "other_domains": other, "all_verbs": verbs}
    if level in possible:
        return {"verb": verb, "possible_levels": possible, "verdict": "match" if len(possible) == 1 else "ambiguous_match", "all_verbs": verbs}
    if domain == "Cognitive" and level in ORDER and LOWER_LEVEL_CONTEXT.search(statement or ""):
        lowest = min(ORDER.index(p) for p in possible)
        if ORDER.index(level) < lowest:
            return {"verb": verb, "possible_levels": possible, "verdict": "context_match", "all_verbs": verbs}
    return {"verb": verb, "possible_levels": possible, "verdict": "mismatch", "all_verbs": verbs}


def is_higher_order(domain, level):
    return (domain == "Cognitive" and level in ("Analyzing", "Evaluating", "Creating")) or \
           (domain == "Psychomotor" and level in ("Articulation", "Naturalization", "Adaptation", "Origination", "Complex Overt Response"))
