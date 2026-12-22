"""Entry point: ``python -m support_game``."""

import asyncio
import logging
import sys

from pydantic import ValidationError

from support_game.bot.app import run
from support_game.content.loader import ContentError
from support_game.settings import Settings


def main() -> int:
    try:
        settings = Settings()
    except ValidationError as exc:
        print(f"Не задана конфигурация (нужен BOT_TOKEN в .env или окружении):\n{exc}", file=sys.stderr)
        return 2
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    try:
        asyncio.run(run(settings))
    except ContentError as exc:
        logging.getLogger("support_game").error("%s", exc)
        return 2
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
