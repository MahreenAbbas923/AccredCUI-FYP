import re

KINDS = {"cdf": "Standard course description form", "syllabus": "Course syllabus with week-wise plan", "fyp_form": "Final Year Project form"}


def classify_document(page_text, course_title=None):
    text = " ".join(page_text)
    if re.search(r"\bcourse syllabus\b", text, re.IGNORECASE) or re.search(r"\bweek\s*wise plan\b", text, re.IGNORECASE):
        return "syllabus", "contains 'Course Syllabus' / week-wise plan"
    title = course_title or ""
    if not title:
        match = re.search(r"Course\s*Title\s*:\s*(.+)", text)
        title = match.group(1) if match else ""
    if re.search(r"final\s+year\s+project", title, re.IGNORECASE):
        return "fyp_form", "course title is a Final Year Project"
    if re.search(r"course description form", text, re.IGNORECASE):
        return "cdf", "contains 'Course Description Form'"
    return "unknown", "no recognised document heading"
