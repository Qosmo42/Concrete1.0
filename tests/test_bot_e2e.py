"""Telegram-level end-to-end tests: real dispatcher, middleware, filters and FSM; the Bot API is recorded."""

import itertools
from datetime import UTC, datetime
from typing import Any

import pytest
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.base import BaseSession
from aiogram.enums import ParseMode
from aiogram.methods import AnswerCallbackQuery, SendDocument, SendMessage, TelegramMethod
from aiogram.types import CallbackQuery, Chat, Contact, InlineKeyboardMarkup, Message, Update, User

from support_game import db
from support_game.bot.app import build_dispatcher
from support_game.bot.callbacks import (
    CUSTOM_SURPRISE,
    OP_SUBMIT,
    OP_TOGGLE,
    VETO,
    AdjustCb,
    ConfirmCb,
    HostCb,
    PlayerCb,
    SelectCb,
    SessionCb,
    SurpriseCb,
    TeamCb,
    VoteCb,
)
from support_game.bot.keyboards import BTN_GAMES, BTN_NEW_GAME
from support_game.bot.outgoing import Deliverer
from support_game.bot.sessions import Sessions
from support_game.game.budget import mask_from_ids
from support_game.game.models import Stage
from support_game.game.repository import GameRepository
from support_game.team.models import MemberSpec, Role
from support_game.team.repository import TeamRepository

HOST = User(id=1, is_bot=False, first_name="Host", username="host_user")
STRANGER = User(id=999, is_bot=False, first_name="Stranger", username="stranger_x")
PLAYERS = [User(id=100 + i, is_bot=False, first_name=f"P{i}", username=f"player_{i}") for i in range(1, 6)]


class RecordingSession(BaseSession):
    def __init__(self) -> None:
        super().__init__()
        self.requests: list[TelegramMethod[Any]] = []

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        self.requests.append(method)
        if method.__returning__ is bool:
            return True
        chat_id = int(getattr(method, "chat_id", 0) or 0)
        return Message(
            message_id=len(self.requests),
            date=datetime.now(UTC),
            chat=Chat(id=chat_id, type="private"),
            text=getattr(method, "text", None),
        )

    async def stream_content(self, *args: Any, **kwargs: Any):  # pragma: no cover - not used by the bot
        raise NotImplementedError

    async def close(self) -> None:
        return None


class Harness:
    def __init__(self, dispatcher, bot, session, deps) -> None:
        self.dispatcher, self.bot, self.session, self.deps = dispatcher, bot, session, deps
        self._update_id = 0

    def _next_id(self) -> int:
        self._update_id += 1
        return self._update_id

    async def send(self, user: User, text: str | None = None, *, contact: Contact | None = None) -> None:
        message = Message(
            message_id=self._next_id(),
            date=datetime.now(UTC),
            chat=Chat(id=user.id, type="private"),
            from_user=user,
            text=text,
            contact=contact,
        )
        await self.dispatcher.feed_update(self.bot, Update(update_id=self._update_id, message=message), **self.deps)

    async def press(self, user: User, data: Any, *, game_id: int | None = None) -> None:
        payload = data if isinstance(data, str) else data.pack()
        if not isinstance(data, (str, SessionCb)):
            payload = f"{game_id or self.service.id}|{payload}"
        message = Message(message_id=1, date=datetime.now(UTC), chat=Chat(id=user.id, type="private"), text="…")
        query = CallbackQuery(
            id=str(self._next_id()), from_user=user, chat_instance="ci", data=payload, message=message
        )
        await self.dispatcher.feed_update(
            self.bot, Update(update_id=self._update_id, callback_query=query), **self.deps
        )

    def texts_to(self, user: User) -> list[str]:
        return [
            r.text if isinstance(r, SendMessage) else (r.caption or "")
            for r in self.session.requests
            if isinstance(r, SendMessage | SendDocument) and int(r.chat_id) == user.id
        ]

    def last_to(self, user: User) -> str:
        return self.texts_to(user)[-1]

    def alerts(self) -> list[str]:
        return [r.text or "" for r in self.session.requests if isinstance(r, AnswerCallbackQuery)]

    def documents_to(self, user: User) -> list[SendDocument]:
        return [r for r in self.session.requests if isinstance(r, SendDocument) and int(r.chat_id) == user.id]

    def button(self, user: User, prefix: str) -> str:
        for request in reversed(self.session.requests):
            if not isinstance(request, SendMessage) or int(request.chat_id) != user.id:
                continue
            if isinstance(request.reply_markup, InlineKeyboardMarkup):
                for row in request.reply_markup.inline_keyboard:
                    for button in row:
                        if button.callback_data and button.callback_data.startswith(prefix):
                            return button.callback_data
        raise AssertionError(f"Button with prefix {prefix} not found")


