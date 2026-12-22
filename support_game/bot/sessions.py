"""Game selection, independent services and timer restoration."""

import asyncio

from support_game.bot.outgoing import Deliverer
from support_game.bot.service import GameService, utc_now
from support_game.bot.timers import TimerManager
from support_game.content.models import GameContent
from support_game.game.models import GameState, Timer
from support_game.game.repository import GameRepository
from support_game.team.models import Member, MemberSpec
from support_game.team.repository import TeamRepository
from support_game.team.service import TeamService


class Sessions:
    def __init__(
        self, content: GameContent, games: GameRepository, teams: TeamRepository, deliverer: Deliverer
    ) -> None:
        self.content = content
        self.teams = teams
        self._games = games
        self._deliverer = deliverer
        self._services: dict[int, GameService] = {}
        self._timers: dict[int, TimerManager] = {}
        self._lock = asyncio.Lock()

    async def get(self, game_id: int) -> GameService:
        async with self._lock:
            service = self._services.get(game_id)
            if service is None:
                service = GameService(self.content, self._games, TeamService(self.teams, game_id), game_id)
                state = await service.load()
                self._services[game_id] = service
                if state is None or not state.is_finished:
                    self._attach_timer(service, state)
            return service

    def _attach_timer(self, service: GameService, state: GameState | None) -> None:
        async def on_timer(timer: Timer, is_warning: bool) -> None:
            await self._deliverer.deliver(await service.timer_tick(timer.id, timer.deadline, is_warning))

        timer = TimerManager(on_timer, self.content.timing.warning_minutes, service.now)
        self._timers[service.id] = timer
        service.on_timer_change(timer.sync)
        if state is not None:
            timer.sync(state.timer)

    async def create(self, host: MemberSpec) -> GameService:
        game_id = await self._games.create(host, utc_now())
        await self.teams.select(host.user_id, game_id)
        return await self.get(game_id)

    async def member(self, game_id: int, user_id: int) -> Member | None:
        return next((m for m in await self.teams.members(game_id) if m.user_id == user_id), None)

    async def selected(self, user_id: int) -> int | None:
        game_id = await self.teams.selected(user_id)
        if game_id is not None and await self.member(game_id, user_id) is not None:
            return game_id
        game_ids = await self.teams.game_ids(user_id)
        if game_ids:
            await self.teams.select(user_id, game_ids[0])
            return game_ids[0]
        return None

    async def restore(self) -> None:
        for state in await self._games.running():
            await self.get(state.id)

    async def shutdown(self) -> None:
        await asyncio.gather(*(timer.shutdown() for timer in self._timers.values()))
