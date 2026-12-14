from pathlib import Path

from ingestion.dataset import read_json
from knowledge.graph import course_node, detect_issues, prerequisites
from knowledge.topics import course_units


def original_record(processed_dir, result):
    info = result["generated_cdf"]["course_information"]
    if result.get("mode") != "revision":
        return None
    from generation.context import choose_document, relations_of
    try:
        document = choose_document(relations_of(processed_dir), info["code"], info.get("program"), info.get("based_on_cdf_version"))
    except (KeyError, ValueError):
        return None
    return read_json(Path(processed_dir) / "documents" / f"{document['document_id']}.json")


def load_resources(processed_dir, result, graph=None, requirements=None):
    from generation.context import dataset_conventions
    info = result["generated_cdf"]["course_information"]
    program = info.get("program")
    resources = {"original_record": original_record(processed_dir, result), "conventions": dataset_conventions(processed_dir, program),
                 "requirements": requirements}
    if graph is None:
        return resources
    direct = [p["code"] for p in info.get("prerequisites", [])]
    foundation, units = set(direct), []
    starts = [info["code"]] if course_node(info["code"]) in graph else direct
    for code in [c for c in starts if course_node(c) in graph]:
        foundation |= {p["code"] or p["raw"] for p in prerequisites(graph, code, True, program)}
    for code in direct:
        if course_node(code) in graph:
            units += [dict(u, course=code) for u in course_units(graph, code, program)]
    issues = detect_issues(graph)
    course_requirements = {}
    for node, data in graph.nodes(data=True):
        if data.get("type") == "course" and data.get("in_dataset") and data.get("code"):
            course_requirements[data["code"]] = sorted({p["code"] or p["raw"] for p in prerequisites(graph, data["code"], True, program)})
    resources.update(foundation=sorted(foundation), prerequisite_units=units, cycles=issues["cycles"], course_prerequisites=course_requirements)
    return resources
