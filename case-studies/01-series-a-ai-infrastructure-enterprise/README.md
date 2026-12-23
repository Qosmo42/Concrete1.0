# Case study 1 · Kestrel: a Series A AI infrastructure company enters the enterprise

> **Hypothetical case study.** Kestrel, its customers, its accounts and every number below are invented to show how I would plan and run this motion. Nothing here describes a real company or my own employment history. Inputs marked `[Assumption]` live in the blue cells of [`model.xlsx`](model.xlsx); change them and the plan recalculates.

| | |
|---|---|
| **Company** | Kestrel (fictional): managed inference and fine-tuning platform for open-weight models, sold self-serve by the token |
| **Stage** | Series A closed, $28M raised `[Assumption]` |
| **Starting ARR** | $4.0M, almost all self-serve and mid-market usage `[Assumption]` |
| **Board ask** | Build an enterprise motion that makes Kestrel a $15M+ ARR company within eight quarters without wrecking efficiency |
| **Model** | [`model.xlsx`](model.xlsx): Inputs, Ramp, Plan, Territory, Account scoring |
| **Exports** | [`territory-plan.csv`](territory-plan.csv), [`account-scoring.csv`](account-scoring.csv) |

---

## 1. Situation

Kestrel grew to $4.0M ARR because engineers can sign up, point an SDK at an endpoint and pay with a card. Usage data shows something more interesting: engineers from about 140 companies with 1,000+ employees are active on self-serve accounts `[Assumption]`, and none of those companies has signed an enterprise agreement.

What the sales team hears when they try:

1. **"We can't send this data to a multi-tenant endpoint."** Security teams at banks, insurers and health systems want inference inside their own VPC or a dedicated single-tenant deployment in a named region.
2. **"Procurement won't approve card spend at this level."** Teams hit internal card limits around $8K to $15K per month `[Assumption]` and the account stalls.
3. **"Why not just use our cloud provider's model service?"** The default competitor is not another startup. It is the hyperscaler the customer already has a committed-spend contract with.

The founders have closed four enterprise deals themselves. Each one took 5 to 7 months and needed a CTO-to-CTO call to get through security review.

## 2. Diagnosis

The problem is not lead volume. Kestrel already has the best possible leads: engineers using the product inside target accounts. The problems are:

| Problem | Evidence | Consequence |
|---|---|---|
| No enterprise package | Only per-token pricing; no committed-use contract, no VPC deployment SKU | Deals stall at procurement; the economic buyer has nothing to sign |
| No buying-group access | Self-serve signups are individual engineers; nobody owns the relationship with the platform or data leader | Single-threaded deals, champion leaves, deal dies (see [playbook 07](../../playbooks/07-multi-threading-decision-makers.md)) |
| Security review is a founder bottleneck | Every questionnaire routed to the CTO | 5 to 7 month cycles, founder time is the scarce resource |
| No way to tell a hobbyist from a buying signal | Usage data sits in the warehouse; CRM shows nothing | Reps call the wrong accounts and ignore the right ones |

## 3. GTM thesis

**Land with one regulated or cost-sensitive production workload on a dedicated deployment, priced as an annual committed-use contract. Expand by moving more workloads onto the commit.**

Three choices follow from that thesis:

1. **Do not sell "an AI platform."** Sell a specific outcome to a specific team: "run your claims-summarization model inside your VPC at a known cost per million tokens." Broad platform pitches pull Kestrel into an 18-month architecture review against the hyperscaler.
2. **Package for procurement.** Enterprise SKU = platform fee + committed compute drawdown + dedicated or VPC deployment + SSO, audit logs and a signed security package. Target land ACV of $165K `[Assumption]`, for example $60K platform fee plus $105K committed usage.
3. **Make self-serve usage the top of the enterprise funnel.** Product-qualified accounts (PQAs) become 30% of enterprise pipeline `[Assumption]`, which is the cheapest pipeline Kestrel will ever buy. See [playbook 09](../../playbooks/09-plg-plus-slg.md).

**What Kestrel will not do in the first eight quarters:** public sector (FedRAMP is a multi-quarter, seven-figure project), on-premises air-gapped installs, and custom model training services. Each is a real market. Each would consume the solutions engineering team.

## 4. ICP and account scoring model

The ICP is a company with 1,000+ employees that has at least one LLM workload in production or late pilot and a reason it cannot or will not send that data to a shared endpoint. The scoring model ranks accounts on six weighted criteria, each scored 0 to 5 from named evidence.

