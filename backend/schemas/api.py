"""Request bodies accepted by the APIXTRACT HTTP API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from backend.models.entities import RequestSpec


class ImportIn(BaseModel):
    kind: Literal["auto", "har", "postman", "openapi", "curl", "json"] = "auto"
    filename: str = ""
    content: str = Field(min_length=1)


class EndpointPatch(BaseModel):
    saved: bool | None = None
    summary: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    tag: str | None = Field(default=None, max_length=60)


class CollectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        name = value.strip()
        if not name:
            raise ValueError("Collection name cannot be empty.")
        return name


class CollectionPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        name = value.strip()
        if not name:
            raise ValueError("Collection name cannot be empty.")
        return name


class SavedRequestIn(RequestSpec):
    """A request saved into a collection (optionally discovered from an endpoint)."""

    from_endpoint_id: int | None = None


class DocsIn(BaseModel):
    title: str = Field(default="API Documentation", min_length=1, max_length=120)
    version: str = Field(default="1.0.0", min_length=1, max_length=30)
    description: str = Field(default="", max_length=1000)
    format: Literal["openapi", "markdown"] = "openapi"
    endpoint_ids: list[int] | None = None
    host: str | None = None


class CodegenIn(BaseModel):
    language: Literal["javascript", "typescript", "python", "curl"]
    name: str = Field(default="api-client", min_length=1, max_length=60)
    mode: Literal["snippet", "client"] = "client"
    requests: list[RequestSpec] = Field(min_length=1, max_length=100)


class CompareIn(BaseModel):
    left: str = ""
    right: str = ""


class SettingsPatch(BaseModel):
    allow_private_network: bool | None = None
    request_timeout: float | None = Field(default=None, ge=1, le=120)
    max_response_bytes: int | None = Field(default=None, ge=1024, le=10 * 1024 * 1024)
    confirm_private_network: bool = False


class ReaExportIn(BaseModel):
    endpoint_ids: list[int] | None = None
    host: str | None = None
