from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from app.models.enums import BackupStatus
from app.schemas.common import ReadModel, Sha256


class BackupCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretStr = Field(min_length=12, max_length=1024)


class BackupPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretStr = Field(min_length=1, max_length=1024)


class BackupRestoreRequest(BackupPasswordRequest):
    preview_token: str = Field(min_length=32, max_length=512)
    confirmed: bool


class BackupDeleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmed: bool


class BackupRead(ReadModel):
    id: UUID
    filename: str
    status: BackupStatus
    format_version: int
    migration_revision: str
    size_bytes: int
    package_sha256: Sha256
    created_at: datetime
    verified_at: datetime | None

    @field_validator("created_at", "verified_at")
    @classmethod
    def restore_timestamps(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value


class BackupListRead(BaseModel):
    items: list[BackupRead]
    next_cursor: str | None = None


class BackupVerifyRead(BaseModel):
    valid: bool
    format_version: int
    migration_revision: str
    file_count: int = Field(ge=1)
    verified_at: datetime


class BackupRestorePreviewRead(BaseModel):
    database_table_count: int = Field(ge=0)
    database_row_count: int = Field(ge=0)
    audio_file_count: int = Field(ge=0)
    total_file_count: int = Field(ge=1)
    migration_revision: str
    risk_warnings: list[str]
    preview_token: str
    expires_at: datetime


class BackupRestoreRead(BaseModel):
    restored: bool
    protection_backup_created: bool
    rollback_performed: bool
    migration_revision: str
