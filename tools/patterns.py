"""Safe validation and evaluation of declarative .NET-compatible versionPatterns."""
from __future__ import annotations

import re

_DOTNET_NAMED_GROUP = re.compile(r"\(\?<([A-Za-z_][A-Za-z0-9_]*)>")
_NESTED_QUANTIFIER = re.compile(r"\([^()]*[*+][^()]*\)[*+{]")
_BACKREFERENCE = re.compile(r"\\(?:[1-9]|k<)|\(\?P=")
_ALLOWED_GROUPS = frozenset({"version", "update"})
_FORMAT_GROUPS = frozenset({"major", "minor", "patch", "build"})
_PLACEHOLDER = re.compile(r"\{([a-z]+)\}")


def to_python_regex(pattern: str) -> str:
    """Translate .NET named capture groups (?<name>...) to Python (?P<name>...)."""
    return _DOTNET_NAMED_GROUP.sub(r"(?P<\1>", pattern)


def validate_pattern(pattern: str, version_format: str | None = None) -> re.Pattern[str]:
    """Validate a declarative version pattern for safety and required capture groups.

    With a version_format such as "{major}.{minor}", the named parts replace the version group.
    """
    if not pattern or len(pattern) > 256:
        raise ValueError("Pattern must be between 1 and 256 characters.")
    if "(?P<" in pattern:
        raise ValueError(f"Use .NET named group syntax (?<version>...), not Python (?P<...>): {pattern!r}")
    if _BACKREFERENCE.search(pattern):
        raise ValueError(f"Backreferences are not permitted in versionPatterns: {pattern!r}")
    if _NESTED_QUANTIFIER.search(pattern):
        raise ValueError(f"Nested quantifiers are not permitted in versionPatterns: {pattern!r}")
    groups = _DOTNET_NAMED_GROUP.findall(pattern)
    if version_format is None:
        required, allowed = {"version"}, _ALLOWED_GROUPS
    else:
        required = set(_PLACEHOLDER.findall(version_format))
        allowed = required | {"update"}
        if not required or not required <= _FORMAT_GROUPS:
            raise ValueError(f"Unsupported versionFormat {version_format!r}")
    if not required <= set(groups):
        raise ValueError(f"Pattern must define capture group(s) {sorted(required)}: {pattern!r}")
    unknown = set(groups) - allowed
    if unknown:
        raise ValueError(f"Unsupported capture group(s) {sorted(unknown)} in pattern: {pattern!r}")
    translated = to_python_regex(pattern)
    try:
        return re.compile(translated, re.IGNORECASE)
    except re.error as exc:
        raise ValueError(f"Invalid regular expression {pattern!r}: {exc}") from exc


def format_version(match: re.Match[str], version_format: str | None = None) -> str:
    """Return the normalised version, or an empty string when a captured part is empty."""
    if version_format is None:
        return (match.group("version") or "").strip().lower()
    parts = {name: (match.group(name) or "").strip() for name in _PLACEHOLDER.findall(version_format)}
    if not all(parts.values()):
        return ""
    return _PLACEHOLDER.sub(lambda placeholder: parts[placeholder.group(1)], version_format).lower()


def extract_version(patterns: list[re.Pattern[str]], raw_version: str,
                    version_formats: list[str | None] | None = None) -> tuple[str, str | None] | None:
    """Extract normalized (version, update) using the first matching pattern."""
    candidate = raw_version.strip()
    if not candidate:
        return None
    for compiled, version_format in zip(patterns, version_formats or [None] * len(patterns), strict=True):
        match = compiled.search(candidate)
        if match is None:
            continue
        version = format_version(match, version_format)
        if not version:
            continue
        update = None
        if "update" in compiled.groupindex:
            raw_update = match.group("update")
            if raw_update:
                update = raw_update.strip().lower()
        return version, update
    return None
