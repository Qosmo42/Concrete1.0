<div align="center">

<a href="https://github.com/KhairallahA/awesome-free-astra-6.3">
  <img alt="awesome-free-astra-6.3: Verified $0 access paths, 90% cost-cutting playbook, runnable Responses API code, and 12 Codex Agent Skills for GPT-6.3 Astra" src="assets/banner.png" width="100%">
</a>

<br/>

[![Model](https://img.shields.io/badge/model-gpt--6.3--astra-10b981?style=flat-square)](https://developers.openai.com/api/docs/models/gpt-6.3-astra)
[![Context](https://img.shields.io/badge/context-1.05M_tokens-38bdf8?style=flat-square)](https://developers.openai.com/api/docs/models/gpt-6.3-astra)
[![Agent Skills](https://img.shields.io/badge/Codex_Skills-12-818cf8?style=flat-square)](#-the-12-codex-agent-skills)
[![Verified](https://img.shields.io/badge/verified-2026--12--19-10b981?style=flat-square)](SOURCES.md)
[![Stars](https://img.shields.io/github/stars/KhairallahA/awesome-free-astra-6.3?style=flat-square&logo=github&color=10b981)](https://github.com/KhairallahA/awesome-free-astra-6.3/stargazers)
[![License](https://img.shields.io/badge/license-MIT-1f2937?style=flat-square)](LICENSE)

<br/>

**[💸 $0 Access & Grants](#-every-verified-way-to-access-gpt-63-astra)** &nbsp;·&nbsp;
**[🚀 60-Second Start](#-60-second-start)** &nbsp;·&nbsp;
**[📊 Benchmarks](#-official-specs--benchmarks)** &nbsp;·&nbsp;
**[💰 Pricing & Savings](#-api-pricing--90-cost-cutting)** &nbsp;·&nbsp;
**[🧰 12 Codex Skills](#-the-12-codex-agent-skills)** &nbsp;·&nbsp;
**[🔥 Runnable Code](#-runnable-responses-api-examples)** &nbsp;·&nbsp;
**[🧯 Fixes](#-troubleshooting)**

</div>

---

## ⚡ What is this?

The complete, zero-hype open-source kit for **OpenAI GPT-6.3 Astra** (released **December 11, 2026**) — built for developers who want to use, test, and automate Astra for **$0 or the lowest possible cost**.

- 💸 **Honest $0 & Grant Access Matrix:** Every real free path right now (Arena.ai Battle/Agent/Code Arena, up to $1,000 Researcher Access credits, OpenAI for Startups, included Pro/Business API credits) — plus an honest callout of what is *not* free.
- 📉 **90% Cost-Cutting Playbook + Calculator:** Exact math for 95% prompt caching ($0.40/1M), 50% Batch API ($4/$20), dodging the 272K Long-Context cliff ($8 → $16), and hybrid $0 routing.
- 🔥 **6 Runnable Responses API Scripts:** Copy-paste Python & curl examples for **24-hour Persistent Reasoning** (`clock` tool), **Native Audio** (`input_audio`), **Native Video** (`video_read`), and a **Hybrid $0 + Astra Router**.
- 🧰 **1-Paste Codex CLI & Multi-IDE Setup:** 12 focused Codex Agent Skills, 10 verified `AGENTS.md` rules, a clean `codex -p astra` profile (never overwrites your `config.toml`), plus configs for **OpenCode** and **VS Code (Cline / Roo Code)**.
- 🔍 **100% Primary-Source Verified:** Every price, rate limit, benchmark, and API flag is linked directly to official OpenAI documentation in [`SOURCES.md`](SOURCES.md).

---

## 🚀 60-Second Start

### Option A: Use GPT-6.3 Astra for $0 in your browser right now
Open **[Arena.ai](https://arena.ai)** (no card required) and test GPT-6.3 Astra in **Agent Arena** (with web search, filesystem & terminal tools), **Code Arena (WebDev)**, **Battle Mode**, or **Direct Mode** during open promotional windows.

### Option B: Install the Codex CLI profile, `AGENTS.md` rules & 12 Skills (macOS / Linux)
```bash
git clone https://github.com/KhairallahA/awesome-free-astra-6.3 && cd awesome-free-astra-6.3
python3 scripts/check_env.py          # checks Python, OpenAI SDK, Codex CLI & keys
bash scripts/install.sh               # installs codex -p astra, AGENTS.md block & 12 skills
codex -p astra                        # launches GPT-6.3 Astra at optimal medium effort
```

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/install.ps1
codex -p astra
```

### Option C: Call GPT-6.3 Astra via the Responses API
```bash
export OPENAI_API_KEY="sk-..."
python3 examples/hello_astra.py "Find the race condition in this async worker pool" --effort medium
```

---

## 💸 Every Verified Way to Access GPT-6.3 Astra

*Checked December 19, 2026 against official provider pages. Structured data in [`data/access-matrix.json`](data/access-matrix.json).*

| Path | Type | Cost | Card | Includes `gpt-6.3-astra`? | What You Get |
|---|---|---|---:|:---:|---|
| **[Arena.ai](https://arena.ai)** | 🟢 `$0 Direct` | **$0** | No | ✅ | Battle Mode, Agent Arena (web search, filesystem, terminal), Code Arena (WebDev), Text/Vision/Doc + promo Direct Mode windows |
| **[OpenAI Researcher Access](https://openai.com/science/researcher-access/)** | 🎁 `Grant` | **$0 (up to $1,000)** | No | ✅ | Up to $1,000 in OpenAI API credits for qualifying safety, risk, or societal-impact research |
| **[OpenAI for Startups](https://openai.com/startups/)** | 🎁 `Grant` | **$0 (VC partner)** | No | ✅ | API credit grants and resources for startups backed by partner VCs |
| **[ChatGPT Pro / Business API Benefit](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)** | 🔁 `Included` | **$0 extra** | Yes | ✅ | Eligible Pro ($100–$500/mo) and Business ($20–$25/seat) plans include monthly API credits usable on `gpt-6.3-astra` |
| **[OpenAI Data-Sharing Daily Quota](https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai)** | 🔁 `$0 Daily Alt` | **$0/day** ($5 bal.) | Yes | ❌ *(older models)* | **1M tokens/day** (Launch/Grow) or **250K/day** (Build) on `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-luna` — ideal for the cheap half of a hybrid router |
| **[ChatGPT Plus (Codex & Work)](https://developers.openai.com/codex/pricing)** | 💳 `Best Value` | **$20 / month** | Yes | ✅ | 3x GPT-6.2 Astra usage: ~18–150 local Codex messages every 5 hours (plus weekly limits) |
| **[OpenAI API](https://developers.openai.com/api/docs/models/gpt-6.3-astra) / [OpenRouter](https://openrouter.ai/openai/gpt-6.3-astra)** | 💳 `Pay-As-You-Go` | **$8 in / $40 out** | Yes | ✅ | Zero monthly fee; 95% off cached input ($0.40/1M) and 50% off Batch ($4/$20) |

> **Honest reality check:** ChatGPT **Free ($0)** and **Go ($8/mo)** do **not** include GPT-6.3 Astra (Codex on Free/Go is limited to GPT-6 Luna). Full details and hybrid-routing setups are in [`guides/free-access-and-credits.md`](guides/free-access-and-credits.md).

---

## 📊 Official Specs & Benchmarks

### Model Specifications
| Property | Verified Value |
|---|---|
| **Model ID** | `gpt-6.3-astra` (released Dec 11, 2026) |
| **Context Window** | **1,050,000 tokens** (922,000 max input · 128,000 max output) |
| **Knowledge Cutoff** | May 18, 2026 |
| **Modalities** | Input: Text, Image, **Native Audio**, **Native Video (`video_read`)** · Output: Text |
| **Reasoning Effort** | `low`, `medium` *(recommended default)*, `high`, `xhigh`, `max` — or **24h Persistent Mode** |
| **Speed & Modes** | 25% faster serving than GPT-6.2 Astra · Supports Standard, Batch & Fast · *No Pro or Ultrafast mode* |

### Official Launch Benchmarks (Score & Cost per Task)
*Source: [Introducing GPT-6.3 Astra](https://openai.com/index/introducing-gpt-6-3-astra/). Machine-readable data in [`data/benchmarks.json`](data/benchmarks.json).*

| Benchmark | Domain | **GPT-6.3 Astra** | Claude Opus 5.5 | Claude Fable 5.2 | Gemini 4 Neon |
|---|---|---:|---:|---:|---:|
| **Terminal-Bench 4.1** | Agentic coding | **67.3% ($4.40)** | 65.8% ($14.30) | 65.8% ($49.98) | 61.2% ($5.82) |
| **Vals Code Migration v1.1** | Agentic coding | **89.6% ($46.77)** | 80.5% ($72.30) | 85.8% ($68.68) | 75.8% ($18.09) |
| **FrontierCode-AA 2.0** | Agentic coding | **48.4% ($7.78)** | 46.9% ($13.46) | 48.8% ($43.37) | 44.4% ($8.65) |
| **Vals Index v2.3** | Professional work | **71.7% ($15.94)** | 68.6% ($24.93) | 70.4% ($17.93) | 69.8% ($7.36) |
| **AA Intelligence Index v5.0.2** | General capabilities | **64.0 ($6.13)** | 59.1 ($10.04) | 64.8 ($26.54) | 61.5 ($6.44) |
| **Terminal-Bench-Science 0.1** | Scientific research | **78.9% ($10.28)** | 63.3% ($23.21) | 74.6% (—) | 70.5% (—) |
| **Harvey Legal Agent v1.1** | Multi-step legal | **17.5% ($13.22)** | 4.2% ($17.93) | 7.2% ($39.84) | 5.8% ($7.57) |
| **Julius DeepFinance** | Deal analysis | **64.7% ($5.99)** | 54.8% ($8.63) | 62.0% ($37.77) | — |
| **Data Science (internal)** | Business analysis | **51.0% ($13.83)** | 38.9% ($15.74) | 43.5% ($42.31) | 45.7% ($5.24) |

---

## 💰 API Pricing & 90% Cost-Cutting

| Tier | Input / 1M | Cached Input / 1M | Cache Write (30m / 12h) | Output / 1M |
|---|---:|---:|---:|---:|
| **Standard (≤ 272K context)** | **$8.00** | **$0.40** *(95% off)* | $10.00 / $20.00 | **$40.00** |
| **Long Context (> 272K input)** | $16.00 *(2x)* | $0.80 *(2x)* | $20.00 / $40.00 | $60.00 *(1.5x)* |
| **Batch API (≤ 272K, async)** | **$4.00** *(50% off)* | **$0.20** | — | **$20.00** *(50% off)* |
| **Fast Mode (≤ 272K)** | $16.00 *(2x)* | $0.80 | — | $80.00 *(2x)* |

**API Rate Limits:** Build `5,000 RPM / 1M TPM` · Launch `10,000 RPM / 4M TPM` · Grow `15,000 RPM / 40M TPM`.

Model your exact savings before running a job:
```bash
python3 scripts/cost_calculator.py --input 100000 --cached 75000 --output 5000
```

Read the full 6-part cost playbook: [`guides/cut-astra-costs-90-percent.md`](guides/cut-astra-costs-90-percent.md).

---

## 🧰 The 12 Codex Agent Skills

Installed automatically by `scripts/install.sh` (or `scripts/install.ps1`) into `~/.codex/skills/`, alongside the `codex -p astra` profile and the marked 10-rule block in `~/.codex/AGENTS.md`. Run `scripts/uninstall.sh` (or `scripts/uninstall.ps1`) anytime to remove cleanly.

| Skill | Purpose |
|---|---|
| [`$astra-brief`](skills/astra-brief/SKILL.md) | 5-line scope, done-check, and approval boundary before touching multi-file code |
| [`$astra-cost-guard`](skills/astra-cost-guard/SKILL.md) | Stay under the 272K context cliff, preserve prompt cache prefixes, use Batch |
| [`$astra-effort-picker`](skills/astra-effort-picker/SKILL.md) | Pick `low` / `medium` / `high` / `xhigh` / `max` or 24h Persistent mode |
| [`$astra-persistent-run`](skills/astra-persistent-run/SKILL.md) | Safe, machine-verifiable `/goal` + `/persistent` multi-hour runs |
| [`$astra-verify-adversarial`](skills/astra-verify-adversarial/SKILL.md) | Try to disprove your own diagnosis and fix before claiming done |
| [`$astra-ui-builder`](skills/astra-ui-builder/SKILL.md) | Responsive 3-viewport UI workflow grounded in existing design tokens |
| [`$astra-motion-check`](skills/astra-motion-check/SKILL.md) | Frame-by-frame physics & continuity check for WebGL / CSS / 3D motion |
| [`$astra-code-review`](skills/astra-code-review/SKILL.md) | High-signal PR review (correctness, concurrency, security, perf cliffs) |
| [`$astra-security-audit`](skills/astra-security-audit/SKILL.md) | Secrets, AuthN/AuthZ, injection, supply-chain & agent permission audit |
| [`$astra-refactor-safe`](skills/astra-refactor-safe/SKILL.md) | Behavior-preserving multi-file refactors and cross-language migrations |
| [`$astra-audio-video`](skills/astra-audio-video/SKILL.md) | Native `input_audio` & `video_read` debugging with exact timestamps |
| [`$astra-prompt-trim`](skills/astra-prompt-trim/SKILL.md) | Strip legacy GPT-6.2 flags (`pro`, `ultrafast`) and over-prompting |

---

## 🔥 Runnable Responses API Examples

| Script | What It Does |
|---|---|
| [`examples/curl_responses.sh`](examples/curl_responses.sh) | Minimal `curl` call to `v1/responses` with selectable reasoning effort |
| [`examples/hello_astra.py`](examples/hello_astra.py) | Python quickstart that prints output + exact token usage & USD cost |
| [`examples/persistent_24h.py`](examples/persistent_24h.py) | 24-hour Persistent Reasoning (`background=True`, `clock` tool, optional polling) |
| [`examples/audio_understanding.py`](examples/audio_understanding.py) | Native audio analysis via Files API (`purpose="user_data"`) + `input_audio` |
| [`examples/video_understanding.py`](examples/video_understanding.py) | Native video analysis via server `video_read` tool + `input_video_reference` |
| [`examples/cost_router.py`](examples/cost_router.py) | Hybrid router: sends routine tasks to `openrouter/free` ($0) or `gpt-6-luna`, escalates hard tasks to `gpt-6.3-astra` |

---

## 📚 Guides & Copy-Paste IDE Configs

### Deep-Dive Guides
- [`guides/free-access-and-credits.md`](guides/free-access-and-credits.md) — Every $0 path, grant program, and honest Free/Go/Data-Sharing breakdown
- [`guides/cut-astra-costs-90-percent.md`](guides/cut-astra-costs-90-percent.md) — Prompt caching, Batch API, 272K cliff, effort selection & hybrid routing
- [`guides/persistent-audio-video.md`](guides/persistent-audio-video.md) — Deep dive into 24h Persistent Mode, Native Audio & `video_read`
- [`guides/ide-and-cli-setup.md`](guides/ide-and-cli-setup.md) — Setup for Codex CLI 0.178+, OpenCode, VS Code (Cline / Roo Code) & GPT-6.2 migration

### Ready-to-Use Configs
- [`configs/astra.config.toml`](configs/astra.config.toml) — Codex CLI profile (`codex -p astra`)
- [`configs/opencode.json`](configs/opencode.json) — OpenCode config with `openai/gpt-6.3-astra` + `openrouter/free` ($0 helper)
- [`configs/cline-roo-settings.json`](configs/cline-roo-settings.json) — VS Code Cline / Roo Code settings

---

## 🧯 Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Unsupported mode: pro` | GPT-6.3 Astra removed Pro reasoning mode | Delete `reasoning.mode` from your API request |
| `Invalid service_tier: ultrafast` | GPT-6.3 Astra does not support Ultrafast mode | Change `service_tier` to `"fast"` or omit it (Standard is already 25% faster) |
| Persistent API call rejected | Fixed `reasoning.effort` set alongside persistent deadline, or missing `clock` tool | Omit `reasoning.effort`, set `background=True`, and pass `tools=[{"type": "clock"}]` |
| `/persistent` or `/goal` not found in Codex | Codex CLI is older than v0.178 | Run `npm install -g @openai/codex@latest` |
| Sudden 2x jump in API bill | Prompt crossed 272,000 input tokens | Trim logs/lockfiles to stay ≤ 272K; run `python3 scripts/cost_calculator.py` |

---

## 🧪 Verify This Repo

```bash
python3 scripts/verify_repo.py              # checks links, JSON/TOML/Python/Bash syntax & all 12 skills
python3 scripts/verify_repo.py --check-urls # also verifies external URLs live
```

## 🔍 Sources & License

Every fact, benchmark, and rule is cited in [`SOURCES.md`](SOURCES.md). Contributions welcome — see [`CONTRIBUTING.md`](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
