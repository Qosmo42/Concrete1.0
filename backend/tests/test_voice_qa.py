from __future__ import annotations

import asyncio
import hashlib
import io
import sqlite3
import wave
from contextlib import closing
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy.engine import make_url

from app.asr import AsrResult, AsrSegment, AsrStatusResult, AsrSubmitResult, ProviderJobState
from app.models.enums import TaskStatus, VoiceQaTurnStatus
from app.models.processing import ProcessingTask
from app.models.voice_qa import VoiceQaTurn
from app.schemas.knowledge import QAResponseData
from app.tts import TestTtsProvider as StubTtsProvider
from app.tts import TtsProviderError, TtsResult
from app.workers.voice_qa import VoiceQaWorker
from tests.helpers import assert_error, assert_success


def _wav(*, milliseconds: int = 500, amplitude: int = 1000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(16_000)
        stream.writeframes(
            int(amplitude).to_bytes(2, "little", signed=True)
            * (16_000 * milliseconds // 1000)
        )
    return output.getvalue()


def _create_session(client, api_prefix, identity, **overrides):
    payload = {
        "project_id": str(identity.project_a_id),
        "classification_max": "L1",
        "provider_policy": "private_only",
        **overrides,
    }
    return assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=identity.owner_headers(),
            json=payload,
        ),
        201,
    )


def _upload_turn(client, api_prefix, identity, session_id, audio, key="voice-turn-0001"):
    return client.post(
        f"{api_prefix}/voice-qa/sessions/{session_id}/turns",
        headers={**identity.owner_headers(), "Idempotency-Key": key},
        data={
            "sha256": hashlib.sha256(audio).hexdigest(),
            "client_duration_ms": "500",
            "client_version": "1.0.0",
        },
        files={"file": ("question.wav", audio, "audio/wav")},
    )


def _set_voice_privacy(
    client,
    api_prefix,
    identity,
    *,
    allow_asr: bool = True,
    allow_model: bool = True,
    allow_tts: bool = True,
    allow_storage: bool = True,
):
    current = assert_success(
        client.get(f"{api_prefix}/privacy/settings", headers=identity.owner_headers())
    )
    return assert_success(
        client.patch(
            f"{api_prefix}/privacy/settings",
            headers=identity.owner_headers(),
            json={
                "expected_version": current["row_version"],
                "confirmed": True,
                "allow_third_party_asr": allow_asr,
                "allow_third_party_model": allow_model,
                "allow_third_party_tts": allow_tts,
                "allow_save_voice_answers": allow_storage,
            },
        )
    )


def _avatar_text_session(client, api_prefix, identity, **profile_overrides):
    from tests.test_digital_avatar_auth import _active_profile, _avatar_token

    profile = _active_profile(
        client,
        api_prefix,
        identity,
        **profile_overrides,
    )
    token, _ = _avatar_token(client, api_prefix, identity, profile)
    headers = {"Authorization": f"AvatarToken {token}"}
    voice_session = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions",
            headers=headers,
            json={
                "project_id": str(identity.project_a_id),
                "authorization_profile_id": profile["id"],
                "external_mode": True,
                "classification_max": "L2",
            },
        ),
        201,
    )
    return voice_session, profile, headers


def _text_turn(client, api_prefix, session_id, headers, question, key):
    return client.post(
        f"{api_prefix}/voice-qa/sessions/{session_id}/text-turns",
        headers={**headers, "Idempotency-Key": key},
        json={
            "question": question,
            "idempotency_key": key,
            "client_version": "open-avatar-chat-d20-test",
        },
    )


def test_voice_session_scope_freezes_and_end_is_idempotent(
    client: httpx.Client,
    api_prefix: str,
    identity,
) -> None:
    created = _create_session(client, api_prefix, identity)
    session_id = created["id"]
    assert created["project_id"] == str(identity.project_a_id)
    assert created["classification_max"] == "L1"

    wrong_project = client.get(
        f"{api_prefix}/voice-qa/sessions/{session_id}",
        headers=identity.project_member_headers(identity.project_b_id),
    )
    assert_error(wrong_project, 404, "RESOURCE_NOT_FOUND")

    first = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions/{session_id}/end",
            headers=identity.owner_headers(),
        )
    )
    second = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/sessions/{session_id}/end",
            headers=identity.owner_headers(),
        )
    )
    assert first["idempotent_replay"] is False
    assert second["idempotent_replay"] is True


