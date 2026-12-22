"""Small immutable helpers shared by engine modules."""

from collections.abc import Callable, Iterable

from support_game.game.models import GameError, GameState, Stage


def clean_text(raw: str, max_length: int, *, field: str = "Текст") -> str:
    text = (raw or "").strip()
    if not text:
        raise GameError(f"{field} не может быть пустым.")
    if len(text) > max_length:
        raise GameError(f"{field} слишком длинный: {len(text)} символов, максимум {max_length}.")
    return text


def require_stage(state: GameState, *stages: Stage) -> None:
    if state.stage not in stages:
        raise GameError("Это действие недоступно на текущем этапе игры.")


def require_no_vote(state: GameState) -> None:
    if state.vote is not None:
        raise GameError("Сначала завершите текущее голосование.")


def upsert[T](items: Iterable[T], new: T, same: Callable[[T], bool]) -> tuple[T, ...]:
    """Return a new tuple where the first item matching ``same`` is replaced by ``new`` (or appended)."""
    result: list[T] = []
    replaced = False
    for item in items:
        if not replaced and same(item):
            result.append(new)
            replaced = True
        else:
            result.append(item)
    if not replaced:
        result.append(new)
    return tuple(result)


def replace_where[T](items: Iterable[T], same: Callable[[T], bool], change: Callable[[T], T]) -> tuple[T, ...]:
    return tuple(change(item) if same(item) else item for item in items)