| Criterion | Weight | What earns a 5 | Data source |
|---|---|---|---|
| Production AI workload signal | 25 | Job posts or engineering blog show LLM features in production, not pilots | Careers pages, engineering blogs, earnings call transcripts (see [playbook 12](../../playbooks/12-ai-powered-prospect-research.md)) |
| Self-serve footprint (PQA) | 20 | 3+ engineers from the domain active on self-serve in the last 30 days | Product events in the warehouse, synced to CRM |
| Deployment constraint | 20 | Regulated data that cannot leave a VPC or region | Industry, security pages, job posts naming compliance frameworks |
| Inference spend pain | 15 | GPU or ML platform hiring, cost-optimization initiatives | Job posts, conference talks, self-serve spend trend |
| Buying-group access | 10 | Known champion plus a reachable VP Engineering, platform or data leader | CRM contacts, mutual connections |
| Timing trigger | 10 | New CTO or CDO, announced AI budget, cloud commit renewal within two quarters | News, leadership-change alerts, discovery notes |

```
Score = Σ (criterion score × weight) / (5 × Σ weights) × 100
Tier A ≥ 72   Tier B ≥ 55   Tier C ≥ 40   below 40 = nurture
```

The 30 fictional accounts in [`account-scoring.csv`](account-scoring.csv) split 8 A, 8 B, 8 C and 6 nurture. Two examples show why weights matter:

- **Lakeshore Financial** (fictional, 32,000 employees) scores 93: production workload, heavy self-serve usage, regulated data and a new CDO. This is an AE plus SE account this quarter.
- **Ashgrove Retail** (fictional) scores 53, Tier C, despite a 5 on inference spend pain. Cost pain alone, with no production workload and no deployment constraint, usually produces a benchmark project and no contract.

**Validation rule:** after two quarters, compare win rate and cycle time by tier. If Tier A does not win at least 1.5x Tier B's rate `[Assumption]`, re-weight using closed-won and closed-lost data as described in [playbook 02](../../playbooks/02-icp-development-and-segmentation.md).

## 5. Territory plan

Named-account territories by vertical, because the deployment constraint and the security conversation differ more by vertical than by geography. Full carve: [`territory-plan.csv`](territory-plan.csv) and the Territory sheet.

| Territory | Tier A | Tier B | Tier C | Workload points | Entry wedge |
|---|---|---|---|---|---|
| ENT-FS-EAST | 18 | 34 | 60 | 135 | Data residency, model risk review, private VPC |
| ENT-FS-CW | 16 | 30 | 58 | 122 | Same, more regional banks and fintech |
| ENT-HLS | 17 | 32 | 62 | 130 | PHI handling, BAA, VPC inference |
| ENT-RETAIL | 15 | 36 | 70 | 134 | Search and catalog AI at scale, cost per token |
| ENT-INDUS | 14 | 30 | 66 | 120 | Edge plus VPC deployment, document AI |
| ENT-TECH-E | 17 | 33 | 55 | 128 | Platform teams replacing a self-built inference stack |
| ENT-TECH-W | 19 | 35 | 52 | 136 | Same, highest PQA density |
| ENT-PUBSEC | held | | | | Deferred; inbound routes to partners |

`Workload points = Tier A × 3 + Tier B × 1.5 + Tier C × 0.5`. Every live territory lands within ±7% of the average (129 points), so no AE starts with a structurally better book.

**Rules of engagement**

1. **Named accounts belong to the enterprise AE.** Any self-serve account whose email domain matches a named account is linked to that account in CRM within 24 hours.
2. **Self-serve revenue stays with the self-serve team until an enterprise contract is signed.** At signing, the AE is credited with the new committed ARR above the trailing three-month self-serve run rate. This avoids paying enterprise commission on revenue that already existed and stops reps from waiting for usage to grow before engaging.
3. **Partner-sourced opportunities** in a named account go to the territory AE, with the partner credited as sourced (see [playbook 10](../../playbooks/10-partner-led-distribution.md)).
4. **Hires 8 to 11** split the two densest books (TECH-W, FS-EAST) and then HLS and RETAIL once each book reaches 70% of Tier A accounts with an active opportunity or a closed deal.

## 6. Campaign strategy

Four campaigns run in parallel. Each has a defined list, trigger, offer, owner and conversion assumptions that feed the pipeline math in section 7.

### Campaign A: PQA to enterprise (owner: AE + product analytics)

