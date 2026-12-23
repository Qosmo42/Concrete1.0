# Case study 3 · Tillwright: more outbound pipeline from the same team

> **Hypothetical case study.** Tillwright, its accounts and every number below are invented to show how I would diagnose and rebuild an outbound motion. Nothing here describes a real company or my own employment history. Inputs marked `[Assumption]` live in the blue cells of [`model.xlsx`](model.xlsx).

| | |
|---|---|
| **Company** | Tillwright (fictional): accounts payable (AP) automation for mid-market finance teams |
| **Stage** | Series C, $42M ARR, growing about 30% a year `[Assumption]` |
| **Team** | 12 SDRs and 20 AEs. Headcount is frozen for the year. |
| **Board ask** | Grow outbound-sourced pipeline at least 50% without adding people |
| **Model** | [`model.xlsx`](model.xlsx): Inputs, Funnel (current vs three future scenarios), Capacity, Pilot, Territory, Account scoring |
| **Exports** | [`territory-plan.csv`](territory-plan.csv), [`account-scoring.csv`](account-scoring.csv) |

---

## 1. Situation

Tillwright's outbound engine was built for volume. Each SDR works about 400 accounts a month from a purchased list filtered by industry and employee count, three contacts per account, through a 12-step sequence. The numbers in the current state are assumptions for this case, but they are typical of a volume motion:

| Metric (per SDR per month) | Current |
|---|---|
| Accounts worked | 400 |
| Contacts touched | 1,200 |
| Reply rate | 1.6% |
| Meetings held | 5.3 |
| Sales-qualified opportunities (SQOs) | 2.2 |
| Pipeline created | $91K |
| Share of SDR time spent actually selling (calls, LinkedIn) | 26% |

Across the team that is 765 meetings held, 321 SQOs and $13.2M of pipeline a year, at a cost of $5,361 per SQO. Reply rates have drifted down for three quarters, and two sending domains have landed in spam folders after complaint spikes.

## 2. Diagnosis

| Symptom | Root cause | Evidence to check |
|---|---|---|
| Low reply rate | Accounts chosen by static firmographics, so most have no reason to change AP processes this quarter | Reply rate by account tier and by "has a trigger in the last 90 days" vs not |
| SDRs spend 74% of their time not selling | List building, manual research and CRM logging fill the week | Time study: two weeks of calendar and activity logs from four SDRs |
| Generic messaging | No research input, so emails describe the product instead of the account's situation | Read 50 sent emails; count how many reference something specific to the account |
| Uneven territories | Alphabetical split; some SDRs hold PE-backed roll-ups with constant triggers, others hold sleepy distributors | Signal events per SDR book per month |
| Wrong incentive | SDRs paid on meetings booked, so they book anything | AE acceptance rate of SDR meetings; meeting-to-SQO by SDR |
| Deliverability decay | Volume sends to unverified contacts | Bounce rate, spam complaints, inbox placement by domain |

The conclusion: Tillwright does not have an SDR capacity problem. It has a targeting and time-allocation problem. The fix is fewer, better accounts, researched faster, worked by people who spend most of their day talking to buyers.

## 3. The plan in one paragraph

Cut accounts worked per SDR from 400 to about 160 a month and choose them by fit plus a fresh trigger. Give every Tier A account an AI-drafted research brief that the SDR checks before writing. Move the hours saved into calls and LinkedIn. Re-cut territories into pods by segment and signal density, aligned to AEs. Pay SDRs on AE-accepted SQOs, not meetings. Prove it with a holdout test before rolling it out to the whole team.

## 4. Account scoring model

| Criterion | Weight | What earns a 5 | Data source |
|---|---|---|---|
| Invoice volume proxy | 20 | Multi-entity, 3+ locations, or distribution and manufacturing with high vendor counts | Firmographics, location data, website |
| ERP fit | 20 | Runs an ERP Tillwright integrates with natively | Technographics, job posts naming the ERP |
| Finance-team strain | 20 | Open AP specialist or controller roles 45+ days; AP job posts mention manual entry | Job boards, careers pages |
| Change trigger | 20 | New CFO or controller within 120 days, acquisition, ERP migration, or an audit finding | Leadership-change alerts, press, filings |
| Legacy AP tool up for renewal | 10 | Installed legacy AP or bill-pay tool with renewal inside two quarters | Technographics, review sites, discovery notes |
| Engagement | 10 | Website visits from the domain, webinar attendance, or a reply in the last 90 days | Web analytics, marketing automation, CRM |

