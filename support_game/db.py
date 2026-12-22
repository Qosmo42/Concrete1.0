"""SQLite schema and upgrade from the original shared roster."""

from pathlib import Path

import aiosqlite

from support_game.game.models import GameState
from support_game.team.models import ROSTER, MemberSpec, Role

SCHEMA = """
CREATE TABLE IF NOT EXISTS games (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    state      TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    roster     TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS telegram_users (
    user_id INTEGER PRIMARY KEY,
    game_id INTEGER REFERENCES games(id)
);
"""


async def connect(path: Path | str) -> aiosqlite.Connection:
    if str(path) != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    connection = await aiosqlite.connect(path, isolation_level=None)
    connection.row_factory = aiosqlite.Row
    try:
        await connection.execute("PRAGMA journal_mode=WAL")
        await connection.execute("PRAGMA foreign_keys=ON")
        await connection.executescript(SCHEMA)
        await _upgrade(connection)
    except BaseException:
        await connection.close()
        raise
    return connection


async def _upgrade(connection: aiosqlite.Connection) -> None:
    async with connection.execute("PRAGMA table_info(games)") as cursor:
        columns = {row["name"] for row in await cursor.fetchall()}
    if "roster" not in columns:
        await connection.execute("ALTER TABLE games ADD COLUMN roster TEXT NOT NULL DEFAULT '[]'")
    async with connection.execute("PRAGMA user_version") as cursor:
        version = (await cursor.fetchone())[0]
    if version >= 1:
        return

    await connection.execute("BEGIN")
    try:
        await _migrate_latest_game(connection)
        await connection.execute("PRAGMA user_version=1")
        await connection.commit()
    except BaseException:
        await connection.rollback()
        raise


def _legacy_profile(user_id: int, name: str, position: str, roles: frozenset[Role]) -> MemberSpec:
    return MemberSpec(
        user_id=user_id, name=name.strip()[:100], position=position.strip()[:100] or "Не указана", roles=roles
    )


async def _migrate_latest_game(connection: aiosqlite.Connection) -> None:
    # Only the latest game had an associated roster. Historical state rows are retained as-is.
    async with connection.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'members'") as cursor:
        if await cursor.fetchone() is None:
            return
    async with connection.execute("SELECT id, state FROM games ORDER BY id DESC LIMIT 1") as cursor:
        row = await cursor.fetchone()
    if row is None or row["state"] == "null":
        return

    state = GameState.model_validate_json(row["state"])
    roster = {
        p.user_id: _legacy_profile(p.user_id, p.name, p.position, frozenset({Role.PLAYER})) for p in state.players
    }
    async with connection.execute("SELECT user_id, name, position, roles FROM members WHERE user_id IS NOT NULL") as c:
        for member in await c.fetchall():
            user_id = member["user_id"]
            roles = frozenset(Role(role) for role in member["roles"].split(",")) - {Role.PLAYER}
            if not roles:
                continue
            if user_id in roster:
                profile = roster[user_id]
                roster[user_id] = profile.model_copy(update={"roles": profile.roles | roles})
            else:
                roster[user_id] = _legacy_profile(user_id, member["name"], member["position"], roles)

    await connection.execute(
        "UPDATE games SET roster = ? WHERE id = ?", (ROSTER.dump_json(tuple(roster.values())).decode(), row["id"])
    )
    await connection.executemany("INSERT OR IGNORE INTO telegram_users (user_id) VALUES (?)", [(i,) for i in roster])
