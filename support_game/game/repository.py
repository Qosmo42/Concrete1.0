"""SQLite storage for drafts and game states."""

from datetime import datetime

import aiosqlite

from support_game.game.models import GameState
from support_game.team.models import ROSTER, MemberSpec


class GameRepository:
    def __init__(self, connection: aiosqlite.Connection) -> None:
        self._db = connection

    async def get(self, game_id: int) -> GameState | None:
        async with self._db.execute("SELECT state FROM games WHERE id = ?", (game_id,)) as cursor:
            row = await cursor.fetchone()
        if row is None or row["state"] == "null":
            return None
        return GameState.model_validate_json(row["state"]).model_copy(update={"id": game_id})

    async def running(self) -> tuple[GameState, ...]:
        async with self._db.execute(
            """SELECT id, state FROM games WHERE state ->> 'stage' <> 'finished' AND roster <> '[]'"""
        ) as cursor:
            return tuple(
                GameState.model_validate_json(row["state"]).model_copy(update={"id": row["id"]})
                for row in await cursor.fetchall()
            )

    async def create(self, host: MemberSpec, now: datetime) -> int:
        stamp = now.isoformat()
        async with self._db.execute(
            "INSERT INTO games (state, roster, created_at, updated_at) VALUES ('null', ?, ?, ?)",
            (ROSTER.dump_json((host,)).decode(), stamp, stamp),
        ) as cursor:
            assert cursor.lastrowid is not None
            return cursor.lastrowid

    async def save(self, state: GameState, now: datetime) -> None:
        await self._db.execute(
            "UPDATE games SET state = ?, updated_at = ? WHERE id = ?",
            (state.model_dump_json(), now.isoformat(), state.id),
        )
