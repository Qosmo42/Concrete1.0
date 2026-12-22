"""Wiring: storage, services, timers, routers and polling."""

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.fsm.storage.memory import MemoryStorage, SimpleEventIsolation
from aiogram.types import BotCommand

from support_game import db
from support_game.bot import forms
from support_game.bot.access import AccessMiddleware
from support_game.bot.handlers import common, fallback, host, player, team
from support_game.bot.outgoing import Deliverer
from support_game.bot.sessions import Sessions
from support_game.content.loader import load_content
from support_game.game.repository import GameRepository
from support_game.settings import Settings
from support_game.team.repository import TeamRepository

COMMANDS = [
    BotCommand(command="start", description="Начать / показать меню"),
    BotCommand(command="games", description="Мои игры"),
    BotCommand(command="newgame", description="Создать новую игру"),
    BotCommand(command="id", description="Мой Telegram User ID"),
    BotCommand(command="actions", description="Мои действия (игрок)"),
    BotCommand(command="card", description="Моя секретная карточка (игрок)"),
    BotCommand(command="status", description="Этап, таймер и показатели"),
    BotCommand(command="panel", description="Панель ведущего"),
    BotCommand(command="team", description="Команда и доступы (ведущий)"),
    BotCommand(command="report", description="Отчёт по игре (ведущий)"),
    BotCommand(command="cancel", description="Отменить ввод"),
    BotCommand(command="help", description="Правила игры"),
]


def build_dispatcher() -> Dispatcher:
    """Build the dispatcher. Module-level routers can be attached once per process."""
    dispatcher = Dispatcher(storage=MemoryStorage(), events_isolation=SimpleEventIsolation())
    dispatcher.message.outer_middleware(AccessMiddleware())
    dispatcher.callback_query.outer_middleware(AccessMiddleware())
    dispatcher.include_routers(common.router, team.router, host.router, player.router, forms.router, fallback.router)
    return dispatcher


async def run(settings: Settings) -> None:
    content = load_content(settings.game_file)
    bot = Bot(settings.bot_token.get_secret_value(), default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        connection = await db.connect(settings.db_path)
        deliverer = Deliverer(bot)
        sessions = Sessions(content, GameRepository(connection), TeamRepository(connection), deliverer)
        try:
            await bot.set_my_commands(COMMANDS)
            await sessions.restore()
            dispatcher = build_dispatcher()
            await dispatcher.start_polling(bot, sessions=sessions, deliverer=deliverer, close_bot_session=False)
        finally:
            await sessions.shutdown()
            await connection.close()
    finally:
        await bot.session.close()