def test_voice_turn_wav_validation_idempotency_and_no_plaintext_database(
    client: httpx.Client,
    api_prefix: str,
    identity,
    settings,
) -> None:
    created = _create_session(client, api_prefix, identity)
    audio = _wav()
    first = _upload_turn(client, api_prefix, identity, created["id"], audio)
    turn = assert_success(first, 201)["turn"]
    replay = assert_success(
        _upload_turn(client, api_prefix, identity, created["id"], audio),
        200,
    )
    assert replay["idempotent_replay"] is True
    assert replay["turn"]["id"] == turn["id"]

    silent = _upload_turn(
        client,
        api_prefix,
        identity,
        created["id"],
        _wav(amplitude=0),
        key="voice-turn-silent",
    )
    assert_error(silent, 422, "VOICE_AUDIO_SILENT")

    invalid = _upload_turn(
        client,
        api_prefix,
        identity,
        created["id"],
        b"not-a-wave",
        key="voice-turn-invalid",
    )
    assert invalid.status_code in {415, 422}
    assert invalid.json()["error"]["code"] in {
        "VOICE_AUDIO_INVALID",
        "VOICE_AUDIO_DURATION_MISMATCH",
    }

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with closing(sqlite3.connect(database_path)) as connection:
        columns = {
            row[1] for row in connection.execute("PRAGMA table_info('voice_qa_turns')")
        }
        row = connection.execute(
            "SELECT question_audio_ref, question_audio_sha256 FROM voice_qa_turns WHERE id = ?",
            (turn["id"].replace("-", ""),),
        ).fetchone()
        dump = "\n".join(connection.iterdump())
    assert "question_text" not in columns
    assert "answer_text" not in columns
    assert row is not None and not row[0].startswith(("/", "\\"))
    assert audio.hex() not in dump


def test_voice_turn_rejects_empty_overlong_and_hash_mismatch(
    client: httpx.Client,
    api_prefix: str,
    identity,
) -> None:
    created = _create_session(client, api_prefix, identity)
    session_id = created["id"]

    empty = _upload_turn(
        client,
        api_prefix,
        identity,
        session_id,
        b"",
        key="voice-turn-empty",
    )
    assert_error(empty, 422, "VOICE_AUDIO_INVALID")

    overlong_audio = _wav(milliseconds=60_001)
    overlong = _upload_turn(
        client,
        api_prefix,
        identity,
        session_id,
        overlong_audio,
        key="voice-turn-overlong",
    )
    assert_error(overlong, 422, "VOICE_AUDIO_TOO_LONG")

    audio = _wav()
    mismatch = client.post(
        f"{api_prefix}/voice-qa/sessions/{session_id}/turns",
        headers={**identity.owner_headers(), "Idempotency-Key": "voice-turn-bad-hash"},
        data={
            "sha256": "0" * 64,
            "client_duration_ms": "500",
            "client_version": "1.0.0",
        },
        files={"file": ("question.wav", audio, "audio/wav")},
    )
    assert_error(mismatch, 422, "VOICE_AUDIO_HASH_MISMATCH")


def test_cancel_terminal_turn_is_idempotent_and_retry_rules(
    client: httpx.Client,
    api_prefix: str,
    identity,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(client, api_prefix, identity, created["id"], _wav()),
        201,
    )["turn"]
    first = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/cancel",
            headers=identity.owner_headers(),
        )
    )
    second = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/cancel",
            headers=identity.owner_headers(),
        )
    )
    assert first["idempotent_replay"] is False
    assert second["idempotent_replay"] is True
    retry = client.post(
        f"{api_prefix}/voice-qa/turns/{turn['id']}/retry",
        headers=identity.owner_headers(),
    )
    assert_error(retry, 409, "VOICE_TURN_NOT_RETRYABLE")


