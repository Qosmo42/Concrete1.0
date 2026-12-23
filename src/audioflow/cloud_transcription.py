"""Fast Cloud transcription adapters (official Groq & Google GenAI SDKs) and concurrent Sherpa diarization."""

from __future__ import annotations

import base64
import importlib.util
import io
import json
import os
import re
import ssl
import subprocess
import tempfile
import time
import wave
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from faster_whisper.vad import VadOptions, get_speech_timestamps

from audioflow.config import AppConfig, CloudTranscriptionConfig
from audioflow.transcriber import TranscriptSegment, load_audio_16k_mono
from audioflow.upstream_pipeline import UpstreamWhisperXSherpaBackend, format_speaker_label

_SR = 16000


class QuotaExhaustedError(RuntimeError):
    """Raised when a free-tier quota limit is reached (fail-closed)."""


class CloudNotAuthorizedError(RuntimeError):
    """Raised when cloud transcription is disabled, unauthorized, or missing credentials."""


@dataclass(frozen=True, slots=True)
class CloudProviderSpec:
    """Metadata describing an optional zero-cost cloud STT provider."""

    provider_id: str
    display_name: str
    family: str  # "groq" | "gemini"
    default_model: str
    default_env_vars: tuple[str, ...]
    endpoint: str
    max_file_mb: float
    min_billed_seconds: float
    supports_live: bool = True
    supports_word_timestamps: bool = True
    supports_native_diarization: bool = False
    fallback_model: str | None = None


CLOUD_PROVIDER_CATALOG: dict[str, CloudProviderSpec] = {
    "groq_whisper_v3_turbo": CloudProviderSpec(
        provider_id="groq_whisper_v3_turbo",
        display_name="Groq Whisper Large v3 Turbo",
        family="groq",
        default_model="whisper-large-v3-turbo",
        default_env_vars=("GROQ_API_KEY",),
        endpoint="https://api.groq.com/openai/v1/audio/transcriptions",
        max_file_mb=24.0,
        min_billed_seconds=10.0,
        supports_live=True,
        supports_word_timestamps=True,
        supports_native_diarization=False,
    ),
    "groq_whisper_v3": CloudProviderSpec(
        provider_id="groq_whisper_v3",
        display_name="Groq Whisper Large v3",
        family="groq",
        default_model="whisper-large-v3",
        default_env_vars=("GROQ_API_KEY",),
        endpoint="https://api.groq.com/openai/v1/audio/transcriptions",
        max_file_mb=24.0,
        min_billed_seconds=10.0,
        supports_live=True,
        supports_word_timestamps=True,
        supports_native_diarization=False,
    ),
    "gemini_transcribe": CloudProviderSpec(
        provider_id="gemini_transcribe",
        display_name="Gemini Transcribe",
        family="gemini",
        default_model="gemini-transcribe-1",
        fallback_model="gemini-2.5-flash",
        default_env_vars=("GEMINI_API_KEY", "GOOGLE_API_KEY"),
        endpoint="https://generativelanguage.googleapis.com/v1beta",
        max_file_mb=24.0,
        min_billed_seconds=1.0,
        supports_live=True,
        supports_word_timestamps=True,
        supports_native_diarization=True,
    ),
    # Backward-compatible v0.3/v0.4 aliases
    "groq_free": CloudProviderSpec(
        provider_id="groq_free",
        display_name="Groq Whisper Large v3 Turbo",
        family="groq",
        default_model="whisper-large-v3-turbo",
        default_env_vars=("GROQ_API_KEY",),
        endpoint="https://api.groq.com/openai/v1/audio/transcriptions",
        max_file_mb=24.0,
        min_billed_seconds=10.0,
        supports_live=True,
        supports_word_timestamps=True,
        supports_native_diarization=False,
    ),
    "gemini_free": CloudProviderSpec(
        provider_id="gemini_free",
        display_name="Gemini Flash (Legacy Free Alias)",
        family="gemini",
        default_model="gemini-2.5-flash",
        fallback_model="gemini-2.5-flash",
        default_env_vars=("GEMINI_API_KEY", "GOOGLE_API_KEY"),
        endpoint="https://generativelanguage.googleapis.com/v1beta/models",
        max_file_mb=18.0,
        min_billed_seconds=1.0,
        supports_live=True,
        supports_word_timestamps=False,
        supports_native_diarization=False,
    ),
}

