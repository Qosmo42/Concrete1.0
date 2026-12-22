"""Game profiles and persisted access by Telegram User ID."""

import sqlite3
from contextlib import closing

import pytest

from support_game import db
from support_game.game.repository import GameRepository
from support_game.team.models import MAX_USER_ID, MemberSpec, Role, TeamError, parse_user_id
from support_game.team.repository import TeamRepository
from support_game.team.service import TeamService

from .conftest import NOW


def profile(user_id: int, role: Role, name: str = "Участник") -> MemberSpec:
    return MemberSpec(user_id=user_id, name=name, position="Тимлид", roles={role})


def test_user_id_parsing():
    assert parse_user_id(f" {MAX_USER_ID} ") == MAX_USER_ID
    for invalid in ("@player", "0", "-1", "3.14", "１２３", str(MAX_USER_ID + 1), "1" * 100):
        with pytest.raises(TeamError):
            parse_user_id(invalid)


async def test_per_game_roster_and_selection_survive_restart(tmp_path):
    path = tmp_path / "test.db"
    connection = await db.connect(path)
    games = GameRepository(connection)
    teams = TeamRepository(connection)
    first_id = await games.create(profile(1, Role.HOST), NOW)
    second_id = await games.create(profile(2, Role.HOST), NOW)
    first = TeamService(teams, first_id)
    second = TeamService(teams, second_id)

    await first.add(profile(100, Role.PLAYER, "Первое имя"))
    await second.add(profile(100, Role.PLAYER, "Второе имя"))
    assert [m.name for m in await first.members()][-1] == "Первое имя"
    assert not (await second.members())[-1].is_registered
    await teams.register(100)
    await teams.select(100, first_id)
    assert (await second.members())[-1].is_registered
    with pytest.raises(TeamError, match="уже есть"):
        await first.add(profile(100, Role.PLAYER))
    with pytest.raises(TeamError, match="Ведущий"):
        await first.edit(1, None)
    await first.edit(100, Role.OBSERVER)
    assert (await first.members())[-1].roles == {Role.OBSERVER}
    await first.edit(100, None)
    assert await teams.game_ids(100) == (second_id,)
    await teams.select(100, second_id)
    await connection.close()

    connection = await db.connect(path)
    try:
        teams = TeamRepository(connection)
        assert await teams.selected(100) == second_id
        assert (await teams.members(second_id))[-1].name == "Второе имя"
        assert await GameRepository(connection).get(second_id) is None
    finally:
        await connection.close()


async def test_legacy_migration_preserves_latest_game_and_uses_bound_ids(tmp_path, game):
    path = tmp_path / "legacy.db"
    with closing(sqlite3.connect(path)) as old, old:
        old.executescript(
            """CREATE TABLE games (id INTEGER PRIMARY KEY, state TEXT NOT NULL, created_at TEXT, updated_at TEXT);
               CREATE TABLE members (user_id INTEGER, name TEXT, position TEXT, roles TEXT);
               INSERT INTO members VALUES (1, 'Ведущий', 'Тимлид', 'host');
               INSERT INTO members VALUES (NULL, 'Без ID', 'Тимлид', 'observer');"""
        )
        old.executemany(
            "INSERT INTO games VALUES (?, ?, '', '')", [(10, game.model_dump_json()), (11, game.model_dump_json())]
        )
    connection = await db.connect(path)
    try:
        teams = TeamRepository(connection)
        assert await teams.game_ids(1) == (11,)
        assert await teams.game_ids(game.players[0].user_id) == (11,)
        members = await teams.members(11)
        assert len(members) == len(game.players) + 1 and members[-1].is_host
        games = GameRepository(connection)
        assert (await games.get(10)).players == game.players
        assert (await games.get(11)).timer == game.timer
        assert [state.id for state in await games.running()] == [11]
    finally:
        await connection.close()
