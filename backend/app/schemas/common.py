from __future__ import annotations

from typing import Annotated
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.models.enums import Classification

Sha256 = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        pattern=r"^[0-9a-f]{64}$",
    ),
]
def _validate_opaque_ref(value: str) -> str:
    lowered = value.lower()
    if (
        "\\" in value
        or value.startswith("/")
        or ".." in value.split("/")
        or lowered.startswith(("http://", "https://", "file://"))
        or (len(value) >= 3 and value[1:3] in {":/", ":\\"})
    ):
        raise ValueError("must be an opaque object reference, not a local path or URL")
    return value


OpaqueRef = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=1024),
    AfterValidator(_validate_opaque_ref),
]


class ReadModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")


class SourceLocator(BaseModel):
    """Structured location metadata; deliberately excludes source text."""

    model_config = ConfigDict(extra="forbid")

    meeting_id: UUID | None = None
    candidate_id: UUID | None = None
    segment_id: UUID | None = None
    start_ms: int | None = Field(default=None, ge=0)
    end_ms: int | None = Field(default=None, ge=0)
    page: int | None = Field(default=None, ge=1)
    char_start: int | None = Field(default=None, ge=0)
    char_end: int | None = Field(default=None, ge=0)
    section: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        pattern=r"^[A-Za-z0-9_.:-]+$",
    )

    @model_validator(mode="after")
    def validate_ranges(self) -> SourceLocator:
        if (
            self.start_ms is not None
            and self.end_ms is not None
            and self.end_ms < self.start_ms
        ):
            raise ValueError("end_ms must not be earlier than start_ms")
        if (
            self.char_start is not None
            and self.char_end is not None
            and self.char_end < self.char_start
        ):
            raise ValueError("char_end must not be earlier than char_start")
        return self


class SourceCitation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: UUID | None = None
    source_type: str = Field(min_length=1, max_length=64)
    meeting_id: UUID | None = None
    chunk_id: UUID | None = None
    locator: SourceLocator = Field(default_factory=SourceLocator)
    source_content_hash: Sha256
    classification: Classification
