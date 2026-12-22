from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    Classification,
    RelationshipReviewStatus,
    RelationshipType,
)
from app.schemas.common import ReadModel, Sha256


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip()
    return normalized or None


class RelationshipEvidenceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    meeting_id: UUID
    candidate_id: UUID
    segment_id: UUID
    source_content_hash: Sha256


class RelationshipEvidenceRead(ReadModel):
    id: UUID
    relationship_id: UUID
    meeting_id: UUID
    candidate_id: UUID
    segment_id: UUID
    source_content_hash: Sha256
    created_at: datetime

    @field_validator("created_at")
    @classmethod
    def restore_timezone(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value


class RelationshipCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    source_person_id: UUID
    target_person_id: UUID
    relationship_type: RelationshipType
    title: str = Field(min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=10_000)
    classification: Classification
    confidence: float | None = Field(default=None, ge=0, le=1)
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    origin: Literal["manual", "ai"] = "manual"
    evidence: list[RelationshipEvidenceCreate] = Field(min_length=1, max_length=100)

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("title must not be blank")
        return normalized

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def validate_relationship(self) -> RelationshipCreate:
        if self.source_person_id == self.target_person_id:
            raise ValueError("a person cannot have a relationship to itself")
        if (
            self.valid_from is not None
            and self.valid_until is not None
            and self.valid_until < self.valid_from
        ):
            raise ValueError("valid_until must not be earlier than valid_from")
        identities = {
            (item.meeting_id, item.candidate_id, item.segment_id) for item in self.evidence
        }
        if len(identities) != len(self.evidence):
            raise ValueError("duplicate evidence is not allowed")
        return self


class RelationshipPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    relationship_type: RelationshipType | None = None
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=10_000)
    classification: Classification | None = None
    confidence: float | None = Field(default=None, ge=0, le=1)
    valid_from: datetime | None = None
    valid_until: datetime | None = None

    @field_validator("title")
    @classmethod
    def normalize_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if not normalized:
            raise ValueError("title must not be blank")
        return normalized

    @field_validator("description")
    @classmethod
    def normalize_description(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def validate_patch(self) -> RelationshipPatch:
        fields = self.model_fields_set - {"expected_version"}
        if not fields:
            raise ValueError("at least one relationship field must be supplied")
        for required in ("relationship_type", "title", "classification"):
            if required in fields and getattr(self, required) is None:
                raise ValueError(f"{required} cannot be null")
        if (
            "valid_from" in fields
            and "valid_until" in fields
            and self.valid_from is not None
            and self.valid_until is not None
            and self.valid_until < self.valid_from
        ):
            raise ValueError("valid_until must not be earlier than valid_from")
        return self


class RelationshipVersionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)


class RelationshipRead(ReadModel):
    id: UUID
    vault_id: UUID
    project_id: UUID
    source_person_id: UUID
    # Display names are optional: relationship visibility does not grant
    # access to a person card outside the caller's person-level scope.
    source_person_name: str | None = None
    target_person_id: UUID
    target_person_name: str | None = None
    relationship_type: RelationshipType
    title: str
    description: str | None
    classification: Classification
    review_status: RelationshipReviewStatus
    confidence: float | None
    valid_from: datetime | None
    valid_until: datetime | None
    row_version: int
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None
    evidence_count: int = Field(ge=1)

    @field_validator("valid_from", "valid_until", "created_at", "updated_at", "deleted_at")
    @classmethod
    def restore_timestamps(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value


class RelationshipDetailRead(RelationshipRead):
    evidence: list[RelationshipEvidenceRead] = Field(min_length=1)


class RelationshipListRead(BaseModel):
    items: list[RelationshipRead]
    next_cursor: str | None = None


class RelationshipGraphNode(BaseModel):
    id: UUID
    display_name: str
    project_id: UUID
    classification: Classification


class RelationshipGraphEdge(BaseModel):
    id: UUID
    source_person_id: UUID
    target_person_id: UUID
    relationship_type: RelationshipType
    review_status: RelationshipReviewStatus
    classification: Classification
    evidence_count: int = Field(ge=1)
    latest_occurred_at: datetime | None = None
    can_open_evidence: bool


class RelationshipGraphRead(BaseModel):
    nodes: list[RelationshipGraphNode]
    edges: list[RelationshipGraphEdge]
    truncated: bool
    node_limit: int
    edge_limit: int
