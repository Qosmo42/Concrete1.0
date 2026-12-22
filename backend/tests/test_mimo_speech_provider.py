from __future__ import annotations

import asyncio
import base64
import io
import json
import wave
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from app.asr import AsrProviderError, MimoAsrProvider, ProviderJobState, build_asr_provider
from app.core.config import Settings
from app.secrets.providers import TestSecretProvider as _TestSecretProvider
from app.secrets.providers import hydrate_runtime_secrets
from app.tts import MimoTtsProvider, TtsProviderError, TtsRequest, build_tts_provider


def _wav(*, milliseconds: int = 100, sample_rate: int = 16_000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(sample_rate)
        stream.writeframes(b"\x01\x00" * (sample_rate * milliseconds // 1_000))
    return output.getvalue()


def _asr_settings() -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        worker_lease_seconds=300,
        asr_provider="mimo_asr",
        asr_model="mimo-v2.5-asr",
        asr_api_key=SecretStr("mimo-asr-test-key"),
        asr_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        asr_submit_mode="file",
        asr_synchronous=True,
        asr_timeout_seconds=10,
    )


def _tts_settings() -> Settings:
    return Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        worker_lease_seconds=300,
        tts_provider="mimo_tts",
        tts_api_key=SecretStr("mimo-tts-test-key"),
        tts_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        tts_model="mimo-v2.5-tts",
        tts_voice="mimo_default",
        tts_timeout_seconds=10,
    )


def test_mimo_reads_its_isolated_secret_name_before_legacy_variables() -> None:
    settings = _asr_settings().model_copy(
        update={
            "tts_provider": "mimo_tts",
            "tts_api_key": SecretStr("legacy-tts-key"),
            "tts_endpoint": "https://api.xiaomimimo.com/v1/chat/completions",
        }
    )
    hydrated = hydrate_runtime_secrets(
        settings,
        provider=_TestSecretProvider(
            {
                "MIMO_API_KEY": "mimo-isolated-test-key",
                "ASR_API_KEY": "legacy-asr-key",
                "TTS_API_KEY": "legacy-tts-key",
            }
        ),
    )
    assert hydrated.asr_api_key is not None
    assert hydrated.tts_api_key is not None
    assert hydrated.asr_api_key.get_secret_value() == "mimo-isolated-test-key"
    assert hydrated.tts_api_key.get_secret_value() == "mimo-isolated-test-key"


def test_mimo_uses_the_dedicated_parsed_key_before_secret_provider() -> None:
    settings = _asr_settings().model_copy(
        update={
            "tts_provider": "mimo_tts",
            "tts_endpoint": "https://api.xiaomimimo.com/v1/chat/completions",
            "mimo_api_key": SecretStr("dedicated-local-mimo-key"),
        }
    )

    hydrated = hydrate_runtime_secrets(
        settings,
        provider=_TestSecretProvider({"MIMO_API_KEY": "provider-mimo-key"}),
    )

    assert hydrated.asr_api_key is not None
    assert hydrated.tts_api_key is not None
    assert hydrated.asr_api_key.get_secret_value() == "dedicated-local-mimo-key"
    assert hydrated.tts_api_key.get_secret_value() == "dedicated-local-mimo-key"


@pytest.mark.asyncio
async def test_mimo_asr_streams_wav_and_normalizes_sync_result(tmp_path: Path) -> None:
    audio_path = tmp_path / "question.wav"
    audio_path.write_bytes(_wav(milliseconds=100))
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["api_key"] = request.headers.get("api-key")
        captured["request_id"] = request.headers.get("X-Request-ID")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "id": "mimo-asr-request-001",
                "choices": [
                    {"message": {"content": "测试语音问题"}},
                ],
                "usage": {"seconds": 0.1},
            },
        )

    settings = _asr_settings()
    provider = MimoAsrProvider(settings, transport=httpx.MockTransport(handler))
    assert isinstance(build_asr_provider(settings), MimoAsrProvider)

    submitted = await provider.submit(
        str(audio_path),
        idempotency_key="voice-qa-turn-test-001",
    )

    assert captured["api_key"] == "mimo-asr-test-key"
    assert captured["request_id"] == "voice-qa-turn-test-001"
    body = captured["body"]
    assert isinstance(body, dict)
    encoded = body["messages"][0]["content"][0]["input_audio"]["data"]
    assert encoded.startswith("data:audio/wav;base64,")
    assert base64.b64decode(encoded.split(",", 1)[1]) == audio_path.read_bytes()
    assert submitted.provider == "mimo_asr"
    assert submitted.result is not None
    assert submitted.result.full_text == "测试语音问题"
    assert [(segment.start_ms, segment.end_ms) for segment in submitted.result.segments] == [
        (0, 100)
    ]
    status = await provider.get_status(submitted.provider_job_id)
    assert status.state == ProviderJobState.SUCCEEDED
    assert (await provider.get_result(submitted.provider_job_id)).full_text == "测试语音问题"


