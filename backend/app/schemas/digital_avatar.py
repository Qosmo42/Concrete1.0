from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DigitalAvatarGrantCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    authorization_profile_id: UUID
    runtime_id: UUID | None = None


class DigitalAvatarGrantRead(BaseModel):
    credential: str = Field(min_length=32)
    issued_at: datetime
    expires_at: datetime
    runtime_id: UUID | None = None
    project_id: UUID
    authorization_profile_id: UUID
    authorization_profile_version: int = Field(ge=1)


class DigitalAvatarRefreshCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    authorization_profile_id: UUID
    authorization_profile_version: int = Field(ge=1)


class DigitalAvatarTokenExchange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    credential: str = Field(min_length=32, max_length=256)


class DigitalAvatarTokenRead(BaseModel):
    token: str = Field(min_length=32)
    issued_at: datetime
    expires_at: datetime
    runtime_id: UUID | None = None
    token_type: str = "AvatarToken"


class DigitalAvatarTokenStatusRead(BaseModel):
    active: bool = True
    # The token value is intentionally never returned here.  The gateway only
    # needs a wall-clock expiry to trigger a controlled refresh before a
    # Voice-QA request would otherwise fail.
    expires_at: datetime
    project_id: UUID
    authorization_profile_id: UUID
    authorization_profile_version: int = Field(ge=1)
    runtime_id: UUID | None = None
    issued_at: datetime
    expires_at: datetime
