# Claude Code Setup

Connect Agentguard to Claude Code using its `PreToolUse` hook so every `Bash` command is checked before it executes.

## 1. Generate Hook Configuration

```bash
agentguard hook claude-code-config
```

This prints:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "agentguard hook claude-code"
          }
        ]
      }
    ]
  }
}
```

## 2. Add to Settings

Merge that JSON into your project's `.claude/settings.json` (or global `~/.claude/settings.json`). If `agentguard` is inside a virtual environment, use the full path to the `agentguard` executable.

## 3. Verify the Hook Without Running Anything Destructive

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ~"}}' | agentguard hook claude-code
```

You should see JSON with `"permissionDecision": "deny"` and a reason referencing `rm-rf-critical`.

When a command is allowed, Agentguard returns `{}` on purpose so Claude Code's own built-in safety prompts are never bypassed.

## 4. Replay in the Browser

```bash
agentguard dashboard
```
