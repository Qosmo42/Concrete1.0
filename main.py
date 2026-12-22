import asyncio
import logging

from aiogram import Bot, Dispatcher

import config
from bot.db.database import init_db
from bot.handlers import start, links, library
from aiogram.types import BotCommand


async def main():
	logging.basicConfig(level=logging.INFO)

	bot = Bot(token=config.TELEGRAM_BOT_TOKEN)
	dp = Dispatcher()
	dp.include_router(start.router)
	dp.include_router(library.router)
	dp.include_router(links.router)

	logging.info("Бот запущен")
	await init_db()
	await bot.set_my_commands([
        BotCommand(command="start", description="Главное меню"),
        BotCommand(command="list", description="Последние ссылки"),
        BotCommand(command="category", description="Ссылки по категории"),
        BotCommand(command="help", description="Помощь"),
    ])
	await dp.start_polling(bot)


if __name__ == "__main__":
	asyncio.run(main())
