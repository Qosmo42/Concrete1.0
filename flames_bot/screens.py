"""One-message UI: every screen is a single image-card message (photo + caption + inline buttons) edited in place."""
from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from telegram import Bot, InlineKeyboardMarkup, InputMediaPhoto
from telegram.constants import ParseMode
from telegram.error import BadRequest, TelegramError

log = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parent.parent
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")   # static image cards only (no gif / video)
CAPTION_LIMIT = 1024


def clip(text: str) -> str:
    return text if len(text) <= CAPTION_LIMIT else text[: CAPTION_LIMIT - 1].rstrip() + "…"


@dataclass(frozen=True)
class MediaFile:
    path: Path
    cache_key: str


ASSETS = ROOT / "assets"


def resolve(key: str, scenes: Path = ASSETS, custom: Path = ASSETS / "custom") -> Optional[MediaFile]:
    """Images are read straight from assets/<key>.jpg (assets/custom/<key>.* wins; assets/scenes/<key>.* is the fallback)."""
    for folder in (custom, scenes, ASSETS / "scenes"):
        for ext in IMAGE_EXT:
            p = folder / f"{key}{ext}"
            if p.is_file():
                st = p.stat()
                return MediaFile(p, f"{key}:{folder.name}:{st.st_size}:{int(st.st_mtime)}")
    return None


def _file_id(msg) -> Optional[str]:
    if getattr(msg, "photo", None):
        return msg.photo[-1].file_id
    if getattr(msg, "document", None):
        return msg.document.file_id
    return None


class Screens:
    def __init__(self, adb, scenes: Path = ASSETS, custom: Path = ASSETS / "custom") -> None:
        self.adb, self.scenes, self.custom = adb, scenes, custom

    async def show(self, bot: Bot, chat_id: int, message_id: Optional[int], key: str, caption: str,
                   markup: Optional[InlineKeyboardMarkup], *, same_media: bool = False) -> int:
        """Show scene `key`. Edits `message_id` in place (or sends a new message). Returns the message id."""
        caption = clip(caption)
        mf = resolve(key, self.scenes, self.custom)
        if mf is None:  # no artwork at all: degrade to a text-only caption edit/send
            return await self._text_only(bot, chat_id, message_id, caption, markup)
        file_id = await self.adb.media_get(mf.cache_key)
        for attempt in (0, 1):
            ref = file_id if (file_id and attempt == 0) else mf.path
            try:
                msg = await self._deliver(bot, chat_id, message_id, mf, ref, caption, markup, same_media and bool(message_id))
            except BadRequest as exc:
                text = str(exc).lower()
                if "not modified" in text:
                    return message_id or 0
                if file_id and attempt == 0 and ("file" in text and ("identifier" in text or "remote" in text or "wrong" in text)):
                    await self.adb.media_del(mf.cache_key)  # stale file_id: re-upload once
                    file_id = None
                    continue
                if message_id and ("message to edit not found" in text or "can't be edited" in text or "message_id_invalid" in text):
                    message_id = None
                    continue
                log.warning("Telegram rejected screen %r (%s): showing the text only", key, exc)
                return await self._degrade(bot, chat_id, message_id, caption, markup)
            except TelegramError as exc:        # timeouts / network hiccups while uploading the artwork
                if attempt == 0:
                    log.warning("Screen %r failed once (%s: %s), retrying", key, type(exc).__name__, exc)
                    continue
                log.warning("Screen %r failed again (%s: %s): showing the text only", key, type(exc).__name__, exc)
                return await self._degrade(bot, chat_id, message_id, caption, markup)
            if msg is True or msg is None:
                return message_id or 0
            if not file_id or ref is mf.path:
                fid = _file_id(msg)
                if fid:
                    await self.adb.media_set(mf.cache_key, fid)
            return msg.message_id
        raise RuntimeError("could not show screen " + key)

    async def _degrade(self, bot, chat_id, message_id, caption, markup) -> int:
        """Last resort: keep the menu usable even if the artwork can't be swapped (edit caption + buttons only)."""
        try:
            return await self._text_only(bot, chat_id, message_id, caption, markup)
        except TelegramError:
            msg = await bot.send_message(chat_id, caption, parse_mode=ParseMode.HTML, reply_markup=markup)
            return msg.message_id

    async def _deliver(self, bot, chat_id, message_id, mf: MediaFile, ref, caption, markup, caption_only):
        kw = dict(parse_mode=ParseMode.HTML, reply_markup=markup)
        if message_id and caption_only:
            return await bot.edit_message_caption(chat_id=chat_id, message_id=message_id, caption=caption, **kw)
        if message_id:
            media = InputMediaPhoto(media=ref, caption=caption, parse_mode=ParseMode.HTML)
            return await bot.edit_message_media(chat_id=chat_id, message_id=message_id, media=media, reply_markup=markup)
        return await bot.send_photo(chat_id, photo=ref, caption=caption, **kw)

    async def show_bytes(self, bot: Bot, chat_id: int, message_id: Optional[int], data: bytes, filename: str,
                         caption: str, markup: Optional[InlineKeyboardMarkup]) -> int:
        """Show a freshly generated image (the result card). Not cached: every card is unique."""
        caption = clip(caption)
        try:
            if message_id:
                media = InputMediaPhoto(media=data, caption=caption, parse_mode=ParseMode.HTML, filename=filename)
                msg = await bot.edit_message_media(chat_id=chat_id, message_id=message_id, media=media, reply_markup=markup)
            else:
                msg = await bot.send_photo(chat_id, photo=data, filename=filename, caption=caption,
                                           parse_mode=ParseMode.HTML, reply_markup=markup)
        except BadRequest as exc:
            if message_id and any(s in str(exc).lower() for s in ("message to edit not found", "can't be edited")):
                return await self.show_bytes(bot, chat_id, None, data, filename, caption, markup)
            raise
        return getattr(msg, "message_id", message_id or 0)

    @staticmethod
    async def _edit_caption(bot, chat_id, message_id, caption, markup):
        await bot.edit_message_caption(chat_id=chat_id, message_id=message_id, caption=caption, parse_mode=ParseMode.HTML, reply_markup=markup)

    @staticmethod
    async def _edit_text(bot, chat_id, message_id, caption, markup):
        await bot.edit_message_text(caption, chat_id=chat_id, message_id=message_id, parse_mode=ParseMode.HTML, reply_markup=markup)

    async def _text_only(self, bot, chat_id, message_id, caption, markup) -> int:
        if message_id:
            for edit in (self._edit_caption, self._edit_text):   # our messages normally carry media -> caption first
                try:
                    await edit(bot, chat_id, message_id, caption, markup)
                    return message_id
                except BadRequest as exc:
                    if "not modified" in str(exc).lower():
                        return message_id
        msg = await bot.send_message(chat_id, caption, parse_mode=ParseMode.HTML, reply_markup=markup)
        return msg.message_id
