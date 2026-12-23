# 08 · Founder-led sales transitioning into repeatable sales

> Founder-led sales becomes repeatable when the founder's tacit judgment is written down as stage exit criteria, transferred through a scored shadow-to-solo ramp, and proven by non-founder reps hitting evidence thresholds, not by the founder feeling ready to let go.

| | |
|---|---|
| **Owner** | Founder/CEO until the first sales leader is hired; RevOps or a GTM engineer owns instrumentation |
| **Time to first signal** | 90 days after the first AE starts (first solo-sourced opportunities); 2 quarters to judge repeatability |
| **Best fit stage** | $500k to $2.5M ARR, 10 to 30 founder-closed customers in one segment |
| **Primary metric** | Non-founder win rate as a percentage of founder win rate, on comparable opportunities |

## 1. The business problem

The founder closes 35 to 40% of qualified opportunities with a 50-day cycle. The first AE arrives, closes 10% with a 90-day cycle, and leaves at month 9. The founder concludes "good salespeople are hard to find" and hires another one the same way.

The real problem is that the founder's win rate is built on assets the AE does not have:

- **Authority.** The founder can say "we'll build that by Q3" and be believed.
- **Pricing discretion.** The founder discounts by instinct and knows which deals are worth it.
- **Pattern recognition.** The founder disqualifies bad deals in the first 10 minutes without knowing which questions did it.
- **Product depth.** The founder answers technical objections live instead of scheduling a follow-up that loses a week.

None of it is written down. The CRM shows a stage and an amount; the actual sales process lives in the founder's head.

The cost of getting the transition wrong is large. A failed AE costs roughly $220k to $300k in loaded cost over 9 to 12 months [Assumption], plus the founder hours spent rescuing deals, plus 2 to 3 quarters of delay on the Series A or B metrics that depend on proving a scalable motion.

## 2. When to use this (and when not to)

**Use it when:**

- You have 10+ customers closed by the founder in one recognizable segment (see [02](02-icp-development-and-segmentation.md)).
- The founder spends more than 50% of their time selling and it is crowding out product and fundraising.
- Investors are asking for evidence that someone other than the founder can sell.

**Do not use it when:**

- You have fewer than 10 customers or they span unrelated segments. There is no pattern to codify yet. Stay in [01](01-zero-to-one-gtm-strategy.md).
- Deals routinely require custom engineering commitments. An AE cannot sell what only the founder can promise. Fix packaging first.
- ACV is under roughly $10k [Assumption]. A full-cycle AE rarely pays back at that price; look at [09 · PLG plus SLG](09-plg-plus-slg.md) or an inside-sales motion instead.

**Opportunity cost:** the founder will spend 8 to 12 hours a week for the first 90 days on shadowing, call reviews and deal reviews. That is still less than they spend running every deal themselves, but it is front-loaded.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Recordings of the founder's last 20 to 30 sales calls (won and lost) | Gong, Fathom, Zoom cloud recordings | One-time, then ongoing | Founder |
| Opportunity stage history with dates | CRM field history tracking | Real time | RevOps |
| Qualification fields (MEDDPICC or equivalent) | CRM opportunity fields | Updated at every stage change | Deal owner |
| Founder involvement per deal | `Opportunity.Founder_Involvement__c` | At close, verified in deal review | Sales leader or founder |
| Discount and pricing history | CPQ or CRM `Discount_Pct__c`, `List_ACV__c` | Per proposal | Deal owner |
| Loss reasons (fixed taxonomy) | `Primary_Loss_Reason__c` | At close | Deal owner, audited monthly |
| Call scorecards from the ramp | Shared sheet or Gong scorecards | Per scored call | Founder |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| CRM | Salesforce or HubSpot | Buy. Add the fields in Step 1 before the AE starts. |
| Conversation intelligence | Gong, Chorus, Fathom | Buy. Required for shadow review and call libraries. |
| Mutual action plans | Google Doc template, or a digital sales room tool | Template is enough at this stage. |
| Transcript analysis | Claude or another LLM API over exported transcripts | Build. Tags questions, objections and buyer commitments. |
| Forecasting | CRM reports plus a weekly spreadsheet | Buy dedicated tools only after 5+ reps. |