```
Score = Σ (criterion score × weight) / (5 × Σ weights) × 100
Tier A ≥ 70   Tier B ≥ 52   Tier C ≥ 38   below 38 = nurture
```

The 30 fictional accounts in [`account-scoring.csv`](account-scoring.csv) split 6 Tier A, 12 Tier B, 3 Tier C and 9 nurture. The important change is that **two of the six criteria are time-based** (change trigger and renewal timing). Under the old model, an account that fit the ICP in January still looked like a top account in December. Under the new one, an account without a trigger drifts down to Tier B and leaves the SDR's active list until something changes.

**Routing:** Tier A accounts are worked by a person with a research brief. Tier B accounts get a lighter, signal-specific sequence. Tier C and nurture accounts go to marketing automation and leave SDR books entirely.

## 5. Territory plan: signal-density pods

Alphabetical territories become five pods, each aligned to a segment and a set of AEs. Full table: [`territory-plan.csv`](territory-plan.csv).

| Pod | Definition | ICP accounts | Monthly signal rate (assumed) | SDRs | AEs | Signal accounts per SDR per month |
|---|---|---|---|---|---|---|
| 1. Mid-market manufacturing | 200 to 2,000 employees on supported ERPs | 2,400 | 9% | 3 | 5 | 72 |
| 2. Healthcare services groups | Multi-site clinics, home health, dental service organizations | 1,600 | 11% | 3 | 5 | 59 |
| 3. PE-backed roll-ups | Platform companies doing add-on acquisitions | 900 | 18% | 3 | 5 | 54 |
| 4. Distribution and wholesale | High invoice volume, thin finance teams | 2,100 | 8% | 2 | 3 | 84 |
| 5. Tier C nurture and inbound overflow | Everything else in the ICP; automated sequences only | 6,500 | 3% | 1 | 2 | 195 |

Signal accounts are accounts with a fresh trigger that month. Each SDR in pods 1 to 4 works 54 to 84 of them, plus Tier A and B accounts without a new trigger to reach about 160 accounts a month. Pod 5's single SDR does not work 195 accounts by hand; they triage replies and hand-raisers from automated sequences.

**Why pods:** SDRs learn one segment's language and triggers, AEs get consistent account context, and the weekly pod meeting can review which signals actually produced meetings in that segment.

## 6. Campaign plays

Each play is tied to a trigger, so the message explains why now.

### Play 1: new finance leader (first 120 days)

> Subject: AP in your first 90 days
>
> {{first_name}}, congrats on the controller role at {{company}}. New finance leaders often find AP is where the month-end close loses the most days, especially across {{entity_count}} entities. Tillwright automates invoice capture and approval routing inside {{erp}}. I put together a one-page benchmark of where similar {{segment}} teams lose time in AP. Want me to send it?

Why it works: new leaders are building a plan and want quick wins; the offer is useful without a meeting.

### Play 2: AP hiring

> Subject: the AP specialist role
>
> {{first_name}}, noticed {{company}} has had an AP specialist role open since {{post_date}}, and the posting mentions manual invoice entry in {{erp}}. Before you fill it, would it help to see how many hours a week that work takes for a team your size, and what's left after automating capture and matching? 20 minutes, with your actual invoice volume.

### Play 3: PE add-on acquisition

> Subject: {{acquired_company}} and AP
>
> {{first_name}}, with {{acquired_company}} joining {{company}}, you now have AP running in {{n}} places. Most platform CFOs we talk to want one approval workflow and one view of payables before the next add-on closes. Worth comparing notes on how others have sequenced that?

### Play 4: legacy tool renewal

For accounts with an installed legacy AP tool and a renewal inside two quarters, the AE runs a displacement play with a switching-cost calculation and a migration plan, as described in [playbook 05](../../playbooks/05-competitive-displacement.md). The SDR's job is only to confirm the renewal date and find the person who owns it.

### Research brief standard

Every Tier A account gets an AI-drafted brief before the first touch, following [playbook 12](../../playbooks/12-ai-powered-prospect-research.md): trigger with source link, ERP and entity count, finance leadership names and tenure, one hypothesis about AP pain, and one suggested opening line. The SDR must check three facts against their sources before sending. Briefs with an uncited claim are rejected, not edited. Cost: about $0.85 per account in LLM and enrichment credits `[Assumption]`.

