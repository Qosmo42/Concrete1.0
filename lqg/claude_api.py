"""Ask Claude through Anthropic's Messages API with the official `anthropic` package (pip install anthropic).

Credentials: --api-key, else ANTHROPIC_API_KEY, else the profile saved by `ant auth login`. Billed per token
to the Anthropic Console account, not a Claude plan. Each question is one request with no system prompt.
Current Claude models reject temperature and seed, so neither is sent.
"""
import threading
import time

from lqg.claude_code import PlanLimit

NAME = "claude-api"
LABEL = "Claude API"
EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"]
STOP = {"end_turn": "stop", "max_tokens": "length", "stop_sequence": "stop"}
_lock = threading.Lock()
_client = {}


class NotReady(RuntimeError):
    """Missing package, missing or rejected credentials, or a setting the model refuses: asking again won't help."""


def is_target(text) -> bool:
    return (text or "").strip().lower() in (NAME, "anthropic", "anthropic-api")


def _sdk():
    try:
        import anthropic
    except ImportError:
        raise NotReady("the `anthropic` Python package is not installed (pip install anthropic)") from None
    return anthropic


def client(api_key=None, timeout=1800):
    """One shared client per key and timeout. It retries rate limits and overload itself, with backoff."""
    anthropic = _sdk()
    key = (api_key, timeout)
    with _lock:
        if key not in _client:
            _client[key] = anthropic.Anthropic(api_key=api_key, timeout=float(timeout), max_retries=8) if api_key \
                else anthropic.Anthropic(timeout=float(timeout), max_retries=8)
        return _client[key]


def list_models(api_key=None):
    try:
        return [m.id for m in client(api_key, 60).models.list(limit=100)]
    except Exception as e:  # noqa: BLE001 - reported to the user as "not ready"
        raise _classify(e) from None


def request(model, prompt, effort, max_tokens):
    """The request body. Thinking stays on (adaptive, with readable summaries) unless effort is 'none'."""
    body = {"model": model, "max_tokens": max_tokens or 32768, "messages": [{"role": "user", "content": prompt}]}
    if effort == "none":  # Claude Sonnet 5.5 turns thinking off this way; models that can't turn it off answer 400
        body["thinking"] = {"type": "between_tools"} if model.startswith("claude-sonnet-5-5") else {"type": "disabled"}
    else:
        body["thinking"] = {"type": "adaptive", "display": "summarized"}
        if effort:
            body["output_config"] = {"effort": effort}
    return body


def chat(model, prompt, *, effort=None, max_tokens=None, api_key=None, timeout=1800):
    t0 = time.monotonic()
    try:
        # Streamed, so long answers are not cut off by HTTP timeouts; the SDK assembles the final message.
        with client(api_key, timeout).messages.stream(**request(model, prompt, effort, max_tokens)) as s:
            msg = s.get_final_message()
    except Exception as e:  # noqa: BLE001
        raise _classify(e) from None
    return dict(parse(msg, max_tokens), elapsed_s=round(time.monotonic() - t0, 3))


def parse(msg, max_tokens=None):
    """Turn a Message into the same record client.chat returns."""
    text = "".join(b.text for b in msg.content if b.type == "text")
    thinking = "\n".join(getattr(b, "thinking", "") or "" for b in msg.content if b.type == "thinking")
    u = msg.usage
    details = getattr(u, "output_tokens_details", None)
    return {
        "answer": text,
        "reasoning": thinking,
        "finish_reason": STOP.get(msg.stop_reason, msg.stop_reason),  # 'refusal' is kept as is
        "prompt_tokens": sum(getattr(u, k, 0) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")),
        "completion_tokens": u.output_tokens,
        "reasoning_tokens": getattr(details, "thinking_tokens", None) if details else None,
        "served_model": msg.model,
        "system_fingerprint": None,
        "elapsed_s": None,  # filled in by the caller
    }


def _classify(e):
    """Map SDK errors: credits/spend limits pause the run; auth and bad settings stop it; the rest are retried."""
    anthropic = _sdk()
    text = str(getattr(e, "message", None) or e)
    low = text.lower()
    if isinstance(e, (anthropic.PaymentRequiredError, anthropic.EnforcedSpendLimitReachedError,
                      anthropic.ContractSpendLimitReachedError)) or "credit balance" in low:
        return PlanLimit(text[:300])
    if isinstance(e, (anthropic.AuthenticationError, anthropic.PermissionDeniedError, anthropic.CredentialsError)) \
            or (isinstance(e, TypeError) and "authentication" in low):
        return NotReady(f"the API key or login was not accepted ({text[:200]}). Set ANTHROPIC_API_KEY, "
                        "pass --api-key, or run `ant auth login`")
    if isinstance(e, (anthropic.BadRequestError, anthropic.NotFoundError)):
        return NotReady(text[:300])
    return OSError(f"{type(e).__name__}: {text[:300]}")
