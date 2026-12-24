<p align="center">
  <img src="art/cover.webp" alt="Comic book cover. SkimpCode, issue no. 1, free, starring Skimmer: a small hooded figure with glowing cyan eyes leaps between rooftops, trailing a cyan cable to a laptop." width="100%">
</p>

<h2 align="center">Stop renting intelligence by the token. Own it.</h2>

<p align="center">
  Every coding agent you already pay for — <b>Claude Code</b>, <b>Codex</b>, <b>Antigravity / Gemini</b>, <b>OpenRouter</b>, <b>Grok</b>, <b>Cerebras</b>, and <b>Ollama</b> — in one native Mac workspace.<br>
  Now with <b>Owned Intelligence</b> (0-token formally proven local functions), <b>Seamless Multi-Account &amp; 6-Provider Quota Failover</b>, <b>Banzai 4-Agent Native Desktop Control</b>, <b>WholeStack Full-Stack App Builder</b>, <b>Code Check</b>, and <b>Night Shift</b>.
</p>

<p align="center">
  <a href="https://github.com/gentianmevlani/skimpcode/actions/workflows/ci.yml"><img src="https://github.com/gentianmevlani/skimpcode/actions/workflows/ci.yml/badge.svg" alt="Open-Core CI"></a>
  <a href="LICENSE-APACHE"><img src="https://img.shields.io/badge/Open--Core-Apache--2.0-2ad4f5" alt="Open-Core License: Apache-2.0"></a>
  <a href="https://skimpcode.com/#download"><img src="https://img.shields.io/badge/macOS-Apple%20silicon%20%C2%B7%20Free-0f172a" alt="macOS Apple silicon · Free"></a>
</p>

<p align="center">
  <a href="https://skimpcode.com/">skimpcode.com</a> ·
  <a href="#10-second-quickstart">10-Second Quickstart</a> ·
  <a href="#open-core-in-this-repo">Open-Core SDK</a> ·
  <a href="#-page-one">Read the Comic</a> ·
  <a href="#tale-of-the-tape">Benchmarks</a> ·
  <a href="https://github.com/gentianmevlani/skimpcode/releases/latest">Mac Releases</a> ·
  <a href="#letters-to-the-editor">FAQ</a>
</p>

---

## 10-Second Quickstart

