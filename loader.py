from __future__ import annotations

from pathlib import Path
from typing import Iterable

from models import Fragment


def load_fragments_from_lines(
    lines: Iterable[str],
    *,
    strict: bool = True,
) -> list[Fragment]:
    """Перетворює рядки на список Fragment із жорсткою перевіркою формату."""
    fragments: list[Fragment] = []
    next_id = 0

    for line_no, raw_line in enumerate(lines, start=1):
        cleaned = raw_line.strip()
        if not cleaned:
            continue

        if len(cleaned) != 6 or not cleaned.isdigit():
            message = (
                f"Рядок {line_no}: очікується 6-значне число з провідними нулями, "
                f"отримано {cleaned!r}"
            )
            if strict:
                raise ValueError(message)
            continue

        fragments.append(
            Fragment(
                id=next_id,
                raw=cleaned,
                start=cleaned[:2],
                end=cleaned[-2:],
            )
        )
        next_id += 1

    return fragments


def load_fragments_from_file(
    path: str | Path,
    *,
    encoding: str = "utf-8",
    strict: bool = True,
) -> list[Fragment]:
    """Завантажує фрагменти з текстового файлу."""
    file_path = Path(path)
    with file_path.open("r", encoding=encoding) as handle:
        return load_fragments_from_lines(handle, strict=strict)