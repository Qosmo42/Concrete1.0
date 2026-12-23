# 11 · Sales funnel diagnostics

> Find the one stage, segment or source that is actually costing you bookings, using cohort math instead of snapshot dashboards, and fix that before you hire, buy tools or retrain anyone.

| | |
|---|---|
| **Owner** | Head of RevOps (analysis), CRO (decisions), front-line managers (fixes) |
| **Time to first signal** | 2 weeks to stand up the cohort query; first trustworthy read once one cohort passes its 80th-percentile cycle length |
| **Best fit stage** | $2M to $50M ARR, 5+ quota-carrying reps, at least 2 quarters of clean stage history |
| **Primary metric** | Pipeline velocity per segment (dollars of expected bookings per day) |

## 1. The business problem

Most revenue teams discover a funnel problem as a bookings miss, one or two quarters after the cause. By then the board deck says "pipeline was up 40%," the forecast was missed anyway, and marketing, sales and product each have a different story.

The root issue is measurement. The standard CRM funnel report is a snapshot: it counts opportunities currently in each stage and divides adjacent stages. That number mixes opps created last week with opps created nine months ago, and it moves whenever reps update stages in bulk before a forecast call. It cannot tell you whether the opps you created in Q3 convert worse than the ones you created in Q1. A diagnostic system has to answer four questions with numbers, every week:

1. **Volume:** are we creating enough qualified pipeline, in dollars, for the bookings target?
2. **Conversion:** for opps created in the same period, what share move from each stage to the next?
3. **Velocity:** how long does each stage take, and which opps are stuck?
4. **Mix:** which segment, source or rep is driving a change in 1 to 3?

Everything else in this playbook exists to answer those four reliably.

## 2. When to use this (and when not to)

**Use it when:**

- Bookings missed plan while created pipeline hit plan. That gap is a conversion or slippage problem, and this playbook localizes it.
- You are about to make a capacity decision (hire 4 AEs, add an SDR pod) and need to know whether the constraint is top of funnel or mid funnel.
- A new source (intent data, partner channel, PLG hand-raisers) is ramping and you need to know whether its opps behave like the rest.
- Win rate is drifting and nobody agrees why.

**Do not use it when:**

- You have fewer than about 40 opps per cohort per segment. Stage conversion on 15 opps swings 20 points on noise. Below that volume, do deal-level reviews (read every lost deal) instead of rates. Founder-led teams belong in [08-founder-led-to-repeatable-sales.md](08-founder-led-to-repeatable-sales.md).
- Stage definitions are not enforced. If S2 means something different to each rep, conversion between S2 and S3 measures rep habits, not buyer behavior. Fix definitions first (step 1 below), then wait one full cycle.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| `Opportunity.Id`, `CreatedDate`, `S1_Entered_Date__c` | CRM (Salesforce, HubSpot) | Daily sync | RevOps |
| Stage history: stage, entered date, exited date | Salesforce `OpportunityHistory` or field history on `StageName`; HubSpot deal stage history | Daily | RevOps |
| `Amount` (ACV, not TCV) and amount history | CRM | Daily | RevOps |
| `Segment__c` (SMB / MM / ENT by employee count or ARR band) | CRM, derived from enrichment | On create, locked after S2 | RevOps |
| `LeadSource` / `Opp_Source__c` (Inbound, SDR, AE, Partner, PLG) | CRM, first-touch on opp, locked at create | On create | Marketing Ops |
| `IsClosed`, `IsWon`, `CloseDate`, `Closed_Lost_Reason__c` (picklist) | CRM | Daily | Sales managers enforce |
| Stage exit criteria checkboxes (e.g. `Economic_Buyer_Identified__c`) | CRM | Real time | AEs, audited by managers |
| Activity data: meetings held, multi-thread count | Gong, Outreach, Salesloft, or calendar sync | Daily | RevOps |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| System of record | Salesforce, HubSpot | Required. Turn on field history tracking for Stage and Amount before anything else; it is not retroactive. |
| Warehouse | Snowflake, BigQuery, Postgres | Buy. Run cohort math here, not in CRM reports, which cannot do "reached stage k ever" logic cleanly. |
| Ingestion | Fivetran, Airbyte, native connectors | Buy. Cheap relative to analyst time. |
| Modeling | dbt | Build. The stage history model is about 200 lines and is your source of truth. |
| BI | Looker, Hex, Mode, Sigma, Metabase | Either. One dashboard, four tiles (volume, conversion, velocity, aging). |
| Deal inspection | Gong, Clari, or manual review | Buy if you have 15+ reps; otherwise a manager reading notes is fine. |

