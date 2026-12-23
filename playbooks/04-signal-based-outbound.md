# 04 · Signal-based outbound

> Outbound converts when the reason for the touch is a dated, verifiable event at the account, and the rep acts on it before the event stops being true.

| | |
|---|---|
| **Owner** | GTM Engineer or RevOps (signal pipeline), SDR Manager (routing and SLA adherence) |
| **Time to first signal** | 2 to 3 weeks to first routed signal; 6 to 8 weeks to read signal-to-meeting rates by type |
| **Best fit stage** | Post-seed with a written ICP, through Series C; at least one person whose job is outbound |
| **Primary metric** | Signal-to-meeting rate by signal type, within 30 days of detection |

## 1. The business problem

List-based outbound treats every account in the ICP as equally ready to buy today. They are not. In a typical quarter a small fraction of the total addressable list is in an active buying window, and the rest is spending its attention on something else. Sequencing the whole list burns domain reputation, rep hours and, most expensively, the first impression with accounts that would have been receptive six months later.

The math that hurts:

```
Cost per meeting = (Rep loaded cost per month + Tool cost per month) / Meetings per month
```

An SDR at $8,500 loaded cost per month [Assumption] plus $900 per month in data and sequencing tools [Assumption], booking 9 meetings per month from static lists [Assumption], costs $1,044 per meeting. If 30% of those meetings convert to qualified pipeline [Assumption], cost per qualified opportunity is $3,480. Raise meetings to 15 per month without adding headcount and cost per qualified opportunity drops to $2,089, a 40% reduction.

Most teams already pay for some signal data. The failure is operational: signals land in five tools, nobody owns triage, the same funding alert reaches three reps, and the email that goes out says "saw you raised" with nothing else. This playbook turns signals into a scored, routed, deadline-bound work queue and measures which signal types actually produce pipeline.

## 2. When to use this (and when not to)

**Use it when:**
- You have a defined ICP with firmographic filters you can express as a query (industry, employee band, region, tech stack).
- The addressable account list is larger than your reps can work in a quarter. If the list is under roughly 300 accounts [Assumption], work all of them as named accounts instead (see [06](06-enterprise-account-penetration.md)).
- Your product solves a problem triggered by change: a new leader, a new system, growth, a deadline, a failed incumbent.

**Do not use it when:**
- You do not yet know which problem you solve for whom. Signals amplify a message; they do not find one. Go back to [01](01-zero-to-one-gtm-strategy.md) and [02](02-icp-development-and-segmentation.md).
- Timing is set by a fixed budget calendar, not by events (some public sector and education). Run a fiscal-calendar play instead.
- You have no capacity to respond within SLA. A signal worked in 9 days is a list touch with extra cost.
- Your ACV is under roughly $5,000 [Assumption]. Below that, the per-signal enrichment and human review cost rarely pays back; push the same signals into product-led or automated motions ([09](09-plg-plus-slg.md)).

## 3. Required data and technology

### Data inputs

| Field (CRM API name) | Source | Refresh cadence | Owner |
|---|---|---|---|
| `Signal_Type__c` (picklist: hiring, funding, leadership_change, tech_install, tech_uninstall, product_usage, intent, champion_job_change, regulatory_event) | Signal pipeline | On write | GTM Engineer |
| `Signal_Event_Date__c` (date the event happened, not when we saw it) | Source record | On write | GTM Engineer |
| `Signal_Evidence_URL__c` | Job post, press release, profile, filing | On write | GTM Engineer |
| `Signal_Decayed_Score__c`, `Account_Signal_Score__c` (0 to 100) | Computed in dbt from the scoring matrix | Nightly, plus on new signal | RevOps |
| `ICP_Tier__c` (1, 2, 3) | ICP model | Quarterly | RevOps |
| `Signal_Owner__c`, `Signal_SLA_Due__c`, `Signal_Status__c` (new, claimed, worked, disqualified, expired) | Routing engine and rep | Real time | SDR Manager |
| `Signal_Outcome__c` (no_response, reply, meeting, opp_created) | Activity and opportunity rollup | Nightly | RevOps |
| Hiring, funding, leadership change feeds | Careers pages and job boards via Clay; Crunchbase or PitchBook; Sales Navigator alerts | Daily | GTM Engineer |
| Technographics, install and uninstall | BuiltWith, HG Insights, job post requirements | Weekly | GTM Engineer |
| Product usage | Warehouse (Snowflake, BigQuery) via Segment or reverse ETL | Hourly | Data team |
| Intent and champion moves | Bombora or G2 Buyer Intent; UserGems or Clay plus CRM contact history | Weekly | RevOps |
| Regulatory events | Federal Register, state and industry regulator bulletins | Weekly | Product marketing |

