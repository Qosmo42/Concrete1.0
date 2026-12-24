"""Cached non-intrusive release update checker for VagaXcore."""
from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from vagaxcore import __version__
from vagaxcore.core import updater
from vagaxcore.core.storage import locked, read_json, write_json

RELEASES_API_URL = "https://api.github.com/repos/Taresu/vagaxcore/releases/latest"
RELEASES_PAGE_URL = "https://github.com/Taresu/vagaxcore/releases/latest"
RELEASES_ALLOWED_PREFIX = "https://github.com/Taresu/vagaxcore/releases"
CACHE_FILENAME = "update_check.json"
NOTICE_FILENAME = "update_notice.json"
DEFAULT_TTL_HOURS = 24
_VERSION_RE = re.compile(r"^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")
_OPT_OUT_ENV = "VAGAXCORE_NO_UPDATE_CHECK"
_FALSY_ENV = frozenset({"1", "true", "yes"})


def parse_version(raw: str | None) -> tuple[int, int, int] | None:
    """Parse a semantic version string (with optional leading ``v``) into a 3-tuple."""
    if not raw:
        return None
    cleaned = str(raw).strip()
    match = _VERSION_RE.match(cleaned)
    if not match:
        return None
    major, minor, patch = match.group(1), match.group(2), match.group(3) or "0"
    return (int(major), int(minor), int(patch))


def is_newer(latest: str | None, current: str | None) -> bool:
    """Return True if ``latest`` represents a strictly higher version than ``current``."""
    latest_tuple = parse_version(latest)
    current_tuple = parse_version(current)
    if latest_tuple is None or current_tuple is None:
        return False
    return latest_tuple > current_tuple


def is_update_check_enabled(config: dict[str, Any] | None = None) -> bool:
    """Check whether periodic GitHub release checking is enabled."""
    env_val = os.environ.get(_OPT_OUT_ENV, "").strip().lower()
    if env_val in _FALSY_ENV:
        return False
    if isinstance(config, dict):
        if config.get("check_updates") is False:
            return False
        updates_cfg = config.get("updates")
        if isinstance(updates_cfg, dict) and updates_cfg.get("check_updates") is False:
            return False
    return True


def _safe_release_url(raw: object) -> str:
    candidate = str(raw or "").strip()
    if (
        candidate.startswith(RELEASES_ALLOWED_PREFIX)
        and not any(ch.isspace() for ch in candidate)
        and all(ord(ch) >= 32 for ch in candidate)
    ):
        return candidate
    return RELEASES_PAGE_URL


def _normalize_version(raw: object) -> str | None:
    parsed = parse_version(str(raw or ""))
    if parsed is None:
        return None
    return f"{parsed[0]}.{parsed[1]}.{parsed[2]}"


