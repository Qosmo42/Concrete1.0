# Sorne — Open-Source Desktop Workspace for Anthropic API & Claude Managed Agents

[![CI](https://github.com/mykytasch/Sorne/actions/workflows/ci.yml/badge.svg)](https://github.com/mykytasch/Sorne/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/mykytasch/Sorne)](https://github.com/mykytasch/Sorne/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platforms: macOS & Windows](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows-lightgrey)

**[Download for macOS (.dmg) / Windows (.exe)](https://github.com/mykytasch/Sorne/releases/latest)** · [Why I built this](#why-i-built-this) · [Comparison](#sorne-vs-claude-code-cli-vs-grok-build) · [1-Line Install](#install) · [FAQ](#faq)

**Native desktop workspace for [Claude Managed Agents](https://platform.claude.com/docs/en/managed-agents/quickstart): local folders, a continuous chat, a live colored diff, and checked GitHub Pull Requests — with the API cost shown on every reply. Works with any GitHub repository (Python, TypeScript/JS, Go, Rust, C#, C++, monorepos, docs, Unity/Unreal). Bring your own Anthropic key. Zero subscriptions. MIT.**

![Sorne — Spend your expiring $200 Anthropic API credits. Native macOS & Windows workspace for Claude Managed Agents.](docs/social-preview.png)

## Why I built this

Sorne started as a stress test on a MacBook on the road: I had bonus Anthropic API credits, large Unity/Unreal repositories, and a remote QA team waiting for changes. A tool that handles huge repos full of Git LFS binaries and runs a check gate before every PR is not game-specific — the same workflow applies to any codebase (Python, TypeScript/JS, Go, Rust, C#, C++, monorepos, and docs).

Two facts from the vendors' own documentation (checked on 2026-12-20 — prices and rules change, please re-check):

1. **Claude plans include monthly API credits that expire.** Anthropic's [help article](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans) lists **$100/month for Max and $200/month for Ultra** (Team plans: per seat). Unused credits **expire at the end of each billing cycle**. They cover the Claude API, the Agent SDK, and **Claude Managed Agents** — what Sorne runs on — but **not interactive Claude Code**.
2. **Grok Build (the former Cursor editor) gates BYOK behind paid tiers.** Per SpaceXSI's docs, the **Plus ($8/mo)** plan has “no … third-party models, or your own API keys” and the plans table shows third-party models as *Not available* on **Free** and **Plus**; they start with **Premium ($30/mo)** — see [Models & pricing](https://docs.grok.com/build/agents-window/models-and-pricing), [pricing](https://docs.grok.com/x-subscription/pricing), and [Bring your own API key](https://grok.com/help/models-and-usage/api-keys).

## Sorne vs. Claude Code CLI vs. Grok Build

| Feature | Sorne (MIT) | Claude Code CLI | Grok Build (ex-Cursor) |
|---|---|---|---|
| Uses monthly $100/$200 Claude Max/Ultra API credits | **Yes** (via Managed Agents) | No (blocked in interactive CLI) | BYOK requires Premium ($30/mo)+ |
| Subscription cost | **$0** (Open Source) | Pro / Max / Ultra plan | $30/mo+ (Premium) for BYOK |
| API cost shown on every reply | **Yes** (`$0.14` inline, list price) | Plan quota (or `/cost` on API billing) | Usage pool / prepaid credit |
| Git LFS skip / sparse-checkout + pre-PR check gate | **Built-in** (opt-in sparse paths) | Manual git setup | Local disk clone |

## Install

You need an [Anthropic API key](https://platform.claude.com/settings/keys) and a GitHub token (a fine-grained PAT with *Contents* and *Pull requests* read/write on the repositories you connect is recommended). Sorne asks for both in its own window on first launch — **no terminal, Python, or Homebrew needed.**

Download the latest build from **[Releases](https://github.com/mykytasch/Sorne/releases/latest)**, or use one of these:

### Windows 10/11
| Method | How |
|---|---|
| **One line** (no SmartScreen prompt) | PowerShell: `irm https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.ps1 \| iex` |
| **Installer** | Run `Sorne-Setup-x64.exe` from Releases. SmartScreen warns about an unknown publisher (unsigned): *More info → Run anyway*. Per-user, no admin rights. |
| **Portable** | Unzip `Sorne-…-windows-x64-portable.zip`, run `Sorne.exe`. |
| **From source** | `git clone https://github.com/mykytasch/Sorne; cd Sorne; .\install.ps1` (needs Git and Python 3.10+; installs via winget if missing) |

### macOS (Apple Silicon)
| Method | How |
|---|---|
| **One line** (no Gatekeeper prompt) | Terminal: `curl -fsSL https://raw.githubusercontent.com/mykytasch/Sorne/main/get-sorne.sh \| bash` |
| **DMG** | Open `Sorne-…-macos-arm64.dmg`, drag **Sorne** to Applications; on first launch use *System Settings → Privacy & Security → Open Anyway* (not notarized). |
| **From source** (Intel Macs too) | `git clone https://github.com/mykytasch/Sorne && cd Sorne && ./install.sh --dock --login-item` (needs Xcode command-line tools and Homebrew) |

> The builds are **not code-signed or notarized** (no paid developer certificates), and PyInstaller-based apps are sometimes flagged by antivirus heuristics. The one-line installers download with `curl`/PowerShell, which avoids the browser “downloaded file” warnings. Everything is built from this repository by GitHub Actions; checksums are published with each release.

CLI (optional, source installs): `sorne --repo owner/repo --task "..."`, `sorne-init`, `sorne-set-github-token`. Phone access: `sorne-setup-tailscale` (macOS) or `tailscale serve --bg 8765` + a PIN in ⚙ Settings.

## What it does

![Sorne: projects and chats on the left, a continuous chat with per-reply API cost in the center, colored diff and PR inspector on the right](docs/screenshot.png)
*Screenshot uses fictional demo data (`scripts/seed_demo.py`).*

- **Three-column workspace:** projects + chat history · a continuous chat · an inspector (changed files with a colored diff, environment, pull requests).
- **Cost on every reply:** each agent reply shows *“This reply: $0.14 · Chat total: $0.23”* (the list-price cost reported by the API's usage events; actual credit/invoice deduction may differ).
- **Direct local disk + cloud sandbox (`⚡ Turbo`):** custom host tools (`local_list_dir`, `local_glob`, `local_read_file`, `local_write_file`, `local_edit_file`, `local_bash`) let the cloud Managed Agent read, edit (with live Inspector diffs), and run commands directly on your Mac/Windows folders — even without a GitHub repo (Local-Only projects) — while still spending your Anthropic API credits. Secret paths (`~/.ssh`, Keychain, `.env`, `.panel_token`) are always blocked; `Audit only` blocks all local writes and shell execution.
- **One cloud session per chat:** follow-ups continue the same session, branch, and PR. Pure questions (“does the webhook worker reuse `refund_amount()`?”) are answered without opening a PR.
- **Configurable pre-PR check:** per project, set a *Pre-PR check command* (`pytest`, `npm test`, `cargo check`, …). The agent runs it before every push and only opens or updates a PR when it passes; with no command it reviews `git status`/`git diff`. “Dirty base” rule: pre-existing failures in the task's files are fixed on the agent's branch and listed in the PR as `Fixed pre-existing issue:`. A bundled narrative-data validator preset (`python3 validate_narrative.py Narrative`) is included for dialogue/quest JSON/CSV data.
- **Large-repo hygiene:** the agent always skips Git LFS blobs (`GIT_LFS_SKIP_SMUDGE=1`), avoids binary/generated files and build caches, and supports optional per-project **sparse-checkout paths** for huge monorepos and Unity/Unreal projects. These are instructions to the agent, not hard technical barriers.
- **In-app key setup:** first-run setup and ⚙ Settings store your Anthropic key, optional GitHub token, and optional remote PIN in the OS secret store and initialize the cloud environment, vault, and agents.
- **Projects:** create a new private GitHub repo, connect an existing one with a native folder picker, archive or delete projects and chats (deleting only removes them from the app — never from GitHub or disk).
- **Modes & lightweight shell:** *Turbo* (auto-actions) and *Audit only*, Sonnet / Opus selector, WKWebView on macOS and Edge/Chrome app mode on Windows (no Electron), embedded Python runtime in packaged builds, optional PIN-protected Tailscale phone access.

## Architecture

```
Sorne window (WKWebView / Edge app mode) ──►  panel.py (127.0.0.1:8765, SQLite, background service)
                                                │  Anthropic Managed Agents API (sessions, event stream)
                                                │  GitHub REST API (repos, PRs, compare diffs)
                                                ▼
                         cloud sandbox: clones repo, edits, checks, pushes, opens PR (GitHub MCP)
```

## Security notes — please read

- **Turbo mode gives the agent write access** to the repositories you connect (branches, commits, PRs) without confirmation prompts. `merge_pull_request`, file deletion, and forking are disabled in `agents/*.json`; every other GitHub-MCP tool asks for confirmation and is therefore *not* executed automatically.
- **Audit mode is an instruction to the agent, not a technical lock.** Use a read-only token if you need a hard guarantee.
- Prefer a **fine-grained PAT** limited to the repositories you connect. If you only have a broad token (e.g. from `gh auth login`), Sorne works and the badge reads “Wide”.
- Secrets live in the OS secret store (macOS Keychain; Windows Credential Manager / Linux Secret Service via `keyring`): `sorne-anthropic-key`, `sorne-github-pat`, `sorne-remote-pin`. The GitHub token is also stored in your Anthropic **vault** so the cloud agent can reach GitHub. Never commit keys; `.gitignore` excludes local state files.
- The panel listens on `127.0.0.1` only. Setup/folder-picker/quit endpoints refuse remote requests. Remote access goes through `tailscale serve`, requires a PIN (rate-limited, HttpOnly cookie), and the login page is visible to anyone in your tailnet.
- Sessions have a budget cap (`max_list_cost`): $10 per chat, $5 per `sorne` CLI run.

## FAQ

### How do I spend my monthly $100/$200 Claude Max or Ultra API credits?
Link a Claude Console organization in `claude.ai` under *Settings → Billing* (per Anthropic's [monthly API credits guide](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)), create an API key in that organization, and paste it into Sorne's setup window. Because Sorne calls **Claude Managed Agents** directly via the official API, eligible usage draws from those expiring monthly credits (which interactive Claude Code cannot spend).

### Can I use my own Anthropic API key (BYOK) without paying $30/mo for Grok Build (formerly Cursor)?
Yes. Grok Build restricts custom API keys and third-party models to **Premium ($30/mo)** and higher ([Models & pricing](https://docs.grok.com/build/agents-window/models-and-pricing), [pricing](https://docs.grok.com/x-subscription/pricing)). Sorne is MIT-licensed and free: you connect your Anthropic API key directly and see the list-price cost on every reply. It is a cloud-agent chat-and-PR workspace rather than an in-editor autocomplete IDE.

### How does Sorne handle massive Git LFS monorepos, Python/TS projects, and Unity/Unreal repositories?
Standard codebases (Python, TypeScript/JS, Go, Rust, etc.) clone normally and run whatever **Pre-PR check command** you set (`pytest`, `npm test`, `cargo check`). For huge monorepos or Unity/Unreal trees, Sorne instructs the cloud agent to run with `GIT_LFS_SKIP_SMUDGE=1`, avoid binary assets, and optionally limit checkout to your **sparse-checkout paths**.

## Status and limitations

- Unofficial MIT project targeting the **Claude Managed Agents** beta API (not affiliated with or endorsed by Anthropic; model IDs and tool names in `agents/*.json` may change).
- **macOS (Apple Silicon)** is tested end-to-end; **Windows (`v0.4.0`)** and **Ubuntu** are CI-built and smoke-tested (including silent install of `Sorne-Setup-x64.exe`), with the Windows GUI itself still experimental — feedback and PRs welcome.

## License

MIT — see [LICENSE](LICENSE).
