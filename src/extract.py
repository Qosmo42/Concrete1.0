import csv
import json
from collections.abc import Iterator
from pathlib import Path

from .config import COLUMNS, JSON_TABLES


def records(folder: Path, table: str) -> Iterator[tuple[dict, str]]:
    suffix = "jsonl" if table in JSON_TABLES else "csv"
    with (folder / f"{table}.{suffix}").open(encoding="utf-8-sig", newline="") as file:
        if table in JSON_TABLES:
            for line in file:
                try:
                    row = json.loads(line)
                    if not isinstance(row, dict):
                        raise ValueError("Expected JSON object")
                    yield row, ""
                except ValueError as exc:
                    yield {"raw": line.rstrip()}, str(exc)
        else:
            reader = csv.DictReader(file, strict=True)
            if reader.fieldnames != COLUMNS[table]:
                raise ValueError(f"{table}: unexpected CSV header")
            for row in reader:
                yield row, ""
