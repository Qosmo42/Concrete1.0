# 02 · ICP development and segmentation

> An ICP is a scoring rule derived from your own closed-won and closed-lost data, expressed as CRM fields that change routing, coverage and spend, not a persona slide.

| | |
|---|---|
| **Owner** | Head of RevOps (model and fields), with VP Sales and VP Marketing as approvers |
| **Time to first signal** | 3 weeks to build v1; one full sales cycle to validate in live pipeline |
| **Best fit stage** | 40+ closed opportunities (won plus lost); typically $1M to $50M ARR |
| **Primary metric** | Win rate and CAC payback of Tier A versus the company baseline |

## 1. The business problem

Most ICP documents describe who the founders wish would buy. They list an industry, an employee range and a title, and they do not change a single routing rule. Reps keep working every inbound lead equally, marketing keeps buying the same lists, and the CRO cannot explain why win rates differ by 3x between two reps with the same quota.

The commercial cost shows up in three places:

1. **Wasted capacity.** If 40% of an AE's pipeline sits in accounts that win at half the baseline rate [Assumption], a third or more of their selling time produces little revenue.
2. **Bad unit economics hidden in averages.** A blended CAC payback of 18 months can mask one segment at 11 months and another at 40. Hiring against the blend funds the bad segment.
3. **Churn imported at the point of sale.** Accounts that look like wins but lack the conditions for value (data maturity, a real owner, an urgent trigger) churn in year one and drag net revenue retention.

This playbook builds the ICP from evidence: closed-won and closed-lost analysis, attributes in three layers (firmographic, technographic, situational), A/B/C tiers, an explicit negative ICP, segment-level economics, and an implementation as CRM fields and a versioned scoring rule.

## 2. When to use this (and when not to)

**Use it when:**

- You have at least 40 closed opportunities in the last 24 months, ideally 100+. Below that, individual buckets will be too small to read.
- Win rate, ACV or cycle time varies widely across reps or regions and nobody can explain why.
- You are about to make a capacity decision: hiring AEs, buying a data provider, splitting territories, or setting marketing budgets by segment.
- Gross revenue retention is under 85% [Assumption] and churned accounts look different from retained ones.

**Do not use it when:**

- You have fewer than 40 closed opportunities. Run [01 · Zero-to-one GTM strategy](01-zero-to-one-gtm-strategy.md) and treat the ICP as a hypothesis, not a model.
- Your product changed materially in the last two quarters (new platform, new pricing). Historical wins describe a product you no longer sell. Weight the last 2 quarters or wait.
- Leadership will not let the model change routing. An ICP that does not change who gets called is a research project. Get the routing commitment before you start.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Closed opportunities, 18 to 24 months: amount, stage history, created and closed dates, owner, source, loss reason | Salesforce or HubSpot export | One-time pull, then quarterly | RevOps |
| Account firmographics: employee count, revenue band, industry (NAICS or custom), HQ country, funding stage | ZoomInfo, Apollo, Clearbit-style enrichment, Crunchbase | Monthly | RevOps |
| Technographics: warehouse, CRM, cloud, key adjacent tools | BuiltWith, HG Insights, job-post parsing via Clay | Monthly | RevOps |
| Situational triggers: new executive hire, funding round, job posts for target roles, compliance deadline, M&A | Clay, Common Room, LinkedIn Sales Navigator alerts, news APIs | Weekly | Marketing ops |
| Post-sale outcomes: GRR, NRR, time to first value, support tickets | Billing system (Stripe, Chargebee), product analytics, CS platform | Monthly | CS ops |
| Re-coded loss reasons | Gong or call transcripts, coded by LLM plus human audit | One-time, then per closed-lost | RevOps |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| CRM | Salesforce, HubSpot | Buy. Fields defined in Section 4, Step 7. |
| Enrichment | ZoomInfo, Apollo, Clay waterfall | Buy. Test match rates on 200 of your own accounts before signing. |
| Analysis | Snowflake or BigQuery plus dbt, or a spreadsheet for under 500 opps | Spreadsheet is fine for v1. Move to dbt when you rescore nightly. |
| Scoring execution | Salesforce formula field or Flow, HubSpot calculated property, or a dbt model synced by Hightouch or Census | Build. Keep the rule in version control. |
| Transcript coding | Claude or another LLM API via a script or n8n | Build. Output a fixed loss-reason taxonomy as JSON. |

## 4. Execution workflow

