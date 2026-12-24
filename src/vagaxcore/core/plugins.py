"""Plugin discovery via Python ``importlib.metadata.entry_points``."""
from __future__ import annotations

from importlib import metadata
from pathlib import Path
from typing import Any

SOURCE_ENTRY_POINT_GROUP = "vagaxcore.sources"
PACK_ENTRY_POINT_GROUP = "vagaxcore.packs"
PIPELINE_HOOK_ENTRY_POINT_GROUP = "vagaxcore.pipeline_hooks"
WEB_EXTENSION_ENTRY_POINT_GROUP = "vagaxcore.web_extensions"


def _select_entry_points(group: str, entry_points_fn=None) -> list[Any]:
    fn = entry_points_fn or metadata.entry_points
    eps = fn()
    if hasattr(eps, "select"):
        return list(eps.select(group=group))
    if isinstance(eps, dict):
        return list(eps.get(group, ()))
    return [ep for ep in eps if getattr(ep, "group", None) == group]


def discover_sources(entry_points_fn=None) -> dict[str, Any]:
    """Load installed ``vagaxcore.sources`` plugins exposing ``fetch(config)``."""
    found: dict[str, Any] = {}
    for ep in _select_entry_points(SOURCE_ENTRY_POINT_GROUP, entry_points_fn=entry_points_fn):
        try:
            plugin = ep.load()
        except Exception as exc:
            print(f"  [plugins] falha ao carregar fonte '{ep.name}': {type(exc).__name__}")
            continue
        if hasattr(plugin, "fetch"):
            found[str(ep.name)] = plugin
    return found


def discover_packs(entry_points_fn=None) -> dict[str, Path | dict[str, Any]]:
    """Load installed ``vagaxcore.packs`` plugins returning a YAML Path or pack dict."""
    found: dict[str, Path | dict[str, Any]] = {}
    for ep in _select_entry_points(PACK_ENTRY_POINT_GROUP, entry_points_fn=entry_points_fn):
        try:
            loaded = ep.load()
            value = loaded() if callable(loaded) else loaded
        except Exception as exc:
            print(f"  [plugins] falha ao carregar pack '{ep.name}': {type(exc).__name__}")
            continue
        if isinstance(value, (Path, str)):
            found[str(ep.name)] = Path(value)
        elif isinstance(value, dict):
            found[str(ep.name)] = value
    return found


def discover_pipeline_hooks(entry_points_fn=None) -> dict[str, list[Any]]:
    """Load installed ``vagaxcore.pipeline_hooks`` plugins grouped by stage."""
    hooks: dict[str, list[Any]] = {"post_dedup": [], "post_filter": [], "post_score": []}
    for ep in _select_entry_points(PIPELINE_HOOK_ENTRY_POINT_GROUP, entry_points_fn=entry_points_fn):
        try:
            loaded = ep.load()
            spec = loaded() if callable(loaded) and not isinstance(loaded, dict) else loaded
        except Exception as exc:
            print(f"  [plugins] falha ao carregar hook '{ep.name}': {type(exc).__name__}")
            continue
        if isinstance(spec, dict):
            for stage in hooks:
                fn = spec.get(stage)
                if callable(fn):
                    hooks[stage].append(fn)
    return hooks


def discover_web_extensions(entry_points_fn=None) -> list[dict[str, Any]]:
    """Load installed ``vagaxcore.web_extensions`` plugins returning Blueprint/tab descriptors."""
    extensions: list[dict[str, Any]] = []
    for ep in _select_entry_points(WEB_EXTENSION_ENTRY_POINT_GROUP, entry_points_fn=entry_points_fn):
        try:
            loaded = ep.load()
            spec = loaded() if callable(loaded) else loaded
        except Exception as exc:
            print(f"  [plugins] falha ao carregar extensão web '{ep.name}': {type(exc).__name__}")
            continue
        if isinstance(spec, dict) and spec.get("blueprint") is not None:
            extensions.append(spec)
    return extensions
