from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import re
import time
import wave
from collections.abc import Mapping
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.config import Settings
from app.tts.base import TtsProvider, TtsProviderError, TtsRequest, TtsResult

_SENTENCE_PART = re.compile(r".+?(?:[。！？!?；;]\s*|$)", re.DOTALL)
_SAFE_PROVIDER_REQUEST_ID = re.compile(r"^[A-Za-z0-9._:-]{1,255}$")
_MAX_TTS_CHARS_PER_REQUEST = 1_000
_BILLING_ERROR_MARKERS = frozenset(
    {
        "arrearage",
        "insufficient_balance",
        "balance_not_enough",
        "quota_exhausted",
    }
)


class DisabledTtsProvider(TtsProvider):
    provider = "disabled"

    async def synthesize(self, request: TtsRequest) -> TtsResult:
        del request
        raise TtsProviderError(
            code="VOICE_TTS_NOT_CONFIGURED",
            safe_message="The speech synthesis provider is not configured.",
            retryable=False,
        )


class TestTtsProvider(TtsProvider):
    """Deterministic provider restricted by Settings to automated tests."""

    provider = "test"

    def __init__(self, audio: bytes | None = None) -> None:
        self.audio = audio or _test_wav()
        self.calls = 0

    async def synthesize(self, request: TtsRequest) -> TtsResult:
        self.calls += 1
        return TtsResult(
            audio=self.audio,
            provider=self.provider,
            model=request.model,
            voice=request.voice,
            audio_format="wav",
            content_type="audio/wav",
            sha256=hashlib.sha256(self.audio).hexdigest(),
            request_id="test-request",
            duration_ms=_inspect_audio(self.audio, "wav")[1],
            first_byte_ms=1,
            total_duration_ms=1,
        )


def _test_wav() -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as stream:
        stream.setnchannels(1)
        stream.setsampwidth(2)
        stream.setframerate(16_000)
        stream.writeframes(b"\x01\x00" * 1_600)
    return output.getvalue()


def _split_text(text: str, *, limit: int = _MAX_TTS_CHARS_PER_REQUEST) -> list[str]:
    """Split long answers in sentence order without losing any non-space content."""

    stripped = text.strip()
    if not stripped:
        return []
    sentences = [item for item in _SENTENCE_PART.findall(stripped) if item]
    chunks: list[str] = []
    current = ""
    for sentence in sentences:
        while len(sentence) > limit:
            if current:
                chunks.append(current)
                current = ""
            chunks.append(sentence[:limit])
            sentence = sentence[limit:]
        candidate = f"{current}{sentence}"
        if len(candidate) <= limit:
            current = candidate
        else:
            chunks.append(current)
            current = sentence
    if current:
        chunks.append(current)
    return chunks


def _inspect_audio(content: bytes, audio_format: str) -> tuple[str, int | None]:
    """Reject empty/mislabeled audio before it can become a terminal file."""

    if not content:
        raise TtsProviderError(
            code="VOICE_TTS_EMPTY",
            safe_message="The speech synthesis provider returned empty audio.",
            retryable=False,
        )
    if audio_format == "wav":
        try:
            with wave.open(io.BytesIO(content), "rb") as stream:
                if stream.getnchannels() != 1 or stream.getnframes() <= 0:
                    raise wave.Error("unsupported WAV layout")
                duration_ms = round(
                    stream.getnframes() * 1_000 / stream.getframerate()
                )
        except (EOFError, wave.Error, ZeroDivisionError) as exc:
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_AUDIO",
                safe_message="The speech synthesis audio encoding was invalid.",
                retryable=False,
            ) from exc
        return "audio/wav", duration_ms
    if audio_format == "mp3":
        has_id3 = content.startswith(b"ID3")
        has_frame = len(content) >= 2 and content[0] == 0xFF and content[1] & 0xE0 == 0xE0
        if not (has_id3 or has_frame):
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_AUDIO",
                safe_message="The speech synthesis audio encoding was invalid.",
                retryable=False,
            )
        return "audio/mpeg", None
    raise TtsProviderError(
        code="VOICE_TTS_FORMAT_UNSUPPORTED",
        safe_message="The speech synthesis audio format is unsupported.",
        retryable=False,
    )


