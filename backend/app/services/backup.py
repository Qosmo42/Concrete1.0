from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import os
import re
import secrets
import shutil
import sqlite3
import struct
import subprocess
import zipfile
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

import sqlalchemy as sa
from argon2.low_level import Type, hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.cursor import decode_timestamp_cursor, encode_timestamp_cursor
from app.core.errors import AppError, ConflictError, NotFoundError
from app.db.database import Database
from app.models.analysis import AnalysisCandidate, MeetingAnalysis
from app.models.authorization import ProjectAuthorizationProfile
from app.models.backup import BackupRecord, BackupRestorePreview
from app.models.enums import (
    AnalysisCandidateCategory,
    AuthorizationProfileStatus,
    BackupStatus,
    Classification,
    ProviderPolicy,
    RelationshipReviewStatus,
    RelationshipType,
)
from app.models.privacy import PrivacySettings
from app.models.relationships import PersonRelationship, RelationshipEvidence
from app.models.transcription import TranscriptSegment
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import PortableRuntimeGuard
from app.schemas.authorization import ProjectAuthorizationCreate
from app.schemas.backup import (
    BackupListRead,
    BackupRead,
    BackupRestorePreviewRead,
    BackupRestoreRead,
    BackupVerifyRead,
)
from app.schemas.relationships import RelationshipCreate, RelationshipEvidenceCreate
from app.services.access import AccessContext
from app.services.audit import add_audit_event
from app.services.authorization import AuthorizationService
from app.services.relationships import RelationshipService

_MAGIC = b"KVB1"
_FORMAT_VERSION = 1
_CURSOR_KIND = "backups"
_SAFE_FILENAME = re.compile(
    r"^(?:(?:knowledge-vault-backup|protection)-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{32}"
    r"|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.kvb$"
)


class _ReentrantAsyncLock:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._owner: asyncio.Task[object] | None = None
        self._depth = 0

    async def __aenter__(self) -> None:
        task = asyncio.current_task()
        if task is not None and task is self._owner:
            self._depth += 1
            return
        await self._lock.acquire()
        self._owner = task
        self._depth = 1

    async def __aexit__(self, *_exc: object) -> None:
        if asyncio.current_task() is not self._owner:
            raise RuntimeError("backup lock released by a non-owner")
        self._depth -= 1
        if self._depth == 0:
            self._owner = None
            self._lock.release()


_LOCK = _ReentrantAsyncLock()
_KDF_TIME_COST = 3
_KDF_MEMORY_COST = 64 * 1024
_KDF_PARALLELISM = 2
_LEGACY_SCRYPT_N = 2**14
_LEGACY_SCRYPT_R = 8
_LEGACY_SCRYPT_P = 1
_LEGACY_CONFIGURATION_AAD = b"knowledge-vault-configuration-backup-v1"
_MAX_HEADER_BYTES = 16 * 1024
_MAX_MEMBER_COUNT = 100_000


def _canonical_json(value: object) -> bytes:
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")


