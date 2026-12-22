"""Outgoing messages produced by the service and their delivery to Telegram."""

import asyncio
import logging
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError, TelegramRetryAfter
from aiogram.types import BufferedInputFile, InlineKeyboardMarkup

logger = logging.getLogger(__name__)

TELEGRAM_TEXT_LIMIT = 4000
TELEGRAM_CAPTION_LIMIT = 1000
MAX_SEND_ATTEMPTS = 3


@dataclass(frozen=True)
class Outgoing:
    user_ids: tuple[int, ...]
    text: str
    markup: InlineKeyboardMarkup | None = None
    document: tuple[str, bytes] | None = None


def split_text(text: str, limit: int = TELEGRAM_TEXT_LIMIT) -> list[str]:
    """Split on line boundaries so no chunk exceeds Telegram's message limit."""
    chunks: list[str] = []
    current = ""
    for line in text.split("\n"):
        while len(line) > limit:
            if current:
                chunks.append(current)
                current = ""
            chunks.append(line[:limit])
            line = line[limit:]
        candidate = f"{current}\n{line}" if current else line
        if len(candidate) > limit:
            chunks.append(current)
            current = line
        else:
            current = candidate
    if current:
        chunks.append(current)
    return chunks or [""]


class Deliverer:
    def __init__(self, bot: Bot) -> None:
        self._bot = bot

    async def deliver(self, messages: Iterable[Outgoing]) -> None:
        for message in messages:
            for user_id in dict.fromkeys(message.user_ids):
                await self._send(user_id, message)

    async def _send(self, user_id: int, message: Outgoing) -> None:
        try:
            if message.document is not None:
                filename, payload = message.document
                await self._with_retry(
                    lambda: self._bot.send_document(
                        user_id,
                        BufferedInputFile(payload, filename=filename),
                        caption=message.text[:TELEGRAM_CAPTION_LIMIT] or None,
                        reply_markup=message.markup,
                    )
                )
                return
            chunks = split_text(message.text)
            for index, chunk in enumerate(chunks):
                markup = message.markup if index == len(chunks) - 1 else None
                await self._with_retry(
                    lambda text=chunk, keyboard=markup: self._bot.send_message(user_id, text, reply_markup=keyboard)
                )
        except TelegramForbiddenError:
            logger.warning("User %s has blocked the bot or never started it", user_id)
        except TelegramAPIError:
            logger.exception("Failed to deliver a message to %s", user_id)

    @staticmethod
    async def _with_retry(call: Callable[[], Awaitable[object]]) -> None:
        """Respect Telegram flood control instead of silently dropping the message."""
        for attempt in range(1, MAX_SEND_ATTEMPTS + 1):
            try:
                await call()
                return
            except TelegramRetryAfter as exc:
                if attempt == MAX_SEND_ATTEMPTS:
                    raise
                logger.warning("Flood control: retrying in %s s", exc.retry_after)
                await asyncio.sleep(exc.retry_after)