### Tech stack

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Signal capture | Clay, Common Room, UserGems, Sales Navigator, BuiltWith, HG Insights, Bombora | Buy. Home-built scrapers are cheap to start and expensive to maintain. |
| Warehouse and scoring | Snowflake or BigQuery plus dbt | Build. The scoring logic is your IP and changes monthly. Keep it in version-controlled SQL. |
| Orchestration | n8n, Zapier, Make, or Clay workflows | Either; self-host n8n at high volume. |
| Research and drafting | Claude or another LLM API called from the orchestration layer | Build the prompt; buy the model. |
| CRM | Salesforce or HubSpot | System of record for owner, SLA and outcome. Never let the signal tool be the record. |
| Engagement | Outreach, Salesloft, Apollo, HubSpot Sequences | Buy. |
| Routing | LeanData, Chili Piper, or a CRM flow | Buy if you have territories and hierarchies; build for round robin. |

## 4. Execution workflow

**Signal taxonomy and decay.** Every signal has a base weight (how predictive it is when fresh) and a half-life (how fast it stops being true). Starting values are hypotheses; evidence rules are in the template. Replace weights with your own conversion data after 60 days.

| Signal | Example trigger | Base weight [Assumption] | Half-life, days [Assumption] |
|---|---|---|---|
| Champion job change | A user or buyer from a closed-won account starts at a new ICP account | 0.55 | 60 |
| Product usage | 3+ users from one domain active in free tier in 7 days | 0.50 | 10 |
| Leadership change | New VP or C-level in the buying function | 0.40 | 75 |
| Tech uninstall | Competitor or adjacent tool disappears from site or job reqs | 0.40 | 45 |
| Regulatory event | Rule with a compliance date that maps to your product | 0.35 | 120, measured to deadline |
| Funding | Priced round of Series A or later | 0.35 | 30 |
| Hiring | 2+ open roles in the function your product serves | 0.30 | 45 |
| Tech install | New complementary system (for example a new ERP) | 0.30 | 60 |
| Third-party intent | Surge on 2+ topics mapped to your category | 0.20 | 14 |

Decay formula, computed nightly:

```
Decayed_i = Base_weight_i × 0.5 ^ (Days_since_event_i / Half_life_i)
```

**Stacking.** Signals compound but should not add linearly past 1. Use a noisy-OR combination, then apply ICP fit:

```
Account_Signal_Score = 100 × (1 − Π(1 − Decayed_i)) × ICP_multiplier
ICP_multiplier: Tier 1 = 1.0, Tier 2 = 0.8, Tier 3 = 0.5   [Assumption]
```

Worked example for a Tier 1 account: funding 12 days ago (0.35 × 0.5^(12/30) = 0.265), two RevOps roles posted 5 days ago (0.30 × 0.5^(5/45) = 0.278), a former champion started 20 days ago (0.55 × 0.5^(20/60) = 0.437).

```
1 − (0.735 × 0.722 × 0.563) = 1 − 0.299 = 0.701  →  Score 70
```

Count each signal type once per account (take the freshest instance). Five job posts are one hiring signal, not five.

**Steps:**

