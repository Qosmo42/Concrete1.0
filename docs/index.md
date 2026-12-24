---
title: Deciplain
hide:
  - navigation
  - toc
---

<div class="dp-hero" markdown>
<h1 class="dp-hero-title"><img class="dp-logo dp-only-dark" src="assets/deciplain-logo-on-dark.svg" alt="Deciplain"><img class="dp-logo dp-only-light" src="assets/deciplain-logo-on-light.svg" alt="Deciplain"></h1>

<p class="dp-tagline">An open-source desktop application that works on your software projects with two cooperating
roles, the <span class="dp-guide">Guide</span> and the <span class="dp-architect">Architect</span>, using the AI
providers, models and coding agents you choose.</p>

[Download](download.md){ .md-button .md-button--primary }
[Get started](getting-started/first-start.md){ .md-button }
[Source on GitHub](https://github.com/Boussenme/deciplain){ .md-button }
</div>

![A project in Deciplain: read-only, ready for your first message](screenshots/workspace.png){ .dp-shot }

## Two roles, your models

- **The <span class="dp-guide">Guide</span>** is your conversational partner. It understands your requests, keeps the
  context, talks with you and coordinates.
- **The <span class="dp-architect">Architect</span>** is the engineering intelligence. It reasons, plans, delegates,
  reviews and verifies, only within the permissions you grant.

They are roles, not AI models: each one uses the provider and model **you** choose, and the two can differ. Coding
agents you already use (Codex, Claude Code, Antigravity) can carry out the work inside a sandbox, under your explicit,
signed project permissions. A change is applied only after your project's own tests pass in isolation.
[More about the roles](guide/roles.md).

## Principles

<div class="grid cards" markdown>

-   **You own your providers and usage**

    Deciplain adds no usage limits, message limits, budgets, spending caps or recurring payment prompts. Usage,
    quota and billing stay with your provider account. Keys are optional wherever a provider needs none, and local
    models work too.

-   **No silent changes**

    Deciplain never switches you from a free model to a paid one, never invents prices and never works around a
    provider's own limits. A cost is shown as reported, as an estimate from listed prices, or as unknown.

-   **Permission, not trust by default**

    Projects run only with your signed permission for the actions, folders and models you approved. Changing a
    role's provider never widens an existing permission.

-   **Local and private**

    Everything runs on your computer. Deciplain contacts only the services you set up, and has no telemetry and no
    account of its own.

</div>

## See it

| | |
|---|---|
| ![Choosing a provider for each role](screenshots/choose-provider.png){ .dp-shot } | ![A custom API provider](screenshots/custom-provider.png){ .dp-shot } |
| **First start:** choose a popular online provider, any OpenAI- or Anthropic-compatible API, or local models, separately for each role. | **Custom API providers:** a name, an API format, a base URL and, if needed, a key. |
| ![Settings, AI providers](screenshots/ai-providers.png){ .dp-shot } | ![The offline demonstration](screenshots/demonstration.png){ .dp-shot } |
| **Settings → AI providers:** change a role's provider or model at any time. | **Offline demonstration:** seven recorded steps, from your problem to the verified result, each with its evidence. Clearly labelled; nothing is sent. |

## Platforms

| Platform | Status |
|---|---|
| Linux (x86-64): Debian, Ubuntu, Fedora | Release candidate. The full feature set, including sandboxed coding agents, in a browser window. |
| Windows 10 and 11 (64-bit) | <span class="dp-status-experimental">Experimental.</span> Conversation, planning, projects, providers, and AI-written code changes in a sandbox, in a window of its own. No coding agents. |
| macOS (Apple Silicon and Intel) | <span class="dp-status-experimental">Experimental.</span> Same scope as Windows in a browser window, plus coding agents as an experiment: no signed-in run tested yet. |

What each status means, and what has been verified where: [Platform support](reference/platform-support.md).

Deciplain is developed in the open on [GitHub](https://github.com/Boussenme/deciplain): source code, releases, issues
and this documentation all live there.
