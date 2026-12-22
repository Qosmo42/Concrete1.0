# Codex & Generic Agent Setup

For Codex CLI or any other coding agent where you want a simple cross-platform wrapper, use `agentguard run -- <command>`.

## Quick Test

```bash
agentguard run -- ls -la
```

## Wrapper Behavior

- **Allow**: runs the command directly (`shell=False`) and logs it as `allow`.
- **Ask**: prints the yellow reason and asks `Run this command anyway? [y/N]` in your terminal. Both `yes` and `no` answers are recorded in the audit log.
- **Block**: refuses to run the command, prints a red reason and one-line fix suggestion, logs it, and exits with code `2`.

## Grouping Sessions

Pass `--session` (or set `AGENTGUARD_SESSION`) to group commands in the dashboard sidebar:

```bash
agentguard run --session codex-feature-auth -- git status
```

## Hook Protocol Compatibility

If your Codex CLI version supports `PreToolUse` JSON hooks on stdin, you can also test:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"git push --force"}}' | agentguard hook claude-code
```