- **List:** Tier A and B accounts with 3+ active self-serve users or $3K+ monthly self-serve spend.
- **Trigger:** PQA score crosses the threshold (usage breadth, spend growth, team invites, API errors on rate limits).
- **Motion:** First contact is the most active engineer, not their boss. Offer a higher rate limit and a solutions engineer architecture review. Use that conversation to map the buying group, then go to the platform or data leader with the engineer's agreement.
- **Privacy line:** never tell an executive which named employees use the product or how much they spend unless the self-serve terms and the engineer allow it. Refer to "teams at {{company}}" and lead with the engineer's introduction.

Example message to the active engineer:

> Subject: rate limits on your {{model_family}} endpoint
>
> {{first_name}}, your team's traffic on Kestrel hit our default rate limit 11 times last week. I can raise it today. I'd also like to offer a 30-minute review with one of our solutions engineers on batching and cost per request, since your traffic pattern looks like {{workload_type}}. Worth a slot Thursday?

Why it works: it starts from a real problem the engineer is having, offers something useful before asking for anything, and earns the right to ask who else cares.

### Campaign B: private inference for regulated workloads (owner: SDR pod + AE)

- **List:** Tier A and B financial services and healthcare accounts with no self-serve footprint.
- **Triggers:** job posts for LLM platform or ML infrastructure roles naming a compliance framework; new CDO or CISO; public AI initiative announcements. Signals scored and routed as in [playbook 04](../../playbooks/04-signal-based-outbound.md).
- **Offer:** a two-week, fixed-scope proof of concept in the customer's cloud account with written success criteria agreed before it starts: target p95 latency, cost per million tokens and security sign-off items.
- **Sequence:** 14 business days, 7 touches: email (signal), LinkedIn connect, call, email (security architecture one-pager), call, email (peer proof), break-up email to the executive sponsor candidate.

Example opening email:

> Subject: {{workload}} inside your VPC
>
> {{first_name}}, {{company}} is hiring an LLM platform engineer and the posting mentions keeping model inputs inside your AWS environment. That's the exact constraint we built Kestrel's dedicated deployment for: open-weight models served in your VPC, with audit logs your model risk team can review. Would a 2-page architecture note be useful before your next design review?

### Campaign C: cost-per-token displacement (owner: AE + SE)

- **List:** accounts whose public engineering content or job posts show heavy use of closed-model APIs at scale and active cost work (see [playbook 05](../../playbooks/05-competitive-displacement.md)).
- **Offer:** a free benchmark on the customer's own prompts: same eval set, their quality bar, Kestrel's cost and latency. Report delivered in 5 business days.
- **Guardrail:** run it only when the customer agrees in advance that a quality match plus a 30%+ cost reduction `[Assumption]` would justify a production pilot. Benchmarks with no decision attached are free consulting.

### Campaign D: partner and marketplace (owner: head of partnerships)

- List Kestrel's enterprise SKU on one cloud marketplace first, so a customer can buy through an existing cloud agreement. Whether a purchase counts toward the customer's committed cloud spend depends on that marketplace's current terms; confirm before positioning it.
- Recruit two boutique AI systems integrators in financial services and healthcare. Give them a margin on services, not on Kestrel's license, and co-sell named accounts using account mapping.
- Target: 15% of enterprise pipeline from partners by Q6 `[Assumption]`.

### Pipeline source mix

| Source | Share of stage 2+ pipeline `[Assumption]` | Q4 pipeline needed | Q8 pipeline needed |
|---|---|---|---|
| SDR signal-based outbound | 35% | $1.33M | $3.72M |
| Product-qualified accounts | 30% | $1.14M | $3.19M |
| AE and executive sourced | 20% | $0.76M | $2.13M |
| Partners | 15% | $0.57M | $1.60M |
| **Total** | 100% | **$3.79M** | **$10.64M** |

`Pipeline needed = New enterprise ARR / win rate`, with win rate from stage 2 at 22% `[Assumption]`. Because cycles run 4 to 6 months, this pipeline has to exist one to two quarters before the bookings quarter. The weekly pipeline review tracks next-quarter and next-next-quarter coverage, not this quarter's.

## 7. Financial model

The model has one job: show the board what the enterprise motion costs, when it pays back, and which assumptions matter most. Formulas are live in [`model.xlsx`](model.xlsx).

**Core formulas**

```
Ramped AEs(q)        = Σ over hire cohorts [hires(c) × ramp(q − c + 1)], ramp = 0, 25%, 60%, 85%, 100%
New enterprise ARR   = Ramped AEs × annual quota / 4 × attainment
Enterprise ARR(q)    = Opening + New + Opening × 8% expansion − Opening × 1.5% churn
Magic number         = Net new ARR(q) / S&M(q − 1)
CAC payback (months) = S&M(q) / (Net new ARR(q) × gross margin / 12)
```

