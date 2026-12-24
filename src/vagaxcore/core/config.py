"""Configuration loading, domain-pack merging, validation, and BYOK .env reading."""
from __future__ import annotations

import os
from copy import deepcopy
from pathlib import Path
from typing import Any

import yaml
from dotenv import dotenv_values

from vagaxcore.core.areas import resolve_selection
from vagaxcore.core.plugins import discover_packs
from vagaxcore.core.schemas import normalize_config_schema

VALID_LEVELS = frozenset({"internship", "junior", "trainee", "mid", "senior"})


def resolve_data_dir(explicit: str | Path | None = None) -> Path:
    """Resolve the local candidate data directory."""
    if explicit:
        return Path(explicit).expanduser().resolve()
    env_dir = os.environ.get("VAGAXCORE_DATA_DIR", "").strip()
    if env_dir:
        return Path(env_dir).expanduser().resolve()
    return (Path.cwd() / "data").resolve()


def find_packs_dir() -> Path:
    """Locate the ``packs/`` directory from cwd, repository root, or package layout."""
    candidates = [
        Path.cwd() / "packs",
        Path(__file__).resolve().parents[3] / "packs",
        Path(__file__).resolve().parents[1] / "packs",
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return candidates[0]


def load_pack(
    pack_name: str,
    packs_dir: Path | None = None,
    *,
    entry_points_fn=None,
) -> dict[str, Any]:
    """Load a YAML domain pack by name from disk or installed ``vagaxcore.packs`` entry points."""
    safe_name = pack_name.strip().removesuffix(".yml").removesuffix(".yaml")
    if not safe_name or "/" in safe_name or "\\" in safe_name or ".." in safe_name:
        raise ValueError(f"Invalid pack name: {pack_name!r}")
    base = Path(packs_dir) if packs_dir else find_packs_dir()
    path = base / f"{safe_name}.yml"
    if path.exists():
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        if not isinstance(data, dict):
            raise ValueError(f"Domain pack must be a YAML mapping: {path}")
        return data

    plugin_packs = discover_packs(entry_points_fn=entry_points_fn)
    if safe_name in plugin_packs:
        entry = plugin_packs[safe_name]
        if isinstance(entry, dict):
            return deepcopy(entry)
        if isinstance(entry, Path) and entry.exists():
            data = yaml.safe_load(entry.read_text(encoding="utf-8")) or {}
            if not isinstance(data, dict):
                raise ValueError(f"Domain pack plugin must be a YAML mapping: {entry}")
            return data

    raise FileNotFoundError(f"Domain pack not found: {path}")


def list_packs(packs_dir: Path | None = None, *, entry_points_fn=None) -> list[str]:
    """Return available local and plugin-provided pack names."""
    base = Path(packs_dir) if packs_dir else find_packs_dir()
    names = {p.stem for p in base.glob("*.yml")} if base.is_dir() else set()
    names.update(discover_packs(entry_points_fn=entry_points_fn).keys())
    return sorted(names)


def load_env_vars(project_root: Path | None = None) -> dict[str, str]:
    """Read optional BYOK variables from ``.env`` without mutating ``os.environ``."""
    root = Path(project_root) if project_root else Path.cwd()
    env_file = root / ".env"
    values: dict[str, str] = {}
    if env_file.is_file():
        raw = dotenv_values(env_file, encoding="utf-8")
        for key, value in raw.items():
            if key and value is not None and str(value).strip():
                values[key] = str(value).strip()
    for key, value in os.environ.items():
        if value:
            values[key] = value
    return values


def _merge_pack_defaults(config: dict[str, Any], pack: dict[str, Any]) -> None:
    """Fill absent keys from ``pack`` without overwriting explicit user overrides."""
    for top_key in (
        "synonyms",
        "skill_families",
        "related_terms",
        "ambiguous_terms",
        "ignored_phrases",
        "certifications",
        "category_signals",
        "category_labels",
        "keywords",
        "tracks",
        "areas",
        "search_shortcuts",
        "study_courses",
        "scope_alerts",
        "info_signals",
    ):
        if top_key in pack and top_key not in config:
            config[top_key] = deepcopy(pack[top_key])

    pack_search = pack.get("search") or {}
    user_search = config.setdefault("search", {})
    for key, value in pack_search.items():
        if key not in user_search:
            user_search[key] = deepcopy(value)

    pack_sources = pack.get("sources") or {}
    user_sources = config.setdefault("sources", {})
    for source_name, source_defaults in pack_sources.items():
        if not isinstance(source_defaults, dict):
            continue
        target = user_sources.setdefault(source_name, {})
        for key, value in source_defaults.items():
            target.setdefault(key, deepcopy(value))


def assemble_config(
    raw_config: dict[str, Any],
    raw_profile: dict[str, Any],
    *,
    data_dir: Path,
    packs_dir: Path | None = None,
    pack_data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Assemble and normalize a full config dict without mutating caller inputs."""
    resolved = Path(data_dir).resolve()
    config: dict[str, Any] = deepcopy(raw_config) if isinstance(raw_config, dict) else {}
    normalize_config_schema(config)
    profile: dict[str, Any] = deepcopy(raw_profile) if isinstance(raw_profile, dict) else {}

    resolved_pack: dict[str, Any] = {}
    if pack_data is not None:
        resolved_pack = deepcopy(pack_data)
        _merge_pack_defaults(config, resolved_pack)
    else:
        pack_name = str(config.get("pack") or "").strip()
        if pack_name:
            resolved_pack = load_pack(pack_name, packs_dir=packs_dir)
            _merge_pack_defaults(config, resolved_pack)

    config["_candidate_profile"] = profile
    config["_data_dir"] = str(resolved)
    config["_pack"] = resolved_pack

    candidate = config.setdefault("candidate", {})
    profile_candidate = profile.get("candidate") or {}
    if isinstance(profile_candidate, dict):
        for key, value in profile_candidate.items():
            candidate.setdefault(key, deepcopy(value))

    config.setdefault("search", {})
    config.setdefault("keywords", {})
    config.setdefault("sources", {})

    identity = config.setdefault("profile", {})
    identity.setdefault("id", "default")
    identity.setdefault("display_name", "Candidato(a)")
    identity.setdefault("language", "pt-BR")
    identity.setdefault("target_levels", ["junior", "trainee"])

    server = config.setdefault("server", {})
    env_port = os.environ.get("VAGAXCORE_PORT", "").strip()
    env_host = os.environ.get("VAGAXCORE_HOST", "").strip()
    if env_port.isdigit():
        server["port"] = int(env_port)
    server.setdefault("port", 7433)
    server.setdefault("allow_lan", False)
    if env_host:
        server["host"] = env_host
    else:
        server["host"] = "0.0.0.0" if server["allow_lan"] else "127.0.0.1"  # noqa: S104
    if not isinstance(server["port"], int) or not 1024 <= server["port"] <= 65535:
        raise ValueError("server.port must be an integer between 1024 and 65535")

    return config


def load_config(data_dir: Path, packs_dir: Path | None = None) -> dict[str, Any]:
    """Load candidate configuration, profile, and optional domain pack defaults."""
    resolved = Path(data_dir).resolve()
    config_path = resolved / "config.yml"
    profile_path = resolved / "candidate_profile.yml"

    raw_config = yaml.safe_load(config_path.read_text(encoding="utf-8")) if config_path.exists() else {}
    raw_profile = yaml.safe_load(profile_path.read_text(encoding="utf-8")) if profile_path.exists() else {}
    return assemble_config(raw_config, raw_profile, data_dir=resolved, packs_dir=packs_dir)


def validate_config(config: dict[str, Any]) -> list[str]:
    """Validate a loaded config dictionary and return human-readable error strings."""
    errors: list[str] = []
    profile = config.get("profile") or {}
    if not isinstance(profile, dict):
        errors.append("profile must be a mapping")
        profile = {}

    levels = profile.get("target_levels") or []
    if not isinstance(levels, list) or not levels:
        errors.append("profile.target_levels must be a non-empty list")
    else:
        invalid = [str(lvl) for lvl in levels if str(lvl).lower() not in VALID_LEVELS]
        if invalid:
            errors.append(f"Invalid profile.target_levels entries: {', '.join(invalid)}")

    if profile.get("selected_area") or profile.get("selected_specialty"):
        try:
            resolve_selection(config, str(profile.get("selected_area") or ""), str(profile.get("selected_specialty") or ""))
        except ValueError:
            errors.append("profile.selected_area and selected_specialty must belong to the configured pack")

    search = config.get("search") or {}
    if search.get("only_internships") and search.get("exclude_internships"):
        errors.append("search.only_internships and search.exclude_internships cannot both be true")

    server = config.get("server") or {}
    port = server.get("port", 7433)
    if not isinstance(port, int) or not 1024 <= port <= 65535:
        errors.append("server.port must be an integer between 1024 and 65535")

    candidate = config.get("candidate") or {}
    has_skills = bool(candidate.get("skills"))
    has_roles = bool(config.get("target_roles"))
    if not has_skills and not has_roles:
        errors.append("At least one of candidate.skills or target_roles must be configured")

    loc_priority = search.get("location_priority")
    if loc_priority is not None and not isinstance(loc_priority, dict):
        errors.append("search.location_priority must be a mapping")

    return errors
