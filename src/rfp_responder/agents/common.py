"""Shared LLM call wrapper: retries, JSON repair and tracing."""

from __future__ import annotations

import asyncio
import json
import re
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from ..providers import LLMRequest, Provider
from ..trace import Tracer

T = TypeVar("T", bound=BaseModel)

_FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)


class AgentError(RuntimeError):
    """An agent could not get a valid answer after all retries."""


def extract_json(text: str) -> dict:
    """Parse a JSON object from model output, tolerating fences and preambles."""
    text = text.strip()
    fence = _FENCE_RE.search(text)
    if fence:
        text = fence.group(1).strip()
    try:
        value = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            raise ValueError("no JSON object in model output") from None
        value = json.loads(text[start : end + 1])
    if not isinstance(value, dict):
        raise ValueError("model output is not a JSON object")
    return value


async def call_json(
    provider: Provider,
    request: LLMRequest,
    schema: type[T],
    tracer: Tracer,
    agent: str,
    *,
    retries: int = 2,
    backoff_s: float = 0.5,
    **trace_data,
) -> T:
    """Call the provider and validate the reply against ``schema``.

    Transport errors are retried with exponential backoff. Invalid JSON or a
    schema mismatch is retried once more with the error appended to the prompt,
    which is usually enough for a live model to repair its output.
    """
    last_error: Exception | None = None
    current = request
    for attempt in range(retries + 1):
        async with tracer.span(agent, f"llm {request.task}", attempt=attempt, **trace_data):
            try:
                resp = await provider.complete(current)
            except Exception as exc:  # noqa: BLE001 - provider errors vary by SDK
                last_error = exc
                tracer.event(
                    agent,
                    "llm_error",
                    task=request.task,
                    attempt=attempt,
                    error=f"{type(exc).__name__}: {exc}",
                )
                if attempt < retries:
                    await asyncio.sleep(backoff_s * (2**attempt))
                continue
        tracer.event(
            agent,
            "llm_ok",
            task=request.task,
            provider=resp.provider,
            model=resp.model,
            latency_ms=resp.latency_ms,
            input_tokens=resp.input_tokens,
            output_tokens=resp.output_tokens,
        )
        try:
            return schema.model_validate(extract_json(resp.text))
        except (ValueError, ValidationError) as exc:
            last_error = exc
            tracer.event(
                agent,
                "llm_invalid_output",
                task=request.task,
                attempt=attempt,
                error=str(exc)[:300],
            )
            current = request.model_copy(
                update={
                    "user": request.user + "\n\nYour previous reply was not valid JSON for "
                    f"the requested shape ({str(exc)[:200]}). Reply with JSON only."
                }
            )
    raise AgentError(f"{request.task} failed after {retries + 1} attempts: {last_error}")
