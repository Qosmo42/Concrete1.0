from __future__ import annotations

import hashlib
import json
import os
import shutil
from dataclasses import asdict, dataclass
from pathlib import Path, PurePosixPath

from app.portable.paths import PortablePaths, resolve_relative, validate_relative_path

_COPY_CHUNK = 1024 * 1024
_ALLOWED_DESTINATIONS = ("vault/data/audio", "vault/state", "vault/backups")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(_COPY_CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


@dataclass(frozen=True, slots=True)
class MigrationFile:
    relative_path: str
    size_bytes: int
    sha256: str
    status: str


@dataclass(frozen=True, slots=True)
class MigrationReport:
    dry_run: bool
    source_file_count: int
    copied_file_count: int
    unchanged_file_count: int
    files: tuple[MigrationFile, ...]

    def as_dict(self) -> dict[str, object]:
        return {
            "dry_run": self.dry_run,
            "source_file_count": self.source_file_count,
            "copied_file_count": self.copied_file_count,
            "unchanged_file_count": self.unchanged_file_count,
            "files": [asdict(item) for item in self.files],
            "source_data_preserved": True,
        }


def _inventory(source: Path) -> list[tuple[Path, PurePosixPath, int, str]]:
    root = source.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("source must be an existing directory")
    result: list[tuple[Path, PurePosixPath, int, str]] = []
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("symbolic links are forbidden in migration sources")
        if not path.is_file():
            continue
        relative = PurePosixPath(path.relative_to(root).as_posix())
        validate_relative_path(relative.as_posix())
        result.append((path, relative, path.stat().st_size, sha256_file(path)))
    return result


def migrate_local_data(
    *,
    source: Path,
    paths: PortablePaths,
    destination: str = "vault/data/audio",
    dry_run: bool,
    confirmed_test_data_only: bool,
) -> MigrationReport:
    """Copy verified test data to USB without deleting the computer copy."""

    if not confirmed_test_data_only:
        raise ValueError("explicit test-data-only confirmation is required")
    destination_path = validate_relative_path(destination).as_posix()
    if destination_path not in _ALLOWED_DESTINATIONS:
        raise ValueError("destination is not an allowed mutable portable directory")
    source_root = source.resolve(strict=True)
    try:
        source_root.relative_to(paths.product_root.resolve())
    except ValueError:
        pass
    else:
        raise ValueError("source must be local data outside the target USB product root")

    inventory = _inventory(source_root)
    destination_root = resolve_relative(paths.product_root, destination_path)
    migration_key = hashlib.sha256(
        (str(source_root).casefold() + "\0" + destination_path).encode("utf-8")
    ).hexdigest()[:24]
    stage_root = paths.temp_root / f"migration-{migration_key}"
    reports: list[MigrationFile] = []
    copied = 0
    unchanged = 0

    for _, relative, size_bytes, digest in inventory:
        final_path = destination_root.joinpath(*relative.parts)
        if final_path.exists():
            if not final_path.is_file() or sha256_file(final_path) != digest:
                raise FileExistsError(
                    f"destination contains different content: {relative.as_posix()}"
                )
            status = "unchanged"
            unchanged += 1
        else:
            status = "would_copy" if dry_run else "copied"
            copied += 1
        reports.append(MigrationFile(relative.as_posix(), size_bytes, digest, status))

    if dry_run:
        return MigrationReport(True, len(inventory), copied, unchanged, tuple(reports))

    stage_root.mkdir(parents=True, exist_ok=True)
    try:
        for source_path, relative, _, digest in inventory:
            final_path = destination_root.joinpath(*relative.parts)
            if final_path.exists():
                continue
            staged = stage_root.joinpath(*relative.parts)
            staged.parent.mkdir(parents=True, exist_ok=True)
            if not staged.exists() or sha256_file(staged) != digest:
                staged.unlink(missing_ok=True)
                with source_path.open("rb") as source_stream, staged.open("xb") as target:
                    while chunk := source_stream.read(_COPY_CHUNK):
                        target.write(chunk)
                    target.flush()
                    os.fsync(target.fileno())
            if sha256_file(staged) != digest:
                raise OSError(f"staged hash mismatch: {relative.as_posix()}")

        for _, relative, _, digest in inventory:
            final_path = destination_root.joinpath(*relative.parts)
            if final_path.exists():
                if sha256_file(final_path) != digest:
                    raise FileExistsError(
                        f"destination changed during migration: {relative.as_posix()}"
                    )
                continue
            staged = stage_root.joinpath(*relative.parts)
            if sha256_file(staged) != digest:
                raise OSError(f"staged hash mismatch: {relative.as_posix()}")
            final_path.parent.mkdir(parents=True, exist_ok=True)
            os.replace(staged, final_path)
            if sha256_file(final_path) != digest:
                raise OSError(f"installed hash mismatch: {relative.as_posix()}")

        state_path = paths.state_root / f"migration-{migration_key}.json"
        state_path.parent.mkdir(parents=True, exist_ok=True)
        temporary_state = paths.temp_root / f".migration-state-{migration_key}.tmp"
        state_bytes = json.dumps(
            {
                "format_version": 1,
                "destination": destination_path,
                "source_fingerprint": migration_key,
                "files": [
                    {"path": item.relative_path, "sha256": item.sha256}
                    for item in reports
                ],
                "source_data_preserved": True,
            },
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
        with temporary_state.open("wb") as stream:
            stream.write(state_bytes)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary_state, state_path)
    finally:
        shutil.rmtree(stage_root, ignore_errors=True)
    return MigrationReport(False, len(inventory), copied, unchanged, tuple(reports))