**1. Get the Mac App (Free · Apple silicon · Signed & Notarized):**  
**[Download SkimpCode for Mac at skimpcode.com](https://skimpcode.com/#download)** or grab the latest build from **[GitHub Releases](https://github.com/gentianmevlani/skimpcode/releases/latest)**.

**2. Verify Owned Intelligence Offline in 3 Seconds (Node.js >= 20, Zero Dependencies):**

```bash
git clone https://github.com/gentianmevlani/skimpcode && cd skimpcode
node packages/owned-intelligence/examples/demo.mjs
```

```text
1. Cryptographic Receipt (islx.execution-receipt/v1) & Signer Pinning
   PASS Integrity check   VERIFIED (integrity only: signer not pinned)
   PASS Pinned signer     VERIFIED (ed25519-176fbb0b6d03)
   PASS Verified in < 1 ms · 0 model tokens (48-byte Wasm, 0 host imports)

2. Deterministic WebAssembly Execution + Source Parity
   PASS 24/24 inputs verified locally · 0 model tokens
   Samples: shipping(0) -> 25¢ · shipping(43) -> 326¢ · shipping(101) -> 732¢ · shipping(10000) -> 70025¢

3. Fail-Closed Drift & Tamper Defense
   BLOCKED Silent source edit (items * 8 + 25)    -> SOURCE_DRIFT_DETECTED
   BLOCKED 1-byte tampered WebAssembly binary     -> WASM_TAMPERED
   BLOCKED Out-of-contract input shipping(10001)  -> DOMAIN_VIOLATION
   BLOCKED Forged Ed25519 receipt core payload    -> SIGNATURE_INVALID
   BLOCKED Receipt re-signed with attacker key    -> SIGNER_MISMATCH
```

---

## What Ships in SkimpCode

- **Owned Intelligence (`.isl` / `.islx`):** When an agent solves recurring deterministic project logic, crystallize it into a Z3 + cvc5 formally proven, Ed25519-signed WebAssembly function that answers future turns across every provider in **0 model tokens**—and blocks stale reuse automatically the instant source or contracts drift.
- **Seamless Multi-Account & 6-Provider Failover:** Rotate across multiple signed-in Claude Code or Codex accounts and fail over across all six takeover providers — **Claude Code, Codex, Antigravity / Gemini, OpenRouter, Cerebras, and Grok** — without losing the active thread, scope locks, or test state. (Local Ollama models are supported agents that stay strictly local and never enter automatic failover.)
- **Skimmer (Built-In Lean Coding Agent):** Traces callers and locates candidate files locally on your Mac for zero tokens, trims prompt bloat, and verifies syntax + targeted tests before calling a turn done (**98% lower API-equivalent cost** and **72% fewer tokens** than default baselines).
- **Banzai 4-Agent Native Desktop Control:** Voice- or text-brief up to four simultaneous macOS agents—each with its own color-coded cursor, app fence, live desktop widget board, hand-tracking notch tools, and confirmation guardrails before sending, paying, deleting, or publishing.
- **WholeStack Full-Stack App Builder:** Turn a product brief into a working full-stack web application with tailored visual direction, realistic domain data, and an embedded local Postgres database you can preview and iterate immediately.
- **Code Check & Night Shift:** Fence agent edits to specific files, lock your test suite against silent tampering, audit diffs turn by turn, and queue overnight branches that wake you with a verified morning `REPORT.md`.

---

## Open-Core in This Repo

All code, specifications, schemas, and audit scripts in `packages/`, `extensions/`, `benchmarks/`, and `tests/` are open source under **[Apache-2.0](LICENSE-APACHE)** with **zero external npm dependencies**:

| Path | What It Is | Run It |
| --- | --- | --- |
| [`packages/owned-intelligence/`](packages/owned-intelligence/README.md) | [`.isl` / `.islx` v1.0 Specification](packages/owned-intelligence/SPEC.md), TypeScript types, offline Ed25519 receipt verifier (`node:crypto`), 3x SHA-256 drift detector, and deterministic WebAssembly runner | `node packages/owned-intelligence/bin/skimpcode-verify.mjs --example --call 17` |
| [`extensions/`](extensions/README.md) | Open TypeScript schemas & validator for community **Themes** ([`tokyo-midnight.json`](extensions/themes/tokyo-midnight.json)), **Agent Skills** ([`clean-pr-review`](extensions/skills/clean-pr-review/SKILL.md)), and **Banzai Playbooks** ([`morning-triage.json`](extensions/banzai-playbooks/morning-triage.json)) | `node extensions/validate.mjs` |
| [`benchmarks/`](benchmarks/RESULTS.md) | Head-to-head task results and reproducible offline arithmetic + 0-token invariant auditor ([`verify-results.mjs`](benchmarks/verify-results.mjs)) | `node benchmarks/verify-results.mjs` |

Want to add a theme, skill, Banzai 4-agent playbook, or verifier improvement? See **[CONTRIBUTING.md](CONTRIBUTING.md)**—PRs take 5 minutes.

---

## 💥 Page one

<img src="art/page-1.webp" alt="Page one, Tuesday, 2 A.M. A worn-out developer slumps at the desk while Skimmer, a small hooded figure, crouches on the monitor: 'Checkout froze. Again.' A robot sits powered down beside an hourglass: 'Out of turns. Mid-fix.' Skimmer catches glowing coins in a net: 'Where did the tokens go?'" width="100%">

It's 2 a.m. and checkout is frozen. Your agent finds the bug, then runs out of turns halfway through the fix.

- **Trace it.** Ask what calls a function and jump to the line. Your Mac answers from your code, with no model call.
- **Own recurring rules.** Save verified calculations as signed local WebAssembly functions that answer across every agent in **0 tokens** and refuse stale source automatically.
- **See the meter.** Context X-Ray breaks a conversation down into input, output, cache, and verified local reuse so you know exactly where every token went.

## 💥 Page two

<img src="art/page-2.webp" alt="Page two, Enter Skimmer. Skimmer passes a stack of papers from one robot to the next: 'New agent. Same thread.' Skimmer plugs a glowing cable into a robot: 'Plug in the plan you already have.' Skimmer slices a screen into four with a blade of light: 'Four angles. One bug.'" width="100%">

- **Switch accounts & providers, keep the thread.** Start in Claude Code, rotate to a second signed-in profile, or fail over across the six takeover providers (Claude Code, Codex, Antigravity / Gemini, OpenRouter, Cerebras, and Grok) with the task, rules, and failed test intact. When you want to work 100% offline, pick a local Ollama model on your Mac.
- **Work four at a time.** Split the coding workspace into up to four panes to compare fixes head to head—or brief **Banzai**'s four app-fenced desktop agents in one sentence.
- **Point at the problem.** Pick an element in the built-in browser—or build a full-stack app from scratch with **WholeStack**—and iterate right on your Mac.

### Plug in the plan you already have

| You have | What to do | What SkimpCode uses |
| --- | --- | --- |
| **Claude subscription(s)** | Sign in to Claude Code (1 or more profiles) | Your Claude plan(s) |
| **ChatGPT subscription(s)** | Sign in to Codex (1 or more profiles) | Your ChatGPT plan(s) |
| **Google account** | Sign in to Antigravity | Your Antigravity / Gemini plan |
| **API key** | Paste it in Settings | OpenRouter, Grok, Google AI, or Cerebras, at their prices |
| **None of these** | Run Ollama, LM Studio, llama.cpp, or MLX | Your Mac, 100% offline |

SkimpCode starts the provider's own CLI or app on your Mac, where you signed in. It never asks for your password and never reads your login token.

## 💥 Page three

<img src="art/page-3.webp" alt="Page three, No loose ends. Skimmer draws a glowing circle around one sheet of paper while the rest stay chained and padlocked: 'One file. Nothing else.' Skimmer slams down a giant stamp: 'It checks its own work.' Skimmer and a robot bump fists at dawn: 'Green by sunrise.'" width="100%">

- **Set the boundary.** Limit a chat to the files you choose and lock your tests. Edits outside the fence are flagged and restored where possible.
- **Code Check before it's called done.** Skimmer inspects every file it changed and runs targeted syntax and test checks. If something broke, it repairs on the same thread—or tells you honestly.
- **Rewind.** Open the diff behind any turn and undo its checkpointed edits in one click.

## Night Shift

Pin “Fix checkout on retry two” in **Settings → Night Shift**, set your wake time, and leave SkimpCode open. Overnight builds use Claude Code or Codex—and if both are signed in, one takes over cleanly when the other hits a rolling window cap.

Project edits stay fenced on a separate local branch. Banzai can verify finished pages on an unlocked, idle Mac. In the morning, open `REPORT.md` to see what’s **Done**, what **Needs you**, and what’s **Unfinished**, then inspect every diff before merging.

[See the sample morning report](https://skimpcode.com/#night)

## Tale of the tape

<img src="art/tape.webp" alt="Comic-style bar chart, what one task costs, shorter is better. Skimmer: $0.006 per task, 7 of 7 passed. Claude Code default: $0.28 per task, 7 of 7 passed. Claude Code Sonnet: $0.12 per task, 7 of 7 passed." width="100%">

We gave each agent the same coding tasks in a fresh repository. Hidden tests decided who passed.

| Agent | Passed | Avg cost per task | Avg time per task | Total tokens |
| --- | --- | --- | --- | --- |
| **Skimmer** | **7 of 7** | **$0.006** | **25 seconds** | **525k** |
| Claude Code, default (Opus 5.5) | 7 of 7 | $0.28 | 37 seconds | 1.86M |
| Claude Code, Sonnet 5.5 | 7 of 7 | $0.12 | 24 seconds | 1.51M |

Cost is what the same tokens would cost at API prices. On a subscription you don't pay it directly, but it shows how fast a task eats into your rolling window.

**Skimmer used 98% less API-equivalent cost, 72% fewer tokens, and finished 32% faster than Claude Code's default** while passing every hidden test. It also passed an 8th unseen task (`autosave`, $0.006) before the baseline account hit its 5-hour quota cap mid-turn.

**Small print:** this is 1 run per task on a small repository (~135 files), so it is noisy until multi-rep runs finish and gains are smaller on repos over 400 files. [Every number and how we got it](benchmarks/RESULTS.md) · audit the math yourself with `node benchmarks/verify-results.mjs`.

## Get it

| | |
| --- | --- |
| **Price** | Free (personal & commercial use) |
| **Needs** | A Mac with Apple silicon |
| **Included** | Skimmer, Owned Intelligence, Multi-Account & 6-Provider Failover, Banzai (4 Desktop Agents + Hand Tracking), WholeStack App Builder, Code Check, and Night Shift |

**[Download SkimpCode for Mac at skimpcode.com](https://skimpcode.com/#download)** · **[View Releases & SHA-256 Checksums](https://github.com/gentianmevlani/skimpcode/releases/latest)**

## Letters to the editor

**Is it open source?**<br>
SkimpCode follows a transparent **Open-Core** model:
- **Open Source ([Apache-2.0](LICENSE-APACHE)):** Everything in [`packages/owned-intelligence/`](packages/owned-intelligence/README.md) (the `.isl` / `.islx` specification, TypeScript schemas, standalone Ed25519 + SHA-256 + WebAssembly receipt verifier), [`extensions/`](extensions/README.md) (Community Themes, Agent Skills, and Banzai Playbooks SDK), and [`benchmarks/`](benchmarks/RESULTS.md) is open source and accepts pull requests.
- **Free Mac App ([LICENSE.md](LICENSE.md)):** The SkimpCode macOS desktop app (including Skimmer, Banzai native OS runtime, and WholeStack app synthesis) is free for personal and commercial work; its desktop source code is private.

**Does it see my Claude, ChatGPT or Google login?**<br>
No. You sign in through each provider's own app or CLI on your Mac. SkimpCode launches that tool and streams its output without asking for or reading your password or session token.

**Will it use up my plan?**<br>
It uses your plan the same way that provider's own CLI does—except Skimmer trims context bloat and **Owned Intelligence** serves proven local functions for **0 tokens**. If you pin a single profile, SkimpCode stops when that profile hits its limit and tells you. Multi-account rotation (across extra Claude Code or Codex profiles you add) and 6-provider quota failover are strictly opt-in under your control, and local-only threads never fall back to a hosted service.

**Where does my code go?**<br>
To the model provider you select, and nowhere else by default. Owned Intelligence `/local` calls and local models (Ollama, LM Studio, llama.cpp, MLX) stay 100% on your Mac. See [Privacy](PRIVACY.md).

**Can I contribute a theme, skill, or Banzai playbook?**<br>
Yes! Copy any starter in [`extensions/`](extensions/README.md), run `node extensions/validate.mjs`, and open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md).

**Is this made by Anthropic, OpenAI, Google, or xAI?**<br>
No. SkimpCode is independent, and none of them endorse or sponsor it. Their names and trademarks belong to their respective owners.

**I found a bug.**<br>
[Open an issue](https://github.com/gentianmevlani/skimpcode/issues/new/choose). Found a security vulnerability? [Report it privately](SECURITY.md).

<p align="center">
  <img src="art/the-end.webp" alt="Skimmer sits on a rooftop at sunrise, holding a cyan cable that winds across the city. 'To be continued on your Mac...'" width="100%">
</p>

<p align="center">
  <a href="LICENSE-APACHE">Apache-2.0 (Open-Core)</a> ·
  <a href="LICENSE.md">App License</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>