**Step 1. Pull and clean the opportunity set.** Owner: RevOps. SLA: 5 business days.

Export every opportunity that reached a qualified stage (exclude raw leads and opps that died before discovery). Remove duplicates, renewals and expansion opps; this is a new-logo model. Flag `Source = Founder network` or `Partner` separately so you can test whether they distort results.

**Step 2. Re-code loss reasons.** Owner: RevOps. SLA: 5 business days, in parallel with Step 1.

Free-text loss reasons are usually useless ("No decision," "Timing," "Other"). Re-code from transcripts and notes into a fixed taxonomy: `No pain`, `Pain but no budget`, `Lost to competitor: {{name}}`, `Lost to build in-house`, `Champion left`, `Missing capability: {{feature}}`, `Procurement or security blocked`, `Price`. An LLM can draft the coding; a human audits 20%.

**Step 3. Enrich every account with three layers of attributes.** Owner: RevOps. SLA: 3 business days.

| Layer | Example attributes | Why it matters |
|---|---|---|
| Firmographic | Employee band, revenue band, industry, region, ownership (VC, PE, public) | Determines ACV ceiling and buying process |
| Technographic | Warehouse (Snowflake, BigQuery, Databricks), transformation tool (dbt), CRM, cloud provider | Determines integration effort and time to value |
| Situational | New executive in role under 6 months, funding in last 12 months, open roles for the team you serve, compliance deadline, recent incident | Determines urgency and cycle time |

Situational attributes usually carry the most lift and are the most ignored, because they change week to week and cannot be bought in a static list.

**Step 4. Compute performance by attribute bucket.** Owner: RevOps. SLA: 3 business days.

For each bucket, compute:

```
Win rate       = Won / (Won + Lost)
Lift           = Bucket win rate / Overall win rate
Avg ACV        = Sum(Won amount) / Won count
Cycle (median) = Median(Close date - Created date) for Won
GRR (cohort)   = Retained ARR at month 12 / Starting ARR, for Won accounts closed 12+ months ago
```

Rules for reading it:

- Do not interpret a bucket with fewer than 15 closed opps. Mark it "insufficient."
- For buckets of 15 to 40, require lift of 1.3x or more (or 0.7x or less) before acting [Assumption]. Small samples produce big swings.
- Check every strong attribute against `Source`. If an attribute's lift disappears when founder-network deals are removed, it describes your network, not your market.

**Step 5. Translate lift into points and tiers.** Owner: RevOps, reviewed by VP Sales. SLA: 2 business days.

Assign points roughly proportional to lift, capped so no single attribute can create a Tier A on its own. A practical scale:

| Lift observed | Points |
|---|---|
| 1.8x or higher | 25 |
| 1.4x to 1.79x | 15 |
| 1.15x to 1.39x | 8 |
| 0.85x to 1.14x | 0 |
| Below 0.85x | -10 |

Tier thresholds (v1, tune after back-test):

| Tier | Score | Treatment |
|---|---|---|
| A | 70+ and no disqualifier | Named AE ownership, multi-threaded outbound, executive involvement |
| B | 45 to 69 | SDR signal-based sequences, AE engages at qualified meeting |
| C | 25 to 44 | Marketing nurture, self-serve or low-touch motion |
| Excluded | Under 25, or any negative-ICP disqualifier | No outbound; inbound routed to a polite decline or self-serve |

**Step 6. Write the negative ICP.** Owner: VP Sales plus Head of CS. SLA: 2 business days.

A negative ICP is a list of hard disqualifiers, each backed by data: accounts where win rate is under 0.5x baseline OR 12-month GRR is under 70% [Assumption]. Examples: "Fewer than 3 data engineers," "On-premises warehouse only," "Regulated healthcare without a signed BAA path." Each disqualifier gets a code in `ICP_Disqualifier__c`. Reps can request an override; RevOps logs it, and the quarterly review checks override win rates.

**Step 7. Operationalize in the CRM.** Owner: RevOps. SLA: 5 business days.

| Object.Field | Type | Purpose |
|---|---|---|
| `Account.ICP_Score__c` | Number (0 to 100) | Current score |
| `Account.ICP_Tier__c` | Picklist: A, B, C, Excluded | Drives routing and views |
| `Account.ICP_Score_Version__c` | Text, e.g. `v2.1-2026Q4` | Which rule produced the score |
| `Account.ICP_Score_Components__c` | Long text (JSON) | Points by attribute, so reps can see why |
| `Account.ICP_Disqualifier__c` | Picklist | Negative-ICP code |
| `Account.ICP_Last_Scored__c` | Datetime | Staleness check |
| `Account.Trigger_Event_Type__c` / `Trigger_Event_Date__c` | Picklist / Date | Situational layer, decays after 180 days |
| `Opportunity.ICP_Tier_At_Creation__c` | Picklist, set once by Flow | Lets you measure win rate by tier without rescoring bias |