def test_cancel_running_turn_stops_its_leased_task(
    client: httpx.Client,
    api_prefix: str,
    identity,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(client, api_prefix, identity, created["id"], _wav()),
        201,
    )["turn"]

    async def mark_running() -> None:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None and row.processing_task_id is not None
            task = await session.get(ProcessingTask, row.processing_task_id)
            assert task is not None
            row.status = VoiceQaTurnStatus.TRANSCRIBING
            task.status = TaskStatus.RUNNING
            task.lease_owner = "voice-worker-test"
            task.lease_expires_at = datetime.now(UTC) + timedelta(minutes=1)
            task.heartbeat_at = datetime.now(UTC)

    asyncio.run(mark_running())
    cancelled = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/cancel",
            headers=identity.owner_headers(),
        )
    )
    assert cancelled["turn"]["status"] == "cancelled"

    async def assert_task_cancelled() -> None:
        async with app.state.database.session() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None and row.processing_task_id is not None
            task = await session.get(ProcessingTask, row.processing_task_id)
            assert task is not None
            assert task.status == TaskStatus.CANCELLED
            assert task.lease_owner is None

    asyncio.run(assert_task_cancelled())


def test_answer_audio_supports_ranges_and_checks_scope(
    client: httpx.Client,
    api_prefix: str,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(client, api_prefix, identity, created["id"], _wav()),
        201,
    )["turn"]
    answer = _wav(milliseconds=100)

    async def complete() -> None:
        from app.services.voice_qa_storage import VoiceQaStorage

        storage = VoiceQaStorage(settings)
        reference, digest = storage.write_answer(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            extension="wav",
            content=answer,
        )
        async with app.state.database.transaction() as db_session:
            row = await db_session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.status = VoiceQaTurnStatus.SUCCEEDED
            row.answer_audio_ref = reference
            row.answer_audio_sha256 = digest
            row.answer_content_type = "audio/wav"
            row.answer_duration_ms = 100

    asyncio.run(complete())
    partial = client.get(
        f"{api_prefix}/voice-qa/turns/{turn['id']}/answer-audio",
        headers={**identity.owner_headers(), "Range": "bytes=0-15"},
    )
    assert partial.status_code == 206
    assert partial.headers["content-range"] == f"bytes 0-15/{len(answer)}"
    assert partial.headers["content-type"] == "audio/wav"
    assert partial.headers["content-length"] == "16"
    assert partial.headers["cache-control"] == "private, no-store"
    assert partial.content == answer[:16]

    denied = client.get(
        f"{api_prefix}/voice-qa/turns/{turn['id']}/answer-audio",
        headers=identity.project_member_headers(identity.project_b_id),
    )
    assert_error(denied, 404, "RESOURCE_NOT_FOUND")


@pytest.mark.parametrize(
    ("replacement", "status_code", "error_code"),
    [
        (b"", 422, "VOICE_ANSWER_AUDIO_EMPTY"),
        (b"not-a-wave", 422, "VOICE_ANSWER_AUDIO_FORMAT_INVALID"),
        (None, 409, "VOICE_ANSWER_AUDIO_HASH_MISMATCH"),
    ],
)
def test_answer_audio_rejects_empty_invalid_and_hash_mismatch(
    client,
    api_prefix,
    identity,
    settings,
    app,
    replacement,
    status_code,
    error_code,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key=f"voice-answer-invalid-{error_code}",
        ),
        201,
    )["turn"]
    original = _wav(milliseconds=100)

    async def checkpoint() -> str:
        from app.services.voice_qa_storage import VoiceQaStorage

        storage = VoiceQaStorage(settings)
        reference, digest = storage.write_answer(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            extension="wav",
            content=original,
        )
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.status = VoiceQaTurnStatus.SUCCEEDED
            row.answer_audio_ref = reference
            row.answer_audio_sha256 = digest
            row.answer_content_type = "audio/wav"
            row.answer_duration_ms = 100
        return reference

    reference = asyncio.run(checkpoint())
    from app.services.voice_qa_storage import VoiceQaStorage

    path = VoiceQaStorage(settings).resolve(reference)
    if replacement is None:
        tampered = bytearray(original)
        tampered[-1] ^= 1
        path.write_bytes(tampered)
    else:
        path.write_bytes(replacement)
    assert_error(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/answer-audio",
            headers=identity.owner_headers(),
        ),
        status_code,
        error_code,
    )


