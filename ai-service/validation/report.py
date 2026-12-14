def format_report(report):
    c = report["counts"]
    lines = [f"ACADEMIC VALIDATION: {report['status'].replace('_', ' ')} | academically approved: no",
             f"checks {c['checks_run']}: passed {c['passed']}, failed {c['failed']}, with warnings {c['warnings']}, information only {c['information_only']}",
             f"issues {c['issues']}: errors {c['errors']}, warnings {c['warning_issues']}, information {c['information_issues']}; "
             f"faculty confirmation needed for {c['faculty_confirmation_required']}",
             f"similarity: {report.get('similarity_source') or report['similarity_method']} | requirements checked: {report.get('requirements_checked') or 'none'}",
             report["note"]]
    for issue in report["issues"]:
        t = issue["target"]
        score = f" [heuristic score {issue['heuristic_score']['value']}]" if issue.get("heuristic_score") else ""
        confirm = " [faculty confirmation]" if issue["faculty_confirmation_required"] else ""
        lines.append(f"\n{issue['severity'].upper():11} {issue['rule_id']} ({issue['category']}, {issue['kind']}) {t['type']} {t['id']}{score}{confirm}")
        lines.append(f"  {issue['message']}")
        lines.append(f"  suggestion: {issue['suggestion']}")
    summary = report["provenance"]["summary"]
    lines.append(f"\nProvenance: institutional evidence {summary['institutional_evidence']}, partly supported AI proposals "
                 f"{summary['ai_proposal_partially_supported']}, AI proposals requiring verification {summary['ai_proposal_requires_verification']}, "
                 f"faculty-authored {summary.get('faculty_authored', 0)}")
    lines.append(report["threshold_note"])
    return "\n".join(lines)
