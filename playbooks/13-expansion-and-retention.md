# 13 · Customer expansion and retention

> Run the installed base as a revenue engine with its own pipeline, forecast and comp plan: protect gross retention first, then make expansion a scheduled outcome of measured adoption instead of a lucky renewal conversation.

| | |
|---|---|
| **Owner** | VP Customer Success (retention), Head of Account Management (expansion), CRO (comp and ownership design) |
| **Time to first signal** | 30 days for a backtested health score; one full renewal quarter to see GRR move |
| **Best fit stage** | $3M+ ARR with 75+ customers and at least 4 quarters of renewal history |
| **Primary metric** | Net revenue retention (NRR), with gross revenue retention (GRR) as the floor |

## 1. The business problem

New-logo revenue gets a weekly forecast call, a stage-by-stage funnel and a quota on every rep. Revenue from existing customers usually gets a renewal date in a spreadsheet and a CSM who learns about churn when the non-renewal notice arrives.

That asymmetry is expensive. A company at 120% NRR grows 20% a year before it signs a new customer; one at 95% must replace 5% of its base to stand still. Expansion also skips the competitive evaluation and the security review from scratch, so it is usually the cheapest ARR you can add.

The typical failure has three parts. **Retention is managed by feel:** nobody has checked whether "green" accounts renew more often than "red" ones. **Renewals start too late:** work begins at T-60, after next year's budget is set and the non-renewal notice window has opened. **Expansion has no owner or trigger:** CSMs are not comped on it, AEs have moved on, and finance discovers seat overages at invoice time, which feels like a penalty instead of success.

## 2. When to use this (and when not to)

**Use it when:**

- GRR is below 90% [Assumption] or you cannot explain last year's churn by cause.
- More than 20% of your ARR renews in a single quarter and you have no renewal forecast separate from new business.
- You are deciding whether to hire account managers or give expansion quota to CSMs.

**Do not use it when:**

- Fewer than about 50 customers or no renewal history. A health score fitted on 6 churns is noise. Have the founder or CS lead read every at-risk account personally.
- Churn is driven by product-market fit (customers leave in month 4 because the core job does not get done). No renewal cadence fixes that. Go back to [01-zero-to-one-gtm-strategy.md](01-zero-to-one-gtm-strategy.md) and [02-icp-development-and-segmentation.md](02-icp-development-and-segmentation.md); most "retention problems" at this stage are ICP problems.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Contract ARR, start/end dates, auto-renew flag, notice period | CRM (`Contract`, `Subscription`) or billing (Stripe, Chargebee, Zuora) | On change | Finance / Deal Desk |
| Licensed seats, committed usage, purchased modules | Billing system or CPQ | On change | Deal Desk |
| Weekly active users, core action counts per account | Product analytics (Amplitude, Mixpanel, Pendo) or warehouse events | Daily | Data team |
| Consumption to date vs commitment | Metering / billing | Daily | Finance |
| Support tickets by priority, CSAT, escalations | Zendesk, Intercom, Jira Service Management | Daily | Support Ops |
| Champion and exec sponsor, last meeting dates | CRM contact roles, calendar sync, Gong | Weekly | CSM / AM |
| Champion job changes | Enrichment job-change alerts or LinkedIn Sales Navigator | Weekly | CS Ops |
| Original success criteria from the sale | Opportunity field `Success_Criteria__c` or mutual action plan | At close | AE (enforced at hand-off) |
| Churn and contraction reason codes | CRM picklist on renewal opp, `Churn_Reason__c` | At close | AM, audited by CS Ops |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Revenue system of record | Salesforce or HubSpot plus billing | Required. Renewal opps created automatically at T-180. |
| Product usage in warehouse | Snowflake, BigQuery; Segment or event pipelines; dbt | Build the account-level usage model yourself. Vendor scores are a starting point, not a substitute. |
| CS platform | Gainsight, Totango, Vitally, ChurnZero, or CRM plus BI | Buy above ~300 accounts per CSM team; below that, a CRM view plus a dashboard is enough. |
| Alerting | Slack via n8n, Zapier or native CS platform rules | Cheap; high leverage. |

## 4. Execution workflow

**Step 1. Get the retention math right.** Owner: Finance with RevOps. SLA: 1 week, then monthly.

