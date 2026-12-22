"""Project picker shared by players (own proposal) and the host (strategy vote)."""

from aiogram.types import CallbackQuery, Message

from support_game.bot import keyboards as kb
from support_game.bot import texts
from support_game.bot.callbacks import SelectCb
from support_game.bot.handlers._run import delete_message, edit_markup
from support_game.bot.service import GameService
from support_game.game.budget import mask_from_ids, pending_drop
from support_game.game.models import GameError


async def show_picker(
    message: Message, service: GameService, purpose: str, initial: tuple[str, ...], title: str
) -> None:
    state = service.active()
    lines = [f"<b>Игра №{service.id}</b>", title, texts.projects_catalogue(service.content, state)]
    drop = pending_drop(service.content, state)
    if drop is not None:
        lines.append(f"✂️ Событие {drop.label}: уберите ровно один проект из текущей стратегии.")
    lines.append("Нажимайте на проекты, чтобы добавить или убрать их.")
    mask = mask_from_ids(service.content, initial)
    await message.answer(
        "\n\n".join(lines), reply_markup=kb.for_game(service.id, kb.selection(service.content, state, purpose, mask))
    )


async def toggle(callback: CallbackQuery, data: SelectCb, service: GameService) -> None:
    try:
        state = service.active()
    except GameError as exc:
        await callback.answer(str(exc), show_alert=True)
        return
    projects = service.content.projects
    if not 0 <= data.index < len(projects):
        await callback.answer()
        return
    if projects[data.index].id in state.banned_projects:
        await callback.answer("Этот проект сейчас недоступен.", show_alert=True)
        return
    mask = data.mask ^ (1 << data.index)
    await callback.answer()
    await edit_markup(
        callback.message, kb.for_game(service.id, kb.selection(service.content, state, data.purpose, mask))
    )


async def close(callback: CallbackQuery) -> None:
    await callback.answer()
    await delete_message(callback)
