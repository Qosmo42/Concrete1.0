"""Model integrity verification using SHA-256 hashes and file sizes.

Before OCCI begins listening, it verifies every file listed in
``models/MANIFEST.json`` so missing or tampered models are caught immediately.
"""

from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

_LOGGER = logging.getLogger("occi.system.model_manifest")
_HASH_CHUNK_BYTES = 1024 * 1024  # 1 MB chunks keep memory flat on large GGUF models.
MANIFEST_CACHE_FILENAME = "model_verify_cache.json"


@dataclass(frozen=True)
class ManifestEntry:
    """Expected integrity record for one file under ``models/``."""

    path: str
    size: int
    sha256: str
    license: str = ""


@dataclass
class ManifestCheckResult:
    """Outcome of verifying ``models/MANIFEST.json`` against files on disk."""

    ok: bool
    listening_allowed: bool
    manifest_path: Path
    verified_count: int = 0
    hashed_count: int = 0
    cached_count: int = 0
    pending_hash_files: list[str] = field(default_factory=list)
    missing_files: list[str] = field(default_factory=list)
    altered_files: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)

    def format_summary(self) -> str:
        """Return a human-readable summary suitable for a startup dialog or log."""
        if self.ok and self.pending_hash_files:
            return (
                f"Verifying {len(self.pending_hash_files)} modified/uncached model "
                "file(s) in the background; listening is disabled until complete."
            )
        if self.ok:
            return f"All {self.verified_count} model file(s) verified successfully."

        lines: list[str] = [
            "Model verification failed. Listening is disabled until resolved.",
            f"Manifest: {self.manifest_path}",
        ]
        if self.errors:
            lines.append("")
            lines.append("Errors:")
            lines.extend(f"  - {err}" for err in self.errors)
        if self.missing_files:
            lines.append("")
            lines.append(f"Missing files ({len(self.missing_files)}):")
            lines.extend(f"  - {item}" for item in self.missing_files[:15])
            if len(self.missing_files) > 15:
                lines.append(f"  ... and {len(self.missing_files) - 15} more")
        if self.altered_files:
            lines.append("")
            lines.append(f"Altered or corrupted files ({len(self.altered_files)}):")
            lines.extend(f"  - {item}" for item in self.altered_files[:15])
            if len(self.altered_files) > 15:
                lines.append(f"  ... and {len(self.altered_files) - 15} more")
        return "\n".join(lines)


def compute_sha256(file_path: Path) -> str:
    """Compute the lowercase hex SHA-256 digest of ``file_path`` using streaming reads."""
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while True:
            chunk = handle.read(_HASH_CHUNK_BYTES)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _parse_manifest_entries(raw_data: Any) -> list[ManifestEntry]:
    """Validate the JSON structure of ``MANIFEST.json`` and return parsed entries."""
    if not isinstance(raw_data, dict):
        raise ValueError("MANIFEST.json must contain a top-level JSON object.")
    raw_files = raw_data.get("files")
    if not isinstance(raw_files, list):
        raise ValueError("MANIFEST.json must contain a 'files' list.")

    entries: list[ManifestEntry] = []
    for index, item in enumerate(raw_files):
        if not isinstance(item, dict):
            raise ValueError(f"Entry #{index} in 'files' must be a JSON object.")
        rel_path = item.get("path")
        size = item.get("size")
        sha256 = item.get("sha256")
        raw_license = item.get("license", "")
        if not isinstance(rel_path, str) or not rel_path.strip():
            raise ValueError(f"Entry #{index} is missing a valid 'path' string.")
        if not isinstance(size, int) or isinstance(size, bool) or size < 0:
            raise ValueError(
                f"Entry '{rel_path}' is missing a valid non-negative integer 'size'."
            )
        if not isinstance(sha256, str) or len(sha256.strip()) != 64:
            raise ValueError(
                f"Entry '{rel_path}' is missing a valid 64-character 'sha256' hex string."
            )
        license_name = str(raw_license).strip() if isinstance(raw_license, str) else ""
        entries.append(
            ManifestEntry(
                path=rel_path.replace("\\", "/"),
                size=size,
                sha256=sha256.strip().lower(),
                license=license_name,
            )
        )
    return entries


