"""Thin wrapper around Ollama: streaming chat with tools, JSON generation, health checks."""
import json
import re

import requests

import config


class Stopped(Exception):
    """The user pressed Stop while the model was working."""


_client = None


def _cli():
    global _client
    if _client is None:
        import ollama
        _client = ollama.Client(host=config.OLLAMA_HOST)
    return _client


def _g(obj, key, default=None):
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _options(temperature=None, num_predict=None):
    opts = {"num_ctx": config.OLLAMA_NUM_CTX,
            "temperature": config.OLLAMA_TEMPERATURE if temperature is None else temperature}
    if num_predict:
        opts["num_predict"] = num_predict
    return opts


# ------------------------------------------------------------------ health
def health():
    """(ok, message) -- is Ollama up and is our model installed?"""
    try:
        r = requests.get(f"{config.OLLAMA_HOST}/api/tags", timeout=3)
        r.raise_for_status()
        names = [m.get("name", "") for m in r.json().get("models", [])]
    except Exception:
        return False, "Ollama isn't running - start the Ollama app (or run `ollama serve`)."
    if config.OLLAMA_MODEL not in names:
        have = ", ".join(names[:4]) or "none"
        return False, f"Model not installed - run: ollama pull {config.OLLAMA_MODEL}  (installed: {have})"
    return True, f"Connected - {config.OLLAMA_MODEL}"


def warm_up():
    _cli().chat(model=config.OLLAMA_MODEL, messages=[{"role": "user", "content": "hi"}],
                options=_options(num_predict=1), keep_alive=config.OLLAMA_KEEP_ALIVE)


def friendly_error(e):
    """One short, speakable sentence -- never a stack trace."""
    msg = str(e)
    low = msg.lower()
    if any(k in low for k in ("connection", "11434", "refused", "connect")):
        return "I can't reach my language model. Please make sure Ollama is running."
    if "not found" in low and "model" in low:
        return f"My language model isn't installed. Run: ollama pull {config.OLLAMA_MODEL}"
    if "does not support tools" in low:
        return "This model doesn't support tool use. Try qwen2.5 or llama3.1."
    if "out of memory" in low or "cuda" in low:
        return "The model ran out of GPU memory. Close other GPU-heavy apps and try again."
    return "Something went wrong: " + msg.replace("\n", " ")[:140]


# -------------------------------------------------------------------- chat
_TOOLCALL_RE = re.compile(r"<tool_call>\s*(\{.*?\})\s*</tool_call>", re.S)


def _read_calls(raw):
    calls = []
    for tc in raw or []:
        fn = _g(tc, "function", tc)
        name = _g(fn, "name")
        args = _g(fn, "arguments") or {}
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except Exception:
                args = {}
        if name:
            calls.append({"name": name, "arguments": dict(args)})
    return calls


def _extract_text_calls(content, valid_names):
    """Some models print the tool call as text instead of using the tool-call channel."""
    calls = []
    candidates = [m.group(1) for m in _TOOLCALL_RE.finditer(content)]
    if not candidates:
        s = re.sub(r"^```(?:json)?|```$", "", content.strip(), flags=re.M).strip()
        if s.startswith(("{", "[")):
            candidates = [s]
    for cand in candidates:
        try:
            obj = json.loads(cand)
        except Exception:
            continue
        for item in (obj if isinstance(obj, list) else [obj]):
            if isinstance(item, dict) and item.get("name") in valid_names:
                args = item.get("arguments") or item.get("parameters") or {}
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except Exception:
                        args = {}
                calls.append({"name": item["name"], "arguments": dict(args)})
    return calls


def _consume(stream, on_text, should_stop):
    parts, calls = [], []
    try:
        for chunk in stream:
            if should_stop and should_stop():
                raise Stopped()
            msg = _g(chunk, "message")
            piece = _g(msg, "content") or ""
            if piece:
                parts.append(piece)
                if on_text:
                    on_text(piece)
            calls.extend(_read_calls(_g(msg, "tool_calls")))
    finally:
        close = getattr(stream, "close", None)
        if close:
            try:
                close()
            except Exception:
                pass
    return "".join(parts), calls


def chat(messages, tools=None, on_text=None, should_stop=None, temperature=None):
    """Streams a reply. Returns {"content": str, "tool_calls": [{"name", "arguments"}]}."""
    kwargs = dict(model=config.OLLAMA_MODEL, messages=messages, options=_options(temperature),
                  keep_alive=config.OLLAMA_KEEP_ALIVE)
    if tools:
        kwargs["tools"] = tools
    try:
        content, calls = _consume(_cli().chat(stream=True, **kwargs), on_text, should_stop)
    except Stopped:
        raise
    except Exception as e:
        if tools and "stream" in str(e).lower():          # older Ollama: no streaming with tools
            resp = _cli().chat(**kwargs)
            msg = _g(resp, "message")
            content = _g(msg, "content") or ""
            calls = _read_calls(_g(msg, "tool_calls"))
            if content and on_text:
                on_text(content)
        else:
            raise
    if tools and not calls:
        names = {t["function"]["name"] for t in tools}
        calls = _extract_text_calls(content, names)
        if calls:
            content = _TOOLCALL_RE.sub("", content).strip()
            if content.lstrip().startswith(("{", "[", "```")):
                content = ""
    return {"content": content, "tool_calls": calls}


def complete(prompt, system=None, temperature=0.3, num_predict=None):
    """One-shot text completion (no tools, no streaming)."""
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    resp = _cli().chat(model=config.OLLAMA_MODEL, messages=messages,
                       options=_options(temperature, num_predict), keep_alive=config.OLLAMA_KEEP_ALIVE)
    return (_g(_g(resp, "message"), "content") or "").strip()


def generate_json(prompt, schema, system=None, temperature=0.4, num_predict=4000):
    """Ask for JSON matching `schema` (constrained decoding when Ollama supports it)."""
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    last = None
    for fmt in (schema, "json"):
        try:
            resp = _cli().chat(model=config.OLLAMA_MODEL, messages=messages, format=fmt,
                               options=_options(temperature, num_predict), keep_alive=config.OLLAMA_KEEP_ALIVE)
            return json.loads(_g(_g(resp, "message"), "content") or "")
        except Exception as e:
            last = e
            if fmt == "json" or isinstance(e, (ConnectionError,)):
                break
    raise ValueError(f"The model didn't return usable JSON ({last})")


def json_chat(messages, schema, temperature=0.1, num_predict=500):
    """Constrained JSON answer: the model CANNOT reply with anything but valid JSON matching `schema`."""
    last = None
    for fmt in (schema, "json"):
        try:
            resp = _cli().chat(model=config.OLLAMA_MODEL, messages=messages, format=fmt,
                               options=_options(temperature, num_predict), keep_alive=config.OLLAMA_KEEP_ALIVE)
            return json.loads(_g(_g(resp, "message"), "content") or "")
        except json.JSONDecodeError as e:
            last = e
        except Exception as e:
            last = e
            if fmt == "json":
                raise
    raise ValueError(f"The model didn't return usable JSON ({last})")
