"""Versioned public schemas for VagaXcore configuration and job output payloads."""
from __future__ import annotations

from typing import Any

CONFIG_SCHEMA_VERSION = 1
JOBS_SCHEMA_VERSION = 1
SUPPORTED_CONFIG_VERSIONS = frozenset({1})
SUPPORTED_JOBS_VERSIONS = frozenset({1})


def normalize_config_schema(config: dict[str, Any]) -> dict[str, Any]:
    """Validate or default ``schema_version`` on a loaded config dict."""
    raw_ver = config.get("schema_version")
    if raw_ver is None:
        config["schema_version"] = CONFIG_SCHEMA_VERSION
        return config
    if isinstance(raw_ver, bool) or not isinstance(raw_ver, int):
        raise ValueError("config.yml schema_version must be an integer")
    if raw_ver not in SUPPORTED_CONFIG_VERSIONS:
        supported = ", ".join(str(v) for v in sorted(SUPPORTED_CONFIG_VERSIONS))
        raise ValueError(f"Unsupported config.yml schema_version {raw_ver} (supported: {supported})")
    return config


def extract_jobs_list(payload: Any) -> list[dict[str, Any]]:
    """Read jobs from either a legacy list or a versioned ``{schema_version, jobs}`` envelope."""
    if isinstance(payload, list):
        return [j for j in payload if isinstance(j, dict)]
    if isinstance(payload, dict):
        ver = payload.get("schema_version", JOBS_SCHEMA_VERSION)
        if isinstance(ver, bool) or not isinstance(ver, int) or ver not in SUPPORTED_JOBS_VERSIONS:
            raise ValueError(f"Unsupported jobs.json schema_version: {ver!r}")
        jobs = payload.get("jobs")
        if isinstance(jobs, list):
            return [j for j in jobs if isinstance(j, dict)]
    return []


def wrap_jobs_envelope(jobs: list[dict[str, Any]]) -> dict[str, Any]:
    """Build a versioned envelope dictionary for external consumers or exports."""
    return {
        "schema_version": JOBS_SCHEMA_VERSION,
        "jobs": jobs,
    }