## 4. Execution workflow

**Step 1. Instrument the CRM before the AE starts.** Owner: RevOps or founder. SLA: 2 weeks before start date.

| Field | Type | Why |
|---|---|---|
| `Stage_Entered_Date__c` per stage (or field history) | Date | Stage velocity and where deals stall |
| `Metrics__c` | Text | Quantified outcome the buyer cares about |
| `Economic_Buyer__c` | Contact lookup | Named person who can sign |
| `EB_Met__c` | Checkbox | Whether the rep (not the founder) has met them |
| `Decision_Process__c`, `Paper_Process__c` | Text | How they decide and how contracts get signed |
| `Champion__c`, `Champion_Tested__c` | Contact lookup, checkbox | Champion exists and has taken an action that cost them something |
| `Competition__c` | Picklist (including "Build in-house" and "Do nothing") | Competitive patterns |
| `Next_Step__c`, `Next_Step_Date__c` | Text, date | No date means no next step |
| `Close_Date_Push_Count__c` | Number, incremented by Flow | Slippage signal |
| `Founder_Involvement__c` | Picklist: None, Exec sponsor call, Co-led, Founder-led | The single most important field for judging repeatability |
| `Primary_Loss_Reason__c` | Picklist, required on Closed Lost | Loss taxonomy |

**Step 2. Codify the founder's discovery.** Owner: Founder plus RevOps. SLA: 2 weeks.

1. Pull 20 founder calls: 10 that led to wins, 10 that led to losses or disqualification.
2. Run an LLM over transcripts to extract every question the founder asked, every objection raised, and every buyer commitment (agreed to a next meeting, shared data, introduced a colleague). Output as a table with timestamps.
3. Compare won and lost calls. Look for questions that appear in 70%+ of wins and fewer than 30% of losses [Assumption]. Those are the founder's real qualification questions, often ones they do not know they ask.
4. Write a discovery guide: 8 to 10 must-ask questions, the disqualifying answers, and the 3 proof points that moved buyers most.
5. Record the demo path the founder actually uses in winning calls, including what they skip.

**Step 3. Write the sales process as buyer-verifiable exit criteria.** Owner: Founder. SLA: 1 week.

Each stage ends when the buyer has done something verifiable, not when the rep feels good.

| Stage | Exit criteria (all required) | Evidence in CRM |
|---|---|---|
| 1. Discovery | Pain quantified in buyer's numbers; persona matches ICP; next meeting booked with a second stakeholder | `Metrics__c` populated, second contact on opp |
| 2. Solution validation | Demo delivered on buyer's use case; champion identified and tested (shared an internal doc, booked the EB meeting, or provided data) | `Champion_Tested__c` = true |
| 3. Business case | EB met by the rep; success metrics and decision criteria written and confirmed by email | `EB_Met__c` = true, criteria logged |
| 4. Technical and security validation | Security questionnaire returned; integration confirmed by buyer's technical owner | Security review date |
| 5. Proposal and negotiation | Mutual action plan signed with dated steps through signature; paper process mapped | MAP link, `Paper_Process__c` |
| 6. Closed Won | Signed order form | Contract attached |

Use historical conversion to set stage probabilities. If 30 of 50 founder opps that reached Stage 3 closed, Stage 3 probability is 60%, not whatever the CRM default says.

**Step 4. Hire two AEs, with a specific profile.** Owner: Founder. SLA: 60 to 90 days to offer.

Hire two, close together. With one AE, you cannot tell whether a miss is the rep or the process. With two, a gap between them points to the rep and a shared miss points to the process.

| Attribute | Target profile | Avoid |
|---|---|---|
| Company stage | Closed deals at a company under $20M ARR | Only worked at category leaders with brand pull |
| Pipeline source | 40%+ self-sourced pipeline, verified in reference checks | Fully SDR-fed or inbound-fed |
| Deal shape | Similar ACV (within 2x) and same buyer persona | Very large deals with SE, legal and deal desk support |
| Behavior in interview | Runs a mock discovery on a real anonymized scenario and asks about money and decision process unprompted | Pitches product in the mock |

**Comp design (illustrative).**