Routing rules:

- New inbound lead matched to a Tier A account: route to the account owner, SLA 1 business hour.
- Tier B: SDR queue, SLA 4 business hours.
- Tier C: nurture plus self-serve offer; no SDR call unless a high-intent action (pricing page plus demo request).
- Excluded: auto-reply with self-serve or partner referral; no SDR touch.

**Step 8. Back-test, then launch.** Owner: RevOps. SLA: 3 business days.

Score the historical opportunity set with the new rule and confirm: (a) win rate rises monotonically from C to B to A; (b) Tier A win rate is at least 1.5x baseline [Assumption]; (c) Tier A captures at least 50% of historical won ARR. If (c) fails, the rule is too narrow and you will starve reps.

**Decision gate:** do not ship routing changes until all three back-test checks pass.

**Step 9. Govern quarterly.** Owner: RevOps. SLA: first two weeks of each quarter.

Recompute lift on the latest 12 months, publish a change log, bump `ICP_Score_Version__c`, and review override outcomes.

**Segment-level economics.** Run this table per tier or segment every quarter:

```
Segment CAC     = (Segment S&M cost) / New logos in segment
Segment S&M cost = Sum(rep loaded cost x share of time in segment) + program spend + allocated tools
CAC payback (months) = Segment CAC / (ACV x Gross margin / 12)
```

## 5. Example messaging

**Tier A trigger email (new data leader in seat under 90 days).** Under 90 words.

> Subject: your first 90 days at {{company}}
>
> {{first_name}}, congrats on the move from {{previous_company}}. New data leaders we work with usually inherit {{pipeline_count}}+ dbt models and no clear picture of which ones feed revenue dashboards. {{peer_company_type}} teams used their first quarter to map that and cut incident time by {{pct}}.
>
> Worth 20 minutes to compare notes on what you're finding in {{company}}'s {{warehouse}} setup?

*Why it works:* the trigger is the reason to write, the stack reference shows research, and the ask is peer comparison, not a demo.

**Tier B technographic email (dbt plus Snowflake, hiring data engineers).**

> Subject: {{open_role_count}} data engineering roles
>
> {{first_name}}, saw {{company}} is hiring {{open_role_count}} data engineers. Teams scaling from {{current_team_size}} to {{target_team_size}} on Snowflake and dbt usually hit the same wall: nobody owns test coverage, so breakages reach the CFO's dashboard first. Open to a 15-minute look at how {{peer_company_type}} handled it?

*Why it works:* hiring is a public, recent, verifiable signal tied to the exact pain the product solves.

**Negative-ICP inbound response (Excluded: on-prem warehouse only).**

> {{first_name}}, thanks for reaching out. Straight answer: we only support cloud warehouses today, so we'd slow you down rather than help. If a migration to {{cloud_options}} is on your roadmap, here's our guide on sequencing it. I'll check back in {{months}} months if that's useful.

*Why it works:* saves both sides a 45-day cycle that would end in a loss, and keeps the door open for the trigger that would requalify them.

**Internal launch note to the sales team (from the VP Sales).**

> Team, starting {{date}} every account has an ICP tier. Tier A accounts win at {{tier_a_win_rate}} versus {{baseline_win_rate}} overall and pay back CAC in {{tier_a_payback}} months versus {{tier_c_payback}}. Tier A goes to named owners; Excluded accounts no longer get SDR calls. If you think an account is mis-tiered, request an override in the account record with your reason. We review every override at quarter end.