SELECTABLE_CLOUD_PROVIDERS: tuple[str, ...] = (
    "groq_whisper_v3_turbo",
    "groq_whisper_v3",
    "gemini_transcribe",
)


def sdk_available(family: str) -> bool:
    """Return True if the official SDK package for the given provider family is importable."""
    if family == "groq":
        return importlib.util.find_spec("groq") is not None
    if family == "gemini":
        return importlib.util.find_spec("google.genai") is not None
    return False


def resolve_api_key(c_cfg: CloudTranscriptionConfig, provider_id: str | None = None) -> tuple[str, str]:
    """Resolve (env_var_name, api_key) without falling back to unauthorized token sources."""
    pid = provider_id or c_cfg.provider
    explicit_var = c_cfg.api_key_env_var.strip()
    if explicit_var:
        return (explicit_var, os.environ.get(explicit_var, "").strip())

    spec = CLOUD_PROVIDER_CATALOG.get(pid)
    if spec is None:
        return ("", "")

    for candidate_var in spec.default_env_vars:
        val = os.environ.get(candidate_var, "").strip()
        if val:
            return (candidate_var, val)
    return (spec.default_env_vars[0], "")


def resolve_model_name(c_cfg: CloudTranscriptionConfig, provider_id: str | None = None) -> str:
    """Return the configured model name for a cloud provider ID."""
    pid = provider_id or c_cfg.provider
    if pid == "groq_whisper_v3":
        return c_cfg.groq_large_model or "whisper-large-v3"
    if pid in {"groq_whisper_v3_turbo", "groq_free"}:
        return c_cfg.groq_model or "whisper-large-v3-turbo"
    if pid == "gemini_transcribe":
        return c_cfg.gemini_transcribe_model or "gemini-transcribe-1"
    if pid == "gemini_free":
        return c_cfg.gemini_model or "gemini-2.5-flash"
    spec = CLOUD_PROVIDER_CATALOG.get(pid)
    return spec.default_model if spec is not None else ""


def build_ssl_context() -> ssl.SSLContext:
    """Return an SSLContext preferring the operating system trust store."""
    try:
        import truststore

        return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    except Exception:
        return ssl.create_default_context()


