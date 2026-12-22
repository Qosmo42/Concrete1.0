# Go-To-Market Plan (`GTM.md`)

## Exact Target User
**Head of Engineering, VP of Engineering, or Founding Engineer at a Seed-to-Series-B B2B SaaS company (15–80 employees)** that shipped AI features 6–18 months ago and now spends **$3,000–$25,000/month** on OpenAI or Anthropic APIs.

## The Trigger Moment
They just opened their monthly AWS/OpenAI/Anthropic invoice after a customer onboarding spike or new agentic feature launch, saw their AI COGS jump 40%+ month-over-month, and got asked by their CEO or finance lead: *"Why is our gross margin compressing, and can we cut LLM spend without breaking quality?"* They search Google/Reddit/HN for `"reduce openai api cost"`, `"prompt caching savings calculator"`, or `"claude sonnet vs haiku cost"`.

## Where They Spend Time Online
- **Hacker News** (`news.ycombinator.com` — "Ask HN" and LLM cost post-mortems)
- **Subreddits**: `r/LocalLLaMA`, `r/SaaS`, `r/ExperiencedDevs`
- **Discord & Slack communities**: Latent Space Discord, MLOps Community Slack, LangChain / LlamaIndex Discord `#production-help`, Lenny's Newsletter Slack `#ai-tools`
- **Newsletters**: *Latent Space*, *TLDR AI*, *ByteByteGo*, *Pragmatic Engineer*
- **X Lists**: AI Engineering practitioners (Simon Willison, Hamel Husain, Swyx, Eugene Yan)

## First 100 Users in 30 Days ($0 Paid Budget)
1. **Days 1–7 — Launch Benchmark Post + Show HN (Target: 40 users)**: Publish a data-driven teardown on Hacker News (*"Show HN: Deterministic LLM Cost Calculator — why naive caching math double-counts downgrade savings"*) using anonymized example workloads and real official pricing tables.
2. **Days 8–15 — Community Audits in Discord/Slack (Target: 25 users)**: Reply in MLOps Community Slack, Latent Space Discord, and `r/SaaS` threads where engineers ask about cutting GPT-4o/Claude Opus bills. Run their numbers through TokenPilot and reply with their exact public `/report/[slug]` URL (no gated email).
3. **Days 16–23 — Open-Source CSV Utility + Engineering Blog Cross-Post (Target: 20 users)**: Promote the OpenAI/Anthropic Usage CSV importer on Dev.to and X threads showing how teams uncover silent waste in 30 seconds from an exported billing CSV.
4. **Days 24–30 — Founder-to-Founder Warm Outreach (Target: 15 users)**: Message 30 Seed/Series-A CTOs from recent YC/Product Hunt AI launches on LinkedIn/X with a personalized pre-filled audit estimate of their public AI feature.

## Unique Meterline Distribution Channel
**Meterline Invoice & Gateway Integration**: Meterline already sees anonymized token-volume metadata from prospects requesting committed-capacity quotes or running trial traffic through the Meterline routing gateway. Only Meterline can embed a *"Generate Instant TokenPilot Savings Audit"* link directly inside prospect onboarding emails, AWS Marketplace private-offer follow-ups, and sandbox API rate-limit alerts—turning every inbound gateway trial into a shareable CFO-ready savings report.

## Good Week-1 Numbers
- **120+ unique visitors** from HN/X/Discord
- **45+ completed cost audits** (37%+ visitor-to-calculation rate)
- **12+ generated public share links** (`/report/[slug]`) shared in team Slack channels
- **8+ email captures**, including **3+ high-savings (> $1,000/mo) Meterline call requests**

