"""iOS version validation, jailbreak compatibility checking, and documentation lookup."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import requests
from packaging.version import InvalidVersion, Version

from utils.device_checker import get_device_info, load_database, validate_device_model

# Matches clean two- or three-part numeric iOS versions such as "12.0" or "15.8.8".
_NUMERIC_VERSION_RE = re.compile(r"^\d{1,2}\.\d{1,2}(?:\.\d{1,2})?$")
# Detects common beta / release-candidate markers that must not be assumed compatible.
_PRERELEASE_MARKER_RE = re.compile(r"(beta|rc|alpha|dev|seed|gm|unknown)", re.IGNORECASE)


def validate_ios_version(raw_version: str) -> dict[str, Any]:
    """Validate and normalize a user-entered iOS version string.

    Args:
        raw_version: Raw text entered or selected by the user (e.g., "15.8.8", "iOS 12.5.7").

    Returns:
        Dictionary with keys:
            - is_valid (bool): True if the input can be evaluated (including known beta markers).
            - is_prerelease (bool): True if beta/RC/unknown tags are present.
            - normalized (str): Cleaned version text.
            - error (str | None): Validation guidance when input is malformed.
    """
    if not isinstance(raw_version, str):
        return {
            "is_valid": False,
            "is_prerelease": False,
            "normalized": "",
            "error": "iOS version must be provided as text (for example, 12.5.7 or 15.8.8).",
        }

    cleaned = raw_version.strip()
    if not cleaned:
        return {
            "is_valid": False,
            "is_prerelease": False,
            "normalized": "",
            "error": "Please enter or select an iOS version (for example, 12.5.7 or 15.8.8).",
        }

    # Allow friendly inputs like "iOS 15.8.8" by stripping the leading "iOS" prefix.
    cleaned = re.sub(r"^ios\s*", "", cleaned, flags=re.IGNORECASE).strip()

    if _PRERELEASE_MARKER_RE.search(cleaned):
        return {
            "is_valid": True,
            "is_prerelease": True,
            "normalized": cleaned,
            "error": None,
        }

    if not _NUMERIC_VERSION_RE.match(cleaned):
        return {
            "is_valid": False,
            "is_prerelease": False,
            "normalized": cleaned,
            "error": (
                f"Invalid iOS version format '{raw_version.strip()}'. "
                "Use major.minor or major.minor.patch format such as 10.3.4, 12.5.7, or 15.8.8."
            ),
        }

    try:
        parsed = Version(cleaned)
    except InvalidVersion:
        return {
            "is_valid": False,
            "is_prerelease": False,
            "normalized": cleaned,
            "error": f"Unable to parse iOS version '{cleaned}'.",
        }

    # Guard against absurd numbers like "99.99.99" that do not resemble real iOS versions.
    if parsed.major < 1 or parsed.major > 30:
        return {
            "is_valid": False,
            "is_prerelease": False,
            "normalized": cleaned,
            "error": (
                f"iOS version '{cleaned}' is outside realistic iOS version numbers. "
                "Check Settings > General > About on your device."
            ),
        }

    return {
        "is_valid": True,
        "is_prerelease": False,
        "normalized": cleaned,
        "error": None,
    }


def _pad_version_parts(version_obj: Version) -> tuple[int, int, int]:
    """Return a 3-element (major, minor, micro) tuple for reliable range checks."""
    return (version_obj.major, version_obj.minor, version_obj.micro)


def get_jailbreak_tools(
    category: str | None = None,
    db_path: Path | None = None,
) -> list[dict[str, Any]]:
    """Return educational jailbreak tool records from compatibility.json."""
    data = load_database(db_path)
    tools = list(data.get("jailbreak_tools", []))
    if category and category != "All":
        tools = [tool for tool in tools if tool.get("category") == category]
    return tools


def get_tool_categories(db_path: Path | None = None) -> list[str]:
    """Return distinct jailbreak tool categories in catalog order."""
    tools = get_jailbreak_tools(db_path=db_path)
    seen: list[str] = []
    for tool in tools:
        cat = tool.get("category")
        if cat and cat not in seen:
            seen.append(cat)
    return seen


def get_tools_by_ids(tool_ids: list[str], db_path: Path | None = None) -> list[dict[str, Any]]:
    """Resolve tool IDs from compatibility rules into full tool dictionaries."""
    all_tools = {tool["id"]: tool for tool in get_jailbreak_tools(db_path=db_path) if "id" in tool}
    return [all_tools[tid] for tid in tool_ids if tid in all_tools]


def check_compatibility(
    device_model: str,
    raw_ios_version: str,
    db_path: Path | None = None,
) -> dict[str, Any]:
    """Evaluate jailbreak compatibility strictly from device model AND exact iOS version.

    Never assumes compatibility based solely on the iPhone model. Returns one of:
    - "Supported"
    - "Not Supported"
    - "Unknown / Needs Verification"

    Raises:
        ValueError: If device_model is invalid or iOS version string fails input validation.
    """
    is_valid_model, canonical_model_or_err = validate_device_model(device_model, db_path)
    if not is_valid_model:
        raise ValueError(canonical_model_or_err)

    version_check = validate_ios_version(raw_ios_version)
    if not version_check["is_valid"]:
        raise ValueError(version_check["error"] or "Invalid iOS version.")

    device_info = get_device_info(canonical_model_or_err, db_path)
    if not device_info:
        raise ValueError(f"Device metadata missing for {canonical_model_or_err}.")

    normalized_version = version_check["normalized"]
    chipset = device_info.get("chipset", "Unknown")
    architecture = device_info.get("architecture", "Unknown")
    default_guide = device_info.get("guide_url", "https://ios.cfw.guide/")

    # Pre-release or ambiguous tags cannot be safely classified as supported.
    if version_check["is_prerelease"]:
        return {
            "device_model": canonical_model_or_err,
            "ios_version": normalized_version,
            "chipset": chipset,
            "architecture": architecture,
            "status": "Unknown / Needs Verification",
            "relevant_method": "Verification required (pre-release or non-standard version tag)",
            "tools": [],
            "source_url": default_guide,
            "explanation": (
                f"'{normalized_version}' appears to be a beta, RC, or non-standard build tag. "
                "Compatibility cannot be assumed for pre-release software; verify exact build "
                "numbers on ios.cfw.guide before proceeding."
            ),
            "warnings": [
                "Never rely on jailbreak compatibility tables for beta or unverified builds.",
                device_info.get("checkm8_note", ""),
            ],
        }

    parsed_ios = Version(normalized_version)
    min_ios = Version(device_info["min_ios"])
    max_ios = Version(device_info["max_ios"])

    # 1. Check strict hardware OS floor and ceiling by major release.
    if parsed_ios < min_ios:
        return {
            "device_model": canonical_model_or_err,
            "ios_version": normalized_version,
            "chipset": chipset,
            "architecture": architecture,
            "status": "Not Supported",
            "relevant_method": "None — iOS version predates device launch",
            "tools": [],
            "source_url": default_guide,
            "explanation": (
                f"{canonical_model_or_err} ({chipset}) originally shipped with iOS "
                f"{device_info['min_ios']} and cannot run iOS {normalized_version}."
            ),
            "warnings": [
                "Double-check Settings > General > About > Version on your iPhone.",
            ],
        }

    if parsed_ios.major > max_ios.major:
        return {
            "device_model": canonical_model_or_err,
            "ios_version": normalized_version,
            "chipset": chipset,
            "architecture": architecture,
            "status": "Not Supported",
            "relevant_method": "None — iOS version exceeds hardware support limit",
            "tools": [],
            "source_url": default_guide,
            "explanation": (
                f"{canonical_model_or_err} ({chipset}) officially stopped receiving major iOS "
                f"upgrades at iOS {device_info['max_ios']} and never supported iOS {parsed_ios.major}.x."
            ),
            "warnings": [
                "Confirm the exact iPhone model number on the rear casing or in Settings > General > About.",
            ],
        }

    # 2. Verify that the entered minor branch & patch exist in verified official releases.
    minor_branches: dict[str, int] = device_info.get("official_minor_branches", {})
    branch_key = f"{parsed_ios.major}.{parsed_ios.minor}"

    if branch_key not in minor_branches:
        extra_note = ""
        if canonical_model_or_err == "iPhone 6s" and branch_key == "12.5":
            extra_note = (
                " Note: iOS 12.5.x security patches were released only for devices stuck on iOS 12 "
                "(iPhone 5s / iPhone 6); the iPhone 6s upgraded to iOS 13 instead."
            )
        return {
            "device_model": canonical_model_or_err,
            "ios_version": normalized_version,
            "chipset": chipset,
            "architecture": architecture,
            "status": "Unknown / Needs Verification",
            "relevant_method": "Unverified firmware branch — manual verification required",
            "tools": [],
            "source_url": default_guide,
            "explanation": (
                f"iOS {normalized_version} is not listed as a verified official release branch "
                f"for {canonical_model_or_err} in the local database.{extra_note} Compatibility "
                "cannot be assumed without confirming against ios.cfw.guide or AppleDB."
            ),
            "warnings": [
                "Verify the exact iOS version under Settings > General > About.",
                "Do not attempt any jailbreak tool until compatibility is explicitly confirmed.",
            ],
        }

    max_verified_patch = minor_branches[branch_key]
    if parsed_ios.micro > max_verified_patch:
        return {
            "device_model": canonical_model_or_err,
            "ios_version": normalized_version,
            "chipset": chipset,
            "architecture": architecture,
            "status": "Unknown / Needs Verification",
            "relevant_method": "Unverified patch version — check official guide before proceeding",
            "tools": [],
            "source_url": default_guide,
            "explanation": (
                f"iOS {normalized_version} is newer than or differs from the latest verified patch "
                f"({branch_key}.{max_verified_patch}) recorded for {canonical_model_or_err} in the "
                "local database. Compatibility is never assumed automatically for unverified updates."
            ),
            "warnings": [
                "Check ios.cfw.guide or AppleDB to confirm whether this update patched any userland exploits.",
                device_info.get("checkm8_note", ""),
            ],
        }

    # 3. Match against verified compatibility rules.
    data = load_database(db_path)
    rules: list[dict[str, Any]] = data.get("compatibility_rules", [])
    target_tuple = _pad_version_parts(parsed_ios)

    for rule in rules:
        if rule.get("device") != canonical_model_or_err:
            continue
        rule_min = _pad_version_parts(Version(rule["min_ios"]))
        rule_max = _pad_version_parts(Version(rule["max_ios"]))
        if rule_min <= target_tuple <= rule_max:
            linked_tools = get_tools_by_ids(rule.get("tool_ids", []), db_path=db_path)
            warnings = [
                msg
                for msg in [
                    device_info.get("checkm8_note", ""),
                    "Always create a full encrypted local backup before attempting any modification.",
                ]
                if msg
            ]
            # Append top tool-specific warnings for clarity.
            for tool in linked_tools:
                for lim in tool.get("limitations", [])[:2]:
                    if lim not in warnings:
                        warnings.append(lim)

            return {
                "device_model": canonical_model_or_err,
                "ios_version": normalized_version,
                "chipset": chipset,
                "architecture": architecture,
                "status": rule.get("status", "Unknown / Needs Verification"),
                "relevant_method": rule.get("primary_method", "See official guide"),
                "tools": linked_tools,
                "source_url": rule.get("source_url", default_guide),
                "explanation": rule.get("notes", ""),
                "warnings": warnings,
            }

    return {
        "device_model": canonical_model_or_err,
        "ios_version": normalized_version,
        "chipset": chipset,
        "architecture": architecture,
        "status": "Unknown / Needs Verification",
        "relevant_method": "No verified rule matched in local database",
        "tools": [],
        "source_url": default_guide,
        "explanation": (
            f"No explicit rule matched {canonical_model_or_err} on iOS {normalized_version}. "
            "Consult ios.cfw.guide for device-specific firmware status."
        ),
        "warnings": [
            "Compatibility cannot be assumed without a verified guide entry.",
        ],
    }


def get_compatibility_matrix_rows(
    device_filter: str | None = None,
    db_path: Path | None = None,
) -> list[dict[str, str]]:
    """Return formatted compatibility rules suitable for a pandas DataFrame."""
    data = load_database(db_path)
    rows: list[dict[str, str]] = []
    for rule in data.get("compatibility_rules", []):
        if device_filter and device_filter != "All" and rule.get("device") != device_filter:
            continue
        rows.append(
            {
                "Device": rule.get("device", ""),
                "iOS Range": f"{rule.get('min_ios', '')} – {rule.get('max_ios', '')}",
                "Status": rule.get("status", ""),
                "Recommended Method": rule.get("primary_method", ""),
                "Documentation": rule.get("source_url", ""),
            }
        )
    return rows


def verify_source_url(url: str, timeout: float = 5.0) -> dict[str, Any]:
    """Perform a safe, read-only HTTP reachability check on an official documentation URL.

    Uses requests with strict timeouts and never attempts to bypass protections or scrape content.
    """
    if not isinstance(url, str) or not url.startswith(("https://", "http://")):
        return {
            "url": url,
            "reachable": False,
            "status_code": None,
            "final_url": None,
            "error": "Invalid URL format.",
        }

    headers = {"User-Agent": "iOS-Legacy-Jailbreak-Assistant/1.0 (Documentation Check)"}
    try:
        response = requests.head(url, allow_redirects=True, timeout=timeout, headers=headers)
        if response.status_code in (403, 405):
            response = requests.get(
                url, allow_redirects=True, timeout=timeout, headers=headers, stream=True
            )
        reachable = 200 <= response.status_code < 400
        return {
            "url": url,
            "reachable": reachable,
            "status_code": response.status_code,
            "final_url": response.url,
            "error": None if reachable else f"HTTP {response.status_code}",
        }
    except requests.RequestException as exc:
        return {
            "url": url,
            "reachable": False,
            "status_code": None,
            "final_url": None,
            "error": str(exc),
        }
