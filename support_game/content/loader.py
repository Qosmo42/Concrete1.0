from pathlib import Path

import yaml
from pydantic import ValidationError

from support_game.content.models import GameContent


class ContentError(Exception):
    """Raised when the game configuration file is missing or invalid."""


def load_content(path: Path) -> GameContent:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise ContentError(f"Файл с игровым контентом не найден: {path}") from exc
    except yaml.YAMLError as exc:
        raise ContentError(f"Ошибка синтаксиса YAML в {path}: {exc}") from exc

    if not isinstance(raw, dict):
        raise ContentError(f"{path}: ожидался YAML-словарь на верхнем уровне")
    try:
        return GameContent.model_validate(raw)
    except ValidationError as exc:
        raise ContentError(f"{path}: некорректный игровой контент\n{exc}") from exc
