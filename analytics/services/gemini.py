"""Google Gemini (free tier) integration via the official ``google-genai`` SDK.

* The API key is read from the environment (``GEMINI_API_KEY`` in ``.env``) – never stored in the DB or code.
* Prompts only contain aggregates computed from the user's own dataset (no raw customer rows).
* Failures (missing key, quota, network, bad model name) are returned as structured errors so
  the UI can show a helpful message instead of crashing.
"""
from __future__ import annotations

import logging
import threading
import time

from django.conf import settings
from django.core.cache import cache

log = logging.getLogger(__name__)
_client_lock = threading.Lock()
_cached_client = None
_cached_client_cfg = None

SYSTEM_PROMPT = (
    "You are Nova, an expert retail data analyst and business advisor embedded in an analytics platform built on the "
    "UCI Online Retail dataset (a UK online gift retailer, Dec 2010 - Dec 2011). "
    "Rules: (1) Ground every number in the DATA CONTEXT provided; never invent figures, products or customers. "
    "(2) If the context does not contain what is needed, say so and suggest which page/analysis would. "
    "(3) Model metrics must be quoted as given, including weaknesses - be honest when models barely beat baselines. "
    "(4) Be concise, use short paragraphs and bullet lists, currency is GBP (£). "
    "(5) Recommendations must be specific, actionable and tied to evidence in the context."
)

_PLACEHOLDERS = ("", "your_", "paste", "changeme", "xxx", "<")


def is_configured() -> bool:
    key = (settings.GEMINI_API_KEY or "").strip().lower()
    return bool(key) and not any(key.startswith(p) for p in _PLACEHOLDERS if p)


def _client():
    global _cached_client, _cached_client_cfg
    from google import genai
    from google.genai import types
    cfg = (settings.GEMINI_API_KEY, int(settings.GEMINI_TIMEOUT_SECONDS))
    with _client_lock:
        if _cached_client is None or _cached_client_cfg != cfg:
            retry_opts = types.HttpRetryOptions(attempts=1) if hasattr(types, "HttpRetryOptions") else None
            http_kw = {"timeout": cfg[1] * 1000}
            if retry_opts is not None:
                http_kw["retry_options"] = retry_opts
            _cached_client = genai.Client(
                api_key=cfg[0],
                http_options=types.HttpOptions(**http_kw),
            )
            _cached_client_cfg = cfg
        return _cached_client


def _candidate_models(client) -> list[str]:
    base = [settings.GEMINI_MODEL] + [m for m in settings.GEMINI_FALLBACK_MODELS if m != settings.GEMINI_MODEL]
    fast = cache.get("gemini:fast_model")
    if fast and fast in base and fast != base[0]:
        return [fast] + [m for m in base if m != fast]
    return base


def _discover_model(client) -> str | None:
    """Pick a 'flash' model that supports generateContent from the live model list."""
    try:
        names = []
        for m in client.models.list():
            actions = getattr(m, "supported_actions", None) or []
            if "generateContent" in actions and "flash" in m.name and "image" not in m.name and "tts" not in m.name:
                names.append(m.name.replace("models/", ""))
        names.sort(key=lambda n: ("lite" in n, "preview" in n or "exp" in n, n))
        return names[0] if names else None
    except Exception:  # pragma: no cover - network dependent
        return None


def _friendly(exc) -> str:
    code = getattr(exc, "code", None)
    msg = str(getattr(exc, "message", "") or exc)
    if code in (400, 401, 403) and ("API key" in msg or "API_KEY" in msg or code in (401, 403)):
        return "Gemini rejected the API key. Check GEMINI_API_KEY in your .env file (and that the Gemini API is enabled for it)."
    if code == 429:
        return "Gemini free-tier rate limit or daily quota reached. Wait a minute and try again."
    if code == 404:
        return "The configured Gemini model was not found. Set GEMINI_MODEL in .env to a current model name."
    if code and code >= 500:
        return "Gemini is temporarily unavailable. Try again shortly."
    return f"Gemini request failed: {msg[:300]}"


def generate(prompt: str, history: list[dict] | None = None, system: str = SYSTEM_PROMPT,
             max_tokens: int = 1800, temperature: float = 0.3) -> dict:
    """Return {"ok": bool, "text": str, "error": str|None, "model": str|None}."""
    if not is_configured():
        return {"ok": False, "text": "", "model": None,
                "error": "Gemini is not configured. Add GEMINI_API_KEY to your .env file and restart the server."}
    try:
        from google.genai import errors, types
    except Exception as exc:  # pragma: no cover
        return {"ok": False, "text": "", "model": None, "error": f"google-genai is not installed: {exc}"}

    client = _client()
    contents = [types.Content(role=m["role"], parts=[types.Part(text=m["content"])]) for m in (history or [])]
    contents.append(types.Content(role="user", parts=[types.Part(text=prompt)]))
    cfg = types.GenerateContentConfig(system_instruction=system, temperature=temperature, max_output_tokens=max_tokens)

    tried, last_err = [], None
    models = _candidate_models(client)
    discovered = False
    i = 0
    while i < len(models):
        model = models[i]
        i += 1
        tried.append(model)
        try:
            resp = client.models.generate_content(model=model, contents=contents, config=cfg)
            text = (getattr(resp, "text", None) or "").strip()
            if not text:
                block = getattr(getattr(resp, "prompt_feedback", None), "block_reason", None)
                return {"ok": False, "text": "", "model": model,
                        "error": f"Gemini returned no text{f' (blocked: {block})' if block else ''}."}
            cache.set("gemini:fast_model", model, 600)
            return {"ok": True, "text": text, "error": None, "model": model}
        except errors.APIError as exc:
            last_err = exc
            if getattr(exc, "code", None) in (401, 403):
                break
        except Exception as exc:  # network / timeout
            last_err = exc
        if i >= len(models) and not discovered:
            discovered = True
            found = _discover_model(client)
            if found and found not in tried:
                models.append(found)
    log.warning("Gemini failed (tried %s): %s", tried, last_err)
    return {"ok": False, "text": "", "model": tried[-1] if tried else None, "error": _friendly(last_err)}