def _sha256(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value


@dataclass(frozen=True, slots=True)
class _VerifiedPackage:
    header: dict[str, object]
    files: dict[str, bytes]
    manifest: dict[str, object]
    legacy_snapshot: dict[str, object] | None = None


class BackupService:
    @staticmethod
    def _postgres_executable(settings: Settings, executable: str) -> str:
        if settings.postgresql_bin_dir is not None:
            root = settings.postgresql_bin_dir.resolve()
            filename = f"{executable}.exe" if os.name == "nt" else executable
            candidate = (root / filename).resolve()
            if candidate.parent == root and candidate.is_file():
                return str(candidate)
            raise AppError(
                code="BACKUP_DATABASE_TOOL_UNAVAILABLE",
                message="The configured PostgreSQL backup tools are unavailable on the server.",
                status_code=503,
            )
        resolved = shutil.which(executable)
        if resolved is None:
            raise AppError(
                code="BACKUP_DATABASE_TOOL_UNAVAILABLE",
                message="The PostgreSQL backup tools are unavailable on the server.",
                status_code=503,
            )
        return resolved

    @staticmethod
    def _storage_root(
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> Path:
        if settings.runtime_mode == "usb_license":
            try:
                guard.validate_now()
                guard.apply_storage_paths()
            except PortableAuthorizationError as exc:
                raise AppError(
                    code=exc.code,
                    message="Licensed removable storage is unavailable.",
                    status_code=503,
                    retryable=True,
                ) from exc
            if settings.vault_storage_root is None:
                raise AppError(
                    code="USB_NOT_FOUND",
                    message="Licensed removable storage is unavailable.",
                    status_code=503,
                    retryable=True,
                )
            expected = (settings.vault_storage_root.resolve() / "backups").resolve()
            configured = (
                settings.backup_storage_root.resolve()
                if settings.backup_storage_root is not None
                else expected
            )
            if configured != expected:
                raise AppError(
                    code="BACKUP_STORAGE_INVALID",
                    message="The backup storage root is outside controlled USB storage.",
                    status_code=500,
                )
            root = expected
        else:
            root = (
                settings.backup_storage_root
                or Path(__file__).resolve().parents[2] / "data" / "backups"
            ).resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    @staticmethod
    def _database_path(settings: Settings) -> Path:
        url = make_url(settings.database_url)
        if not url.drivername.startswith("sqlite"):
            raise AppError(
                code="BACKUP_DATABASE_UNSUPPORTED",
                message="This runtime requires the PostgreSQL backup adapter.",
                status_code=501,
            )
        if not url.database or url.database == ":memory:":
            raise AppError(
                code="BACKUP_DATABASE_UNSUPPORTED",
                message="In-memory databases cannot be backed up.",
                status_code=409,
            )
        return Path(url.database).resolve()

    @staticmethod
    def _database_kind(settings: Settings) -> str:
        driver = make_url(settings.database_url).drivername
        if driver.startswith("sqlite"):
            return "sqlite"
        if driver.startswith("postgresql") or driver.startswith("postgres"):
            return "postgresql"
        raise AppError(
            code="BACKUP_DATABASE_UNSUPPORTED",
            message="The configured database does not have a backup adapter.",
            status_code=501,
        )

    @staticmethod
    def _postgres_command(
        settings: Settings,
        *,
        executable: str,
    ) -> tuple[list[str], dict[str, str]]:
        resolved = BackupService._postgres_executable(settings, executable)
        url = make_url(settings.database_url)
        if not url.database:
            raise AppError(
                code="BACKUP_DATABASE_UNSUPPORTED",
                message="The PostgreSQL database name is unavailable.",
                status_code=500,
            )
        command = [resolved]
        if url.host:
            command.extend(["--host", url.host])
        if url.port:
            command.extend(["--port", str(url.port)])
        if url.username:
            command.extend(["--username", url.username])
        command.extend(["--dbname", url.database])
        environment = os.environ.copy()
        if url.password:
            environment["PGPASSWORD"] = url.password
        return command, environment

    @classmethod
    def _postgres_snapshot(
        cls,
        settings: Settings,
        destination: Path,
    ) -> None:
        destination.unlink(missing_ok=True)
        command, environment = cls._postgres_command(settings, executable="pg_dump")
        command.extend(
            [
                "--format=custom",
                "--no-owner",
                "--no-privileges",
                "--file",
                str(destination),
            ]
        )
        try:
            result = subprocess.run(
                command,
                env=environment,
                capture_output=True,
                check=False,
                timeout=600,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AppError(
                code="BACKUP_DATABASE_EXPORT_FAILED",
                message="The PostgreSQL database export failed.",
                status_code=503,
                retryable=True,
            ) from exc
        if result.returncode != 0 or not destination.is_file() or destination.stat().st_size == 0:
            destination.unlink(missing_ok=True)
            raise AppError(
                code="BACKUP_DATABASE_EXPORT_FAILED",
                message="The PostgreSQL database export failed.",
                status_code=503,
                retryable=True,
            )
        with destination.open("rb+") as stream:
            os.fsync(stream.fileno())

    @staticmethod
    def _sqlite_snapshot(source: Path, destination: Path) -> None:
        destination.unlink(missing_ok=True)
        with (
            closing(sqlite3.connect(source)) as source_connection,
            closing(sqlite3.connect(destination)) as destination_connection,
        ):
            source_connection.backup(destination_connection)
            result = destination_connection.execute("PRAGMA integrity_check").fetchone()
            if result != ("ok",):
                raise sqlite3.DatabaseError("backup snapshot failed integrity_check")
        # Windows rejects FlushFileBuffers on a read-only descriptor.
        with destination.open("rb+") as stream:
            os.fsync(stream.fileno())

    @staticmethod
    def _migration_revision_from_sqlite(database_path: Path) -> str:
        try:
            with closing(sqlite3.connect(database_path)) as connection:
                row = connection.execute("SELECT version_num FROM alembic_version").fetchone()
        except sqlite3.DatabaseError as exc:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The backup database export is invalid.",
                status_code=422,
            ) from exc
        if row is None or not isinstance(row[0], str):
            raise AppError(
                code="BACKUP_MIGRATION_INVALID",
                message="The backup has no database migration revision.",
                status_code=422,
            )
        return row[0]

    @staticmethod
    def _package_database_kind(verified: _VerifiedPackage) -> str:
        metadata_bytes = verified.files.get("metadata/version.json")
        try:
            metadata = json.loads(metadata_bytes) if metadata_bytes is not None else None
            database_kind = metadata["database_kind"]
        except (KeyError, TypeError, json.JSONDecodeError) as exc:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The backup database metadata is invalid.",
                status_code=422,
            ) from exc
        if database_kind not in {"sqlite", "postgresql"}:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The backup database kind is unsupported.",
                status_code=422,
            )
        expected_path = (
            "database/database.sqlite" if database_kind == "sqlite" else "database/database.dump"
        )
        if expected_path not in verified.files:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The backup has no database export.",
                status_code=422,
            )
        return str(database_kind)

    @staticmethod
    def _database_export(verified: _VerifiedPackage, *, database_kind: str) -> bytes:
        path = "database/database.sqlite" if database_kind == "sqlite" else "database/database.dump"
        content = verified.files.get(path)
        if content is None:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The backup has no database export.",
                status_code=422,
            )
        return content

    @classmethod
    def _postgres_dump_table_count(cls, settings: Settings, dump_path: Path) -> int:
        executable = cls._postgres_executable(settings, "pg_restore")
        try:
            result = subprocess.run(
                [executable, "--list", str(dump_path)],
                capture_output=True,
                check=False,
                timeout=120,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The PostgreSQL database export is invalid.",
                status_code=422,
            ) from exc
        if result.returncode != 0:
            raise AppError(
                code="BACKUP_DATABASE_INVALID",
                message="The PostgreSQL database export is invalid.",
                status_code=422,
            )
        return sum(
            b" TABLE DATA " in line
            for line in result.stdout.splitlines()
            if line and not line.startswith(b";")
        )

    @classmethod
    def _postgres_dump_revision(cls, settings: Settings, dump_path: Path) -> str:
        executable = cls._postgres_executable(settings, "pg_restore")
        try:
            result = subprocess.run(
                [
                    executable,
                    "--data-only",
                    "--table=alembic_version",
                    "--file=-",
                    str(dump_path),
                ],
                capture_output=True,
                check=False,
                timeout=120,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AppError(
                code="BACKUP_MIGRATION_INVALID",
                message="The PostgreSQL migration export is invalid.",
                status_code=422,
            ) from exc
        if result.returncode != 0:
            raise AppError(
                code="BACKUP_MIGRATION_INVALID",
                message="The PostgreSQL migration export is invalid.",
                status_code=422,
            )
        try:
            lines = result.stdout.decode("utf-8", errors="strict").splitlines()
        except UnicodeDecodeError as exc:
            raise AppError(
                code="BACKUP_MIGRATION_INVALID",
                message="The PostgreSQL migration export is invalid.",
                status_code=422,
            ) from exc
        for index, line in enumerate(lines):
            if (
                line.startswith("COPY ")
                and "alembic_version" in line
                and line.endswith("FROM stdin;")
            ):
                for value in lines[index + 1 :]:
                    candidate = value.strip()
                    if not candidate:
                        continue
                    if candidate == r"\.":
                        break
                    if re.fullmatch(r"[0-9A-Za-z_.-]{1,128}", candidate):
                        return candidate
        raise AppError(
            code="BACKUP_MIGRATION_INVALID",
            message="The PostgreSQL migration revision is unavailable.",
            status_code=422,
        )

    @classmethod
    def _replace_postgresql_database(
        cls,
        settings: Settings,
        source_bytes: bytes,
        temporary: Path,
    ) -> None:
        temporary.write_bytes(source_bytes)
        command, environment = cls._postgres_command(settings, executable="pg_restore")
        command.extend(
            [
                "--clean",
                "--if-exists",
                "--single-transaction",
                "--no-owner",
                "--no-privileges",
                str(temporary),
            ]
        )
        try:
            result = subprocess.run(
                command,
                env=environment,
                capture_output=True,
                check=False,
                timeout=900,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise AppError(
                code="BACKUP_DATABASE_RESTORE_FAILED",
                message="The PostgreSQL database restore failed.",
                status_code=500,
            ) from exc
        finally:
            temporary.unlink(missing_ok=True)
        if result.returncode != 0:
            raise AppError(
                code="BACKUP_DATABASE_RESTORE_FAILED",
                message="The PostgreSQL database restore failed.",
                status_code=500,
            )

    @staticmethod
    def _collect_files(
        settings: Settings,
        snapshot_path: Path,
        *,
        database_kind: str,
    ) -> dict[str, bytes]:
        database_name = (
            "database/database.sqlite" if database_kind == "sqlite" else "database/database.dump"
        )
        files = {database_name: snapshot_path.read_bytes()}
        roots: list[tuple[str, Path | None]] = [
            ("audio", settings.audio_storage_root),
            ("voice-state", settings.voice_qa_state_root),
        ]
        for prefix, configured in roots:
            if configured is None:
                continue
            root = configured.resolve()
            if not root.is_dir():
                continue
            for path in sorted(root.rglob("*")):
                if not path.is_file():
                    continue
                resolved = path.resolve()
                if not resolved.is_relative_to(root):
                    continue
                relative = PurePosixPath(*resolved.relative_to(root).parts)
                files[f"{prefix}/{relative.as_posix()}"] = resolved.read_bytes()
        return files

    @classmethod
    def _build_archive(
        cls,
        *,
        files: dict[str, bytes],
        settings: Settings,
        migration_revision: str,
        database_kind: str,
    ) -> tuple[bytes, str]:
        inventory = [
            {"path": path, "size_bytes": len(content), "sha256": _sha256(content)}
            for path, content in sorted(files.items())
        ]
        metadata = _canonical_json(
            {
                "format_version": _FORMAT_VERSION,
                "app_version": settings.app_version,
                "build_sha": settings.build_sha,
                "migration_revision": migration_revision,
                "created_at": datetime.now(UTC).isoformat(),
                "database_kind": database_kind,
                "audio_file_count": sum(
                    item["path"].startswith(("audio/", "voice-state/")) for item in inventory
                ),
            }
        )
        files = {**files, "metadata/version.json": metadata}
        inventory.append(
            {
                "path": "metadata/version.json",
                "size_bytes": len(metadata),
                "sha256": _sha256(metadata),
            }
        )
        manifest_bytes = _canonical_json(
            {
                "format_version": _FORMAT_VERSION,
                "migration_revision": migration_revision,
                "files": sorted(inventory, key=lambda item: str(item["path"])),
            }
        )
        output = io.BytesIO()
        with zipfile.ZipFile(
            output,
            mode="w",
            compression=zipfile.ZIP_DEFLATED,
            compresslevel=6,
        ) as archive:
            for path, content in sorted(files.items()):
                archive.writestr(path, content)
            archive.writestr("manifest.json", manifest_bytes)
        return output.getvalue(), _sha256(manifest_bytes)

    @staticmethod
    def _derive_key(password: str, salt: bytes, header: dict[str, object]) -> bytes:
        kdf = header.get("kdf")
        if not isinstance(kdf, dict):
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup key derivation format is unsupported.",
                status_code=422,
            )
        name = kdf.get("name")
        if name == "scrypt":
            try:
                n = int(kdf["n"])
                r = int(kdf["r"])
                p = int(kdf["p"])
            except (KeyError, TypeError, ValueError) as exc:
                raise AppError(
                    code="BACKUP_FORMAT_INVALID",
                    message="The backup key derivation parameters are invalid.",
                    status_code=422,
                ) from exc
            if (
                n < 2**12
                or n > 2**20
                or n & (n - 1)
                or not 1 <= r <= 32
                or not 1 <= p <= 16
                or n * r * p > 2**25
            ):
                raise AppError(
                    code="BACKUP_FORMAT_INVALID",
                    message="The backup key derivation parameters are invalid.",
                    status_code=422,
                )
            return Scrypt(salt=salt, length=32, n=n, r=r, p=p).derive(password.encode("utf-8"))
        if name != "argon2id":
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup key derivation format is unsupported.",
                status_code=422,
            )
        try:
            time_cost = int(kdf["time_cost"])
            memory_cost = int(kdf["memory_cost_kib"])
            parallelism = int(kdf["parallelism"])
        except (KeyError, TypeError, ValueError) as exc:
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup key derivation parameters are invalid.",
                status_code=422,
            ) from exc
        if (
            not 1 <= time_cost <= 10
            or not 8 * 1024 <= memory_cost <= 1024 * 1024
            or not 1 <= parallelism <= 16
        ):
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup key derivation parameters are invalid.",
                status_code=422,
            )
        return hash_secret_raw(
            secret=password.encode("utf-8"),
            salt=salt,
            time_cost=time_cost,
            memory_cost=memory_cost,
            parallelism=parallelism,
            hash_len=32,
            type=Type.ID,
        )

    @classmethod
    def _encrypt(
        cls,
        *,
        archive: bytes,
        manifest_sha256: str,
        password: str,
        migration_revision: str,
    ) -> bytes:
        salt = secrets.token_bytes(16)
        nonce = secrets.token_bytes(12)
        header = {
            "format_version": _FORMAT_VERSION,
            "cipher": "AES-256-GCM",
            "kdf": {
                "name": "argon2id",
                "time_cost": _KDF_TIME_COST,
                "memory_cost_kib": _KDF_MEMORY_COST,
                "parallelism": _KDF_PARALLELISM,
            },
            "salt": base64.b64encode(salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "manifest_sha256": manifest_sha256,
            "migration_revision": migration_revision,
        }
        header_bytes = _canonical_json(header)
        key = cls._derive_key(password, salt, header)
        ciphertext = AESGCM(key).encrypt(nonce, archive, header_bytes)
        return _MAGIC + struct.pack(">I", len(header_bytes)) + header_bytes + ciphertext

    @classmethod
    def _decrypt_legacy_configuration(
        cls,
        package: bytes,
        *,
        password: str,
    ) -> _VerifiedPackage:
        if len(package) < 4 + 16 + 12 + 16 or package[:4] != _MAGIC:
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup format is invalid.",
                status_code=422,
            )
        salt = package[4:20]
        nonce = package[20:32]
        ciphertext = package[32:]
        header: dict[str, object] = {
            "format_version": 1,
            "cipher": "AES-256-GCM",
            "kdf": {
                "name": "scrypt",
                "n": _LEGACY_SCRYPT_N,
                "r": _LEGACY_SCRYPT_R,
                "p": _LEGACY_SCRYPT_P,
            },
            "legacy_layout": "d13-configuration",
        }
        key = cls._derive_key(password, salt, header)
        try:
            plaintext = AESGCM(key).decrypt(
                nonce,
                ciphertext,
                _LEGACY_CONFIGURATION_AAD,
            )
            snapshot = json.loads(plaintext.decode("utf-8"))
        except (InvalidTag, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise AppError(
                code="BACKUP_PASSWORD_INVALID",
                message="The backup password or package integrity is invalid.",
                status_code=422,
            ) from exc
        if (
            not isinstance(snapshot, dict)
            or snapshot.get("format") != 1
            or snapshot.get("scope") != "configuration"
        ):
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The legacy backup payload is invalid.",
                status_code=422,
            )
        snapshot_bytes = _canonical_json(snapshot)
        return _VerifiedPackage(
            header=header,
            files={"legacy/configuration.json": snapshot_bytes},
            manifest={
                "format_version": 1,
                "migration_revision": "0012_d13_governance",
                "legacy_configuration": True,
                "files": [
                    {
                        "path": "legacy/configuration.json",
                        "size_bytes": len(snapshot_bytes),
                        "sha256": _sha256(snapshot_bytes),
                    }
                ],
            },
            legacy_snapshot=snapshot,
        )

    @classmethod
    def _decrypt_and_verify(cls, package: bytes, *, password: str) -> _VerifiedPackage:
        if len(package) < 8 or package[:4] != _MAGIC:
            raise AppError(
                code="BACKUP_FORMAT_INVALID",
                message="The backup format is invalid.",
                status_code=422,
            )
        header_length = struct.unpack(">I", package[4:8])[0]
        if not 1 <= header_length <= _MAX_HEADER_BYTES or len(package) <= 8 + header_length:
            return cls._decrypt_legacy_configuration(package, password=password)
        header_bytes = package[8 : 8 + header_length]
        try:
            header = json.loads(header_bytes)
            salt = base64.b64decode(header["salt"], validate=True)
            nonce = base64.b64decode(header["nonce"], validate=True)
            format_version = int(header["format_version"])
        except (
            KeyError,
            TypeError,
            ValueError,
            json.JSONDecodeError,
        ):
            return cls._decrypt_legacy_configuration(package, password=password)
        if format_version != _FORMAT_VERSION or len(salt) != 16 or len(nonce) != 12:
            raise AppError(
                code="BACKUP_FORMAT_UNSUPPORTED",
                message="The backup format version is unsupported.",
                status_code=422,
            )
        key = cls._derive_key(password, salt, header)
        try:
            archive_bytes = AESGCM(key).decrypt(
                nonce,
                package[8 + header_length :],
                header_bytes,
            )
        except InvalidTag as exc:
            raise AppError(
                code="BACKUP_PASSWORD_INVALID",
                message="The backup password or package integrity is invalid.",
                status_code=422,
            ) from exc
        try:
            with zipfile.ZipFile(io.BytesIO(archive_bytes), mode="r") as archive:
                names = archive.namelist()
                if (
                    len(names) > _MAX_MEMBER_COUNT
                    or len(names) != len(set(names))
                    or "manifest.json" not in names
                ):
                    raise ValueError
                for name in names:
                    path = PurePosixPath(name)
                    if path.is_absolute() or any(part in {"", ".", ".."} for part in path.parts):
                        raise ValueError
                files = {name: archive.read(name) for name in names}
        except (OSError, ValueError, zipfile.BadZipFile, RuntimeError) as exc:
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The decrypted backup archive is invalid.",
                status_code=422,
            ) from exc
        manifest_bytes = files.pop("manifest.json")
        if _sha256(manifest_bytes) != header.get("manifest_sha256"):
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The backup manifest integrity check failed.",
                status_code=422,
            )
        try:
            manifest = json.loads(manifest_bytes)
            inventory = manifest["files"]
        except (KeyError, TypeError, json.JSONDecodeError) as exc:
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The backup manifest is invalid.",
                status_code=422,
            ) from exc
        if (
            manifest.get("format_version") != _FORMAT_VERSION
            or manifest.get("migration_revision") != header.get("migration_revision")
            or not isinstance(inventory, list)
        ):
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The backup manifest metadata is inconsistent.",
                status_code=422,
            )
        expected_paths: set[str] = set()
        for item in inventory:
            try:
                path = str(item["path"])
                size = int(item["size_bytes"])
                digest = str(item["sha256"])
            except (KeyError, TypeError, ValueError) as exc:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="The backup file inventory is invalid.",
                    status_code=422,
                ) from exc
            content = files.get(path)
            if (
                content is None
                or len(content) != size
                or _sha256(content) != digest
                or path in expected_paths
            ):
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A backup file failed SHA-256 verification.",
                    status_code=422,
                )
            expected_paths.add(path)
        if expected_paths != set(files):
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The backup contains unlisted files.",
                status_code=422,
            )
        return _VerifiedPackage(header=header, files=files, manifest=manifest)

    @staticmethod
    def _write_atomic(root: Path, filename: str, content: bytes) -> Path:
        if not _SAFE_FILENAME.fullmatch(filename):
            raise AppError(
                code="BACKUP_FILENAME_INVALID",
                message="The backup filename is invalid.",
                status_code=500,
            )
        target = (root / filename).resolve()
        if target.parent != root.resolve():
            raise AppError(
                code="BACKUP_STORAGE_INVALID",
                message="The backup target is outside controlled storage.",
                status_code=500,
            )
        temporary = root / f".{filename}.{uuid4().hex}.tmp"
        try:
            with temporary.open("xb") as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        except OSError as exc:
            temporary.unlink(missing_ok=True)
            target.unlink(missing_ok=True)
            raise AppError(
                code="BACKUP_WRITE_FAILED",
                message="The encrypted backup could not be written.",
                status_code=503,
                retryable=True,
            ) from exc
        return target

    async def _create_package(
        self,
        *,
        settings: Settings,
        guard: PortableRuntimeGuard,
        password: str,
        prefix: str,
        migration_revision: str,
    ) -> tuple[str, bytes]:
        root = self._storage_root(settings, guard)
        database_kind = self._database_kind(settings)
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
        filename = f"{prefix}-{stamp}-{uuid4().hex}.kvb"
        snapshot = root / (
            f".snapshot-{uuid4().hex}.sqlite"
            if database_kind == "sqlite"
            else f".snapshot-{uuid4().hex}.dump"
        )
        try:
            if database_kind == "sqlite":
                await asyncio.to_thread(
                    self._sqlite_snapshot,
                    self._database_path(settings),
                    snapshot,
                )
            else:
                await asyncio.to_thread(self._postgres_snapshot, settings, snapshot)
            files = await asyncio.to_thread(
                self._collect_files,
                settings,
                snapshot,
                database_kind=database_kind,
            )
            archive, manifest_hash = await asyncio.to_thread(
                self._build_archive,
                files=files,
                settings=settings,
                migration_revision=migration_revision,
                database_kind=database_kind,
            )
            package = await asyncio.to_thread(
                self._encrypt,
                archive=archive,
                manifest_sha256=manifest_hash,
                password=password,
                migration_revision=migration_revision,
            )
            if settings.runtime_mode == "usb_license":
                self._storage_root(settings, guard)
            await asyncio.to_thread(
                self._write_atomic,
                root,
                filename,
                package,
            )
            return filename, package
        finally:
            snapshot.unlink(missing_ok=True)

    async def create(
        self,
        session: AsyncSession,
        *,
        database: Database,
        settings: Settings,
        guard: PortableRuntimeGuard,
        context: AccessContext,
        password: str,
        protection: bool = False,
    ) -> BackupRead:
        del database
        async with _LOCK:
            revision = await session.scalar(sa.text("SELECT version_num FROM alembic_version"))
            if not isinstance(revision, str):
                raise AppError(
                    code="BACKUP_MIGRATION_INVALID",
                    message="The current database migration revision is unavailable.",
                    status_code=500,
                )
            await session.commit()
            filename, package = await self._create_package(
                settings=settings,
                guard=guard,
                password=password,
                prefix="protection" if protection else "knowledge-vault-backup",
                migration_revision=revision,
            )
            root = self._storage_root(settings, guard)
            target = root / filename
            record = BackupRecord(
                vault_id=context.vault_id,
                filename=filename,
                status=BackupStatus.READY,
                format_version=_FORMAT_VERSION,
                migration_revision=revision,
                size_bytes=len(package),
                package_sha256=_sha256(package),
                created_by=context.actor_id,
            )
            session.add(record)
            try:
                await session.flush()
                add_audit_event(
                    session,
                    context=context,
                    event_type=("backup.protection_created" if protection else "backup.created"),
                    resource_type="backup",
                    resource_id=record.id,
                    action="create",
                    classification=Classification.L3,
                    metadata={
                        "format_version": _FORMAT_VERSION,
                        "size_bytes": len(package),
                        "package_sha256": record.package_sha256,
                    },
                )
                await session.commit()
            except Exception:
                await session.rollback()
                target.unlink(missing_ok=True)
                raise
            await session.refresh(record)
            return BackupRead.model_validate(record)

    async def _get_record(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        backup_id: UUID,
        for_update: bool = False,
    ) -> BackupRecord:
        statement = sa.select(BackupRecord).where(
            BackupRecord.id == backup_id,
            BackupRecord.vault_id == context.vault_id,
            BackupRecord.deleted_at.is_(None),
            BackupRecord.status == BackupStatus.READY,
        )
        if for_update:
            statement = statement.with_for_update()
        record = await session.scalar(statement)
        if record is None:
            raise NotFoundError("Backup", backup_id)
        return record

    async def list(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        limit: int,
        cursor: str | None,
    ) -> BackupListRead:
        predicates: list[sa.ColumnElement[bool]] = [
            BackupRecord.vault_id == context.vault_id,
            BackupRecord.deleted_at.is_(None),
            BackupRecord.status == BackupStatus.READY,
        ]
        if cursor is not None:
            created_at, item_id = decode_timestamp_cursor(cursor, kind=_CURSOR_KIND)
            predicates.append(
                sa.or_(
                    BackupRecord.created_at < created_at,
                    sa.and_(
                        BackupRecord.created_at == created_at,
                        BackupRecord.id < item_id,
                    ),
                )
            )
        records = list(
            (
                await session.scalars(
                    sa.select(BackupRecord)
                    .where(*predicates)
                    .order_by(BackupRecord.created_at.desc(), BackupRecord.id.desc())
                    .limit(limit + 1)
                )
            ).all()
        )
        page = records[:limit]
        next_cursor = None
        if len(records) > limit and page:
            next_cursor = encode_timestamp_cursor(
                kind=_CURSOR_KIND,
                timestamp=page[-1].created_at,
                item_id=page[-1].id,
            )
        return BackupListRead(
            items=[BackupRead.model_validate(item) for item in page],
            next_cursor=next_cursor,
        )

    async def _load_verified(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        backup_id: UUID,
        password: str,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> tuple[BackupRecord, bytes, _VerifiedPackage]:
        record = await self._get_record(
            session,
            context=context,
            backup_id=backup_id,
        )
        root = self._storage_root(settings, guard)
        if not _SAFE_FILENAME.fullmatch(record.filename):
            raise AppError(
                code="BACKUP_STORAGE_INVALID",
                message="The backup record has an invalid filename.",
                status_code=422,
            )
        path = (root / record.filename).resolve()
        if path.parent != root or not path.is_file():
            raise NotFoundError("Backup file", backup_id)
        package = await asyncio.to_thread(path.read_bytes)
        if _sha256(package) != record.package_sha256:
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The encrypted backup package was modified.",
                status_code=422,
            )
        verified = await asyncio.to_thread(
            self._decrypt_and_verify,
            package,
            password=password,
        )
        return record, package, verified

    async def verify(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        backup_id: UUID,
        password: str,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> BackupVerifyRead:
        record, _package, verified = await self._load_verified(
            session,
            context=context,
            backup_id=backup_id,
            password=password,
            settings=settings,
            guard=guard,
        )
        revision = str(verified.manifest.get("migration_revision", ""))
        if revision != record.migration_revision:
            raise AppError(
                code="BACKUP_MIGRATION_INVALID",
                message="The backup migration metadata is inconsistent.",
                status_code=422,
            )
        verified_at = datetime.now(UTC)
        record.verified_at = verified_at
        add_audit_event(
            session,
            context=context,
            event_type="backup.verified",
            resource_type="backup",
            resource_id=record.id,
            action="verify",
            classification=Classification.L3,
            metadata={
                "package_sha256": record.package_sha256,
                "file_count": len(verified.files),
            },
        )
        await session.commit()
        return BackupVerifyRead(
            valid=True,
            format_version=int(verified.header["format_version"]),
            migration_revision=revision,
            file_count=len(verified.files),
            verified_at=verified_at,
        )

    async def preview_restore(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        backup_id: UUID,
        password: str,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> BackupRestorePreviewRead:
        record, package, verified = await self._load_verified(
            session,
            context=context,
            backup_id=backup_id,
            password=password,
            settings=settings,
            guard=guard,
        )
        legacy_snapshot = verified.legacy_snapshot
        if legacy_snapshot is not None:
            if legacy_snapshot.get("vault_id") != str(context.vault_id):
                raise AppError(
                    code="BACKUP_VAULT_MISMATCH",
                    message="The backup belongs to a different vault.",
                    status_code=403,
                )
            profiles = legacy_snapshot.get("profiles", [])
            relationships = legacy_snapshot.get("relationships", [])
            privacy = legacy_snapshot.get("privacy")
            if not isinstance(profiles, list) or not isinstance(relationships, list):
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="The legacy backup inventory is invalid.",
                    status_code=422,
                )
            revision = "0012_d13_governance"
            table_count = 3
            row_count = len(profiles) + len(relationships) + int(isinstance(privacy, dict))
            audio_count = 0
            total_file_count = 1
            risk_warnings = [
                "This legacy Scrypt backup restores configuration records only.",
                "A full Argon2id protection backup will be created first.",
            ]
        else:
            database_kind = self._package_database_kind(verified)
            if database_kind != self._database_kind(settings):
                raise ConflictError(
                    code="BACKUP_DATABASE_KIND_MISMATCH",
                    message="The backup database kind does not match this runtime.",
                )
            database_bytes = self._database_export(
                verified,
                database_kind=database_kind,
            )
            root = self._storage_root(settings, guard)
            temporary = root / (
                f".preview-{uuid4().hex}.sqlite"
                if database_kind == "sqlite"
                else f".preview-{uuid4().hex}.dump"
            )
            try:
                temporary.write_bytes(database_bytes)
                if database_kind == "sqlite":
                    revision = self._migration_revision_from_sqlite(temporary)
                    with closing(sqlite3.connect(temporary)) as connection:
                        tables = [
                            row[0]
                            for row in connection.execute(
                                "SELECT name FROM sqlite_master "
                                "WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                            )
                        ]
                        row_count = 0
                        for table in tables:
                            safe_table = table.replace('"', '""')
                            row_count += int(
                                connection.execute(
                                    f'SELECT COUNT(*) FROM "{safe_table}"'
                                ).fetchone()[0]
                            )
                    table_count = len(tables)
                else:
                    revision = self._postgres_dump_revision(settings, temporary)
                    table_count = self._postgres_dump_table_count(settings, temporary)
                    # A custom-format dump can validate its table inventory without
                    # materializing sensitive rows into a second live database.
                    row_count = 0
            finally:
                temporary.unlink(missing_ok=True)
            current_revision = await session.scalar(
                sa.text("SELECT version_num FROM alembic_version")
            )
            if revision != current_revision:
                raise ConflictError(
                    code="BACKUP_MIGRATION_VERSION_MISMATCH",
                    message="The backup migration revision does not match this application.",
                    details={
                        "backup_revision": revision,
                        "current_revision": current_revision,
                    },
                )
            audio_count = sum(
                path.startswith(("audio/", "voice-state/")) for path in verified.files
            )
            total_file_count = len(verified.files)
            risk_warnings = [
                "Restore replaces current database and controlled audio state.",
                "A protection backup will be created before replacement.",
            ]
        token = secrets.token_urlsafe(32)
        expires_at = datetime.now(UTC) + timedelta(
            seconds=settings.backup_preview_token_ttl_seconds
        )
        summary = {
            "database_table_count": table_count,
            "database_row_count": row_count,
            "audio_file_count": audio_count,
            "total_file_count": total_file_count,
            "migration_revision": revision,
        }
        preview = BackupRestorePreview(
            vault_id=context.vault_id,
            backup_id=record.id,
            token_hash=_sha256(token.encode("utf-8")),
            backup_sha256=_sha256(package),
            impact_summary=summary,
            expires_at=expires_at,
        )
        session.add(preview)
        await session.flush()
        add_audit_event(
            session,
            context=context,
            event_type="backup.restore_previewed",
            resource_type="backup",
            resource_id=record.id,
            action="restore_preview",
            classification=Classification.L3,
            metadata=summary,
        )
        await session.commit()
        return BackupRestorePreviewRead(
            **summary,
            risk_warnings=risk_warnings,
            preview_token=token,
            expires_at=expires_at,
        )

    @staticmethod
    def _replace_sqlite_database(source_bytes: bytes, destination: Path, temporary: Path) -> None:
        temporary.write_bytes(source_bytes)
        with (
            closing(sqlite3.connect(temporary)) as source,
            closing(sqlite3.connect(destination)) as target,
        ):
            source.backup(target)
            result = target.execute("PRAGMA integrity_check").fetchone()
            if result != ("ok",):
                raise sqlite3.DatabaseError("restored database failed integrity_check")
        temporary.unlink(missing_ok=True)

    @staticmethod
    def _stage_files(
        files: dict[str, bytes],
        *,
        staging_root: Path,
    ) -> None:
        for archive_path, content in files.items():
            path = PurePosixPath(archive_path)
            if path.parts[:1] not in {("audio",), ("voice-state",)}:
                continue
            target = (staging_root / Path(*path.parts)).resolve()
            if not target.is_relative_to(staging_root.resolve()):
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A backup file path escaped the restore staging directory.",
                    status_code=422,
                )
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)

    @staticmethod
    def _replace_controlled_roots(settings: Settings, staging_root: Path) -> None:
        mappings = [
            (staging_root / "audio", settings.audio_storage_root.resolve()),
            (
                staging_root / "voice-state",
                settings.voice_qa_state_root.resolve()
                if settings.voice_qa_state_root is not None
                else None,
            ),
        ]
        old_roots: list[tuple[Path, Path]] = []
        try:
            for staged, target in mappings:
                if target is None:
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                staged.mkdir(parents=True, exist_ok=True)
                old = target.with_name(f".{target.name}.restore-old-{uuid4().hex}")
                if target.exists():
                    os.replace(target, old)
                    old_roots.append((old, target))
                os.replace(staged, target)
        except Exception:
            for old, target in reversed(old_roots):
                if target.exists():
                    shutil.rmtree(target)
                if old.exists():
                    os.replace(old, target)
            raise
        for old, _target in old_roots:
            if old.exists():
                shutil.rmtree(old)

    async def _restore_legacy_configuration(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        snapshot: dict[str, object],
    ) -> None:
        if snapshot.get("vault_id") != str(context.vault_id):
            raise AppError(
                code="BACKUP_VAULT_MISMATCH",
                message="The backup belongs to a different vault.",
                status_code=403,
            )
        privacy_data = snapshot.get("privacy")
        raw_profiles = snapshot.get("profiles", [])
        raw_relationships = snapshot.get("relationships", [])
        if (
            not isinstance(privacy_data, dict)
            or not isinstance(raw_profiles, list)
            or not isinstance(raw_relationships, list)
        ):
            raise AppError(
                code="BACKUP_INTEGRITY_FAILED",
                message="The legacy configuration backup is invalid.",
                status_code=422,
            )

        authorization_service = AuthorizationService()
        profiles: list[tuple[UUID, ProjectAuthorizationCreate, AuthorizationProfileStatus]] = []
        all_object_types = [item.value for item in AnalysisCandidateCategory]
        for raw in raw_profiles:
            if not isinstance(raw, dict):
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy authorization card is invalid.",
                    status_code=422,
                )
            try:
                profile_id = UUID(str(raw["id"]))
                object_types = list(raw.get("knowledge_type_whitelist") or all_object_types)
                payload = ProjectAuthorizationCreate(
                    project_id=UUID(str(raw["project_id"])),
                    name=str(raw["name"]),
                    classification_max=Classification(str(raw["classification_max"])),
                    allowed_object_types=[str(item) for item in object_types],
                    allowed_person_ids=[
                        UUID(str(item)) for item in raw.get("person_whitelist", [])
                    ],
                    forbidden_topics=[str(item) for item in raw.get("prohibited_topics", [])],
                    allowed_provider_policy=ProviderPolicy(
                        str(raw.get("provider_policy", "private_only"))
                    ),
                    require_citations=bool(raw.get("require_citations", True)),
                    require_confirmation=bool(raw.get("require_manual_confirmation", True)),
                )
                target_status = (
                    AuthorizationProfileStatus.ACTIVE
                    if bool(raw.get("is_active", False))
                    else AuthorizationProfileStatus.INACTIVE
                )
            except (KeyError, TypeError, ValueError) as exc:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy authorization card is invalid.",
                    status_code=422,
                ) from exc
            authorization_service._assert_scope(
                context,
                project_id=payload.project_id,
                classification_max=payload.classification_max,
            )
            await authorization_service._validate_people(
                session,
                context=context,
                project_id=payload.project_id,
                person_ids=payload.allowed_person_ids,
            )
            profiles.append((profile_id, payload, target_status))

        relationship_service = RelationshipService()
        relationships: list[tuple[UUID, RelationshipCreate, RelationshipReviewStatus]] = []
        for raw in raw_relationships:
            if not isinstance(raw, dict):
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy relationship is invalid.",
                    status_code=422,
                )
            evidence_items: list[RelationshipEvidenceCreate] = []
            raw_evidence = raw.get("evidence", [])
            if not isinstance(raw_evidence, list) or not raw_evidence:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy relationship has no recoverable evidence.",
                    status_code=422,
                )
            for evidence in raw_evidence:
                if not isinstance(evidence, dict):
                    raise AppError(
                        code="BACKUP_INTEGRITY_FAILED",
                        message="Legacy relationship evidence is invalid.",
                        status_code=422,
                    )
                try:
                    meeting_id = UUID(str(evidence["meeting_id"]))
                    segment_id = UUID(str(evidence["segment_id"]))
                except (KeyError, ValueError) as exc:
                    raise AppError(
                        code="BACKUP_INTEGRITY_FAILED",
                        message="Legacy relationship evidence is invalid.",
                        status_code=422,
                    ) from exc
                segment = await session.scalar(
                    sa.select(TranscriptSegment).where(
                        TranscriptSegment.id == segment_id,
                        TranscriptSegment.meeting_id == meeting_id,
                    )
                )
                candidates = list(
                    (
                        await session.scalars(
                            sa.select(AnalysisCandidate)
                            .join(
                                MeetingAnalysis, MeetingAnalysis.id == AnalysisCandidate.analysis_id
                            )
                            .where(
                                AnalysisCandidate.vault_id == context.vault_id,
                                MeetingAnalysis.meeting_id == meeting_id,
                            )
                            .order_by(AnalysisCandidate.created_at, AnalysisCandidate.id)
                        )
                    ).all()
                )
                candidate = next(
                    (
                        item
                        for item in candidates
                        if segment_id in item.source_segment_ids
                        or str(segment_id) in {str(value) for value in item.source_segment_ids}
                    ),
                    None,
                )
                if segment is None or candidate is None:
                    raise AppError(
                        code="BACKUP_LEGACY_EVIDENCE_UNRECOVERABLE",
                        message=(
                            "Legacy relationship evidence cannot be mapped to a real candidate."
                        ),
                        status_code=422,
                    )
                evidence_items.append(
                    RelationshipEvidenceCreate(
                        meeting_id=meeting_id,
                        candidate_id=candidate.id,
                        segment_id=segment_id,
                        source_content_hash=_sha256(segment.text.encode("utf-8")),
                    )
                )
            try:
                relationship_id = UUID(str(raw["id"]))
                relationship_type = RelationshipType(str(raw["relationship_type"]))
                payload = RelationshipCreate(
                    project_id=UUID(str(raw["project_id"])),
                    source_person_id=UUID(str(raw["source_person_id"])),
                    target_person_id=UUID(str(raw["target_person_id"])),
                    relationship_type=relationship_type,
                    title=str(raw.get("title") or f"Recovered {relationship_type.value}"),
                    description=(str(raw["description"]) if raw.get("description") else None),
                    classification=Classification(str(raw["classification"])),
                    origin="manual",
                    evidence=evidence_items,
                )
                review_status = RelationshipReviewStatus(
                    str(raw.get("status", raw.get("review_status", "needs_review")))
                )
            except (KeyError, TypeError, ValueError) as exc:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy relationship is invalid.",
                    status_code=422,
                ) from exc
            await relationship_service._validate_people(
                session,
                context=context,
                source_person_id=payload.source_person_id,
                target_person_id=payload.target_person_id,
                project_id=payload.project_id,
            )
            for evidence in payload.evidence:
                await relationship_service._validate_evidence(
                    session,
                    context=context,
                    project_id=payload.project_id,
                    relationship_classification=payload.classification,
                    evidence=evidence,
                )
            relationships.append((relationship_id, payload, review_status))

        privacy = await session.scalar(
            sa.select(PrivacySettings).where(PrivacySettings.vault_id == context.vault_id)
        )
        if privacy is None:
            privacy = PrivacySettings(vault_id=context.vault_id)
            session.add(privacy)
        privacy.default_meeting_classification = Classification(
            str(privacy_data.get("default_meeting_classification", "L2"))
        )
        privacy.default_person_classification = Classification(
            str(privacy_data.get("default_person_classification", "L2"))
        )
        privacy.question_audio_retention_hours = int(
            privacy_data.get("question_audio_retention_hours", 24)
        )
        privacy.answer_audio_retention_hours = int(
            privacy_data.get("answer_audio_retention_hours", 24)
        )
        privacy.allow_third_party_asr = bool(
            privacy_data.get(
                "allow_third_party_asr", privacy_data.get("third_party_asr_enabled", False)
            )
        )
        privacy.allow_third_party_model = bool(
            privacy_data.get(
                "allow_third_party_model", privacy_data.get("third_party_model_enabled", False)
            )
        )
        privacy.allow_third_party_tts = bool(
            privacy_data.get(
                "allow_third_party_tts", privacy_data.get("third_party_tts_enabled", False)
            )
        )
        privacy.allow_save_voice_answers = bool(privacy_data.get("allow_save_voice_answers", False))
        privacy.allow_export_l3 = bool(
            privacy_data.get("allow_export_l3", privacy_data.get("l3_export_enabled", False))
        )
        if "auto_cleanup_policy" in privacy_data:
            policy = privacy_data["auto_cleanup_policy"]
            privacy.auto_cleanup_policy = dict(policy) if isinstance(policy, dict) else {}
        else:
            privacy.auto_cleanup_policy = {
                "enabled": bool(privacy_data.get("auto_cleanup_enabled", False))
            }

        for profile_id, payload, target_status in profiles:
            profile = await session.get(ProjectAuthorizationProfile, profile_id)
            if profile is not None and profile.vault_id != context.vault_id:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy authorization identifier conflicts with another vault.",
                    status_code=422,
                )
            if profile is None:
                profile = ProjectAuthorizationProfile(
                    id=profile_id,
                    vault_id=context.vault_id,
                    project_id=payload.project_id,
                    name=payload.name,
                    classification_max=payload.classification_max,
                    allowed_object_types=list(payload.allowed_object_types),
                    allowed_person_ids=[str(item) for item in payload.allowed_person_ids],
                    forbidden_topics=list(payload.forbidden_topics),
                    allowed_provider_policy=payload.allowed_provider_policy,
                    require_citations=payload.require_citations,
                    require_confirmation=payload.require_confirmation,
                    status=target_status,
                    created_by=context.actor_id,
                )
                session.add(profile)
            else:
                profile.project_id = payload.project_id
                profile.name = payload.name
                profile.classification_max = payload.classification_max
                profile.allowed_object_types = list(payload.allowed_object_types)
                profile.allowed_person_ids = [str(item) for item in payload.allowed_person_ids]
                profile.forbidden_topics = list(payload.forbidden_topics)
                profile.allowed_provider_policy = payload.allowed_provider_policy
                profile.require_citations = payload.require_citations
                profile.require_confirmation = payload.require_confirmation
                profile.status = target_status
                profile.deleted_at = None

        for relationship_id, payload, review_status in relationships:
            relationship = await session.scalar(
                sa.select(PersonRelationship)
                .where(PersonRelationship.id == relationship_id)
                .with_for_update()
            )
            if relationship is not None and relationship.vault_id != context.vault_id:
                raise AppError(
                    code="BACKUP_INTEGRITY_FAILED",
                    message="A legacy relationship identifier conflicts with another vault.",
                    status_code=422,
                )
            if relationship is None:
                relationship = PersonRelationship(
                    id=relationship_id,
                    vault_id=context.vault_id,
                    project_id=payload.project_id,
                    source_person_id=payload.source_person_id,
                    target_person_id=payload.target_person_id,
                    relationship_type=payload.relationship_type,
                    title=payload.title,
                    description=payload.description,
                    classification=payload.classification,
                    review_status=review_status,
                    created_by=context.actor_id,
                )
                session.add(relationship)
                await session.flush()
            else:
                relationship.project_id = payload.project_id
                relationship.source_person_id = payload.source_person_id
                relationship.target_person_id = payload.target_person_id
                relationship.relationship_type = payload.relationship_type
                relationship.title = payload.title
                relationship.description = payload.description
                relationship.classification = payload.classification
                relationship.review_status = review_status
                relationship.deleted_at = None
                await session.execute(
                    sa.delete(RelationshipEvidence).where(
                        RelationshipEvidence.relationship_id == relationship.id
                    )
                )
            for evidence in payload.evidence:
                session.add(
                    RelationshipEvidence(
                        relationship_id=relationship.id,
                        meeting_id=evidence.meeting_id,
                        candidate_id=evidence.candidate_id,
                        segment_id=evidence.segment_id,
                        source_content_hash=evidence.source_content_hash,
                    )
                )

        add_audit_event(
            session,
            context=context,
            event_type="backup.legacy_configuration_restored",
            resource_type="backup",
            resource_id=None,
            action="restore_configuration",
            classification=Classification.L3,
            metadata={
                "profile_count": len(profiles),
                "relationship_count": len(relationships),
                "kdf": "scrypt",
            },
        )

    async def restore(
        self,
        session: AsyncSession,
        *,
        database: Database,
        context: AccessContext,
        backup_id: UUID,
        password: str,
        preview_token: str,
        confirmed: bool,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> BackupRestoreRead:
        if not confirmed:
            raise AppError(
                code="SECOND_CONFIRMATION_REQUIRED",
                message="Restore requires explicit second confirmation.",
                status_code=422,
            )
        async with _LOCK:
            record, package, verified = await self._load_verified(
                session,
                context=context,
                backup_id=backup_id,
                password=password,
                settings=settings,
                guard=guard,
            )
            preview = await session.scalar(
                sa.select(BackupRestorePreview)
                .where(
                    BackupRestorePreview.vault_id == context.vault_id,
                    BackupRestorePreview.backup_id == backup_id,
                    BackupRestorePreview.token_hash == _sha256(preview_token.encode("utf-8")),
                )
                .with_for_update()
            )
            if preview is None:
                raise AppError(
                    code="RESTORE_PREVIEW_TOKEN_INVALID",
                    message="The restore preview token is invalid.",
                    status_code=422,
                )
            if preview.used_at is not None:
                raise ConflictError(
                    code="RESTORE_PREVIEW_TOKEN_ALREADY_USED",
                    message="The restore preview token has already been used.",
                )
            if _aware(preview.expires_at) <= datetime.now(UTC):
                raise AppError(
                    code="RESTORE_PREVIEW_TOKEN_EXPIRED",
                    message="The restore preview token has expired.",
                    status_code=422,
                )
            if preview.backup_sha256 != _sha256(package):
                raise ConflictError(
                    code="RESTORE_PREVIEW_STALE",
                    message="The backup changed after the restore preview.",
                )
            if verified.legacy_snapshot is not None:
                protection = await self.create(
                    session,
                    database=database,
                    settings=settings,
                    guard=guard,
                    context=context,
                    password=password,
                    protection=True,
                )
                try:
                    await self._restore_legacy_configuration(
                        session,
                        context=context,
                        snapshot=verified.legacy_snapshot,
                    )
                    preview.used_at = datetime.now(UTC)
                    record.verified_at = datetime.now(UTC)
                    add_audit_event(
                        session,
                        context=context,
                        event_type="backup.restored",
                        resource_type="backup",
                        resource_id=record.id,
                        action="restore",
                        classification=Classification.L3,
                        metadata={
                            "migration_revision": "0012_d13_governance",
                            "protection_backup_created": True,
                            "legacy_kdf": "scrypt",
                        },
                    )
                    await session.commit()
                except Exception as exc:
                    await session.rollback()
                    raise AppError(
                        code="BACKUP_RESTORE_FAILED",
                        message="Legacy restore failed; the original state was preserved.",
                        status_code=500,
                        details={"rollback_performed": True},
                    ) from exc
                return BackupRestoreRead(
                    restored=True,
                    protection_backup_created=protection.id is not None,
                    rollback_performed=False,
                    migration_revision="0012_d13_governance",
                )
            database_kind = self._package_database_kind(verified)
            if database_kind != self._database_kind(settings):
                raise ConflictError(
                    code="BACKUP_DATABASE_KIND_MISMATCH",
                    message="The backup database kind does not match this runtime.",
                )
            current_revision = await session.scalar(
                sa.text("SELECT version_num FROM alembic_version")
            )
            backup_revision = str(verified.manifest.get("migration_revision", ""))
            if backup_revision != current_revision:
                raise ConflictError(
                    code="BACKUP_MIGRATION_VERSION_MISMATCH",
                    message="The backup migration revision does not match this application.",
                )
            protection = await self.create(
                session,
                database=database,
                settings=settings,
                guard=guard,
                context=context,
                password=password,
                protection=True,
            )
            protection_record_id = protection.id
            database_bytes = self._database_export(
                verified,
                database_kind=database_kind,
            )
            root = self._storage_root(settings, guard)
            staging = root / f".restore-stage-{uuid4().hex}"
            staging.mkdir(parents=True, exist_ok=False)
            live_database = self._database_path(settings) if database_kind == "sqlite" else None
            temp_database = root / (
                f".restore-{uuid4().hex}.sqlite"
                if database_kind == "sqlite"
                else f".restore-{uuid4().hex}.dump"
            )
            rollback_performed = False
            try:
                await asyncio.to_thread(
                    self._stage_files,
                    verified.files,
                    staging_root=staging,
                )
                self._storage_root(settings, guard)
                await session.commit()
                await session.close()
                await database.dispose()
                if database_kind == "sqlite":
                    assert live_database is not None
                    await asyncio.to_thread(
                        self._replace_sqlite_database,
                        database_bytes,
                        live_database,
                        temp_database,
                    )
                else:
                    await asyncio.to_thread(
                        self._replace_postgresql_database,
                        settings,
                        database_bytes,
                        temp_database,
                    )
                await asyncio.to_thread(
                    self._replace_controlled_roots,
                    settings,
                    staging,
                )
                self._storage_root(settings, guard)
            except Exception as exc:
                rollback_performed = True
                try:
                    protection_path = root / protection.filename
                    protection_package = protection_path.read_bytes()
                    protection_verified = self._decrypt_and_verify(
                        protection_package,
                        password=password,
                    )
                    protection_kind = self._package_database_kind(protection_verified)
                    if protection_kind != database_kind:
                        raise AppError(
                            code="BACKUP_DATABASE_KIND_MISMATCH",
                            message="The protection backup database kind is invalid.",
                            status_code=500,
                        )
                    protection_db = self._database_export(
                        protection_verified,
                        database_kind=protection_kind,
                    )
                    await database.dispose()
                    if database_kind == "sqlite":
                        assert live_database is not None
                        await asyncio.to_thread(
                            self._replace_sqlite_database,
                            protection_db,
                            live_database,
                            temp_database,
                        )
                    else:
                        await asyncio.to_thread(
                            self._replace_postgresql_database,
                            settings,
                            protection_db,
                            temp_database,
                        )
                    rollback_stage = root / f".rollback-stage-{uuid4().hex}"
                    rollback_stage.mkdir(parents=True, exist_ok=False)
                    try:
                        await asyncio.to_thread(
                            self._stage_files,
                            protection_verified.files,
                            staging_root=rollback_stage,
                        )
                        await asyncio.to_thread(
                            self._replace_controlled_roots,
                            settings,
                            rollback_stage,
                        )
                    finally:
                        shutil.rmtree(rollback_stage, ignore_errors=True)
                except Exception as rollback_exc:
                    raise AppError(
                        code="BACKUP_RESTORE_ROLLBACK_FAILED",
                        message="Restore failed and the protection rollback also failed.",
                        status_code=500,
                    ) from rollback_exc
                raise AppError(
                    code="BACKUP_RESTORE_FAILED",
                    message="Restore failed; the original state was restored.",
                    status_code=500,
                    details={"rollback_performed": True},
                ) from exc
            finally:
                temp_database.unlink(missing_ok=True)
                shutil.rmtree(staging, ignore_errors=True)
            async with database.transaction() as final_session:
                final_record = await final_session.scalar(
                    sa.select(BackupRecord).where(
                        BackupRecord.id == record.id,
                        BackupRecord.vault_id == context.vault_id,
                    )
                )
                if final_record is None:
                    final_record = BackupRecord(
                        id=record.id,
                        vault_id=context.vault_id,
                        filename=record.filename,
                        status=BackupStatus.READY,
                        format_version=record.format_version,
                        migration_revision=record.migration_revision,
                        size_bytes=record.size_bytes,
                        package_sha256=record.package_sha256,
                        created_by=record.created_by,
                        created_at=record.created_at,
                        updated_at=record.updated_at,
                    )
                    final_session.add(final_record)
                final_record.verified_at = datetime.now(UTC)
                protection_record = await final_session.scalar(
                    sa.select(BackupRecord).where(BackupRecord.id == protection_record_id)
                )
                if protection_record is None:
                    final_session.add(
                        BackupRecord(
                            id=protection.id,
                            vault_id=context.vault_id,
                            filename=protection.filename,
                            status=BackupStatus.READY,
                            format_version=protection.format_version,
                            migration_revision=protection.migration_revision,
                            size_bytes=protection.size_bytes,
                            package_sha256=protection.package_sha256,
                            created_by=context.actor_id,
                            created_at=protection.created_at,
                            updated_at=protection.created_at,
                        )
                    )
                add_audit_event(
                    final_session,
                    context=context,
                    event_type="backup.restored",
                    resource_type="backup",
                    resource_id=record.id,
                    action="restore",
                    classification=Classification.L3,
                    metadata={
                        "migration_revision": backup_revision,
                        "protection_backup_created": True,
                    },
                )
            return BackupRestoreRead(
                restored=True,
                protection_backup_created=True,
                rollback_performed=rollback_performed,
                migration_revision=backup_revision,
            )

    async def delete(
        self,
        session: AsyncSession,
        *,
        context: AccessContext,
        backup_id: UUID,
        confirmed: bool,
        settings: Settings,
        guard: PortableRuntimeGuard,
    ) -> BackupRead:
        if not confirmed:
            raise AppError(
                code="SECOND_CONFIRMATION_REQUIRED",
                message="Backup deletion requires explicit second confirmation.",
                status_code=422,
            )
        record = await self._get_record(
            session,
            context=context,
            backup_id=backup_id,
            for_update=True,
        )
        root = self._storage_root(settings, guard)
        if not _SAFE_FILENAME.fullmatch(record.filename):
            raise AppError(
                code="BACKUP_STORAGE_INVALID",
                message="The backup record has an invalid filename.",
                status_code=422,
            )
        target = (root / record.filename).resolve()
        if target.parent != root:
            raise AppError(
                code="BACKUP_STORAGE_INVALID",
                message="Backup deletion is confined to controlled storage.",
                status_code=422,
            )
        try:
            target.unlink(missing_ok=True)
        except OSError as exc:
            raise AppError(
                code="BACKUP_DELETE_FAILED",
                message="The encrypted backup could not be deleted.",
                status_code=503,
                retryable=True,
            ) from exc
        record.status = BackupStatus.DELETED
        record.deleted_at = datetime.now(UTC)
        add_audit_event(
            session,
            context=context,
            event_type="backup.deleted",
            resource_type="backup",
            resource_id=record.id,
            action="delete",
            classification=Classification.L3,
            metadata={"package_sha256": record.package_sha256},
        )
        await session.commit()
        await session.refresh(record)
        return BackupRead.model_validate(record)