def _combine_audio(parts: list[bytes], audio_format: str) -> bytes:
    if len(parts) == 1:
        return parts[0]
    if audio_format == "mp3":
        # MPEG audio frames remain ordered when byte streams are concatenated.
        return b"".join(parts)
    if audio_format != "wav":
        raise TtsProviderError(
            code="VOICE_TTS_FORMAT_UNSUPPORTED",
            safe_message="The speech synthesis audio format is unsupported.",
            retryable=False,
        )
    output = io.BytesIO()
    parameters: tuple[int, int, int, str, str] | None = None
    frames: list[bytes] = []
    for part in parts:
        _inspect_audio(part, "wav")
        with wave.open(io.BytesIO(part), "rb") as stream:
            current = (
                stream.getnchannels(),
                stream.getsampwidth(),
                stream.getframerate(),
                stream.getcomptype(),
                stream.getcompname(),
            )
            if parameters is None:
                parameters = current
            elif current != parameters:
                raise TtsProviderError(
                    code="VOICE_TTS_INVALID_AUDIO",
                    safe_message="Synthesized audio chunks used incompatible encodings.",
                    retryable=False,
                )
            frames.append(stream.readframes(stream.getnframes()))
    assert parameters is not None
    with wave.open(output, "wb") as stream:
        stream.setnchannels(parameters[0])
        stream.setsampwidth(parameters[1])
        stream.setframerate(parameters[2])
        stream.setcomptype(parameters[3], parameters[4])
        for frame_data in frames:
            stream.writeframesraw(frame_data)
    return output.getvalue()