```
OTE                  = $240,000 (50% base / 50% variable) [Assumption]
Annual quota (ramped) = $840,000 new ARR (3.5x OTE; below 4x because the founder still closes deals) [Assumption]
Commission rate      = $120,000 variable / $840,000 quota = 14.3% of first-year ACV
Accelerator          = 1.5x rate above 100% attainment [Assumption]
Ramp quota           = Months 1-3: 0%, month 4: 33%, month 5: 66%, month 6+: 100% of monthly quota
Draw                 = Non-recoverable, 100% of monthly variable for months 1-3
Clawback             = Commission returned if the customer does not pay or cancels within 90 days
Founder-sourced deals assigned to the AE pay full commission. The goal is transfer, not protecting the founder's credit.
```

**Step 5. Run the shadow, reverse shadow, solo ramp.** Owner: Founder. SLA: certification by day 60.

| Phase | Weeks | What happens | Gate to advance |
|---|---|---|---|
| Shadow | 1 to 2 | AE attends 8 to 10 founder calls, writes notes in the CRM in the Step 3 format; founder grades the notes | Notes capture the right exit-criteria evidence on 4 of the last 5 calls |
| Reverse shadow | 3 to 6 | AE leads; founder attends silently. Rule: founder speaks only if asked, or if a factual error would lose the deal. Every call scored | 3 consecutive discovery calls scored 4+ of 5 |
| Certification | 6 to 8 | AE delivers the demo path and a mock pricing negotiation to the founder playing a skeptical CFO | Pass both, scored by founder and one existing customer-facing employee |
| Solo | 8+ | AE runs deals; founder joins only as executive sponsor at Stage 3+, at the AE's request | Monthly review of `Founder_Involvement__c` on AE deals |

**Discovery scorecard (1 to 5 each):** pain quantified in buyer's numbers; decision process mapped; EB identified by name; next step dated with a second stakeholder; talk ratio under 50%.

**Step 6. Install the deal-review cadence.** Owner: Founder, then first sales leader. SLA: starts week 1 of solo.

| Meeting | When | Length | Scope | Rule |
|---|---|---|---|---|
| Pipeline review | Monday | 45 min | Every opp with a close date this quarter | No next-step date means the opp moves to the next quarter |
| Deal review | Thursday | 30 min | 2 deals at Stage 3+ chosen by the founder | Walk MEDDPICC gaps; leave with one dated action per gap |
| Loss review | Monthly | 60 min | Every Closed Lost | Validate `Primary_Loss_Reason__c` against the recording |
| Forecast | Weekly, written | 15 min | Commit, best case, pipeline | Commit requires `EB_Met__c`, mapped paper process, and a dated MAP |

**Step 7. Measure repeatability against evidence thresholds.** Owner: Founder and board. SLA: reviewed at the end of each quarter.

**Decision gate (all must be true to declare the motion repeatable):**

| Threshold | Formula | Target |
|---|---|---|
| Non-founder closers | AEs with 4+ wins where `Founder_Involvement__c` is None or Exec sponsor call | 2+ [Assumption] |
| Relative win rate | AE win rate / founder win rate, same ICP tier, same period | 70%+ [Assumption] |
| Relative cycle | AE median cycle / founder median cycle | 1.3x or less [Assumption] |
| ACV integrity | AE average ACV / founder average ACV | 0.8 to 1.2 [Assumption] |
| Pipeline independence | Pipeline created without founder sourcing / total pipeline created | 50%+ [Assumption] |
| Forecast accuracy | abs(Commit - Actual) / Actual | Within 15% for 2 consecutive quarters [Assumption] |

When all six pass: hire AEs 3 to 5 and a frontline sales manager. If two quarters pass without meeting them, diagnose before hiring more: compare the two AEs (rep problem) and compare stage conversion against the founder (process problem).

## 5. Example messaging

**Founder introduction email handing a live deal to the AE.** Under 90 words.

> Subject: {{company}} and {{startup}}: next steps
>
> {{champion_name}}, I'm bringing in {{ae_name}}, who leads our work with {{segment}} teams like yours. {{ae_first_name}} has already reviewed our notes: your goal of {{metric}} by {{date}} and the {{decision_criteria}} you shared. I'll stay involved as your executive sponsor and join the review with {{eb_name}}. {{ae_first_name}} will send times for the {{next_step}} this week.

