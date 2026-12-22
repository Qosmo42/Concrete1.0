from __future__ import annotations

import math
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_serializer,
    field_validator,
    model_validator,
)

from app.models.enums import (
    AnalysisCandidateCategory,
    Classification,
    KnowledgeIndexStatus,
    ProviderPolicy,
)
from app.schemas.common import OpaqueRef, ReadModel, Sha256, SourceLocator


class KnowledgeIndexCreate(BaseModel):
    object_id: UUID
    object_version: int = Field(ge=1)
    chunk_index: int = Field(ge=0)
    object_type: str = Field(
        min_length=1,
        max_length=64,
        pattern=r"^[a-z][a-z0-9_]*$",
    )
    project_id: UUID | None = None
    classification: Classification
    source_ref: OpaqueRef
    source_locator: SourceLocator = Field(default_factory=SourceLocator)
    source_content_hash: Sha256
    encrypted_content_ref: OpaqueRef
    encrypted_content_version_id: str | None = Field(default=None, max_length=255)
    embedding: list[float] | None = Field(default=None, min_length=8, max_length=65535)
    embedding_model: str | None = Field(default=None, max_length=255)
    metadata: dict[str, Any] = Field(default_factory=dict)
    valid_from: datetime | None = None
    valid_to: datetime | None = None

    @field_validator("embedding")
    @classmethod
    def validate_finite_embedding(
        cls,
        value: list[float] | None,
    ) -> list[float] | None:
        if value is not None and not all(math.isfinite(item) for item in value):
            raise ValueError("embedding values must be finite")
        return value

    @model_validator(mode="after")
    def validate_embedding_and_validity(self) -> KnowledgeIndexCreate:
        if (self.embedding is None) != (self.embedding_model is None):
            raise ValueError("embedding and embedding_model must be supplied together")
        if (
            self.valid_from is not None
            and self.valid_to is not None
            and self.valid_to <= self.valid_from
        ):
            raise ValueError("valid_to must be later than valid_from")
        return self


class KnowledgeIndexRead(ReadModel):
    id: UUID
    vault_id: UUID
    object_id: UUID
    object_version: int
    chunk_index: int
    object_type: str
    project_id: UUID | None
    classification: Classification
    source_ref: str
    source_locator: SourceLocator
    source_content_hash: str
    encrypted_content_ref: str
    encrypted_content_version_id: str | None
    embedding_model: str | None
    embedding_dimensions: int
    index_metadata: dict[str, Any]
    valid_from: datetime
    valid_to: datetime | None
    is_active: bool
    row_version: int
    created_at: datetime
    updated_at: datetime

    @field_serializer("source_locator")
    def serialize_source_locator(self, value: SourceLocator) -> dict[str, Any]:
        return value.model_dump(mode="json", exclude_none=True)


class KnowledgeObjectRead(ReadModel):
    id: UUID
    vault_id: UUID
    meeting_id: UUID
    analysis_id: UUID
    source_candidate_id: UUID
    object_type: AnalysisCandidateCategory
    project_id: UUID | None
    classification: Classification
    title: str
    content: str
    owner: str | None
    due_at: datetime | None
    source_segment_ids: list[UUID]
    source_candidate_version: int
    version: int
    index_status: KnowledgeIndexStatus
    index_task_id: UUID | None
    embedding_model: str | None
    index_error_code: str | None
    indexed_at: datetime | None
    is_active: bool
    source_locator: SourceLocator
    created_at: datetime
    updated_at: datetime

    @field_validator("due_at", "indexed_at", "created_at", "updated_at")
    @classmethod
    def restore_timezone(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value

    @field_serializer("source_locator")
    def serialize_source_locator(self, value: SourceLocator) -> dict[str, Any]:
        return value.model_dump(mode="json", exclude_none=True)


class KnowledgeObjectMutationRead(KnowledgeObjectRead):
    idempotent_replay: bool = False


class KnowledgeReindexPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)
    force: bool = False


class KnowledgeObjectStatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(ge=1)


