import re

from aiogram import F, Router
from aiogram.types import Message

from bot.utils.url_validator import InvalidURLError, validate_url
from bot.services.page_fetcher import FetchError, fetch_article
from bot.services.ai_service import AIError, analyze_article
from bot.db.repository import find_link_by_url, save_link

router = Router()

URL_PATTERN = re.compile(r"https?://\S+")


def format_result(title, url, category, summary, key_points) -> str:
    points = "\n".join(f"{i}. {p}" for i, p in enumerate(key_points, 1))
    return (
        f"📰 {title}\n"
        f"🔗 {url}\n"
        f"🏷 Категория: {category}\n\n"
        f"📝 Кратко:\n{summary}\n\n"
        f"💡 Главные мысли:\n{points}"
    )


@router.message(F.text)
async def handle_text(message: Message):
    match = URL_PATTERN.search(message.text)
    if not match:
        await message.answer("Пришли мне ссылку на статью, начинающуюся с http:// или https://")
        return

    url = match.group(0)

    try:
        url = await validate_url(url)
    except InvalidURLError as error:
        await message.answer(f"Не могу принять эту ссылку: {error}")
        return
    
    existing = await find_link_by_url(message.from_user.id, url)
    if existing:
        await message.answer(
            "♻️ Эта ссылка уже сохранена, вот готовый анализ:\n\n"
            + format_result(
                existing.title, existing.url, existing.category,
                existing.summary, existing.key_points,
            )
        )
        return
    
    status = await message.answer("Загружаю страницу...")

    try:
        article = await fetch_article(url)
    except FetchError as error:
        await status.edit_text(f"Не получилось: {error}")
        return

    await status.edit_text("Анализирую текст нейросетью...")

    try:
        analysis = await analyze_article(article["title"], article["text"])
    except AIError as error:
        await status.edit_text(f"Не получилось проанализировать: {error}")
        return
    
    await save_link(message.from_user.id, url, article["title"], analysis)

    await status.edit_text(
        format_result(
            article["title"], url, analysis["category"],
            analysis["summary"], analysis["key_points"],
        )
    )