## 7. Business case

All rates are assumptions per SDR per month. The model holds headcount at 12 SDRs and adds $96K a year of tools plus research cost per account.

| | Current | Conservative | Base | Stretch |
|---|---|---|---|---|
| Accounts worked | 400 | 170 | 160 | 150 |
| Contacts touched | 1,200 | 442 | 416 | 390 |
| Reply rate | 1.6% | 3.5% | 4.8% | 6.0% |
| Meetings held | 5.3 | 5.5 | 7.4 | 9.4 |
| SQOs | 2.2 | 2.7 | 3.9 | 5.2 |
| **Team pipeline per year** | **$13.2M** | **$16.4M** | **$24.4M** | **$33.4M** |
| Change vs current | | +25% | +86% | +154% |
| Year 1 pipeline after 2 rollout months | $13.2M | $15.9M | $22.6M | $30.1M |
| Outbound cost per year | $1.72M | $1.84M | $1.84M | $1.84M |
| Cost per meeting held | $2,252 | $2,312 | $1,720 | $1,360 |
| **Cost per SQO** | **$5,361** | **$4,816** | **$3,308** | **$2,472** |
| Pipeline per $1 of outbound cost | 7.6 | 8.9 | 13.3 | 18.2 |

**How to read it**

- **The base case clears the board's 50% target with room to spare (+86%).** The conservative case does not (+25%), which is why the plan includes a pilot gate rather than a company-wide switch on day one.
- **In the conservative case, cost per meeting goes up while cost per SQO goes down.** Meetings come from better-fit accounts and convert to SQOs at a higher rate. Teams that judge the change by meetings booked will call it a failure in week three. Judge it by SQOs and pipeline.
- **The break-even reply rate is low.** In the base scenario, holding all other future-state rates, a reply rate of just 1.5% would match today's SQO output. The plan does not need heroic reply rates to pay off; it needs the meeting-to-SQO conversion to hold.
- **Expected new ARR** from SDR pipeline moves from $2.6M a year to $5.4M in the base case at a 22% SQO-to-win rate `[Assumption]`. That is the number the CRO will be asked about, and it lags pipeline by a full sales cycle.

**Where the hours come from** (per SDR per month, Capacity sheet)

| Activity | Current hours | Future hours |
|---|---|---|
| List building and data cleanup | 28 | 6 |
| Manual research | 40 | 20 |
| Writing emails | 24 | 14 |
| Calling | 30 | 68 |
| LinkedIn and multi-channel | 12 | 24 |
| CRM logging and admin | 18 | 8 |
| Coaching and enablement | 8 | 20 |
| **Selling time (calls + LinkedIn)** | **26%** | **58%** |

Research time does not go to zero. It drops from 40 to 20 hours because the SDR still checks every brief. That checking step is what keeps an AI research process from sending confident, wrong emails.

## 8. Proving it: the holdout pilot

Before changing the whole team, run the new motion with half the SDRs for eight weeks. Design follows [playbook 14](../../playbooks/14-gtm-experimentation.md).

```
Unit of randomization: account (not contact), so one buying group never sees both motions
Baseline:  3.5% of accounts worked produce a booked meeting   [Assumption]
Target:    5.5%
Alpha 0.05 two-sided, power 80%
Accounts needed per arm = 1,686   (two-proportion z-test, Pilot sheet)
Accounts available per arm = 6 SDRs × 320 accounts over 8 weeks = 1,920
```

The test has enough accounts to read the result. Accounts are randomized within each pod before the pilot starts, so both arms see the same mix of segments and triggers.

**Decision rule, written before the pilot starts:**

| Result at week 8 | Decision |
|---|---|
| SQOs per account worked up ≥ 30% and significant at 0.05; meeting-to-SQO not lower | Roll out to all pods over 4 weeks |
| SQOs per account up but not significant | Extend 4 weeks with all SDRs in their pod's arm assignment unchanged; do not peek earlier |
| No lift or worse | Stop; review research quality and trigger definitions before trying again |
| Spam complaint rate or bounce rate above guardrail in the treatment arm | Pause sends from the affected domain immediately, whatever the pipeline result |

## 9. Compensation and management changes

