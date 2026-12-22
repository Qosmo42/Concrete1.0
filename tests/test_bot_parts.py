import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.callbacks import HostCb, PlayerCb
from support_game.bot.handlers.team import parse_member
from support_game.bot.outgoing import split_text
from support_game.bot.timers import TimerManager
from support_game.game import lifecycle, voting
from support_game.game.models import Stage, Timer
from support_game.team.models import Member, Role, TeamError

from .conftest import NOW
from .test_engine import VALID_STRATEGY, adopt, to_stage


def callback_payloads(markup):
    return [button.callback_data for row in markup.inline_keyboard for button in row]


def utc_now() -> datetime:
    return datetime.now(UTC)


def test_split_text_respects_limit():
    text = "\n".join(["строка"] * 2000) + "\n" + "x" * 9000
    chunks = split_text(text, limit=4000)
    assert all(len(chunk) <= 4000 for chunk in chunks)
    assert "".join(chunks).replace("\n", "") == text.replace("\n", "")
    assert split_text("") == [""]


def test_parse_member_command():
    spec = parse_member("Игрок 1 | Руководитель группы", 305, Role.PLAYER)
    assert spec.user_id == 305 and spec.roles == {Role.PLAYER}
    assert spec.name == "Игрок 1" and spec.position == "Руководитель группы"
    with pytest.raises(TeamError, match="через"):
        parse_member("Игрок 1", 305, Role.PLAYER)
    with pytest.raises(TeamError):
        parse_member("Имя | ", 305, Role.PLAYER)


def test_host_panel_buttons_follow_the_stage(content, game):
    assert HostCb(action="start").pack() in callback_payloads(kb.host_panel(content, None))
    budget_stage = lifecycle.advance_stage(content, game, NOW)
    assert HostCb(action="strategy").pack() in callback_payloads(kb.host_panel(content, budget_stage))
    events_stage = to_stage(content, game, Stage.EVENTS)
    payloads = callback_payloads(kb.host_panel(content, events_stage))
    assert HostCb(action="event").pack() in payloads and HostCb(action="ask_next").pack() in payloads
    for markup in (kb.host_panel(content, events_stage), kb.adjust(content), kb.surprises(content)):
        assert all(len(payload.encode()) <= 64 for payload in callback_payloads(kb.for_game((1 << 63) - 1, markup)))


def test_selection_and_vote_keyboards(content, game):
    state = lifecycle.advance_stage(content, game, NOW)
    markup = kb.selection(content, state, "strat", (1 << len(content.projects)) - 1)
    labels = [row[0].text for row in markup.inline_keyboard]
    assert labels[-2].startswith("💰 23/10 ⚠️")
    assert all(len(p.encode()) <= 64 for p in callback_payloads(markup))

    voted = voting.open_strategy_vote(content, state, VALID_STRATEGY)
    assert len(callback_payloads(kb.vote_buttons(voted.vote, can_veto=True))) == 3
    assert len(callback_payloads(kb.vote_buttons(voted.vote, can_veto=False))) == 2


def test_player_actions_and_main_menu(content, game):
    player = game.players[0]
    assert PlayerCb(action="seen").pack() in callback_payloads(kb.player_actions(content, game, player))
    strategy_stage = to_stage(content, game, Stage.STRATEGY)
    payloads = callback_payloads(kb.player_actions(content, strategy_stage, strategy_stage.players[0]))
    assert PlayerCb(action="sentence", arg="vision").pack() in payloads
    assert PlayerCb(action="commit").pack() in payloads
    both = Member(user_id=1, name="H", position="P", roles=frozenset({Role.HOST, Role.PLAYER}), is_registered=True)
    buttons = [b.text for row in kb.main_menu(both).keyboard for b in row]
    assert kb.BTN_PANEL in buttons and kb.BTN_ACTIONS in buttons


def test_texts_escape_html_and_render_every_stage(content, game):
    hostile = game.model_copy(
        update={"players": (game.players[0].model_copy(update={"name": "<script>"}), *game.players[1:])}
    )
    assert "&lt;script&gt;" in texts.name_of(hostile, hostile.players[0].user_id)
    for stage in (Stage.EVENTS, Stage.UNPOPULAR, Stage.STRATEGY, Stage.REVEAL, Stage.FINISHED):
        state = to_stage(content, game, stage)
        assert texts.status_text(content, state, NOW)
        assert texts.host_panel(content, state, NOW)
    state = adopt(content, lifecycle.advance_stage(content, game, NOW), VALID_STRATEGY)
    assert "Индекс здоровья" in texts.metrics_block(content, state)
    assert texts.rules_text(content) and texts.status_text(content, None, NOW)


async def test_timer_manager_fires_warning_and_expiry():
    fired: list[tuple[int, bool]] = []

    async def on_fire(timer: Timer, warning: bool) -> None:
        fired.append((timer.id, warning))

    manager = TimerManager(on_fire, warning_minutes=1, clock=utc_now)
    manager.sync(Timer(id=1, label="t", deadline=utc_now() + timedelta(minutes=1, milliseconds=50)))
    await asyncio.sleep(0.2)
    assert fired == [(1, True)]

    manager.sync(Timer(id=2, label="t", deadline=utc_now() + timedelta(milliseconds=50)))
    await asyncio.sleep(0.2)
    assert fired[-1] == (2, False)
    manager.sync(None)
    await manager.shutdown()