| # | Step | Owner | SLA |
|---|---|---|---|
| 1 | Capture raw signals into a `raw_signals` table with event date, evidence URL and source. Reject any row without evidence. | GTM Engineer | Daily by 6:00 a.m. local |
| 2 | Match to account by domain, then legal name (fuzzy match confidence 0.9+ [Assumption]); unmatched rows go to review. Drop evergreen job posts (same title reposted monthly for 6+ months), sub-threshold funding, and internal reshuffles. | GTM Engineer | Same run |
| 3 | Score and stack in dbt; write `Account_Signal_Score__c` to CRM. | RevOps | By 7:00 a.m. |
| 4 | **Gate A: tier.** Score 70+ is Tier A. 45 to 69 is Tier B. 25 to 44 is Tier C (automated nurture only). Under 25: no action. | RevOps | Automatic |
| 5 | Route. If the account has an owner, the owner gets it. If not, round robin within territory. Lock the account to that rep for 14 days. | Routing engine | Immediate |
| 6 | Generate a research brief: signal, evidence link, 2 named personas, why this signal maps to the product, draft first line. | LLM step | 15 minutes after route |
| 7 | Rep reviews brief, edits, and sends first touch. Tier A by phone and email; Tier B email plus LinkedIn. | Rep | Tier A: 4 business hours. Tier B: 1 business day |
| 8 | **Gate B: SLA breach.** If `Signal_Status__c` is still `new` at SLA due, reassign to the pool and log the miss against the original rep. | Routing engine | At SLA due |
| 9 | Rep sets status and outcome. Disqualify with a reason code (wrong fit, existing customer, bad data, timing). | Rep | Within 24 hours of last touch |
| 10 | Weekly review: meeting rate by type, SLA adherence by rep, false positives by source. | SDR Manager, RevOps | Monday |
| 11 | **Gate C: reweight.** Monthly, set each type's base weight proportional to its observed meeting rate (formula in section 7). Retire any source whose false-positive rate exceeds 30%. | RevOps | First Tuesday of month |

**Holdout.** Hold back 10% of Tier A and Tier B accounts at random [Assumption] and do not work them for 30 days. Compare meeting rates against a later touch. Without this you cannot tell whether signals predict buying or simply predict accounts you would have reached anyway.

## 5. Example messaging

Rules: line 1 states the signal in specific, verifiable terms. Line 2 states the consequence the signal implies. Line 3 is one proof point. The ask is small. No "I noticed" or "congrats on the round" as the whole opener.

**Champion job change (email, 71 words)**

> Subject: {{product}} at {{new_company}}
>
> {{first_name}}, saw you started as {{new_title}} at {{new_company}} in {{start_month}}. At {{old_company}} your team cut {{metric_name}} from {{before}} to {{after}} in the first quarter on {{product}}.
>
> {{new_company}} is posting for {{open_role_count}} {{function}} roles right now, which usually means the same backlog you had in {{year}}.
>
> Worth 20 minutes to see if the same setup fits, or too early in the seat?

Why it works: the proof is the reader's own past result, which no competitor can claim, and the "too early" exit respects a new leader's first 90 days.

**Hiring signal (email, 64 words)**

> Subject: {{open_role_count}} AP roles
>
> {{first_name}}, {{company}} has {{open_role_count}} accounts payable roles open, two posted in the last {{days}} days. Teams processing {{invoice_volume_estimate}} invoices a month usually hire ahead of the backlog.
>
> {{reference_customer}} covered the same growth with one new hire instead of four by automating invoice coding.
>
> Open to comparing the cost of hiring versus automating before the roles fill?

Why it works: it reframes the signal (headcount) as a budget decision the reader is already making, and quantifies the alternative.

**Leadership change (LinkedIn connection note, under 300 characters)**

> {{first_name}}, welcome to {{company}}. New finance leaders we work with usually audit the close process in the first 60 days. Happy to share the checklist {{peer_title}}s at {{peer_company_type}} use. No pitch attached.

Why it works: it offers a useful artifact timed to the new leader's agenda, which earns the connection before the ask.

**Product usage (call opener for the rep)**

> "{{first_name}}, it's {{rep_name}} from {{product}}. I'm calling because {{user_count}} people on your team have been parsing invoices in our free tier since {{date}}, and you're about to hit the volume cap. I wanted to see whether that's an experiment or something you want to run in production, before anything breaks."

Why it works: it is genuinely useful (a limit is coming), it is honest about how you know, and it forces a clear experiment-or-production answer in the first minute.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Signal capture and dedupe | Scheduled Clay tables or warehouse jobs; dedupe on `domain + signal_type + event_month` | Weekly sample of 20 rows checked for false positives | Evergreen job posts and stale funding flood the queue |
| Account matching | Domain match, then fuzzy legal name with a confidence threshold of 0.9 [Assumption] | Below threshold goes to a review queue | Signals attached to the wrong account or a subsidiary |
| Scoring and decay | dbt model, nightly | Monthly reweight review | Weights drift silently as markets change |
| Research brief and draft | LLM prompt with the signal, evidence URL, account facts and your proof library as context; output must cite the evidence URL | Rep edits and sends; never auto-send Tier A | Hallucinated facts in line 1 destroy credibility with exactly the accounts most likely to buy |
| SLA enforcement | CRM flow that reassigns on breach and posts to the manager channel | Manager reviews breaches weekly | Reps game the status field to stop the clock |
| Outcome attribution | Nightly join of signals to meetings and opportunities within 30 days | Quarterly audit of 25 attributed opportunities | Over-crediting signals for deals that were already in motion |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| SLA adherence | Signals first-touched within SLA / Signals routed | 90%+ Tier A, 85%+ Tier B |
| Valid signal rate | Signals not disqualified as bad data / Signals routed | 75%+ |
| Reply rate by signal type | Replies / Signals actioned, by `Signal_Type__c` | 8% to 15% for top 3 types |
| Median time to first touch | Median(first activity timestamp − route timestamp) | Under 3 business hours Tier A |

