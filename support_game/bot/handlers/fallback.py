"""Catch-all for updates no other router handled (stale buttons, unknown text)."""

from aiogram import Router
from aiogram.types import CallbackQuery, Message

router = Router(name="fallback")


@router.callback_query()
async def unknown_callback(callback: CallbackQuery) -> None:
    await callback.answer("Кнопка устарела или недоступна для вашей роли.", show_alert=True)


@router.message()
async def unknown_message(message: Message) -> None:
    await message.answer("Не понял 🤔 Используйте кнопки меню или /help.")
