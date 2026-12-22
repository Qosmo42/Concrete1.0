from __future__ import annotations

import argparse
import json
import os
import shutil
from collections.abc import Sequence
from contextlib import suppress
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from uuid import uuid4

from app.portable.crypto import (
    load_private_key,
    load_public_key,
    public_key_bytes,
    sign_bytes,
    verify_signature,
)
from app.portable.integrity import build_manifest, discover_protected_files, parse_manifest
from app.portable.paths import PortablePaths


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="generate-app-manifest")
    parser.add_argument("--mount-root", type=Path, required=True)
    parser.add_argument("--release-private-key", type=Path, required=True)
    parser.add_argument("--device-public-key", type=Path, required=True)
    parser.add_argument("--app-version")
    parser.add_argument("--build-number")
    parser.add_argument(
        "--package-list",
        type=Path,
        help="D15 package list whose release identity and required patterns must be satisfied.",
    )
    parser.add_argument("--file", action="append", default=[], dest="files")
    return parser


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    paths = PortablePaths(args.mount_root)
    private_path = args.release_private_key.resolve()
    try:
        private_path.relative_to(args.mount_root.resolve())
    except ValueError:
        pass
    else:
        raise SystemExit("release private key must not be stored on the target USB")
    release_private = load_private_key(private_path)
    device_public = load_public_key(args.device_public_key)
    if public_key_bytes(release_private.public_key()) == public_key_bytes(device_public):
        raise SystemExit("release signing key must be independent from device licensing key")
    protected_files = sorted(
        set(discover_protected_files(paths.product_root)).union(args.files)
    )
    if not protected_files:
        raise SystemExit("no application files were found below KnowledgeVault/app")
    app_version = args.app_version
    build_number = args.build_number
    if args.package_list is not None:
        try:
            package_list = json.loads(args.package_list.read_text(encoding="utf-8"))
            if package_list.get("format_version") != 1:
                raise ValueError("unsupported package list format")
            package_version = str(package_list["app_version"])
            package_build = str(package_list["build_number"])
            required_patterns = [str(value) for value in package_list["required_patterns"]]
        except (OSError, KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
            raise SystemExit("the D15 package list is invalid") from exc
        if app_version is not None and app_version != package_version:
            raise SystemExit("--app-version does not match the D15 package list")
        if build_number is not None and build_number != package_build:
            raise SystemExit("--build-number does not match the D15 package list")
        app_version = package_version
        build_number = package_build
        missing = [
            pattern
            for pattern in required_patterns
            if not any(PurePosixPath(path).match(pattern) for path in protected_files)
        ]
        if missing:
            raise SystemExit(
                "staged application is missing required D15 package entries: "
                + ", ".join(missing)
            )
    if app_version is None or build_number is None:
        raise SystemExit(
            "--app-version and --build-number are required without --package-list"
        )
    manifest = build_manifest(
        paths.product_root,
        app_version=app_version,
        build_number=build_number,
        generated_at=datetime.now(UTC),
        relative_files=protected_files,
    )
    raw = manifest.canonical_bytes()
    signature = sign_bytes(raw, release_private).encode("ascii")
    paths.license_root.mkdir(parents=True, exist_ok=True)
    transaction = paths.license_root / f".manifest-{uuid4().hex}"
    backup = paths.license_root / f".manifest-backup-{uuid4().hex}"
    transaction.mkdir()
    installed: list[Path] = []
    moved_to_backup: list[tuple[Path, Path]] = []
    try:
        staged_manifest = transaction / "app-manifest.json"
        staged_signature = transaction / "app-manifest.sig"
        for path, content in ((staged_manifest, raw), (staged_signature, signature)):
            with path.open("xb") as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
        if parse_manifest(staged_manifest.read_bytes()) != manifest or not verify_signature(
            staged_manifest.read_bytes(),
            staged_signature.read_text(encoding="ascii"),
            release_private.public_key(),
        ):
            raise RuntimeError("manifest read-back verification failed")
        backup.mkdir()
        for destination in (paths.app_manifest, paths.app_manifest_signature):
            if destination.exists():
                backup_path = backup / destination.name
                os.replace(destination, backup_path)
                moved_to_backup.append((backup_path, destination))
        for source, destination in (
            (staged_manifest, paths.app_manifest),
            (staged_signature, paths.app_manifest_signature),
        ):
            os.replace(source, destination)
            installed.append(destination)
        if parse_manifest(paths.app_manifest.read_bytes()) != manifest or not verify_signature(
            paths.app_manifest.read_bytes(),
            paths.app_manifest_signature.read_text(encoding="ascii"),
            release_private.public_key(),
        ):
            raise RuntimeError("installed manifest read-back verification failed")
    except Exception:
        for destination in installed:
            with suppress(OSError):
                destination.unlink()
        for backup_path, destination in moved_to_backup:
            with suppress(OSError):
                os.replace(backup_path, destination)
        raise
    finally:
        shutil.rmtree(transaction, ignore_errors=True)
        shutil.rmtree(backup, ignore_errors=True)
    print(
        json.dumps(
            {
                "status": "manifest-written",
                "file_count": len(manifest.files),
                "manifest": "KnowledgeVault/license/app-manifest.json",
            },
            sort_keys=True,
        )
    )


if __name__ == "__main__":
    main()