Measure on a fixed cohort: customers who were active at the start of the period. New logos signed during the period are excluded.

`NRR = (Starting ARR + Expansion - Contraction - Churn) / Starting ARR`

`GRR = (Starting ARR - Contraction - Churn) / Starting ARR` (expansion excluded; GRR can never exceed 100%)

Worked example [Assumption on all inputs]: starting ARR $12.0M, expansion $2.10M, contraction $0.45M, churn $0.90M.

- NRR = (12.00 + 2.10 - 0.45 - 0.90) / 12.00 = **106.25%**
- GRR = (12.00 - 0.45 - 0.90) / 12.00 = **88.75%**

Cutting churn by $0.3M moves both NRR and GRR up 2.5 points (108.75% and 91.25%), and the GRR gain is more durable because retained logos stay expansion candidates. Report both by segment and cohort year; a blended 106% can hide an SMB GRR of 78%.

Many teams count price increases as expansion. Report them separately (`Expansion_Type__c = Price`), or your NRR will look better than your product adoption.

**Step 2. Build and backtest a health score.** Owner: CS Ops. SLA: 3 weeks.

Five components, weighted [Assumption, refit to your data]:

| Component | Weight | Example inputs |
|---|---|---|
| Usage | 40% | Weekly active users / licensed seats; core action trend, last 30 days vs prior 60 |
| Adoption breadth | 15% | Purchased modules in active use; departments with weekly users |
| Support | 15% | P1 tickets in 90 days; CSAT; open executive escalations |
| Relationship | 20% | Champion still in role; exec sponsor meeting in 90 days; engaged contacts |
| Commercial | 10% | Invoices 30+ days past due; consumption pace vs commitment |

Worked account: seat utilization 0.62 and core action trend 0.78 score 35 + 22.5 = 57.5 on usage; 2 of 4 modules and 1 department score 45 on breadth; one P1 leaves support at 75; champion gone, exec met recently, one engaged contact gives relationship 40; consumption pace under 0.6 leaves commercial at 70.

`Health = 0.40 × 57.5 + 0.15 × 45 + 0.15 × 75 + 0.20 × 40 + 0.10 × 70 = 23.0 + 6.75 + 11.25 + 8.0 + 7.0 = 56.0` → **Yellow** (bands: Green 70+, Yellow 50 to 69, Red under 50).

Overrides beat the formula: champion departure caps the account at Yellow until re-threaded; a stated intent to leave or a replacement RFP makes it Red.

Decision gate: score every account as it stood at T-180 for the last four quarters of renewals. Ship the score only if Red churn-plus-contraction rate is at least 3x Green, and at least 60% of churned ARR was Yellow or Red at T-180 [Assumption on thresholds]. If not, reweight. A score that does not predict is worse than none, because it creates false confidence.

**Step 3. Run the renewal timeline.** Owner: CSM and AM per row. SLA: each milestone completed by its day.

| Day | Owner | Must happen | Exit evidence in CRM |
|---|---|---|---|
| T-180 | CSM | Health review; confirm economic buyer; compare usage to original success criteria; read notice clause | `Renewal_Risk__c` set; save plan opened if Red |
| T-150 | AM | Exec sponsor touchpoint; write expansion hypotheses | `Expansion_Hypothesis__c` filled or "none" |
| T-120 | AM + CSM | Executive business review with quantified value; agree next-term criteria; preview options | Renewal opp at forecast amount; EBR date |
| T-90 | AM | Proposal sent; procurement and security path mapped; price change communicated | Proposal date; procurement steps dated |
| T-60 | AM + Deal Desk | Redlines; discounts per approval matrix | Order form in legal |
| T-30 | AM | Signature, or CRO escalation if Red and unsigned | Closed won or at-risk escalation |

Why T-180: customers often set next-year budgets months before your renewal, and contracts often carry 60 to 90 day non-renewal notice periods [Assumption; read your own paper].

Renewal forecast: `Expected renewal ARR = Σ (ARR up for renewal × P(renew | band))`. With $3.2M Green at 97%, $1.5M Yellow at 85% and $0.8M Red at 55% [Assumption], the quarter's $5.5M renewal book forecasts at **$4.82M**, an 87.6% gross renewal rate. Fit the probabilities from your backtest, not intuition.

