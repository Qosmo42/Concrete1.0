#!/usr/bin/env python3
"""Simulated codex / claude / opencode CLI for TaskBridge tests (dispatches on argv[0]).

Prompt markers: SLEEP=<s> sleeps, WRITE=<file> creates a file in cwd, FAIL exits 3,
QUOTA_ON=<cli,...> / AUTH_ON=<cli,...> fail only on those CLIs, SPAWN starts a grandchild (subagent),
BIG=<n> prefixes n bytes to the reply, BINARY writes raw bytes, ASK reads stdin,
DENY reports a denied tool call (claude).
Every run appends its pid to $FAKE_PID_FILE so tests can verify termination.
"""

import json
import os
import re
import sys
import time

name = os.path.basename(sys.argv[0])
args = sys.argv[1:]


def option(flag):
    return args[args.index(flag) + 1] if flag in args else ""


if name == "codex" and args[:2] == ["debug", "models"]:
    if os.environ.get("FAKE_DISCOVERY_FAIL"):
        sys.exit("discovery broken")
    print(json.dumps({"models": [
        {"slug": "gpt-test", "visibility": "list", "default_reasoning_level": "low",
         "supported_reasoning_levels": [{"effort": "low"}, {"effort": "high"}]},
        {"slug": "gpt-hidden", "visibility": "hide", "supported_reasoning_levels": []}]}))
    sys.exit(0)
if os.environ.get("FAKE_CAPS_FAIL") and (args[:1] == ["mcp"] or args[1:2] in (["mcp.list"], ["plugin.list"])):
    sys.exit("capability listing broken")
if name == "codex" and args[:2] == ["mcp", "list"]:
    print(json.dumps([{"name": "semble", "enabled": True, "transport": {"type": "stdio"}},
                      {"name": "off-server", "enabled": False, "transport": {"type": "stdio"}}]))
    sys.exit(0)
if name == "claude" and args[:2] == ["mcp", "list"]:
    print("Checking MCP server health…\n\nsemble: uvx semble - ✔ Connected\n"
          "claude.ai Tavily: https://mcp.tavily.com/mcp - ✔ Connected\nbroken: x - ✗ Failed to connect")
    sys.exit(0)
if name == "claude" and args[:2] == ["plugin", "list"]:
    print(json.dumps([{"id": "ponytail@ponytail", "enabled": True}, {"id": "core@builtin", "enabled": True}]))
    sys.exit(0)
if name == "opencode" and args[:1] == ["api"]:
    if os.environ.get("FAKE_OPENCODE_API_FAIL"):
        sys.exit("Error: background service unavailable")
    if args[1] == "mcp.list":
        print(json.dumps({"data": [{"name": "semble", "status": {"status": "connected"}},
                                   {"name": "telegram", "status": {"status": "connected"}}]}))
    elif args[1] == "plugin.list":
        print(json.dumps({"data": [{"id": "opencode.vcs.git", "source": {"type": "builtin"}, "state": {"status": "active"}},
                                   {"id": "tavily", "source": {"type": "package", "target": "@tavily/opencode-plugin"},
                                    "state": {"status": "active"}}]}))
    elif args[1] == "skill.list":
        print(json.dumps({"data": [{"id": "opencode", "name": "OpenCode"}]}))
    elif args[1] == "model.default":
        print(json.dumps({"data": {"id": "model-a", "providerID": "prov"}}))
    else:
        print(json.dumps({"location": {"directory": os.getcwd()}, "data": [
            {"id": "model-a", "providerID": "prov", "enabled": True, "experimental": {"defaultVariant": "high"},
             "variants": [{"id": "low", "settings": {}}, {"id": "high", "settings": {}}]},
            {"id": "model-b", "providerID": "prov", "enabled": True},
            {"id": "model-off", "providerID": "prov", "enabled": False, "variants": [{"id": "max"}]}]}))
    sys.exit(0)
if name == "dsh" and "--dump-config" in args:
    print("- id: agent-default-model\n  config:\n    provider: prov\n    model: m1\n- id: llm-pi-ai\n  config:\n"
          "    providers:\n      prov:\n        models:\n          - id: m1\n          - id: m2\n"
          "- id: browse\n  config:\n    serverName: browse")
    sys.exit(0)
if name == "agy" and args[:1] == ["usage"]:
    print("Gemini Models\tWeekly Limit Remaining\t90%\t2099-01-01T00:00:00Z")
    sys.exit(0)
if name == "agy" and args[:1] == ["models"]:
    print("Fetching available models...\ngem-high\tGem (High)\ngem-low\tGem (Low)")
    sys.exit(0)
if name == "agy" and args[:2] == ["mcp", "list"]:
    print("NAME    TYPE   STATUS    COMMAND/URL\nbrowse  stdio  enabled   browse mcp")
    sys.exit(0)
