"""Ask Claude through the locally installed Claude Code command (`claude -p`) and its saved login.

Every question is a fresh session in an empty folder: no tools, no project files, no settings, no memory,
and a one-line system prompt. Claude Code still adds a few hundred tokens of its own instructions.
Temperature and seed cannot be set this way.
"""
import json
import os
import shutil
import subprocess
import tempfile

NAME = "claude-code"
MODELS = ["sonnet", "opus", "haiku", "fable"]
EFFORTS = ["low", "medium", "high", "xhigh", "max"]
MAX_OUTPUT = 128000
SYSTEM = "Answer the user's message."
_KEEP = ("CLAUDE_CONFIG_DIR", "CLAUDE_CODE_OAUTH_TOKEN")


class PlanLimit(RuntimeError):
    """The Claude plan's usage limit is reached; asking more questions now is pointless."""


def is_target(text) -> bool:
    return (text or "").strip().lower() in (NAME, "claude")


def _env(max_tokens):
    # Drop the variables of a surrounding Claude Code session, and API keys: they would bill the API, not the login.
    env = {k: v for k, v in os.environ.items() if k in _KEEP or not k.startswith(("CLAUDE", "ANTHROPIC_"))}
    if max_tokens:
        env["CLAUDE_CODE_MAX_OUTPUT_TOKENS"] = str(min(max_tokens, MAX_OUTPUT))
    return env


def chat(model, prompt, *, effort=None, max_tokens=None, timeout=1800):
    exe = shutil.which("claude")
    if not exe:
        raise OSError("the `claude` command is not installed or not on PATH")
    cmd = [exe, "-p", "--model", model, "--tools", "", "--system-prompt", SYSTEM, "--setting-sources", "",
           "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "json"]
    if effort:
        cmd += ["--effort", effort]
    with tempfile.TemporaryDirectory(prefix="lqg-") as cwd:
        try:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=cwd, env=_env(max_tokens), timeout=timeout)
        except subprocess.TimeoutExpired:
            raise OSError(f"no answer within {timeout} s") from None
    return parse(p.stdout, p.stderr, max_tokens)


def parse(stdout, stderr="", max_tokens=None):
    """Turn Claude Code's JSON result into the same record client.chat returns."""
    try:
        d = json.loads(stdout.strip().splitlines()[-1])
    except (IndexError, ValueError):
        raise OSError(f"claude gave no result: {(stderr or stdout).strip()[-300:]}") from None
    text = d.get("result") or ""
    if d.get("is_error"):
        if d.get("api_error_status") == 429 or "limit" in text.lower():
            raise PlanLimit(text[:300] or "usage limit reached")
        raise OSError(f"claude: {text[:300] or d.get('subtype')}")
    u = d.get("usage") or {}
    used = d.get("modelUsage") or {}
    out = u.get("output_tokens")
    # At the token limit Claude Code quietly continues in another turn and returns only the last part.
    cut = d.get("stop_reason") == "max_tokens" or (d.get("num_turns") or 1) > 1
    return {
        "answer": "" if cut else text,
        "reasoning": "",
        "finish_reason": "length" if cut else {"end_turn": "stop"}.get(d.get("stop_reason"), d.get("stop_reason")),
        "prompt_tokens": sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")),
        "completion_tokens": min(out, max_tokens) if cut and out and max_tokens else out,
        "reasoning_tokens": (u.get("output_tokens_details") or {}).get("thinking_tokens"),
        "served_model": max(used, key=lambda k: used[k].get("outputTokens") or 0) if used else None,
        "system_fingerprint": None,
        "elapsed_s": round((d.get("duration_api_ms") or d.get("duration_ms") or 0) / 1000, 3),
    }


def account_terms() -> set[str]:
    """Personal details of the signed-in account. Claude Code shows the email to the model, so an answer could repeat it."""
    path = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~"), ".claude.json")
    try:
        with open(path) as f:
            email = (json.load(f).get("oauthAccount") or {}).get("emailAddress") or ""
    except (OSError, ValueError, AttributeError):
        return set()
    return {t.lower() for t in (email, email.split("@")[0]) if len(t) >= 6}