def encode_wav_bytes_16k(audio_16k: np.ndarray) -> bytes:
    """Encode 16 kHz mono float32 audio as PCM-16 WAV bytes in memory."""
    clipped = np.clip(audio_16k, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(_SR)
        wf.writeframes(pcm16.tobytes())
    return buf.getvalue()


def encode_audio_bytes_16k(audio_16k: np.ndarray, fmt: str = "flac") -> tuple[bytes, str, str]:
    """Encode 16 kHz mono float32 audio as FLAC or WAV bytes -> (bytes, filename, mime_type)."""
    fmt_clean = fmt.strip().lower()
    if fmt_clean == "wav":
        return (encode_wav_bytes_16k(audio_16k), "audio.wav", "audio/wav")

    clipped = np.clip(audio_16k, -1.0, 1.0)
    pcm16 = (clipped * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    sf.write(buf, pcm16, _SR, format="FLAC", subtype="PCM_16")
    return (buf.getvalue(), "audio.flac", "audio/flac")


def _bisect_until_under_limit(
    start_sec: float,
    end_sec: float,
    chunk_arr: np.ndarray,
    max_bytes: int,
    encode_format: str,
) -> list[tuple[float, float, np.ndarray]]:
    if chunk_arr.size == 0:
        return []
    encoded, _, _ = encode_audio_bytes_16k(chunk_arr, fmt=encode_format)
    if len(encoded) <= max_bytes or chunk_arr.size <= _SR * 5:
        return [(round(start_sec, 3), round(end_sec, 3), chunk_arr)]

    mid_idx = chunk_arr.size // 2
    mid_sec = start_sec + (mid_idx / float(_SR))
    left = _bisect_until_under_limit(start_sec, mid_sec, chunk_arr[:mid_idx], max_bytes, encode_format)
    right = _bisect_until_under_limit(mid_sec, end_sec, chunk_arr[mid_idx:], max_bytes, encode_format)
    return [*left, *right]


def split_audio_for_cloud(
    audio_16k: np.ndarray,
    max_chunk_sec: float = 600.0,
    overlap_sec: float = 2.0,
    max_file_mb: float = 24.0,
    encode_format: str = "flac",
    vad_threshold: float = 0.4,
    min_silence_ms: int = 400,
) -> list[tuple[float, float, np.ndarray]]:
    """Split 16 kHz mono audio on speech-aware silence boundaries within cloud limits."""
    if audio_16k.size == 0:
        return []

    duration = audio_16k.size / float(_SR)
    max_bytes = int(max_file_mb * 1024 * 1024)
    if duration <= max_chunk_sec:
        encoded, _, _ = encode_audio_bytes_16k(audio_16k, fmt=encode_format)
        if len(encoded) <= max_bytes:
            return [(0.0, round(duration, 3), audio_16k)]

    max_samples = max(_SR * 10, int(round(max_chunk_sec * _SR)))
    overlap_samples = min(max(0, int(round(overlap_sec * _SR))), max_samples // 4)

    # Compute candidate silence cut points from Silero VAD
    cut_candidates: list[int] = []
    try:
        speech = get_speech_timestamps(
            audio_16k,
            VadOptions(threshold=min(vad_threshold, 0.45), min_silence_duration_ms=min_silence_ms),
            sampling_rate=_SR,
        )
        for idx in range(len(speech) - 1):
            gap_mid = (int(speech[idx]["end"]) + int(speech[idx + 1]["start"])) // 2
            cut_candidates.append(gap_mid)
        if speech:
            tail_cut = min(audio_16k.size, int(speech[-1]["end"]) + int(0.15 * _SR))
            cut_candidates.append(tail_cut)
    except Exception:
        cut_candidates = []

    chunks: list[tuple[float, float, np.ndarray]] = []
    cursor = 0
    total = audio_16k.size
    while cursor < total:
        target_end = min(total, cursor + max_samples)
        if target_end < total:
            # Prefer a silence midpoint inside [cursor + 60% max_samples, target_end]
            min_cut = cursor + int(max_samples * 0.6)
            valid = [c for c in cut_candidates if min_cut <= c <= target_end]
            end_idx = valid[-1] if valid else target_end
        else:
            end_idx = total

        if end_idx <= cursor:
            end_idx = target_end

        s_sec = cursor / float(_SR)
        e_sec = end_idx / float(_SR)
        sub_arr = np.ascontiguousarray(audio_16k[cursor:end_idx], dtype=np.float32)
        chunks.extend(_bisect_until_under_limit(s_sec, e_sec, sub_arr, max_bytes, encode_format))

        if end_idx >= total:
            break
        next_cursor = max(cursor + _SR, end_idx - overlap_samples)
        cursor = next_cursor

    return chunks


def _attr_or_key(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _parse_offset_seconds(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val)
    raw = str(val).strip()
    if not raw:
        return default
    if raw.endswith("s"):
        raw = raw[:-1]
    try:
        return float(raw)
    except ValueError:
        pass
    # Handle MM:SS or HH:MM:SS
    parts = raw.split(":")
    try:
        nums = [float(p) for p in parts]
        if len(nums) == 2:
            return nums[0] * 60.0 + nums[1]
        if len(nums) == 3:
            return nums[0] * 3600.0 + nums[1] * 60.0 + nums[2]
    except ValueError:
        pass
    return default


def _is_quota_exception(exc: Exception) -> bool:
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status_code in (402, 429):
        return True
    msg = str(exc).upper()
    return any(tok in msg for tok in ("429", "402", "RATE_LIMIT", "RATE LIMIT", "RESOURCE_EXHAUSTED", "QUOTA"))


def _is_model_unavailable_exception(exc: Exception) -> bool:
    status_code = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    if status_code == 404:
        return True
    msg = str(exc).upper()
    return any(tok in msg for tok in ("404", "NOT_FOUND", "NOT FOUND", "IS NOT SUPPORTED", "UNKNOWN MODEL"))


def transcribe_chunk_groq_sdk(
    audio_bytes: bytes,
    filename: str,
    mime_type: str,
    api_key: str,
    model_name: str,
    source_label: str,
    language: str | None = None,
    time_offset: float = 0.0,
    duration: float = 0.0,
    client_factory: Callable[[str], Any] | None = None,
) -> tuple[list[TranscriptSegment], list[dict[str, Any]], str]:
    """Transcribe a single audio chunk using the official Groq Python SDK."""
    if client_factory is not None:
        client = client_factory(api_key)
    else:
        import groq
        import httpx

        http_client = httpx.Client(verify=build_ssl_context(), timeout=120.0)
        client = groq.Groq(api_key=api_key, http_client=http_client)

    kwargs: dict[str, Any] = {
        "file": (filename, audio_bytes, mime_type),
        "model": model_name,
        "response_format": "verbose_json",
        "timestamp_granularities": ["word", "segment"],
        "temperature": 0.0,
    }
    if language and language.lower() != "auto":
        kwargs["language"] = language

    try:
        resp = client.audio.transcriptions.create(**kwargs)
    except Exception as exc:
        if _is_quota_exception(exc):
            raise QuotaExhaustedError(f"Groq free tier rate/quota limit reached: {exc}") from exc
        raise RuntimeError(f"Groq SDK transcription failed ({model_name}): {exc}") from exc

    detected_lang = str(_attr_or_key(resp, "language") or language or "unknown")
    raw_words = _attr_or_key(resp, "words") or []
    words: list[dict[str, Any]] = []
    for w in raw_words:
        tok = str(_attr_or_key(w, "word", "") or _attr_or_key(w, "text", "")).strip()
        if not tok:
            continue
        w_s = round(time_offset + float(_attr_or_key(w, "start", 0.0) or 0.0), 3)
        w_e = round(time_offset + float(_attr_or_key(w, "end", w_s - time_offset) or 0.0), 3)
        if w_e < w_s:
            w_e = w_s
        words.append({"word": tok, "start": w_s, "end": w_e})

    segs: list[TranscriptSegment] = []
    raw_segs = _attr_or_key(resp, "segments") or []
    if raw_segs:
        for item in raw_segs:
            txt = str(_attr_or_key(item, "text", "")).strip()
            if not txt:
                continue
            s_t = round(time_offset + float(_attr_or_key(item, "start", 0.0) or 0.0), 3)
            e_t = round(time_offset + float(_attr_or_key(item, "end", duration) or duration), 3)
            if e_t <= s_t:
                e_t = round(s_t + 0.1, 3)
            segs.append(
                TranscriptSegment(
                    start=s_t,
                    end=e_t,
                    source=source_label,
                    text=txt,
                    language=detected_lang,
                )
            )
    else:
        txt = str(_attr_or_key(resp, "text", "")).strip()
        if txt:
            segs.append(
                TranscriptSegment(
                    start=round(time_offset, 3),
                    end=round(time_offset + max(0.1, duration), 3),
                    source=source_label,
                    text=txt,
                    language=detected_lang,
                )
            )
    return (segs, words, detected_lang)


def _language_hint_to_bcp47(language: str | None) -> list[str] | None:
    if not language or language.lower() == "auto":
        return None
    mapping = {
        "it": "it-IT",
        "en": "en-US",
        "fr": "fr-FR",
        "de": "de-DE",
        "es": "es-ES",
        "pt": "pt-PT",
    }
    low = language.strip().lower()
    if "-" in low:
        return [language]
    return [mapping.get(low, language)]


def _extract_gemini_interactions_output(
    response: Any,
    source_label: str,
    detected_lang: str,
    time_offset: float,
    duration: float,
) -> tuple[list[TranscriptSegment], list[dict[str, Any]]]:
    words: list[dict[str, Any]] = []
    steps = _attr_or_key(response, "steps") or _attr_or_key(response, "outputs") or []
    for step in steps:
        contents = _attr_or_key(step, "content") or [_attr_or_key(step, "parts")] or []
        if not isinstance(contents, list):
            contents = [contents]
        for content in contents:
            if content is None:
                continue
            annotations = _attr_or_key(content, "annotations") or []
            for ann in annotations:
                ann_type = _attr_or_key(ann, "type")
                if ann_type in (None, "word_info", "word"):
                    tok = str(_attr_or_key(ann, "text", "") or _attr_or_key(ann, "word", "")).strip()
                    if not tok:
                        continue
                    s_off = _parse_offset_seconds(_attr_or_key(ann, "start_offset", _attr_or_key(ann, "start", 0.0)))
                    e_off = _parse_offset_seconds(
                        _attr_or_key(ann, "end_offset", _attr_or_key(ann, "end", s_off)),
                        default=s_off,
                    )
                    item: dict[str, Any] = {
                        "word": tok,
                        "start": round(time_offset + s_off, 3),
                        "end": round(time_offset + max(s_off, e_off), 3),
                    }
                    spk = _attr_or_key(ann, "speaker_label") or _attr_or_key(ann, "speaker")
                    if spk:
                        item["speaker"] = str(spk)
                    words.append(item)

    output_text = str(_attr_or_key(response, "output_text", "") or _attr_or_key(response, "text", "")).strip()
    segs: list[TranscriptSegment] = []
    if words:
        # Group into readable sentence-like segments when no explicit segment array exists
        cur_words: list[dict[str, Any]] = []
        for w in words:
            if cur_words and (w["start"] - cur_words[-1]["end"] > 1.5 or len(cur_words) >= 24):
                segs.append(
                    TranscriptSegment(
                        start=cur_words[0]["start"],
                        end=max(cur_words[0]["start"] + 0.05, cur_words[-1]["end"]),
                        source=source_label,
                        text=" ".join(x["word"] for x in cur_words),
                        language=detected_lang,
                    )
                )
                cur_words = [w]
            else:
                cur_words.append(w)
        if cur_words:
            segs.append(
                TranscriptSegment(
                    start=cur_words[0]["start"],
                    end=max(cur_words[0]["start"] + 0.05, cur_words[-1]["end"]),
                    source=source_label,
                    text=" ".join(x["word"] for x in cur_words),
                    language=detected_lang,
                )
            )
    elif output_text:
        segs.append(
            TranscriptSegment(
                start=round(time_offset, 3),
                end=round(time_offset + max(0.1, duration), 3),
                source=source_label,
                text=output_text,
                language=detected_lang,
            )
        )
    return (segs, words)


def transcribe_chunk_gemini_sdk(
    audio_bytes: bytes,
    filename: str,
    mime_type: str,
    api_key: str,
    model_name: str,
    fallback_model: str | None,
    source_label: str,
    language: str | None = None,
    time_offset: float = 0.0,
    duration: float = 0.0,
    use_native_diarization: bool = False,
    client_factory: Callable[[str], Any] | None = None,
) -> tuple[list[TranscriptSegment], list[dict[str, Any]], str, dict[str, Any]]:
    """Transcribe a single audio chunk via official Google GenAI SDK (`gemini-transcribe-1` or fallback)."""
    if client_factory is not None:
        client = client_factory(api_key)
    else:
        from google import genai

        client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})

    detected_lang = language if (language and language.lower() != "auto") else "auto"
    extra_meta: dict[str, Any] = {"model_used": model_name}

    # Try official Gemini Transcribe Interactions API when configured for gemini-transcribe-*
    if "transcribe" in model_name and hasattr(client, "interactions") and hasattr(client, "files"):
        suffix = Path(filename).suffix or ".flac"
        uploaded_file: Any | None = None
        try:
            with tempfile.NamedTemporaryFile(prefix="af_gemini_", suffix=suffix, delete=False) as tmp:
                tmp.write(audio_bytes)
                tmp_path = Path(tmp.name)
            try:
                uploaded_file = client.files.upload(file=str(tmp_path), config={"mime_type": mime_type})
                mode_cfg: dict[str, Any] = {
                    "type": "verbatim",
                    "timestamp_granularities": ["word"],
                }
                if use_native_diarization and duration <= 900.0:
                    mode_cfg["diarization_mode"] = "speaker"

                tx_cfg: dict[str, Any] = {"mode": mode_cfg}
                bcp47 = _language_hint_to_bcp47(language)
                if bcp47:
                    tx_cfg["language_codes"] = bcp47

                response = client.interactions.create(
                    model=model_name,
                    input=[
                        {
                            "type": "audio",
                            "uri": _attr_or_key(uploaded_file, "uri"),
                            "mime_type": _attr_or_key(uploaded_file, "mime_type", mime_type) or mime_type,
                        }
                    ],
                    generation_config={"transcription_config": tx_cfg},
                )
                segs, words = _extract_gemini_interactions_output(
                    response,
                    source_label=source_label,
                    detected_lang=detected_lang,
                    time_offset=time_offset,
                    duration=duration,
                )
                return (segs, words, detected_lang, extra_meta)
            finally:
                try:
                    tmp_path.unlink(missing_ok=True)
                except OSError:
                    pass
                if uploaded_file is not None:
                    file_name = _attr_or_key(uploaded_file, "name")
                    if file_name:
                        try:
                            client.files.delete(name=file_name)
                        except Exception:
                            pass
        except Exception as exc:
            if _is_quota_exception(exc):
                raise QuotaExhaustedError(f"Gemini free tier rate/quota limit reached: {exc}") from exc
            if not (fallback_model and (_is_model_unavailable_exception(exc) or isinstance(exc, AttributeError))):
                raise RuntimeError(f"Gemini Transcribe SDK failed ({model_name}): {exc}") from exc
            extra_meta["gemini_fallback_from"] = model_name
            extra_meta["gemini_fallback_reason"] = str(exc)[:200]
            model_name = fallback_model
            extra_meta["model_used"] = model_name

    # Multimodal fallback (e.g. gemini-2.5-flash) using official SDK generate_content
    prompt = (
        "Transcribe the spoken speech verbatim in its original language. "
        "Output ONLY a JSON array of objects with keys start (seconds float), end (seconds float), and text."
    )
    if language and language.lower() != "auto":
        prompt += f" Primary language hint: {language}."

    try:
        from google.genai import types as genai_types

        contents = [
            prompt,
            genai_types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
        ]
    except Exception:
        contents = [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime_type, "data": base64.b64encode(audio_bytes).decode("ascii")}},
                ]
            }
        ]

    try:
        gen_resp = client.models.generate_content(model=model_name, contents=contents)
    except Exception as exc:
        if _is_quota_exception(exc):
            raise QuotaExhaustedError(f"Gemini free tier rate/quota limit reached: {exc}") from exc
        raise RuntimeError(f"Gemini SDK transcription failed ({model_name}): {exc}") from exc

    raw_text = str(_attr_or_key(gen_resp, "text", "") or "").strip()
    segs = _parse_gemini_text_or_json_segments(raw_text, source_label, detected_lang, time_offset, duration)
    return (segs, [], detected_lang, extra_meta)


