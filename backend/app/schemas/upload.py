from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import AssetKind, UploadStatus
from app.schemas.common import OpaqueRef, ReadModel, Sha256


class UploadCreate(BaseModel):
    meeting_id: UUID
    asset_kind: AssetKind
    expected_part_count: int = Field(ge=1, le=100_000)
    expected_size_bytes: int = Field(ge=0)
    expected_ciphertext_sha256: Sha256
    object_key: OpaqueRef
    expires_at: datetime | None = None

    @field_validator("expires_at")
    @classmethod
    def validate_expiry_timezone(
        cls,
        value: datetime | None,
    ) -> datetime | None:
        if value is not None and value.tzinfo is None:
            raise ValueError("expires_at must include a timezone offset")
        return value


class UploadPartComplete(BaseModel):
    size_bytes: int = Field(ge=0)
    sha256: Sha256
    etag: str = Field(min_length=1, max_length=255)


class UploadPartManifest(UploadPartComplete):
    part_number: int = Field(ge=1)


class UploadFreezeRequest(BaseModel):
    parts: list[UploadPartManifest] = Field(min_length=1, max_length=100_000)
    total_size_bytes: int = Field(ge=0)
    ciphertext_sha256: Sha256
    object_version_id: str = Field(min_length=1, max_length=255)

    @model_validator(mode="after")
    def validate_part_numbers(self) -> UploadFreezeRequest:
        part_numbers = [part.part_number for part in self.parts]
        expected = list(range(1, len(part_numbers) + 1))
        if part_numbers != expected:
            raise ValueError("parts must be ordered and contiguous from 1")
        return self


class UploadPartRead(ReadModel):
    id: UUID
    upload_id: UUID
    part_number: int
    size_bytes: int
    sha256: str
    etag: str
    uploaded_at: datetime


class UploadRead(ReadModel):
    id: UUID
    vault_id: UUID
    meeting_id: UUID
    asset_kind: AssetKind
    status: UploadStatus
    expected_part_count: int
    expected_size_bytes: int
    expected_ciphertext_sha256: str
    object_key: str
    object_version_id: str | None
    manifest_sha256: str | None
    frozen_at: datetime | None
    expires_at: datetime | None
    row_version: int
    created_at: datetime
    updated_at: datetime
    parts: list[UploadPartRead] = Field(default_factory=list)