**Step 4. Fire expansion triggers on data, not on renewal dates.** Owner: AM. SLA: outreach within 5 business days of a trigger.

| Vector | Trigger rule [Assumption on thresholds] | Play |
|---|---|---|
| Seats | Active users / licensed seats ≥ 0.85 for 3 straight weeks | Quote the next seat block before overage friction |
| Usage | Projected consumption (to date / months elapsed × term months) ≥ commitment before month 9 | Pre-buy the next tier at committed rate; never let the first notice be an overage invoice |
| Module | Usage pattern or tickets that match an unpurchased module's job | 30-day scoped pilot with written success criteria |
| New team | 5+ users from a department not in contract, or an intro to an adjacent leader | Land-adjacent opportunity ([06-enterprise-account-penetration.md](06-enterprise-account-penetration.md)) |

Example: 1,000,000 committed units, 610,000 used by month 7 of 12. Projected = 610,000 / 7 × 12 = 1,045,714, or 105% of commitment. Quote now, while the conversation is about growth, not in month 11 when it is about a surprise bill.

Choosing the vector: seats are easiest to sell and easiest to lose at renewal; usage tracks value best but is less predictable; modules raise ACV and switching costs most but need a proven use case first. Protect the core, expand seats or usage on evidence, then add modules where breadth is already high.

**Step 5. Run save plays by root cause.** Owner: CSM leads, AM and exec sponsor join. SLA: save plan within 5 business days of a Red flag.

| Root cause | Save play | Trade-off |
|---|---|---|
| Low adoption | 30-day re-onboarding sprint, named admin, weekly usage check, reset success criteria | CSM time; works only if the job-to-be-done is still real |
| Champion left | Re-thread within 14 days: meet the new owner, recap value, exec sponsor call ([07-multi-threading-decision-makers.md](07-multi-threading-decision-makers.md)) | None; this is the highest-ROI save play |
| Budget cut | Right-size to fewer seats or a lower tier; multi-year at flat price | Contraction lowers NRR but protects GRR, the logo and future expansion |
| Competitor evaluation | Exec-to-exec call; side-by-side on their success criteria; migration cost estimate | Discounting here trains customers to threaten churn |
| Product gap | Product leader call; dated roadmap commitment in writing only if engineering signs off | Unkept roadmap promises guarantee churn at the next renewal |

**Step 6. Run QBRs and EBRs that buyers attend.** Owner: CSM (QBR), AM (EBR). SLA: QBR quarterly for accounts above $50K ARR; EBR at T-120 for every renewal above $100K [Assumption].

EBR structure, 45 minutes, economic buyer required:

1. (5 min) Their goals for the year, in their words, confirmed at the start.
2. (15 min) Value delivered against the original success criteria, quantified in their metrics (hours saved, incidents avoided, revenue influenced), with the data source named.
3. (10 min) What is not working, raised by you first.
4. (10 min) Next-term success criteria and the plan to reach them, including any expansion that serves those criteria.
5. (5 min) Commercial preview and the dates for proposal and procurement.

A QBR that is a roadmap demo is a feature tour; cut it.

**Step 7. Design ownership and comp so the incentives add up.** Owner: CRO with Finance. SLA: set before the fiscal year.

| Model | Who owns renewal | Who owns expansion | Fits when |
|---|---|---|---|
| AE keeps account | AE | AE | Under ~$5M ARR, small book, AE capacity available |
| CSM owns all | CSM | CSM (with quota) | Low ACV, high volume, expansion is mostly seats |
| CSM + AM split | AM | AM | ACV above ~$50K, expansion requires negotiation and multi-threading |
| AE land, AM expand | AM after month 6 to 12 | AE first 6 to 12 months, then AM | Land-and-expand enterprise motion |

Comp principles [Assumption on rates]:

- AM variable weighted on net expansion ARR (for example 8 to 12% of net new ARR), with renewal paid at a lower rate (for example 2 to 4% of renewed ARR) and churn in the book netted against expansion. Paying on gross expansion while ignoring churn rewards growing one account while another one leaves.
- CSM variable tied to GRR and adoption milestones, not to expansion quota, if an AM exists. CSMs who carry quota stop raising bad news.
- Multi-year deals: pay on first-year ARR only, or AMs trade deep discounts for long terms.

