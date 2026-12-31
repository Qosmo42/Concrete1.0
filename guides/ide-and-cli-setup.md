# IDE & CLI Setup Guide for GPT-6.3 Astra

Use GPT-6.3 Astra across Codex CLI, VS Code (Cline & Roo Code), OpenCode, and OpenRouter in under 2 minutes.

---

## 1. OpenAI Codex CLI (Recommended — v0.178+)

Update Codex CLI to the latest release so `gpt-6.3-astra`, `/goal`, and `/persistent` are available:

```bash
npm install -g @openai/codex@latest
codex --version
```

Install this repository's Codex profile, `AGENTS.md` rules, and 12 Agent Skills in one command:

**macOS / Linux:**
```bash
bash scripts/install.sh
```

**Windows (PowerShell):**
```powershell
powershell -ExecutionPolicy Bypass -File scripts/install.ps1
```

Launch Codex with the Astra profile (runs `gpt-6.3-astra` at `medium` effort without modifying your default `~/.codex/config.toml`):

```bash
codex -p astra
```

---

## 2. OpenCode (Terminal Coding Agent with $0 Fallback)

Copy [`configs/opencode.json`](../configs/opencode.json) to your project root as `opencode.json` (or `~/.config/opencode/opencode.json`).

It configures:
- **Primary model:** `openai/gpt-6.3-astra` (1.05M context, 128K output)
- **Small / helper model:** `openrouter/free` ($0 fallback for lightweight tasks)

Export your key and run:
```bash
export OPENAI_API_KEY="sk-..."
export OPENROUTER_API_KEY="sk-or-..."   # optional, for $0 fallback
opencode
```

---

## 3. VS Code — Cline & Roo Code

1. Open **Cline** or **Roo Code** settings in VS Code.
2. Match the values in [`configs/cline-roo-settings.json`](../configs/cline-roo-settings.json):
   - **API Provider:** `OpenAI Compatible` (or `OpenAI`)
   - **Base URL:** `https://api.openai.com/v1` (or `https://openrouter.ai/api/v1` for OpenRouter)
   - **Model ID:** `gpt-6.3-astra` (or `openai/gpt-6.3-astra` on OpenRouter)
   - **Reasoning Effort:** `medium`

---

## 4. Migrating an Existing App from `gpt-6.2-astra`

1. Change `model` from `"gpt-6.2-astra"` to `"gpt-6.3-astra"`.
2. **Remove `pro` mode:** if you set `reasoning.mode = "pro"`, delete it (unsupported on 6.3).
3. **Replace `ultrafast`:** change `service_tier: "ultrafast"` to `"fast"` or omit it to use Standard (already 25% faster).
4. **Trim over-prompting:** remove redundant formatting/style lectures one at a time and test against your evals.
