"""Pydantic request and response schemas for the FastAPI HR Assistant API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ErrorResponse(BaseModel):
    """Consistent structured error response without internal traces or secrets."""

    error: str
    detail: str
    code: str


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


class AuthStatusResponse(BaseModel):
    app_env: str
    demo_auth_enabled: bool
    oidc_configured: bool


class DemoPersonaItem(BaseModel):
    username: str
    role: str


class DemoPersonasResponse(BaseModel):
    warning: str
    personas: list[DemoPersonaItem]


class DemoLoginRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    username: str = Field(..., min_length=1, max_length=100)

    @field_validator("username")
    @classmethod
    def _clean_username(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Username must not be empty")
        return cleaned


class UserSummary(BaseModel):
    user_id: str
    username: str
    employee_id: str
    role: str
    access_tier: str
    auth_mode: str


class DemoLoginResponse(BaseModel):
    token: str
    warning: str
    user: UserSummary


class UserIdentityResponse(UserSummary):
    demo_mode: bool
    direct_report_count: int = 0


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    question: str = Field(..., min_length=1, max_length=2000)

    @field_validator("question")
    @classmethod
    def _clean_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Question must not be empty")
        return cleaned


class ChatResponse(BaseModel):
    allowed: bool
    decision: str
    category: str
    answer: str
    sources: list[dict[str, Any]] = Field(default_factory=list)
    validation_errors: list[str] = Field(default_factory=list)


class HandbookStatusResponse(BaseModel):
    document_id: str = "DFS-HR-HB-2027-V7"
    document_title: str = "Deccan Financial Services Employee Handbook"
    document_version: str = "7.0"
    effective_date: str = "2027-01-01"
    vectorstore_exists: bool
    pdf_exists: bool
    indexed: bool
    active_collection: str | None = None
    rollback_collection: str | None = None
    chunk_count: int = 0
    role: str


class HandbookCatalogResponse(BaseModel):
    document_id: str = "DFS-HR-HB-2027-V7"
    title: str = "Deccan Financial Services Employee Handbook"
    version: str = "7.0"
    effective_date: str = "2027-01-01"
    authorized_tiers: list[str]
    sections: list[dict[str, Any]]


class HandbookSearchResponse(BaseModel):
    query: str = ""
    policy_id: str | None = None
    chapter_number: str | None = None
    authorized_tiers: list[str]
    results: list[dict[str, Any]]


class RecordsResponse(BaseModel):
    records: list[dict[str, Any]]


class SingleRecordResponse(BaseModel):
    record: dict[str, Any] | None
