from __future__ import annotations

import hashlib
import struct
from typing import Any
from uuid import uuid4

import httpx
import pytest
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.audio import AudioFile
from app.models.processing import ProcessingTask
from tests.conftest import Identity
from tests.helpers import assert_error, assert_success


def _wav_bytes(payload: bytes = b"\x00\x00" * 8) -> bytes:
    return (
        b"RIFF"
        + struct.pack("<I", 36 + len(payload))
        + b"WAVE"
        + b"fmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, 16_000, 32_000, 2, 16)
        + b"data"
        + struct.pack("<I", len(payload))
        + payload
    )


def _upload(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
    content: bytes,
    filename: str = "meeting.wav",
    content_type: str = "audio/wav",
    declared_sha256: str | None = None,
    idempotency_key: str = "audio-upload-0001",
) -> httpx.Response:
    headers = identity.owner_headers()
    headers["Idempotency-Key"] = idempotency_key
    return client.post(
        f"{api_prefix}/meetings/{meeting_id}/audio",
        headers=headers,
        data={
            "sha256": declared_sha256 or hashlib.sha256(content).hexdigest(),
        },
        files={"file": (filename, content, content_type)},
    )


def _create_open_meeting(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
) -> dict[str, Any]:
    response = client.post(
        f"{api_prefix}/meetings",
        headers=identity.owner_headers(),
        json={
            "project_id": str(identity.project_a_id),
            "source_type": "meeting",
            "started_at": "2026-07-30T09:30:00+08:00",
            "ended_at": None,
            "source_timezone": "Asia/Shanghai",
            "classification": "L2",
            "capture_device_id": "windows-microphone-01",
            "client_version": "0.1.0",
            "participants": [],
        },
    )
    return assert_success(response, 201)


def _list_tasks(
    client: httpx.Client,
    *,
    api_prefix: str,
    identity: Identity,
    meeting_id: str,
) -> list[dict[str, Any]]:
    response = client.get(
        f"{api_prefix}/processing-tasks",
        headers=identity.owner_headers(),
        params={"meeting_id": meeting_id},
    )
    return assert_success(response)["items"]


def _stored_files(settings: Settings, meeting_id: str) -> list[Any]:
    meeting_directory = settings.audio_storage_root / meeting_id
    if not meeting_directory.exists():
        return []
    return [path for path in meeting_directory.iterdir() if path.is_file()]


def _temporary_files(settings: Settings) -> list[Any]:
    root = settings.audio_temp_root or settings.audio_storage_root
    if not root.exists():
        return []
    return [
        path
        for path in root.rglob("*")
        if path.is_file() and path.name.endswith(".uploading")
    ]


def test_create_seal_and_get_meeting_contract(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _create_open_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
    )
    meeting_id = str(meeting["id"])
    assert meeting["capture_state"] == "idle"
    assert meeting["sync_state"] == "pending"
    assert meeting["ingest_status"] == "captured"
    assert meeting["audio_files"] == []

    sealed = assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting_id}/seal",
            headers=identity.owner_headers(),
            json={"ended_at": "2026-07-30T09:30:10+08:00"},
        )
    )
    assert sealed["capture_state"] == "sealed"
    assert sealed["ended_at"]

    fetched = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}",
            headers=identity.owner_headers(),
        )
    )
    assert fetched["id"] == meeting_id
    assert fetched["capture_state"] == "sealed"
    assert fetched["audio_files"] == []

    replay = assert_success(
        client.post(
            f"{api_prefix}/meetings/{meeting_id}/seal",
            headers=identity.owner_headers(),
            json={"ended_at": "2026-07-30T09:30:10+08:00"},
        )
    )
    assert replay["ended_at"] == sealed["ended_at"]

    conflict = client.post(
        f"{api_prefix}/meetings/{meeting_id}/seal",
        headers=identity.owner_headers(),
        json={"ended_at": "2026-07-30T09:30:11+08:00"},
    )
    assert_error(conflict, 409, "MEETING_ALREADY_SEALED")


def test_seal_rejects_end_time_before_start(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _create_open_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
    )
    response = client.post(
        f"{api_prefix}/meetings/{meeting['id']}/seal",
        headers=identity.owner_headers(),
        json={"ended_at": "2026-07-30T09:29:59+08:00"},
    )

    assert_error(response, 422, "INVALID_MEETING_END_TIME")


