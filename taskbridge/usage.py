"""Subscription usage: limits, reset times and whether a subscription still works.

Accounts are polled by the node: periodically, right after each window reset,
and soon after a task fails with a quota-like error. The endpoints are the ones
the CLIs themselves use (undocumented): every failure is tolerated and only the
HTTP status is kept, never a token or a response body.
"""

from __future__ import annotations

import glob
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Callable

CODEX_URL = os.environ.get("TASKBRIDGE_CODEX_USAGE_URL", "https://chatgpt.com/backend-api/wham/usage")
CLAUDE_URL = os.environ.get("TASKBRIDGE_CLAUDE_USAGE_URL", "https://api.anthropic.com/api/oauth/usage")
# A quota/billing failure in a task result: the account is set aside until the next check.
QUOTA_ERROR = re.compile(r"\b429\b|rate[ _-]?limit|usage[ _-]limit|quota|limit[ _-]reached|out of credits|"
                         r"insufficient[ _-](?:credit|balance|funds)|\b402\b|payment required|subscription (?:has )?(?:expired|ended)|provider\.go-access", re.I)
# model prefix -> account per adapter ("" matches every model); unmapped models use "<target>:<provider>"
DEFAULT_ACCOUNTS = {"codex": {"": "codex"}, "claude": {"": "claude"}, "opencode": {"claude-agent/": "claude"},
                    "agy": {"": "agy"}}


def iso(ts: float | None) -> str | None:
    return datetime.fromtimestamp(ts, timezone.utc).isoformat(timespec="seconds") if ts else None


def account_for(model: str, mapping: dict[str, str], target: str) -> str:
    prefixes = [p for p in mapping if model.startswith(p)]
    if prefixes:
        return mapping[max(prefixes, key=len)]
    return f"{target}:{model.split('/', 1)[0] if '/' in model else model or 'default'}"


def _get(url: str, headers: dict[str, str]) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": "taskbridge", "Accept": "application/json", **headers})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read())


def _record(windows: list[dict[str, Any]], limited: bool, source: str, plan: str | None = None) -> dict[str, Any]:
    until = max((w["resets_at"] for w in windows if w["used_percent"] >= 100 and w["resets_at"]), default=None)
    return {"status": "limited" if limited or until else "available", "until": until if limited or until else None,
            "plan": plan, "windows": windows, "source": source, "error": ""}


