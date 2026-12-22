"""Profiles and access roles for a game's team."""

from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter

MAX_USER_ID = (1 << 52) - 1
ProfileText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Role(StrEnum):
    HOST = "host"
    PLAYER = "player"
    OBSERVER = "observer"


ROLE_TITLES = {Role.HOST: "ведущий", Role.PLAYER: "игрок", Role.OBSERVER: "наблюдатель"}


class TeamError(Exception):
    """User-facing error about a game's team."""


def parse_user_id(text: str) -> int:
    text = text.strip()
    if text.isascii() and text.isdecimal() and len(text) <= 16:
        user_id = int(text)
        if 0 < user_id <= MAX_USER_ID:
            return user_id
    raise TeamError("Пришлите числовой Telegram User ID.")


def roles_title(roles: frozenset[Role]) -> str:
    return ", ".join(ROLE_TITLES[role] for role in Role if role in roles)


class MemberSpec(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    user_id: int = Field(gt=0, le=MAX_USER_ID)
    name: ProfileText
    position: ProfileText
    roles: frozenset[Role] = Field(min_length=1)

    def has(self, role: Role) -> bool:
        return role in self.roles

    @property
    def is_host(self) -> bool:
        return self.has(Role.HOST)

    @property
    def is_player(self) -> bool:
        return self.has(Role.PLAYER)


class Member(MemberSpec):
    is_registered: bool


ROSTER = TypeAdapter(tuple[MemberSpec, ...])