def _default_fetcher(timeout: float = 3.0) -> dict[str, Any]:
    req = urllib.request.Request(
        RELEASES_API_URL,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": f"VagaXcore/{__version__}",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
        raw_bytes = resp.read(65536)
    data = json.loads(raw_bytes.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Unexpected release payload")
    return {
        "tag_name": str(data.get("tag_name") or ""),
        "html_url": _safe_release_url(data.get("html_url")),
        "published_at": str(data.get("published_at") or ""),
    }


def _parse_checked_at(raw: object) -> datetime | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        dt = datetime.fromisoformat(raw.strip())
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _build_result(
    *,
    enabled: bool,
    current_version: str,
    latest_version: str | None,
    release_url: str,
    checked_at: str | None,
    cached: bool,
    source: str,
) -> dict[str, Any]:
    norm_current = _normalize_version(current_version) or str(current_version).strip().lstrip("vV")
    norm_latest = _normalize_version(latest_version)
    install = updater.detect_install()
    return {
        "enabled": enabled,
        "current_version": norm_current,
        "latest_version": norm_latest,
        "update_available": bool(enabled and norm_latest and is_newer(norm_latest, norm_current)),
        "release_url": _safe_release_url(release_url),
        "install_kind": install.kind,
        "can_update": install.can_apply,
        "update_command": install.command,
        "checked_at": checked_at,
        "cached": cached,
        "source": source,
    }


def check_for_update(
    data_dir: Path | str,
    *,
    current_version: str = __version__,
    config: dict[str, Any] | None = None,
    ttl_hours: int = DEFAULT_TTL_HOURS,
    force: bool = False,
    ignore_opt_out: bool = False,
    allow_network: bool = True,
    fetcher: Callable[[], dict[str, Any]] | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Check GitHub Releases for a newer version using a 24h local cache.

    Never raises on network/offline errors and always recomputes
    ``update_available`` against ``current_version``.
    """
    enabled = ignore_opt_out or is_update_check_enabled(config)
    if not enabled:
        return _build_result(
            enabled=False,
            current_version=current_version,
            latest_version=None,
            release_url=RELEASES_PAGE_URL,
            checked_at=None,
            cached=False,
            source="disabled",
        )

    current_dt = (now or datetime.now(UTC)).astimezone(UTC)
    cache_path = Path(data_dir).resolve() / "cache" / CACHE_FILENAME
    cached_data = read_json(cache_path, {})
    has_cache = isinstance(cached_data, dict) and bool(cached_data.get("latest_version"))
    cached_latest = _normalize_version(cached_data.get("latest_version")) if has_cache else None
    cached_url = _safe_release_url(cached_data.get("release_url")) if has_cache else RELEASES_PAGE_URL
    cached_at_str = str(cached_data.get("checked_at") or "") if has_cache else None
    cached_dt = _parse_checked_at(cached_at_str) if has_cache else None

    if not force and cached_latest and cached_dt is not None:
        age = current_dt - cached_dt
        if timedelta(0) <= age < timedelta(hours=max(1, int(ttl_hours))):
            return _build_result(
                enabled=True,
                current_version=current_version,
                latest_version=cached_latest,
                release_url=cached_url,
                checked_at=cached_at_str,
                cached=True,
                source="cache",
            )

    if not allow_network:
        if cached_latest:
            return _build_result(
                enabled=True,
                current_version=current_version,
                latest_version=cached_latest,
                release_url=cached_url,
                checked_at=cached_at_str,
                cached=True,
                source="cache",
            )
        return _build_result(
            enabled=True,
            current_version=current_version,
            latest_version=None,
            release_url=RELEASES_PAGE_URL,
            checked_at=None,
            cached=False,
            source="unavailable",
        )

    fetch_fn = fetcher or _default_fetcher
    try:
        payload = fetch_fn()
        latest_version = _normalize_version(payload.get("tag_name") or payload.get("latest_version"))
        if latest_version is None:
            raise ValueError("Invalid version tag")
        release_url = _safe_release_url(payload.get("html_url") or payload.get("release_url"))
        checked_at_iso = current_dt.isoformat()
        cache_record = {
            "latest_version": latest_version,
            "release_url": release_url,
            "checked_at": checked_at_iso,
        }
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        with locked(cache_path):
            write_json(cache_path, cache_record)
        return _build_result(
            enabled=True,
            current_version=current_version,
            latest_version=latest_version,
            release_url=release_url,
            checked_at=checked_at_iso,
            cached=False,
            source="network",
        )
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, TypeError, KeyError):
        if cached_latest:
            return _build_result(
                enabled=True,
                current_version=current_version,
                latest_version=cached_latest,
                release_url=cached_url,
                checked_at=cached_at_str,
                cached=True,
                source="cache",
            )
        return _build_result(
            enabled=True,
            current_version=current_version,
            latest_version=None,
            release_url=RELEASES_PAGE_URL,
            checked_at=None,
            cached=False,
            source="offline",
        )


def should_notify(data_dir: Path | str, version: str, channel: str, *, now: datetime | None = None) -> bool:
    """Whether ``channel`` may show ``version`` now, recording it when it may.

    The terminal repeats at most once a day; the desktop notification appears once per version.
    """
    path = Path(data_dir).resolve() / "cache" / NOTICE_FILENAME
    today = (now or datetime.now()).strftime("%Y-%m-%d")
    stamp = version if channel == "desktop" else f"{version} {today}"
    path.parent.mkdir(parents=True, exist_ok=True)
    with locked(path):
        shown = read_json(path, {})
        shown = shown if isinstance(shown, dict) else {}
        if shown.get(channel) == stamp:
            return False
        write_json(path, {**shown, channel: stamp})
    return True
