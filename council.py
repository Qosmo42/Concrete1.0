#!/usr/bin/env python3
"""AI Council — free prototype.

Sends one prompt to several free AI models in parallel and prints their
answers as JSON. The calling agent (Muse) then compares the answers and
writes the final combined answer for Goutham.

Default provider is the Kilo AI Gateway's keyless free lane: no account,
no API key, no signup (free models only, ~200 requests/hour per IP).
An OpenRouter provider is kept as an option; its key lives in Muse's
Secure Vault (connector ``custom.openrouter``), never in this file.
"""

import argparse
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")

PROVIDERS = {
    "kilo": {
        "chat_url": "https://api.kilo.ai/api/gateway/chat/completions",
        "models_url": "https://api.kilo.ai/api/gateway/models",
        "keyless": True,
    },
    "openrouter": {
        "chat_url": "https://openrouter.ai/api/v1/chat/completions",
        "models_url": "https://openrouter.ai/api/v1/models",
        "keyless": False,
        "connector": "custom.openrouter",
        "allowed_hosts": ["openrouter.ai"],
    },
}

# Three diverse free models, verified zero-priced on the Kilo gateway
# catalogue on 2026-12-17. Free IDs rotate often — run
# --check-free-models to verify, and override with --models if needed.
DEFAULT_MODELS = [
    "nvidia/nemotron-3-ultra-550b-a55b:free",   # NVIDIA, strong reasoning
    "z-ai/glm-5.3:free",                        # Z.ai
    "upstage/solar-mini-4-5-free",              # Upstage, fast
]

SYSTEM_PROMPT = (
    "You are one member of an AI council. Answer the user's prompt directly, "
    "accurately and completely, but without padding. If you are unsure about "
    "a fact, say so plainly instead of guessing."
)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def _open(request, timeout=180):
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:400]
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc


def _post_chat(provider, model, prompt, max_tokens):
    cfg = PROVIDERS[provider]
    body = json.dumps({
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "max_tokens": max_tokens,
    }).encode("utf-8")
    request = urllib.request.Request(
        cfg["chat_url"],
        data=body,
        headers={"Content-Type": "application/json", "X-Title": "AI Council"},
        method="POST",
    )
    if not cfg["keyless"]:
        from dynamic_credentials import add_surrogate_to_request
        add_surrogate_to_request(
            request, cfg["connector"], allowed_hosts=cfg["allowed_hosts"]
        )
    return _open(request)


def _extract_text(payload):
    if payload.get("error"):
        raise ValueError(f"provider error: {str(payload['error'])[:300]}")
    choices = payload.get("choices") or []
    if not choices:
        raise ValueError(f"no choices in response: {str(payload)[:300]}")
    content = (choices[0].get("message") or {}).get("content")
    if isinstance(content, list):  # some models return content parts
        content = "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    if not content:
        raise ValueError(f"empty answer in response: {str(payload)[:300]}")
    return content.strip()


def ask_model(provider, model, prompt, max_tokens, mock=False):
    started = time.time()
    result = {"model": model, "ok": False, "answer": None, "error": None}
    try:
        if mock:
            time.sleep(0.05)
            result["answer"] = f"[mock answer from {model}] Prompt received: {prompt[:80]}"
            result["usage"] = {"prompt_tokens": 0, "completion_tokens": 0, "cost": 0}
        else:
            payload = _post_chat(provider, model, prompt, max_tokens)
            result["answer"] = _extract_text(payload)
            result["served_by"] = payload.get("model", model)
            result["usage"] = payload.get("usage")
        result["ok"] = True
    except Exception as exc:  # one model failing must not sink the council
        result["error"] = f"{type(exc).__name__}: {exc}"
    result["latency_s"] = round(time.time() - started, 2)
    return result


def check_free_models(provider):
    """List current zero-priced model IDs from the provider's catalogue."""
    request = urllib.request.Request(
        PROVIDERS[provider]["models_url"], headers={"Accept": "application/json"}
    )
    payload = _open(request, timeout=60)
    free_ids = []
    for m in payload.get("data", []):
        pricing = m.get("pricing") or {}
        if str(pricing.get("prompt")) in ("0", "0.0") and \
                str(pricing.get("completion")) in ("0", "0.0"):
            free_ids.append(m["id"])
    free_ids.sort()
    return {
        "provider": provider,
        "free_models": free_ids,
        "defaults_still_free": {m: m in free_ids for m in DEFAULT_MODELS},
    }


def main():
    parser = argparse.ArgumentParser(description="AI Council free prototype")
    parser.add_argument("prompt", nargs="?", help="the prompt to send to the council")
    parser.add_argument("--provider", choices=sorted(PROVIDERS), default="kilo",
                        help="kilo = keyless free lane (default); openrouter = needs vault key")
    parser.add_argument("--models", help="comma-separated model IDs (default: 3 free models)")
    # Reasoning models spend tokens thinking before answering; 1200 was
    # too small and produced empty answers, so default generously.
    parser.add_argument("--max-tokens", type=int, default=4000)
    parser.add_argument("--mock", action="store_true", help="offline test, no API calls")
    parser.add_argument("--no-history", action="store_true",
                        help="do not append this run to local history.jsonl")
    parser.add_argument("--check-free-models", action="store_true",
                        help="list current free model IDs and exit")
    args = parser.parse_args()

    if args.check_free_models:
        print(json.dumps(check_free_models(args.provider), indent=2))
        return 0

    if not args.prompt:
        parser.error("a prompt is required (or use --check-free-models)")

    models = [m.strip() for m in args.models.split(",") if m.strip()] \
        if args.models else DEFAULT_MODELS

    results = {}
    with ThreadPoolExecutor(max_workers=len(models)) as pool:
        futures = {
            pool.submit(ask_model, args.provider, m, args.prompt,
                        args.max_tokens, args.mock): m
            for m in models
        }
        for future in as_completed(futures):
            results[futures[future]] = future.result()

    ordered = [results[m] for m in models]
    run = {
        "prompt": args.prompt,
        "provider": args.provider,
        "models_asked": models,
        "models_answered": sum(1 for r in ordered if r["ok"]),
        "results": ordered,
    }
    if not args.no_history and not args.mock:
        # Local-only history so past council runs survive the chat and a
        # future UI has something to show. Never sent anywhere.
        history_path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                    "history.jsonl")
        entry = {"ts": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                 **run}
        try:
            with open(history_path, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except OSError:
            pass  # history is best-effort; never sink a finished run
    print(json.dumps(run, indent=2, ensure_ascii=False))
    return 0 if any(r["ok"] for r in ordered) else 1


if __name__ == "__main__":
    raise SystemExit(main())
