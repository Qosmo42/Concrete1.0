from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from models import Fragment


@dataclass(frozen=True)
class ValidationReport:
    """Результат перевірки ланцюжка фрагментів."""

    is_valid: bool
    errors: tuple[str, ...]


def assemble_chain(path: Sequence[Fragment]) -> str:
    """Склеює послідовність 6-значних фрагментів без дублювання 2-цифрових стиків."""
    if not path:
        return ""

    parts = [path[0].raw]
    for frag in path[1:]:
        parts.append(frag.raw[2:])
    return "".join(parts)


def validate_chain(
    path: Sequence[Fragment],
    *,
    expected_length: int = 6,
) -> ValidationReport:
    """Перевіряє формат фрагментів, унікальність ID і коректність усіх стиків."""
    errors: list[str] = []
    seen_ids: set[int] = set()

    for index, frag in enumerate(path):
        if len(frag.raw) != expected_length or not frag.raw.isdigit():
            errors.append(f"Позиція {index}: некоректний фрагмент {frag.raw!r}")

        if frag.id in seen_ids:
            errors.append(f"Позиція {index}: дублікат фрагмента з id={frag.id}")
        seen_ids.add(frag.id)

        if index > 0:
            prev = path[index - 1]
            if prev.end != frag.start:
                errors.append(
                    f"Позиція {index - 1} -> {index}: стик не збігається "
                    f"({prev.raw} закінчується на {prev.end}, а {frag.raw} починається на {frag.start})"
                )

    return ValidationReport(is_valid=not errors, errors=tuple(errors))


def expected_assembled_length(path: Sequence[Fragment]) -> int:
    """Очікувана довжина склеєного рядка для 6-значних фрагментів."""
    if not path:
        return 0
    return 6 + 4 * (len(path) - 1)