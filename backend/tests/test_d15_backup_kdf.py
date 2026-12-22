from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import os
import secrets
import struct
from pathlib import Path
from uuid import UUID, uuid4

import httpx
import sqlalchemy as sa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from fastapi import FastAPI

from app.core.config import Settings
from app.models.backup import BackupRecord
from app.release import MIGRATION_REVISION
from app.services.backup import BackupService
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success


def test_postgresql_tools_can_use_a_server_configured_directory(tmp_path: Path) -> None:
    executable = tmp_path / ("pg_dump.exe" if os.name == "nt" else "pg_dump")
    executable.write_bytes(b"test executable placeholder")
    settings = Settings(postgresql_bin_dir=tmp_path)

    assert BackupService._postgres_executable(settings, "pg_dump") == str(executable.resolve())


def _canonical_json(value: object) -> bytes:
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")


def _header(package: bytes) -> tuple[dict[str, object], bytes, bytes]:
    assert package[:4] == b"KVB1"
    length = struct.unpack(">I", package[4:8])[0]
    header_bytes = package[8 : 8 + length]
    return json.loads(header_bytes), header_bytes, package[8 + length :]


def _to_legacy_scrypt(package: bytes, *, password: str) -> bytes:
    current, current_bytes, ciphertext = _header(package)
    current_salt = base64.b64decode(str(current["salt"]), validate=True)
    current_nonce = base64.b64decode(str(current["nonce"]), validate=True)
    current_key = BackupService._derive_key(password, current_salt, current)
    archive = AESGCM(current_key).decrypt(current_nonce, ciphertext, current_bytes)

    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(12)
    legacy = {
        **current,
        "kdf": {"name": "scrypt", "n": 2**14, "r": 8, "p": 1},
        "salt": base64.b64encode(salt).decode("ascii"),
        "nonce": base64.b64encode(nonce).decode("ascii"),
    }
    legacy_bytes = _canonical_json(legacy)
    key = Scrypt(salt=salt, length=32, n=2**14, r=8, p=1).derive(password.encode("utf-8"))
    encrypted = AESGCM(key).encrypt(nonce, archive, legacy_bytes)
    return b"KVB1" + struct.pack(">I", len(legacy_bytes)) + legacy_bytes + encrypted