class KnowledgeObjectListItem(ReadModel):
    id: UUID
    title: str
    object_type: AnalysisCandidateCategory
    meeting_id: UUID
    project_id: UUID | None
    classification: Classification
    source_candidate_id: UUID
    source_candidate_version: int
    version: int
    index_status: KnowledgeIndexStatus
    index_task_id: UUID | None
    is_active: bool
    created_at: datetime
    updated_at: datetime
    source_locator: SourceLocator

    @field_validator("created_at", "updated_at")
    @classmethod
    def restore_list_timezone(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value

    @field_serializer("source_locator")
    def serialize_list_source_locator(self, value: SourceLocator) -> dict[str, Any]:
        return value.model_dump(mode="json", exclude_none=True)


class KnowledgeObjectListRead(BaseModel):
    items: list[KnowledgeObjectListItem]
    next_cursor: str | None = None


class SearchFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    object_types: list[str] = Field(default_factory=list, max_length=32)
    meeting_ids: list[UUID] = Field(default_factory=list, max_length=64)
    classification_max: Classification | None = None
    include_archived: bool = False


class SearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=4000)
    project_id: UUID | None = None
    top_k: int = Field(default=10, ge=1, le=100)
    query_embedding: list[float] | None = Field(
        default=None,
        min_length=8,
        max_length=65535,
    )
    embedding_model: str | None = Field(default=None, max_length=255)
    provider_policy: ProviderPolicy = ProviderPolicy.PRIVATE_ONLY
    filters: SearchFilters = Field(default_factory=SearchFilters)
    authorization_decision_id: UUID

    @field_validator("query_embedding")
    @classmethod
    def validate_finite_query_embedding(
        cls,
        value: list[float] | None,
    ) -> list[float] | None:
        if value is not None and not all(math.isfinite(item) for item in value):
            raise ValueError("query_embedding values must be finite")
        return value

    @model_validator(mode="after")
    def validate_embedding(self) -> SearchRequest:
        if self.query_embedding is not None and self.embedding_model is None:
            raise ValueError("embedding_model is required with query_embedding")
        return self


class SearchHit(BaseModel):
    knowledge_index_id: UUID
    object_id: UUID
    object_version: int
    chunk_index: int
    object_type: str
    project_id: UUID | None
    classification: Classification
    score: float = Field(ge=0, le=1)
    source_ref: str
    source_locator: SourceLocator
    source_content_hash: str
    encrypted_content_ref: str
    knowledge_object: KnowledgeObjectRead | None = None

    @field_serializer("source_locator")
    def serialize_source_locator(self, value: SourceLocator) -> dict[str, Any]:
        return value.model_dump(mode="json", exclude_none=True)


class SearchResponseData(BaseModel):
    query_hash: str
    retrieval_mode: Literal["vector", "lexical", "metadata_only"]
    hits: list[SearchHit]


class QARequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=4000)
    project_id: UUID | None = None
    authorization_decision_id: UUID | None = None
    authorization_profile_id: UUID | None = None
    external_mode: bool = False
    provider_policy: ProviderPolicy = ProviderPolicy.PRIVATE_ONLY
    top_k: int = Field(default=5, ge=1, le=20)
    query_embedding: list[float] | None = Field(
        default=None,
        min_length=8,
        max_length=65535,
    )
    embedding_model: str | None = Field(default=None, max_length=255)
    filters: SearchFilters = Field(default_factory=SearchFilters)

    @field_validator("query_embedding")
    @classmethod
    def validate_finite_query_embedding(
        cls,
        value: list[float] | None,
    ) -> list[float] | None:
        if value is not None and not all(math.isfinite(item) for item in value):
            raise ValueError("query_embedding values must be finite")
        return value

    @model_validator(mode="after")
    def validate_embedding(self) -> QARequest:
        if self.query_embedding is not None and self.embedding_model is None:
            raise ValueError("embedding_model is required with query_embedding")
        return self


class QACitation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    knowledge_index_id: UUID
    knowledge_object_id: UUID
    meeting_id: UUID
    candidate_id: UUID
    segment_id: UUID
    similarity: float = Field(ge=0, le=1)
    source_ref: OpaqueRef
    source_locator: SourceLocator
    source_content_hash: Sha256

    @model_validator(mode="after")
    def validate_source_locator_identity(self) -> QACitation:
        if (
            self.source_locator.meeting_id != self.meeting_id
            or self.source_locator.candidate_id != self.candidate_id
            or self.source_locator.segment_id != self.segment_id
        ):
            raise ValueError("citation identity must match source_locator")
        return self

    @field_serializer("source_locator")
    def serialize_source_locator(self, value: SourceLocator) -> dict[str, Any]:
        return value.model_dump(mode="json", exclude_none=True)


class QAResponseData(BaseModel):
    answer: str
    citations: list[QACitation]
    confidence: float = Field(ge=0, le=1)
    insufficient_evidence: bool
    needs_confirmation: bool
    warnings: list[str]
    mode: Literal["extractive_fallback", "model"]
    generated_at: datetime
    authorization_profile_id: UUID | None = None
    authorization_profile_version: int | None = None