## 5. Example messaging

**Email 1: Seat expansion trigger (AM to admin, under 90 words)**

> Subject: {{company}} is at {{active_users}} of {{licensed_seats}} seats
>
> {{first_name}}, {{team_list}} have pushed weekly active users to {{utilization_pct}} of your license for three weeks running. Good sign on adoption.
>
> Before anyone gets locked out or you see an overage line, I'd suggest moving to the {{next_block}} block at your current rate of {{current_unit_price}}. That covers the {{forecast_growth}} you mentioned at the last review.
>
> Want me to send the order form, or talk through it with {{exec_sponsor_name}} first?

*Why it works:* frames expansion as a response to their success and prevents a negative event, and offers a low-effort next step.

**Email 2: Champion departed, re-thread (AM to new owner)**

> Subject: {{product}} at {{company}}, picking up from {{former_champion}}
>
> {{first_name}}, I worked with {{former_champion}} on {{use_case}}. Since launch your team has {{quantified_outcome}}.
>
> I'd like to give you a 20-minute version of what's in place, what's working and what isn't, so you don't inherit a black box. Does {{proposed_time}} work?

*Why it works:* leads with value already delivered, admits there are gaps, and makes the new owner's first meeting useful to them, not to you.

**Exec note: Pre-EBR (AM to economic buyer, T-130)**

> {{first_name}}, ahead of our review on {{ebr_date}}: against the goals you set at signing ({{original_goals}}), we're at {{status_vs_goals}}. One area is behind: {{gap}}, and I'll bring a plan. I'd also like 10 minutes on what next year looks like for {{team}}, so the renewal reflects where you're going rather than where you were.

*Why it works:* states the miss before the buyer does and sets up the expansion conversation as planning, not selling.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Renewal opp creation | CRM flow creates renewal opp at T-180 with ARR and owner | AM confirms forecast amount at T-120 | Phantom forecast at 100% of prior ARR |
| Health score calculation | dbt model on usage, support and CRM data; nightly | CS Ops reviews weekly band changes | Stale or broken usage feed turns everyone Red or Green |
| Expansion triggers | SQL rules on seat utilization and consumption pace, posting to AM | AM qualifies before outreach | Quoting a customer who is mid-contraction elsewhere |
| EBR value summary | LLM drafts value recap from usage data and ticket history | CSM verifies every number against the source | Wrong numbers in front of an economic buyer |

## 7. Metrics and success criteria

