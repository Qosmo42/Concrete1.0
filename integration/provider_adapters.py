"""Wire protocols for the providers a user configures: OpenAI-compatible Chat Completions and Anthropic Messages.

An adapter only speaks a protocol. It does not decide whether a request may be sent (integration/provider_transport.py
does that, before calling it) and it never retries: one call, one HTTP request at most.

Rules every adapter keeps
- The key goes only to the origin it was saved for. The transport passes `bound_origin`; a request whose URL is on
  another origin is refused before anything is sent. Redirects are never followed, so a key never travels onward.
- No key, no authentication header: local and self-hosted servers that need none receive none.
- Nothing is invented. Token counts and costs are copied from what the provider reports; when it reports nothing, the
  result says so (`usage` None, `reported_cost` None).
- Streaming text is passed on as it arrives; a cancellation closes the connection at once.
- Model discovery is a plain GET of the provider's model list. It never runs a model and costs nothing.
- No environment credentials leak in: sessions ignore ~/.netrc (which could replace the key with another one) and use
  only the proxy settings the environment names for that address.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
import json
import os
import socket
import threading
import time
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple
from urllib.parse import urlsplit

import requests

DEFAULT_TIMEOUTS: Dict[str, float] = {
    "connect": 15.0,
    "initial_response": 180.0,
    "stream_inactivity": 120.0,
    "overall_deadline": 900.0,
}
DISCOVERY_TIMEOUT_SECONDS = 20.0
MAX_ERROR_BODY_CHARS = 2000
ANTHROPIC_VERSION = "2023-06-01"
USER_AGENT = "Deciplain"


class AdapterRefused(Exception):
    """The adapter refused to send anything. Nothing left this computer."""


@dataclass
class ProviderCallResult:
    """What happened to one request, as far as this computer can tell. Never contains the key."""

    outcome: str  # completed | http_error | redirect_refused | cancelled | timeout | network_error | protocol_error
    http_status: Optional[int] = None
    text: str = ""
    request_id: Optional[str] = None
    finish_reason: Optional[str] = None
    usage: Optional[Dict[str, int]] = None  # as reported: input_tokens / output_tokens (+ cache fields when given)
    reported_cost: Optional[str] = None  # decimal string, exactly as the provider reported it
    error: Optional[str] = None
    connection_established: bool = False  # False: the request certainly never reached the provider
    response_started: bool = False  # True once any part of a 2xx body arrived
    upstream_close_attempted: bool = False
    elapsed_seconds: float = 0.0
    events: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {k: getattr(self, k) for k in self.__dataclass_fields__ if k != "text"}


@dataclass
class DiscoveredModel:
    model_id: str
    display_name: str = ""
    context_length: Optional[int] = None
    pricing: Optional[Dict[str, str]] = None  # only when the provider's own list states prices


@dataclass
class DiscoveryResult:
    ok: bool
    models: List[DiscoveredModel] = field(default_factory=list)
    http_status: Optional[int] = None
    error: Optional[str] = None
    supported: bool = True  # False: this provider has no model list endpoint (enter the id by hand)


# ---------------------------------------------------------------------------------------------------- helpers


def url_origin(url: str) -> str:
    parts = urlsplit(str(url or ""))
    scheme = (parts.scheme or "").lower()
    host = (parts.hostname or "").lower()
    try:
        port = parts.port
    except ValueError:
        return ""
    if scheme not in ("http", "https") or not host:
        return ""
    netloc = f"[{host}]" if ":" in host else host
    if port is not None and port != (443 if scheme == "https" else 80):
        netloc = f"{netloc}:{port}"
    return f"{scheme}://{netloc}"


def redact(text: Any, secret: Optional[str]) -> str:
    out = str(text if text is not None else "")
    if secret:
        out = out.replace(secret, "<REDACTED>")
        if len(secret) > 12:
            out = out.replace(secret[:12], "<REDACTED>")
    return out


def _session() -> requests.Session:
    s = requests.Session()
    s.trust_env = False  # no ~/.netrc credentials, no implicit environment settings
    return s


def _proxies_for(url: str) -> Dict[str, str]:
    try:
        return dict(requests.utils.get_environ_proxies(url) or {})
    except Exception:
        return {}


def _decimal_string(value: Any) -> Optional[str]:
    if value is None or isinstance(value, bool):
        return None
    try:
        d = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    if not d.is_finite() or d < 0:
        return None
    return format(d.normalize(), "f")


def _int_or_none(value: Any) -> Optional[int]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        iv = int(value)
    except (TypeError, ValueError):
        return None
    return iv if iv >= 0 else None


def _request_id(resp: Any) -> Optional[str]:
    headers = getattr(resp, "headers", None) or {}
    for name in ("x-request-id", "request-id", "x-oneapi-request-id", "openai-request-id", "cf-ray"):
        v = headers.get(name)
        if v:
            return str(v)[:200]
    return None


def _not_connected(exc: BaseException) -> bool:
    """True when the connection was never opened, so the request certainly never reached the provider."""
    seen = set()
    cur: Optional[BaseException] = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        name = type(cur).__name__
        if name in ("NewConnectionError", "NameResolutionError", "ConnectTimeoutError", "ConnectTimeout"):
            return True
        msg = str(cur)
        if "Failed to establish a new connection" in msg or "Name or service not known" in msg:
            return True
        nxt = getattr(cur, "reason", None)
        if isinstance(nxt, BaseException):
            cur = nxt
            continue
        cur = cur.__cause__ or cur.__context__
        if cur is None and exc.args and isinstance(exc.args[0], BaseException):
            cur = exc.args[0]
    return False


def iter_sse_events(chunks: Iterator[bytes]) -> Iterator[Tuple[str, str]]:
    """(event name, data) pairs of a text/event-stream, per the HTML living standard's parsing rules."""
    buf = b""
    event = ""
    data_lines: List[str] = []
    for chunk in chunks:
        if not chunk:
            continue
        buf += chunk
        while True:
            idx = buf.find(b"\n")
            if idx < 0:
                break
            raw_line, buf = buf[:idx], buf[idx + 1:]
            line = raw_line.rstrip(b"\r").decode("utf-8", errors="replace")
            if line == "":
                if data_lines:
                    yield event or "message", "\n".join(data_lines)
                event, data_lines = "", []
                continue
            if line.startswith(":"):
                continue
            name, _, value = line.partition(":")
            if value.startswith(" "):
                value = value[1:]
            if name == "event":
                event = value
            elif name == "data":
                data_lines.append(value)
    # Lenient at the end of the stream: a last line or event without its closing blank line still counts (the
    # transport decides separately whether the stream finished properly).
    tail = buf.rstrip(b"\r").decode("utf-8", errors="replace")
    if tail and not tail.startswith(":"):
        name, _, value = tail.partition(":")
        if name == "data":
            data_lines.append(value[1:] if value.startswith(" ") else value)
    if data_lines:
        yield event or "message", "\n".join(data_lines)


