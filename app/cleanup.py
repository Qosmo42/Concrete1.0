from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class VocabularyData:
    whisper_prompt_hint: str
    terms: tuple[str, ...]


@dataclass(frozen=True)
class CleanupResult:
    text: str
    applied: bool
    model: str | None = None
    latency_ms: int = 0
    skipped_reason: str | None = None


def load_vocabulary(path_str: str) -> VocabularyData:
    """Load BuildWise French/English domain vocabulary from JSON."""
    path = Path(path_str)
    if not path.is_absolute():
        # Resolve relative to repo root if not found from cwd
        if not path.exists():
            candidate = Path(__file__).resolve().parent.parent / path_str
            if candidate.exists():
                path = candidate

    if not path.exists():
        logger.warning("Vocabulary file not found at '%s'; continuing with empty glossary.", path_str)
        return VocabularyData(whisper_prompt_hint="", terms=())

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        hint = str(data.get("whisper_prompt_hint", "")).strip()
        terms = tuple(str(t).strip() for t in data.get("terms", []) if str(t).strip())
        return VocabularyData(whisper_prompt_hint=hint, terms=terms)
    except Exception as exc:
        logger.warning("Failed to parse vocabulary file '%s': %s", path, exc)
        return VocabularyData(whisper_prompt_hint="", terms=())


def build_whisper_prompt(vocab: VocabularyData, extra_prompt: str | None, context_terms: list[str]) -> str | None:
    """Compose a compact initial_prompt to bias Whisper decoding toward domain terms."""
    parts: list[str] = []
    if vocab.whisper_prompt_hint:
        parts.append(vocab.whisper_prompt_hint)
    if context_terms:
        parts.append(", ".join(context_terms[:25]))
    if extra_prompt and extra_prompt.strip():
        parts.append(extra_prompt.strip())
    combined = " ".join(parts).strip()
    # Keep prompt concise so Whisper doesn't exceed its 224-token prompt window
    return combined[:700] if combined else None


class TranscriptCleaner:
    """Optional Stage-2 transcript post-processor via the Anthropic Messages API.

    Fixes ASR spelling mistakes, punctuation, and BuildWise construction vocabulary
    before handing the message to the BuildWise assistant composer. Always fails open
    to the raw Whisper transcript when disabled, unconfigured, or unreachable.
    """

    def __init__(
        self,
        settings: Settings,
        vocab: VocabularyData,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.settings = settings
        self.vocab = vocab
        self._client = client

    def _build_system_prompt(self, context_terms: list[str]) -> str:
        glossary = list(self.vocab.terms)
        for term in context_terms:
            clean = term.strip()
            if clean and clean not in glossary:
                glossary.append(clean)

        glossary_line = ", ".join(glossary) if glossary else "BuildWise"
        return (
            "You are a speech-to-text post-processor for BuildWise, a construction management platform.\n"
            "Your ONLY job is to clean up a raw voice transcript before it is inserted into the assistant input box.\n"
            "Rules:\n"
            "1. Fix speech-recognition misspellings, homophones, punctuation, and capitalization.\n"
            "2. Use exact domain spelling when terms match the glossary below.\n"
            "3. Preserve the speaker's original language (French, English, or mixed French/English) and intent.\n"
            "4. Do NOT answer the request, do NOT add explanations, do NOT invent facts, do NOT wrap in quotes.\n"
            "5. Output ONLY the corrected transcript text.\n"
            f"Glossary: {glossary_line}"
        )

    async def clean(
        self,
        raw_text: str,
        *,
        language: str | None = None,
        context_terms: list[str] | None = None,
        force_enable: bool | None = None,
    ) -> CleanupResult:
        if not raw_text.strip():
            return CleanupResult(text=raw_text, applied=False, skipped_reason="empty_transcript")

        enabled = self.settings.cleanup_enabled if force_enable is None else force_enable
        if not enabled:
            return CleanupResult(text=raw_text, applied=False, skipped_reason="disabled")

        api_key = self.settings.anthropic_api_key.strip()
        if not api_key:
            return CleanupResult(text=raw_text, applied=False, skipped_reason="missing_api_key")

        terms = context_terms or []
        system_prompt = self._build_system_prompt(terms)
        user_content = raw_text.strip()
        if language and language != "unknown":
            user_content = f"[detected_language={language}]\n{user_content}"

        payload: dict[str, Any] = {
            "model": self.settings.cleanup_model,
            "max_tokens": max(256, min(1024, len(raw_text) * 2)),
            "temperature": 0,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_content}],
        }
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        url = f"{self.settings.anthropic_base_url.rstrip('/')}/v1/messages"

        t0 = time.perf_counter()
        try:
            if self._client is not None:
                resp = await self._client.post(
                    url,
                    json=payload,
                    headers=headers,
                    timeout=self.settings.cleanup_timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self.settings.cleanup_timeout_seconds) as client:
                    resp = await client.post(url, json=payload, headers=headers)

            resp.raise_for_status()
            body = resp.json()
            blocks = body.get("content", [])
            cleaned = "".join(
                str(b.get("text", "")) for b in blocks if isinstance(b, dict) and b.get("type") == "text"
            ).strip()
            latency_ms = int((time.perf_counter() - t0) * 1000)

            if not cleaned:
                return CleanupResult(
                    text=raw_text,
                    applied=False,
                    model=self.settings.cleanup_model,
                    latency_ms=latency_ms,
                    skipped_reason="empty_llm_response",
                )

            return CleanupResult(
                text=cleaned,
                applied=True,
                model=self.settings.cleanup_model,
                latency_ms=latency_ms,
            )
        except Exception as exc:
            latency_ms = int((time.perf_counter() - t0) * 1000)
            logger.warning("Transcript cleanup failed (falling back to raw Whisper text): %s", exc)
            return CleanupResult(
                text=raw_text,
                applied=False,
                model=self.settings.cleanup_model,
                latency_ms=latency_ms,
                skipped_reason=f"error:{type(exc).__name__}",
            )