def test_l3_third_party_voice_session_is_rejected(client, api_prefix, identity) -> None:
    response = client.post(
        f"{api_prefix}/voice-qa/sessions",
        headers=identity.owner_headers(),
        json={
            "classification_max": "L3",
            "provider_policy": "allow_approved_third_party",
        },
    )
    assert_error(response, 403, "PERMISSION_DENIED")


class _Asr:
    provider = "aliyun_fun_asr"

    def __init__(
        self,
        *,
        confidence: float = 0.99,
        text: str = "temporary recognized question",
    ) -> None:
        self.confidence = confidence
        self.text = text
        self.calls = 0

    async def prepare_audio_source(self, audio_file, *, source_url=None):
        del audio_file
        return source_url

    async def submit(self, audio_file, *, idempotency_key=None, source_url=None):
        del audio_file, idempotency_key, source_url
        self.calls += 1
        result = AsrResult(
            provider=self.provider,
            provider_job_id="provider-job-secret-0001",
            provider_status="succeeded",
            full_text=self.text,
            segments=(
                AsrSegment(
                    start_ms=0,
                    end_ms=500,
                    text=self.text,
                    confidence=self.confidence,
                ),
            ),
            request_id="provider-request-secret-0001",
        )
        return AsrSubmitResult(
            provider=self.provider,
            provider_job_id=result.provider_job_id,
            provider_status="succeeded",
            result=result,
        )

    async def get_status(self, provider_job_id):
        return AsrStatusResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status="succeeded",
            state=ProviderJobState.SUCCEEDED,
        )

    async def get_result(self, provider_job_id):
        raise AssertionError(provider_job_id)


class _Qa:
    def __init__(self, *, insufficient: bool = False) -> None:
        self.calls = 0
        self.insufficient = insufficient

    async def answer(self, session, *, context, payload, commit=True):
        del session, context, payload, commit
        self.calls += 1
        from datetime import UTC, datetime

        return QAResponseData(
            answer=(
                "No reliable formal knowledge was found."
                if self.insufficient
                else "Grounded formal answer."
            ),
            citations=[],
            confidence=0.0 if self.insufficient else 0.9,
            insufficient_evidence=self.insufficient,
            needs_confirmation=False,
            warnings=[],
            mode="extractive_fallback",
            generated_at=datetime.now(UTC),
        )


class _FailOnceTts(StubTtsProvider):
    def __init__(self) -> None:
        super().__init__()
        self.attempts = 0

    async def synthesize(self, request):
        self.attempts += 1
        if self.attempts == 1:
            raise TtsProviderError(
                code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                safe_message="temporary TTS failure",
                retryable=True,
            )
        return await super().synthesize(request)


class _RecoveringAsr(_Asr):
    def __init__(self) -> None:
        super().__init__()
        self.result_calls = 0

    async def submit(self, audio_file, *, idempotency_key=None, source_url=None):
        raise AssertionError("ASR submission must not be repeated")

    async def get_result(self, provider_job_id):
        self.result_calls += 1
        assert provider_job_id == "provider-job-checkpoint"
        return AsrResult(
            provider=self.provider,
            provider_job_id=provider_job_id,
            provider_status="succeeded",
            full_text="temporary recognized question",
            segments=(
                AsrSegment(
                    start_ms=0,
                    end_ms=500,
                    text="temporary recognized question",
                    confidence=0.99,
                ),
            ),
            request_id="provider-request-checkpoint",
        )