def test_normal_wav_upload_saves_audio_and_queues_one_task(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    content = _wav_bytes()
    meeting_id = str(sealed_meeting["id"])

    result = assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=content,
        ),
        201,
    )
    assert _temporary_files(settings) == []

    audio = result["audio"]
    task = result["transcription_task"]
    assert result["idempotent_replay"] is False
    assert audio["meeting_id"] == meeting_id
    assert audio["content_type"] == "audio/wav"
    assert audio["sha256"] == hashlib.sha256(content).hexdigest()
    assert audio["duration_ms"] > 0
    assert task["task_type"] == "transcribe"
    assert task["status"] == "queued"
    stored_files = _stored_files(settings, meeting_id)
    assert len(stored_files) == 1
    assert stored_files[0].name == f"{audio['id']}.wav"
    assert stored_files[0].read_bytes() == content

    meeting = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}",
            headers=identity.owner_headers(),
        )
    )
    assert [item["id"] for item in meeting["audio_files"]] == [audio["id"]]
    tasks = _list_tasks(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    )
    assert [item["id"] for item in tasks] == [task["id"]]


def test_transcription_task_is_flushed_before_audio_record(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    flush_states: list[tuple[bool, bool]] = []
    original_flush = AsyncSession.flush

    async def track_flush(
        session: AsyncSession,
        objects: object | None = None,
    ) -> None:
        flush_states.append(
            (
                any(isinstance(item, ProcessingTask) for item in session.new),
                any(isinstance(item, AudioFile) for item in session.new),
            )
        )
        await original_flush(session, objects)

    monkeypatch.setattr(AsyncSession, "flush", track_flush)

    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        content=_wav_bytes(),
        idempotency_key="audio-flush-order-0001",
    )

    assert_success(response, 201)
    assert flush_states[:2] == [(True, False), (False, True)]


def test_empty_file_is_rejected(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        content=b"",
        idempotency_key="audio-empty-0001",
    )

    assert_error(response, 422, "EMPTY_AUDIO_FILE")
    assert _temporary_files(settings) == []


def test_non_wav_extension_and_content_type_are_rejected(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    content = _wav_bytes()
    extension_response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=content,
        filename="meeting.mp3",
        idempotency_key="audio-extension-0001",
    )
    content_type_response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=content,
        content_type="application/octet-stream",
        idempotency_key="audio-content-type-0001",
    )

    assert_error(extension_response, 415, "INVALID_AUDIO_FORMAT")
    assert_error(content_type_response, 415, "INVALID_AUDIO_FORMAT")


def test_wav_extension_disguise_is_rejected(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(sealed_meeting["id"]),
        content=b"this is not RIFF/WAVE audio",
        idempotency_key="audio-disguise-0001",
    )

    assert_error(response, 415, "INVALID_AUDIO_FORMAT")
    assert _temporary_files(settings) == []


def test_oversized_file_is_rejected_and_removed(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    content = _wav_bytes(b"\x00" * settings.audio_max_upload_bytes)
    meeting_id = str(sealed_meeting["id"])
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=content,
        idempotency_key="audio-too-large-0001",
    )

    error = assert_error(response, 413, "AUDIO_TOO_LARGE")
    assert error["details"]["maximum_bytes"] == settings.audio_max_upload_bytes
    assert _stored_files(settings, meeting_id) == []
    assert _temporary_files(settings) == []


def test_hash_mismatch_is_rejected_and_removed(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=_wav_bytes(),
        declared_sha256="0" * 64,
        idempotency_key="audio-hash-error-0001",
    )

    assert_error(response, 422, "AUDIO_HASH_MISMATCH")
    assert _stored_files(settings, meeting_id) == []
    assert _temporary_files(settings) == []
    assert _list_tasks(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    ) == []


def test_path_traversal_filename_is_sanitized(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    result = assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=_wav_bytes(),
            filename=r"..\..\unsafe recording.wav",
            idempotency_key="audio-traversal-0001",
        ),
        201,
    )

    audio = result["audio"]
    assert audio["original_filename"] == "unsafe_recording.wav"
    assert "/" not in audio["original_filename"]
    assert "\\" not in audio["original_filename"]
    stored_files = _stored_files(settings, meeting_id)
    assert [path.name for path in stored_files] == [f"{audio['id']}.wav"]


def test_missing_meeting_returns_resource_not_found(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(uuid4()),
        content=_wav_bytes(),
        idempotency_key="audio-missing-meeting-0001",
    )

    assert_error(response, 404, "RESOURCE_NOT_FOUND")


