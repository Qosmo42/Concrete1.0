# How Agentguard Works

Agentguard sits between an AI coding agent and your shell as a lightweight local check-and-record layer.

## Pipeline

1. **Input**: A command arrives from `agentguard check`, `agentguard run -- <cmd>`, or a Claude Code `PreToolUse` hook payload on stdin.
2. **Splitting**: `split_chained_commands()` separates chained commands on `;`, `&&`, `||`, and newlines outside quotes while keeping pipes intact (so `curl ... | sh` still matches) and extracting subshells like `$(...)` and backticks.
3. **Normalization**: `normalize_command()` collapses extra whitespace, resolves line continuations (`\\\n`), strips simple quote splitting (`r"m"` -> `rm`), and unescapes harmless backslashes (`\rm` -> `rm`).
4. **Rule Matching**: Every rule in `rules/default.yaml` (or your custom `agentguard.yaml`) is matched case-insensitively against both the raw and normalized segment. The highest-severity match wins (`block` > `ask` > `allow`).
5. **Action & Audit**:
   - `block`: stops the command, prints a red reason + one-line fix suggestion, returns exit code `2` (or Claude Code `permissionDecision: "deny"`).
   - `ask`: prompts yes/no in wrapper mode, returns exit code `3` in dry-run check mode, or returns `permissionDecision: "ask"` in hook mode.
   - `allow`: lets the command proceed (and in Claude Code hook mode returns `{}` so it never bypasses Claude Code's own safety classifier).
   - Every check is saved to `~/.agentguard/audit.db` (SQLite) and can be exported to JSON Lines via `agentguard export`.
6. **Replay Dashboard**: `agentguard dashboard` starts a read-only FastAPI server on `127.0.0.1` port `8765` serving a single vanilla HTML/JS timeline page.

## Honest Limits

Agentguard reduces the risk of common accidents and straightforward prompt-injection commands. It is **not** a perfect security boundary: determined obfuscation (such as base64-encoded `eval` payloads), scripts executed indirectly (like `./deploy.sh`), or non-shell file edits are outside what regex-based command inspection can guarantee. Pair Agentguard with least-privilege credentials, version control, and OS sandboxing when working on sensitive machines.