def _parse_gemini_text_or_json_segments(
    raw_text: str,
    source_label: str,
    detected_lang: str,
    time_offset: float,
    duration: float,
) -> list[TranscriptSegment]:
    if not raw_text:
        return []
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(.*?)```", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        cleaned = fence_match.group(1).strip()

    if cleaned.startswith("["):
        try:
            items = json.loads(cleaned)
            if isinstance(items, list):
                out: list[TranscriptSegment] = []
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    txt = str(item.get("text", "")).strip()
                    if not txt:
                        continue
                    s_t = round(time_offset + _parse_offset_seconds(item.get("start"), 0.0), 3)
                    e_t = round(time_offset + _parse_offset_seconds(item.get("end"), duration), 3)
                    if e_t <= s_t:
                        e_t = round(s_t + 0.1, 3)
                    out.append(
                        TranscriptSegment(
                            start=s_t,
                            end=e_t,
                            source=source_label,
                            text=txt,
                            language=detected_lang,
                        )
                    )
                if out:
                    return out
        except (json.JSONDecodeError, TypeError, ValueError):
            pass

    return [
        TranscriptSegment(
            start=round(time_offset, 3),
            end=round(time_offset + max(0.1, duration), 3),
            source=source_label,
            text=raw_text,
            language=detected_lang,
        )
    ]


def run_local_sherpa_diarization(
    audio_path: Path,
    config: AppConfig,
    runner_fn: Callable[[list[str], dict[str, str]], None] | None = None,
) -> tuple[list[dict[str, Any]], float]:
    """Run local ungated sherpa-onnx OfflineSpeakerDiarization on a single audio file."""
    if not audio_path.is_file():
        return ([], 0.0)

    backend = UpstreamWhisperXSherpaBackend(config)
    paths = backend.resolve_paths()
    required = [
        paths["sherpa_python"],
        paths["segmentation_model"],
        paths["embedding_model"],
        paths["sherpa_script"],
    ]
    if runner_fn is None and not all(p.is_file() for p in required):
        return ([], 0.0)

    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="af_cloud_diar_") as tmp:
        tmp_dir = Path(tmp)
        wav_for_sherpa = audio_path
        info = sf.info(str(audio_path))
        if audio_path.suffix.lower() != ".wav" or info.samplerate != _SR or info.channels != 1:
            audio_16k, _ = load_audio_16k_mono(audio_path)
            if audio_16k.size == 0:
                return ([], 0.0)
            wav_for_sherpa = tmp_dir / "diar_16k.wav"
            pcm16 = (np.clip(audio_16k, -1.0, 1.0) * 32767.0).astype(np.int16)
            sf.write(str(wav_for_sherpa), pcm16, _SR, subtype="PCM_16")

        out_json = tmp_dir / "diarization.json"
        cmd = [
            str(paths["sherpa_python"]),
            str(paths["sherpa_script"]),
            "--wav",
            str(wav_for_sherpa),
            "--segmentation-model",
            str(paths["segmentation_model"]),
            "--embedding-model",
            str(paths["embedding_model"]),
            "--out-json",
            str(out_json),
            "--threads",
            str(min(6, max(1, config.transcription.cpu_threads))),
            "--threshold",
            str(config.transcription.diarization_cluster_threshold),
        ]
        env = os.environ.copy()
        env["HF_HUB_OFFLINE"] = "1"
        env["TRANSFORMERS_OFFLINE"] = "1"
        if runner_fn is not None:
            runner_fn(cmd, env)
        else:
            subprocess.run(cmd, env=env, check=True)

        if not out_json.is_file():
            return ([], round(time.perf_counter() - t0, 3))
        payload = json.loads(out_json.read_text(encoding="utf-8"))
        diar = list(payload.get("diarization") or [])
    return (diar, round(time.perf_counter() - t0, 3))


def _pick_speaker_for_span(
    start: float,
    end: float,
    diarization: list[dict[str, Any]],
) -> str:
    best_spk: str | None = None
    best_overlap = 0.0
    nearest_spk = str(diarization[0].get("speaker") or "SPEAKER_00")
    nearest_dist = float("inf")
    mid = 0.5 * (start + end)

    for seg in diarization:
        d_s = float(seg.get("start", 0.0))
        d_e = float(seg.get("end", 0.0))
        spk = str(seg.get("speaker") or "SPEAKER_00")
        overlap = min(end, d_e) - max(start, d_s)
        if overlap > best_overlap:
            best_overlap = overlap
            best_spk = spk
        if d_s <= mid <= d_e:
            dist = 0.0
        else:
            dist = min(abs(mid - d_s), abs(mid - d_e))
        if dist < nearest_dist:
            nearest_dist = dist
            nearest_spk = spk

    return best_spk if best_spk is not None and best_overlap > 0.0 else nearest_spk


def assign_speakers_to_cloud_output(
    segments: list[TranscriptSegment],
    words: list[dict[str, Any]],
    diarization: list[dict[str, Any]],
    track_role: str,
) -> tuple[list[TranscriptSegment], int]:
    """Attribute cloud transcript words/segments to speakers using local or native diarization."""
    if not segments and not words:
        return ([], 0)

    # Check if words carry native speaker labels when external diarization is empty
    native_word_speakers = [w for w in words if w.get("speaker")]
    if not diarization and not native_word_speakers:
        if track_role.upper() == "SYSTEM AUDIO":
            attributed = [
                TranscriptSegment(
                    start=s.start,
                    end=s.end,
                    source="SYSTEM / Speaker 1",
                    text=s.text,
                    language=s.language,
                )
                for s in segments
            ]
            return (attributed, 1 if attributed else 0)
        return (list(segments), 1 if segments else 0)

    speaker_map: dict[str, int] = {}
    default_lang = segments[0].language if segments else "auto"

    if words:
        assigned_words: list[tuple[str, float, float, str]] = []
        for w in sorted(words, key=lambda x: (float(x.get("start", 0.0)), float(x.get("end", 0.0)))):
            tok = str(w.get("word", "")).strip()
            if not tok:
                continue
            w_s = float(w.get("start", 0.0))
            w_e = max(w_s, float(w.get("end", w_s)))
            raw_spk = (
                _pick_speaker_for_span(w_s, w_e, diarization)
                if diarization
                else str(w.get("speaker") or "SPEAKER_00")
            )
            assigned_words.append((raw_spk, w_s, w_e, tok))

        if assigned_words:
            unique_raw = {item[0] for item in assigned_words}
            multi = len(unique_raw) > 1
            grouped: list[TranscriptSegment] = []
            cur_raw: str | None = None
            cur_s = 0.0
            cur_e = 0.0
            cur_tokens: list[str] = []

            for raw_spk, w_s, w_e, tok in assigned_words:
                if cur_raw is None:
                    cur_raw = raw_spk
                    cur_s = w_s
                    cur_e = w_e
                    cur_tokens = [tok]
                elif raw_spk == cur_raw and (w_s - cur_e) <= 1.5:
                    cur_tokens.append(tok)
                    cur_e = max(cur_e, w_e)
                else:
                    label = format_speaker_label(cur_raw, track_role, speaker_map, multi_speaker=multi)
                    grouped.append(
                        TranscriptSegment(
                            start=round(cur_s, 3),
                            end=round(max(cur_s + 0.05, cur_e), 3),
                            source=label,
                            text=" ".join(cur_tokens),
                            language=default_lang,
                        )
                    )
                    cur_raw = raw_spk
                    cur_s = w_s
                    cur_e = w_e
                    cur_tokens = [tok]

            if cur_raw is not None and cur_tokens:
                label = format_speaker_label(cur_raw, track_role, speaker_map, multi_speaker=multi)
                grouped.append(
                    TranscriptSegment(
                        start=round(cur_s, 3),
                        end=round(max(cur_s + 0.05, cur_e), 3),
                        source=label,
                        text=" ".join(cur_tokens),
                        language=default_lang,
                    )
                )
            return (grouped, len(speaker_map))

    # Segment-level fallback when no word timestamps are available
    seg_speakers = [_pick_speaker_for_span(s.start, s.end, diarization) for s in segments]
    multi = len(set(seg_speakers)) > 1
    out: list[TranscriptSegment] = []
    for seg, raw_spk in zip(segments, seg_speakers, strict=True):
        label = format_speaker_label(raw_spk, track_role, speaker_map, multi_speaker=multi)
        out.append(
            TranscriptSegment(
                start=seg.start,
                end=seg.end,
                source=label,
                text=seg.text,
                language=seg.language,
            )
        )
    return (out, len(speaker_map))
