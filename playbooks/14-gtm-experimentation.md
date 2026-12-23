# 14 · GTM experimentation

> Treat every outbound, pricing and channel change as a pre-registered test with the account as the unit, a sample size computed before launch and a guardrail that can stop it, so the team learns what actually creates pipeline instead of what the loudest rep believes.

| | |
|---|---|
| **Owner** | Head of RevOps or GTM engineering (design and analysis), SDR/AE managers (execution), CRO (ship decisions) |
| **Time to first signal** | 6 to 12 weeks for a properly powered outbound test, including the reply window |
| **Best fit stage** | Teams sequencing 1,000+ new accounts per quarter; below that, run qualitative tests and deal reviews |
| **Primary metric** | Account-level positive reply rate for messaging tests; qualified pipeline per account for program-level tests |

## 1. The business problem

GTM teams change things constantly: new openers, new sequences, new signals, new pricing pages, new SDR comp. Almost none of those changes are tested in a way that can distinguish a real effect from noise. The usual pattern:

- A rep tries a subject line on 80 contacts, gets 6 replies instead of 3, and the team adopts it. That is noise.
- Variants are split by contact, so the VP at an account gets A and the Director gets B. They forward each other the emails; both arms are contaminated.
- The test is checked daily and stopped the first day it looks significant, which inflates false positives several times over (step 7).
- A "winner" ships, works for a month, then fades. No holdout, so nobody can say whether it worked.

Bad tests produce confident wrong beliefs. A CRO who funds a signal vendor because "intent-triggered sequences doubled replies" on 150 contacts is making a six-figure decision on a coin flip.

## 2. When to use this (and when not to)

**Use it when:**

- You can put at least several hundred accounts into each arm within a reasonable time (step 4 shows the math).
- The decision is expensive or durable: a messaging framework for the whole team, a new data vendor, a sequence cadence, a pricing page, SDR comp.
- You want to measure the incremental value of a whole program (is outbound to Tier 3 accounts creating pipeline that would not have come anyway?).

**Do not use it when:**

- Volume is too low to detect any realistic effect. If you sequence 200 accounts a month, you cannot detect a 2-point change in reply rate in under a year. Use qualitative methods: read every reply, run 10 customer interviews, review lost deals.
- The outcome is a single enterprise deal. You cannot A/B test a 9-month, $400K sale. Use structured deal reviews and win/loss analysis.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| `Account.Id`, parent account, domain | CRM | Daily | RevOps |
| Experiment assignment (`Experiment_ID__c`, `Experiment_Arm__c`, assignment timestamp) | Written to CRM Account by the assignment job | At assignment, then locked | RevOps |
| Sequence enrollment, step sent, sent timestamp | Outreach, Salesloft, Apollo, HubSpot sequences | Daily | SDR Ops |
| Replies with classification (positive, neutral, negative, unsubscribe, out of office) | Sequencing tool plus a reply classifier or manual tagging | Daily | SDR Ops |
| Meetings booked and held | Calendar sync, CRM `Event` or meeting object | Daily | SDR Ops |
| Opps created, stage, amount | CRM `Opportunity` linked to Account | Daily | RevOps |
| Deliverability: bounces, spam complaints, domain reputation | Sending platform, mailbox provider postmaster tools | Daily | RevOps |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Assignment | SQL or Python in the warehouse, written back to CRM via reverse ETL (Hightouch, Census) or n8n | Build. Deterministic hashing is 10 lines; you need to own it. |
| Execution | Outreach, Salesloft, Apollo, HubSpot | Existing. Create one sequence per arm with identical cadence except the variable under test. |
| Analysis | Warehouse SQL plus Python or a notebook (Hex, Jupyter) | Build. A two-proportion test with confidence intervals is enough for most GTM tests. |
| Experiment log | The CSV template in section 10, or a Notion or Airtable table | Build. The log is the institutional memory. |

## 4. Execution workflow

**Step 1. Write the hypothesis in a fixed format.** Owner: whoever proposes the test. SLA: before any build work.

> If we **{change}** for **{eligible segment}**, then **{primary metric}** will move from **{baseline}** to **{target}**, because **{mechanism}**. We will run **{n} accounts per arm**, randomized by **account**, until **{end date}**, and we will not ship if **{guardrail}** breaches **{threshold}**.