**Outputs** (base case)

| | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 |
|---|---|---|---|---|---|---|---|---|
| Enterprise AEs (end of quarter) | 2 | 4 | 6 | 7 | 9 | 10 | 11 | 11 |
| Ramped AE equivalents | 0.0 | 0.5 | 1.7 | 3.4 | 5.2 | 6.8 | 8.3 | 9.6 |
| New enterprise ARR | $0 | $0.12M | $0.42M | $0.83M | $1.26M | $1.67M | $2.03M | $2.34M |
| Closing enterprise ARR | $0 | $0.12M | $0.55M | $1.42M | $2.77M | $4.62M | $6.95M | $9.74M |
| Total ARR | $4.44M | $5.01M | $5.89M | $7.22M | $9.04M | $11.36M | $14.17M | $17.45M |
| Enterprise share of ARR | 0% | 2% | 9% | 20% | 31% | 41% | 49% | 56% |
| Total S&M | $1.81M | $2.19M | $2.57M | $2.81M | $3.19M | $3.33M | $3.57M | $3.57M |
| Magic number | 0.24 | 0.32 | 0.40 | 0.52 | 0.65 | 0.73 | 0.85 | 0.92 |
| CAC payback (months) | 80 | 74 | 57 | 41 | 34 | 28 | 25 | 21 |

**How to read it**

- **Year 1 is an investment year.** The company spends $9.4M on S&M to add $3.2M of net new ARR. A board that judges the enterprise motion on Q2 efficiency will kill it before the first cohort ramps. Agree the Q4 and Q6 gates (section 9) before hiring.
- **Year 2 is where the motion earns its keep.** Net new ARR of $10.2M on $13.7M of S&M, magic number approaching 0.9 by Q8.
- **Expansion matters more later.** At 8% quarterly usage expansion `[Assumption]`, enterprise expansion adds $0.56M in Q8 alone, almost a quarter of that quarter's new-logo bookings.
- **Gross margin is the quiet risk.** Inference compute sits in COGS. At 62% gross margin `[Assumption]` every dollar of net new ARR is worth less than it would be at a typical software company, which is why payback looks long. Committed-use contracts with reserved capacity pricing are the lever.

**Sensitivity** (Q8 outcomes, one input changed at a time)

| Scenario | Q8 total ARR | Q8 enterprise ARR | Q8 magic number | Q8 CAC payback |
|---|---|---|---|---|
| Base case | $17.45M | $9.74M | 0.92 | 21 months |
| Attainment 50% instead of 70% | $14.67M | $6.96M | 0.70 | 28 months |
| Attainment 85% | $19.54M | $11.83M | 1.09 | 18 months |
| Slower ramp (0, 10%, 40%, 70%, 100%) | $15.98M | $8.27M | 0.85 | 23 months |
| Enterprise expansion 4% per quarter, not 8% | $16.78M | $9.07M | 0.84 | 23 months |
| Hire half as many AEs (6 total) | $13.01M | $5.30M | 0.80 | 24 months |

Attainment and hiring pace move the outcome most. Slowing hiring protects cash but does not improve efficiency much, because fixed costs (leadership, programs, core S&M) are spread over fewer ramped AEs. The better hedge is to hire on schedule but gate the second half of the hiring plan on the Q4 evidence below.

**Capacity checks the model forces**

- **Solutions engineers:** at 0.5 per AE, six SEs support 11 AEs. Each POC takes about 40 SE hours `[Assumption]`. If Q8 needs 64 stage 2+ opportunities and half go to POC, that is 1,280 SE hours a quarter, about 213 per SE, inside capacity but with no slack. A POC qualification gate (written success criteria, named economic buyer, agreed decision date) is not optional.
- **Quota sanity:** $1.4M annual quota on $320K OTE is 4.4x, inside the 4x to 5x range most enterprise plans use `[Assumption]`.

## 8. 30/60/90-day execution plan

The first 90 days build the machine. Bookings come later.

