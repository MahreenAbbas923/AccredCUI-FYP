import hashlib
from pathlib import Path

import pymupdf


def read_document(path):
    path = Path(path)
    data = path.read_bytes()
    with pymupdf.open(stream=data, filetype="pdf") as document:
        pages = [page.get_text("text") for page in document]
        metadata = document.metadata or {}
    return {
        "file": path.name,
        "sha256": hashlib.sha256(data).hexdigest(),
        "pages": len(pages),
        "producer": metadata.get("producer") or None,
        "page_text": pages,
    }
