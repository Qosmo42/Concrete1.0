from __future__ import annotations

import asyncio
import base64
import io
import json
import struct
import zipfile
from pathlib import Path
from typing import NoReturn
from uuid import uuid4

import httpx
import pytest
from argon2.low_level import Type, hash_secret_raw
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import FastAPI

from app.core.config import Settings
from app.core.errors import AppError
from app.models.enums import Classification
from app.portable.errors import PortableAuthorizationError
from app.schemas.exports import ExportCreateRequest
from app.services.access import AccessContext, ActorRole
from app.services.exports import ExportService
from tests.conftest import Identity
from tests.helpers import assert_success
from tests.test_analysis_candidates import _complete_analysis
from tests.test_knowledge_objects import _approve, _publish
from tests.test_people import _create_person
from tests.test_relationships import _evidence


def _meeting(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    *,
    classification: str = "L1",
) -> dict[str, object]:
    response = client.post(
        f"{api_prefix}/meetings",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "source_type": "meeting",
            "started_at": "2026-08-14T09:00:00+08:00",
            "ended_at": "2026-08-14T10:00:00+08:00",
            "source_timezone": "Asia/Shanghai",
            "classification": classification,
            "capture_device_id": "export-test-recorder",
            "client_version": "0.1.0",
            "participants": [],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["data"]


def _payload(meeting_id: object, *, confirm_l3: bool = False) -> dict[str, object]:
    return {
        "scope": {"scope_type": "meeting", "meeting_id": str(meeting_id)},
        "include_audio": False,
        "export_format": "json",
        "password": "correct horse battery staple",
        "confirm_l3": confirm_l3,
    }


def _decrypt_archive(package: bytes, password: str) -> bytes:
    assert package[:4] == b"KVE1"
    header_length = struct.unpack(">I", package[4:8])[0]
    header_bytes = package[8 : 8 + header_length]
    header = json.loads(header_bytes)
    key = hash_secret_raw(
        secret=password.encode(),
        salt=base64.b64decode(header["salt"]),
        time_cost=header["kdf"]["time_cost"],
        memory_cost=header["kdf"]["memory_cost_kib"],
        parallelism=header["kdf"]["parallelism"],
        hash_len=32,
        type=Type.ID,
    )
    return AESGCM(key).decrypt(
        base64.b64decode(header["nonce"]),
        package[8 + header_length :],
        header_bytes,
    )


def _decrypt_json(package: bytes, password: str) -> dict[str, object]:
    archive_bytes = _decrypt_archive(package, password)
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        return json.loads(archive.read("export.json"))


def test_encrypted_export_preview_idempotency_permission_download_and_delete(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    settings: Settings,
) -> None:
    meeting = _meeting(client, api_prefix, identity)
    preview = client.post(
        f"{api_prefix}/exports/preview",
        headers=identity.owner_headers(),
        json={
            "scope": {"scope_type": "meeting", "meeting_id": meeting["id"]},
            "include_audio": False,
        },
    )
    assert preview.status_code == 200, preview.text
    preview_data = preview.json()["data"]
    assert preview_data["item_counts"]["meetings"] == 1
    assert preview_data["classification_max"] == "L1"
    assert preview_data["contains_l3"] is False

    headers = {**identity.owner_headers(), "Idempotency-Key": "export-meeting-0001"}
    created_response = client.post(
        f"{api_prefix}/exports", headers=headers, json=_payload(meeting["id"])
    )
    assert created_response.status_code == 201, created_response.text
    created = created_response.json()["data"]
    assert created["status"] == "ready"
    assert created["encrypted"] is True
    assert created["filename"] == f"export-{created['id'].replace('-', '')}.kve"

    root = settings.export_storage_root
    assert root is not None
    package = (root / created["filename"]).read_bytes()
    assert package.startswith(b"KVE1")
    assert str(identity.project_a_id).encode() not in package

    replay = client.post(
        f"{api_prefix}/exports", headers=headers, json=_payload(meeting["id"])
    )
    assert replay.status_code == 201, replay.text
    assert replay.json()["data"]["id"] == created["id"]
    assert replay.json()["data"]["idempotent_replay"] is True
    assert len(list(root.glob("export-*.kve"))) == 1

    listed = client.get(
        f"{api_prefix}/exports?limit=20",
        headers=identity.owner_headers(),
    )
    assert listed.status_code == 200, listed.text
    assert [item["id"] for item in listed.json()["data"]["items"]] == [created["id"]]
    assert listed.json()["data"]["next_cursor"] is None
    member_list = client.get(
        f"{api_prefix}/exports?limit=20",
        headers=identity.project_member_headers(identity.project_a_id),
    )
    assert member_list.status_code == 403

    allowed = client.get(
        f"{api_prefix}/exports/{created['id']}",
        headers=identity.project_member_headers(identity.project_a_id),
    )
    assert allowed.status_code == 200, allowed.text
    denied = client.get(
        f"{api_prefix}/exports/{created['id']}",
        headers=identity.project_member_headers(identity.project_b_id),
    )
    assert denied.status_code == 404

    download = client.get(
        f"{api_prefix}/exports/{created['id']}/download",
        headers=identity.owner_headers(),
    )
    assert download.status_code == 200, download.text
    assert download.content == package
    assert download.headers["content-type"] == "application/octet-stream"
    assert "export-" in download.headers["content-disposition"]

    deleted = client.delete(
        f"{api_prefix}/exports/{created['id']}", headers=identity.owner_headers()
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["data"]["status"] == "deleted"
    assert not (root / created["filename"]).exists()


def test_l3_export_is_default_denied_then_requires_policy_and_second_confirmation(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _meeting(client, api_prefix, identity, classification="L3")
    headers = {**identity.owner_headers(), "Idempotency-Key": "export-l3-default-denied"}
    denied = client.post(
        f"{api_prefix}/exports",
        headers=headers,
        json=_payload(meeting["id"], confirm_l3=True),
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "EXPORT_L3_DISABLED"

    settings_response = client.get(
        f"{api_prefix}/privacy/settings", headers=identity.owner_headers()
    )
    assert settings_response.status_code == 200
    version = settings_response.json()["data"]["row_version"]
    enabled = client.patch(
        f"{api_prefix}/privacy/settings",
        headers=identity.owner_headers(),
        json={
            "expected_version": version,
            "confirmed": True,
            "allow_export_l3": True,
        },
    )
    assert enabled.status_code == 200, enabled.text

    confirmation_required = client.post(
        f"{api_prefix}/exports",
        headers={**identity.owner_headers(), "Idempotency-Key": "export-l3-confirmation"},
        json=_payload(meeting["id"]),
    )
    assert confirmation_required.status_code == 422
    assert confirmation_required.json()["error"]["code"] == "SECOND_CONFIRMATION_REQUIRED"

    created = client.post(
        f"{api_prefix}/exports",
        headers={**identity.owner_headers(), "Idempotency-Key": "export-l3-success"},
        json=_payload(meeting["id"], confirm_l3=True),
    )
    assert created.status_code == 201, created.text
    assert created.json()["data"]["contains_l3"] is True


def test_exported_knowledge_relationships_and_analysis_keep_real_source_locators(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    analysis = _complete_analysis(
        client,
        app,
        settings,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        key=f"secure-export-provenance-{uuid4()}",
    )
    candidate = analysis["key_points"][0]
    approved = _approve(
        client, api_prefix=api_prefix, identity=identity, candidate=candidate
    )
    knowledge = _publish(
        client,
        api_prefix=api_prefix,
        identity=identity,
        candidate_id=approved["id"],
        idempotency_key=f"secure-export-publish-{uuid4()}",
    )
    source = _create_person(
        client, api_prefix=api_prefix, identity=identity, name="Export Source"
    )
    target = _create_person(
        client, api_prefix=api_prefix, identity=identity, name="Export Target"
    )
    evidence = _evidence(app, candidate, str(sealed_meeting["id"]))
    relationship = assert_success(
        client.post(
            f"{api_prefix}/relationships",
            headers=identity.owner_headers(),
            json={
                "project_id": str(identity.project_a_id),
                "source_person_id": source["id"],
                "target_person_id": target["id"],
                "relationship_type": "colleague",
                "title": "Evidence backed",
                "classification": "L2",
                "origin": "ai",
                "evidence": [evidence],
            },
        ),
        201,
    )

    password = "correct horse battery staple"
    response = client.post(
        f"{api_prefix}/exports",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "export-provenance-records",
        },
        json=_payload(sealed_meeting["id"]),
    )
    assert response.status_code == 201, response.text
    record = response.json()["data"]
    root = settings.export_storage_root
    assert root is not None
    document = _decrypt_json((root / record["filename"]).read_bytes(), password)

    exported_knowledge = document["knowledge_objects"][0]  # type: ignore[index]
    assert exported_knowledge["id"] == knowledge["id"]
    assert exported_knowledge["source_locator"]["candidate_id"] == candidate["id"]
    assert exported_knowledge["source_locator"]["segment_ids"] == candidate[
        "source_segment_ids"
    ]
    exported_relationship = document["relationships"][0]  # type: ignore[index]
    assert exported_relationship["id"] == relationship["id"]
    assert exported_relationship["source_locator"][0] == evidence
    exported_analysis = document["analyses"][0]  # type: ignore[index]
    assert exported_analysis["candidates"][0]["source_locator"]["segment_ids"]
    assert document["transcript_segments"][0]["source_locator"]["segment_id"]

    scopes = (
        {"scope_type": "project", "project_id": str(identity.project_a_id)},
        {"scope_type": "person", "person_id": source["id"]},
        {"scope_type": "knowledge", "knowledge_object_ids": [knowledge["id"]]},
        {
            "scope_type": "time_range",
            "started_at": "2026-07-01T00:00:00+08:00",
            "ended_at": "2026-09-01T00:00:00+08:00",
        },
    )
    for scope in scopes:
        preview = client.post(
            f"{api_prefix}/exports/preview",
            headers=identity.owner_headers(),
            json={"scope": scope, "include_audio": False},
        )
        assert preview.status_code == 200, preview.text

    markdown_payload = {
        "scope": scopes[0],
        "include_audio": True,
        "export_format": "markdown",
        "password": password,
        "confirm_l3": False,
    }
    markdown_response = client.post(
        f"{api_prefix}/exports",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "export-project-markdown-audio",
        },
        json=markdown_payload,
    )
    assert markdown_response.status_code == 201, markdown_response.text
    markdown_record = markdown_response.json()["data"]
    markdown_archive = _decrypt_archive(
        (root / markdown_record["filename"]).read_bytes(), password
    )
    with zipfile.ZipFile(io.BytesIO(markdown_archive)) as archive:
        assert "export.md" in archive.namelist()
        assert any(name.startswith("audio/") for name in archive.namelist())

    csv_payload = {
        "scope": scopes[3],
        "include_audio": False,
        "export_format": "csv",
        "password": password,
        "confirm_l3": False,
    }
    csv_response = client.post(
        f"{api_prefix}/exports",
        headers={
            **identity.owner_headers(),
            "Idempotency-Key": "export-time-range-csv",
        },
        json=csv_payload,
    )
    assert csv_response.status_code == 201, csv_response.text
    csv_record = csv_response.json()["data"]
    csv_archive = _decrypt_archive((root / csv_record["filename"]).read_bytes(), password)
    with zipfile.ZipFile(io.BytesIO(csv_archive)) as archive:
        assert "index.csv" in archive.namelist()


def test_failed_export_retries_same_record_without_duplicate_file(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    meeting = _meeting(client, api_prefix, identity)
    headers = {**identity.owner_headers(), "Idempotency-Key": "export-retry-same-record"}

    def fail_write(*_args: object, **_kwargs: object) -> NoReturn:
        raise AppError(
            code="EXPORT_WRITE_FAILED",
            message="simulated controlled-storage failure",
            status_code=503,
            retryable=True,
        )

    with monkeypatch.context() as patcher:
        patcher.setattr(ExportService, "_write_atomic", fail_write)
        failed = client.post(
            f"{api_prefix}/exports", headers=headers, json=_payload(meeting["id"])
        )
    assert failed.status_code == 503
    assert failed.json()["error"]["code"] == "EXPORT_WRITE_FAILED"

    retried = client.post(
        f"{api_prefix}/exports", headers=headers, json=_payload(meeting["id"])
    )
    assert retried.status_code == 201, retried.text
    data = retried.json()["data"]
    assert data["attempt_count"] == 2
    root = settings.export_storage_root
    assert root is not None
    assert len(list(root.glob("export-*.kve"))) == 1


def test_export_storage_fails_closed_when_usb_is_unavailable(tmp_path: Path) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        runtime_mode="usb_license",
        database_url="sqlite+aiosqlite:///:memory:",
        usb_license_public_key_path=tmp_path / "device.pub",
        app_manifest_public_key_path=tmp_path / "manifest.pub",
    )

    class MissingUsbGuard:
        def validate_now(self) -> None:
            raise PortableAuthorizationError("USB_NOT_FOUND")

        def apply_storage_paths(self) -> None:
            raise AssertionError("storage paths must not be applied")

    with pytest.raises(AppError) as captured:
        ExportService._storage_root(settings, MissingUsbGuard())  # type: ignore[arg-type]
    assert captured.value.code == "USB_NOT_FOUND"


def test_export_stops_if_usb_disappears_before_atomic_write(
    client: httpx.Client,
    app: FastAPI,
    settings: Settings,
    api_prefix: str,
    identity: Identity,
    tmp_path: Path,
) -> None:
    meeting = _meeting(client, api_prefix, identity)
    usb_vault = (tmp_path / "usb" / "vault").resolve()
    export_root = usb_vault / "exports"
    usb_settings = settings.model_copy(
        update={
            "runtime_mode": "usb_license",
            "vault_storage_root": usb_vault,
            "export_storage_root": export_root,
        }
    )

    class UnpluggingGuard:
        def __init__(self) -> None:
            self.validations = 0

        def validate_now(self) -> None:
            self.validations += 1
            if self.validations > 1:
                raise PortableAuthorizationError("USB_NOT_FOUND")

        def apply_storage_paths(self) -> None:
            return None

    guard = UnpluggingGuard()
    context = AccessContext(
        vault_id=identity.vault_id,
        actor_id=identity.owner_id,
        actor_role=ActorRole.OWNER,
        project_id=None,
        classification_ceiling=Classification.L3,
        request_id="export-usb-unplug-test",
    )
    payload = ExportCreateRequest.model_validate(_payload(meeting["id"]))

    async def create_export() -> None:
        async with app.state.database.session() as session:
            await ExportService().create(
                session,
                settings=usb_settings,
                guard=guard,  # type: ignore[arg-type]
                context=context,
                payload=payload,
                idempotency_key="export-usb-unplug-mid-write",
            )

    with pytest.raises(AppError) as captured:
        asyncio.run(create_export())
    assert captured.value.code == "USB_NOT_FOUND"
    assert guard.validations == 2
    assert list(export_root.glob("*.kve")) == []