**Lagging indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Signal-to-meeting rate | Meetings held within 30 days / Signals actioned, by type | 4% to 10% blended; top type 12%+ |
| Lift over holdout | Meeting rate worked / Meeting rate holdout, same 30-day window | 2x or higher |
| Signal-sourced pipeline | Sum of opportunity amount where the first qualifying signal preceded opportunity creation by 0 to 30 days | 35%+ of outbound pipeline by month 4 |
| Cost per qualified opportunity | (Rep cost + signal data cost + tooling) / Qualified opportunities | 30% to 40% below list-based baseline |
| Signal-sourced win rate | Won / Closed, signal-sourced opportunities | At or above overall outbound win rate |

**Reweighting rule (Gate C):**

```
New_base_weight_type = Max_base_weight × (Meeting_rate_type / Meeting_rate_best_type)
Max_base_weight = 0.55
Only reweight types with 40+ actioned signals in the period. [Assumption]
```

**Success criteria at day 90:** signal-to-meeting rate at least 2x the holdout, SLA adherence over 85%, and cost per qualified opportunity at least 25% below the pre-program baseline. If lift over holdout is under 1.3x, the signals are not predictive for your product; stop adding sources and revisit the ICP.

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Signal flood | Reps get 40+ signals a day and cherry-pick | Thresholds set before conversion data existed; every source turned on at once | Cap Tier A at 8 per rep per day; raise threshold until the cap holds; add sources one at a time |
| Stale signals | Reply rates fall while volume rises | Detection lag: you see the event weeks after it happened | Score on `Signal_Event_Date__c`, not detection date; drop sources with median lag over 14 days |
| Generic signal copy | "Congrats on the funding" emails with 1% reply | Template references the signal but not its consequence | Every template must name the implied problem; manager rejects drafts that only restate the event |
| Double coverage | Two reps email the same VP in one week | No account lock; separate tools routing separately | Single routing engine in CRM; 14-day lock on account, not contact |
| False attribution | Signal program claims deals already in late stage | Attribution window ignores existing open opportunities | Exclude accounts with an open opportunity created before the signal |
| Creepiness | Prospects reply "how do you know that?" | Using product data or private details without a clear, legitimate basis | Reference only public events or the prospect's own use of your product under your terms; never imply surveillance |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Tallyforge** sells AI accounts payable automation to mid-market companies with 200 to 2,000 employees. ACV is $38,000 [Assumption]. Two SDRs and three AEs. Before the program, the SDRs sequenced a static list of 4,200 accounts and booked 18 meetings per month combined.

**Setup (weeks 1 to 3).** The GTM engineer built Clay tables for hiring (AP and controller roles), funding, leadership change (new CFO or VP Finance), tech install (NetSuite, Sage Intacct and Workday Financials in job requirements), and champion job change (2,300 contacts from closed-won and active users). Product usage came from the free invoice parser via a Snowflake query. Scoring ran in dbt; routing used Salesforce flows.

**Volume (days 1 to 90).** 1,140 raw signals; 312 dropped in validation (mostly evergreen job posts); 828 scored. 214 reached Tier A, 291 Tier B, 323 Tier C. 50 Tier A and Tier B accounts were held out.

| Signal type | Actioned | Meetings | Signal-to-meeting |
|---|---|---|---|
| Champion job change | 61 | 11 | 18.0% |
| Product usage | 48 | 8 | 16.7% |
| Leadership change | 74 | 7 | 9.5% |
| Tech install (ERP) | 66 | 5 | 7.6% |
| Hiring | 112 | 6 | 5.4% |
| Funding | 94 | 3 | 3.2% |
| **Total** | **455** | **40** | **8.8%** |