## 4. Execution workflow

**Step 1. Write stage definitions as exit criteria, not activities.** Owner: CRO with RevOps. SLA: 1 week, then frozen for 2 quarters.

A stage is defined by what must be true to leave it, verified by a buyer action. Activities ("demo done") are not criteria.

| Stage | Exit criteria (all required) | Verified by |
|---|---|---|
| S1 Discovery | Pain stated in buyer's words; current workaround and its cost known; next meeting booked | Call recording or notes field |
| S2 Qualified | Budget owner named; buying process and timeline stated by buyer; a second stakeholder engaged | `Economic_Buyer__c` populated, 2+ contacts with roles |
| S3 Solution | Buyer agreed success criteria in writing; technical validation plan or pilot scope agreed | Mutual action plan link |
| S4 Proposal | Pricing presented to economic buyer; procurement and security path mapped | Proposal sent date, EB attended |
| S5 Negotiation | Verbal selection; redlines or order form in legal | Redline date |

Decision gate: if more than 15% of opps in a spot audit of 30 fail their stage's exit criteria [Assumption], stop here. Cohort analysis on dirty stages produces confident wrong answers.

**Step 2. Build the stage history model.** Owner: RevOps analyst. SLA: 2 weeks.

Load opportunity and stage history into the warehouse. Apply one rule: an opp has *reached* stage k if it ever entered any stage at or above k. Skipped stages count as reached; regressions do not un-reach. Without this rule, an opp that jumps S2 to S4 looks like an S3 loss. The [template](../templates/11-funnel-diagnostic.sql) implements it.

**Step 3. Compute cohort conversion, not snapshot conversion.** Owner: RevOps. SLA: weekly refresh, Monday 6 a.m.

Group opps by the quarter (or month, if volume allows) they entered S1. For each cohort, count how many reached each stage. Conversion S2 to S3 for the Q3 cohort = opps in Q3 cohort that reached S3 / opps in Q3 cohort that reached S2.

Only compare cohorts at the same age. A Q3 cohort read at 45 days must be compared with Q1 read at 45 days, not Q1 fully closed. Keep two views: an "age-matched early read" (all cohorts at day 45) for speed, and a "mature read" (cohorts older than your 80th-percentile won cycle) for truth.

Snapshot conversion (the CRM funnel report) answers "how much is in each stage today" and nothing else. Mature cohorts are true but slow. Age-matched cohorts are fast but only resolve early stages. Use the last two together.

**Step 4. Compute velocity and find the lever.** Owner: RevOps. SLA: weekly.

`Pipeline velocity ($/day) = Qualified opps × Win rate × Average won ACV / Average won cycle days`

Worked through: 140 opps × 22% × $42,000 / 96 days = **$13,475 per day**, or about $1.23M per 91-day quarter [Assumption on all inputs].

Each multiplicative lever improved 10% raises velocity 10%. Cutting cycle days by 10% raises it 11.1% (1 / 0.9). The value of the formula is not the total; it is which lever moved quarter over quarter, by segment.

Coverage check against target: `Pipeline needed = Quota / Win rate / (1 - Slippage rate)`. For a $1.2M quarter at 22% win rate and 15% slippage [Assumption]: $1.2M / 0.22 / 0.85 = **$6.42M** of qualified pipeline at quarter start. If you have $4.5M, no amount of conversion work closes the gap this quarter; that is a volume problem.

**Step 5. Run the leak decision tree.** Owner: RevOps presents, CRO decides. SLA: weekly review (step 7).

```
Bookings below plan?
├─ Qualified pipeline created < coverage target?
│   ├─ Yes, all sources down ........ VOLUME: top of funnel. See 04 and 03.
│   └─ Yes, one source down .......... SOURCE: that channel's capacity or targeting.
└─ Pipeline on target, bookings low?
    ├─ S1→S2 down (age-matched) ...... QUALIFICATION: lead quality or ICP drift. See 02.
    ├─ S2→S3 down .................... DISCOVERY/VALUE: weak pain, single-threaded. See 07.
    ├─ S3→S4 down .................... VALIDATION: pilot design, technical fit, competitor. See 05.
    ├─ S4→Won down ................... COMMERCIAL: pricing, procurement, EB access. See 06.
    ├─ Conversion flat, cycle up ..... VELOCITY: stage aging; find the stuck stage.
    └─ Conversion flat, ACV down ..... MIX or DISCOUNTING: check segment mix, discount %.
```