class DashScopeCosyVoiceProvider(TtsProvider):
    """Non-streaming HTTP adapter preserving the stream-ready provider boundary."""

    provider = "dashscope_cosyvoice"

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        api_key = settings.effective_tts_api_key
        if settings.tts_endpoint is None or api_key is None:
            raise ValueError("TTS_ENDPOINT and a TTS API key are required")
        parsed = urlparse(settings.tts_endpoint)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None:
            raise ValueError("TTS_ENDPOINT must be a safe HTTPS endpoint")
        self.endpoint = settings.tts_endpoint
        self.api_key = api_key.get_secret_value()
        self.timeout = settings.tts_timeout_seconds
        self.transport = transport

    @staticmethod
    def _identifier(value: Any) -> str | None:
        candidate = str(value).strip() if value else ""
        return candidate if _SAFE_PROVIDER_REQUEST_ID.fullmatch(candidate) else None

    @staticmethod
    def _is_billing_error(payload: object) -> bool:
        if not isinstance(payload, Mapping):
            return False
        raw_code = payload.get("code")
        if not isinstance(raw_code, str):
            error = payload.get("error")
            raw_code = error.get("code") if isinstance(error, Mapping) else None
        return isinstance(raw_code, str) and raw_code.strip().casefold() in _BILLING_ERROR_MARKERS

    async def synthesize(self, request: TtsRequest) -> TtsResult:
        started = time.monotonic()
        chunks = _split_text(request.text)
        if not chunks:
            raise TtsProviderError(
                code="VOICE_TTS_REQUEST_REJECTED",
                safe_message="The speech synthesis request did not contain text.",
                retryable=False,
            )
        audio_parts: list[bytes] = []
        provider_request_id: str | None = None
        first_byte_ms: int | None = None
        for index, text in enumerate(chunks):
            audio, request_id, elapsed = await self._synthesize_single(
                request,
                text=text,
                request_id=(
                    request.request_id
                    if len(chunks) == 1
                    else f"{request.request_id}-{index + 1}"
                ),
            )
            if first_byte_ms is None:
                first_byte_ms = elapsed
            provider_request_id = provider_request_id or request_id
            audio_parts.append(audio)
        audio_bytes = _combine_audio(audio_parts, request.audio_format)
        content_type, duration_ms = _inspect_audio(audio_bytes, request.audio_format)
        total_elapsed = max(0, round((time.monotonic() - started) * 1000))
        return TtsResult(
            audio=audio_bytes,
            provider=self.provider,
            model=request.model,
            voice=request.voice,
            audio_format=request.audio_format,
            content_type=content_type,
            sha256=hashlib.sha256(audio_bytes).hexdigest(),
            request_id=provider_request_id,
            duration_ms=duration_ms,
            first_byte_ms=first_byte_ms,
            total_duration_ms=total_elapsed,
        )

    async def _synthesize_single(
        self,
        request: TtsRequest,
        *,
        text: str,
        request_id: str,
    ) -> tuple[bytes, str | None, int]:
        started = time.monotonic()
        payload = {
            "model": request.model,
            "input": {
                "text": text,
                "voice": request.voice,
                "format": request.audio_format,
                "sample_rate": request.sample_rate,
                "rate": request.speed,
            },
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "X-Request-ID": request_id,
        }
        response: httpx.Response | None = None
        last_error: Exception | None = None
        for attempt in range(2):
            try:
                async with httpx.AsyncClient(
                    timeout=self.timeout,
                    transport=self.transport,
                ) as client:
                    response = await client.post(self.endpoint, headers=headers, json=payload)
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                last_error = exc
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
                raise TtsProviderError(
                    code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                    safe_message="The speech synthesis provider is temporarily unavailable.",
                    retryable=True,
                ) from exc
            if response.status_code == 429 or response.status_code >= 500:
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
            break
        if response is None:
            raise TtsProviderError(
                code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                safe_message="The speech synthesis provider is temporarily unavailable.",
                retryable=True,
            ) from last_error
        elapsed = max(0, round((time.monotonic() - started) * 1000))
        try:
            decoded = response.json()
        except ValueError:
            decoded = None
        request_id = self._identifier(
            decoded.get("request_id") if isinstance(decoded, Mapping) else None
        )
        if not response.is_success:
            retryable = response.status_code == 429 or response.status_code >= 500
            billing_error = self._is_billing_error(decoded)
            raise TtsProviderError(
                code=(
                    "VOICE_TTS_ACCOUNT_ARREARAGE"
                    if billing_error
                    else "VOICE_TTS_TEMPORARY_UNAVAILABLE"
                    if retryable
                    else "VOICE_TTS_REQUEST_REJECTED"
                ),
                safe_message=(
                    "TTS 服务账户余额不足或已欠费，请恢复服务后重试。"
                    if billing_error
                    else "The speech synthesis request failed."
                ),
                retryable=False if billing_error else retryable,
                request_id=request_id,
            )
        if not isinstance(decoded, Mapping):
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_RESPONSE",
                safe_message="The speech synthesis response was invalid.",
                retryable=False,
                request_id=request_id,
            )
        output = decoded.get("output")
        audio = output.get("audio") if isinstance(output, Mapping) else None
        if not isinstance(audio, Mapping):
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_RESPONSE",
                safe_message="The speech synthesis response did not contain audio.",
                retryable=False,
                request_id=request_id,
            )
        raw_data = audio.get("data")
        if isinstance(raw_data, str):
            try:
                audio_bytes = base64.b64decode(raw_data, validate=True)
            except ValueError as exc:
                raise TtsProviderError(
                    code="VOICE_TTS_INVALID_RESPONSE",
                    safe_message="The speech synthesis audio payload was invalid.",
                    retryable=False,
                    request_id=request_id,
                ) from exc
        else:
            result_url = audio.get("url")
            if not isinstance(result_url, str):
                raise TtsProviderError(
                    code="VOICE_TTS_INVALID_RESPONSE",
                    safe_message="The speech synthesis response did not contain audio.",
                    retryable=False,
                    request_id=request_id,
                )
            parsed = urlparse(result_url)
            if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None:
                raise TtsProviderError(
                    code="VOICE_TTS_INVALID_RESPONSE",
                    safe_message="The speech synthesis download reference was invalid.",
                    retryable=False,
                    request_id=request_id,
                )
            download: httpx.Response | None = None
            last_download_error: Exception | None = None
            for attempt in range(2):
                try:
                    async with httpx.AsyncClient(
                        timeout=self.timeout,
                        transport=self.transport,
                    ) as client:
                        download = await client.get(result_url, follow_redirects=False)
                except (httpx.TimeoutException, httpx.NetworkError) as exc:
                    last_download_error = exc
                    if attempt == 0:
                        await asyncio.sleep(0.25)
                        continue
                    raise TtsProviderError(
                        code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                        safe_message="The synthesized audio could not be downloaded.",
                        retryable=True,
                        request_id=request_id,
                    ) from exc
                else:
                    if download.status_code == 429 or download.status_code >= 500:
                        if attempt == 0:
                            await asyncio.sleep(0.25)
                            continue
                break
            if download is None:
                raise TtsProviderError(
                    code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                    safe_message="The synthesized audio could not be downloaded.",
                    retryable=True,
                    request_id=request_id,
                ) from last_download_error
            if not download.is_success:
                retryable_download = bool(
                    download is not None
                    and (download.status_code == 429 or download.status_code >= 500)
                )
                raise TtsProviderError(
                    code=(
                        "VOICE_TTS_TEMPORARY_UNAVAILABLE"
                        if retryable_download
                        else "VOICE_TTS_REQUEST_REJECTED"
                    ),
                    safe_message="The synthesized audio could not be downloaded.",
                    retryable=retryable_download,
                    request_id=request_id,
                )
            audio_bytes = download.content
        _inspect_audio(audio_bytes, request.audio_format)
        return audio_bytes, request_id, elapsed


