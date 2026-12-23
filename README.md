# GTM Playbooks

Operating playbooks and worked case studies for building revenue at venture-backed B2B and AI companies: how to pick the market, find the accounts, start the conversations, run the deals, keep and grow the customers, and prove what works.

This repository is about commercial judgment, not tooling. Each playbook says what problem it solves, when to run it and when not to, the data and systems it needs, the step-by-step workflow with owners and SLAs, real example messages, what to automate and what to keep human, the metrics and formulas that tell you it is working, how it fails, a worked example, and a template you can copy.

> **Everything here is labeled.** All companies, accounts, people, results and benchmarks in examples and case studies are **hypothetical** unless a public source is linked next to the number. Invented inputs are tagged `[Assumption]`. Nothing in this repository describes a real customer or the author's employment history. See [SOURCES.md](SOURCES.md).

## Playbooks

| # | Playbook | The core idea |
|---|---|---|
| 01 | [Zero-to-one GTM strategy](playbooks/01-zero-to-one-gtm-strategy.md) | Run falsifiable problem, persona and channel hypotheses up an evidence ladder and kill every cell that stalls before money changes hands. |
| 02 | [ICP development and segmentation](playbooks/02-icp-development-and-segmentation.md) | An ICP is a scoring rule built from your own won and lost deals, expressed as CRM fields that change routing and spend. |
| 03 | [TAM and SAM modeling](playbooks/03-tam-and-sam-modeling.md) | Build the market bottom-up from countable accounts and defensible ACVs, then carry it through to territories, quota and hiring. |
| 04 | [Signal-based outbound](playbooks/04-signal-based-outbound.md) | The reason for the touch is a dated, verifiable event, and the rep acts before it stops being true. |
| 05 | [Competitive displacement](playbooks/05-competitive-displacement.md) | Find the installed base, engage before the notice window closes, and make the switching math work for the CFO. |
| 06 | [Enterprise account penetration](playbooks/06-enterprise-account-penetration.md) | Land where value is fastest to prove and plan the route to the next three budgets before the first contract is signed. |
| 07 | [Multi-threading decision-makers](playbooks/07-multi-threading-decision-makers.md) | Measure buying-group coverage by role and depth, and refuse to forecast deals one person is carrying. |
| 08 | [Founder-led to repeatable sales](playbooks/08-founder-led-to-repeatable-sales.md) | Write the founder's judgment down as stage exit criteria and prove repeatability with non-founder reps hitting evidence thresholds. |
| 09 | [PLG combined with SLG](playbooks/09-plg-plus-slg.md) | Engage self-serve accounts only when usage, fit and intent predict a bigger contract, and measure the lift with a holdout. |
| 10 | [Partner-led distribution](playbooks/10-partner-led-distribution.md) | Partners are a channel with their own P&L: they must make money, overlap must be mapped, and attribution must be strict. |
| 11 | [Sales funnel diagnostics](playbooks/11-sales-funnel-diagnostics.md) | Find the one stage, segment or source costing you bookings with cohort math, and fix that before hiring or buying tools. |
| 12 | [AI-powered prospect research](playbooks/12-ai-powered-prospect-research.md) | Turn public evidence into a short, cited, verified brief in the CRM before the rep opens the account. |
| 13 | [Customer expansion and retention](playbooks/13-expansion-and-retention.md) | Run the installed base as its own revenue engine: protect gross retention first, then schedule expansion from measured adoption. |
| 14 | [GTM experimentation](playbooks/14-gtm-experimentation.md) | Every outbound, pricing and channel change is a pre-registered test with the account as the unit and a sample size set before launch. |

Every playbook has a copy-paste template in [`templates/`](templates/): scoring sheets, a TAM/SAM/SOM model with live formulas, a signal scoring matrix, an account plan, a buying-group scorecard, a sales process canvas, PQA routing rules, a partner program design, funnel diagnostic SQL, an AI research spec with a JSON schema, a health score and renewal plan, and an experiment log.

## Case studies

Three complete, hypothetical GTM plans. Each has a written plan, a financial model with live formulas, a territory plan, an account scoring model, campaign strategy and a 30/60/90-day execution plan.

| Case study | The situation | What the model shows (base case) |
|---|---|---|
| [1. Kestrel: Series A AI infrastructure enters the enterprise](case-studies/01-series-a-ai-infrastructure-enterprise/) | $4.0M ARR of self-serve inference revenue; enterprise buyers stall at security and procurement | Hiring 11 enterprise AEs over eight quarters takes ARR from $4.0M to $17.5M, with enterprise at 56% of ARR. Year 1 is an investment year (magic number 0.24 to 0.52); by Q8 the magic number is 0.92 and CAC payback 21 months. |
| [2. Policyloom: vertical AI SaaS to its first $1M ARR](case-studies/02-vertical-ai-first-1m-arr/) | Seed-stage AI assistant for independent insurance agencies; 14 customers, $143K ARR, $2.4M cash | $1M ARR in month 13 using $1.14M of cash; lowest cash point $1.02M in month 19; partners and referral produce 43% of new customers by month 24. |
| [3. Tillwright: outbound efficiency without adding headcount](case-studies/03-outbound-efficiency-without-headcount/) | $42M ARR AP automation company; 12 SDRs, frozen headcount, falling reply rates | Fewer, signal-triggered accounts plus AI research briefs: +86% outbound pipeline and 38% lower cost per SQO in the base case, proven first with an account-randomized holdout pilot. |

## Models

The workbooks are generated by [`models/build_models.py`](models/build_models.py) so every formula is reviewable as code. Blue cells are assumptions; every other number is a formula. See [models/README.md](models/README.md) to regenerate and recalculate them.

## Repository layout

```
playbooks/       14 playbooks, each with the same 10-section structure
templates/       reusable templates, one per playbook
case-studies/    3 hypothetical GTM plans with model.xlsx, territory-plan.csv, account-scoring.csv
models/          the Python script that builds the case-study workbooks
WRITING_STANDARD.md  the standard every document in this repo is written to
SOURCES.md       the public sources cited, and the labeling rules
```

## Author

[@iamd4r](https://github.com/iamd4r)
