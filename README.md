# Fraude — Anthropic Wall of Shame

Bilingual (**EN / 中文**) Gmail-style public evidence archive (**Anthropic 耻辱柱**) of primary-source filings, official policy announcements, engineering postmortems, outages, and community reports on Anthropic (**2023.10 – 2026.12**).

- **Live Web App (GitHub Pages)**: https://edison-land.github.io/fraude/
- **Total Archived Records**: **52** (26 Primary Sources · 26 Community Reports)
- **Single Source of Truth**: `data/threads.json` + `public/evidence/`
- **License**: [MIT + NO CLAUDE License (`MITNC-1.0`)](./LICENSE) — permissive MIT terms for everyone except Anthropic, PBC and its crawlers/models (`ClaudeBot`, `Claude-Web`, `Claude-SearchBot`, `Claude-User`, `anthropic-ai`).

## 5-Dimensional Taxonomy / 五维标签体系

- **Policy**: 26
- **Legal**: 9
- **Reliability**: 7
- **Quality**: 3
- **Safety**: 7

## Contributing via Issues & PRs / 通过 Issue 与 PR 维护

1. For intake, open a public GitHub Issue using [Primary Evidence](https://github.com/edison-land/fraude/issues/new?template=primary-evidence.yml) or [Community Report](https://github.com/edison-land/fraude/issues/new?template=community-report.yml).
2. For PRs, follow [the review guidelines](CONTRIBUTING.md) and add the bilingual entry to `data/threads.json` (mirrored to `public/data/threads.json`) and any original attachments to `public/evidence/`.
3. Run `npm run verify && npm run build`.
4. Submit a Pull Request; merging to `main` automatically verifies and deploys to GitHub Pages.

## Archive Index (52 Exhibits)

| Exhibit | Date | Label | Category | Subject |
| :--- | :--- | :--- | :--- | :--- |
| EX-001 | 2026-12-20 | Policy | Community Report | Open-Source Revolt: "MIT + NO CLAUDE" (MITNC-1.0) surges on GitHub as llm.asm (~9k stars) switches license |
| EX-002 | 2026-12-19 | Safety | Community Report | Math & Set Theory Research Blocked: Company account flagged for 'distillation' & number theory restrictions |
| EX-003 | 2026-12-19 | Safety | Community Report | Elon Musk: Blast radius of Anthropic "safeguards" is way too large — even suspending math research |
| EX-004 | 2026-12-19 | Policy | Community Report | David Sacks: "defining competition ('racing') as a core safety problem" turns monopoly into safety |
| EX-005 | 2026-12-19 | Safety | Community Report | "Yeah I'm officially done with Anthropic." — Academic researcher protests crippled public models |
| EX-006 | 2026-12-19 | Policy | Community Report | Yann LeCun: "Medieval obscurantism." — Calling out Anthropic's safety-driven gatekeeping since GPT-2 |
| EX-007 | 2026-12-18 | Policy | Primary Source | Official Policy: "we will block research on pretraining" — while "Our internal research models do not have these limits" |
| EX-008 | 2026-07-20 | Policy | Primary Source | Fable 5 Plan Shift: 50% Cap for Max Seats, Metered Credits for Pro |
| EX-009 | 2026-07-07 | Policy | Primary Source | Last-Minute Fable 5 Extension Through July 12 — Without Resetting Burned Quotas |
| EX-010 | 2026-07-01 | Policy | Primary Source | Fable 5 Redeployed After Ban: 50% Weekly Cap, 6-Day Window, and Auto-Downgrade Classifiers |
| EX-052 | 2026-06-27 | Policy | Community Report | Regional Ban Wave Hits Ordinary Chinese Claude Users: Paying Accounts Suspended, Long-Running Chat Histories Lost, Appeals Offer Little Clarity |
| EX-011 | 2026-06-12 | Policy | Primary Source | Global Pullback: U.S. Commerce Export-Control Directive Halts Fable 5 & Mythos 5 |
| EX-012 | 2026-06-09 | Policy | Community Report | Silent Censorship in Fable 5: 319-Page System Card Reveals Secret Pretraining Nerf |
| EX-013 | 2026-05-13 | Policy | Primary Source | Agent SDK & Headless CLI Carved Out Into Separate Credit Bucket — Effective 25x Cost Jump |
| EX-014 | 2026-04-25 | Reliability | Primary Source | Incident Report: Claude Code v2.1.120 Crashes on --resume and --continue |
| EX-015 | 2026-04-25 | Reliability | Primary Source | Abuse Filter Flags HERMES.md in Git History, Silently Routing Max Quota to $200.98 Extra Billing |
| EX-016 | 2026-04-23 | Quality | Primary Source | April 23 Postmortem: Anthropic Admits Three Product Changes Degraded Claude Code |
| EX-017 | 2026-04-22 | Safety | Community Report | Pentagon Clash Reveals Anthropic Has No Kill Switch Once Claude Enters Classified Networks |
| EX-018 | 2026-04-21 | Policy | Community Report | Pricing Whiplash: Claude Code Briefly Vanishes From $20 Pro Plan Toward $100 Max Tier |
| EX-019 | 2026-04-17 | Policy | Community Report | 60+ Employees Locked Out Overnight — Only Recourse Was a Generic Google Form |
| EX-020 | 2026-04-15 | Safety | Community Report | Security Alert: OX Security Flags Systemic MCP STDIO RCE — Anthropic Calls It 'Expected' |
| EX-021 | 2026-04-15 | Reliability | Primary Source | Multi-Surface Outage: Claude.ai, Platform, API, Console & Claude Code Login Down |
| EX-022 | 2026-04-12 | Reliability | Primary Source | Silent Prompt-Cache TTL Drop (1h -> 5m) Costs Heavy Users $949–$1,582 Each |
| EX-023 | 2026-04-10 | Policy | Community Report | OpenClaw Creator Peter Steinberger Briefly Banned Even After API-Billing Pivot |
| EX-024 | 2026-04-04 | Policy | Community Report | The 'Claw Tax': Subscriptions Barred From Covering Third-Party Wrappers Like OpenClaw |
| EX-025 | 2026-04-02 | Quality | Primary Source | AMD AI Leader Files Data-Backed 'Claude Code Is Broken' Report Across Thousands of Sessions |
| EX-026 | 2026-04-01 | Legal | Community Report | DMCA Carpet-Bombing: Anthropic Accidentally Nukes Thousands of Innocent GitHub Repos |
| EX-027 | 2026-03-31 | Reliability | Community Report | Source-Map Blunder Exposes ~500,000 Lines of Claude Code Internals |
| EX-028 | 2026-03-09 | Policy | Primary Source | Token-Metered Sticker Shock: Claude Code Review Priced at ~$15–$25 Per Pull Request |
| EX-029 | 2026-03-04 | Policy | Primary Source | Pentagon Brands Anthropic a 'Supply-Chain Risk' — Anthropic Sues for Emergency Stay |
| EX-030 | 2026-03-02 | Reliability | Primary Source | Reliability Crunch: Demand Surge Crashes Claude, Pushing 90-Day Uptime Below 99% |
| EX-031 | 2026-02-26 | Policy | Primary Source | Pentagon Ultimatum: Anthropic Refuses to Remove Surveillance & Autonomous-Weapon Guardrails |
| EX-032 | 2026-02-23 | Policy | Primary Source | Anthropic Accuses DeepSeek, Moonshot & MiniMax of 'Industrial Distillation' — Critics Question Numbers |
| EX-033 | 2026-01-29 | Policy | Primary Source | Transparency Report: 1.45 Million Accounts Banned in 6 Months, Only 1,700 Reversals |
| EX-034 | 2026-01-27 | Legal | Primary Source | Official Court-Approved Notice: $1.5 Billion Copyright Class Action Settlement (Bartz v. Anthropic PBC) |
| EX-035 | 2026-01-27 | Legal | Community Report | Trademark Pushback Forces Clawdbot to Rebrand Twice — Creator Later Joins OpenAI |
| EX-036 | 2026-01-11 | Policy | Community Report | Competitor Crackdown Continues: xAI Staff Cut Off From Claude Inside Cursor |
| EX-037 | 2025-11-13 | Safety | Primary Source | Threat Report: State-Linked Attackers Used Claude Code to Probe ~30 Targets Autonomously |
| EX-038 | 2025-09-17 | Quality | Primary Source | September Postmortem: After Weeks of Denials, Anthropic Admits Three Infra Bugs Degraded Claude |
| EX-039 | 2025-09-10 | Reliability | Community Report | Peak-Hour Blackout: Major Outage Knocks Out Claude.ai, Console, and API |
| EX-040 | 2025-08-27 | Safety | Primary Source | Misuse Report: Claude Code Tied to Data Extortion, Fake IT Jobs & AI-Built Ransomware |
| EX-041 | 2025-08-01 | Policy | Community Report | Anthropic Revokes OpenAI's Claude Access Ahead of GPT-5 Launch |
| EX-042 | 2025-07-28 | Policy | Community Report | Flat-Rate Illusion Ends: Anthropic Imposes Weekly Ration Caps on Pro & Max Users |
| EX-043 | 2025-07-16 | Policy | Community Report | Talent Whiplash: Claude Code Creators Leave for Cursor, Then Boomerang Back in Two Weeks |
| EX-044 | 2025-06-23 | Legal | Primary Source | Order on Fair Use (p. 2): Anthropic "preferred to steal them" to avoid "legal/practice/business slog" |
| EX-045 | 2025-06-23 | Legal | Primary Source | Order on Fair Use (p. 3): Over 7 million pirated book copies downloaded from Books3, LibGen & PiLiMi |
| EX-046 | 2025-06-04 | Legal | Community Report | Reddit Sues Anthropic: Alleging Bots Kept Scraping After Promising to Stop |
| EX-047 | 2025-06-03 | Policy | Community Report | Windsurf Throttled Overnight as OpenAI Acquisition Rumors Swirl |
| EX-048 | 2025-05-15 | Legal | Community Report | Courtroom Irony: Anthropic's Lawyers Admit Claude Hallucinated a Fake Citation in Its Own Lawsuit |
| EX-049 | 2024-08-20 | Legal | Primary Source | Class Action Filed: Authors Sue Anthropic Over Training Claude on Shadow Libraries |
| EX-050 | 2024-07-25 | Policy | Community Report | ClaudeBot Hammers iFixit ~1 Million Times in 24 Hours, Sparking Crawler Backlash |
| EX-051 | 2023-10-18 | Legal | Primary Source | First Major Copyright Suit: Music Publishers Sue Anthropic Over Verbatim Song Lyrics |