"Because it's shorter" is not a mechanism; "because a verified job-post reference makes the email credibly about a current priority" is, and it tells you what to test next. Change one variable per test, or a win teaches nothing reusable.

**Step 2. Choose the unit of randomization: the account.** Owner: RevOps. SLA: part of design review.

In B2B outbound, randomize accounts, not contacts. Reasons:

- **Contamination.** Contacts at the same account talk, forward emails and sit in the same meetings. If they receive different variants, the comparison is blurred.
- **The outcome is account-level.** Pipeline is created at the account. Three replies from one account are one opportunity.
- **Correlated responses.** Replies within an account are not independent (a company in a hiring freeze ignores everyone). Treating contacts as independent understates variance and produces false positives.

Assign deterministically: `arm = hash(account_id || experiment_salt) mod 100`, with 0 to 49 control and 50 to 99 treatment. Merge parent and child accounts first so one company cannot land in both arms. Write the arm to the CRM and lock it.

If you must analyze at the contact level (for example, contact reply rate), inflate the sample size by the design effect:

`Design effect = 1 + (m - 1) × ICC`

where m is contacts per account and ICC is the intra-account correlation of replies. With m = 3 and ICC = 0.15 [Assumption], the design effect is 1.3, so you need 30% more contacts than a naive calculation says. Estimate ICC from past sequences; if you cannot, analyze at the account level and skip the problem.

**Step 3. Pick one primary metric and the guardrails.** Owner: RevOps with the sales manager. SLA: design review.

| Metric role | Example | Why |
|---|---|---|
| Primary | Account-level positive reply within 21 days of first touch | Frequent enough to power a test in weeks; close to pipeline |
| Secondary | Meetings held within 45 days; S2 opps within 90 days | Closer to revenue but too rare to power on their own |
| Guardrail | Unsubscribe rate, spam complaint rate, bounce rate, meeting-to-S2 conversion | A variant that raises replies by annoying people or booking bad meetings is a loss |

Define "positive reply" precisely (interest, a referral, a request for information; "try in Q3" is neutral) and classify blind to arm.

