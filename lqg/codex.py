"""Ask OpenAI models through the locally installed Codex command (`codex exec`) and its saved ChatGPT login.

Every question is a fresh, unsaved session in an empty folder, with the user's Codex config and rules
ignored, the sandbox read-only, and Codex's tools switched off. Codex still sends its own instructions
with each question. If the model calls a tool anyway, the answer is rejected rather than graded.
Temperature, seed and the output token limit cannot be set this way.
"""
import json
import os
import shutil
import subprocess
import tempfile
import time

from lqg.claude_code import PlanLimit

NAME = "codex"
LABEL = "Codex"
EFFORTS = ["minimal", "low", "medium", "high", "xhigh"]
DEFAULT_MODEL = "codex-default"  # recorded when no model is named: Codex picks its own
# Codex features that give the model tools; all are switched off. Names must exist, or Codex refuses to start.
NO_TOOLS = ["shell_tool", "unified_exec", "apps", "browser_use", "browser_use_external", "computer_use",
            "image_generation", "in_app_browser", "plugins", "view_image", "goals", "multi_agent"]
ANSWER_ITEMS = {"agent_message", "reasoning", "error"}


class NotReady(RuntimeError):
    """Codex is missing, not signed in, or refuses the settings: asking again won't help."""


def is_target(text) -> bool:
    return (text or "").strip().lower() in (NAME, "chatgpt")


def command(model, effort):
    exe = shutil.which("codex")
    if not exe:
        raise NotReady("the `codex` command is not installed or not on PATH (npm install -g @openai/codex, then `codex login`)")
    cmd = [exe, "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules",
           "--sandbox", "read-only", "--no-subagents", "-c", "web_search=disabled"]
    for f in NO_TOOLS:
        cmd += ["--disable", f]
    if model and model != DEFAULT_MODEL:
        cmd += ["-m", model]
    if effort:
        cmd += ["-c", f"model_reasoning_effort={effort}"]
    return cmd + ["-"]  # the question comes on stdin


def list_models(timeout=60):
    """The models Codex offers in its model picker, best first: [{"id", "name", "efforts", "default_effort"}].

    Uses `codex debug models`, which refreshes the catalog for the signed-in account (or falls back to
    the catalog bundled with Codex). Models Codex hides from its own picker are left out.
    """
    exe = shutil.which("codex")
    if not exe:
        raise NotReady("the `codex` command is not installed or not on PATH (npm install -g @openai/codex, then `codex login`)")
    try:
        p = subprocess.run([exe, "debug", "models"], capture_output=True, text=True, timeout=timeout)
        data = json.loads(p.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError) as e:
        raise NotReady(f"could not read Codex's model list ({type(e).__name__})") from None
    models = [m for m in (data.get("models") or []) if isinstance(m, dict) and m.get("slug") and m.get("visibility") == "list"]
    models.sort(key=lambda m: (m.get("priority") is None, m.get("priority") or 0))
    out = []
    for m in models:
        levels = [r.get("effort") for r in (m.get("supported_reasoning_levels") or []) if isinstance(r, dict) and r.get("effort")]
        out.append({"id": m["slug"], "name": m.get("display_name") or m["slug"], "efforts": levels or EFFORTS,
                    "default_effort": m.get("default_reasoning_level")})
    if not out:
        raise NotReady("Codex returned an empty model list")
    return out


def chat(model, prompt, *, effort=None, max_tokens=None, timeout=1800):
    cmd = command(model, effort)
    t0 = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="lqg-") as cwd:
        try:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=cwd, timeout=timeout)
        except subprocess.TimeoutExpired:
            raise OSError(f"no answer within {timeout} s") from None
    return dict(parse(p.stdout, p.stderr, model), elapsed_s=round(time.monotonic() - t0, 3))


def describe_tool(kind, item):
    """'tool_call update_plan (failed): {"plan": ...}': which tool, how it ended, and the start of its input."""
    name = item.get("tool") or item.get("name") or item.get("tool_name")
    if item.get("server") and name:
        name = f"{item['server']}/{name}"
    args = next((item.get(k) for k in ("arguments", "input", "command", "query", "changes", "path") if item.get(k)), None)
    if args is not None and not isinstance(args, str):
        args = json.dumps(args, ensure_ascii=False)
    text = " ".join(x for x in (kind or "unknown", name) if x)
    if item.get("status"):
        text += f" ({item['status']})"
    if args:
        args = " ".join(args.split())
        text += ": " + (args[:120] + "…" if len(args) > 120 else args)
    return text


def parse(stdout, stderr="", model=None):
    """Turn `codex exec --json` events into the same record client.chat returns."""
    answer, reasoning, tools, usage, err = "", [], [], None, None
    for line in (stdout or "").splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        t = ev.get("type")
        if t == "item.completed":
            item = ev.get("item") or {}
            kind = item.get("type") or item.get("item_type")
            if kind == "agent_message":
                answer = item.get("text") or ""
            elif kind == "reasoning":
                reasoning.append(item.get("text") or "")
            elif kind == "error":
                err = item.get("message") or err
            elif kind not in ANSWER_ITEMS:
                tools.append(describe_tool(kind, item))
        elif t == "turn.completed":
            usage = ev.get("usage") or {}
        elif t == "turn.failed":
            err = ((ev.get("error") or {}).get("message")) or "turn failed"
        elif t == "error":
            err = ev.get("message") or "error"
    if err:
        low = err.lower()
        if "usage limit" in low or "rate limit" in low or "quota" in low:
            raise PlanLimit(err[:300])
        if "not logged in" in low or "login" in low or "unauthorized" in low:
            raise NotReady(f"Codex is not signed in ({err[:200]}). Run `codex login`")
        raise OSError(f"codex: {err[:300]}")
    if usage is None:
        tail = (stderr or stdout or "").strip()[-300:]
        if "not logged in" in tail.lower():
            raise NotReady("Codex is not signed in. Run `codex login`")
        raise OSError(f"codex gave no result: {tail}")
    if tools:  # an answer worked out with tools is not comparable with the other models' answers
        raise OSError(f"the model used Codex tools: {'; '.join(dict.fromkeys(tools))}; answer not counted")
    out = usage.get("output_tokens")
    return {
        "answer": answer,
        "reasoning": "\n".join(r for r in reasoning if r),
        "finish_reason": "stop",  # Codex does not report a token-limit stop
        "prompt_tokens": usage.get("input_tokens"),
        "completion_tokens": out,
        "reasoning_tokens": usage.get("reasoning_output_tokens"),
        "served_model": model,
        "system_fingerprint": None,
        "elapsed_s": None,
    }


def account_terms() -> set[str]:
    """Email of the signed-in ChatGPT account, read from Codex's auth file, so results never contain it."""
    path = os.path.join(os.environ.get("CODEX_HOME") or os.path.expanduser("~/.codex"), "auth.json")
    try:
        with open(path) as f:
            tok = ((json.load(f).get("tokens") or {}).get("id_token")) or ""
        import base64
        part = tok.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        email = claims.get("email") or ""
    except (OSError, ValueError, IndexError, AttributeError):
        return set()
    return {t.lower() for t in (email, email.split("@")[0]) if len(t) >= 6}