*Why it works:* proves the AE has context, restates the buyer's metric, and keeps the founder in a defined role rather than disappearing.

**AE-sourced cold email using the codified pain.** Under 90 words.

> Subject: {{metric_area}} at {{company}}
>
> {{first_name}}, legal ops teams at {{peer_type}} companies tell us the slowest part of contract review is {{codified_pain}}, usually {{hours_range}} hours a week for a team of {{team_size}}. {{customer_type}} cut that to {{result}} in the first quarter.
>
> Is that a problem worth 20 minutes for {{company}} this quarter, or is it handled?

*Why it works:* uses the exact language extracted from the founder's winning calls, and the binary close invites a fast no.

**Champion test request (Stage 2 exit).**

> {{champion_name}}, based on today, the next step that would tell us both whether this is worth pursuing is a 30-minute session with {{eb_title}} to review the business case. Would you be willing to set that up, and is there an internal doc on {{initiative}} you could share so I tailor it?

*Why it works:* asks the champion to spend political capital; whether they do it is the test.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Extracting the founder's question bank | LLM over transcripts outputs questions, objections, commitments with timestamps | Founder reviews and edits the final guide | Generic questions dominate and the decisive ones get lost |
| Call scoring during ramp | Gong scorecards or an LLM scoring against the 5-item rubric | Founder scores the same calls for the first 10, then spot-checks | AE optimizes for the rubric, not the buyer |
| Exit-criteria enforcement | CRM validation rules block stage advance without required fields | Sales leader can override with a logged reason | Reps fill fields with filler to pass validation |
| Founder involvement tagging | Calendar and Gong attendance auto-suggest `Founder_Involvement__c` | Confirmed in deal review at close | Attendance does not equal influence; a single founder email can be decisive |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target |
|---|---|---|
| Ramp certification time | Days from start to certification | Under 60 [Assumption] |
| Discovery score average | Mean of 5-item scorecard over last 10 calls | 4.0+ [Assumption] |
| Stage 1 to 2 conversion (AE) | Opps exiting Stage 1 / opps entering Stage 1 | Within 10 points of founder [Assumption] |
| Self-sourced pipeline per AE | Pipeline created with `Source = AE` per quarter | 2x quarterly quota by month 6 [Assumption] |

**Lagging indicators**

