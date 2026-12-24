"""Minimal OpenAI-compatible client (standard library only)."""
import json
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

from lqg.claude_code import PlanLimit


def normalize_base_url(raw: str, port: str | int | None) -> list[str]:
    """Turn user input ('host', 'host:port', 'https://host/v1', ...) into candidate base URLs ending in /v1.
    Without a scheme, https is tried first, then http."""
    raw = raw.strip().rstrip("/")
    schemes = [""] if "://" in raw else ["https://", "http://"]
    out = []
    for s in schemes:
        u = urllib.parse.urlsplit(s + raw)
        host = u.hostname or ""
        if ":" in host:  # IPv6 literal
            host = f"[{host}]"
        p = str(port).strip() if port not in (None, "") else (str(u.port) if u.port else "")
        netloc = host + (f":{p}" if p else "")
        path = u.path.rstrip("/")
        if not path.endswith("/v1"):
            path = path + "/v1"
        out.append(urllib.parse.urlunsplit((u.scheme, netloc, path, "", "")))
    return out


def _req(url, body=None, api_key=None, timeout=30):
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout, context=ssl.create_default_context()) as r:
        return json.load(r)


def list_models(base_url, api_key=None, timeout=20):
    return _req(base_url + "/models", api_key=api_key, timeout=timeout).get("data", [])


# Sampling fields a llama.cpp-style /props page reports. Radiance (Brilliance) and llama-server
# both offer it; hosted services don't.
SAMPLING_KEYS = ("temperature", "top_k", "top_p", "min_p", "typical_p", "top_n_sigma", "presence_penalty",
                 "frequency_penalty", "repeat_penalty", "repeat_last_n", "dry_multiplier", "xtc_probability",
                 "mirostat", "seed", "n_predict")


def server_sampling(base_url, api_key=None, timeout=15):
    """The default sampling settings the server says it applies to requests that don't set them.

    Returns {"engine": ..., "params": {...}}, or None when the server offers no /props page.
    These are the defaults at the moment of asking: a value the grader sends still wins.
    """
    root = base_url.rstrip("/")
    root = root[:-3] if root.endswith("/v1") else root
    try:
        p = _req(root + "/props", api_key=api_key, timeout=timeout)
    except Exception:
        return None
    if not isinstance(p, dict):
        return None
    dgs = p.get("default_generation_settings") or {}
    params = dgs.get("params") if isinstance(dgs.get("params"), dict) else dgs
    out = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in (params or {}).items() if k in SAMPLING_KEYS}
    if not out:
        return None
    return {"engine": p.get("build_info"), "params": out}


class AuthRequired(ConnectionError):
    """The server answered but rejected the request (HTTP 401/403): an API key is needed or wrong."""


def probe(candidates, api_key=None):
    """Return (base_url, models) for the first candidate that answers /models."""
    errs = []
    for c in candidates:
        try:
            return c, list_models(c, api_key)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise AuthRequired(f"server rejected the request (HTTP {e.code}): "
                                   + ("the API key was not accepted" if api_key else "it needs an API key"))
            errs.append(f"{c}: {e}")
        except (urllib.error.URLError, OSError, ValueError, json.JSONDecodeError) as e:
            errs.append(f"{c}: {e}")
    raise ConnectionError("no endpoint answered:\n  " + "\n  ".join(errs))


OPENAI_URL = "https://api.openai.com/v1"


def is_openai(text) -> bool:
    return (text or "").strip().lower() in ("openai", "openai-api")


def _retry_after(e, attempt):
    try:
        return min(120.0, max(1.0, float(e.headers.get("retry-after") or 0)))
    except (TypeError, ValueError, AttributeError):
        pass
    return min(120.0, 5.0 * 2 ** attempt)


def chat(base_url, model, prompt, *, effort=None, max_tokens=None, temperature=None, seed=None,
         extra_body=None, api_key=None, timeout=1800, token_field="max_tokens"):
    """token_field: OpenAI's own API wants max_completion_tokens; most local servers want max_tokens."""
    body = {"model": model, "messages": [{"role": "user", "content": prompt}]}
    if temperature is not None:
        body["temperature"] = temperature
    if seed is not None:
        body["seed"] = seed
    if effort:
        body["reasoning_effort"] = effort
    if max_tokens:
        body[token_field] = max_tokens
    if extra_body:
        body.update(extra_body)
    for attempt in range(8):  # "too many requests": wait as the server asks (or back off), then try again
        t0 = time.monotonic()
        try:
            data = _req(base_url + "/chat/completions", body, api_key, timeout)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            detail = e.read().decode(errors="replace")[:400]
            if "insufficient_quota" in detail or "billing" in detail.lower():
                raise PlanLimit(f"the API account is out of credit or over its spending limit: {detail}") from None
            if attempt == 7:
                raise
            time.sleep(_retry_after(e, attempt))
    elapsed = time.monotonic() - t0
    ch = data["choices"][0]
    msg = ch.get("message") or {}
    usage = data.get("usage") or {}
    return {
        "answer": msg.get("content") or "",
        "reasoning": msg.get("reasoning_content") or msg.get("reasoning") or "",
        "finish_reason": ch.get("finish_reason"),
        # No tools are ever offered; some servers still parse a call the model makes up and move it out of the answer.
        "tool_calls": [str((c.get("function") or {}).get("name") or "unnamed tool") for c in msg.get("tool_calls") or []],
        "prompt_tokens": usage.get("prompt_tokens"),
        "completion_tokens": usage.get("completion_tokens"),
        "reasoning_tokens": (usage.get("completion_tokens_details") or {}).get("reasoning_tokens"),
        "served_model": data.get("model"),
        "system_fingerprint": data.get("system_fingerprint"),
        "elapsed_s": round(elapsed, 3),
    }