| Phase | Workstream | Deliverable | Owner | Exit criterion |
|---|---|---|---|---|
| **Days 1-30** | Packaging | Enterprise SKU: platform fee, committed drawdown, dedicated or VPC deployment, SSO, audit logs | CRO + CEO + product | Price book approved; first proposal sent on new paper |
| | Security | Trust package: SOC 2 report status, architecture diagram, standard questionnaire answers, data flow for VPC deployment | CTO + SE lead | Questionnaire answered without CTO time in under 5 business days |
| | Data | PQA model in warehouse; domain-to-account matching; nightly sync of PQA score and usage fields to CRM | RevOps + data | 140 target accounts carry a PQA score in CRM |
| | Scoring | Account scoring v1 on 800 named accounts; tiers assigned | RevOps | Tier A list reviewed with founders and AEs |
| | Hiring | First two enterprise AEs and one SE start; enterprise sales leader offer out | CEO | Offers accepted |
| **Days 31-60** | Campaigns | Campaign A live on top 40 PQAs; Campaign B live in FS and HLS with 2 SDRs | AEs, SDRs | 25 first meetings with platform or data leaders |
| | Process | Stage definitions with exit criteria, mutual action plan template, deal review cadence (see [playbook 11](../../playbooks/11-sales-funnel-diagnostics.md)) | Sales leader + RevOps | Every stage 2+ opportunity has a mutual action plan |
| | Founder transition | Founders shadow, then reverse-shadow AEs on the four in-flight enterprise deals (see [playbook 08](../../playbooks/08-founder-led-to-repeatable-sales.md)) | CEO, CTO | AEs run discovery and demo; founders join only for exec alignment |
| | Partners | Marketplace listing submitted; first SI partner signed | Head of partnerships | Listing live or in review; 10 mapped overlap accounts |
| **Days 61-90** | Pipeline | Stage 2+ pipeline built for Q3 and Q4 | Sales leader | ≥ $1.9M stage 2+ pipeline dated into Q3 |
| | POCs | First 3 POCs running with written success criteria | SEs | 2 of 3 on track to agreed decision dates |
| | Measurement | Weekly dashboard: pipeline by source, PQA conversion, POC win rate, cycle days, security review time | RevOps | Dashboard reviewed weekly by CEO and sales leader |
| | Experimentation | First message test in Campaign B, randomized by account (see [playbook 14](../../playbooks/14-gtm-experimentation.md)) | SDR manager | Test design documented, sample size calculated |

## 9. Board gates and what would change the plan

| Gate | Metric | Proceed if | Adjust if |
|---|---|---|---|
| End of Q2 | Stage 2+ pipeline dated into Q3 to Q4 | ≥ $5.0M | Below $3.5M: pause hires 7 and 8, move SDRs from Campaign B to Campaign A |
| End of Q4 | Enterprise ARR closed | ≥ $1.1M (model: $1.42M) | Below $0.8M: diagnose by stage before adding headcount |
| End of Q4 | Median security review time | ≤ 30 days | Over 45 days: fund a dedicated security engineer before more AEs |
| End of Q6 | Enterprise net revenue retention (annualized) | ≥ 125% | Below 110%: the land is too small or the wrong workload; raise minimum commit |
| Ongoing | Tier A win rate vs Tier B | ≥ 1.5x | Below 1.2x: scoring model is not predictive, rebuild weights |

## 10. Risks

| Risk | Early warning | Mitigation |
|---|---|---|
| Hyperscaler bundles a comparable private deployment | Lost deals cite "already in our cloud agreement" | Marketplace listing so Kestrel draws from the same budget; lead on cost per token and model choice, not deployment alone |
| PQA motion annoys self-serve users | Unsubscribes or complaints from engineers | Engineer-first outreach with a useful offer; no executive outreach without the engineer's introduction |
| Gross margin compresses on enterprise deals | Committed contracts priced below blended self-serve margin | Floor price per reserved GPU hour in the price book; deal desk approval below floor |
| AEs sell platform vision, not a workload | Long technical evaluations with no named first workload | Stage 2 exit criterion: one named workload, owner and success metric |
| Founders stay in every deal | Founder calendar shows 15+ hours a week on enterprise deals by day 90 | Reverse-shadow schedule with dates; founder joins only exec-alignment calls |

## 11. Assumptions register

Every blue cell on the Inputs sheet is an assumption. The ones that move the answer most, in order:

1. Quota attainment (70%)
2. AE hiring pace and ramp curve
3. Win rate from stage 2 (22%), which drives how much pipeline the four campaigns must create
4. Enterprise expansion rate (8% per quarter)
5. Gross margin (62%)

Replace each with real data as it arrives: attainment and ramp from the first two AE cohorts, win rate from the first 30 closed opportunities, expansion from the first four enterprise customers' usage.
