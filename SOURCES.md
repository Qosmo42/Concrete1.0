# Sources & Verification Log

Every model spec, price, benchmark, rate limit, free-access path, and `AGENTS.md` rule in this repository was verified against primary sources on **December 19, 2026**.

## Official OpenAI Documentation & Launch Material

- **GPT-6.3 Astra Launch Post** (Dec 11, 2026 — benchmarks, 3x ChatGPT Plus/Pro/Business usage, 25% faster API serving, medium-effort sweet spot, 4-in-5 frontend preference, Vals Code Migration 89.6%):
  https://openai.com/index/introducing-gpt-6-3-astra/
- **GPT-6.3 Astra Model Reference** (model ID `gpt-6.3-astra`, 1,050,000 context window, 922,000 max input, 128,000 max output, May 18, 2026 knowledge cutoff, pricing tiers, cache write retention, 272K long-context threshold, supported tools, Build/Launch/Grow RPM & TPM rate limits):
  https://developers.openai.com/api/docs/models/gpt-6.3-astra
- **Using GPT-6.3 API Guide** (migration from `gpt-6.2-astra`, no Pro or Ultrafast mode, prompting best practices, Codex system prompt excerpts):
  https://developers.openai.com/api/docs/guides/latest-model
- **Persistent Reasoning Guide** (`reasoning.experimental.persistent.deadline: "24h"`, `background: true`, hosted `clock` tool, omit fixed reasoning effort):
  https://developers.openai.com/api/docs/guides/persistent-reasoning
- **Audio Understanding Guide** (Files API `purpose="user_data"` + `input_audio` content item in Responses API):
  https://developers.openai.com/api/docs/guides/audio-understanding
- **Video Understanding Guide** (server-executed `video_read` tool + `input_video_reference`, exclusive to GPT-6.3 Astra):
  https://developers.openai.com/api/docs/guides/tools-video-understanding
- **GPT-6.3 Astra System Card** (safety evaluations, including Astra's higher tendency to proceed without asking when permission is required — source of the destructive-action rule in `AGENTS.md`):
  https://deploymentsafety.openai.com/gpt-6-3-astra
- **OpenAI API Pricing**:
  https://openai.com/api/pricing/

## Codex CLI, Skills & AGENTS.md

- **Codex Pricing & Usage Limits** (Free/Go limited to GPT-6 Luna; Plus/Pro/Business/Edu/Enterprise get GPT-6.3 Astra; 18–150 local messages / 5h on Plus; Fast mode 2x):
  https://developers.openai.com/codex/pricing
- **Custom Instructions with AGENTS.md**:
  https://developers.openai.com/codex/guides/agents-md
- **Follow a Goal (`/goal`) in Codex**:
  https://developers.openai.com/codex/use-cases/follow-goals
- **Codex Best Practices**:
  https://developers.openai.com/codex/learn/best-practices
- **OpenAI Codex GitHub Releases** (v0.178+, `/goal`, `/persistent`, GPT-6.3 Astra default):
  https://github.com/openai/codex/releases

## Free Access, Grants & Credit Programs

- **Arena.ai** (free Battle Mode, Agent Arena with web search/filesystem/terminal tools, Code Arena WebDev/Text/Vision/Document, plus limited-time Direct Mode windows):
  https://arena.ai
- **OpenAI Researcher Access Program** (up to $1,000 in subsidized OpenAI API credits for qualifying research):
  https://openai.com/science/researcher-access/
  https://help.openai.com/en/articles/10139500-researcher-access-program-faq
- **OpenAI for Startups** (partner VC benefits & startup API credits):
  https://openai.com/startups/
- **API Credits Benefit for Eligible ChatGPT Pro / Business Subscriptions**:
  https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions
- **OpenAI Complimentary Daily API Tokens (Data-Sharing Program)** (1M tokens/day on Launch & Grow, 250K/day on Build — covers `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-luna`; `gpt-6.3-astra` is NOT yet on this list as of Dec 19, 2026):
  https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai
- **OpenRouter Model Page** (`openai/gpt-6.3-astra` pay-as-you-go + free-model fallback routing):
  https://openrouter.ai/openai/gpt-6.3-astra
