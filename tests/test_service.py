"""End-to-end game flow through the application service (real SQLite in memory, no Telegram)."""

import asyncio
import random
from datetime import timedelta

import pytest

from support_game import db
from support_game.bot.service import GameService, utc_now
from support_game.bot.sessions import Sessions
from support_game.game.budget import mask_from_ids
from support_game.game.models import Ballot, GameError, Stage
from support_game.game.repository import GameRepository
from support_game.team.models import MemberSpec, Role
from support_game.team.repository import TeamRepository
from support_game.team.service import TeamService

from .conftest import NOW

HOST_ID = 1
OBSERVER_ID = 2
PLAYER_IDS = (101, 102, 103, 104, 105)


class Clock:
    def __init__(self) -> None:
        self.now = NOW

    def __call__(self):
        return self.now


@pytest.fixture
async def env(content):
    connection = await db.connect(":memory:")
    repository = TeamRepository(connection)
    games = GameRepository(connection)
    clock = Clock()
    game_id = await games.create(profile(HOST_ID, Role.HOST), clock())
    team = TeamService(repository, game_id)
    await repository.register(HOST_ID)
    await repository.register(OBSERVER_ID)
    await team.add(profile(OBSERVER_ID, Role.OBSERVER))
    for index, user_id in enumerate(PLAYER_IDS, start=1):
        await team.add(profile(user_id, Role.PLAYER, f"Игрок <{index}>"))
    service = GameService(content, games, team, game_id, clock=clock, rng=random.Random(3))
    timers: list = []
    service.on_timer_change(timers.append)
    yield service, repository, connection, clock, timers
    await connection.close()


def profile(user_id, role, name="Тестовый участник"):
    return MemberSpec(user_id=user_id, name=name, position="Тимлид", roles=frozenset({role}))


async def register_players(repository):
    for user_id in PLAYER_IDS:
        await repository.register(user_id)


def recipients(messages):
    return {uid for message in messages for uid in message.user_ids}


async def vote_all(service, ballot=Ballot.YES):
    messages = ()
    vote_id = service.state.vote.id
    for uid in PLAYER_IDS:
        messages = await service.cast_ballot(uid, vote_id, ballot)
    return messages


async def test_start_requires_every_player_to_start_the_bot(env):
    service, team, *_ = env
    with pytest.raises(GameError, match="Ещё не запустили бота"):
        await service.start_game()
    await register_players(team)
    messages = await service.start_game()
    assert recipients(messages) == {HOST_ID, OBSERVER_ID, *PLAYER_IDS}
    cards = [m for m in messages if len(m.user_ids) == 1 and m.user_ids[0] in PLAYER_IDS]
    assert len(cards) == 5 and all("Секретная карточка" in m.text for m in cards)
    with pytest.raises(GameError, match="уже запускали"):
        await service.start_game()


async def test_full_game_flow(env, content):
    service, team, connection, clock, timers = env
    await register_players(team)
    await service.start_game()
    assert timers and timers[-1] is not None

    note = await service.card_seen(101)
    assert note[0].user_ids == (HOST_ID,) and "Игрок &lt;1&gt;" in note[0].text

    await service.advance()
    assert service.state.stage is Stage.BUDGET
    strategy_mask = mask_from_ids(content, ("ai", "knowledge_base", "routing"))
    proposal = await service.submit_budget_proposal(101, strategy_mask, "<b>ИИ</b> спасёт")
    assert "&lt;b&gt;ИИ&lt;/b&gt;" in proposal[0].text

    opened = await service.open_strategy_vote(strategy_mask)
    assert sum(1 for m in opened if m.markup is not None and m.user_ids[0] in PLAYER_IDS) == 5
    progress = await service.cast_ballot(101, service.state.vote.id, Ballot.YES)
    assert progress[0].user_ids == (HOST_ID, OBSERVER_ID)
    result = await vote_all(service)
    assert "Решение принято" in result[0].text and service.state.strategy_adopted

    await service.advance()
    event_messages = await service.open_next_event()
    assert "Бюджетный апокалипсис" in event_messages[0].text
    await service.submit_event_proposal(102, "Отказаться от маршрутизации", "Фокус на ИИ")
    await service.open_strategy_vote(mask_from_ids(content, ("ai", "knowledge_base")))
    await vote_all(service)
    await service.open_event_vote("Отказаться от маршрутизации", "Фокус на ИИ")
    vetoed = await service.veto(103, service.state.vote.id, "Оставить маршрутизацию")
    assert "Вето" in vetoed[0].text
    with pytest.raises(GameError):
        service.ensure_can_veto(103, 999)
    await service.open_event_vote("Компромисс", "Пересмотр через квартал")
    closed = await vote_all(service)
    assert "Решение принято" in closed[0].text

    surprise = await service.apply_surprise("hiring_freeze")
    assert "Найм заморожен" in surprise[0].text
    await service.announce("Регулятор требует отчёт")
    adjusted = await service.adjust("team", 5)
    assert "Оценка ведущего" in adjusted[0].text

    await service.advance()
    assert service.state.stage is Stage.UNPOPULAR
    ack = await service.submit_unpopular(101, "Отказаться от индивидуальных KPI")
    assert ack[0].user_ids == (101,)
    speaker = await service.next_speaker()
    assert "Отказаться от индивидуальных KPI" in speaker[0].text
    question = await service.ask_question(102, "А мотивация?")
    assert "А мотивация?" in question[0].text
    done = await service.next_speaker()
    assert "Все выступили" in done[0].text

    await service.advance()
    await service.submit_sentence_proposal(101, "vision", "Проактивной")
    await service.open_sentence_vote("vision", "Проактивной и человечной")
    await vote_all(service)
    await service.submit_commitment(101, "Базу знаний")

    reveal = await service.advance()
    assert any("Раскрываем карты" in m.text for m in reveal)
    await service.submit_reflection(101, "Продвигал автоматизацию")

    finished = await service.advance()
    documents = [m for m in finished if m.document is not None]
    assert documents and "Проактивной и человечной" in documents[0].document[1].decode()
    assert service.state.is_finished and timers[-1] is None

    reloaded = GameService(content, GameRepository(connection), TeamService(team, service.id), service.id)
    state = await reloaded.load()
    assert state.is_finished and state.sentence_text("vision") == "Проактивной и человечной"


