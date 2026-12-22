"""Device metadata loading and validation helpers for supported legacy iPhones."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

# Default path to the JSON compatibility database.
DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "database" / "compatibility.json"


class DatabaseLoadError(RuntimeError):
    """Raised when the compatibility JSON database cannot be read or parsed."""


def load_database(db_path: Path | None = None) -> dict[str, Any]:
    """Load and validate the JSON device compatibility database.

    Args:
        db_path: Optional override path for testing or custom databases.

    Returns:
        Parsed dictionary containing metadata, devices, tools, and rules.

    Raises:
        DatabaseLoadError: If the file is missing, unreadable, or invalid JSON.
    """
    target_path = db_path or DEFAULT_DB_PATH

    if not target_path.exists():
        raise DatabaseLoadError(
            f"Compatibility database not found at expected path: {target_path}"
        )

    try:
        raw_text = target_path.read_text(encoding="utf-8")
        data = json.loads(raw_text)
    except OSError as exc:
        raise DatabaseLoadError(f"Unable to read compatibility database: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise DatabaseLoadError(f"Compatibility database contains invalid JSON: {exc}") from exc

    if not isinstance(data, dict) or "devices" not in data:
        raise DatabaseLoadError("Compatibility database is missing the required 'devices' section.")

    return data


def get_metadata(db_path: Path | None = None) -> dict[str, Any]:
    """Return application and database metadata from compatibility.json."""
    data = load_database(db_path)
    return dict(data.get("metadata", {}))


def get_supported_models(db_path: Path | None = None) -> list[str]:
    """Return the ordered list of supported iPhone model display names."""
    data = load_database(db_path)
    return list(data.get("devices", {}).keys())


def validate_device_model(model_name: str, db_path: Path | None = None) -> tuple[bool, str]:
    """Validate whether a given device name is in the supported model list.

    Args:
        model_name: User-provided device model name.
        db_path: Optional database override path.

    Returns:
        Tuple of (is_valid, canonical_model_or_error_message).
    """
    if not isinstance(model_name, str) or not model_name.strip():
        return False, "Please select a valid iPhone model."

    cleaned = model_name.strip()
    supported = get_supported_models(db_path)

    for canonical in supported:
        if cleaned.lower() == canonical.lower():
            return True, canonical

    supported_str = ", ".join(supported)
    return False, f"Unsupported device '{cleaned}'. Supported models are: {supported_str}."


def get_device_info(model_name: str, db_path: Path | None = None) -> dict[str, Any] | None:
    """Return detailed hardware and OS boundary metadata for a supported iPhone model."""
    is_valid, canonical_or_msg = validate_device_model(model_name, db_path)
    if not is_valid:
        return None

    data = load_database(db_path)
    device_entry = data.get("devices", {}).get(canonical_or_msg)
    return dict(device_entry) if device_entry else None


def identify_model_from_identifier(identifier: str, db_path: Path | None = None) -> str | None:
    """Map an Apple hardware identifier (e.g., 'iPhone8,1') to a supported model name."""
    if not isinstance(identifier, str) or not identifier.strip():
        return None

    target = identifier.strip().lower()
    data = load_database(db_path)
    for model_name, info in data.get("devices", {}).items():
        identifiers = [item.lower() for item in info.get("model_identifiers", [])]
        if target in identifiers:
            return model_name
    return None


def get_all_devices_summary(db_path: Path | None = None) -> list[dict[str, Any]]:
    """Return summary rows for all supported devices for tabular display."""
    data = load_database(db_path)
    rows: list[dict[str, Any]] = []

    for model_name, info in data.get("devices", {}).items():
        rows.append(
            {
                "Model": model_name,
                "Chipset": info.get("chipset", "Unknown"),
                "Architecture": info.get("architecture", "Unknown"),
                "Identifiers": ", ".join(info.get("model_identifiers", [])),
                "Initial iOS": info.get("min_ios", "Unknown"),
                "Latest Official iOS": info.get("max_ios", "Unknown"),
                "Release Year": info.get("release_year", ""),
                "Guide URL": info.get("guide_url", ""),
            }
        )
    return rows