Decision gate: a leak is "confirmed" only if it shows in the age-matched cohort, exceeds 8 points vs the trailing 3-cohort average [Assumption], and survives a segment cut (step 6). Otherwise log it and watch.

**Step 6. Cut by segment, source and rep.** Owner: RevOps. SLA: same day as step 5.

Aggregate conversion hides mix shifts (Simpson's paradox in practice). If ENT converts at 15% and MM at 30%, a quarter with more ENT opps shows a falling blended win rate even if both segments improved. Always cut every confirmed leak by:

- **Segment** (SMB / MM / ENT)
- **Source** (Inbound / SDR / AE-sourced / Partner / PLG)
- **Rep or team**, with a minimum of 15 opps per rep before showing a rate
- **Competitor present** (`Primary_Competitor__c`)

The cut that concentrates the leak is the diagnosis. If S2 to S3 dropped 11 points overall and 25 points for one source, it is a source problem, not a sales skills problem.

**Step 7. Weekly diagnostic review.** Owner: CRO chairs, RevOps runs. SLA: 30 minutes, Tuesdays.

Fixed agenda:

1. (5 min) Velocity by segment vs last 4 weeks. Which lever moved?
2. (10 min) Age-matched cohort conversion. Any stage beyond the 8-point threshold?
3. (5 min) Stage aging: count and dollar value over SLA by stage. Managers own clearing these by Friday (re-date, re-stage or close-lost).
4. (10 min) One confirmed leak, its segment cut, one owner, one fix, one date to re-read.

Output: a single row in the diagnostic log (template, section 10). No more than one new fix per week; overlapping fixes make attribution impossible.

**Step 8. Fix and re-measure.** Owner: named in the log. SLA: fix shipped within 2 weeks; re-read at the next age-matched point for the cohort that got the fix.

## 5. Example messaging

These are internal messages. Diagnostics fail when findings are delivered as blame.

**Message 1: Weekly finding to sales leadership (Slack or email)**

> Subject: Funnel read, week of {{week_start}}
>
> Velocity is {{velocity_per_day}}/day, {{velocity_delta}} vs 4-week avg. The lever that moved is {{lever}}.
> Confirmed leak: {{stage_from}}→{{stage_to}} for the {{cohort}} cohort is {{conv_now}} vs {{conv_baseline}} age-matched. It concentrates in {{segment_or_source}} ({{conv_cut}}). Everywhere else is flat.
> Proposed fix: {{fix}}, owner {{owner}}, re-read on {{reread_date}}.
> Not a rep-skill issue based on the cut. Happy to walk anyone through the query.

*Why it works:* one number, one lever, one cut, one owner. The last line pre-empts defensiveness by stating what the data rules out.

**Message 2: Stage-aging nudge to an AE (automated, from the manager)**

> {{ae_first_name}}, {{opp_count}} of your opps are past stage SLA, {{dollar_value}} total. Oldest: {{opp_name}}, {{days_in_stage}} days in {{stage}} (SLA {{sla_days}}). By Friday, for each: advance with the exit criteria filled, re-date with the buyer's stated reason, or close-lost. No judgment on which.

*Why it works:* gives three acceptable actions, so the rep cleans data instead of sandbagging it.

**Message 3: Exec note to the CEO and board prep**

> Created pipeline is up {{pipe_growth}} but the {{cohort}} cohort converts at {{s1_to_won_now}} to won vs {{s1_to_won_base}} for {{base_cohort}} at the same age. Net effect on next quarter's bookings: {{bookings_impact}}. Cause is concentrated in {{segment_or_source}}. We changed {{fix}} on {{fix_date}} and will know if it worked by {{reread_date}}. I'd present pipeline as qualified-dollars-weighted-by-cohort-conversion rather than raw created pipeline.

*Why it works:* converts a funnel stat into a bookings number the board cares about and proposes a better metric before someone asks.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Stage history extraction | Fivetran or Airbyte into warehouse; dbt model with tests (no stage regressions counted as new entries, no NULL `S1_Entered_Date__c`) | RevOps reviews dbt test failures daily | Silent schema changes break history; wrong numbers presented confidently |
| Weekly cohort and velocity refresh | Scheduled dbt run plus BI dashboard | RevOps sanity-checks totals against CRM before Tuesday | Stale or partial sync shown as a real drop |
| Leak detection | SQL rule: flag stage-cohort cells > 8 pts below trailing 3-cohort mean with n ≥ 40 | RevOps confirms segment cut before it reaches the CRO | Alert fatigue; teams chase noise |
| Stage-aging alerts | n8n or Zapier job posting over-SLA opps to each manager's Slack channel Monday | Manager decides advance, re-date or close | Reps learn to bulk-update dates to clear alerts |
| Exit-criteria enforcement | CRM validation rule: cannot move to S3 unless `Success_Criteria_Agreed__c = TRUE` | Manager audit of 10 random opps/month | Reps tick boxes without substance; audit catches it |

## 7. Metrics and success criteria

| Indicator | Type | Formula | Target range |
|---|---|---|---|
| Pipeline velocity | Lagging | Opps × Win rate × Avg won ACV / Avg won cycle days | Up 10 to 20% YoY per segment [Assumption] |
| Coverage at quarter start | Leading | Qualified pipeline due this quarter / Quarter quota | 3.0x to 4.0x for MM, 4x+ for ENT [Assumption] |
| Age-matched S1→S2 | Leading | Cohort opps reaching S2 by day 30 / cohort opps at S1 | 60 to 75% [Assumption] |
| Mature S1→Won | Lagging | Cohort won / cohort S1 (cohort older than P80 cycle) | 15 to 25% MM [Assumption] |
| % open pipeline over stage SLA | Leading | Open opps past SLA / open opps | Under 20% [Assumption] |
| Slippage rate | Lagging | Opps with close date pushed out of quarter / opps forecast to close that quarter | Under 25% [Assumption] |
| Stage definition compliance | Leading | Audited opps meeting exit criteria / audited opps | Above 85% [Assumption] |
| Time from leak detected to fix shipped | Process | Fix date - detection date | Under 14 days [Assumption] |

Success for the program itself: within two quarters, the forecast miss attributable to "surprise" conversion drops (track forecast error = |forecast - actual| / actual; target under 10% [Assumption]), and every capacity decision references a velocity lever.

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Snapshot conversion used for decisions | "S2→S3 is 64%" every week regardless of what changed | CRM report divides current stage counts | Replace with cohort query; delete the snapshot tile |
| Immature cohort compared to mature | Latest quarter looks like a disaster in late stages | Late-stage opps have not had time to close | Age-match, or only compare cohorts past P80 cycle |
| Stage definitions drift | Conversion shifts the week a new manager joins | Each manager coaches different criteria | Validation rules plus monthly 10-opp audit per manager |
| Mix shift read as performance change | Blended win rate drops while every segment is flat or up | More ENT or more of a low-converting source in the mix | Always present segment cuts next to the blended number |
| Small-n panic | A rep's S3→S4 drops from 60% to 30% on 10 opps | Variance | Hide rates below n=15 per cell; show counts instead |
| Too many simultaneous fixes | Conversion recovers and three teams claim credit | No attribution discipline | One fix per leak per cycle, logged with a re-read date |
| Gamed aging alerts | Over-SLA count falls but cycle time does not | Reps re-date opps to clear alerts | Track count of close-date pushes per opp; flag 3+ |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Company:** Tallyfield, a vertical SaaS for specialty contractor finance. $11M ARR, 9 AEs, 4 SDRs, mid-market focus, average won ACV about $42,000 [Assumption].

**Situation:** Q3 created pipeline was up 44% over Q1 (260 S1 opps vs 180). The CFO expected bookings to follow. Bookings were flat, and the Q4 forecast was soft. The CRO's snapshot dashboard showed "Solution stage conversion down," and the first response was a six-week demo certification program for all AEs.

**Diagnosis.** RevOps built the cohort model in two weeks. Mature cohort reads (each cohort at 180 days old):

| Cohort | S1 | S2 | S3 | S4 | S5 | Won | S1→S2 | S2→S3 | S3→S4 | S4→S5 | S5→Won | S1→Won |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Q1 | 180 | 117 | 76 | 49 | 36 | 30 | 65.0% | 65.0% | 64.5% | 73.5% | 83.3% | 16.7% |
| Q3 | 260 | 182 | 98 | 52 | 38 | 31 | 70.0% | 53.8% | 53.1% | 73.1% | 81.6% | 11.9% |

Two stages dropped by more than the 8-point threshold: S2→S3 (11.2 points) and S3→S4 (11.4 points). Late stages were flat. The source cut located it: Q3 included a new SDR campaign triggered by third-party intent data.

| Q3 cohort, by source | Reached S2 | Reached S3 | S2→S3 |
|---|---|---|---|
| SDR, intent-data campaign | 80 | 33 | 41.3% |
| All other sources | 102 | 65 | 63.7% |

All other sources converted at the Q1 rate. AE demo skill was not the problem. The intent-sourced opps were passing S2 on "interest in a demo" without a named budget owner, because SDRs were paid on S1 meetings held and S2 acceptance was loosely checked.

Velocity told the same story. Q1: 180 × 16.7% × $42,000 / 96 days ≈ $13,125 per day (30 wins × $42,000 / 96). Q3: 260 × 11.9% × $41,000 / 104 days ≈ $12,220 per day (31 wins × $41,000 / 104) [Assumption on ACV and cycle]. More pipeline, less velocity.

**Fix.** (1) S2 exit criteria enforced by validation rule: `Economic_Buyer__c` populated and a second contact with a role. (2) SDR comp moved from "S1 meeting held" to "S2 accepted by AE within 2 business days." (3) Intent signal kept, but only as a prioritization input combined with a first-party signal (see [04-signal-based-outbound.md](04-signal-based-outbound.md)).

**Outcome.** Q4 cohort at maturity: 210 S1, 147 S2, 93 S3, 61 S4, 45 S5, 37 won. S2→S3 recovered to 63.3%, S1→Won to 17.6%. Fewer opps, more wins: 37 vs 31.

**What went wrong.**

- Six weeks and roughly 50 AE-hours [Assumption] went into demo certification that addressed a non-problem, because the first decision was made on a snapshot report.
- SDR-sourced S1 volume fell 30% after the comp change. Two SDRs missed quota for a quarter and one left. The CRO should have set a transition quarter with a blended comp plan.
- The board saw "created pipeline down 19%" in Q4 before they saw improved conversion. The CRO had not yet changed the board metric to conversion-weighted pipeline, and spent a meeting defending a number that was actually good news.

## 10. Reusable template

Two assets. The SQL (cohort conversion, stage aging, velocity inputs) is saved as [../templates/11-funnel-diagnostic.sql](../templates/11-funnel-diagnostic.sql). It is tested on PostgreSQL; swap the date-difference line for `DATEDIFF` (Snowflake) or `DATE_DIFF` (BigQuery). The core of the cohort logic:

```sql
-- "reached stage k" = ever entered any stage >= k (skips count, regressions don't un-reach)
SUM(CASE WHEN max_stage_reached >= 3 OR is_won THEN 1 ELSE 0 END) AS s3_reached,
ROUND(1.0 * s3_reached / NULLIF(s2_reached, 0), 3)                 AS conv_s2_s3
```

Weekly diagnostic log (paste into a sheet or Notion database):

```csv
week_start,segment,velocity_per_day,velocity_vs_4wk,lever_moved,stage_flagged,cohort,conv_now,conv_baseline,n_cohort,cut_that_concentrates,hypothesis,fix,owner,fix_ship_date,reread_date,result
2026-10-06,MM,12220,-7%,win_rate,S2->S3,2026Q3,0.538,0.650,182,"source=SDR intent campaign (0.413)","S2 passed without EB","S2 validation rule + SDR comp on S2 accepted",RevOps+SDR Mgr,2026-10-17,2027-01-15,
```

## Related playbooks

- [02-icp-development-and-segmentation.md](02-icp-development-and-segmentation.md): when S1→S2 leaks, the ICP is usually the cause.
- [04-signal-based-outbound.md](04-signal-based-outbound.md): source-level conversion is how you grade signals.
- [07-multi-threading-decision-makers.md](07-multi-threading-decision-makers.md): the standard fix for S2→S3 leaks.
- [08-founder-led-to-repeatable-sales.md](08-founder-led-to-repeatable-sales.md): before you have the volume for cohort math.
- [14-gtm-experimentation.md](14-gtm-experimentation.md): test the fix instead of assuming it worked.