def test_missing_idempotency_key_returns_contract_error(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    content = _wav_bytes()
    response = client.post(
        f"{api_prefix}/meetings/{sealed_meeting['id']}/audio",
        headers=identity.owner_headers(),
        data={"sha256": hashlib.sha256(content).hexdigest()},
        files={"file": ("meeting.wav", content, "audio/wav")},
    )

    assert_error(response, 400, "INVALID_IDEMPOTENCY_KEY")


def test_same_idempotency_key_same_file_reuses_audio_and_task(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    content = _wav_bytes(b"\x01\x02" * 8)
    meeting_id = str(sealed_meeting["id"])
    request_args = {
        "api_prefix": api_prefix,
        "identity": identity,
        "meeting_id": meeting_id,
        "content": content,
        "idempotency_key": "audio-replay-0001",
    }

    first = assert_success(_upload(client, **request_args), 201)
    replay = assert_success(_upload(client, **request_args), 200)

    assert first["idempotent_replay"] is False
    assert replay["idempotent_replay"] is True
    assert replay["audio"]["id"] == first["audio"]["id"]
    assert (
        replay["transcription_task"]["id"]
        == first["transcription_task"]["id"]
    )
    assert len(_stored_files(settings, meeting_id)) == 1
    assert len(
        _list_tasks(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
        )
    ) == 1


def test_same_meeting_and_audio_with_a_new_key_still_reuses_one_job(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    content = _wav_bytes(b"\x05\x06" * 8)
    first = assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=content,
            idempotency_key="audio-content-dedupe-0001",
        ),
        201,
    )
    replay = assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=content,
            idempotency_key="audio-content-dedupe-0002",
        ),
        200,
    )
    assert replay["idempotent_replay"] is True
    assert replay["audio"]["id"] == first["audio"]["id"]
    assert (
        replay["transcription_task"]["id"]
        == first["transcription_task"]["id"]
    )
    assert len(
        _list_tasks(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
        )
    ) == 1


def test_one_meeting_rejects_a_second_different_final_audio(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=_wav_bytes(b"\x07\x08"),
            idempotency_key="audio-meeting-single-0001",
        ),
        201,
    )
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=_wav_bytes(b"\x09\x0a"),
        idempotency_key="audio-meeting-single-0002",
    )
    assert_error(response, 409, "MEETING_AUDIO_CONFLICT")


def test_same_idempotency_key_different_file_conflicts(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
) -> None:
    meeting_id = str(sealed_meeting["id"])
    assert_success(
        _upload(
            client,
            api_prefix=api_prefix,
            identity=identity,
            meeting_id=meeting_id,
            content=_wav_bytes(b"\x01\x02"),
            idempotency_key="audio-conflict-0001",
        ),
        201,
    )
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=_wav_bytes(b"\x03\x04"),
        idempotency_key="audio-conflict-0001",
    )

    assert_error(response, 409, "IDEMPOTENCY_CONFLICT")


def test_file_write_failure_rolls_back_audio_and_task_rows(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
) -> None:
    meeting_id = str(sealed_meeting["id"])
    settings.audio_storage_root.parent.mkdir(parents=True, exist_ok=True)
    settings.audio_storage_root.write_bytes(b"not-a-directory")

    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=_wav_bytes(),
        idempotency_key="audio-storage-fail-0001",
    )

    error = assert_error(response, 500, "STORAGE_WRITE_FAILED")
    assert error["retryable"] is True
    meeting = assert_success(
        client.get(
            f"{api_prefix}/meetings/{meeting_id}",
            headers=identity.owner_headers(),
        )
    )
    assert meeting["audio_files"] == []
    assert _list_tasks(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    ) == []


def test_database_failure_removes_final_file(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
    sealed_meeting: dict[str, object],
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    meeting_id = str(sealed_meeting["id"])

    async def fail_commit(_session: AsyncSession) -> None:
        raise OperationalError("COMMIT", {}, RuntimeError("forced commit failure"))

    monkeypatch.setattr(AsyncSession, "commit", fail_commit)
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
        content=_wav_bytes(),
        idempotency_key="audio-database-fail-0001",
    )
    monkeypatch.undo()

    error = assert_error(response, 503, "DATABASE_UNAVAILABLE")
    assert error["retryable"] is True
    assert _stored_files(settings, meeting_id) == []
    assert _temporary_files(settings) == []
    assert _list_tasks(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=meeting_id,
    ) == []


def test_unsealed_meeting_rejects_audio_upload(
    client: httpx.Client,
    api_prefix: str,
    identity: Identity,
) -> None:
    meeting = _create_open_meeting(
        client,
        api_prefix=api_prefix,
        identity=identity,
    )
    response = _upload(
        client,
        api_prefix=api_prefix,
        identity=identity,
        meeting_id=str(meeting["id"]),
        content=_wav_bytes(),
        idempotency_key="audio-unsealed-0001",
    )

    assert_error(response, 409, "MEETING_NOT_SEALED")
