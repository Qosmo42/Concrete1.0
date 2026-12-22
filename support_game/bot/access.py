"""Resolve membership in the game selected by the command, the button or the form."""

from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.enums import ChatType
from aiogram.filters import Filter
from aiogram.types import CallbackQuery, Message, TelegramObject, User

from support_game.bot import keyboards as kb
from support_game.bot.sessions import Sessions
from support_game.team.models import Member, Role

Handler = Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]]


class AccessMiddleware(BaseMiddleware):
    async def __call__(self, handler: Handler, event: TelegramObject, data: dict[str, Any]) -> Any:
        user: User | None = data.get("event_from_user")
        chat = data.get("event_chat")
        if user is None or user.is_bot or chat is None or chat.type != ChatType.PRIVATE:
            return None
        sessions: Sessions = data["sessions"]

        if isinstance(event, CallbackQuery):
            raw = event.data or ""
            if raw.startswith("g:"):
                return await handler(event, data)
            game, separator, payload = raw.partition("|")
            if not separator or not game.isascii() or not game.isdecimal() or len(game) > 19:
                await event.answer("Кнопка устарела. Откройте игру через /games.", show_alert=True)
                return None
            game_id = int(game)
            if game_id >= 1 << 63 or not await self._attach(data, sessions, game_id, user.id):
                await event.answer("У вас нет доступа к этой игре.", show_alert=True)
                return None
            event = event.model_copy(update={"data": payload})
        elif isinstance(event, Message):
            text = event.text or ""
            fsm = await data["state"].get_data()
            form_game = fsm.get("game_id") if not text.startswith("/") and text not in kb.MENU_BUTTONS else None
            game_id = form_game or await sessions.selected(user.id)
            if game_id is not None:
                await self._attach(data, sessions, game_id, user.id)

        return await handler(event, data)

    @staticmethod
    async def _attach(data: dict[str, Any], sessions: Sessions, game_id: int, user_id: int) -> bool:
        member = await sessions.member(game_id, user_id)
        if member is None:
            return False
        data["member"] = member
        data["service"] = await sessions.get(game_id)
        return True


class HasRole(Filter):
    def __init__(self, role: Role) -> None:
        self._role = role

    async def __call__(self, event: TelegramObject, member: Member | None = None) -> bool:
        return member is not None and member.has(self._role)