def _shutdown_socket(resp: Any) -> None:
    raw = getattr(resp, "raw", None)
    candidates = []
    conn = getattr(raw, "_connection", None) or getattr(raw, "connection", None)
    candidates.append(getattr(conn, "sock", None))
    fp = getattr(raw, "_fp", None)
    candidates.append(getattr(getattr(getattr(fp, "fp", None), "raw", None), "_sock", None))
    for sock in candidates:
        if isinstance(sock, socket.socket):
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                continue
            if os.name == "nt":
                # Windows: a shutdown neither wakes a read waiting in another thread nor makes the provider see the
                # connection end, so a cancelled stream could go on (and be billed). Closing the socket does both.
                # (POSIX keeps it open until the reader is done: there a shutdown is enough, and closing a descriptor
                # another thread waits on could let a new file take its number.)
                try:
                    sock.close()
                except OSError:
                    pass
            return


def _iter_available(resp: Any, size: int = 65536) -> Iterator[bytes]:
    """Bytes as they arrive: never waits for a full buffer, whether or not the reply uses chunked encoding."""
    raw = resp.raw
    read1 = getattr(raw, "read1", None)
    if read1 is None:  # older urllib3
        yield from resp.iter_content(chunk_size=1)
        return
    while True:
        data = read1(size, decode_content=True)
        if not data:
            return
        yield data