@pytest.mark.asyncio
async def test_mimo_asr_never_replays_a_missing_synchronous_result(tmp_path: Path) -> None:
    audio_path = tmp_path / "question.wav"
    audio_path.write_bytes(_wav())
    provider = MimoAsrProvider(
        _asr_settings(),
        transport=httpx.MockTransport(
            lambda request: httpx.Response(401, json={"error": "denied"})
        ),
    )
    with pytest.raises(AsrProviderError) as rejected:
        await provider.submit(str(audio_path))
    assert rejected.value.code == "ASR_AUTH_FAILED"
    assert rejected.value.retryable is False

    unavailable = MimoAsrProvider(
        _asr_settings(),
        transport=httpx.MockTransport(lambda request: httpx.Response(500)),
    )
    with pytest.raises(AsrProviderError) as missing:
        await unavailable.get_result("mimo-asr-request-not-cached")
    assert missing.value.code == "ASR_RESULT_UNAVAILABLE"
    assert missing.value.retryable is False


@pytest.mark.asyncio
async def test_mimo_asr_rejects_an_empty_recognition_result(tmp_path: Path) -> None:
    audio_path = tmp_path / "empty-result.wav"
    audio_path.write_bytes(_wav())
    provider = MimoAsrProvider(
        _asr_settings(),
        transport=httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                json={
                    "id": "mimo-empty-result-001",
                    "choices": [{"message": {"content": "   "}}],
                    "usage": {"seconds": 0.1},
                },
            )
        ),
    )

    with pytest.raises(AsrProviderError) as rejected:
        await provider.submit(str(audio_path))

    assert rejected.value.code == "ASR_PERMANENT_FAILURE"
    assert rejected.value.retryable is False


@pytest.mark.parametrize("failure", ["network", "timeout"])
@pytest.mark.asyncio
async def test_mimo_asr_maps_transient_network_failures_to_retryable_errors(
    tmp_path: Path,
    failure: str,
) -> None:
    audio_path = tmp_path / f"{failure}.wav"
    audio_path.write_bytes(_wav())

    def handler(request: httpx.Request) -> httpx.Response:
        if failure == "timeout":
            raise httpx.ReadTimeout("controlled timeout", request=request)
        raise httpx.ConnectError("controlled network failure", request=request)

    provider = MimoAsrProvider(
        _asr_settings(),
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(AsrProviderError) as rejected:
        await provider.submit(str(audio_path))

    assert rejected.value.code == "ASR_TEMPORARY_UNAVAILABLE"
    assert rejected.value.retryable is True
    assert "mimo-asr-test-key" not in rejected.value.safe_message
    assert str(audio_path) not in rejected.value.safe_message


@pytest.mark.asyncio
async def test_mimo_tts_uses_openai_compatible_audio_response() -> None:
    audio = _wav()
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["api_key"] = request.headers.get("api-key")
        captured["request_id"] = request.headers.get("X-Request-ID")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "id": "mimo-tts-request-001",
                "choices": [
                    {
                        "message": {
                            "audio": {"data": base64.b64encode(audio).decode("ascii")}
                        }
                    }
                ],
            },
        )

    settings = _tts_settings()
    provider = MimoTtsProvider(settings, transport=httpx.MockTransport(handler))
    assert isinstance(build_tts_provider(settings), MimoTtsProvider)
    result = await provider.synthesize(
        TtsRequest(
            text="测试回答",
            model=settings.tts_model,
            voice=settings.tts_voice,
            speed=1.0,
            audio_format="wav",
            sample_rate=24_000,
            request_id="voice-qa-tts-test-001",
        )
    )
    assert captured["api_key"] == "mimo-tts-test-key"
    assert captured["request_id"] == "voice-qa-tts-test-001"
    assert captured["body"] == {
        "model": "mimo-v2.5-tts",
        "messages": [{"role": "assistant", "content": "测试回答"}],
        "audio": {"format": "wav", "voice": "mimo_default"},
    }
    assert result.provider == "mimo_tts"
    assert result.audio == audio
    assert result.duration_ms == 100
    assert result.request_id == "mimo-tts-request-001"


def test_mimo_tts_maps_auth_errors_without_provider_message() -> None:
    provider = MimoTtsProvider(
        _tts_settings(),
        transport=httpx.MockTransport(
            lambda request: httpx.Response(401, json={"error": {"message": "secret detail"}})
        ),
    )
    with pytest.raises(TtsProviderError) as rejected:
        asyncio.run(
            provider.synthesize(
                TtsRequest(
                    text="answer",
                    model="mimo-v2.5-tts",
                    voice="mimo_default",
                    speed=1.0,
                    audio_format="wav",
                    sample_rate=24_000,
                    request_id="voice-qa-tts-auth",
                )
            )
        )
    assert rejected.value.code == "VOICE_TTS_REQUEST_REJECTED"
    assert "secret detail" not in rejected.value.safe_message
