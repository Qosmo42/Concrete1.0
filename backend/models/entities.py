"""Domain entities shared by parsers, services and API routes."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from backend.core.config import ALLOWED_METHODS

BodyType = Literal["none", "json", "form", "raw"]
AuthType = Literal["none", "bearer", "basic", "api_key"]


class HeaderItem(BaseModel):
    """A header or query parameter. ``enabled=False`` items are ignored on send."""

    key: str = ""
    value: str = ""
    enabled: bool = True
    masked: bool | None = None

    def model_post_init(self, __context: Any) -> None:  # noqa: D105 - pydantic hook
        # ``masked`` is purely informational; never carry it into outbound requests.
        return None


class AuthConfig(BaseModel):
    type: AuthType = "none"
    token: str = ""
    username: str = ""
    password: str = ""
    api_key_name: str = "X-API-Key"
    api_key_value: str = ""
    api_key_in: Literal["header", "query"] = "header"


class RequestSpec(BaseModel):
    """A fully described HTTP request, used by the builder, codegen and execution."""

    name: str = ""
    method: str = "GET"
    url: str
    headers: list[HeaderItem] = Field(default_factory=list)
    query: list[HeaderItem] = Field(default_factory=list)
    body: str = ""
    body_type: BodyType = "none"
    auth: AuthConfig = Field(default_factory=AuthConfig)

    @field_validator("method")
    @classmethod
    def _check_method(cls, value: str) -> str:
        method = (value or "GET").strip().upper()
        if method not in ALLOWED_METHODS:
            raise ValueError(f"Unsupported HTTP method '{method}'. Use one of {', '.join(ALLOWED_METHODS)}.")
        return method

    @field_validator("url")
    @classmethod
    def _check_url(cls, value: str) -> str:
        url = (value or "").strip()
        if not url:
            raise ValueError("URL is required.")
        if len(url) > 8192:
            raise ValueError("URL is too long.")
        return url


class ImportedRequest(BaseModel):
    """Normalised request/response pair produced by an importer."""

    name: str = ""
    method: str = "GET"
    url: str
    headers: list[HeaderItem] = Field(default_factory=list)
    query: list[HeaderItem] = Field(default_factory=list)
    body: str = ""
    body_type: BodyType = "none"
    status_code: int | None = None
    response_headers: list[HeaderItem] = Field(default_factory=list)
    response_body: str = ""
    response_content_type: str = ""
    description: str = ""
    tag: str = ""

    @field_validator("method")
    @classmethod
    def _normalise_method(cls, value: str) -> str:
        method = (value or "GET").strip().upper()
        return method


class ExecutionResult(BaseModel):
    """Outcome of executing a request from the Request Builder."""

    method: str
    url: str
    status_code: int
    headers: list[HeaderItem] = Field(default_factory=list)
    body: str = ""
    json_body: Any = None
    content_type: str = ""
    duration_ms: float = 0.0
    size_bytes: int = 0
    truncated: bool = False
    received_at: str = ""
    history_id: int | None = None


class DiffEntry(BaseModel):
    path: str
    kind: Literal["added", "removed", "changed", "type_changed"]
    left: Any = None
    right: Any = None
