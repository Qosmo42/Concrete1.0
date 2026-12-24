"""Keep the previous completed run available until a new one is ready."""

import json
from pathlib import Path
from tempfile import NamedTemporaryFile

from .settings import RESULTS


def save_results(payload, path=RESULTS):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(
        dir=path.parent, delete=False, encoding="utf-8", mode="w"
    ) as file:
        temp = Path(file.name)
    try:
        temp.write_text(
            json.dumps(payload, allow_nan=False, ensure_ascii=False), encoding="utf-8"
        )
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def load_results(path=RESULTS):
    return json.loads(path.read_text(encoding="utf-8"))