BOT_IDS = itertools.count(1000)


@pytest.fixture(scope="session")
def dispatcher():
    # Routers are module-level singletons, so one dispatcher serves every test.
    return build_dispatcher()


@pytest.fixture
async def harness(content, dispatcher):
    connection = await db.connect(":memory:")
    session = RecordingSession()
    bot = Bot(f"{next(BOT_IDS)}:TEST", session=session, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    deliverer = Deliverer(bot)
    sessions = Sessions(content, GameRepository(connection), TeamRepository(connection), deliverer)
    h = Harness(dispatcher, bot, session, {"sessions": sessions, "deliverer": deliverer})
    h.service = await sessions.create(MemberSpec(user_id=HOST.id, name="Ведущий", position="Тимлид", roles={Role.HOST}))
    for user in PLAYERS:
        await h.service.add_member(
            MemberSpec(user_id=user.id, name=f"Игрок {user.id}", position="Аналитик", roles={Role.PLAYER})
        )
    yield h
    await sessions.shutdown()
    await connection.close()


async def start_everyone(h: Harness) -> None:
    await h.send(HOST, "/start")
    for player in PLAYERS:
        await h.send(player, "/start")


async def vote_all(h: Harness, choice: str = "yes") -> None:
    vote_id = h.service.state.vote.id
    for player in PLAYERS:
        await h.press(player, VoteCb(vote_id=vote_id, choice=choice))


async def test_access_control(harness):
    h = harness
    await h.send(HOST, "/start")
    assert "Панель ведущего" in h.last_to(HOST)
    await h.send(STRANGER, "/start")
    assert str(STRANGER.id) in h.last_to(STRANGER)
    assert not any("Попытка входа" in text for text in h.texts_to(HOST))
    await h.press(STRANGER, SessionCb(action="open", value=h.service.id))
    assert "нет доступа" in h.alerts()[-1]
    await h.press(HOST, HostCb(action="start").pack())
    assert "устарела" in h.alerts()[-1]
    await h.press(STRANGER, HostCb(action="start"))
    assert "нет доступа" in h.alerts()[-1]

    await h.send(PLAYERS[0], "/start")
    await h.send(PLAYERS[0], "/panel")
    assert "Не понял" in h.last_to(PLAYERS[0])
    await h.press(PLAYERS[0], HostCb(action="start"))
    assert "недоступна" in h.alerts()[-1]
    await h.send(PLAYERS[0], "/actions")
    assert "нет активной игры" in h.last_to(PLAYERS[0])


async def test_team_commands(harness):
    h = harness
    await h.send(HOST, "/start")
    await h.send(HOST, "/team")
    assert "Команда" in h.last_to(HOST)
    await h.press(HOST, TeamCb(action="add"))
    await h.send(HOST, contact=Contact(phone_number="000", first_name="Без ID"))
    assert "нет Telegram User ID" in h.last_to(HOST)
    await h.send(HOST, contact=Contact(phone_number="000", first_name="Участник", user_id=1111))
    assert "Участник" in h.last_to(HOST)
    await h.send(HOST, "| Аналитик")
    assert "Участник · Аналитик" in h.last_to(HOST)

    await h.send(HOST, "/team_add")
    await h.send(HOST, "1111")
    assert "уже есть" in h.last_to(HOST)
    await h.send(HOST, "/cancel")
    await h.send(HOST, "/team_role 1111 наблюдатель")
    assert "наблюдатель" in h.last_to(HOST)
    await h.send(HOST, "/team_remove 1111")
    assert "1111" not in h.last_to(HOST)
    await h.send(HOST, "/team_remove")
    assert "Формат" in h.last_to(HOST)


async def test_two_games_with_same_player_are_isolated(harness):
    h = harness
    await start_everyone(h)
    first = h.service
    await h.press(HOST, HostCb(action="start"))
    old_card = h.button(PLAYERS[0], f"{first.id}|p:seen")
    await h.send(STRANGER, "/start")
    await h.send(STRANGER, BTN_NEW_GAME)
    await h.send(STRANGER, "Ведущий второй игры | Тимлид")
    second_id = await h.deps["sessions"].selected(STRANGER.id)
    assert second_id != first.id
    second = await h.deps["sessions"].get(second_id)
    new_players = [PLAYERS[0], *(User(id=201 + i, is_bot=False, first_name=f"P{i}") for i in range(1, 5))]
    for user in new_players:
        await h.press(STRANGER, TeamCb(action="add"), game_id=second.id)
        await h.send(STRANGER, str(user.id))
        await h.send(STRANGER, f"Игрок {user.id} | Руководитель группы")
        await h.send(user, "/start")
    await h.press(STRANGER, HostCb(action="start"), game_id=second.id)

    shared = new_players[0]
    await h.send(shared, BTN_GAMES)
    await h.press(shared, h.button(shared, f"g:open:{second.id}"))
    await h.press(shared, old_card)
    assert first.state.player(shared.id).card_seen
    assert not second.state.player(shared.id).card_seen
    await h.send(shared, "/status")
    assert f"Игра №{second.id}" in h.last_to(shared)
    await h.press(STRANGER, HostCb(action="timer_stop"), game_id=first.id)
    assert "нет доступа" in h.alerts()[-1]
    await h.press(STRANGER, HostCb(action="timer_stop"), game_id=second.id)
    assert first.state.timer is not None and second.state.timer is None
    assert not any(f"Игра №{second.id}" in text for text in h.texts_to(PLAYERS[1]))
    assert not any(f"Игра №{first.id}" in text for text in h.texts_to(new_players[1]))

    await h.press(HOST, SurpriseCb(surprise_id=CUSTOM_SURPRISE))
    old_cancel = h.button(HOST, f"{first.id}|f:cancel:")
    await h.press(HOST, SurpriseCb(surprise_id=CUSTOM_SURPRISE))
    await h.press(HOST, old_cancel)
    assert "устарела" in h.alerts()[-1]
    await h.send(HOST, "Изменение только в первой игре")
    assert first.state.surprises[-1].text == "Изменение только в первой игре"
    assert not second.state.surprises


async def test_full_game_through_telegram(harness, content):
    h = harness
    await start_everyone(h)
    p1, p2, p3 = PLAYERS[0], PLAYERS[1], PLAYERS[2]

    await h.press(HOST, HostCb(action="start"))
    assert any("Секретная карточка" in t for t in h.texts_to(p1))
    await h.press(p1, PlayerCb(action="seen"))
    await h.send(p1, "/card")
    assert "Секретная карточка" in h.last_to(p1)
    await h.send(HOST, "/status")
    assert "Этап" in h.last_to(HOST)

    await h.press(HOST, HostCb(action="ask_next"))
    await h.press(HOST, ConfirmCb(action="next"))
    assert h.service.state.stage is Stage.BUDGET

    await h.press(p1, PlayerCb(action="propose"))
    assert "инвестиционная стратегия" in h.last_to(p1)
    await h.press(p1, SelectCb(purpose="prop", mask=0, op=OP_TOGGLE, index=0))
    over_budget = (1 << len(content.projects)) - 1
    await h.press(p1, SelectCb(purpose="prop", mask=over_budget, op=OP_SUBMIT))
    assert "превышает бюджет" in h.alerts()[-1]
    mask = mask_from_ids(content, ("ai", "knowledge_base", "routing"))
    await h.press(p1, SelectCb(purpose="prop", mask=mask, op=OP_SUBMIT))
    await h.press(p1, h.button(p1, f"{h.service.id}|f:skip:"))
    assert "Предложение" in h.last_to(p2)

    await h.press(HOST, HostCb(action="strategy"))
    await h.press(HOST, SelectCb(purpose="strat", mask=mask, op=OP_SUBMIT))
    assert "Голосование" in h.last_to(p1)
    await h.press(p1, PlayerCb(action="vote"))
    await vote_all(h)
    assert h.service.state.strategy_adopted

    await h.press(HOST, ConfirmCb(action="next"))
    await h.press(HOST, HostCb(action="event"))
    assert "Бюджетный апокалипсис" in h.last_to(p1)
    await h.press(p2, PlayerCb(action="event"))
    await h.send(p2, "Убрать маршрутизацию")
    await h.send(p2, "Вложиться в ИИ")
    assert "Убрать маршрутизацию" in h.last_to(p1)

    await h.press(HOST, HostCb(action="decision"))
    await h.send(HOST, "Убираем маршрутизацию")
    await h.send(HOST, "Фокус на ИИ")
    await h.press(p3, VoteCb(vote_id=h.service.state.vote.id, choice=VETO))
    await h.send(p3, "Оставить маршрутизацию, убрать базу знаний")
    assert "Вето" in h.last_to(p1)
    assert h.service.state.player(p3.id).veto_used

    await h.press(HOST, HostCb(action="surprise"))
    await h.press(HOST, SurpriseCb(surprise_id=CUSTOM_SURPRISE))
    await h.send(HOST, "Появился новый регулятор")
    assert "Появился новый регулятор" in h.last_to(p1)
    await h.press(HOST, SurpriseCb(surprise_id="new_channel"))
    await h.press(HOST, HostCb(action="adjust"))
    await h.press(HOST, AdjustCb(metric="team", delta=5))
    assert "Оценка ведущего" in h.last_to(p1)
    await h.press(HOST, HostCb(action="timer_plus"))
    await h.press(HOST, HostCb(action="timer_stop"))
    await h.press(HOST, HostCb(action="panel"))
    await h.press(HOST, HostCb(action="report"))
    assert h.documents_to(HOST)

    await h.press(HOST, ConfirmCb(action="next"))
    assert "откажитесь от одного проекта" in h.alerts()[-1]
    await h.press(HOST, SelectCb(purpose="strat", mask=mask_from_ids(content, ("ai", "routing")), op=OP_SUBMIT))
    await vote_all(h)
    assert h.service.state.strategy == ("ai", "routing")

    await h.press(HOST, ConfirmCb(action="next"))
    assert h.service.state.stage is Stage.UNPOPULAR
    await h.press(p1, PlayerCb(action="unpopular"))
    await h.send(p1, "Отказаться от индивидуальных KPI")
    await h.press(HOST, HostCb(action="speaker"))
    await h.press(p2, PlayerCb(action="question"))
    await h.send(p2, "А как же мотивация?")
    assert "А как же мотивация?" in h.last_to(p1)

    await h.press(HOST, ConfirmCb(action="next"))
    await h.press(p1, PlayerCb(action="sentence", arg="vision"))
    await h.send(p1, "проактивной")
    await h.press(HOST, HostCb(action="sentence", arg="vision"))
    await h.send(HOST, "проактивной и человечной")
    await vote_all(h)
    await h.press(p1, PlayerCb(action="commit"))
    await h.send(p1, "базу знаний")

    await h.press(HOST, ConfirmCb(action="next"))
    await h.press(p1, PlayerCb(action="reflect"))
    await h.send(p1, "Продвигал автоматизацию")
    await h.press(HOST, ConfirmCb(action="next"))
    assert h.service.state.is_finished
    assert h.documents_to(p1)


async def test_forms_cancel_and_validation(harness):
    h = harness
    await start_everyone(h)
    await h.press(HOST, HostCb(action="start"))
    await h.press(HOST, HostCb(action="surprise"))
    await h.press(HOST, SurpriseCb(surprise_id=CUSTOM_SURPRISE))
    await h.send(HOST, "x" * 5000)
    assert "не длиннее" in h.last_to(HOST)
    await h.send(HOST, "/cancel")
    assert "отменён" in h.last_to(HOST)
    await h.press(HOST, SurpriseCb(surprise_id=CUSTOM_SURPRISE))
    await h.press(HOST, h.button(HOST, f"{h.service.id}|f:cancel:"))
    await h.send(HOST, "просто текст")
    assert "Не понял" in h.last_to(HOST)
    await h.press(PLAYERS[0], PlayerCb(action="unpopular"))
    assert "недоступно" in h.alerts()[-1]
    await h.send(HOST, "/abort")
    await h.press(HOST, ConfirmCb(action="abort"))
    assert h.service.state.is_finished