def codex_usage() -> dict[str, Any]:
    tokens = json.load(open(os.path.expanduser("~/.codex/auth.json")))["tokens"]
    data = _get(CODEX_URL, {"Authorization": f"Bearer {tokens['access_token']}", "ChatGPT-Account-Id": tokens["account_id"]})
    limit = data.get("rate_limit") or {}
    windows = [{"name": name.replace("_window", ""), "used_percent": w.get("used_percent", 0),
                "window_minutes": (w.get("limit_window_seconds") or 0) // 60, "resets_at": iso(w.get("reset_at"))}
               for name in ("primary_window", "secondary_window") if (w := limit.get(name))]
    return _record(windows, bool(limit.get("limit_reached")) or limit.get("allowed") is False, "api", data.get("plan_type"))


def codex_sessions() -> dict[str, Any]:
    """Offline fallback: the last rate_limits event Codex wrote in its session logs."""
    files = sorted(glob.glob(os.path.expanduser("~/.codex/sessions/**/*.jsonl"), recursive=True), key=os.path.getmtime)
    for path in reversed(files[-5:]):
        last = None
        with open(path, errors="replace") as handle:
            for line in handle:
                if '"rate_limits"' in line:
                    last = (json.loads(line).get("payload") or {}).get("rate_limits") or last
        if last:
            windows = [{"name": name, "used_percent": w.get("used_percent", 0), "window_minutes": w.get("window_minutes"),
                        "resets_at": iso(w.get("resets_at"))} for name in ("primary", "secondary") if (w := last.get(name))]
            record = _record(windows, False, "codex session log", last.get("plan_type"))
            record["as_of"] = iso(os.path.getmtime(path))
            return record
    raise RuntimeError("no rate_limits in ~/.codex/sessions")


def claude_usage() -> dict[str, Any]:
    oauth = json.load(open(os.path.expanduser("~/.claude/.credentials.json")))["claudeAiOauth"]
    data = _get(CLAUDE_URL, {"Authorization": f"Bearer {oauth['accessToken']}", "anthropic-beta": "oauth-2025-04-20"})
    windows, locked = [], False
    for name, minutes in (("five_hour", 300), ("seven_day", 10080)):
        if w := data.get(name):
            windows.append({"name": name, "used_percent": w.get("utilization") or 0, "window_minutes": minutes,
                            "resets_at": w.get("resets_at")})
            locked = locked or bool(w.get("locked_reason"))
    return _record(windows, locked, "api", oauth.get("subscriptionType"))


def agy_usage() -> dict[str, Any]:
    """`agy usage` lines: <models>\t<Weekly|Five Hour> Limit Remaining\t<n>%\t<reset ISO>."""
    raw = subprocess.run(["agy", "usage"], capture_output=True, text=True, timeout=60, check=True).stdout
    windows = []
    for line in raw.splitlines():
        cols = line.split("\t")
        if len(cols) == 4 and cols[2].endswith("%"):
            windows.append({"name": cols[1].replace(" Limit Remaining", "").lower().replace(" ", "_"),
                            "used_percent": 100 - float(cols[2][:-1]),
                            "resets_at": datetime.fromisoformat(cols[3].replace("Z", "+00:00")).isoformat(timespec="seconds")})
    if not windows:
        raise RuntimeError("agy usage printed no limits")
    return _record(windows, False, "agy usage")


PROBES: dict[str, list[Callable[[], dict[str, Any]]]] = {"codex": [codex_usage, codex_sessions], "claude": [claude_usage],
                                                         "agy": [agy_usage]}


def check(account: str) -> dict[str, Any]:
    """Never raises. 402/403/429 = subscription unusable; other failures = unknown (still routable)."""
    errors, status = [], "unknown"
    for probe in PROBES.get(account, []):
        try:
            return {**probe(), "checked_at": iso(time.time()), "error": "; ".join(errors)}
        except urllib.error.HTTPError as exc:
            errors.append(f"{probe.__name__}: HTTP {exc.code}")
            if exc.code in (402, 403, 429):
                status = "unavailable"
                break  # a definite answer: do not let a stale log override it
        except Exception as exc:
            errors.append(f"{probe.__name__}: {type(exc).__name__}")
    if not PROBES.get(account):
        errors.append("no usage endpoint for this account")
    return {"status": status, "until": None, "windows": [], "source": "none", "checked_at": iso(time.time()),
            "error": "; ".join(errors)}


def next_check(record: dict[str, Any], now: float, period_s: float) -> float:
    """Periodic, but right after the next window reset if that comes first."""
    resets = [datetime.fromisoformat(w["resets_at"]).timestamp() for w in record.get("windows", []) if w.get("resets_at")]
    future = [r + 60 for r in resets if r + 60 > now]
    return min([now + period_s, *future])


def blocked(record: dict[str, Any] | None, now: float | None = None) -> str:
    """Why routing must avoid this account now ('' if usable)."""
    if not record:
        return ""
    if record.get("status") == "unavailable":
        return f"unavailable ({record.get('error') or 'failed check'})"
    if record.get("status") == "limited" and record.get("until") and \
            datetime.fromisoformat(record["until"]).timestamp() > (now or time.time()):
        return f"limited until {record['until']}"
    return ""


# A login/auth failure: like a quota error, a reason to retry the task elsewhere (fallback).
AUTH_ERROR = re.compile(r"\b401\b|\b403\b|unauthori[sz]ed|forbidden|not logged in|log[ -]?in (?:required|expired)|"
                        r"authentication (?:failed|required|error)|invalid (?:api[ _-]?)?key|token (?:has )?expired", re.I)
# Model names that mark a cheaper/faster tier; everything else is "strong". Overridable per target (routing.tiers).
FAST_MODEL = re.compile(r"(?<![a-z])(?:flash|mini|nano|haiku|lite|small|fast|free|pickle)(?![a-z])", re.I)  # not "gemini"


def tier(model: str, overrides: dict[str, str] | None = None) -> str:
    overrides = overrides or {}
    for key in (model, model.rsplit("/", 1)[-1], model.rsplit(":", 1)[-1]):
        if key in overrides:
            return overrides[key]
    return "fast" if FAST_MODEL.search(model or "") else "strong"


def normalize(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Harness usage reports differ; keep tokens in/out and cost when present."""
    raw = raw or {}
    pick = lambda *keys: next((raw[k] for k in keys if isinstance(raw.get(k), (int, float))), None)
    tokens_in = pick("input_tokens", "input", "prompt_tokens")
    tokens_out = pick("output_tokens", "output", "completion_tokens")
    cost = pick("total_cost_usd", "cost_usd", "cost")
    return {k: v for k, v in (("tokens_in", tokens_in), ("tokens_out", tokens_out), ("cost_usd", cost)) if v is not None}
