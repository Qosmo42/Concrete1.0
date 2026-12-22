from __future__ import annotations

import io
import wave
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest

from app.core.config import Settings
from app.core.errors import AppError
from app.services.voice_qa_storage import VoiceQaStorage


def _wav() -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(16_000)
        stream.writeframes(b"\x01\x00" * 1_600)
    return output.getvalue()


def test_voice_storage_is_confined_atomic_and_cleans_only_expired_answers(tmp_path) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        voice_qa_state_root=tmp_path / "state",
    )
    storage = VoiceQaStorage(settings)
    session_id, turn_id = uuid4(), uuid4()
    reference, digest = storage.write_answer(
        session_id=session_id,
        turn_id=turn_id,
        extension="wav",
        content=_wav(),
    )
    assert reference.startswith("voice-qa/")
    assert len(digest) == 64
    answer = storage.resolve(reference)
    assert answer.read_bytes() == _wav()
    old = (datetime.now(UTC) - timedelta(hours=25)).timestamp()
    answer.touch()
    import os

    os.utime(answer, (old, old))
    unrelated = tmp_path / "state" / "keep.txt"
    unrelated.write_text("keep", encoding="utf-8")
    assert storage.cleanup_expired_answers(retention_hours=24) == 1
    assert not answer.exists()
    assert unrelated.read_text(encoding="utf-8") == "keep"


def test_voice_storage_rejects_traversal_and_usb_fallback(tmp_path: Path) -> None:
    local = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        voice_qa_state_root=tmp_path / "state",
    )
    with pytest.raises(AppError) as traversal:
        VoiceQaStorage(local).resolve("voice-qa/../../outside.wav")
    assert traversal.value.code == "VOICE_STORAGE_INVALID_REFERENCE"

    usb = Settings(
        _env_file=None,
        environment="test",
        runtime_mode="usb_license",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        usb_license_public_key_path=tmp_path / "device.pub",
        app_manifest_public_key_path=tmp_path / "release.pub",
        voice_qa_state_root=tmp_path / "state",
    )
    with pytest.raises(AppError) as missing_usb:
        VoiceQaStorage(usb).write_answer(
            session_id=uuid4(),
            turn_id=uuid4(),
            extension="wav",
            content=_wav(),
        )
    assert missing_usb.value.code == "USB_NOT_FOUND"


def test_voice_storage_maps_directory_permission_error_to_safe_service_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        voice_qa_state_root=tmp_path / "state",
    )
    storage = VoiceQaStorage(settings)

    def deny_directory_creation(*_args: object, **_kwargs: object) -> None:
        raise PermissionError("controlled storage is read-only")

    monkeypatch.setattr(Path, "mkdir", deny_directory_creation)
    with pytest.raises(AppError) as denied:
        storage.write_bytes_atomic(
            session_id=uuid4(),
            turn_id=uuid4(),
            filename="question.txt",
            content=b"question",
        )

    assert denied.value.code == "VOICE_STORAGE_WRITE_FAILED"
    assert denied.value.status_code == 503
    assert denied.value.retryable is True