def _load_manifest_cache(cache_path: Path | None) -> dict[str, dict[str, Any]]:
    if cache_path is None or not cache_path.is_file():
        return {}
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
        files = data.get("files") if isinstance(data, dict) else None
        if isinstance(files, dict):
            return {
                str(k): v
                for k, v in files.items()
                if isinstance(k, str) and isinstance(v, dict)
            }
    except (OSError, json.JSONDecodeError) as exc:
        _LOGGER.debug("Ignoring unreadable manifest cache %s: %s", cache_path, exc)
    return {}


def _save_manifest_cache(
    cache_path: Path | None, entries: dict[str, dict[str, Any]]
) -> None:
    if cache_path is None:
        return
    try:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_text(
            json.dumps({"version": 1, "files": entries}, indent=2) + "\n",
            encoding="utf-8",
        )
    except OSError as exc:
        _LOGGER.warning("Could not write manifest cache %s: %s", cache_path, exc)


def _matches_required_prefix(entry_path: str, prefixes: tuple[str, ...]) -> bool:
    norm = entry_path.replace("\\", "/").lstrip("./")
    for raw_prefix in prefixes:
        p = raw_prefix.replace("\\", "/").strip().lstrip("./").rstrip("/")
        if not p:
            continue
        if norm == p or norm.startswith(f"{p}/"):
            return True
    return False


def _verify_single_entry(
    entry: ManifestEntry,
    app_root: Path,
    cache_entries: dict[str, dict[str, Any]],
    required_prefixes: tuple[str, ...] | None,
    full_verify: bool,
    defer_changed_hash: bool,
) -> tuple[str, str | None, bool]:
    """Verify one manifest entry, returning (status, message_or_path, cache_mutated)."""
    target = (app_root / entry.path).resolve()
    try:
        target.relative_to(app_root)
    except ValueError:
        return "error", f"Unsafe path outside app directory: {entry.path}", False

    if not target.is_file():
        return "missing", entry.path, False

    st = target.stat()
    actual_size = st.st_size
    if actual_size != entry.size:
        removed = cache_entries.pop(entry.path, None) is not None
        return (
            "altered",
            f"{entry.path} (expected {entry.size} bytes, found {actual_size} bytes)",
            removed,
        )

    must_hash = (
        full_verify
        or required_prefixes is None
        or _matches_required_prefix(entry.path, required_prefixes)
    )
    if not must_hash:
        return "cached", None, False

    actual_mtime_ns = st.st_mtime_ns
    cached_rec = None if full_verify else cache_entries.get(entry.path)
    if (
        cached_rec is not None
        and cached_rec.get("size") == actual_size
        and cached_rec.get("mtime_ns") == actual_mtime_ns
        and str(cached_rec.get("sha256", "")).lower() == entry.sha256
    ):
        return "cached", None, False

    if defer_changed_hash:
        return "pending", entry.path, False

    actual_hash = compute_sha256(target)
    if actual_hash != entry.sha256:
        removed = cache_entries.pop(entry.path, None) is not None
        return "altered", f"{entry.path} (SHA-256 mismatch)", removed

    cache_entries[entry.path] = {
        "size": actual_size,
        "mtime_ns": actual_mtime_ns,
        "sha256": actual_hash,
    }
    return "hashed", None, True


def _collect_manifest_outcomes(
    entries: list[ManifestEntry],
    app_root: Path,
    cache_entries: dict[str, dict[str, Any]],
    required_prefixes: tuple[str, ...] | None,
    full_verify: bool,
    defer_changed_hash: bool,
) -> tuple[dict[str, list[str]], int, int, int, bool]:
    buckets: dict[str, list[str]] = {
        "pending": [],
        "missing": [],
        "altered": [],
        "error": [],
    }
    verified_count = 0
    hashed_count = 0
    cached_count = 0
    cache_dirty = False
    for entry in entries:
        status, detail, mutated = _verify_single_entry(
            entry,
            app_root,
            cache_entries,
            required_prefixes,
            full_verify,
            defer_changed_hash,
        )
        cache_dirty = cache_dirty or mutated
        if status in buckets and detail:
            buckets[status].append(detail)
        elif status == "cached":
            cached_count += 1
            verified_count += 1
        elif status == "hashed":
            hashed_count += 1
            verified_count += 1
    return buckets, verified_count, hashed_count, cached_count, cache_dirty


