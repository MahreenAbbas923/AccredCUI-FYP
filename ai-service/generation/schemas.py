from typing import Literal, Optional

from pydantic import BaseModel, Field

DRAFT_STATUS = "DRAFT - requires academic review"
Status = Literal["retained", "revised", "added"]


class UnitDraft(BaseModel):
    unit: int = Field(description="Unit number, starting at 1")
    topics: str = Field(description="Unit topics in CDF style, e.g. 'Software Quality: Overview; Challenges'")
    teaching_hours: float = Field(description="Teaching (contact) hours for the unit")
    status: Status
    change_note: str = Field(description="Why the unit was revised or added; empty when retained unchanged")
    evidence_ids: list[str] = Field(description="Evidence IDs (E1, E2, ...) supporting the unit")


class CLODraft(BaseModel):
    clo_id: str = Field(description="CLO-1, CLO-2, ...")
    clo_type: Literal["theory", "lab"]
    statement: str = Field(description="Measurable outcome starting with an action verb")
    bloom_domain: Literal["Cognitive", "Psychomotor", "Affective"]
    bloom_level: str
    units: list[int] = Field(description="Unit numbers the CLO covers")
    mapping: list[int] = Field(description="GA/SO numbers from the allowed list only")
    status: Status
    evidence_ids: list[str]


class AssessmentDraft(BaseModel):
    clo_id: str
    tools: list[str] = Field(description="Assessment tools from the listed dataset conventions")


class ReferenceDraft(BaseModel):
    citation: str = Field(description="Reference copied from the evidence, not invented")
    kind: Literal["textbook", "reference"]
    evidence_id: str = Field(description="Evidence ID that contains this reference")


class AdditionDraft(BaseModel):
    topic: str
    justification: str
    evidence_ids: list[str]


class CDFDraft(BaseModel):
    title: str
    objectives: list[str]
    contents: str = Field(description="Catalogue description / course contents paragraph")
    units: list[UnitDraft]
    clos: list[CLODraft]
    assessment: list[AssessmentDraft]
    references: list[ReferenceDraft]
    proposed_additions: list[AdditionDraft]
    prerequisite_considerations: list[str]
    warnings: list[str]


class CLODraftSet(BaseModel):
    clos: list[CLODraft]
    assessment: list[AssessmentDraft]
    prerequisite_considerations: list[str]
    warnings: list[str]


class SourceRef(BaseModel):
    course_code: Optional[str] = None
    document_id: str
    cdf_version: Optional[str] = None
    pages: list[int]
    programs: list[str]
    files: list[str]
    chunk_id: Optional[str] = None


class EvidenceItem(BaseModel):
    id: str
    kind: Literal["existing_course", "recommended_topic", "foundational_revision", "prerequisite_unit", "reference_evidence"]
    section: str
    text: str
    sources: list[SourceRef]


class Validation(BaseModel):
    passed: bool
    problems: list[str]


class GenerationResult(BaseModel):
    status: str = DRAFT_STATUS
    mode: Literal["new_course", "revision"]
    clo_only: bool
    course_code: str
    generated_cdf: dict
    supporting_evidence: list[EvidenceItem]
    retained_content: list[dict]
    proposed_additions: list[dict]
    excluded_recommendations: list[dict]
    prerequisite_considerations: list[str]
    warnings: list[str]
    unresolved: list[str]
    needs_faculty_confirmation: list[str]
    validation: Validation
    provider: dict
    usage: dict
    latency_ms: Optional[int]
    cached: bool
    generated_at: str
    request: Optional[dict] = None
    candidate_topics: Optional[list[dict]] = None