*Why it works:* leads with the money, explains the rule, and gives reps a legitimate escape valve so they do not work around the system.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Loss-reason re-coding | LLM reads transcripts and notes, outputs taxonomy code plus evidence quote | RevOps audits 20% sample; reject batch if disagreement exceeds 15% | Systematic mis-coding (for example, "price" when the real issue was no champion) |
| Nightly rescoring | dbt model computes score; Hightouch or Census writes fields to CRM | RevOps reviews tier migration report weekly | Silent enrichment failures drop accounts to Excluded |
| Trigger detection | Clay or Common Room monitors exec hires, job posts, funding; writes `Trigger_Event_*` | SDR confirms trigger is real before first touch | False triggers (a contractor title change) burn credibility |
| Routing | CRM assignment rules or LeanData-style routing keyed on `ICP_Tier__c` | Sales manager reviews weekly SLA breach report | Mis-tiered Tier A lead sits in nurture for months |
| Segment economics report | Scheduled query joining opps, rep time allocation and spend | CFO or RevOps signs off quarterly | Allocation assumptions go stale and mislead budget decisions |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target |
|---|---|---|
| Score coverage | Accounts with `ICP_Last_Scored__c` in last 7 days / total target accounts | 95%+ [Assumption] |
| Tier A share of new pipeline | Pipeline created where `ICP_Tier_At_Creation__c = A` / total pipeline created | 50 to 65% [Assumption] |
| Override rate | Overrides / tiered accounts worked | Under 10% [Assumption] |
| Speed to lead, Tier A | Median minutes from inbound to first rep touch | Under 60 business minutes [Assumption] |

**Lagging indicators**