Guardrail thresholds [Assumption; set your own]: unsubscribe rate no more than 0.5 points above control; spam complaints under 0.1% of delivered emails (check your mailbox providers' current sender guidelines); meeting-to-S2 conversion no more than 10 points below control.

**Step 4. Compute sample size and minimum detectable effect before launch.** Owner: RevOps. SLA: design review; no test launches without this number in the log.

For two proportions, a two-sided test at α = 0.05 with 80% power:

`n per arm = [z(1-α/2) × √(2 p̄ (1 - p̄)) + z(1-β) × √(p1(1-p1) + p2(1-p2))]² / (p2 - p1)²`

where p̄ = (p1 + p2) / 2, z(0.975) = 1.960 and z(0.80) = 0.842.

**Worked power calculation.** Baseline account-level positive reply rate p1 = 8% [Assumption]. Target p2 = 11% (3 points absolute, 37.5% relative).

- p̄ = 0.095; √(2 × 0.095 × 0.905) = 0.4147
- √(0.08 × 0.92 + 0.11 × 0.89) = √(0.0736 + 0.0979) = 0.4141
- Numerator: (1.960 × 0.4147 + 0.842 × 0.4141)² = (0.8128 + 0.3487)² = 1.3490
- Denominator: 0.03² = 0.0009
- **n ≈ 1,499 accounts per arm, about 3,000 total.**

What that means for other metrics at the same settings [computed with the same formula]:

| Metric | Baseline → target | n per arm |
|---|---|---|
| Account positive reply | 8% → 11% | 1,499 |
| Account meeting held | 3% → 4.5% | 2,518 |
| Contact reply (naive) | 4% → 6% | 1,863 contacts |
| Contact reply, design effect 1.3, 3 contacts per account | 4% → 6% | 2,422 contacts (808 accounts) |

Flip it around when capacity is fixed. With 600 accounts per arm, the smallest effect you can reliably detect (80% power) on an 8% baseline is about 13%, nearly a 5-point lift. On a 3% meeting rate it is about 6.4%: you would have to more than double meetings to see it. That is why meeting rate is a secondary metric, not the primary one, for almost every outbound test.

Duration: `weeks = total accounts needed / accounts sequenced per week + reply window`. At 375 new accounts per week, 3,000 accounts take 8 weeks, plus a 3-week reply window: 11 weeks.

Decision gate: if the required duration exceeds one quarter, either test a bigger change (larger expected effect), widen eligibility, or do not run the test.

```python
from math import sqrt, ceil
from statistics import NormalDist

def n_per_arm(p1, p2, alpha=0.05, power=0.80):
    za, zb = NormalDist().inv_cdf(1 - alpha / 2), NormalDist().inv_cdf(power)
    pbar = (p1 + p2) / 2
    num = (za * sqrt(2 * pbar * (1 - pbar)) + zb * sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2
    return num / (p2 - p1) ** 2

print(ceil(n_per_arm(0.08, 0.11)))  # 1499 (round sample sizes up)
```

**Step 5. Set holdouts for program-level questions.** Owner: RevOps, approved by CRO. SLA: set at the start of each quarter.

A/B tests compare two treatments. They cannot tell you whether outbound to a segment creates pipeline at all. For that, keep a random 10% of eligible accounts [Assumption] in a no-outbound holdout (marketing and inbound continue as normal).

`Incremental pipeline per account = (S2 pipeline per treated account) - (S2 pipeline per holdout account)`

`Incremental ROI = (Incremental pipeline × win rate × gross margin) / program cost`

Holdouts are small, so read them over two or more quarters, not weekly. Keep a global holdout after a winning variant ships, so you can detect decay.

**Step 6. Launch with an experiment log entry and a pre-registered analysis.** Owner: RevOps. SLA: entry complete before the first email sends.

The log entry (section 10) records hypothesis, unit, arms, primary metric definition, baseline, MDE, n, end date, number of planned looks, stopping rule, guardrails, exclusion rules and pre-specified segments for any sub-analysis. Anything not written down before launch is exploratory and cannot be the basis for a ship decision.

**Step 7. Do not peek, or peek on purpose.** Owner: RevOps enforces. SLA: entire test.

Checking a fixed-horizon test repeatedly and stopping the first time p < 0.05 inflates false positives. A quick simulation of A/A tests (no true difference; 3,000 accounts, 8% baseline, 4,000 runs) gave about a 5% false positive rate with one look, about 14% with five evenly spaced looks, and about 20% with ten.

Options, in order of preference for most GTM teams:

1. **Fixed horizon, no efficacy peeking.** Monitor guardrails weekly for harm only. Analyze once at the planned end.
2. **Group sequential design** when stopping early has real value (an expensive treatment, or a likely harm). Pre-plan the number of looks and use a stricter boundary at each. With five equally spaced looks, a Pocock-style boundary of |z| > 2.413 at each look (nominal p ≈ 0.016) kept the false positive rate near 5% in the same simulation. O'Brien-Fleming boundaries are stricter early and close to 1.96 at the end, which is usually better when you mainly want a safety valve.
3. **Always-valid sequential methods** (for example, mixture sequential probability ratio tests) if you truly need a live dashboard. Use a vetted library; do not hand-roll.

**Step 8. Analyze, decide and log.** Owner: RevOps presents, CRO decides. SLA: within 5 business days of the end date.

Report: rates by arm, absolute difference, 95% confidence interval, p-value, guardrails, and pre-registered segment cuts only. Decision rules:

- **Ship** if the primary metric is significant in the expected direction and no guardrail breaches.
- **Iterate** if the direction is right but not significant and the confidence interval excludes a meaningful harm; design a bigger change.
- **Kill** if the effect is null or negative, or a guardrail breaches.

**Step 9. Scale the winner carefully.** Owner: SDR or AE managers. SLA: rollout over 2 to 4 weeks.

- Ramp to 25% of eligible accounts, then 100%, while keeping the global holdout.
- Plan on a smaller effect than you measured. A winning test's observed lift is biased upward (the winner's curse), and novelty fades. Budget and forecast with roughly half to two-thirds of the observed lift [Assumption] until the post-rollout check confirms more.
- Re-measure at 6 to 8 weeks against the holdout. If the lift is gone, find out why before testing the next idea.

## 5. Example messaging

**Treatment email in a signal test (under 90 words)**

