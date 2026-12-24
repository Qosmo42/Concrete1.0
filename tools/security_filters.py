"""Allow only declared public integrity hashes in their own metadata files."""
from functools import lru_cache
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]


def _strings_outside(value: object, excluded_paths: set[tuple[str, ...]], prefix: tuple[str, ...] = ()) -> set[str]:
    if prefix in excluded_paths:
        return set()
    if isinstance(value, str):
        return {value}
    if isinstance(value, dict):
        found: set[str] = set()
        for key, item in value.items():
            found.update(_strings_outside(item, excluded_paths, (*prefix, str(key))))
        return found
    if isinstance(value, list):
        found = set()
        for index, item in enumerate(value):
            found.update(_strings_outside(item, excluded_paths, (*prefix, str(index))))
        return found
    return set()


@lru_cache(maxsize=4)
def metadata_hashes(path: Path) -> set[str]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return set()
    if not isinstance(data, dict):
        return set()

    if path == (ROOT / "sources/librenms.json").resolve():
        revision = data.get("revision")
        candidates = {revision} if isinstance(revision, str) and re.fullmatch(r"[0-9a-f]{40}", revision) else set()
        excluded = {("revision",)}
    else:
        bundle = data.get("bundle")
        notices = data.get("notices")
        values = [
            bundle.get("sha256") if isinstance(bundle, dict) else None,
            notices.get("sha256") if isinstance(notices, dict) else None,
        ]
        candidates = {value for value in values if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value)}
        excluded = {("bundle", "sha256"), ("notices", "sha256")}

    if not candidates:
        return set()
    return candidates - _strings_outside(data, excluded)


def is_catalogue_digest(secret: str, filename: str) -> bool:
    path = (ROOT / filename).resolve()
    allowed = {
        (ROOT / "sources/librenms.json").resolve(),
        (ROOT / "feeds/v1/stable.json").resolve(),
    }
    if path not in allowed or not path.is_file():
        return False
    return secret in metadata_hashes(path)
