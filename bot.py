"""FLAMES Love Calculator: entry point."""
from __future__ import annotations

import asyncio
import logging

from dotenv import load_dotenv
from telegram import BotCommand, BotCommandScopeAllGroupChats, BotCommandScopeAllPrivateChats
from telegram.ext import Application, CallbackQueryHandler, CommandHandler, MessageHandler, filters

load_dotenv()

from flames_bot import handlers  # noqa: E402
from flames_bot.config import Config  # noqa: E402
from flames_bot.db import AsyncDB, Database  # noqa: E402
from flames_bot.ratelimit import RateLimiter  # noqa: E402
from flames_bot.screens import Screens  # noqa: E402
from flames_bot import webserver  # noqa: E402

log = logging.getLogger("flames")


async def post_init(app: Application) -> None:
    me = await app.bot.get_me()
    log.info("Started as @%s", me.username)
    try:
        cmds = [BotCommand("start", "💖 Open FLAMES Love Calculator"), BotCommand("flames", "💕 /flames Name1 + Name2")]
        await app.bot.set_my_commands(cmds, scope=BotCommandScopeAllPrivateChats())
        await app.bot.set_my_commands(cmds, scope=BotCommandScopeAllGroupChats())
        await app.bot.set_my_short_description("💕 FLAMES Love Calculator: are you Friends, Lovers, Affection, Marriage, Enemies or Siblings?")
        await app.bot.set_my_description(
            "💕 FLAMES Love Calculator\n\nEnter two names and discover the magical connection between them! "
            "Anime-style result cards, daily challenge, English & தமிழ். Tap START ❤️")
    except Exception:
        log.warning("Could not set bot profile texts", exc_info=True)


async def post_shutdown(app: Application) -> None:
    app.bot_data["deps"].adb.db.close()


def main() -> None:
    cfg = Config.from_env()
    logging.basicConfig(format="%(asctime)s %(levelname)s %(name)s: %(message)s", level=getattr(logging, cfg.log_level, logging.INFO))
    logging.getLogger("httpx").setLevel(logging.WARNING)
    if cfg.ephemeral_disk_risk:
        log.warning("No persistent volume: stats and the media cache reset on every redeploy (the game itself still works). "
                    "Attach a persistent disk (Render) / volume (Railway) and set DB_PATH to keep them.")
    webserver.start_from_env()   # Render web service: answer health checks on $PORT and keep the free instance awake
    adb = AsyncDB(Database(cfg.db_path))
    app = (Application.builder().token(cfg.token).concurrent_updates(True)
           .connect_timeout(20).read_timeout(40).write_timeout(40).pool_timeout(20)
           .post_init(post_init).post_shutdown(post_shutdown).build())
    app.bot_data["deps"] = handlers.Deps(cfg, adb, Screens(adb), RateLimiter(), asyncio.Semaphore(2))

    private = filters.ChatType.PRIVATE
    app.add_handler(CommandHandler("start", handlers.start))            # private chats AND groups
    app.add_handler(CommandHandler("flames", handlers.flames_cmd))
    app.add_handler(CallbackQueryHandler(handlers.on_button, pattern=r"^(go|lang|guess|del):"))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handlers.on_text))   # groups: only replies to the bot screen are used
    app.add_handler(MessageHandler(private & ~filters.TEXT & ~filters.COMMAND & ~filters.StatusUpdate.ALL, handlers.on_other))
    app.add_error_handler(handlers.on_error)
    app.run_polling(allowed_updates=["message", "callback_query"], drop_pending_updates=True)


if __name__ == "__main__":
    main()