class _Watch:
    """Closes the response when the owner cancels or the overall deadline passes."""

    def __init__(self, deadline_s: float, cancel_event: Optional[threading.Event],
                 register_cancel_hook: Optional[Callable[[Callable[[], None]], None]]) -> None:
        self.resp: Any = None
        self.lock = threading.Lock()
        self.cancelled = False
        self.deadline_hit = False
        self.closed = False
        self.cancel_event = cancel_event
        self.timer = threading.Timer(max(deadline_s, 0.01), self._deadline)
        self.timer.daemon = True
        if register_cancel_hook is not None:
            register_cancel_hook(self._cancel)

    def start(self) -> None:
        self.timer.start()

    def attach(self, resp: Any) -> None:
        with self.lock:
            self.resp = resp
            if self.cancelled or self.deadline_hit or (self.cancel_event is not None and self.cancel_event.is_set()):
                self.cancelled = self.cancelled or bool(self.cancel_event is not None and self.cancel_event.is_set())
                self._close_locked()

    def _close_locked(self) -> None:
        if self.resp is not None and not self.closed:
            self.closed = True
            _shutdown_socket(self.resp)  # wakes a read blocked in another thread; close() alone may not
            try:
                self.resp.close()
            except Exception:
                pass

    def _cancel(self) -> None:
        with self.lock:
            self.cancelled = True
            self._close_locked()

    def _deadline(self) -> None:
        with self.lock:
            self.deadline_hit = True
            self._close_locked()

    def stop(self) -> None:
        self.timer.cancel()

    def is_cancelled(self) -> bool:
        return self.cancelled or bool(self.cancel_event is not None and self.cancel_event.is_set())


# ---------------------------------------------------------------------------------------------------- base adapter