Holdout meeting rate (touched after 30 days with list-style copy): 3.9%. Blended lift: 8.8 / 3.9 = 2.3x, which cleared the target but hid the real story. Funding (3.2%) converted below the holdout, so it added no lift at all, and hiring (5.4%) added 1.4x. Excluding both, the worked rate was 31 / 249 = 12.4%, a 3.2x lift.

**What went wrong.**
1. Funding was over-weighted. Newly funded companies in the ICP were buying go-to-market tools, not finance tools. Base weight cut from 0.35 to 0.10 in the month 2 reweight.
2. Hiring signals were 40% evergreen posts in the first month; the 6-month repost rule was added in week 5.
3. SLA adherence was 71% in month 1 because Tier A volume hit 14 per rep on Mondays (weekend backlog). Fixed by capping Tier A at 8 per rep per day and spilling overflow to AEs on Mondays.

**Outcome at day 90.** Meetings went from 18 to 29 per month (month 3 run rate). Qualified opportunities from signals: 24, totaling $912,000 in pipeline. Cost per qualified opportunity fell from $3,350 to $2,180. Two champion-change opportunities closed in the quarter for $81,000 combined. The team dropped funding as a standalone trigger and kept it only as a stacking signal.

## 10. Reusable template

Signal scoring matrix. Load this as a seed table in dbt or a lookup sheet in Clay. Download: [04-signal-scoring-matrix.csv](../templates/04-signal-scoring-matrix.csv)

```csv
signal_type,trigger_definition,source,evidence_required,base_weight,half_life_days,min_icp_tier,route_to,tier_a_sla_hours,tier_b_sla_hours,dedupe_window_days,primary_persona,message_angle,kill_rule
champion_job_change,"Former user or buyer starts at an ICP account in a relevant title",UserGems or Clay plus LinkedIn,"Profile URL, new title, start month",0.55,60,2,account_owner_else_round_robin,4,24,14,the champion,"Repeat the result they got last time",start date older than 180 days
product_usage,"3+ users from one domain active in free tier within 7 days",Product warehouse,"Query result with user count and first-active date",0.50,10,3,account_owner_else_round_robin,4,24,7,most active user then their manager,"Experiment or production, before you hit the cap",usage stops for 14 days
leadership_change,"New VP or C-level in the buying function, start date within 90 days",Sales Navigator or press release,"Announcement URL or profile",0.40,75,2,account_owner_else_round_robin,4,24,30,the new leader,"First-90-days audit offer",internal reshuffle of same person
tech_uninstall,"Competitor or adjacent tool missing on two consecutive scans or removed from job reqs",BuiltWith or HG Insights or job posts,"Two scan dates",0.40,45,2,account_owner_else_round_robin,4,24,30,system owner,"What replaced it and what broke",tool reappears on next scan
regulatory_event,"Rule with compliance date that maps to the product",Regulator bulletin,"Rule citation and effective date",0.35,120,2,account_owner_else_round_robin,8,48,60,compliance or function head,"Days until deadline and what must be true by then",effective date passed or rule withdrawn
funding,"Priced round Series A or later",Crunchbase or PitchBook or press wire,"Press release URL",0.35,30,2,account_owner_else_round_robin,8,48,30,function head,"What the new plan implies for the function",round under ICP threshold
hiring,"2+ open roles in the served function posted within 30 days",Careers page or job boards via Clay,"Live job URLs",0.30,45,2,account_owner_else_round_robin,8,48,30,hiring manager,"Cost of hiring versus automating",same title reposted monthly for 6+ months
tech_install,"New complementary system adopted",Job post requirements or BuiltWith,"Job URL or scan date",0.30,60,2,account_owner_else_round_robin,8,48,30,system owner,"Integration timing during rollout",install older than 12 months
intent,"Surge on 2+ category topics",Bombora or G2 Buyer Intent,"Vendor report with topics",0.20,14,1,tier_c_nurture_unless_stacked,24,72,14,function head,"Category education, no hard ask",single topic only
```

## Related playbooks

- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): signals only work on top of a defined ICP tier.
- [05 · Competitive displacement campaigns](05-competitive-displacement.md): tech uninstall and renewal timing are displacement signals.
- [09 · PLG plus SLG](09-plg-plus-slg.md): product usage signals and product-qualified accounts.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): where signal-sourced pipeline leaks.
- [12 · AI-powered prospect research](12-ai-powered-prospect-research.md): the research brief in step 6.
- [14 · GTM experimentation](14-gtm-experimentation.md): designing the holdout and reweighting tests.
