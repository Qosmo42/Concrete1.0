from aiogram import F, Router
from aiogram.filters import Command, CommandObject
from aiogram.types import CallbackQuery, LinkPreviewOptions, Message

from bot.db.repository import get_links_by_category, get_recent_links
from bot.keyboards import BTN_CATEGORIES, BTN_HELP, BTN_LIST, categories_keyboard
from bot.services.ai_service import CATEGORIES

router = Router()
NO_PREVIEW = LinkPreviewOptions(is_disabled=True)


def format_links(links) -> str:
    return "\n\n".join(
        f"{i}. {link.title}\n🏷 {link.category} · {link.created_at:%d.%m.%Y}\n🔗 {link.url}"
        for i, link in enumerate(links, 1)
    )


@router.message(Command("list"))
@router.message(F.text == BTN_LIST)
async def cmd_list(message: Message):
    links = await get_recent_links(message.from_user.id)
    if not links:
        await message.answer("Пока ничего не сохранено. Пришли ссылку на статью.")
        return
    await message.answer(format_links(links), link_preview_options=NO_PREVIEW)


@router.message(Command("category"))
async def cmd_category(message: Message, command: CommandObject):
    available = {c.lower(): c for c in CATEGORIES}

    if not command.args or command.args.strip().lower() not in available:
        await message.answer("Выбери категорию:", reply_markup=categories_keyboard())
        return

    category = available[command.args.strip().lower()]
    links = await get_links_by_category(message.from_user.id, category)
    if not links:
        await message.answer(f"В категории «{category}» пока пусто.")
        return
    await message.answer(format_links(links), link_preview_options=NO_PREVIEW)


@router.message(F.text == BTN_CATEGORIES)
async def btn_categories(message: Message):
    await message.answer("Выбери категорию:", reply_markup=categories_keyboard())


@router.callback_query(F.data.startswith("cat:"))
async def on_category(callback: CallbackQuery):
    await callback.answer()  # убирает «часики» на кнопке
    index = int(callback.data.split(":")[1])
    if index >= len(CATEGORIES):
        return
    category = CATEGORIES[index]
    links = await get_links_by_category(callback.from_user.id, category)
    if not links:
        await callback.message.answer(f"В категории «{category}» пока пусто.")
        return
    await callback.message.answer(
        f"🏷 {category}\n\n" + format_links(links),
        link_preview_options=NO_PREVIEW,
    )


@router.message(Command("help"))
@router.message(F.text == BTN_HELP)
async def cmd_help(message: Message):
    await message.answer(
        "Просто пришли ссылку на статью, и я сделаю краткий пересказ, "
        "выделю главные мысли и сохраню её.\n\n"
        "📚 Мои ссылки: последние сохранённые\n"
        "🏷 По категориям: фильтр по теме"
    )