def test_text_turn_runs_same_worker_without_asr_and_returns_verified_wav(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    voice_session, _profile, headers = _avatar_text_session(
        client, api_prefix, identity
    )
    question = "请回答正式知识中的测试问题"
    turn = assert_success(
        _text_turn(
            client,
            api_prefix,
            voice_session["id"],
            headers,
            question,
            "text-turn-worker-0001",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=headers,
        )
    )
    assert result["status"] == "succeeded"
    assert result["input_kind"] == "text"
    assert result["answer"] == "Grounded formal answer."
    assert result["answer_audio_sha256"]
    assert result["no_reliable_knowledge"] is False
    assert (asr.calls, qa.calls, tts.calls) == (0, 1, 1)

    audio = client.get(
        f"{api_prefix}/voice-qa/turns/{turn['id']}/answer-audio",
        headers=headers,
    )
    assert audio.status_code == 200
    assert audio.headers["content-type"] == "audio/wav"
    assert audio.headers["content-length"] == str(len(audio.content))
    assert audio.headers["cache-control"] == "private, no-store"
    assert audio.headers["x-content-sha256"] == hashlib.sha256(audio.content).hexdigest()

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with closing(sqlite3.connect(database_path)) as connection:
        dump = "\n".join(connection.iterdump())
    assert question not in dump
    assert "Grounded formal answer." not in dump


def test_no_reliable_text_turn_completes_without_tts_or_audio(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    voice_session, _profile, headers = _avatar_text_session(
        client, api_prefix, identity
    )
    turn = assert_success(
        _text_turn(
            client,
            api_prefix,
            voice_session["id"],
            headers,
            "没有可靠知识的问题",
            "text-turn-no-reliable-0001",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa(insufficient=True)
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=headers,
        )
    )
    assert result["status"] == "succeeded"
    assert result["no_reliable_knowledge"] is True
    assert result["answer_audio_sha256"] is None
    assert (asr.calls, qa.calls, tts.calls) == (0, 1, 0)
    assert_error(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/answer-audio",
            headers=headers,
        ),
        404,
        "VOICE_ANSWER_AUDIO_NOT_AVAILABLE",
    )


def test_forbidden_text_topic_stops_before_model_and_tts(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    voice_session, _profile, headers = _avatar_text_session(
        client,
        api_prefix,
        identity,
        forbidden_topics=["机密薪资"],
    )
    turn = assert_success(
        _text_turn(
            client,
            api_prefix,
            voice_session["id"],
            headers,
            "请查询机密薪资",
            "text-turn-forbidden-0001",
        ),
        201,
    )["turn"]

    class ForbiddenGateway:
        calls = 0

        async def embed(self, *args, **kwargs):
            self.calls += 1
            raise AssertionError("model must not be called")

        async def answer(self, *args, **kwargs):
            self.calls += 1
            raise AssertionError("model must not be called")

    gateway = ForbiddenGateway()
    asr = _Asr()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=gateway,  # type: ignore[arg-type]
        tts_provider=tts,
        settings=settings,
    )

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=headers,
        )
    )
    assert result["status"] == "failed"
    assert result["error_code"] == "QUESTION_TOPIC_FORBIDDEN"
    assert (asr.calls, gateway.calls, tts.calls) == (0, 0, 0)


@pytest.mark.parametrize(
    ("audio", "error_code"),
    [
        (b"", "VOICE_ANSWER_AUDIO_EMPTY"),
        (b"RIFF-invalid-WAVE", "VOICE_ANSWER_AUDIO_FORMAT_INVALID"),
    ],
)
def test_worker_rejects_invalid_tts_audio_before_save(
    client,
    api_prefix,
    identity,
    settings,
    app,
    audio,
    error_code,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key=f"voice-turn-invalid-tts-{error_code}",
        ),
        201,
    )["turn"]

    class InvalidTts:
        provider = "test-invalid"

        def __init__(self) -> None:
            self.calls = 0

        async def synthesize(self, request):
            self.calls += 1
            return TtsResult(
                audio=audio,
                provider=self.provider,
                model=request.model,
                voice=request.voice,
                audio_format="wav",
                content_type="audio/wav",
                sha256=hashlib.sha256(audio).hexdigest(),
                request_id="invalid-tts-test",
                duration_ms=None,
            )

    asr = _Asr()
    qa = _Qa()
    tts = InvalidTts()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,  # type: ignore[arg-type]
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "failed"
    assert result["error_code"] == error_code
    assert result["answer_audio_sha256"] is None
    assert (asr.calls, qa.calls, tts.calls) == (1, 1, 1)