class ProtocolAdapter:
    kind = ""
    label = ""

    # -- to be provided by each protocol
    def chat_url(self, base_url: str) -> str:
        raise NotImplementedError

    def models_url(self, base_url: str) -> Optional[str]:
        raise NotImplementedError

    def headers(self, api_key: Optional[str], *, streaming: bool) -> Dict[str, str]:
        raise NotImplementedError

    def body(self, *, model_id: str, system_prompt: str, user_prompt: str, max_tokens: int,
             temperature: Optional[float], streaming: bool, options: Dict[str, Any]) -> Dict[str, Any]:
        raise NotImplementedError

    def parse_complete(self, doc: Dict[str, Any], result: ProviderCallResult) -> None:
        raise NotImplementedError

    def handle_event(self, event: str, data: str, result: ProviderCallResult, emit: Callable[[str], None]) -> bool:
        """Applies one stream event. Returns True when the stream says it is finished."""
        raise NotImplementedError

    def parse_models(self, doc: Any) -> List[DiscoveredModel]:
        raise NotImplementedError

    @staticmethod
    def _usage(u: Any, result: ProviderCallResult) -> None:
        return None

    # -- shared
    @staticmethod
    def _check_destination(url: str, api_key: Optional[str], bound_origin: Optional[str]) -> None:
        o = url_origin(url)
        if not o:
            raise AdapterRefused("INVALID_PROVIDER_URL: the provider address is not a valid http(s) address.")
        if api_key and (not bound_origin or o != bound_origin):
            raise AdapterRefused(
                f"KEY_NOT_BOUND_TO_THIS_ADDRESS: the saved key belongs to {bound_origin or 'no address'}, "
                f"not {o}. Nothing was sent."
            )

    def call(
        self,
        *,
        base_url: str,
        api_key: Optional[str],
        bound_origin: Optional[str],
        model_id: str,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int,
        temperature: Optional[float] = None,
        streaming: bool = True,
        options: Optional[Dict[str, Any]] = None,
        timeouts: Optional[Dict[str, float]] = None,
        on_text_delta: Optional[Callable[[str], None]] = None,
        cancel_event: Optional[threading.Event] = None,
        register_cancel_hook: Optional[Callable[[Callable[[], None]], None]] = None,
        before_send: Optional[Callable[[], None]] = None,
    ) -> ProviderCallResult:
        """One request. `before_send` runs last, right before the socket opens (the caller's final authorization)."""
        url = self.chat_url(base_url)
        self._check_destination(url, api_key, bound_origin)
        t = dict(DEFAULT_TIMEOUTS)
        t.update({k: float(v) for k, v in (timeouts or {}).items() if k in DEFAULT_TIMEOUTS and float(v) > 0})
        body = self.body(model_id=model_id, system_prompt=system_prompt, user_prompt=user_prompt,
                         max_tokens=int(max_tokens), temperature=temperature, streaming=streaming,
                         options=dict(options or {}))
        hdrs = self.headers(api_key, streaming=streaming)
        result = ProviderCallResult(outcome="network_error")
        watch = _Watch(t["overall_deadline"], cancel_event, register_cancel_hook)
        started = time.monotonic()
        text_parts: List[str] = []

        def emit(piece: str) -> None:
            if not piece:
                return
            text_parts.append(piece)
            if on_text_delta is not None:
                on_text_delta(piece)

        if before_send is not None:
            before_send()
        if watch.is_cancelled():
            result.outcome = "cancelled"
            result.error = "Stopped before the request was sent."
            return result
        session = _session()
        watch.start()
        try:
            try:
                resp = session.post(
                    url, data=json.dumps(body).encode("utf-8"), headers=hdrs, stream=True,
                    # A read never waits past the overall limit: before the reply's headers arrive there is no
                    # response yet that the watch could close.
                    timeout=(t["connect"], min(max(t["initial_response"], t["stream_inactivity"]), t["overall_deadline"])),
                    allow_redirects=False, proxies=_proxies_for(url),
                )
            except requests.exceptions.RequestException as exc:
                result.connection_established = not _not_connected(exc)
                if watch.deadline_hit:
                    result.outcome, result.error = "timeout", "The overall time limit for this request passed."
                elif isinstance(exc, requests.exceptions.Timeout):
                    result.outcome, result.error = "timeout", redact(exc, api_key)[:400]
                elif watch.is_cancelled():
                    result.outcome, result.error = "cancelled", "Stopped while connecting."
                else:
                    result.outcome, result.error = "network_error", redact(exc, api_key)[:400]
                return result
            result.connection_established = True
            watch.attach(resp)
            result.http_status = int(resp.status_code)
            result.request_id = _request_id(resp)
            if 300 <= resp.status_code < 400:
                result.outcome = "redirect_refused"
                result.error = ("The provider answered with a redirect. Deciplain does not follow redirects, so the "
                                "key and the prompt were not sent anywhere else. Check the provider address.")
                return result
            if resp.status_code < 200 or resp.status_code >= 300:
                try:
                    raw = resp.raw.read(MAX_ERROR_BODY_CHARS * 2, decode_content=True) or b""
                except Exception:
                    raw = b""
                result.outcome = "http_error"
                result.error = redact(raw.decode("utf-8", errors="replace"), api_key)[:MAX_ERROR_BODY_CHARS]
                try:  # some providers report usage on errors too (explicit zero usage = nothing was charged)
                    err_doc = json.loads(raw.decode("utf-8"))
                    if isinstance(err_doc, dict):
                        self._usage(err_doc.get("usage"), result)
                except Exception:
                    pass
                return result
            ctype = str(resp.headers.get("content-type") or "").lower()
            try:
                if streaming and "text/event-stream" in ctype:
                    done = False
                    for ev, data in iter_sse_events(_iter_available(resp)):
                        result.response_started = True
                        result.events += 1
                        if watch.is_cancelled():
                            break
                        if self.handle_event(ev, data, result, emit):
                            done = True
                            break
                    if watch.is_cancelled():
                        result.outcome, result.error = "cancelled", "Stopped by the owner while the reply was arriving."
                    elif watch.deadline_hit:
                        result.outcome, result.error = "timeout", "The overall time limit for this request passed."
                    elif result.outcome == "protocol_error":
                        pass
                    elif done:
                        result.outcome = "completed"
                    else:
                        result.outcome = "protocol_error"
                        result.error = result.error or "The reply stream ended before the provider marked it finished."
                else:
                    raw = resp.content
                    result.response_started = bool(raw)
                    if watch.is_cancelled():
                        result.outcome, result.error = "cancelled", "Stopped by the owner while the reply was arriving."
                    else:
                        try:
                            doc = json.loads(raw.decode("utf-8"))
                        except Exception:
                            result.outcome = "protocol_error"
                            result.error = "The provider's reply was not JSON."
                        else:
                            self.parse_complete(doc, result)
                            if result.outcome != "protocol_error":
                                emit(result.text)
                                result.outcome = "completed"
            except requests.exceptions.RequestException as exc:
                if watch.is_cancelled():
                    result.outcome, result.error = "cancelled", "Stopped by the owner while the reply was arriving."
                elif watch.deadline_hit or isinstance(exc, requests.exceptions.Timeout):
                    result.outcome, result.error = "timeout", (
                        "The overall time limit for this request passed." if watch.deadline_hit
                        else "The provider stopped sending for longer than the inactivity limit.")
                else:
                    result.outcome, result.error = "network_error", redact(exc, api_key)[:400]
            except Exception as exc:  # a broken connection surfaces as different exception types per platform
                if watch.is_cancelled():
                    result.outcome, result.error = "cancelled", "Stopped by the owner while the reply was arriving."
                elif watch.deadline_hit:
                    result.outcome, result.error = "timeout", "The overall time limit for this request passed."
                elif isinstance(exc, (socket.timeout, TimeoutError)) or "Timeout" in type(exc).__name__:
                    result.outcome = "timeout"
                    result.error = "The provider stopped sending for longer than the inactivity limit."
                else:
                    result.outcome, result.error = "network_error", redact(f"{type(exc).__name__}: {exc}", api_key)[:400]
            return result
        finally:
            watch.stop()
            result.upstream_close_attempted = watch.closed
            if text_parts:
                result.text = "".join(text_parts)
            result.elapsed_seconds = round(time.monotonic() - started, 3)
            try:
                session.close()
            except Exception:
                pass

    def discover(self, *, base_url: str, api_key: Optional[str], bound_origin: Optional[str],
                 timeout: float = DISCOVERY_TIMEOUT_SECONDS) -> DiscoveryResult:
        url = self.models_url(base_url)
        if url is None:
            return DiscoveryResult(ok=False, supported=False, error="This provider type has no model list.")
        try:
            self._check_destination(url, api_key, bound_origin)
        except AdapterRefused as exc:
            return DiscoveryResult(ok=False, error=str(exc))
        hdrs = self.headers(api_key, streaming=False)
        session = _session()
        try:
            resp = session.get(url, headers=hdrs, timeout=(min(timeout, 10.0), timeout), allow_redirects=False,
                               proxies=_proxies_for(url))
        except requests.exceptions.RequestException as exc:
            return DiscoveryResult(ok=False, error=redact(exc, api_key)[:300])
        finally:
            session.close()
        if 300 <= resp.status_code < 400:
            return DiscoveryResult(ok=False, http_status=resp.status_code,
                                   error="The provider answered with a redirect, which is not followed.")
        if resp.status_code != 200:
            return DiscoveryResult(ok=False, http_status=resp.status_code,
                                   error=redact(resp.text, api_key)[:300] or f"HTTP {resp.status_code}")
        try:
            models = self.parse_models(resp.json())
        except Exception:
            return DiscoveryResult(ok=False, http_status=200, error="The model list was not in the expected format.")
        return DiscoveryResult(ok=True, models=models, http_status=200)