def _d13_configuration_package(snapshot: dict[str, object], *, password: str) -> bytes:
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(12)
    key = Scrypt(salt=salt, length=32, n=2**14, r=8, p=1).derive(password.encode("utf-8"))
    plaintext = json.dumps(
        snapshot,
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    return (
        b"KVB1"
        + salt
        + nonce
        + AESGCM(key).encrypt(
            nonce,
            plaintext,
            b"knowledge-vault-configuration-backup-v1",
        )
    )


def _prepare_migration_revision(app: FastAPI, revision: str = MIGRATION_REVISION) -> None:
    async def prepare() -> None:
        async with app.state.database.transaction() as session:
            await session.execute(
                sa.text("CREATE TABLE alembic_version (version_num VARCHAR(128) NOT NULL)")
            )
            await session.execute(
                sa.text("INSERT INTO alembic_version (version_num) VALUES (:revision)"),
                {"revision": revision},
            )

    asyncio.run(prepare())


def test_new_backups_use_randomized_argon2id_and_legacy_scrypt_restores(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
) -> None:
    _prepare_migration_revision(app)
    password = "d15-kdf-compatibility-password"
    first = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    second = assert_success(
        client.post(
            f"{api_prefix}/backups",
            headers=identity.owner_headers(),
            json={"password": password},
        ),
        201,
    )
    root = Path(settings.backup_storage_root)
    first_path = root / first["filename"]
    second_path = root / second["filename"]
    first_header, _, _ = _header(first_path.read_bytes())
    second_header, _, _ = _header(second_path.read_bytes())
    assert first_header["kdf"] == {
        "name": "argon2id",
        "time_cost": 3,
        "memory_cost_kib": 64 * 1024,
        "parallelism": 2,
    }
    assert second_header["kdf"]["name"] == "argon2id"  # type: ignore[index]
    assert first_header["salt"] != second_header["salt"]
    assert password.encode("utf-8") not in first_path.read_bytes()

    legacy_package = _to_legacy_scrypt(first_path.read_bytes(), password=password)
    first_path.write_bytes(legacy_package)

    async def update_record() -> None:
        async with app.state.database.transaction() as session:
            record = await session.get(BackupRecord, UUID(first["id"]))
            assert record is not None
            record.package_sha256 = hashlib.sha256(legacy_package).hexdigest()
            record.size_bytes = len(legacy_package)

    asyncio.run(update_record())
    wrong = client.post(
        f"{api_prefix}/backups/{first['id']}/verify",
        headers=identity.owner_headers(),
        json={"password": "definitely-the-wrong-password"},
    )
    assert_error(wrong, 422, "BACKUP_PASSWORD_INVALID")
    assert "argon2" not in wrong.text.casefold()
    assert "scrypt" not in wrong.text.casefold()

    verified = assert_success(
        client.post(
            f"{api_prefix}/backups/{first['id']}/verify",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert verified["valid"] is True
    preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{first['id']}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    restored = assert_success(
        client.post(
            f"{api_prefix}/backups/{first['id']}/restore",
            headers=identity.owner_headers(),
            json={
                "password": password,
                "preview_token": preview["preview_token"],
                "confirmed": True,
            },
        )
    )
    assert restored["restored"] is True
    protection = [
        item
        for item in assert_success(
            client.get(f"{api_prefix}/backups", headers=identity.owner_headers())
        )["items"]
        if item["filename"].startswith("protection-")
    ]
    assert protection
    protection_header, _, _ = _header((root / protection[0]["filename"]).read_bytes())
    assert protection_header["kdf"]["name"] == "argon2id"  # type: ignore[index]


def test_raw_d13_scrypt_configuration_backup_is_readable_and_restorable(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
) -> None:
    _prepare_migration_revision(app)
    password = "raw-d13-scrypt-compatibility"
    backup_id = uuid4()
    package = _d13_configuration_package(
        {
            "format": 1,
            "scope": "configuration",
            "vault_id": str(identity.vault_id),
            "created_at": "2026-08-13T00:00:00+00:00",
            "privacy": {
                "default_meeting_classification": "L1",
                "default_person_classification": "L2",
                "third_party_asr_enabled": False,
                "third_party_model_enabled": False,
                "third_party_tts_enabled": False,
                "question_audio_retention_hours": 12,
                "answer_audio_retention_hours": 6,
                "auto_cleanup_enabled": True,
                "l3_export_enabled": False,
            },
            "profiles": [],
            "relationships": [],
        },
        password=password,
    )
    filename = f"{backup_id}.kvb"
    path = Path(settings.backup_storage_root) / filename
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(package)

    async def add_record() -> None:
        async with app.state.database.transaction() as session:
            session.add(
                BackupRecord(
                    id=backup_id,
                    vault_id=identity.vault_id,
                    filename=filename,
                    format_version=1,
                    migration_revision="0012_d13_governance",
                    size_bytes=len(package),
                    package_sha256=hashlib.sha256(package).hexdigest(),
                    created_by=identity.owner_id,
                )
            )

    asyncio.run(add_record())
    assert_error(
        client.post(
            f"{api_prefix}/backups/{backup_id}/verify",
            headers=identity.owner_headers(),
            json={"password": "wrong-legacy-password"},
        ),
        422,
        "BACKUP_PASSWORD_INVALID",
    )
    verified = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup_id}/verify",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert verified["migration_revision"] == "0012_d13_governance"
    preview = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup_id}/restore/preview",
            headers=identity.owner_headers(),
            json={"password": password},
        )
    )
    assert preview["database_row_count"] == 1
    assert preview["audio_file_count"] == 0
    restored = assert_success(
        client.post(
            f"{api_prefix}/backups/{backup_id}/restore",
            headers=identity.owner_headers(),
            json={
                "password": password,
                "preview_token": preview["preview_token"],
                "confirmed": True,
            },
        )
    )
    assert restored == {
        "restored": True,
        "protection_backup_created": True,
        "rollback_performed": False,
        "migration_revision": "0012_d13_governance",
    }
    privacy = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    assert privacy["default_meeting_classification"] == "L1"
    assert privacy["question_audio_retention_hours"] == 12
