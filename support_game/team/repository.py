"""Per-game teams and each Telegram user's selected game."""

import aiosqlite

from support_game.team.models import ROSTER, Member, MemberSpec

MEMBERSHIP = "EXISTS (SELECT 1 FROM json_each(games.roster) WHERE value ->> 'user_id' = ?)"


class TeamRepository:
    def __init__(self, connection: aiosqlite.Connection) -> None:
        self._db = connection

    async def game_ids(self, user_id: int) -> tuple[int, ...]:
        async with self._db.execute(f"SELECT id FROM games WHERE {MEMBERSHIP} ORDER BY id DESC", (user_id,)) as cursor:
            return tuple(row["id"] for row in await cursor.fetchall())

    async def selected(self, user_id: int) -> int | None:
        async with self._db.execute("SELECT game_id FROM telegram_users WHERE user_id = ?", (user_id,)) as cursor:
            row = await cursor.fetchone()
        return row["game_id"] if row else None

    async def select(self, user_id: int, game_id: int) -> None:
        await self._db.execute(
            """INSERT INTO telegram_users (user_id, game_id) VALUES (?, ?)
               ON CONFLICT(user_id) DO UPDATE SET game_id = excluded.game_id""",
            (user_id, game_id),
        )

    async def register(self, user_id: int) -> None:
        await self._db.execute("INSERT OR IGNORE INTO telegram_users (user_id) VALUES (?)", (user_id,))

    async def members(self, game_id: int) -> tuple[Member, ...]:
        async with self._db.execute(
            """SELECT value AS profile, users.user_id IS NOT NULL AS registered
               FROM games, json_each(games.roster) AS entry
               LEFT JOIN telegram_users AS users ON users.user_id = value ->> 'user_id'
               WHERE games.id = ? ORDER BY entry.key""",
            (game_id,),
        ) as cursor:
            return tuple(
                Member(**MemberSpec.model_validate_json(row["profile"]).model_dump(), is_registered=row["registered"])
                for row in await cursor.fetchall()
            )

    async def save(self, game_id: int, members: tuple[MemberSpec, ...]) -> None:
        await self._db.execute(
            "UPDATE games SET roster = ? WHERE id = ?", (ROSTER.dump_json(members).decode(), game_id)
        )
