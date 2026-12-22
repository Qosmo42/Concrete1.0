# Launch Post Drafts

## Hacker News (Show HN)

**Title:** Show HN: Agentguard – Local command firewall and replay dashboard for AI coding agents

**Body:**
Hi HN,

AI coding agents (Claude Code, Codex, and similar tools) now run shell commands directly on developer machines. Most tooling focuses on running agents faster, not on guarding what they execute or giving you a calm log you can inspect afterward.

I built **Agentguard**, a small local Python CLI (Apache/MIT—MIT licensed) that sits between an agent and your shell:
- Human-readable YAML rules (`allow`, `ask`, `block`) for destructive deletes, force pushes, disk formatting, `curl | sh`, reading `.env`/SSH/cloud creds, broad `chmod`, and database drops.
- Handles chained commands (`&&`, `||`, `;`, `|`, subshells) and basic obfuscation (extra spaces, quoted letters, backslashes, line continuations).
- Plugs into Claude Code `PreToolUse` hooks (and returns `{}` on allow so it never bypasses Claude Code's own safety classifier) or wraps any agent with `agentguard run -- <command>`.
- Logs every check to local SQLite with JSONL export, and opens a read-only localhost replay dashboard (`agentguard dashboard`) in one vanilla HTML file—no Docker, no accounts, no heavy frontend stack.

Honest caveat: Agentguard is a risk-reduction layer, not a perfect security boundary. It catches common accidents and straightforward prompt injections, not determined obfuscation inside opaque scripts.

Repo & quick start: *(add your GitHub URL after pushing)*

Would love feedback on rule defaults and edge cases you've actually seen AI agents hit.

---

## Reddit (`r/LocalLLaMA`, `r/ClaudeAI`, `r/commandline`)

**Title:** I built Agentguard: a tiny local safety guard + replay dashboard for AI coding agents

If you let Claude Code, Codex, or other coding agents run shell commands on your laptop, you probably want a lightweight safety net that doesn't require Docker or a cloud dashboard.

**Agentguard** is a small open-source Python CLI that:
1. Checks every command against a readable YAML rule file (`allow`, `ask`, `block`).
2. Blocks things like `rm -rf ~`, `git push --force`, `curl | sh`, reading `.env`/SSH keys/AWS creds, `chmod 777 /`, and `DROP DATABASE`—including chained commands and simple obfuscation.
3. Logs everything to local SQLite (+ JSONL export) and gives you a read-only dark/light web timeline at `localhost:8765`.
4. Works on Windows, macOS, and Linux.

Install & try in 3 commands:
```bash
pip install agentguard-cli
agentguard init
agentguard check "rm -rf ~"
```

I'm honest about limits: it reduces risk, it isn't a replacement for OS sandboxes or least-privilege credentials. Feedback and PRs welcome—I also put 8 `good first issue` ideas in the repo.

---

## Dev.to Article Draft

**Title:** Stopping AI Coding Agents From Running `rm -rf ~` With a 200-Line Python Firewall

AI coding agents are genuinely useful until one typo turns a cleanup step into a bad day. While building with coding agents on my own laptop, I noticed existing guardrails tended to be either Unix-only sandboxes, bash-only scripts, or Rust binaries without a simple replay view.

So I built **Agentguard**: a small, MIT-licensed Python CLI combining:
- A declarative YAML rule engine (`allow` / `ask` / `block`)
- A command checker that splits chains and normalizes simple quote/escape obfuscation
- A Claude Code `PreToolUse` hook mode + generic `agentguard run -- <cmd>` wrapper
- A local SQLite audit log with JSONL export
- A read-only FastAPI + vanilla HTML replay dashboard

One subtle lesson from researching existing hooks: never return `permissionDecision: "allow"` from a PreToolUse hook when no rule matches—return `{}` instead, otherwise you risk overriding the agent's own built-in safety checks.

*(Include the README demo snippet and link to your GitHub repo after pushing.)*

---

## X (Twitter) Thread

1/ AI coding agents run real shell commands on your laptop. Sometimes they force push, read `.env`, or wipe the wrong folder. I built **Agentguard**—a tiny local safety guard + replay dashboard in Python. 🧵

2/ What it does:
• YAML rules (`allow` / `ask` / `block`)
• Catches chained commands & simple obfuscation
• Claude Code `PreToolUse` hook + `agentguard run -- <cmd>` wrapper
• SQLite audit log + JSONL export
• Read-only localhost replay UI (vanilla HTML/JS, no Docker)

3/ Try it safely with dry-run mode:
```
agentguard init
agentguard check "rm -rf ~"
agentguard dashboard
```

4/ Honest note: Agentguard reduces risk—it's not a perfect security boundary. Pair it with git branches and least-privilege creds.

5/ MIT licensed, tested on every default rule (5 dangerous + 5 safe cases each), and 8 `good first issue` tasks waiting if you want to contribute. *(link your repo here)*
