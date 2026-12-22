<p align="center">
  <img src="docs/design/logo.svg" alt="Agentguard shield logo" width="88" height="88" />
</p>

<h1 align="center">Agentguard</h1>

<p align="center">
  A small local safety guard, audit logger, and replay dashboard for AI coding agents.
</p>

<p align="center">
  <strong>License:</strong> MIT &nbsp;|&nbsp;
  <strong>Python:</strong> 3.10+ &nbsp;|&nbsp;
  <strong>Version:</strong> 0.1.0 &nbsp;|&nbsp;
  <strong>CI:</strong> GitHub Actions
</p>

> **Note on badges:** After publishing the repository and PyPI package, add live shields badges for CI, MIT License, and PyPI version right under the title.

---

Agentguard sits between an AI coding agent (Claude Code, Codex, and similar tools) and your computer. It checks every shell command before it runs, blocks dangerous ones, asks you when unsure, and records everything in a local SQLite log you can replay in a browser.

## Demo

```text
$ agentguard check "rm -rf ~"
BLOCKED (rm-rf-critical): Blocks recursive deletes targeting root, home, parent, or system folders.
Fix: Target a specific project subdirectory (for example, rm -rf ./dist) or run it manually.

$ agentguard check "git reset --hard"
ASK (git-reset-hard): Discards uncommitted changes or untracked files that cannot be recovered easily.
Tip: Consider running git stash first to keep a backup of your changes.

$ agentguard check "pytest tests/"
ALLOW: No blocking or ask rule matched.
```

## Dashboard Wireframe

![Agentguard replay dashboard wireframe](docs/design/dashboard-wireframe.svg)

## Install in One Command

```bash
pip install agentguard-cli
```

Or install locally from source while developing:

```bash
pip install -e ".[dev]"
```

## Quick Start in 3 Steps

1. **Create a starter rules file:**

   ```bash
   agentguard init
   ```

2. **Test a command safely (dry run, nothing executes):**

   ```bash
   agentguard check "rm -rf ~"
   ```

3. **Open the local replay dashboard:**

   ```bash
   agentguard dashboard
   ```

Connect to Claude Code via `agentguard hook claude-code-config` (see [`examples/claude-code-setup.md`](examples/claude-code-setup.md)) or wrap any agent command with `agentguard run -- <command>` (see [`examples/codex-setup.md`](examples/codex-setup.md)).

## Example Rules (`rules/default.yaml`)

Each rule has an `id`, `name`, `level` (`allow`, `ask`, or `block`), regex `pattern`, `reason`, and optional one-line `suggestion`:

```yaml
- id: rm-rf-critical
  name: Recursive delete on critical path
  level: block
  pattern: '(?:^|\s)(?:sudo\s+)?rm\s+...'
  reason: "Blocks recursive deletes targeting root, home, parent, or system folders."
  suggestion: "Target a specific project subdirectory (for example, rm -rf ./dist) or run it manually."

- id: git-reset-hard
  name: Git hard reset or forced clean
  level: ask
  pattern: '(?:^|\s)git\s+reset\s+--hard\b|...'
  reason: "Discards uncommitted changes or untracked files that cannot be recovered easily."
  suggestion: "Consider running git stash first to keep a backup of your changes."
```

Default rules ship for:
- Recursive deletes on root, home, parent, or system folders (`block`)
- Git force pushes (`block`)
- Disk formatting and raw device writes (`block`)
- Piping `curl`/`wget` directly into a shell (`block`)
- Reading `.env` secret files (`block`)
- Reading SSH private keys (`block`)
- Reading cloud credentials (`block`)
- Broad `chmod`/`chown` on system or root paths (`block`)
- Dropping or truncating databases (`block`)
- `git reset --hard` / `git clean -fd` (`ask`)
- Full environment dumps (`ask`)

See [`docs/writing-rules.md`](docs/writing-rules.md) to write your own rules.

## How Agentguard Compares to Alternatives

| Tool | Language | Rules Format | Audit Log | Replay Dashboard | Cross-Platform |
| --- | --- | --- | --- | --- | --- |
| **Agentguard** | Python | Readable YAML | SQLite + JSONL (on by default) | Built-in localhost HTML | Windows, macOS, Linux |
| Destructive Command Guard (`dcg`) | Rust | Modular Rust packs | Opt-in SQLite | None | Yes |
| Irreversible Command Gate (`icg`) | Hook / wrapper | Built-in rules | Minimal | None | Yes |
| claude-code-security-hooks | Bash scripts | Shell `grep` rules | None | None | Unix-like |
| `cplt` | OS sandbox binary | `.cplt.toml` | Network log | None | macOS / Linux (no Windows) |
| AgentPulse | Self-hosted app | Session monitor | Session view | Orchestration UI | Yes |

## Honest Limits

**Agentguard reduces risk—it is not a perfect security boundary.** It catches common mistakes and straightforward prompt-injection commands, but determined obfuscation (like base64-encoded `eval`), indirect scripts (`./deploy.sh`), or non-shell file edits can bypass regex-based inspection. Use Agentguard alongside Git branches, least-privilege credentials, and OS sandboxing when working on sensitive systems.

## Roadmap

- Windows PowerShell destructive command rules
- Optional Docker and Kubernetes rule packs
- Opt-in Slack / Discord webhook alerts on blocked commands
- CSV export alongside JSON Lines
- Dashboard contrast & arrow-key navigation polish
- README translations (Nepali and Hindi)

## Contributing

Contributions are welcome! Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and browse the 8 ready-to-pick tasks in [`docs/good-first-issues.md`](docs/good-first-issues.md).

## Documentation

- [`docs/how-it-works.md`](docs/how-it-works.md) — Architecture & pipeline
- [`docs/writing-rules.md`](docs/writing-rules.md) — Custom YAML rule guide
- [`docs/testing.md`](docs/testing.md) — Manual verification checklist
- [`examples/claude-code-setup.md`](examples/claude-code-setup.md) — Claude Code `PreToolUse` hook
- [`examples/codex-setup.md`](examples/codex-setup.md) — Codex & generic wrapper mode

## License

MIT — see [`LICENSE`](LICENSE).
