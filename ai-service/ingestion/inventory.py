import hashlib
import re
from collections import defaultdict
from pathlib import Path

from .normalize import COURSE_CODE, file_version


def build_inventory(root):
    root = Path(root)
    files = sorted(path for path in root.rglob("*") if path.is_file())
    entries = []
    for path in files:
        match = COURSE_CODE.search(path.name)
        entries.append({
            "path": str(path.relative_to(root)),
            "program": path.parent.name,
            "extension": path.suffix.lower(),
            "course_code": f"{match.group(1)}{match.group(2)}" if match else None,
            "version": file_version(path.name),
            "document_kind": "syllabus" if re.search(r"syllabus", path.name, re.IGNORECASE) else "cdf",
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "bytes": path.stat().st_size,
        })
    by_hash = defaultdict(list)
    for entry in entries:
        by_hash[entry["sha256"]].append(entry["path"])
    by_course = defaultdict(set)
    for entry in entries:
        by_course[entry["course_code"]].add(entry["sha256"])
    return {
        "files": len(entries),
        "unique_documents": len(by_hash),
        "programs": sorted({entry["program"] for entry in entries}),
        "non_pdf": [entry["path"] for entry in entries if entry["extension"] != ".pdf"],
        "without_version": [entry["path"] for entry in entries if not entry["version"]],
        "courses_with_differing_copies": sorted(code for code, hashes in by_course.items() if len(hashes) > 1),
        "duplicate_groups": [paths for paths in by_hash.values() if len(paths) > 1],
        "entries": entries,
    }