def test_cancelling_turn_cancels_inflight_tts(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-cancel-tts",
        ),
        201,
    )["turn"]

    class BlockingTts:
        provider = "test-blocking"

        def __init__(self) -> None:
            self.started = asyncio.Event()
            self.cancelled = False

        async def synthesize(self, request):
            del request
            self.started.set()
            try:
                await asyncio.Event().wait()
            finally:
                self.cancelled = True

    asr = _Asr()
    qa = _Qa()
    tts = BlockingTts()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,  # type: ignore[arg-type]
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    async def run_and_cancel() -> None:
        running = asyncio.create_task(worker.run_once())
        await asyncio.wait_for(tts.started.wait(), timeout=2)
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None and row.processing_task_id is not None
            task = await session.get(ProcessingTask, row.processing_task_id)
            assert task is not None
            row.status = VoiceQaTurnStatus.CANCELLED
            row.completed_at = datetime.now(UTC)
            task.status = TaskStatus.CANCELLED
            task.finished_at = row.completed_at
            task.lease_owner = None
            task.lease_expires_at = None
            task.heartbeat_at = None
        assert await asyncio.wait_for(running, timeout=2) is True

    asyncio.run(run_and_cancel())
    assert tts.cancelled is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "cancelled"
    assert result["answer_audio_sha256"] is None


def test_worker_runs_paid_stages_once_and_persists_only_hashes(
    client,
    api_prefix,
    identity,
    settings,
    app,
    caplog,
) -> None:
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(client, api_prefix, identity, created["id"], _wav()),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    assert asyncio.run(worker.run_once()) is False
    assert (asr.calls, qa.calls, tts.calls) == (1, 1, 1)
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "succeeded"
    assert result["answer_audio_sha256"]
    assert "temporary recognized question" not in caplog.text
    assert "Grounded formal answer." not in caplog.text

    database_path = make_url(settings.database_url).database
    assert database_path is not None
    with closing(sqlite3.connect(database_path)) as connection:
        dump = "\n".join(connection.iterdump())
    assert "temporary recognized question" not in dump
    assert "Grounded formal answer." not in dump


@pytest.mark.parametrize(
    ("allow_tts", "allow_storage", "expected_code"),
    [
        (False, True, "THIRD_PARTY_TTS_DISABLED"),
        (True, False, "VOICE_ANSWER_STORAGE_DISABLED"),
    ],
)
def test_voice_privacy_preflight_stops_before_asr_qa_and_tts(
    client,
    api_prefix,
    identity,
    settings,
    app,
    allow_tts,
    allow_storage,
    expected_code,
) -> None:
    _set_voice_privacy(
        client,
        api_prefix,
        identity,
        allow_tts=allow_tts,
        allow_storage=allow_storage,
    )
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key=f"voice-privacy-preflight-{expected_code.lower()}",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    failed = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert failed["status"] == "failed"
    assert failed["error_code"] == expected_code
    assert (asr.calls, qa.calls, tts.calls) == (0, 0, 0)


def test_personal_voice_worker_accepts_session_without_project(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity, project_id=None)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-personal-no-project",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "succeeded"
    assert (asr.calls, qa.calls, tts.calls) == (1, 1, 1)


def test_voice_authorization_recheck_failure_updates_turn_status(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-authorization-recheck",
        ),
        201,
    )["turn"]

    async def invalidate_task_scope() -> None:
        from app.models.processing import ProcessingTask

        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None and row.processing_task_id is not None
            task = await session.get(ProcessingTask, row.processing_task_id)
            assert task is not None
            task.task_metadata = {**task.task_metadata, "project_id": str(uuid4())}

    asyncio.run(invalidate_task_scope())
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "failed"
    assert result["error_code"] == "AUTHORIZATION_RECHECK_REQUIRED"
    assert (asr.calls, qa.calls, tts.calls) == (0, 0, 0)


def test_low_confidence_asr_stops_before_qa_and_tts(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-low-confidence",
        ),
        201,
    )["turn"]
    asr = _Asr(confidence=0.1)
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "failed"
    assert result["error_code"] == "VOICE_ASR_LOW_CONFIDENCE"
    assert (asr.calls, qa.calls, tts.calls) == (1, 0, 0)


def test_empty_asr_result_stops_before_qa_and_tts(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-empty-asr",
        ),
        201,
    )["turn"]
    asr = _Asr(text="")
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["error_code"] == "VOICE_QUESTION_EMPTY"
    assert (asr.calls, qa.calls, tts.calls) == (1, 0, 0)


