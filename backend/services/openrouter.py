"""OpenRouter gateway: free-model discovery, safe fallback, streaming.

Guarantees:
- The API key is read from server config only and never returned to clients.
- Only models whose prompt AND completion price is exactly 0 are ever called.
  If discovery fails, only ids explicitly ending in ":free" are allowed.
- Fallback happens only *before* the first token (errors, timeouts, stalls, empty answers). Once a model starts answering we
  never splice in another model's output.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Iterator

import requests

log = logging.getLogger(__name__)

MODELS_CACHE_TTL = 600
# Our prompt (system + up to 6 passages + history) is ~4-5k tokens; leave room for the answer.
MIN_CONTEXT_TOKENS = 8192
# "openrouter/free", "openrouter/auto"... are routers that pick a random model per request:
# unpredictable quality and the real model is hidden. Used only if the admin selects one explicitly.
ROUTER_PREFIX = "openrouter/"
RETRYABLE_STATUS = {404, 408, 429, 500, 502, 503, 504}


class NoFreeModelError(Exception):
    pass


@dataclass
class FreeModel:
    id: str
    name: str
    context_length: int
    supports_images: bool

    def to_dict(self):
        return self.__dict__.copy()


@dataclass
class _Cache:
    models: list[FreeModel] = field(default_factory=list)
    fetched_at: float = 0.0
    error: str | None = None
    lock: threading.Lock = field(default_factory=threading.Lock)


_cache = _Cache()


def _is_free(pricing: dict) -> bool:
    try:
        return float(pricing.get("prompt", "1")) == 0 and float(pricing.get("completion", "1")) == 0
    except (TypeError, ValueError):
        return False


class OpenRouterClient:
    label = "OpenRouter"

    def __init__(self, api_key: str, base_url: str, timeout: int, app_url: str, app_name: str,
                 session: requests.Session | None = None, first_token_timeout: int = 45):
        self.api_key = api_key
        self.first_token_timeout = first_token_timeout
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.http = session or requests.Session()
        self.headers = {
            "Authorization": f"Bearer {api_key}",
            "HTTP-Referer": app_url,
            "X-Title": app_name,
            "Content-Type": "application/json",
        }

    @classmethod
    def from_config(cls, config) -> "OpenRouterClient":
        return cls(config["OPENROUTER_API_KEY"], config["OPENROUTER_BASE_URL"],
                   config["OPENROUTER_TIMEOUT_SECONDS"], config["OPENROUTER_APP_URL"],
                   config["OPENROUTER_APP_NAME"],
                   first_token_timeout=config.get("OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS", 45))

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    # ---- discovery -------------------------------------------------------
    def free_models(self, force: bool = False) -> list[FreeModel]:
        with _cache.lock:
            fresh = time.time() - _cache.fetched_at < MODELS_CACHE_TTL
            if fresh and not force and (_cache.models or _cache.error):
                return list(_cache.models)
            try:
                resp = self.http.get(f"{self.base_url}/models", headers=self.headers, timeout=15)
                resp.raise_for_status()
                models = []
                for m in resp.json().get("data", []):
                    if not _is_free(m.get("pricing") or {}):
                        continue
                    modalities = (m.get("architecture") or {}).get("input_modalities") or []
                    models.append(FreeModel(m["id"], m.get("name", m["id"]),
                                            int(m.get("context_length") or 0), "image" in modalities))
                models.sort(key=lambda x: x.context_length, reverse=True)
                models.sort(key=lambda x: x.id.startswith(ROUTER_PREFIX))  # routers last (stable sort)
                _cache.models, _cache.error = models, None
            except (requests.RequestException, ValueError, KeyError) as exc:
                log.warning("OpenRouter model discovery failed: %s", exc)
                _cache.models, _cache.error = [], str(exc)
            _cache.fetched_at = time.time()
            return list(_cache.models)

    def discovery_error(self) -> str | None:
        return _cache.error

    def candidates(self, preferred: list[str], need_images: bool = False, limit: int = 4) -> list[str]:
        """Ordered list of model ids that are safe (free) to call."""
        free = self.free_models()
        if not free:
            # Discovery failed or returned nothing: only trust explicit ':free' ids.
            ids = [m for m in preferred if m.endswith(":free")]
        else:
            by_id = {m.id: m for m in free}
            pool = [m for m in free
                    if (m.supports_images or not need_images)
                    and not m.id.startswith(ROUTER_PREFIX)
                    and (m.context_length == 0 or m.context_length >= MIN_CONTEXT_TOKENS)]
            ids = [m for m in preferred if m in by_id and (by_id[m].supports_images or not need_images)]
            ids += [m.id for m in pool if m.id not in ids]
        if not ids and _cache.error:
            raise NoFreeModelError(
                "OpenRouter est injoignable pour le moment (découverte des modèles impossible). "
                "Réessayez plus tard ou configurez OPENROUTER_MODELS avec des identifiants ':free'."
            )
        if not ids:
            raise NoFreeModelError(
                "Aucun modèle gratuit n'est disponible sur OpenRouter pour le moment"
                + (" (avec support d'images)" if need_images else "")
                + ". Ilmova n'utilise jamais de modèle payant sans autorisation."
            )
        return ids[:limit]

    # ---- chat ------------------------------------------------------------
    def stream_chat(self, messages: list[dict], models: list[str], max_tokens: int = 1800) -> Iterator[dict]:
        """Yield events: keepalive, model, fallback, delta, usage, error, done.

        A model only "wins" once it produces its first token. Until then, any failure
        (HTTP error, timeout, dropped connection, empty answer, no token within
        first_token_timeout) moves on to the next free model.
        """
        attempts: list[str] = []
        for model in models:
            outcome = yield from self._try_model(model, messages, max_tokens)
            if outcome == "finished":
                return
            if isinstance(outcome, dict):  # fatal error: another model would not help
                yield outcome
                return
            attempts.append(f"{model}: {outcome}")
            yield {"type": "fallback", "model": model, "reason": outcome}

        yield {"type": "error", "code": 503,
               "message": ("Les modèles gratuits sont surchargés ou trop lents en ce moment. "
                           "Réessayez dans une minute."),
               "attempts": attempts}

    def _payload(self, model: str, messages: list[dict], max_tokens: int) -> dict:
        return {"model": model, "messages": messages, "stream": True,
                "max_tokens": max_tokens, "temperature": 0.3, "usage": {"include": True},
                # Reasoning models can spend the whole token budget "thinking" and return no
                # visible text. Keep thinking short and out of the stream. Ignored by other models.
                "reasoning": {"effort": "low", "exclude": True}}

    def _try_model(self, model: str, messages: list[dict], max_tokens: int):
        """Returns "finished", a fatal error event (dict), or a short reason string to fall back."""
        payload = self._payload(model, messages, max_tokens)
        try:
            # (connect timeout, read timeout = max silence between two bytes)
            resp = self.http.post(f"{self.base_url}/chat/completions", headers=self.headers,
                                  json=payload, stream=True, timeout=(10, self.timeout))
        except requests.Timeout:
            return "timeout"
        except requests.RequestException as exc:
            return f"network ({exc.__class__.__name__})"

        if resp.status_code != 200:
            reason = _error_message(resp)
            resp.close()
            if resp.status_code in (401, 402, 403):
                return {"type": "error", "code": resp.status_code, "auth": True,
                        "message": _auth_message(resp.status_code, reason, self.label)}
            if resp.status_code in RETRYABLE_STATUS:
                return "rate_limited" if resp.status_code == 429 else f"http_{resp.status_code}"
            return {"type": "error", "code": resp.status_code, "message": f"Erreur {self.label} : {reason}"}

        started = time.monotonic()
        got_text = False
        resolved = model      # routers report the concrete model in each chunk
        finish = None
        try:
            for event in self._read_stream(resp, model):
                if event["type"] == "meta":
                    resolved = event.get("model") or resolved
                    finish = event.get("finish_reason") or finish
                    continue
                if not got_text:
                    if event["type"] == "delta":
                        got_text = True
                        shown = model if resolved == model else f"{resolved} (via {model})"
                        yield {"type": "model", "model": shown}
                    elif event["type"] == "error":
                        return event.get("reason", "stream_error")   # nothing shown yet: fall back
                    elif event["type"] == "end":
                        return "empty_answer (token limit, reasoning only)" if finish == "length" else "empty_answer"
                    elif time.monotonic() - started > self.first_token_timeout:
                        return "first_token_timeout"
                if event["type"] == "end":
                    yield {"type": "done"}
                    return "finished"
                if event["type"] == "error":
                    # Text already shown: never splice another model's answer onto it.
                    yield {"type": "error", "code": 502, "message": event["message"]}
                    return "finished"
                yield event
            return "finished"
        finally:
            resp.close()

    def _read_stream(self, resp, model: str) -> Iterator[dict]:
        """Low-level SSE parser. Yields keepalive, delta, usage, error, end. Never raises."""
        try:
            # OpenRouter sends `text/event-stream` without a charset, so requests would decode it as
            # ISO-8859-1 ("é" -> "Ã©"). SSE is UTF-8 by spec: read bytes and decode whole lines
            # ourselves (a complete line never cuts a multi-byte character in half).
            for raw_bytes in resp.iter_lines(decode_unicode=False):
                if not raw_bytes:
                    continue
                raw = raw_bytes.decode("utf-8", errors="replace") if isinstance(raw_bytes, bytes) else raw_bytes
                if raw.startswith(":"):
                    yield {"type": "keepalive"}   # e.g. ": OPENROUTER PROCESSING"
                    continue
                if not raw.startswith("data:"):
                    continue
                data = raw[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except ValueError:
                    continue
                if chunk.get("error"):
                    msg = (chunk["error"] or {}).get("message", "Erreur du modèle")
                    yield {"type": "error", "reason": "provider_error",
                           "message": f"Le modèle s'est arrêté en cours de réponse ({msg}). Réessayez."}
                    return
                choices = chunk.get("choices") or []
                finish = next((c.get("finish_reason") for c in choices if c and c.get("finish_reason")), None)
                if chunk.get("model") or finish:
                    yield {"type": "meta", "model": chunk.get("model"), "finish_reason": finish}
                for choice in choices:
                    delta = (choice or {}).get("delta") or {}
                    piece = delta.get("content")
                    if piece:
                        yield {"type": "delta", "text": piece}
                    elif delta.get("reasoning"):
                        yield {"type": "keepalive"}   # model is alive, just thinking
                if chunk.get("usage"):
                    u = chunk["usage"]
                    yield {"type": "usage", "model": model,
                           "prompt_tokens": u.get("prompt_tokens") or 0,
                           "completion_tokens": u.get("completion_tokens") or 0}
        except requests.Timeout:
            yield {"type": "error", "reason": "read_timeout",
                   "message": "Le modèle ne répond plus (délai dépassé). Réessayez."}
            return
        except Exception as exc:  # dropped connection, chunked-encoding errors, decode errors...
            log.warning("OpenRouter stream broke for %s: %s", model, exc)
            yield {"type": "error", "reason": "connection_dropped",
                   "message": "La connexion avec le modèle a été interrompue. Réessayez."}
            return
        yield {"type": "end"}


def _error_message(resp) -> str:
    try:
        body = resp.json()
        if isinstance(body, list) and body:      # some providers wrap the error in a list
            body = body[0]
        err = body.get("error") if isinstance(body, dict) else None
        msg = err.get("message") if isinstance(err, dict) else err
        return str(msg or resp.reason or "Erreur inconnue")[:300]
    except (ValueError, AttributeError):
        return resp.reason or "Erreur inconnue"


def _auth_message(status: int, reason: str, label: str = "OpenRouter") -> str:
    if status == 401:
        return (f"Clé {label} invalide ou absente. L'administrateur doit la vérifier dans "
                "Admin → Intégrations & API.")
    if status == 402:
        return f"{label} refuse la requête (crédits). Ilmova n'utilise que des modèles gratuits."
    return f"Accès refusé par {label} : {reason}"


class CompatibleClient(OpenRouterClient):
    """Any OpenAI-compatible chat API chosen by the admin (Groq, Gemini, Mistral, Ollama...).

    Same streaming, same "fall back only before the first token" rule. Differences: the models
    are the ones the admin typed (no free-price discovery), and no OpenRouter-only fields are sent.
    """

    def __init__(self, name: str, api_key: str, base_url: str, models: list[str], vision: bool,
                 timeout: int = 90, first_token_timeout: int = 45, session: requests.Session | None = None):
        super().__init__(api_key, base_url or "", timeout, "", "", session=session,
                         first_token_timeout=first_token_timeout)
        self.label = name or "Fournisseur IA"
        self.models = [m for m in models if m]
        self.vision = vision
        self.headers = {"Content-Type": "application/json"}
        if api_key:
            self.headers["Authorization"] = f"Bearer {api_key}"

    @classmethod
    def from_config(cls, config) -> "CompatibleClient":
        return cls(config.get("AI_EXTRA_NAME") or "", config.get("AI_EXTRA_API_KEY") or "",
                   config.get("AI_EXTRA_BASE_URL") or "", list(config.get("AI_EXTRA_MODELS") or []),
                   bool(config.get("AI_EXTRA_VISION")), config.get("OPENROUTER_TIMEOUT_SECONDS", 90),
                   config.get("OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS", 45))

    @classmethod
    def gemini(cls, config) -> "CompatibleClient":
        return cls("Gemini", config.get("GEMINI_API_KEY") or "", config.get("GEMINI_BASE_URL"),
                   list(config.get("GEMINI_MODELS") or []), True, config.get("OPENROUTER_TIMEOUT_SECONDS", 90),
                   config.get("OPENROUTER_FIRST_TOKEN_TIMEOUT_SECONDS", 45))

    @property
    def configured(self) -> bool:
        if self.label == "Gemini" and "googleapis.com" in self.base_url:
            return bool(self.api_key and self.models)
        return bool(self.base_url and self.models)

    def free_models(self, force: bool = False) -> list[FreeModel]:
        return []

    def discovery_error(self) -> str | None:
        return None

    def candidates(self, preferred: list[str], need_images: bool = False, limit: int = 4) -> list[str]:
        if need_images and not self.vision:
            raise NoFreeModelError(f"{self.label} : les modèles configurés ne lisent pas les images.")
        if not self.models:
            raise NoFreeModelError(f"{self.label} : aucun modèle configuré.")
        return self.models[:limit]

    def _payload(self, model: str, messages: list[dict], max_tokens: int) -> dict:
        return {"model": model, "messages": messages, "stream": True, "max_tokens": max_tokens,
                "temperature": 0.3, "stream_options": {"include_usage": True}}

    def ping(self) -> str:
        """Tiny non-streamed request used by the admin « Tester » button."""
        resp = self.http.post(f"{self.base_url}/chat/completions", headers=self.headers, timeout=(10, 30),
                              json={"model": self.models[0], "max_tokens": 5,
                                    "messages": [{"role": "user", "content": "Réponds juste OK."}]})
        if resp.status_code != 200:
            raise RuntimeError(f"HTTP {resp.status_code} : {_error_message(resp)}")
        return self.models[0]