| Metric | Formula | Target |
|---|---|---|
| Tier A win rate lift | Tier A win rate / baseline win rate | 1.5x+ [Assumption] |
| CAC payback by tier | Segment CAC / (ACV x GM / 12) | Tier A under 15 months [Assumption] |
| 12-month GRR by tier | Retained ARR / starting ARR | Tier A 90%+ [Assumption] |
| Excluded leakage | Closed-won ARR from Excluded accounts / total closed-won ARR | Under 5%; higher means the negative ICP is wrong [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Network bias baked in | An attribute shows big lift, then collapses in new cold pipeline | Founder-network deals cluster on that attribute | Re-run lift excluding network and partner sources before assigning points |
| Small-sample overfitting | Tiers reshuffle every quarter | Buckets with under 15 opps given full points | Enforce minimum n; shrink points toward zero for small buckets |
| Rule too narrow | Tier A pipeline coverage falls below 2x quota | Back-test check (c) skipped | Tier A must capture 50%+ of historical won ARR |
| Garbage loss reasons | "No decision" is 55% of losses; can't explain why segments lose | No taxonomy, no enforcement | Fixed picklist, required on close, transcript re-coding for history |
| Tier ignored by reps | Win rate by tier is monotonic but pipeline mix doesn't shift | Comp and territories unchanged; tier is informational only | Tie SDR targets to Tier A/B meetings; build views and routing on tier |
| Stale situational data | Trigger fields from 9 months ago still adding points | No decay rule | Trigger points decay to zero at 180 days |
| Enrichment holes | 20% of accounts have null employee count and fall to Excluded | Single-vendor enrichment, no fallback | Waterfall enrichment; null values score 0, not negative |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Cartograph** sells data observability to analytics engineering teams. ARR $6.8M [Assumption], 9 AEs, 5 SDRs, blended win rate 24%, blended CAC payback 21 months. The board asked why payback was rising while ACV was flat.

**The data.** 214 qualified opportunities closed in 24 months: 52 won, 162 lost. RevOps re-coded 162 losses; "No decision/Other" dropped from 58% to 14% after transcript coding. The largest real category was `Pain but no budget` (31%), concentrated in small data teams.

**Findings by bucket (n = closed opps).**

| Attribute bucket | n | Win rate | Lift | Median cycle | 12-mo GRR |
|---|---|---|---|---|---|
| Snowflake or BigQuery plus dbt | 88 | 36% | 1.50x | 64 days | 94% |
| Cloud warehouse, no dbt | 71 | 18% | 0.75x | 97 days | 86% |
| 5 to 20 data engineers | 96 | 31% | 1.29x | 70 days | 92% |
| Fewer than 3 data engineers | 38 | 8% | 0.33x | 112 days | 61% |
| New head of data in last 6 months | 34 | 44% | 1.83x | 58 days | 95% |
| Healthcare | 22 | 14% | 0.58x | 141 days | 90% |
| Series B (all sources) | 61 | 38% | 1.58x | 66 days | 91% |
| Series B (excluding founder network) | 39 | 25% | 1.04x | 79 days | 90% |

**What went wrong.** Version 1 of the model gave Series B funding 15 points. The back-test looked great. Then RevOps re-ran lift excluding founder-network deals, and Series B dropped from 1.58x to 1.04x: the founders' investor relationships had produced a cluster of Series B wins. The attribute was removed in v1.1. A second problem appeared after launch: marketing's form routing still used an old `Segment__c` field, so Tier C leads kept landing in SDR queues for three weeks. Speed-to-lead on Tier A got worse because SDRs were busy with C leads. Fixed by rebuilding form routing on `ICP_Tier__c`.

**Negative ICP adopted.** Fewer than 3 data engineers (`DQ_TEAM_SIZE`), on-premises warehouse only (`DQ_ON_PREM`). Healthcare stayed in scope but scored -10 because GRR was fine; the issue was cycle length, not fit.

**Segment economics after one quarter on the new model.**

| Tier | ACV | Win rate | Cycle | CAC | CAC payback |
|---|---|---|---|---|---|
| A | $48k | 38% | 62 days | $41k | $41k / ($48k x 0.78 / 12) = 13.1 months |
| B | $34k | 23% | 84 days | $47k | $47k / ($34k x 0.78 / 12) = 21.3 months |
| C | $22k | 11% | 118 days | $58k | $58k / ($22k x 0.78 / 12) = 40.6 months |

Gross margin 78% [Assumption].

**Outcome after two quarters.** Tier A share of new pipeline rose from 34% to 57%. Blended win rate rose from 24% to 29%. Tier C moved to a self-serve trial plus nurture, which freed roughly 1.5 SDRs of capacity, redeployed to Tier A multi-threading. Blended CAC payback fell from 21 to 16 months. The board deck now shows payback by tier, which ended the debate about whether to hire a healthcare-focused AE (the math said no until cycle time drops).

## 10. Reusable template

Standalone file: [../templates/02-icp-scoring-sheet.csv](../templates/02-icp-scoring-sheet.csv)

```csv
layer,attribute,bucket,points,observed_lift,n_closed_opps,data_source,crm_field,refresh,notes
firmographic,employee_count,200-2000,8,{{lift}},{{n}},ZoomInfo/Apollo,Account.NumberOfEmployees,monthly,
firmographic,industry,{{best_industry}},8,{{lift}},{{n}},Enrichment,Account.Industry,monthly,
firmographic,industry,{{slow_cycle_industry}},-10,{{lift}},{{n}},Enrichment,Account.Industry,monthly,penalty reflects cycle length
technographic,warehouse_plus_transformation,{{warehouse}} + {{tool}},15,{{lift}},{{n}},BuiltWith/job posts,Account.Tech_Stack__c,monthly,
technographic,team_size_target_role,5-20,8,{{lift}},{{n}},LinkedIn/Clay,Account.Target_Role_Headcount__c,monthly,
situational,new_exec_in_seat,<180 days,25,{{lift}},{{n}},Clay/Sales Navigator,Account.Trigger_Event_Type__c,weekly,decays to 0 at 180 days
situational,open_roles_target_team,>=2,8,{{lift}},{{n}},Job post scrape,Account.Open_Roles_Target__c,weekly,
disqualifier,team_size_target_role,<3,EXCLUDE,{{lift}},{{n}},LinkedIn/Clay,Account.ICP_Disqualifier__c,monthly,DQ_TEAM_SIZE
disqualifier,deployment,on-prem only,EXCLUDE,{{lift}},{{n}},Discovery/BuiltWith,Account.ICP_Disqualifier__c,monthly,DQ_ON_PREM
tier,A,>=70,,,,,Account.ICP_Tier__c,nightly,named AE; 1 business hour SLA
tier,B,45-69,,,,,Account.ICP_Tier__c,nightly,SDR sequence; 4 business hour SLA
tier,C,25-44,,,,,Account.ICP_Tier__c,nightly,nurture plus self-serve
tier,Excluded,<25 or any DQ,,,,,Account.ICP_Tier__c,nightly,no outbound
```

## Related playbooks

- [01 · Zero-to-one GTM strategy](01-zero-to-one-gtm-strategy.md): where the first ICP hypothesis comes from.
- [03 · TAM and SAM modeling](03-tam-and-sam-modeling.md): count how many Tier A accounts exist before you hire against them.
- [04 · Signal-based outbound](04-signal-based-outbound.md): turn situational attributes into triggered sequences.
- [09 · PLG plus SLG](09-plg-plus-slg.md): where Tier C accounts go instead of SDR queues.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): diagnose conversion by tier.
- [13 · Expansion and retention](13-expansion-and-retention.md): feed GRR by segment back into the score.