# ---------------------------------------------------------------------------------------------------- OpenAI-compatible


class OpenAIChatAdapter(ProtocolAdapter):
    """POST {base}/chat/completions — OpenAI, OpenRouter, Ollama, LM Studio, vLLM, llama.cpp and other compatible servers.

    `base_url` includes the version prefix the provider documents (for example https://api.openai.com/v1,
    http://localhost:11434/v1).
    Options: `max_tokens_field` ("max_tokens" | "max_completion_tokens" | "omit"), `stream_usage` (ask for the usage
    chunk with stream_options.include_usage; turn off for servers that reject unknown fields).
    """

    kind = "openai_chat"
    label = "OpenAI-compatible"

    def chat_url(self, base_url: str) -> str:
        return base_url.rstrip("/") + "/chat/completions"

    def models_url(self, base_url: str) -> Optional[str]:
        return base_url.rstrip("/") + "/models"

    def headers(self, api_key: Optional[str], *, streaming: bool) -> Dict[str, str]:
        h = {"Content-Type": "application/json", "Accept": "text/event-stream" if streaming else "application/json",
             "Accept-Encoding": "identity", "User-Agent": USER_AGENT}
        if api_key:
            h["Authorization"] = f"Bearer {api_key}"
        return h

    def body(self, *, model_id: str, system_prompt: str, user_prompt: str, max_tokens: int,
             temperature: Optional[float], streaming: bool, options: Dict[str, Any]) -> Dict[str, Any]:
        b: Dict[str, Any] = {"model": model_id, "messages": [{"role": "system", "content": system_prompt},
                                                             {"role": "user", "content": user_prompt}]}
        field_name = str(options.get("max_tokens_field") or "max_tokens")
        if field_name in ("max_tokens", "max_completion_tokens"):
            b[field_name] = int(max_tokens)
        if temperature is not None:
            b["temperature"] = float(temperature)
        if streaming:
            b["stream"] = True
            if options.get("stream_usage", True):
                b["stream_options"] = {"include_usage": True}
        else:
            b["stream"] = False
        return b

    @staticmethod
    def _usage(u: Any, result: ProviderCallResult) -> None:
        if not isinstance(u, dict):
            return
        usage: Dict[str, int] = {}
        for src, dst in (("prompt_tokens", "input_tokens"), ("completion_tokens", "output_tokens"),
                         ("total_tokens", "total_tokens")):
            v = _int_or_none(u.get(src))
            if v is not None:
                usage[dst] = v
        details = u.get("prompt_tokens_details")
        if isinstance(details, dict) and _int_or_none(details.get("cached_tokens")) is not None:
            usage["cache_read_tokens"] = int(details["cached_tokens"])
        if usage:
            result.usage = usage
        cost = _decimal_string(u.get("cost"))
        if cost is not None:
            result.reported_cost = cost

    def parse_complete(self, doc: Dict[str, Any], result: ProviderCallResult) -> None:
        if not isinstance(doc, dict):
            result.outcome, result.error = "protocol_error", "The reply was not a JSON object."
            return
        if isinstance(doc.get("error"), dict):
            result.outcome = "protocol_error"
            result.error = str(doc["error"].get("message") or "provider error")[:MAX_ERROR_BODY_CHARS]
            return
        choices = doc.get("choices")
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            result.outcome, result.error = "protocol_error", "The reply had no choices."
            return
        msg = choices[0].get("message") or {}
        content = msg.get("content") if isinstance(msg, dict) else None
        result.text = content if isinstance(content, str) else ""
        result.finish_reason = choices[0].get("finish_reason")
        self._usage(doc.get("usage"), result)
        if doc.get("id") and not result.request_id:
            result.request_id = str(doc["id"])[:200]

    def handle_event(self, event: str, data: str, result: ProviderCallResult, emit: Callable[[str], None]) -> bool:
        if data.strip() == "[DONE]":
            return True
        try:
            doc = json.loads(data)
        except Exception:
            result.outcome, result.error = "protocol_error", "A stream event was not JSON."
            return True
        if not isinstance(doc, dict):
            return False
        if isinstance(doc.get("error"), dict):
            result.outcome = "protocol_error"
            result.error = str(doc["error"].get("message") or "provider error")[:MAX_ERROR_BODY_CHARS]
            return True
        if doc.get("id") and not result.request_id:
            result.request_id = str(doc["id"])[:200]
        for ch in doc.get("choices") or []:
            if not isinstance(ch, dict):
                continue
            delta = ch.get("delta") or {}
            if isinstance(delta, dict) and isinstance(delta.get("content"), str):
                emit(delta["content"])
            if ch.get("finish_reason"):
                result.finish_reason = str(ch["finish_reason"])
        self._usage(doc.get("usage"), result)
        return False

    def parse_models(self, doc: Any) -> List[DiscoveredModel]:
        items = doc.get("data") if isinstance(doc, dict) else doc
        if not isinstance(items, list):
            raise ValueError("no model list")
        out: List[DiscoveredModel] = []
        for it in items:
            if not isinstance(it, dict) or not isinstance(it.get("id"), str) or not it["id"].strip():
                continue
            pricing = None
            p = it.get("pricing")
            if isinstance(p, dict):
                prompt, completion = _decimal_string(p.get("prompt")), _decimal_string(p.get("completion"))
                if prompt is not None and completion is not None:
                    # Listed per token by the provider; stored per million tokens, exactly.
                    pricing = {"input_per_mtok": format((Decimal(prompt) * 1_000_000).normalize(), "f"),
                               "output_per_mtok": format((Decimal(completion) * 1_000_000).normalize(), "f"),
                               "source": "provider_listed"}
            ctx = _int_or_none(it.get("context_length"))
            out.append(DiscoveredModel(model_id=it["id"].strip()[:200], display_name=str(it.get("name") or "")[:120],
                                       context_length=ctx, pricing=pricing))
        return out