if name == "agy" and args[:2] == ["plugin", "list"]:
    print("Installed plugins:\n- ponytail (enabled, 5.3.2)")
    sys.exit(0)
if name == "opencode" and args[:1] == ["models"]:
    print("prov/model-a\nprov/model-b")
    sys.exit(0)

prompt = args[-1].removeprefix("--print=")
if os.environ.get("FAKE_PID_FILE"):
    with open(os.environ["FAKE_PID_FILE"], "a") as handle:
        handle.write(f"{os.getpid()}\n")
if "SPAWN" in prompt.split("[TaskBridge context")[0]:  # a subagent: grandchild in the same process group
    import subprocess
    child = subprocess.Popen(["sleep", "120"])
    if os.environ.get("FAKE_PID_FILE"):
        with open(os.environ["FAKE_PID_FILE"], "a") as handle:
            handle.write(f"{child.pid}\n")
match = re.search(r"BIG=(\d+)", prompt)
big = "x" * int(match.group(1)) if match else ""
if "BINARY" in prompt.split("[TaskBridge context")[0]:
    sys.stdout.flush()
    os.write(1, bytes(range(256)) + b"\n")
if "ASK" in prompt.split("[TaskBridge context")[0]:
    input("Continue? [y/N] ")  # stdin is closed: EOFError, exit 1
match = re.search(r"SLEEP=(\d+(?:\.\d+)?)", prompt)
if match:
    time.sleep(float(match.group(1)))
match = re.search(r"WRITE=(\S+)", prompt)
if match:
    open(match.group(1), "w").write("written\n")
match = re.search(r"QUOTA_ON=(\S+)", prompt)
if match and name in match.group(1).split(","):
    print("API Error: 402 Insufficient Balance", file=sys.stderr)
    sys.exit(3)
match = re.search(r"AUTH_ON=(\S+)", prompt)
if match and name in match.group(1).split(","):
    print("Error: 401 Unauthorized: not logged in", file=sys.stderr)
    sys.exit(3)
if "QUOTA" in prompt.split("[TaskBridge context")[0] and "QUOTA_ON=" not in prompt:
    print("Error: 429 Too Many Requests: usage limit reached", file=sys.stderr)
    sys.exit(3)
if "FAIL" in prompt.split("[TaskBridge context")[0]:
    print("boom", file=sys.stderr)
    sys.exit(3)
reply = big + "DONE " + json.dumps({"argv": args[:-1], "env_task": os.environ.get("TASKBRIDGE_TASK_ID"),
                              "node_token": os.environ.get("TASKBRIDGE_NODE_TOKEN"),
                              "cwd": os.getcwd()})

if name == "codex":
    session = args[-2] if "resume" in args else "thread-new"
    print(json.dumps({"type": "thread.started", "thread_id": session}))
    print(json.dumps({"type": "item.completed", "item": {"type": "error", "message": "config warning"}}))
    print(json.dumps({"type": "item.completed", "item": {"type": "agent_message", "text": reply}}))
    print(json.dumps({"type": "turn.completed", "usage": {"input_tokens": 10, "output_tokens": 2}}))
    open(option("--output-last-message"), "w").write(reply)
elif name == "claude":
    print(json.dumps({"type": "result", "subtype": "success", "is_error": False, "result": reply,
                      "session_id": option("--resume") or "claude-session-1", "usage": {"output_tokens": 2},
                      "total_cost_usd": 0.01, "permission_denials": [
                          {"tool_name": "Bash", "tool_use_id": "t1", "tool_input": {"command": "rmdir /x"}}] if "DENY" in prompt else []}))
elif name == "dsh":
    session = option("--session-id") or "session-new"
    patch = open(option("--patch")).read() if "--patch" in args else ""
    print(json.dumps({"type": "session", "sessionId": session}))
    print(json.dumps({"type": "status", "phase": "step_end", "usage": {"inputTokens": 3, "outputTokens": 1, "totalTokens": 4}}))
    print(json.dumps({"type": "final", "sessionId": session, "reason": {"kind": "stop"}, "text": reply + " PATCH=" + patch.strip()}))
elif name == "agy":
    print(json.dumps({"conversation_id": option("--conversation") or "conv-new", "status": "SUCCESS",
                      "response": reply + "\n", "usage": {"total_tokens": 5}}))
elif name == "opencode":
    session = option("--session") or "ses_fake"
    for text, message in (("thinking...", "msg1"), (reply, "msg2")):
        print(json.dumps({"type": "text", "sessionID": session, "part": {"type": "text", "text": text, "messageID": message}}))
    print(json.dumps({"type": "step_finish", "sessionID": session,
                      "part": {"type": "step-finish", "reason": "stop", "cost": 0, "tokens": {"input": 5, "output": 1, "reasoning": 0}}}))
