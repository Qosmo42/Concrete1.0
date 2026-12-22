from aiogram import Router
from aiogram.filters import CommandStart
from aiogram.types import Message
from bot.keyboards import main_menu

router = Router()


@router.message(CommandStart())
async def cmd_start(message: Message):
	await message.answer(
		"Привет!! Я AI Link Saver.\n\n"
		"Пришли мне ссылку на статью, и я сделаю краткое содержание, "
		"выделю главные мысли и сохраню всё в твою библиотеку."
	, reply_markup=main_menu)
