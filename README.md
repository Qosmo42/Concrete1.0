<p align="center"><img src="brand/png/deciplain-logo-on-light.png" alt="Deciplain" width="320"></p>

# Deciplain

> **Release candidate 0.1.0-rc.4.** Linux on x86-64; Windows and macOS builds are **experimental**. Feedback is
> welcome; names and interfaces can still change before 0.1.0.
>
> **Website and documentation: <https://deciplain.boussen.me>** · **Downloads: [GitHub Releases](https://github.com/Boussenme/deciplain/releases)**

Deciplain is a desktop application that works on your software projects with two cooperating roles and the coding
agents you already use:

- **Guide**: your conversational partner. It understands your requests, keeps the context, talks with you and
  coordinates.
- **Architect**: the engineering intelligence. It reasons, plans, delegates, reviews and verifies, only within the
  permissions you grant.

They are roles, not AI models: each uses the provider and model **you** choose, and the two can differ. Codex,
Claude Code and Antigravity can carry out the work inside a sandbox, under your explicit, signed project
permissions, and a change is applied only after your project's own tests pass in isolation.

<p align="center"><img src="docs/screenshots/conversation.png" alt="A conversation with the Guide and the Architect" width="820"></p>

## Principles

- **You own your providers, models, credentials, usage and decisions.** Deciplain adds no usage limits, message
  limits, budgets, spending caps or recurring payment prompts. Usage, quota and billing stay with your provider
  account.
- **No subscription is required.** Keys are optional wherever a provider needs none; local models work too.
- **No silent changes.** Deciplain never switches you from a free model to a paid one, never invents prices and
  never works around a provider's own limits. A cost is shown as reported, as an estimate from listed prices, or as
  unknown.
- **Execution permission is not a financial limit.** Projects run only with your signed permission for the actions,
  folders and models you approved. Changing a role's provider never widens an existing permission.
- **Checks are not proof.** Listing models or signing in is reported as exactly that, never as proof that a model
  answered.
- **Local and private.** Everything runs on your computer. Deciplain contacts only the services you set up and has no
  telemetry.

## Install

Download the file for your computer from [GitHub Releases](https://github.com/Boussenme/deciplain/releases), the only
official download source:

| Computer | File | Guide |
|---|---|---|
| Windows 10 or 11 (64-bit), experimental | `Deciplain-<version>-windows-x64-experimental-setup.exe` | [Install on Windows](https://deciplain.boussen.me/install/windows/) |
| macOS 11 or later, experimental | `Deciplain-<version>-macos-arm64-experimental.dmg` (Apple Silicon) or `…-macos-x86_64-experimental.dmg` (Intel) | [Install on macOS](https://deciplain.boussen.me/install/macos/) |
| Linux x86-64 | `deciplain-<version>.tar.gz` | [Install on Linux](https://deciplain.boussen.me/install/linux/) |

On Windows, Deciplain opens in its own window through Microsoft Edge WebView2, which is part of Windows, or in a browser
window when WebView2 is unavailable. On Linux and macOS it opens in a window of an installed browser. Coding agents are
not available on Windows.

The Windows and macOS packages include their own Python. On Linux:

```sh
sudo apt install python3 python3-venv python3-dbus bubblewrap git      # Fedora: sudo dnf install python3 python3-dbus bubblewrap git
tar -xzf deciplain-<version>.tar.gz && cd deciplain-<version>
./install.sh
```

Every release has a `SHA256SUMS.txt`. The installers are not code-signed yet; see
[Download](https://deciplain.boussen.me/download/) for how to check a file.

## First start

A new installation starts with no model connected. A short guide helps you choose a provider for each role:

| | |
|---|---|
| <img src="docs/screenshots/choose-provider.png" alt="Choosing a provider" width="420"> | <img src="docs/screenshots/custom-provider.png" alt="A custom API provider" width="420"> |
| **Popular online provider** (OpenRouter, OpenAI, Anthropic), **Custom API provider** (any OpenAI- or Anthropic-compatible service, including gateways and free providers), **Local models** (Ollama, LM Studio, llama.cpp, vLLM), or one you connected before. | A custom provider needs a name, an API format, a base URL and, if it uses one, a key. Models are listed when the service publishes them, or you type the model ID. |

**Skip for now** leads to a demonstration: a recorded run of the offline workflow, clearly marked as simulated (no AI
service is contacted and nothing in it was written by a model). It is also under **Help**.

## Providers and models

Each role has its own provider and model, in **Settings → AI providers**. A provider is an address, a protocol and,
if needed, a key:

| Protocol | Examples | Status |
|---|---|---|
| OpenAI-compatible Chat Completions | OpenAI, OpenRouter, third-party gateways and free providers; local servers such as Ollama, LM Studio, llama.cpp, vLLM | Conversation and workflows, streaming, cancellation; model discovery where the service lists models |
| Anthropic Messages | Anthropic and compatible services | Conversation and workflows, streaming, cancellation; model discovery |
| FloodGate | FloodGate gateway | Kept for existing installations |

Presets only fill in an address and protocol; every field can be changed. Local servers are marked experimental:
they were verified against local test servers, not every server version. Keys are stored in your system keyring (or
read from an environment variable you name), and each key is only ever sent to the address it was saved for.

<p align="center"><img src="docs/screenshots/ai-providers.png" alt="Settings, AI providers" width="820"></p>

## Platform support

| Platform | Status |
|---|---|
| Debian 13, Debian 12, Ubuntu 24.04, Fedora 42 (x86-64; Python 3.11 to 3.13) | Release candidate: install, first start, sign-in, update, rollback, uninstall and the full test suite verified on clean systems; used daily on KDE Plasma |
| GNOME and other Linux desktops | Expected to work; not yet verified on a real desktop |
| Windows 10/11 (64-bit) | **Experimental**: conversation, planning, projects and providers. AI-written code changes are checked in a native sandbox. **Coding agents are off**, because Codex and Claude Code cannot run inside that sandbox. Checked on GitHub's Windows machines; not yet verified on a real desktop. |
| macOS 11+ (Apple Silicon and Intel) | **Experimental**: same scope as Windows, plus coding agents in their own sandbox as an experiment; no signed-in agent run has been tested yet. Checked on GitHub's macOS machines; not yet verified on a real Mac |
| Other architectures | Not supported |

What each status means: [Platform support](https://deciplain.boussen.me/reference/platform-support/).

## Documentation

The website <https://deciplain.boussen.me> is built from the [`docs/`](docs/) folder of this repository:

- [Getting started](https://deciplain.boussen.me/getting-started/first-start/) and the
  [first-project tutorial](https://deciplain.boussen.me/tutorials/first-project/)
- [AI providers and custom APIs](https://deciplain.boussen.me/guide/providers/),
  [connected coding accounts](https://deciplain.boussen.me/guide/connected-accounts/)
- [Architecture](https://deciplain.boussen.me/reference/architecture/),
  [privacy and security](https://deciplain.boussen.me/reference/security/), [SECURITY.md](SECURITY.md)
- [Troubleshooting](https://deciplain.boussen.me/troubleshooting/)
- [Contributing](CONTRIBUTING.md) and [changelog](CHANGELOG.md)

## Running from source and tests

```sh
python3 -m venv --system-site-packages .venv && .venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
.venv/bin/python -m backend.doctor
.venv/bin/python -m unittest discover -s tests
```

The tests use local stand-in servers and synthetic data only. They make no request outside your computer and need
no provider account, key or paid inference.

## License

Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party components are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The Deciplain name and the moon-and-sun logo are not licensed under
Apache-2.0; see [TRADEMARKS.md](TRADEMARKS.md).
