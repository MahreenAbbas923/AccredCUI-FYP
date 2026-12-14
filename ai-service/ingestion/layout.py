import re

from .normalize import clean

SECTION_PATTERNS = [
    ("course_information", r"^course information\b"),
    ("objectives", r"^(course|catalogue) objectives?\b"),
    ("contents", r"^course contents?\b|^catalogue description\b"),
    ("units", r"^unit\s*-?\s*wise\b"),
    ("units_header", r"^unit\s+topics?\b"),
    ("clo_mapping", r"^mapping of clos?\b"),
    ("lab_clos", r"^clo.?s?\s+for\s+lab\b|^lab\s+clos?\b"),
    ("assessment", r"^c?lo\s+assessment\b"),
    ("books", r"^text\s*(and|&)\s*reference"),
]
HEADING_MAX_LENGTH = 60


def region_text(page, bbox, pad=1.0):
    x0, top, x1, bottom = bbox
    box = (max(x0 - pad, page.bbox[0]), max(top - pad, page.bbox[1]), min(x1 + pad, page.bbox[2]), min(bottom + pad, page.bbox[3]))
    if box[2] <= box[0] or box[3] <= box[1]:
        return ""
    return page.within_bbox(box).extract_text() or ""


def page_cells(page):
    cells = []
    for table in page.find_tables():
        for bbox in table.cells:
            cells.append({"bbox": tuple(bbox), "text": clean(region_text(page, bbox))})
    return cells


def load_pages(pdf):
    pages = []
    for number, page in enumerate(pdf.pages, start=1):
        cells = page_cells(page)
        content = (
            (min(c["bbox"][0] for c in cells), min(c["bbox"][1] for c in cells), max(c["bbox"][2] for c in cells), max(c["bbox"][3] for c in cells))
            if cells
            else page.bbox
        )
        pages.append({"number": number, "page": page, "cells": cells, "content": content})
    return pages


def heading_lines(page):
    lines = []
    for line in page["page"].extract_text_lines(strip=True):
        text = clean(line["text"])
        if not text or len(text) > HEADING_MAX_LENGTH:
            continue
        for name, pattern in SECTION_PATTERNS:
            if re.search(pattern, text, re.IGNORECASE):
                lines.append({"name": name, "page": page["number"], "top": line["top"], "bottom": line["bottom"], "text": text})
                break
    return lines


def find_sections(pages):
    headings = sorted((line for page in pages for line in heading_lines(page)), key=lambda item: (item["page"], item["top"]))
    has_units_heading = any(h["name"] == "units" for h in headings)
    unique = []
    for heading in headings:
        if heading["name"] == "units_header":
            if has_units_heading:
                continue
            heading = {**heading, "name": "units", "bottom": heading["top"] - 1}
        if not any(h["name"] == heading["name"] for h in unique):
            unique.append(heading)

    sections = {}
    for index, heading in enumerate(unique):
        following = unique[index + 1] if index + 1 < len(unique) else None
        regions = []
        last_page = following["page"] if following else pages[-1]["number"]
        for page in pages:
            number = page["number"]
            if number < heading["page"] or number > last_page:
                continue
            top = heading["bottom"] if number == heading["page"] else page["content"][1]
            bottom = following["top"] if following and number == following["page"] else page["content"][3]
            if bottom - top > 1:
                regions.append({"page": number, "top": round(top, 1), "bottom": round(bottom, 1)})
        sections[heading["name"]] = {"heading": heading["text"], "regions": regions}
    return sections


def region_cells(pages, region, include_wrappers=False):
    page = pages[region["page"] - 1]
    width = page["content"][2] - page["content"][0]
    return [
        cell for cell in page["cells"]
        if region["top"] - 0.5 <= (cell["bbox"][1] + cell["bbox"][3]) / 2 <= region["bottom"] + 0.5 and cell["text"]
        and (include_wrappers or cell["bbox"][2] - cell["bbox"][0] < 0.9 * width or cell["bbox"][3] - cell["bbox"][1] < 25)
    ]


def section_text(pages, section):
    parts = []
    for region in section["regions"]:
        page = pages[region["page"] - 1]
        x0, _, x1, _ = page["content"]
        parts.append(region_text(page["page"], (x0, region["top"], x1, region["bottom"]), pad=0))
    return "\n".join(part for part in parts if part)


def column_ranges(header_cells, left, right):
    ordered = sorted(header_cells, key=lambda item: item[1]["bbox"][0])
    ranges = {}
    for index, (name, cell) in enumerate(ordered):
        start = left if index == 0 else (ordered[index - 1][1]["bbox"][2] + cell["bbox"][0]) / 2
        end = right if index == len(ordered) - 1 else (cell["bbox"][2] + ordered[index + 1][1]["bbox"][0]) / 2
        ranges[name] = (start, end)
    return ranges


def cell_center_x(cell):
    return (cell["bbox"][0] + cell["bbox"][2]) / 2
