from __future__ import annotations

import base64
import hashlib
import io
import json
import wave

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import Settings
from app.tts import (
    DashScopeCosyVoiceProvider,
    TtsProviderError,
    TtsRequest,
    XiaomiMiMoTtsProvider,
)


def _wav(*, milliseconds: int = 100, sample_rate: int = 24_000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(sample_rate)
        stream.writeframes(b"\x01\x00" * (sample_rate * milliseconds // 1_000))
    return output.getvalue()


def _settings(tmp_path, transport) -> tuple[Settings, DashScopeCosyVoiceProvider]:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        worker_lease_seconds=300,
        tts_provider="dashscope_cosyvoice",
        tts_endpoint="https://example.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer",
        tts_api_key=SecretStr("test-secret-key"),
        tts_timeout_seconds=10,
    )
    return settings, DashScopeCosyVoiceProvider(settings, transport=transport)


@pytest.mark.asyncio
async def test_dashscope_tts_contract_and_secret_is_header_only(tmp_path) -> None:
    audio = _wav()
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "request_id": "provider-request-1234567890",
                "output": {"audio": {"data": base64.b64encode(audio).decode("ascii")}},
            },
        )

    settings, provider = _settings(tmp_path, httpx.MockTransport(handler))
    result = await provider.synthesize(
        TtsRequest(
            text="temporary answer",
            model=settings.tts_model,
            voice=settings.tts_voice,
            speed=1.0,
            audio_format="wav",
            sample_rate=24_000,
            request_id="voice-request-0001",
        )
    )
    assert result.audio == audio
    assert result.content_type == "audio/wav"
    assert result.request_id == "provider-request-1234567890"
    assert result.sha256 == hashlib.sha256(audio).hexdigest()
    assert result.duration_ms == 100
    assert captured["authorization"] == "Bearer test-secret-key"
    assert captured["body"] == {
        "model": settings.tts_model,
        "input": {
            "text": "temporary answer",
            "voice": settings.tts_voice,
            "format": "wav",
            "sample_rate": 24_000,
            "rate": 1.0,
        },
    }


@pytest.mark.asyncio
async def test_dashscope_tts_auth_failure_is_not_retryable(tmp_path) -> None:
    settings, provider = _settings(
        tmp_path,
        httpx.MockTransport(lambda request: httpx.Response(401, json={"message": "denied"})),
    )
    with pytest.raises(TtsProviderError) as captured:
        await provider.synthesize(
            TtsRequest(
                text="answer",
                model=settings.tts_model,
                voice=settings.tts_voice,
                speed=1.0,
                audio_format="wav",
                sample_rate=24_000,
                request_id="voice-request-0002",
            )
        )
    assert captured.value.code == "VOICE_TTS_REQUEST_REJECTED"
    assert captured.value.retryable is False


@pytest.mark.asyncio
async def test_dashscope_tts_maps_arrearage_to_a_safe_non_retryable_error(tmp_path) -> None:
    settings, provider = _settings(
        tmp_path,
        httpx.MockTransport(
            lambda request: httpx.Response(
                400,
                json={
                    "code": "Arrearage",
                    "message": "provider account detail must not reach the client",
                },
            )
        ),
    )
    with pytest.raises(TtsProviderError) as captured:
        await provider.synthesize(
            TtsRequest(
                text="answer",
                model=settings.tts_model,
                voice=settings.tts_voice,
                speed=1.0,
                audio_format="wav",
                sample_rate=24_000,
                request_id="voice-request-arrearage",
            )
        )
    assert captured.value.code == "VOICE_TTS_ACCOUNT_ARREARAGE"
    assert captured.value.retryable is False
    assert "provider account detail" not in captured.value.safe_message


@pytest.mark.asyncio
async def test_dashscope_tts_retries_rate_limit_once(tmp_path) -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            return httpx.Response(429, json={"message": "limited"})
        return httpx.Response(
            200,
            json={
                "request_id": "provider-request-2",
                "output": {
                    "audio": {"data": base64.b64encode(_wav()).decode("ascii")}
                },
            },
        )

    settings, provider = _settings(tmp_path, httpx.MockTransport(handler))
    result = await provider.synthesize(
        TtsRequest(
            text="answer",
            model=settings.tts_model,
            voice=settings.tts_voice,
            speed=1.0,
            audio_format="wav",
            sample_rate=24_000,
            request_id="voice-request-retry",
        )
    )
    assert result.duration_ms == 100
    assert calls == 2


