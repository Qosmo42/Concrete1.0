"""Thin wrapper around the Google Gemini SDK (`google-genai`).

Every Gemini call in the project goes through this module, which gives us one place for:
  * the API key check (clear error instead of a stack trace),
  * retries with exponential backoff on rate limits (429) and server errors (5xx),
  * (Phase 7) token-usage and latency logging.

Two kinds of calls:
  * `embed_texts`   - Gemini embeddings for chunks and queries.
  * `generate_json` - a generation call whose output is forced into a pydantic schema
                      (Gemini "structured output"), then validated again on our side.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from typing import Generic, TypeVar

import numpy as np
from google import genai
from google.genai import errors, types
from pydantic import BaseModel, ValidationError

from app.config import settings

log = logging.getLogger(__name__)

T = TypeVar("T")
M = TypeVar("M", bound=BaseModel)
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
# The SDK's HTTP library has changed between versions (httpx, httpx2, aiohttp, requests), so we
# recognise network errors by name instead of importing one particular library.
_NETWORK_ERROR_HINTS = ("timeout", "connect", "network", "transport", "remoteprotocol", "readerror")


def _is_network_error(exc: BaseException) -> bool:
    if isinstance(exc, (ConnectionError, TimeoutError)):
        return True
    names = " ".join(cls.__name__.lower() for cls in type(exc).__mro__)
    return any(hint in names for hint in _NETWORK_ERROR_HINTS)


class LLMError(RuntimeError):
    """Raised when a Gemini call fails for good (bad key, quota, repeated server errors)."""


@lru_cache(maxsize=1)
def get_client() -> genai.Client:
    key = settings.gemini_api_key
    if not key or key.startswith("your-"):
        raise LLMError("GEMINI_API_KEY is not set. Copy .env.example to .env and add your key.")
    return genai.Client(api_key=key)


def with_retries(call: Callable[[], T], what: str, max_attempts: int = 4, base_delay: float = 2.0) -> T:
    """Run `call`, retrying transient failures with exponential backoff (2s, 4s, 8s)."""
    for attempt in range(1, max_attempts + 1):
        try:
            return call()
        except errors.APIError as exc:
            code = getattr(exc, "code", None)
            if code not in RETRYABLE_STATUS or attempt == max_attempts:
                raise LLMError(f"{what} failed (HTTP {code}): {exc}") from exc
            reason = f"HTTP {code}"
        except LLMError:
            raise
        except Exception as exc:  # network hiccups and timeouts are retried; anything else is fatal
            if not _is_network_error(exc):
                raise LLMError(f"{what} failed ({type(exc).__name__}): {exc}") from exc
            if attempt == max_attempts:
                raise LLMError(f"{what} failed (network): {exc}") from exc
            reason = type(exc).__name__
        delay = base_delay * 2 ** (attempt - 1)
        log.warning("%s: %s, retrying in %.0fs (attempt %d/%d)", what, reason, delay, attempt, max_attempts)
        time.sleep(delay)
    raise AssertionError("unreachable")


def _l2_normalize(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    return matrix / np.clip(norms, 1e-12, None)


def embed_texts(texts: list[str], task_type: str = "RETRIEVAL_DOCUMENT") -> np.ndarray:
    """Embed texts with Gemini; returns an (n, EMBED_DIM) float32 matrix of unit vectors.

    task_type matters: documents use RETRIEVAL_DOCUMENT, user questions use RETRIEVAL_QUERY.
    Gemini trains these as an asymmetric pair, which improves question→passage matching.
    Vectors are L2-normalised so inner product == cosine similarity.
    """
    if not texts:
        return np.zeros((0, settings.embed_dim), dtype=np.float32)

    client = get_client()
    config = types.EmbedContentConfig(task_type=task_type, output_dimensionality=settings.embed_dim)
    vectors: list[list[float]] = []
    batch_size = max(1, settings.embed_batch_size)

    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]

        def call(batch: list[str] = batch) -> types.EmbedContentResponse:
            return client.models.embed_content(model=settings.embed_model, contents=batch, config=config)

        response = with_retries(call, f"Embedding batch {start // batch_size + 1}")
        embeddings = response.embeddings or []
        if len(embeddings) != len(batch):
            raise LLMError(f"Expected {len(batch)} embeddings, got {len(embeddings)}")
        vectors.extend(e.values for e in embeddings)
        log.info("Embedded %d/%d texts", min(start + batch_size, len(texts)), len(texts))

    return _l2_normalize(np.asarray(vectors, dtype=np.float32))


# --------------------------------------------------------------------------------------------
# Generation
# --------------------------------------------------------------------------------------------
@dataclass
class LLMUsage:
    """Cost/latency record for one call. Logged now; stored in SQLite in Phase 7."""

    purpose: str
    model: str
    latency_ms: int
    prompt_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0


@dataclass
class LLMResult(Generic[M]):
    value: M
    usage: LLMUsage


def _thinking_config(model: str) -> types.ThinkingConfig | None:
    """Gemini 3 models take a thinking *level*; Gemini 2.x took a token *budget*."""
    if model.startswith("gemini-2"):
        return types.ThinkingConfig(thinking_budget=0)
    level = settings.thinking_level.lower()
    return types.ThinkingConfig(thinking_level=level) if level else None


def generate_json(
    prompt: str,
    schema: type[M],
    *,
    purpose: str,
    model: str | None = None,
    system: str | None = None,
    temperature: float = 0.2,
    timeout_s: float | None = None,
    max_attempts: int = 3,
) -> LLMResult[M]:
    """Ask Gemini for JSON matching `schema`; return the validated pydantic object.

    Raises LLMError on API failure, a blocked/empty response, or JSON that fails validation.
    Callers decide whether to retry (the quiz generator does) or fall back (the query rewriter does).
    """
    model = model or settings.gen_model
    timeout_ms = int((timeout_s or settings.llm_timeout_s) * 1000)
    config = types.GenerateContentConfig(
        system_instruction=system,
        temperature=temperature,
        response_mime_type="application/json",
        response_schema=schema,
        thinking_config=_thinking_config(model),
        http_options=types.HttpOptions(timeout=timeout_ms),
    )
    client = get_client()
    started = time.perf_counter()
    response = with_retries(
        lambda: client.models.generate_content(model=model, contents=prompt, config=config),
        f"{purpose} ({model})",
        max_attempts=max_attempts,
    )
    meta = response.usage_metadata
    usage = LLMUsage(
        purpose=purpose,
        model=model,
        latency_ms=int((time.perf_counter() - started) * 1000),
        prompt_tokens=(meta.prompt_token_count or 0) if meta else 0,
        output_tokens=(meta.candidates_token_count or 0) if meta else 0,
        thinking_tokens=(meta.thoughts_token_count or 0) if meta else 0,
    )
    log.info(
        "LLM %s model=%s %dms tokens in=%d out=%d thinking=%d", purpose, model, usage.latency_ms,
        usage.prompt_tokens, usage.output_tokens, usage.thinking_tokens,
    )

    parsed = response.parsed
    if isinstance(parsed, schema):
        return LLMResult(parsed, usage)
    text = response.text  # None when the response was blocked by safety filters
    if not text:
        raise LLMError(f"{purpose}: empty or blocked response")
    try:
        return LLMResult(schema.model_validate_json(text), usage)
    except ValidationError as exc:
        raise LLMError(f"{purpose}: model returned invalid JSON: {exc.errors()[:2]}") from exc
