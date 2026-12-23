"""Claude Code PreToolUse hook: while a discovery board is in phase ideate, outside lookup is blocked.

Ideas come from the problem, the local evidence and the board's TABOO list; known solutions are looked up in
phase classify, to label ideas, not to source them. Exit 2 blocks the call and shows the reason to the agent.
Every decision taken during ideate is logged to the board's events.jsonl.
"""
import json
import re
import sys

from board import locate, log, read_state

LOOKUP_TOOLS = {"WebSearch", "WebFetch"}
LOOKUP_MCP = re.compile(r"^mcp__.*(fetch|search|brows|navigat|web)", re.I)
LOOKUP_SHELL = re.compile(r"(^|[;&|(`]|\$\()\s*(sudo\s+)?(curl|wget|lynx|w3m|gh\s+search|gh\s+api)\b")
QUOTED = re.compile(r"'[^']*'|\"(?:\\.|[^\"\\])*\"")  # note text in quotes is data, not a command
ANCHORS = re.compile(r"references/cases\.md")  # worked examples anchor the generators
READERS = {"Read", "Grep", "Glob", "NotebookRead"}


def blocked(tool, args):
    if tool in LOOKUP_TOOLS or LOOKUP_MCP.search(tool):
        return f"{tool} is outside lookup"
    if tool == "Bash":
        command = QUOTED.sub("''", args.get("command", ""))
        if LOOKUP_SHELL.search(command):
            return "the shell command reaches the network"
        if ANCHORS.search(command):
            return "worked examples are read only after ideation"
    if tool in READERS and ANCHORS.search(json.dumps(args)):
        return "worked examples are read only after ideation"
    return None


def main():
    call = json.load(sys.stdin)
    home = locate(call.get("cwd"))
    state = read_state(home)
    if not state or state["phase"] != "ideate":
        return
    tool = call.get("tool_name", "")
    reason = blocked(tool, call.get("tool_input", {}))
    log(home, state["run"], cmd="gate", tool=tool, outcome="blocked" if reason else "allowed", reason=reason)
    if reason:
        print(f"discovery gate: phase ideate, {reason}. Write IDEA notes from your lens first "
              "(`board.py write IDEA ...`); lookup opens in phase classify.", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
