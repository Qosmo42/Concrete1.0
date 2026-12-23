"""Which AI providers answer, in which order (v9.2).

OpenRouter (free models) stays the main provider. An admin can add ONE extra OpenAI-compatible
provider in « Admin → Intégrations & API », used either as a fallback (when OpenRouter is not
configured, has no free model, or every free model failed before its first word) or first.

The rule from v6 still holds across providers: we only move on to the next provider BEFORE any
text has been shown. Once a model has started answering, its answer is never mixed with another.
"""
from __future__ import annotations

from typing import Iterator

from flask import current_app

from .openrouter import CompatibleClient, NoFreeModelError, OpenRouterClient


def clients() -> list:
    """Configured clients, in the order they should be tried."""
    cfg = current_app.config
    first, middle, last = [], [OpenRouterClient.from_config(cfg)], []
    for client, mode in ((CompatibleClient.gemini(cfg), cfg.get("GEMINI_MODE")),
                         (CompatibleClient.from_config(cfg), cfg.get("AI_EXTRA_MODE"))):
        mode = (mode or "off").lower()
        if client.configured and mode in ("fallback", "first"):
            (first if mode == "first" else last).append(client)
    return [c for c in first + middle + last if c.configured]


def complete(messages: list[dict], max_tokens: int = 4000) -> tuple[str, str]:
    """Whole answer as text (admin tools). Returns (text, model). Raises NoFreeModelError."""
    from .openrouter import NoFreeModelError
    from ..api.chat import preferred_models
    out, model = [], ""
    for event in stream(plan(preferred_models()), messages, max_tokens=max_tokens):
        if event["type"] == "delta":
            out.append(event["text"])
        elif event["type"] == "model":
            model = event["model"]
        elif event["type"] == "error":
            raise NoFreeModelError(event.get("message") or "Le modèle n'a pas répondu.")
    text = "".join(out).strip()
    if not text:
        raise NoFreeModelError("Le modèle n'a rien répondu. Réessayez.")
    return text, model


def configured() -> bool:
    return bool(clients())


def plan(preferred: list[str], need_images: bool = False) -> list[tuple[object, list[str]]]:
    """[(client, models)] for every provider that can take this request.
    Raises NoFreeModelError (first provider's explanation) when none can."""
    out, first_error = [], None
    for client in clients():
        try:
            out.append((client, client.candidates(preferred, need_images=need_images)))
        except NoFreeModelError as exc:
            first_error = first_error or exc
    if not out:
        raise first_error or NoFreeModelError(
            "L'assistant IA n'est pas encore configuré (aucune clé dans Admin → Intégrations & API).")
    return out


def stream(steps: list[tuple[object, list[str]]], messages: list[dict], max_tokens: int = 1800) -> Iterator[dict]:
    """Same events as OpenRouterClient.stream_chat, across providers."""
    for i, (client, models) in enumerate(steps):
        last = i == len(steps) - 1
        started = False
        for event in client.stream_chat(messages, models, max_tokens=max_tokens):
            if event["type"] == "model":
                started = True
                if len(steps) > 1 or isinstance(client, CompatibleClient):
                    event = {**event, "model": f"{event['model']} · {client.label}"}
            if event["type"] == "error" and not started and not last:
                # Nothing shown yet: hand over to the next provider instead of failing.
                yield {"type": "fallback", "model": client.label, "reason": event.get("message", "error")[:200]}
                break
            yield event
            if event["type"] in ("done", "error"):
                return
        else:
            if started:
                return
