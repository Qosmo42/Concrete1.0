import logging

from backend.app.core.config import settings


def configure_logging() -> None:

    logging.basicConfig(
        level=getattr(logging, settings.log_level),
        format=("%(asctime)s | %(levelname)s | %(name)s | %(message)s"),
        datefmt="%Y-%m-%d %H:%M:%S",
    )


def get_logger(name: str) -> logging.Logger:

    return logging.getLogger(name)