@pytest.mark.asyncio
async def test_dashscope_tts_splits_long_text_and_preserves_audio_order(tmp_path) -> None:
    texts: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        texts.append(payload["input"]["text"])
        amplitude = len(texts)
        output = io.BytesIO()
        with wave.open(output, "wb") as stream:
            stream.setnchannels(1)
            stream.setsampwidth(2)
            stream.setframerate(24_000)
            stream.writeframes(amplitude.to_bytes(2, "little", signed=True) * 2_400)
        return httpx.Response(
            200,
            json={
                "request_id": f"provider-part-{len(texts)}",
                "output": {
                    "audio": {"data": base64.b64encode(output.getvalue()).decode("ascii")}
                },
            },
        )

    settings, provider = _settings(tmp_path, httpx.MockTransport(handler))
    source = "第一句。" + "甲" * 1_050 + "！最后一句。"
    result = await provider.synthesize(
        TtsRequest(
            text=source,
            model=settings.tts_model,
            voice=settings.tts_voice,
            speed=1.0,
            audio_format="wav",
            sample_rate=24_000,
            request_id="voice-request-split",
        )
    )
    assert len(texts) >= 2
    assert "".join(texts) == source
    assert result.duration_ms == len(texts) * 100
    with wave.open(io.BytesIO(result.audio), "rb") as stream:
        samples = stream.readframes(stream.getnframes())
    assert samples[:2] == b"\x01\x00"
    assert samples[-2:] == len(texts).to_bytes(2, "little", signed=True)


@pytest.mark.asyncio
async def test_dashscope_tts_rejects_empty_or_mislabeled_audio(tmp_path) -> None:
    settings, provider = _settings(
        tmp_path,
        httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                json={
                    "output": {
                        "audio": {"data": base64.b64encode(b"not-wave").decode("ascii")}
                    }
                },
            )
        ),
    )
    with pytest.raises(TtsProviderError) as captured:
        await provider.synthesize(
            TtsRequest(
                text="answer",
                model=settings.tts_model,
                voice=settings.tts_voice,
                speed=1.0,
                audio_format="wav",
                sample_rate=24_000,
                request_id="voice-request-invalid-audio",
            )
        )
    assert captured.value.code == "VOICE_TTS_INVALID_AUDIO"

    settings, provider = _settings(
        tmp_path,
        httpx.MockTransport(
            lambda request: httpx.Response(
                200,
                json={"output": {"audio": {"data": ""}}},
            )
        ),
    )
    with pytest.raises(TtsProviderError) as empty:
        await provider.synthesize(
            TtsRequest(
                text="answer",
                model=settings.tts_model,
                voice=settings.tts_voice,
                speed=1.0,
                audio_format="wav",
                sample_rate=24_000,
                request_id="voice-request-empty-audio",
            )
        )
    assert empty.value.code == "VOICE_TTS_EMPTY"


@pytest.mark.asyncio
async def test_xiaomi_mimo_tts_contract_and_audio_response(tmp_path) -> None:
    audio = _wav(milliseconds=120)
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["authorization"] = request.headers.get("Authorization")
        captured["payload"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "id": "mimo-tts-request-001",
                "choices": [
                    {
                        "message": {
                            "content": "",
                            "audio": {"data": base64.b64encode(audio).decode("ascii")},
                        }
                    }
                ],
            },
        )

    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        worker_lease_seconds=300,
        tts_provider="xiaomi_mimo",
        tts_endpoint="https://api.xiaomimimo.com/v1/chat/completions",
        mimo_api_key=SecretStr("mimo-test-key"),
        tts_model="mimo-v2.5-tts",
        tts_voice="mimo_default",
        tts_timeout_seconds=10,
    )
    provider = XiaomiMiMoTtsProvider(
        settings,
        transport=httpx.MockTransport(handler),
    )
    result = await provider.synthesize(
        TtsRequest(
            text="这是小米语音合成测试。",
            model=settings.tts_model,
            voice=settings.tts_voice,
            speed=1.0,
            audio_format="wav",
            sample_rate=24_000,
            request_id="voice-request-mimo-001",
        )
    )

    assert result.audio == audio
    assert result.provider == "xiaomi_mimo"
    assert result.request_id == "mimo-tts-request-001"
    assert captured["authorization"] == "Bearer mimo-test-key"
    payload = captured["payload"]
    assert payload["model"] == "mimo-v2.5-tts"
    assert payload["messages"][1] == {
        "role": "assistant",
        "content": "这是小米语音合成测试。",
    }
    assert payload["audio"] == {"format": "wav", "voice": "mimo_default"}


def test_xiaomi_mimo_tts_accepts_token_plan_cn_endpoint() -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        database_url="sqlite+aiosqlite:///:memory:",
        vector_dimensions=8,
        worker_lease_seconds=300,
        tts_provider="xiaomi_mimo",
        tts_endpoint="https://token-plan-cn.xiaomimimo.com/v1/chat/completions",
        mimo_api_key=SecretStr("mimo-token-plan-test-key"),
        tts_model="mimo-v2.5-tts",
        tts_voice="mimo_default",
        tts_timeout_seconds=10,
    )

    provider = XiaomiMiMoTtsProvider(settings)

    assert provider.endpoint == settings.tts_endpoint
