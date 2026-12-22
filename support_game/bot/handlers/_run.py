"""Shared glue: run a service action, report rule violations to the user, deliver the result."""

import contextlib
from collections.abc import Awaitable, Callable

from aiogram.exceptions import TelegramBadRequest
from aiogram.types import CallbackQuery, InaccessibleMessage, InlineKeyboardMarkup, Message

from support_game.bot.outgoing import Deliverer
from support_game.bot.service import Messages
from support_game.game.models import GameError
from support_game.team.models import TeamError

Action = Callable[[], Awaitable[Messages]]
ALERT_LIMIT = 190


async def answer(callback: CallbackQuery, text: str | None = None, *, alert: bool = False) -> None:
    """Answer a callback; a stale or already-answered query must not block what follows."""
    with contextlib.suppress(TelegramBadRequest):
        await callback.answer(text[:ALERT_LIMIT] if text else None, show_alert=alert)


async def run_callback(callback: CallbackQuery, deliverer: Deliverer, action: Action, done: str | None = None) -> bool:
    try:
        messages = await action()
    except (GameError, TeamError) as exc:
        await answer(callback, str(exc), alert=True)
        return False
    # The state is already saved, so the broadcast must go out even if the answer fails.
    await answer(callback, done)
    await deliverer.deliver(messages)
    return True


async def edit_markup(message: Message | InaccessibleMessage | None, markup: InlineKeyboardMarkup | None) -> None:
    """Replace inline buttons; "message is not modified" / too-old messages are not worth failing over."""
    if not isinstance(message, Message):
        return
    with contextlib.suppress(TelegramBadRequest):
        await message.edit_reply_markup(reply_markup=markup)


async def drop_markup(callback: CallbackQuery) -> None:
    await edit_markup(callback.message, None)


async def delete_message(callback: CallbackQuery) -> None:
    if isinstance(callback.message, Message):
        with contextlib.suppress(TelegramBadRequest):
            await callback.message.delete()
