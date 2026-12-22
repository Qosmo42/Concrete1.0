from aiogram.types import KeyboardButton, ReplyKeyboardMarkup
from aiogram.utils.keyboard import InlineKeyboardBuilder

from bot.services.ai_service import CATEGORIES

BTN_LIST = "📚 Мои ссылки"
BTN_CATEGORIES = "🏷 По категориям"
BTN_HELP = "ℹ️ Помощь"

main_menu = ReplyKeyboardMarkup(
	keyboard=[
		[KeyboardButton(text=BTN_LIST), KeyboardButton(text=BTN_CATEGORIES)],
		[KeyboardButton(text=BTN_HELP)],
	],
	resize_keyboard=True,
)


def categories_keyboard():
	builder = InlineKeyboardBuilder()
	for i, name in enumerate(CATEGORIES):
		builder.button(text=name, callback_data=f"cat:{i}")
	builder.adjust(2)
	return builder.as_markup()
