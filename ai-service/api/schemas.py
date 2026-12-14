"""Request models of the internal API. They validate input before any retrieval or model call."""
import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

CODE = re.compile(r"^[A-Z]{2,4}\d{3}[A-Z]?$")
PROGRAM = re.compile(r"^[A-Z]{2,6}$")
CREDIT = re.compile(r"^\s*\d+\s*\(\s*\d+\s*,\s*\d+\s*\)\s*$")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def _code(value):
    if value is None or value == "":
        return None
    value = value.upper().replace(" ", "")
    if not CODE.match(value):
        raise ValueError("must be a course code such as CSE302")
    return value


def _program(value):
    if value is None or value == "":
        return None
    value = value.upper()
    if not PROGRAM.match(value):
        raise ValueError("must be a program code such as BSSE")
    return value


class TopicRequest(Strict):
    query: str = Field(min_length=3, max_length=1000)
    course: Optional[str] = None
    program: Optional[str] = None
    version: Optional[str] = Field(default=None, max_length=10)
    prerequisites: list[str] = Field(default_factory=list, max_length=10)

    _course = field_validator("course")(classmethod(lambda cls, v: _code(v)))
    _program = field_validator("program")(classmethod(lambda cls, v: _program(v)))
    _prereqs = field_validator("prerequisites")(classmethod(lambda cls, v: [_code(x) for x in v if x]))


class GenerateRequest(Strict):
    mode: Literal["clos", "revision", "new_course"]
    course: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=200)
    program: str
    version: Optional[str] = Field(default=None, max_length=10)
    credit_hours: Optional[str] = None
    prerequisites: list[str] = Field(default_factory=list, max_length=10)
    requirements: str = Field(default="", max_length=2000)
    refine_attempts: int = Field(default=0, ge=0, le=2)
    use_cache: bool = True
    dry_run: bool = False

    _course = field_validator("course")(classmethod(lambda cls, v: _code(v)))
    _program = field_validator("program")(classmethod(lambda cls, v: _program(v)))
    _prereqs = field_validator("prerequisites")(classmethod(lambda cls, v: [_code(x) for x in v if x]))

    @field_validator("credit_hours")
    @classmethod
    def _credit(cls, value):
        if value in (None, ""):
            return None
        if not CREDIT.match(value):
            raise ValueError("must look like 3(2,1)")
        return value.replace(" ", "")

    def as_context_request(self):
        """Translate to the request dictionary of generation.context.build_context."""
        if self.mode in ("clos", "revision") and not self.course:
            raise ValueError("course is required for this mode")
        if self.mode == "new_course":
            if not self.title or not self.requirements.strip():
                raise ValueError("title and desired topics are required for a new course")
            if not self.credit_hours:
                raise ValueError("credit hours are required for a new course")
        query = self.requirements.strip() or None
        return {"course": self.course if self.mode != "new_course" else None, "title": self.title if self.mode == "new_course" else None,
                "query": query, "program": self.program, "version": self.version, "credit_hours": self.credit_hours if self.mode == "new_course" else None,
                "prerequisites": self.prerequisites if self.mode == "new_course" else [], "clo_only": self.mode == "clos"}


class ValidateRequest(Strict):
    draft: dict
    requirements: Optional[str] = Field(default=None, max_length=2000)
    similarity: Literal["auto", "lexical"] = "auto"


class RefineRequest(Strict):
    draft: dict
    requirements: Optional[str] = Field(default=None, max_length=2000)
    attempts: int = Field(default=1, ge=1, le=2)
