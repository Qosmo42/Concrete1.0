"""Prepared notes keep their absolute positions on the 93.75 Hz singing clock."""

from fit import morae


def build_notes(notes: list[dict], frames: int) -> list[tuple[int, str, int | None]]:
    events = []
    position = 0
    for note in notes:
        start, end = note["start_frame"], note["end_frame"]
        if not position <= start < end <= frames or not 0 <= note["key"] <= 127:
            raise ValueError("Invalid note timing or key")
        if start > position:
            events.append((start - position, "", None))
        events.append((end - start, note["kana"], note["key"]))
        position = end
    if not events or events[0][1] or position >= frames:
        raise ValueError("Singing requires a leading and trailing rest")
    events.append((frames - position, "", None))
    return events


def change_line(notes: list[dict], reading: str) -> list[dict]:
    return [
        {**note, "kana": kana} for note, kana in zip(notes, morae(reading), strict=True)
    ]


def splice[T](original: T, replacement: T, start: int, end: int) -> T:
    if not 0 <= start < end <= len(original) or end - start != len(replacement):
        raise ValueError("Replacement must preserve the original timeline")
    result = original.copy()
    result[start:end] = replacement
    return result
