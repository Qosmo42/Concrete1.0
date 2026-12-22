import random
from datetime import UTC, datetime
from pathlib import Path

import pytest

from support_game.content.loader import load_content
from support_game.content.models import GameContent
from support_game.game.lifecycle import new_game
from support_game.game.models import GameState, Participant

ROOT = Path(__file__).resolve().parent.parent
NOW = datetime(2030, 1, 15, 10, 0, tzinfo=UTC)


@pytest.fixture(scope="session")
def content() -> GameContent:
    return load_content(ROOT / "config" / "game.yaml")


def participants(count: int) -> list[Participant]:
    return [
        Participant(user_id=100 + i, username=f"player_{i}", name=f"Игрок {i}", position="Тимлид")
        for i in range(1, count + 1)
    ]


@pytest.fixture
def game(content: GameContent) -> GameState:
    return new_game(content, participants(5), random.Random(42), NOW)