def test_worker_restart_recovers_paid_asr_result_without_resubmitting(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    question = "temporary recognized question"
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-asr-checkpoint",
        ),
        201,
    )["turn"]

    async def checkpoint_asr() -> None:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.question_text_sha256 = hashlib.sha256(question.encode()).hexdigest()
            row.asr_provider_job_id = "provider-job-checkpoint"
            row.asr_provider = "aliyun_fun_asr"

    asyncio.run(checkpoint_asr())
    asr = _RecoveringAsr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    assert (asr.result_calls, qa.calls, tts.calls) == (1, 1, 1)


def test_tts_retry_reuses_asr_and_qa_without_duplicate_paid_calls(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-tts-retry",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = _FailOnceTts()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    failed = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert failed["status"] == "failed"
    assert failed["error_code"] == "VOICE_TTS_TEMPORARY_UNAVAILABLE"

    async def checkpoint() -> tuple[str | None, str | None, datetime | None]:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            return row.answer_text_ref, row.answer_text_sha256, row.qa_completed_at

    answer_ref, answer_hash, qa_completed_at = asyncio.run(checkpoint())
    assert answer_ref and answer_hash and qa_completed_at
    retry = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/retry",
            headers=identity.owner_headers(),
        )
    )
    assert retry["resumed_from"] == "tts"
    resumed_worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    resumed_worker.qa_service = qa  # type: ignore[assignment]
    assert asyncio.run(resumed_worker.run_once()) is True
    succeeded = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert succeeded["status"] == "succeeded"
    assert (asr.calls, qa.calls, tts.attempts) == (1, 1, 2)


def test_tts_retry_rejects_corrupt_answer_checkpoint_without_repeating_paid_stages(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    from app.services.voice_qa_storage import VoiceQaStorage

    created = _create_session(
        client,
        api_prefix,
        identity,
        provider_policy="allow_approved_third_party",
    )
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-corrupt-answer-checkpoint",
        ),
        201,
    )["turn"]
    asr = _Asr()
    qa = _Qa()
    tts = _FailOnceTts()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]
    assert asyncio.run(worker.run_once()) is True

    async def answer_reference() -> str:
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None and row.answer_text_ref
            return row.answer_text_ref

    reference = asyncio.run(answer_reference())
    VoiceQaStorage(settings).resolve(reference).write_bytes(b"tampered checkpoint")
    retry = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/retry",
            headers=identity.owner_headers(),
        )
    )
    assert retry["resumed_from"] == "tts"
    resumed = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    resumed.qa_service = qa  # type: ignore[assignment]
    assert asyncio.run(resumed.run_once()) is True
    failed = client.get(
        f"{api_prefix}/voice-qa/turns/{turn['id']}",
        headers=identity.owner_headers(),
    )
    assert_error(failed, 409, "VOICE_TEXT_HASH_MISMATCH")
    assert (asr.calls, qa.calls, tts.attempts) == (1, 1, 1)