# ---------------------------------------------------------------------------------------------------- Anthropic


class AnthropicMessagesAdapter(ProtocolAdapter):
    """POST {base}/v1/messages, Anthropic's native protocol (base: https://api.anthropic.com or a compatible gateway)."""

    kind = "anthropic_messages"
    label = "Anthropic Messages"

    def chat_url(self, base_url: str) -> str:
        return base_url.rstrip("/") + "/v1/messages"

    def models_url(self, base_url: str) -> Optional[str]:
        return base_url.rstrip("/") + "/v1/models?limit=1000"

    def headers(self, api_key: Optional[str], *, streaming: bool) -> Dict[str, str]:
        h = {"Content-Type": "application/json", "Accept": "text/event-stream" if streaming else "application/json",
             "Accept-Encoding": "identity", "anthropic-version": ANTHROPIC_VERSION, "User-Agent": USER_AGENT}
        if api_key:
            h["x-api-key"] = api_key
        return h

    def body(self, *, model_id: str, system_prompt: str, user_prompt: str, max_tokens: int,
             temperature: Optional[float], streaming: bool, options: Dict[str, Any]) -> Dict[str, Any]:
        b: Dict[str, Any] = {"model": model_id, "max_tokens": int(max_tokens), "system": system_prompt,
                             "messages": [{"role": "user", "content": user_prompt}]}
        if temperature is not None:
            b["temperature"] = float(temperature)
        if streaming:
            b["stream"] = True
        return b

    @staticmethod
    def _usage(u: Any, result: ProviderCallResult) -> None:
        if not isinstance(u, dict):
            return
        usage = dict(result.usage or {})
        for src, dst in (("input_tokens", "input_tokens"), ("output_tokens", "output_tokens"),
                         ("cache_read_input_tokens", "cache_read_tokens"),
                         ("cache_creation_input_tokens", "cache_write_tokens")):
            v = _int_or_none(u.get(src))
            if v is not None:
                usage[dst] = v
        if usage:
            result.usage = usage

    def parse_complete(self, doc: Dict[str, Any], result: ProviderCallResult) -> None:
        if not isinstance(doc, dict):
            result.outcome, result.error = "protocol_error", "The reply was not a JSON object."
            return
        if doc.get("type") == "error" or isinstance(doc.get("error"), dict):
            err = doc.get("error") or {}
            result.outcome = "protocol_error"
            result.error = str(err.get("message") or "provider error")[:MAX_ERROR_BODY_CHARS]
            return
        blocks = doc.get("content")
        if not isinstance(blocks, list):
            result.outcome, result.error = "protocol_error", "The reply had no content."
            return
        result.text = "".join(b.get("text") or "" for b in blocks if isinstance(b, dict) and b.get("type") == "text")
        result.finish_reason = doc.get("stop_reason")
        if doc.get("id") and not result.request_id:
            result.request_id = str(doc["id"])[:200]
        self._usage(doc.get("usage"), result)

    def handle_event(self, event: str, data: str, result: ProviderCallResult, emit: Callable[[str], None]) -> bool:
        try:
            doc = json.loads(data)
        except Exception:
            result.outcome, result.error = "protocol_error", "A stream event was not JSON."
            return True
        if not isinstance(doc, dict):
            return False
        typ = str(doc.get("type") or event)
        if typ == "message_start":
            msg = doc.get("message") or {}
            if isinstance(msg, dict):
                if msg.get("id") and not result.request_id:
                    result.request_id = str(msg["id"])[:200]
                self._usage(msg.get("usage"), result)
        elif typ == "content_block_delta":
            delta = doc.get("delta") or {}
            if isinstance(delta, dict) and delta.get("type") == "text_delta" and isinstance(delta.get("text"), str):
                emit(delta["text"])
        elif typ == "message_delta":
            delta = doc.get("delta") or {}
            if isinstance(delta, dict) and delta.get("stop_reason"):
                result.finish_reason = str(delta["stop_reason"])
            self._usage(doc.get("usage"), result)
        elif typ == "message_stop":
            return True
        elif typ == "error":
            err = doc.get("error") or {}
            result.outcome = "protocol_error"
            result.error = str(err.get("message") if isinstance(err, dict) else err)[:MAX_ERROR_BODY_CHARS]
            return True
        return False

    def parse_models(self, doc: Any) -> List[DiscoveredModel]:
        items = doc.get("data") if isinstance(doc, dict) else None
        if not isinstance(items, list):
            raise ValueError("no model list")
        return [DiscoveredModel(model_id=it["id"].strip()[:200], display_name=str(it.get("display_name") or "")[:120])
                for it in items if isinstance(it, dict) and isinstance(it.get("id"), str) and it["id"].strip()]


ADAPTERS: Dict[str, ProtocolAdapter] = {a.kind: a for a in (OpenAIChatAdapter(), AnthropicMessagesAdapter())}


def adapter_for(kind: str) -> ProtocolAdapter:
    try:
        return ADAPTERS[kind]
    except KeyError:
        raise AdapterRefused(f"UNKNOWN_ADAPTER: {kind!r}.") from None
