"""Roster operations, scoped to one game and called under its lock."""

from support_game.team.models import Member, MemberSpec, Role, TeamError
from support_game.team.repository import TeamRepository


class TeamService:
    def __init__(self, repository: TeamRepository, game_id: int) -> None:
        self._repo = repository
        self._game_id = game_id

    async def members(self) -> tuple[Member, ...]:
        return await self._repo.members(self._game_id)

    async def add(self, member: MemberSpec) -> None:
        members = await self.members()
        if any(m.user_id == member.user_id for m in members):
            raise TeamError("Этот Telegram User ID уже есть в команде.")
        await self._repo.save(self._game_id, (*members, member))

    async def edit(self, user_id: int, role: Role | None) -> None:
        members = await self.members()
        target = next((m for m in members if m.user_id == user_id), None)
        if target is None:
            raise TeamError("Участник с таким Telegram User ID не найден.")
        if target.is_host:
            raise TeamError("Ведущий остаётся в команде.")
        if role is None:
            members = tuple(m for m in members if m.user_id != user_id)
        else:
            members = tuple(
                m.model_copy(update={"roles": frozenset({role})}) if m.user_id == user_id else m for m in members
            )
        await self._repo.save(self._game_id, members)