def test_complete_audio_checkpoint_recovers_without_provider_calls(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-audio-checkpoint",
        ),
        201,
    )["turn"]
    answer_audio = _wav(milliseconds=100)

    async def checkpoint() -> None:
        from app.services.voice_qa_storage import VoiceQaStorage

        storage = VoiceQaStorage(settings)
        reference, digest = storage.write_answer(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            extension="wav",
            content=answer_audio,
        )
        text_reference, text_digest = storage.write_answer_text(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            content="Grounded checkpoint answer.",
        )
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.question_text_sha256 = "1" * 64
            row.answer_text_sha256 = text_digest
            row.answer_text_ref = text_reference
            row.answer_audio_ref = reference
            row.answer_audio_sha256 = digest
            row.answer_duration_ms = 100
            row.answer_content_type = "audio/wav"
            row.tts_provider = "test"
            row.tts_model = "test-model"
            row.tts_voice = "test-voice"

    asyncio.run(checkpoint())
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]

    assert asyncio.run(worker.run_once()) is True
    result = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/turns/{turn['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert result["status"] == "succeeded"
    assert (asr.calls, qa.calls, tts.calls) == (0, 0, 0)


def test_retry_preserves_complete_audio_checkpoint(
    client,
    api_prefix,
    identity,
    settings,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    turn = assert_success(
        _upload_turn(
            client,
            api_prefix,
            identity,
            created["id"],
            _wav(),
            key="voice-turn-retry-audio-checkpoint",
        ),
        201,
    )["turn"]
    answer_audio = _wav(milliseconds=100)

    async def fail_after_checkpoint() -> None:
        from app.services.voice_qa_storage import VoiceQaStorage

        storage = VoiceQaStorage(settings)
        reference, digest = storage.write_answer(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            extension="wav",
            content=answer_audio,
        )
        text_reference, text_digest = storage.write_answer_text(
            session_id=UUID(created["id"]),
            turn_id=UUID(turn["id"]),
            content="Grounded checkpoint answer.",
        )
        async with app.state.database.transaction() as session:
            row = await session.get(VoiceQaTurn, UUID(turn["id"]))
            assert row is not None
            row.status = VoiceQaTurnStatus.FAILED
            row.question_text_sha256 = "1" * 64
            row.answer_text_sha256 = text_digest
            row.answer_text_ref = text_reference
            row.answer_audio_ref = reference
            row.answer_audio_sha256 = digest
            row.answer_duration_ms = 100
            row.answer_content_type = "audio/wav"
            row.tts_provider = "test"
            row.tts_model = "test-model"
            row.tts_voice = "test-voice"
            row.error_code = "USB_NOT_FOUND"
            row.retryable = True

    asyncio.run(fail_after_checkpoint())
    retry = assert_success(
        client.post(
            f"{api_prefix}/voice-qa/turns/{turn['id']}/retry",
            headers=identity.owner_headers(),
        )
    )
    assert retry["resumed_from"] == "tts"
    asr = _Asr()
    qa = _Qa()
    tts = StubTtsProvider()
    worker = VoiceQaWorker(
        database=app.state.database,
        asr_provider=asr,
        gateway=app.state.model_gateway,
        tts_provider=tts,
        settings=settings,
    )
    worker.qa_service = qa  # type: ignore[assignment]
    assert asyncio.run(worker.run_once()) is True
    assert (asr.calls, qa.calls, tts.calls) == (0, 0, 0)


def test_continuous_dialogue_keeps_only_five_recent_turn_reference_sets(
    client,
    api_prefix,
    identity,
    app,
) -> None:
    created = _create_session(client, api_prefix, identity)
    voice_session_id = UUID(created["id"])
    meeting_ids = [uuid4() for _ in range(6)]

    async def seed_and_read() -> list[dict[str, object]]:
        async with app.state.database.transaction() as session:
            for sequence, meeting_id in enumerate(meeting_ids, start=1):
                session.add(
                    VoiceQaTurn(
                        session_id=voice_session_id,
                        sequence=sequence,
                        status=VoiceQaTurnStatus.SUCCEEDED,
                        idempotency_key=f"previous-turn-{sequence}",
                        client_version="1.0.0",
                        question_audio_ref=(
                            f"voice-qa/{voice_session_id}/{uuid4()}/question.wav"
                        ),
                        question_audio_sha256=f"{sequence:x}" * 64,
                        question_duration_ms=500,
                            citation_refs=[
                                {
                                    "knowledge_index_id": str(uuid4()),
                                    "meeting_id": str(meeting_id),
                                    "knowledge_object_id": str(uuid4()),
                                    "candidate_id": str(uuid4()),
                                    "segment_id": str(uuid4()),
                                    "similarity": 0.9,
                                    "source_content_hash": "a" * 64,
                                }
                            ],
                    )
                )
        async with app.state.database.session() as session:
            return await VoiceQaWorker._recent_context_refs(
                session,
                session_id=voice_session_id,
                sequence=7,
            )

    references = asyncio.run(seed_and_read())
    assert [item["meeting_id"] for item in references] == [
        str(item) for item in meeting_ids[1:]
    ]
    restored = assert_success(
        client.get(
            f"{api_prefix}/voice-qa/sessions/{created['id']}",
            headers=identity.owner_headers(),
        )
    )
    assert [item["sequence"] for item in restored["recent_turns"]] == [2, 3, 4, 5, 6]