| Indicator | Type | Formula | Target range |
|---|---|---|---|
| NRR | Lagging | (Start ARR + Expansion - Contraction - Churn) / Start ARR, fixed cohort | 105 to 120% for mid-market B2B [Assumption] |
| GRR | Lagging | (Start ARR - Contraction - Churn) / Start ARR | 88 to 95% [Assumption] |
| Renewal forecast accuracy | Leading | Actual renewed ARR / forecast at T-90 | Within ±5% [Assumption] |
| T-180 coverage | Leading | Renewals with risk rating set by T-180 / renewals due | 95%+ [Assumption] |
| EBR completion | Leading | Renewals above threshold with EBR by T-120 / eligible renewals | 80%+ [Assumption] |
| Health score lift | Model quality | Red churn rate / Green churn rate | 3x or higher [Assumption] |
| Expansion trigger conversion | Leading | Triggers converted to closed expansion within 90 days / triggers | 25 to 40% [Assumption] |
| Save rate | Leading | Red accounts renewed (any amount) / Red accounts due | 40 to 60% [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Health score with no predictive power | Accounts churn from Green | Score weights logins, not value outcomes; never backtested | Backtest at T-180; reweight toward core actions and relationship |
| Late renewals | Proposals sent at T-30, discounts to get signatures | No T-180 trigger; AM working new-logo deals | Auto-created renewal opps and milestone SLAs in pipeline review |
| Expansion via surprise invoice | Customer angry about overage; contraction at renewal | Finance bills before AM has the conversation | Usage pace trigger at month 6 to 9; AM quotes before billing |
| Discount-driven retention | NRR flat while logo retention looks fine | AM comp on renewal rate with no price floor | Discount approval matrix; comp on net ARR |
| CSM quota conflict | CSMs stop raising risks | Expansion quota on the person meant to be the customer's advocate | Split roles above an ACV threshold; CSM comp on GRR |
| Single-threaded installed base | One champion departure triggers churn | No exec sponsor relationship | Relationship component in health; exec touch every 90 days |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Company:** Harborline, a workflow automation platform for mid-market operations teams. $18M ARR at the start of the year, 310 customers, seat-based pricing with optional modules. Eight CSMs, no AMs; AEs handled expansions when they had time.

**Year 1 baseline (fixed cohort):** starting ARR $18.0M, expansion $2.6M, contraction $0.7M, churn $1.6M.

- NRR = (18.0 + 2.6 - 0.7 - 1.6) / 18.0 = **101.7%**
- GRR = (18.0 - 0.7 - 1.6) / 18.0 = **87.2%**

**Diagnosis.** CS Ops backtested the existing vendor health score. Red accounts churned at only 1.6x the Green rate, and 45% of churned ARR had been Green at T-180. The score weighted logins heavily; customers logged in to export data into other tools. Churn reasons, re-coded from call notes, showed champion departure in about a third of churned ARR [Assumption].

**Changes.**

1. Rebuilt the health score around core actions and the relationship component; the backtest reached a 3.4x Red-to-Green churn ratio.
2. T-180 renewal opps created automatically; EBRs required for renewals over $75K.
3. Hired three AMs for the top 120 accounts. AM comp: 10% of net expansion ARR, 3% of renewed ARR, churn netted against expansion. CSM comp moved to GRR and adoption milestones.
4. Seat and usage expansion triggers routed to AMs within 5 days.

**Year 2 (fixed cohort, includes Year 1 new logos):** starting ARR $24.0M, expansion $3.4M, contraction $0.7M, churn $1.4M.

- NRR = (24.0 + 3.4 - 0.7 - 1.4) / 24.0 = **105.4%**
- GRR = (24.0 - 0.7 - 1.4) / 24.0 = **91.25%**

Year 2 expansion of $3.4M on a $24.0M base was 14.2% of starting ARR, against 14.4% in Year 1. The NRR gain came almost entirely from lower churn and contraction, which is exactly what the program targeted first.

**What went wrong.**

- In the first two quarters, AMs closed several three-year renewals at 15 to 20% discounts to hit their renewal number. The first comp plan paid on total contract value. Finance caught it in Q2 and moved to first-year ARR only.
- One $310K account churned while scored Green. Usage was high, but the CIO had chosen a platform consolidation that included replacing Harborline. No relationship signal existed above the director level. The team added an exec sponsor requirement for every account over $150K.
- Two CSMs left in the transition, citing loss of expansion upside. A one-quarter transition bonus would have been cheaper than backfilling them.

## 10. Reusable template

The full template (health score components, weights, scoring rules and backtest criteria; renewal timeline T-180 to T-30 with owners and exit evidence; expansion trigger rules; save plays; account plan CSV row) is saved as [../templates/13-health-score-and-renewal-plan.yaml](../templates/13-health-score-and-renewal-plan.yaml). The account plan row:

```csv
account_id,account_name,arr,renewal_date,days_to_renewal,health_score,band,champion_present,exec_touch_90d,seat_util,usage_pace,expansion_trigger,expansion_hypothesis,expansion_arr_estimate,risk_reason,save_play,owner_csm,owner_am,next_step,next_step_date
A-1042,Example Co,84000,2027-06-30,192,52,yellow,false,true,0.74,0.91,none,"add finance team module",18000,"champion left in Oct",champion_left,J.Smith,R.Lee,"exec sponsor meeting",2027-01-08
```

## Related playbooks

- [06-enterprise-account-penetration.md](06-enterprise-account-penetration.md): new-team expansion is account penetration inside a customer.
- [07-multi-threading-decision-makers.md](07-multi-threading-decision-makers.md): the fix for single-threaded renewals.
- [09-plg-plus-slg.md](09-plg-plus-slg.md): usage signals that trigger expansion in product-led accounts.
- [11-sales-funnel-diagnostics.md](11-sales-funnel-diagnostics.md): apply cohort math to renewals and expansion opps.
- [14-gtm-experimentation.md](14-gtm-experimentation.md): test save plays and expansion offers with holdouts.