> Subject: {{team_name}} hiring
>
> {{first_name}}, {{company}} posted a {{role_title}} role on {{post_date}} that mentions {{keyword_from_post}}. That usually means {{inferred_project}} is starting and {{specific_risk}} is close behind.
>
> We help {{peer_type}} {{outcome_with_number}} during that phase.
>
> Worth a 20-minute look before the hire starts? If {{team_name}} is someone else's, a pointer helps.

*Why it works:* the only change from control is the opener, so a win is attributable to the signal reference.

**Control email in the same test (under 90 words)**

> Subject: {{pain_short_name}}
>
> {{first_name}}, most {{persona_plural}} at {{segment_descriptor}} companies tell us {{pain_statement}}, usually because {{mechanism}}.
>
> We help {{peer_type}} {{outcome_with_number}}.
>
> Worth a 20-minute look? If this sits with someone else on {{team_name}}, a pointer helps.

*Why it works:* identical structure, length, offer and CTA to the treatment, so the comparison is clean.

**Internal note: Pre-registration announcement to the sales team (Slack)**

> Starting {{start_date}}: test {{experiment_id}}, {{one_line_hypothesis}}. Your sequence is set by `Experiment_Arm__c`. Please do not move accounts or edit the opener. We read results once, on {{end_date}}; weekly checks are for unsubscribes and complaints only. Questions to {{owner}}.

*Why it works:* prevents the most common sources of contamination (reps "helping" by switching variants) and sets expectations that there will be no early verdict.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Account assignment | Deterministic hash in warehouse, reverse ETL to CRM, field locked | RevOps checks balance across arms (segment, size, region) before launch | Duplicate accounts in both arms; unbalanced arms |
| Sequence enrollment by arm | Sequencing tool rule keyed on `Experiment_Arm__c` | Manager spot-checks 20 accounts in week 1 | Wrong sequence for a whole arm |
| Reply classification | Rules plus LLM classifier, blind to arm | Human audit of 10% of replies weekly | Classifier bias inflates one arm's positives |
| Guardrail monitoring | Daily job comparing unsubscribes, complaints, bounces by arm; Slack alert on breach | RevOps decides whether to stop for harm | Auto-stopping on noise; or missing a real deliverability problem |
| Results analysis | Scheduled notebook computes rates, CI, p-value at the planned end date only | RevOps reviews before CRO decision | Dashboard that shows live p-values encourages peeking |

## 7. Metrics and success criteria

For individual tests, the metrics are defined in steps 3 and 4. For the experimentation program itself:

| Indicator | Type | Formula | Target range |
|---|---|---|---|
| Tests launched with a pre-computed n | Process | Tests with n and MDE logged before launch / tests launched | 100% |
| Tests reaching planned n | Process | Tests completed at planned n / tests launched | 80%+ [Assumption] |
| Win rate of tests | Program health | Tests shipped / tests completed | 15 to 35% [Assumption]; much higher suggests weak bars or peeking |
| Post-rollout retention of lift | Lagging | Lift vs holdout at 8 weeks / lift measured in test | Above 50% [Assumption] |
| Incremental pipeline per outbound account | Lagging | S2 pipeline per treated account - S2 pipeline per holdout account | Positive and above program cost / (win rate × margin) [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Underpowered tests | Most tests "inconclusive"; team stops believing in testing | No sample size calculation; effects too small for volume | Compute n first; test bigger changes; pool capacity across teams |
| Contact-level randomization | Results look significant but do not replicate | Contamination and correlated replies | Randomize accounts; merge parent/child before assignment |
| Peeking | Early "winners" that fade after rollout | Daily checks with stop-on-significance | Fixed horizon, or pre-planned sequential boundaries |
| Metric switching | Primary metric flat, so the team reports a secondary that moved | No pre-registration | Log the primary metric before launch; secondary wins are hypotheses for the next test |
| Guardrail ignored | Reply rate up, domain reputation down a month later | Guardrails not monitored | Daily guardrail job with alerts and a harm stopping rule |
| No holdout after shipping | Cannot tell if gains persisted | Everyone moved to the winner | Keep a 10% global holdout every quarter |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Company:** Quarryline, a data pipeline monitoring vendor selling to mid-market data teams. 6 SDRs sequencing about 375 new accounts per week. Baseline account-level positive reply rate 8% within 21 days [Assumption].

**Hypothesis.** If SDRs open with a verified reference to a data-team job post from the last 60 days (from the research pipeline in [12-ai-powered-prospect-research.md](12-ai-powered-prospect-research.md)), account-level positive reply rate will rise from 8% to 11%, because the email will be credibly about a current priority.

**Design.** Account-level randomization by hash, 1,500 accounts per arm (the power calculation above), fixed horizon, single analysis after the last account's 21-day reply window. Guardrails: unsubscribes, spam complaints, bounces, meeting-to-S2 conversion. Pre-registered exclusions: duplicate parent/child accounts merged before assignment; accounts that submitted an inbound lead during the test excluded from both arms.

**What happened mid-test.** At week 3, with about 560 accounts per arm, the sales leader saw 10.5% vs 7.0% (p ≈ 0.03 on a naive test) and asked to ship immediately. RevOps held to the plan: this was one of several unplanned looks, and early estimates on partial reply windows overstate effects.

**Result at the planned end.**

| Arm | Accounts | Positive reply accounts | Rate | Meetings held | Unsubscribe rate |
|---|---|---|---|---|---|
| Control | 1,500 | 122 | 8.13% | 46 (3.07%) | 1.93% |
| Treatment | 1,500 | 159 | 10.60% | 59 (3.93%) | 2.00% |

- Difference: +2.47 points (30% relative). 95% CI: +0.4 to +4.6 points. Two-sided p ≈ 0.020. Significant.
- Meetings: +0.87 points, p ≈ 0.20. Not significant, as expected: the test was powered for replies, not meetings.
- Guardrails: unsubscribes +0.07 points, within threshold; complaints and bounces flat; meeting-to-S2 conversion similar in both arms.

**Decision and rollout.** Shipped to 25% of eligible accounts for two weeks, then 100%, keeping a 10% global holdout. Forecast assumed a 1.5-point lift, not 2.5. At the 8-week check against the holdout, the lift was about 1.6 points [Assumption], consistent with the winner's curse plus some novelty decay. The planning assumption held; the original week-3 estimate of 3.5 points would have overstated pipeline.

**What went wrong.**

- 41 accounts had contacts in both arms because the merge step missed subsidiaries on different domains. They were excluded per the pre-registered rule, at the cost of a week of re-checking.
- Two SDRs edited the treatment opener in weeks 1 and 2 ("to make it sound more like me"), which diluted the treatment. Sequence templates were locked from week 3.
- The team then tried to show the effect was larger "for companies over 1,000 employees." That segment was not pre-registered, so it was logged as a hypothesis for the next test rather than reported as a result.

## 10. Reusable template

The experiment log is saved as [../templates/14-experiment-log.csv](../templates/14-experiment-log.csv), with the Quarryline test as a filled example row and a blank row. Columns:

```csv
experiment_id,name,owner,status,hypothesis,mechanism,segment_eligibility,unit_of_randomization,randomization_method,arms,allocation,holdout_pct,primary_metric,primary_metric_definition,baseline_rate,mde_abs,alpha,power,n_per_arm_required,design_effect,capacity_per_week,planned_start,planned_end,reply_window_days,looks_planned,stopping_rule,guardrails,guardrail_thresholds,exclusion_rules,secondary_metrics,result_control,result_treatment,abs_diff,ci_95,p_value,guardrail_result,decision,rollout_plan,post_rollout_check_date,post_rollout_lift,notes
```

Columns through `secondary_metrics` are filled before the first email sends; the rest only at the planned end date.

## Related playbooks

- [04-signal-based-outbound.md](04-signal-based-outbound.md): every new signal should earn its place in a test.
- [09-plg-plus-slg.md](09-plg-plus-slg.md): the same design applies to sales-assist offers for product-qualified accounts.
- [11-sales-funnel-diagnostics.md](11-sales-funnel-diagnostics.md): diagnostics find the leak; experiments test the fix.
- [12-ai-powered-prospect-research.md](12-ai-powered-prospect-research.md): the research pipeline that fed the treatment in this example.
- [13-expansion-and-retention.md](13-expansion-and-retention.md): holdouts measure whether save plays actually save accounts.