async def test_timer_ticks_and_controls(env, content):
    service, team, _, clock, _ = env
    await register_players(team)
    await service.start_game()
    timer = service.state.timer

    assert await service.timer_tick(timer.id + 100, timer.deadline, True) == ()
    warning = await service.timer_tick(timer.id, timer.deadline, True)
    assert "осталась" in warning[0].text and service.state.timer.warning_sent

    extended = await service.timer_extend()
    assert "добавил" in extended[0].text
    new_timer = service.state.timer
    assert new_timer.deadline == timer.deadline + timedelta(minutes=content.timing.extend_minutes)
    assert await service.timer_tick(timer.id, timer.deadline, False) == ()

    expired = await service.timer_tick(new_timer.id, new_timer.deadline, False)
    assert "время вышло" in expired[0].text and service.state.timer is None
    with pytest.raises(GameError, match="не запущен"):
        await service.timer_stop()


async def test_abort_and_report(env):
    service, team, *_ = env
    with pytest.raises(GameError, match="Игр ещё не было"):
        service.report_for((HOST_ID,))
    await register_players(team)
    await service.start_game()
    report = service.report_for((HOST_ID,))
    assert report.document[0].endswith(".md")
    aborted = await service.abort()
    assert "прервал" in aborted[0].text
    with pytest.raises(GameError, match="нет активной игры"):
        await service.advance()
    panel = service.panel_for((HOST_ID,))
    assert "Игра завершена" in panel.text


async def test_restart_restores_each_running_game_timer(tmp_path, content):
    path = tmp_path / "timers.db"
    connection = await db.connect(path)
    games = GameRepository(connection)
    teams = TeamRepository(connection)
    game_ids = []
    for host_id in (HOST_ID, OBSERVER_ID):
        game_id = await games.create(profile(host_id, Role.HOST), NOW)
        game_ids.append(game_id)
        await teams.register(host_id)
        for player_id in PLAYER_IDS:
            await teams.register(player_id)
            await TeamService(teams, game_id).add(profile(player_id, Role.PLAYER))
        service = GameService(content, games, TeamService(teams, game_id), game_id)
        await service.start_game()
        expired = service.state.timer.model_copy(update={"deadline": utc_now() - timedelta(seconds=1)})
        await games.save(service.state.model_copy(update={"timer": expired}), NOW)
    await connection.close()

    delivered = {}

    class Receiver:
        async def deliver(self, messages):
            for message in messages:
                if "время вышло" in message.text:
                    delivered[message.text.splitlines()[0]] = set(message.user_ids)
            if len(delivered) == 2:
                completed.set()

    completed = asyncio.Event()
    connection = await db.connect(path)
    sessions = Sessions(content, GameRepository(connection), TeamRepository(connection), Receiver())
    try:
        await sessions.restore()
        await asyncio.wait_for(completed.wait(), timeout=1)
        for game_id, host_id in zip(game_ids, (HOST_ID, OBSERVER_ID), strict=True):
            assert delivered[f"<b>Игра №{game_id}</b>"] == {host_id, *PLAYER_IDS}
            assert (await sessions.get(game_id)).state.timer is None
    finally:
        await sessions.shutdown()
        await connection.close()