- **SDR variable pay moves from meetings booked to AE-accepted SQOs**, with an AE acceptance window of 3 business days and a RevOps tiebreak. Meetings booked stays on the dashboard but carries no pay.
- **Activity minimums are removed for Tier A accounts.** A manager who counts dials will push SDRs back to volume.
- **Weekly pod review (30 minutes):** which triggers produced meetings, three emails that worked and why, research briefs that were wrong.
- **Monthly scoring review:** RevOps reports SQO rate by tier and by trigger type. If Tier A does not convert at least 2x Tier B `[Assumption]`, the weights change.

## 10. 30/60/90-day execution plan

| Phase | Workstream | Deliverable | Owner | Exit criterion |
|---|---|---|---|---|
| **Days 1-30** | Baseline | Current funnel by SDR, tier and segment from CRM history (see [playbook 11](../../playbooks/11-sales-funnel-diagnostics.md)); two-week time study | RevOps | Baseline numbers agreed with the CRO before any change |
| | Scoring | Account scoring v1 on all ICP accounts; triggers wired into the CRM | RevOps + marketing ops | Every ICP account has a score and a tier |
| | Research | Research brief prompt, output format and verification checklist; tested on 50 accounts with precision checked by hand | GTM engineering | 90%+ of brief facts verified correct on the test set |
| | Deliverability | Domain health audit; contact verification before send; daily send caps per mailbox | Marketing ops | Bounce rate under 2% `[Assumption]` on new sends |
| | Pilot design | Randomization by account within pod; decision rule signed off | RevOps + CRO | Written test plan |
| **Days 31-60** | Pilot | 6 SDRs on the new motion, 6 on the current one | SDR managers | Both arms at planned volume by week 2 |
| | Pods | Pod structure designed; AE pairings chosen; effective date set for after the pilot | CRO + sales leaders | Territory file approved |
| | Comp | SQO-based comp plan drafted and modeled against last two quarters | Sales finance | No SDR's expected pay drops more than 10% at the same SQO output |
| | Enablement | Plays 1 to 4 documented with example emails and call openers | SDR enablement | Every pilot SDR certified on two plays |
| **Days 61-90** | Read-out | Pilot results against the decision rule | RevOps | Decision made and written up |
| | Rollout | If the pilot passes: pods live, new comp plan live, all SDRs on the new motion | CRO | 100% of SDRs in pods |
| | Operating rhythm | Weekly pod review, monthly scoring review, quarterly reset of triggers | SDR managers + RevOps | First two monthly reviews held |
| | Reporting | Board slide: pipeline per SDR, cost per SQO, SQO-to-win rate, with the pilot as evidence | CRO | Presented at the next board meeting |

## 11. What this plan does not fix

- **AE capacity.** Base case adds about 230 SQOs a year across 20 AEs, roughly one more per AE a month. If AEs are already full, the gain shows up as slipped deals instead of wins. Check AE open-opportunity counts before rollout.
- **Win rate.** The plan assumes SQO-to-win improves only slightly (20% to 22%). If better-fit accounts do not close better, the ARR gain is smaller than pipeline suggests.
- **Inbound and partner pipeline.** This is an outbound plan. The same scoring model should route inbound leads, but that is a separate change.

## 12. Risks

| Risk | Early warning | Mitigation |
|---|---|---|
| AI research briefs contain errors that reach buyers | A prospect replies pointing out a wrong fact | Three-fact verification rule; uncited claims rejected; weekly audit of 10 random briefs |
| SDRs drift back to volume under quarter-end pressure | Accounts worked per SDR climbs back above 250 | Manager dashboards show accounts worked as a ceiling, not a floor |
| Trigger data goes stale | Signal rate per pod drops without a market reason | Monthly check of each trigger source; signal decay rules from [playbook 04](../../playbooks/04-signal-based-outbound.md) |
| Comp change causes attrition | SDRs leave in the first quarter of the new plan | Guarantee for one quarter at prior average variable pay for SDRs who hit activity standards |
| Pilot contamination | Control-arm SDRs copy treatment messaging | Separate sequences and templates per arm; managers review a sample weekly |

## 13. Assumptions register

The inputs that move the answer most, in order: reply rate, meeting-to-SQO conversion, accounts worked per SDR, and the share of new pipeline that converts at the assumed win rate. All are blue cells on the Funnel and Inputs sheets.
