# AudioFlow v0.3 — Free Cloud Speech-to-Text & Subscription Entitlement Matrix

**Evaluation Date:** 2026-12-17  
**Hard Constraint:** Zero additional financial cost, no automatic billing, no private token extraction, no consumer UI scraping, and **cloud disabled by default** until explicitly authorized by the organization.

---

## 1. Free Cloud STT Services & API Matrix

| Provider / Service | Free Quota (Verified) | Audio Duration / File-Size Limits | Italian Support | Auth & Automatic Billing Behavior | Data Retention / Privacy Notes | System Proxy Compatibility | AudioFlow v0.3 Status |
|---|---|---|---|---|---|---|---|
| **Groq Speech-to-Text Free Tier** (`whisper-large-v3-turbo`) | **10–20 RPM**, **100–2,000 RPD**, **7,200 audio-sec/hr (2 hr)**, **28,800 audio-sec/day (8 hr)**; **10s minimum** counted per request | **25 MB** max upload on Free Tier (`flac`, `mp3`, `wav`, `ogg`, `m4a`, `webm`) | **Yes** (Whisper Large v3 Turbo multilingual) | Free `GROQ_API_KEY` (`Bearer`); **no credit card required** for Free Tier; Developer paid tier (`$0.04/hr`) only if billing is explicitly added | Standard Groq API terms (API inputs not used to train models under standard API policy; verify current Groq Console enterprise terms before organizational use) | Standard HTTPS POST (`api.groq.com:443`), compatible with system TLS/proxy via `urllib` + `truststore` | **Implemented & Disabled by Default** (`groq_free`, fail-closed on HTTP 429/402 & `FreeQuotaTracker`) |
| **Gemini API Free Tier** (Google AI Studio, `gemini-2.5-flash`) | Dynamic per-GCP-project RPM/RPD (historically ~5–15 RPM, ~500 RPD on preview/Flash tiers); audio counted at **25 tokens/sec** (~1,500 tokens/min) | Inline request / File API up to model context window (Batch up to 2 GB) | **Yes** (multimodal audio transcription) | Free AI Studio API key (`x-goog-api-key` / `?key=`); **no credit card required**; paid billing only if Cloud Billing account is explicitly linked | **CRITICAL:** On Google AI Studio Free Tier (outside EEA/UK/CH), Google states inputs/audio **may be reviewed by humans and used for product improvement**. Paid/Vertex or EEA regional protections differ | Standard HTTPS POST (`generativelanguage.googleapis.com:443`) via `urllib` + `truststore` | **Implemented & Disabled by Default** (`gemini_free`, synthetic/non-confidential audio only) |
| **Deepgram** (Nova-3 / Flux Multilingual) | **$200 one-time signup credit** (~700+ hrs); **no recurring free tier** once exhausted | Streaming WebSocket or pre-recorded REST upload | **Yes** (Nova-3 Multilingual) | API key; no credit card for initial $200 credit; stops/prompts when credit hits $0 unless card added | Commercial SaaS retention; requires org DPA | Standard HTTPS/WSS | **Not integrated** (one-time credit, not perpetual free tier) |
| **AssemblyAI** (Universal-2) | **$50 one-time signup credit** (~185+ hrs batch); **no recurring free tier** | REST upload + polling | **Yes** | API key; no credit card upfront; stops when credit exhausted | Commercial SaaS retention; requires org DPA | Standard HTTPS | **Not integrated** (one-time credit, not perpetual free tier) |
| **Cloudflare Workers AI** (`@cf/openai/whisper`) | **10,000 Neurons/day** free daily allocation (recurring) | Small chunked payload limits on edge workers | **Yes** (Whisper) | Cloudflare account + API token; fails/rate-limits at daily cap without paid card | Edge inference; requires Cloudflare account setup | Standard HTTPS | **Reference / Optional** (lower audio payload cap than Groq 25 MB) |
| **Hugging Face Inference API** | **No free serverless tier** (returns **HTTP 402** on free user accounts) | N/A | N/A | Requires paid PRO or pre-purchased credits | N/A | N/A | **REJECTED** (no zero-cost API tier) |
| **Mistral AI** | No standalone Speech-to-Text API | N/A | N/A | N/A | N/A | N/A | **REJECTED** (LLM/vision only, no STT endpoint) |

---

## 2. Subscription Entitlement Verification (ChatGPT, Claude, Antigravity)

Official vendor documentation confirms that consumer/seat chat subscriptions are **legally and technically separate** from developer API billing:

1. **OpenAI ChatGPT Plus / Pro:**
   - **Official Rule:** OpenAI maintains separate billing systems for ChatGPT consumer plans and the OpenAI API Platform. **ChatGPT Plus ($20/mo) includes zero API-key entitlement.** Higher-tier ChatGPT Pro plans require explicitly linking to an API organization to claim any promotional credit allowance.
   - **AudioFlow Decision:** Do **not** assume ChatGPT subscription equals API access; do **not** extract session cookies or automate `chatgpt.com`.

2. **Anthropic Claude Pro:**
   - **Official Rule:** Anthropic documentation explicitly states: *"The Pro plan does not include API usage through the Claude Console."* Moreover, Claude API has no native speech-to-text transcription endpoint.
   - **AudioFlow Decision:** Not usable as a zero-cost STT API.

3. **Google Antigravity / Google Workspace / Gemini:**
   - **Official Rule:** Workspace Team plans (`Team Standard` / `Team Premium`) and `Antigravity Starter Quota` govern in-product Gemini/Antigravity usage, **not** standalone Google AI Studio BYOK keys. In fact, Antigravity documentation specifies that personal Gemini API keys (`GEMINI_API_KEY` / BYOK) are supported only on **personal Google Accounts**, not on Google Workspace, Team, or Gemini Enterprise accounts, while Google Cloud Project PAYG (`aiplatform.googleapis.com`) bills per token to Cloud Billing.
   - **AudioFlow Decision:** Never extract or reuse internal Antigravity/Workspace auth tokens. Any future authorized Gemini Free Tier test must use an explicitly authorized, standalone `GEMINI_API_KEY` environment variable on synthetic, non-confidential audio only.

---

## 3. Fail-Closed Guardrails in AudioFlow v0.3 (`src/audioflow/providers.py`)

- `cloud_transcription.enabled` defaults to `false` and `organization_authorized` defaults to `false`.
- `allow_paid_fallback` is schema-locked to `Literal[False] = False` in Pydantic (`CloudTranscriptionConfig`).
- `FreeCloudBackend.verify_authorized()` fails closed (`CloudNotAuthorizedError`) unless **both** `enabled=True` AND `organization_authorized=True` AND `api_key_env_var` resolves to a non-empty environment variable.
- `FreeQuotaTracker` enforces rolling RPM (`10`), hourly (`7200s`), and daily (`28800s`) caps with Groq's **10-second minimum billed duration** per request, plus `max_file_mb <= 24.0 MB`, failing closed (`QuotaExhaustedError`) before sending any bytes.
- HTTP `402` or `429` raises `QuotaExhaustedError` immediately; `ASRProviderRouter` either falls back strictly to **local offline** engines (`parakeet_local` / `whisper_local`) or fails closed — **never** upgrading to a paid provider.
