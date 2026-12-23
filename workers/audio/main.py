"""Read one alignment request from stdin. All times are VOICEVOX frames."""

import json
import sys
from dataclasses import asdict

from fit import Note, align


def run(request: object) -> dict:
    if (
        not isinstance(request, dict)
        or type(request.get("version")) is not int
        or request["version"] != 1
    ):
        raise ValueError("Expected an alignment request with version 1")
    reading = request.get("reading")
    if not isinstance(reading, str) or not 1 <= len(reading) <= 256:
        raise ValueError("Expected a kana reading of 1–256 characters")
    # Bound the recursive search to one phrase. Split longer scores at breaths.
    raw_notes = request.get("notes")
    if not isinstance(raw_notes, list) or not 1 <= len(raw_notes) <= 128:
        raise ValueError("Expected 1–128 notes")

    notes = []
    for raw in raw_notes:
        if not isinstance(raw, dict) or any(
            type(raw.get(field)) is not int for field in ("start", "end", "key")
        ):
            raise ValueError("Invalid notes: expected integer start, end and key")
        notes.append(Note(raw["start"], raw["end"], raw["key"]))

    result = align(reading, notes)
    if result is None:
        return {"status": "rewrite"}

    cost, assignments = result
    return {
        "status": "aligned",
        "cost": cost,
        "events": [
            {**asdict(note), "kana": kana, "mora": index}
            for note, kana, index in assignments
        ],
    }


if __name__ == "__main__":
    try:
        response = run(json.load(sys.stdin))
    except ValueError as error:
        sys.exit(str(error))
    json.dump(response, sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