def verify_manifest(
    app_dir: Path,
    manifest_path: Path | None = None,
    cache_path: Path | None = None,
    required_prefixes: tuple[str, ...] | None = None,
    full_verify: bool = False,
    defer_changed_hash: bool = False,
) -> ManifestCheckResult:
    """Verify model files listed in ``models/MANIFEST.json``."""
    resolved_manifest = (
        manifest_path
        if manifest_path is not None
        else app_dir / "models" / "MANIFEST.json"
    )
    if not resolved_manifest.exists():
        _LOGGER.error("Model manifest not found at %s", resolved_manifest)
        return ManifestCheckResult(
            ok=False,
            listening_allowed=False,
            manifest_path=resolved_manifest,
            errors=[f"Manifest file not found: {resolved_manifest}"],
        )

    try:
        entries = _parse_manifest_entries(
            json.loads(resolved_manifest.read_text(encoding="utf-8"))
        )
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        _LOGGER.error("Failed to read model manifest: %s", exc)
        return ManifestCheckResult(
            ok=False,
            listening_allowed=False,
            manifest_path=resolved_manifest,
            errors=[f"Invalid manifest file: {exc}"],
        )

    if not entries:
        _LOGGER.warning("Model manifest has no registered model files yet.")
        return ManifestCheckResult(
            ok=False,
            listening_allowed=False,
            manifest_path=resolved_manifest,
            errors=[
                "No model files are registered in models/MANIFEST.json yet. "
                "Download the model files listed in README.md and run "
                "'python tools/build_manifest.py'."
            ],
        )

    cache_entries = _load_manifest_cache(cache_path)
    buckets, verified_count, hashed_count, cached_count, cache_dirty = (
        _collect_manifest_outcomes(
            entries,
            app_dir.resolve(),
            cache_entries,
            required_prefixes,
            full_verify,
            defer_changed_hash,
        )
    )
    if cache_dirty:
        _save_manifest_cache(cache_path, cache_entries)

    missing_files = buckets["missing"]
    altered_files = buckets["altered"]
    errors = buckets["error"]
    pending_hash_files = buckets["pending"]
    ok = not missing_files and not altered_files and not errors
    if ok:
        _LOGGER.info(
            "Verified %d model file(s) from manifest (hashed=%d, cached/skipped=%d, full=%s).",
            verified_count,
            hashed_count,
            cached_count,
            full_verify,
        )
    else:
        _LOGGER.error(
            "Model manifest verification failed: %d missing, %d altered, %d error(s).",
            len(missing_files),
            len(altered_files),
            len(errors),
        )

    return ManifestCheckResult(
        ok=ok,
        listening_allowed=ok and not pending_hash_files,
        manifest_path=resolved_manifest,
        verified_count=verified_count,
        hashed_count=hashed_count,
        cached_count=cached_count,
        pending_hash_files=pending_hash_files,
        missing_files=missing_files,
        altered_files=altered_files,
        errors=errors,
    )


def verify_model_path_against_manifest(
    app_dir: Path,
    model_path: Path,
    *,
    trust_custom: bool = False,
) -> tuple[bool, str]:
    """Verify a model file or directory against ``models/MANIFEST.json`` before loading (D5)."""
    manifest_path = app_dir / "models" / "MANIFEST.json"
    if not manifest_path.is_file():
        return True, "No MANIFEST.json present in app_dir."

    try:
        entries = _parse_manifest_entries(
            json.loads(manifest_path.read_text(encoding="utf-8"))
        )
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        return False, f"Invalid model manifest ({type(exc).__name__})."

    app_root = app_dir.resolve()
    resolved_model = model_path.resolve()
    try:
        rel_posix = resolved_model.relative_to(app_root).as_posix().lstrip("./")
    except ValueError:
        if trust_custom and model_path.exists():
            return True, "Trusted external custom model."
        return False, (
            f"Model path '{model_path.name}' is outside app directory and "
            "llm.trust_custom_model is false."
        )

    matched = [
        e
        for e in entries
        if e.path.lstrip("./") == rel_posix
        or e.path.lstrip("./").startswith(f"{rel_posix}/")
    ]
    if not matched:
        if trust_custom and model_path.exists():
            return True, "Trusted unlisted model."
        return False, (
            f"Model '{rel_posix}' is not listed in MANIFEST.json and "
            "llm.trust_custom_model is false."
        )

    for entry in matched:
        target = (app_root / entry.path).resolve()
        if not target.is_file():
            return False, f"Missing model file from manifest: {entry.path}"
        if target.stat().st_size != entry.size:
            return False, f"Model file size mismatch: {entry.path}"
        if compute_sha256(target) != entry.sha256:
            return False, f"Model file SHA-256 mismatch: {entry.path}"
    return True, f"Verified {len(matched)} manifest file(s)."