| Metric | Formula | Target |
|---|---|---|
| Relative win rate | AE win rate / founder win rate (same tier) | 70%+ [Assumption] |
| Time to first solo win | Days from start to first close with involvement None or Exec sponsor call | Under 150 days [Assumption] |
| Ramped attainment | Bookings in months 7 to 12 / ramped quota for months 7 to 12 | 80%+ [Assumption] |
| Founder selling time | Founder hours on deals per week | Down 50% within 2 quarters [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Founder rescue | AE win rate looks fine; founder still on every late-stage call | Founder jumps in to save deals and the CRM credits the AE | `Founder_Involvement__c` required at close; repeatability counts only None or Exec sponsor call |
| Hiring for the logo | Enterprise AE from a market leader stalls in month 4 | Their past success relied on brand, SDRs and SEs | Verify self-sourced pipeline percentage in references |
| Process written as rep activities | Stages like "Demo done" with no buyer evidence | Founder wrote what they do, not what the buyer does | Exit criteria must be buyer actions visible in the CRM |
| Discount drift | AE ACV 25% below founder ACV | AE lacks founder's confidence and has no discount guidance | Written discount authority: AE up to 10%, founder approval to 20%, never without a term or volume trade [Assumption] |
| One-AE ambiguity | AE misses, nobody knows why | Single hire, no comparison | Hire two within 60 days of each other |
| Premature scaling | 6 AEs hired off one AE's strong quarter | Thresholds not defined in advance | Board-approved repeatability gate in Step 7 |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Proofline** sells AI-assisted contract review to legal operations teams at 300 to 2,000 employee companies. At the start: $1.4M ARR, 22 customers all closed by the CEO, founder win rate 38%, median cycle 54 days, ACV $58k [Assumption].

**Codification.** The CEO's 20 calls produced a surprise: the question most predictive of a win was "How many contracts did your team send back to sales last quarter because of redlines?" It appeared in 9 of 10 winning calls and 2 of 10 losses. The CEO had never listed it as a qualification question. It became question 1 in the guide, and "fewer than 50 contracts per quarter" became a disqualifier.

**Hires.** AE1 came from a large contract-management vendor with a strong logo. AE2 came from a Series A HR-tech startup with 55% self-sourced pipeline. Both started within three weeks of each other at the comp plan in Step 4.

**What went wrong.**

1. *Founder rescue inflated Q1.* At the end of the first solo quarter, AE wins looked healthy: 12 between them. When the CEO filled in `Founder_Involvement__c` honestly in the loss review, 9 of the 12 were Co-led or Founder-led. Only 3 counted toward repeatability. The CEO adopted a rule: join only at Stage 3+ and only at the AE's written request.
2. *AE1 could not self-source.* 80% of AE1's pipeline came from inbound or founder referrals. Discovery scores averaged 3.1 because AE1 pitched before qualifying. AE1 exited in month 8.

**Q2 and Q3 results for AE2 (involvement None or Exec sponsor call only).**

| Metric | Founder | AE2 | Ratio | Threshold |
|---|---|---|---|---|
| Win rate (Tier A and B) | 38% | 29% | 76% | 70%+ pass |
| Median cycle | 54 days | 66 days | 1.22x | 1.3x or less pass |
| Average ACV | $58k | $52k | 0.90 | 0.8 to 1.2 pass |
| Wins | | 7 | | 4+ pass |

Pipeline created without founder sourcing reached 54% in Q3. Forecast accuracy was within 12% in Q2 and 9% in Q3.

**Outcome.** With only one qualifying AE, the "2+ non-founder closers" threshold failed, so the board did not approve a 4-AE hiring plan. Proofline hired AE3 against AE2's profile (startup background, 50%+ self-sourced). AE3 reached 4 solo wins by month 6 at a 31% win rate. At that point all six thresholds passed, and the company hired two more AEs and a frontline manager. The CEO's selling time dropped from about 30 hours a week to 9.

## 10. Reusable template

Standalone file: [../templates/08-sales-process-canvas.md](../templates/08-sales-process-canvas.md)

```markdown
## Sales process canvas: {{company}} v{{version}}

| Stage | Buyer exit criteria (all required) | CRM evidence | Required artifact | Historical conversion to Won |
|---|---|---|---|---|
| 1 Discovery | {{pain quantified; ICP match; 2nd stakeholder booked}} | {{fields}} | Discovery notes | {{%}} |
| 2 Solution validation | {{use-case demo; champion tested}} | {{fields}} | Champion action log | {{%}} |
| 3 Business case | {{EB met by rep; criteria confirmed in writing}} | {{fields}} | Business case doc | {{%}} |
| 4 Technical/security | {{security review returned; integration confirmed}} | {{fields}} | Security packet | {{%}} |
| 5 Proposal/negotiation | {{MAP signed; paper process mapped}} | {{fields}} | Mutual action plan | {{%}} |

Must-ask questions: 1. {{ }} ... 10. {{ }} | Disqualifiers: {{ }} | Discount authority: AE {{%}}, founder {{%}}

Repeatability gate (all true):
- [ ] 2+ AEs with 4+ wins at involvement None/Exec sponsor
- [ ] AE win rate >= 70% of founder (same tier)
- [ ] AE cycle <= 1.3x founder
- [ ] AE ACV 0.8-1.2x founder
- [ ] 50%+ pipeline without founder sourcing
- [ ] Commit forecast within 15% for 2 quarters
```

## Related playbooks

- [01 · Zero-to-one GTM strategy](01-zero-to-one-gtm-strategy.md): the stage before this one.
- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): compare AE and founder win rates within the same tier.
- [07 · Multi-threading decision-makers](07-multi-threading-decision-makers.md): what AEs must do that founders get for free.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): stage conversion analysis behind the rep-versus-process diagnosis.
- [12 · AI-powered prospect research](12-ai-powered-prospect-research.md): helps a new AE self-source without the founder's network.