class _LegacyXiaomiMiMoTtsProvider(DashScopeCosyVoiceProvider):
    """Xiaomi MiMo-V2.5-TTS adapter using its chat-compatible audio response."""

    provider = "xiaomi_mimo"

    @staticmethod
    def _style_instruction(speed: float) -> str:
        if speed < 0.9:
            pace = "语速稍慢"
        elif speed > 1.1:
            pace = "语速稍快"
        else:
            pace = "语速自然"
        return f"请用清晰、自然、专业的普通话播报，{pace}，语气亲切且克制。"
class MimoTtsProvider(TtsProvider):
    """MiMo-V2.5-TTS adapter using the official OpenAI-compatible endpoint."""

    provider = "mimo_tts"
    # MiMo offers both the public API and the China Token Plan endpoint. Do
    # not accept arbitrary hosts because answer audio is written locally.
    _official_hosts = frozenset(
        {
            "api.xiaomimimo.com",
            "token-plan-cn.xiaomimimo.com",
        }
    )

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        api_key = settings.effective_tts_api_key
        if settings.tts_endpoint is None or api_key is None:
            raise ValueError("MiMo TTS requires TTS_ENDPOINT and a TTS API key")
        parsed = urlparse(settings.tts_endpoint)
        if (
            parsed.scheme != "https"
            or parsed.hostname not in self._official_hosts
            or parsed.username is not None
        ):
            raise ValueError("MiMo TTS endpoint must use the official HTTPS host")
        self.endpoint = settings.tts_endpoint
        self.api_key = api_key.get_secret_value()
        self.timeout = settings.tts_timeout_seconds
        self.transport = transport

    @staticmethod
    def _response_identifier(
        response: httpx.Response,
        payload: Mapping[str, Any] | None,
    ) -> str | None:
        value = payload.get("id") if isinstance(payload, Mapping) else None
        candidate = str(value).strip() if value else ""
        if _SAFE_PROVIDER_REQUEST_ID.fullmatch(candidate):
            return candidate
        for header in ("x-request-id", "request-id"):
            candidate = str(response.headers.get(header) or "").strip()
            if _SAFE_PROVIDER_REQUEST_ID.fullmatch(candidate):
                return candidate
        return None

    @staticmethod
    def _audio_data(payload: Mapping[str, Any]) -> str | None:
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices:
            return None
        first = choices[0]
        message = first.get("message") if isinstance(first, Mapping) else None
        audio = message.get("audio") if isinstance(message, Mapping) else None
        data = audio.get("data") if isinstance(audio, Mapping) else None
        return data if isinstance(data, str) and data else None

    def _messages(self, request: TtsRequest, text: str) -> list[dict[str, str]]:
        del request
        return [{"role": "assistant", "content": text}]

    def _headers(self, request_id: str) -> dict[str, str]:
        return {
            "api-key": self.api_key,
            "Content-Type": "application/json",
            "X-Request-ID": request_id,
        }

    async def synthesize(self, request: TtsRequest) -> TtsResult:
        chunks = _split_text(request.text)
        if not chunks:
            raise TtsProviderError(
                code="VOICE_TTS_REQUEST_REJECTED",
                safe_message="The speech synthesis request did not contain text.",
                retryable=False,
            )
        started = time.monotonic()
        audio_parts: list[bytes] = []
        provider_request_id: str | None = None
        first_byte_ms: int | None = None
        for index, text in enumerate(chunks):
            audio, request_id, elapsed = await self._synthesize_single(
                request,
                text=text,
                request_id=(
                    request.request_id
                    if len(chunks) == 1
                    else f"{request.request_id}-{index + 1}"
                ),
            )
            audio_parts.append(audio)
            provider_request_id = provider_request_id or request_id
            first_byte_ms = elapsed if first_byte_ms is None else first_byte_ms
        combined = _combine_audio(audio_parts, request.audio_format)
        content_type, duration_ms = _inspect_audio(combined, request.audio_format)
        return TtsResult(
            audio=combined,
            provider=self.provider,
            model=request.model,
            voice=request.voice,
            audio_format=request.audio_format,
            content_type=content_type,
            sha256=hashlib.sha256(combined).hexdigest(),
            request_id=provider_request_id,
            duration_ms=duration_ms,
            first_byte_ms=first_byte_ms,
            total_duration_ms=max(0, round((time.monotonic() - started) * 1_000)),
        )

    async def _synthesize_single(
        self,
        request: TtsRequest,
        *,
        text: str,
        request_id: str,
    ) -> tuple[bytes, str | None, int]:
        started = time.monotonic()
        payload = {
            "model": request.model,
            "messages": self._messages(request, text),
            "audio": {"format": request.audio_format, "voice": request.voice},
        }
        headers = self._headers(request_id)
        response: httpx.Response | None = None
        last_error: Exception | None = None
        for attempt in range(2):
            try:
                async with httpx.AsyncClient(
                    timeout=self.timeout,
                    transport=self.transport,
                    follow_redirects=False,
                ) as client:
                    response = await client.post(self.endpoint, headers=headers, json=payload)
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                last_error = exc
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
                raise TtsProviderError(
                    code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                    safe_message="The speech synthesis provider is temporarily unavailable.",
                    retryable=True,
                ) from exc
            if response.status_code == 429 or response.status_code >= 500:
                if attempt == 0:
                    await asyncio.sleep(0.25)
                    continue
            break
        if response is None:
            raise TtsProviderError(
                code="VOICE_TTS_TEMPORARY_UNAVAILABLE",
                safe_message="The speech synthesis provider is temporarily unavailable.",
                retryable=True,
            ) from last_error
        elapsed = max(0, round((time.monotonic() - started) * 1_000))
        try:
            decoded = response.json()
        except ValueError:
            decoded = None
        body = decoded if isinstance(decoded, Mapping) else None
        provider_request_id = self._response_identifier(response, body)
        if not response.is_success:
            retryable = response.status_code == 429 or response.status_code >= 500
            raise TtsProviderError(
                code=(
                    "VOICE_TTS_TEMPORARY_UNAVAILABLE"
                    if retryable
                    else "VOICE_TTS_REQUEST_REJECTED"
                ),
                safe_message=(
                    "The speech synthesis provider is temporarily unavailable."
                    if retryable
                    else "The speech synthesis request failed."
                ),
                retryable=retryable,
                request_id=provider_request_id,
            )
        if body is None:
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_RESPONSE",
                safe_message="The speech synthesis response was invalid.",
                retryable=False,
                request_id=provider_request_id,
            )
        encoded_audio = self._audio_data(body)
        if encoded_audio is None:
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_RESPONSE",
                safe_message="The speech synthesis response did not contain audio.",
                retryable=False,
                request_id=provider_request_id,
            )
        if encoded_audio.startswith("data:"):
            marker = ";base64,"
            if marker not in encoded_audio:
                raise TtsProviderError(
                    code="VOICE_TTS_INVALID_RESPONSE",
                    safe_message="The speech synthesis audio payload was invalid.",
                    retryable=False,
                    request_id=provider_request_id,
                )
            encoded_audio = encoded_audio.split(marker, 1)[1]
        try:
            audio = base64.b64decode(encoded_audio, validate=True)
        except ValueError as exc:
            raise TtsProviderError(
                code="VOICE_TTS_INVALID_RESPONSE",
                safe_message="The speech synthesis audio payload was invalid.",
                retryable=False,
                request_id=provider_request_id,
            ) from exc
        _inspect_audio(audio, request.audio_format)
        return audio, provider_request_id, elapsed


class XiaomiMiMoTtsProvider(MimoTtsProvider):
    """Compatibility adapter for the established ``xiaomi_mimo`` setting."""

    provider = "xiaomi_mimo"

    def _messages(self, request: TtsRequest, text: str) -> list[dict[str, str]]:
        if request.speed < 0.9:
            pace = "语速稍慢"
        elif request.speed > 1.1:
            pace = "语速稍快"
        else:
            pace = "语速自然"
        return [
            {
                "role": "user",
                "content": f"请用清晰、自然、专业的普通话播报，{pace}，语气亲切且克制。",
            },
            {"role": "assistant", "content": text},
        ]

    def _headers(self, request_id: str) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "X-Request-ID": request_id,
        }


def build_tts_provider(settings: Settings) -> TtsProvider:
    if settings.tts_provider == "test":
        return TestTtsProvider()
    if settings.tts_provider == "dashscope_cosyvoice":
        return DashScopeCosyVoiceProvider(settings)
    if settings.tts_provider == "xiaomi_mimo":
        return XiaomiMiMoTtsProvider(settings)
    if settings.tts_provider == "mimo_tts":
        return MimoTtsProvider(settings)
    return DisabledTtsProvider()
