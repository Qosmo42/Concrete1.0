# 01 · Zero-to-one GTM strategy

> The first repeatable motion is found by running a small number of falsifiable problem, persona and channel hypotheses up an evidence ladder, and killing every cell that stalls before money changes hands.

| | |
|---|---|
| **Owner** | Founder/CEO, with the first GTM hire (founding AE or GTM engineer) running the instrumentation |
| **Time to first signal** | 4 to 6 weeks for problem validation; 90 to 150 days to the first paid pilot |
| **Best fit stage** | Pre-seed to Series A, fewer than 10 paying customers, or a new product line entering an unproven segment |
| **Primary metric** | Number of hypothesis cells with 3+ accounts at evidence level 4 (paid commitment) |

## 1. The business problem

Early-stage teams confuse interest with demand. A founder runs 40 demos, hears "this is great" 25 times, gets 10 "send me a proposal," and closes zero. The failure is not effort. It is that nothing in the process forces a buyer to spend something scarce (time, data, political capital, money) before the team concludes the market is real.

The cost is concrete. A seed company burning $220k/month [Assumption] with 20 months of runway spends $660k and 15% of its runway on every quarter devoted to the wrong segment. Two wrong quarters and the Series A story changes from "we found the wedge" to "we are still exploring."

This playbook replaces "talk to customers" with a structured experiment: problem x persona x channel cells with written kill thresholds, an evidence ladder of escalating buyer commitment, paid design partners with written give-gets, a pricing hypothesis tested in real proposals, and kill criteria set before the data arrives so optimism cannot move the goalposts.

## 2. When to use this (and when not to)

**Use it when:**

- You have fewer than 10 paying customers, or fewer than 5 in any single segment.
- You are launching a second product or entering a segment where your existing win data does not transfer (for example, moving from mid-market SaaS buyers to regulated healthcare).
- Your current pipeline is mostly founder-network deals and you cannot tell whether strangers would buy.

**Do not use it when:**

- You already have 20+ customers in one segment with a consistent sales cycle and win rate. You have a motion; go to [08 · Founder-led to repeatable sales](08-founder-led-to-repeatable-sales.md) and [02 · ICP development](02-icp-development-and-segmentation.md).
- Your runway is under 9 months. Run a compressed version: one problem, two personas, one channel, and a 60-day kill date. You cannot afford a four-cell matrix.
- The only viable buyer has a procurement cycle longer than your runway (for example, a state agency with an annual budget cycle). Pick a beachhead you can close inside your cash window, even if it is smaller.

**Opportunity cost:** this consumes 50 to 70% of the founder's calendar for a quarter. Fundraising and hiring slow down.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Hypothesis register (cell ID, problem, persona, channel, kill threshold) | Shared sheet or Notion database | Weekly, in the Monday GTM review | Founder |
| Target account list per cell (150 accounts, 2 to 3 contacts each) | Apollo, Clay, LinkedIn Sales Navigator | Built once per cell; refreshed when a cell is extended | GTM hire |
| Discovery call transcripts | Fathom, Granola, Gong (if budget allows) | Per call | Whoever ran the call |
| Pain Severity Index (PSI) score per call | Scored manually, then LLM-assisted from transcript | Within 24 hours of the call | Call owner, audited by founder |
| Evidence level per account (L0 to L7) | CRM custom field `Evidence_Level__c` (or HubSpot property) | Updated at every stage change | Account owner |
| Pilot usage (weekly active users, key action count) | PostHog, Amplitude, or product database | Daily | GTM engineer |
| Price responses (accepted, negotiated, rejected, with stated reason) | Proposal tracker in CRM | Per proposal | Founder |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| CRM | HubSpot (free or Starter), Attio, Salesforce if already purchased | Buy. Add 6 custom fields, not 60. |
| List building and enrichment | Apollo, Clay, Sales Navigator | Buy. Clay is worth it only if you will run 3+ cells. |
| Sequencing | Apollo sequences, Instantly, Smartlead | Buy. Use secondary sending domains, warm them 3 to 4 weeks before launch. |
| Call capture | Fathom, Granola, Gong | Buy the cheap option now; Gong pays off after the first AE hire. |
| Transcript tagging | Claude or another LLM API, called from n8n or a Python script | Build. 50 lines of code; prompt returns PSI fields as JSON. |
| Product analytics | PostHog, Amplitude, Mixpanel | Buy. Instrument the 3 actions that define value before the first pilot starts. |

## 4. Execution workflow

**Step 1. Write the hypothesis register.** Owner: Founder. SLA: complete before any outreach.

List 2 to 3 problems, 2 to 3 personas, and 2 channels. That is up to 18 cells; pick the 4 with the strongest prior. Each cell gets one row with a falsifiable statement:

> "Controllers at US SaaS companies with 150 to 800 employees spend 3+ days per month on manual revenue reconciliation and will pay $20k to $40k/year to cut that in half. Outbound email to the controller will produce 4+ qualified conversations per 100 contacts."

Write the kill threshold in the same row (see the kill criteria table in Step 9).

**Step 2. Build test lists.** Owner: GTM hire. SLA: 5 business days.

150 accounts per cell, 2 to 3 contacts each, so roughly 400 contacts per cell. Use firmographic filters only; do not hand-pick friendly logos, which biases the cell.

**Step 3. Run problem discovery, not demos.** Owner: Founder. SLA: 15 to 20 conversations per cell within 4 weeks.

The call is about past behavior. Required questions:

1. "Walk me through the last time this happened. What did you do, step by step?"
2. "How many hours did that take, and whose hours?"
3. "What have you already tried or bought to fix it? What did that cost?"
4. "Who would have to approve spending money on this, and what budget line would it come from?"
5. "What happens if this is still unsolved in 6 months?"

No product in the first call. If asked, show a 3-minute clip and book a second meeting.

**Step 4. Score every call on the Pain Severity Index.** Owner: Call owner. SLA: 24 hours.

| Dimension | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Frequency | Rare | Quarterly | Monthly | Weekly or more |
| Cost of status quo | Not quantified | Hours, low-paid staff | Days, senior staff | Revenue, audit or compliance exposure |
| Current workaround spend | None | Spreadsheet | Headcount allocated | Paid tool or contractor already in place |
| Budget owner identified | No | "Probably my boss" | Named person | Named person with known budget line |
| Urgency trigger | None | Vague | Dated event within 12 months | Dated event within 90 days |

`PSI = sum of five dimensions` (0 to 15).

**Decision gate 1 (end of week 4):** advance a cell only if 40% or more of its calls score PSI >= 10 AND at least 3 calls named a budget owner. Otherwise mark the cell "killed" or "re-scoped" in the register, with the reason.

**Step 5. Recruit design partners.** Owner: Founder. SLA: 5 to 8 signed partners within 6 weeks of gate 1.

Invite only accounts that scored PSI >= 10. A design partner agreement is one page and lists both sides' commitments:

| Partner gives | You give |
|---|---|
| 30-minute working session every week for 12 weeks | Direct line to the founder and engineers |
| Access to a real data sample within 14 days | Roadmap influence on the agreed problem only |
| A named executive sponsor who attends the kickoff and the week-12 review | Discounted pricing (see Step 6) |
| Case study or reference rights if success criteria are met | Locked price for the first annual term |
| Decision on annual conversion by week 12 | |

Charge for it. A paid design partnership at 40 to 60% of target list price [Assumption] filters out curiosity. If an account will not pay anything, record it at evidence level 3, not 4.

**Step 6. Set the pricing hypothesis.** Owner: Founder. SLA: before the first proposal.

1. Choose a value metric that scales with the buyer's pain, not your cost: per entity reconciled, per contract reviewed, per seat only if value scales with users.
2. Set three anchors: a floor (cost to serve x 5 [Assumption]), a target (10 to 20% of quantified annual pain [Assumption]), and a stretch.
3. Quote the target in every proposal. Track the response in CRM as `Price_Response__c` = Accepted / Negotiated down / Rejected on price / Rejected other.

If more than 70% accept without negotiation, you are underpriced; raise the target 25% for the next five proposals. If more than 50% reject on price, the pain is smaller than the PSI suggested or the value metric is wrong.

**Step 7. Test channels in parallel.** Owner: GTM hire. SLA: 2 weeks per channel test.

Minimum test sizes: cold outbound 400 contacts (signal: qualified conversations per 100), founder network 30 intros (share reaching PSI >= 10), partner referral 5 briefed partners (referred conversations in 30 days). Discount network results: warm intros convert better and tell you less about the market.

**Step 8. Run paid pilots with written success criteria.** Owner: Founder plus GTM engineer. SLA: 30 to 60 day pilot window.

Every pilot has three numeric success criteria, agreed by the executive sponsor in writing before kickoff, for example: "Month-end close reconciliation time reduced from 4 days to under 2 days, on at least 80% of transactions, with zero material errors found by the auditor." Add a pre-agreed conversion clause: if criteria are met, the account converts to an annual contract at the stated price.

**Decision gate 2 (pilot end):** criteria met and annual signed (L5), criteria met but not signed (investigate: wrong buyer or wrong price), criteria missed (product gap; do not discount to rescue it).

**Step 9. Apply kill criteria at day 90.** Owner: Founder, reviewed with the board or lead investor.

| Signal at day 90 | Decision |
|---|---|
| 3+ accounts at L4 or higher, cycle under 75 days | Double down: this cell becomes the beachhead |
| 1 to 2 accounts at L4, rest at L2 to L3 | Extend 45 days with a changed variable (persona or price), one change only |
| 0 accounts at L4, PSI average under 8 | Kill the cell |
| L4 accounts exist but all came from founder network | Extend with a cold-only rule for 45 days |

**The evidence ladder**

| Level | Buyer commitment | What it proves | Target before Series A |
|---|---|---|---|
| L0 | Opinion ("interesting") | Nothing | Ignore |
| L1 | Problem confirmed, PSI >= 10 | Pain exists | 30+ |
| L2 | Second meeting with an additional stakeholder | Pain is organizational, not personal | 15+ |
| L3 | Shares real data or grants system access | Trust and urgency | 10+ |
| L4 | Pays for a pilot or design partnership | Budget exists | 6+ |
| L5 | Converts to annual contract | Value delivered at target price | 4+ |
| L6 | Takes a reference call from a stranger | Value is visible and defensible | 3+ |
| L7 | Expands or refers a new account unprompted | Repeatable word of mouth | 1+ |

## 5. Example messaging

**Problem-discovery cold email (cell C1, controller persona).** Under 90 words.

> Subject: month-end at {{company}}
>
> {{first_name}}, I'm researching how finance teams at {{employee_band}}-person SaaS companies handle revenue reconciliation between {{billing_system}} and the GL. I'm not selling anything yet. I'm building in this space and want to understand where the hours actually go.
>
> Would you give me 20 minutes to walk me through your last close? I'll share an anonymized summary of what 20 controllers told me.
>
> {{founder_name}}, founder, {{startup}}

*Why it works:* asks for past behavior, offers a peer benchmark as the trade, and the billing-system variable proves you did homework.

**Design-partner invitation (after a PSI >= 12 call).**

> {{first_name}}, you described {{pain_quote}} costing roughly {{hours_per_month}} hours a month. We're taking 6 design partners for a 12-week program on exactly that. You'd commit a weekly 30 minutes and a data sample; we'd commit engineering time and a locked price of {{partner_price}} for year one. If we hit {{success_metric}} by week 12, you convert to annual. If we don't, you owe nothing further. Worth a 20-minute call with {{exec_sponsor_title}}?

*Why it works:* uses the buyer's own words and numbers, makes the give-get symmetric, and pulls the economic buyer in before work starts.

**Pilot conversion note to the executive sponsor (week 10).**

> {{sponsor_name}}, two weeks from the review. Against the criteria you signed: close time {{baseline_days}} to {{current_days}} days, match rate {{match_rate}}, {{errors}} auditor findings. If that holds, the agreement converts to annual at {{annual_price}} on {{date}}. Anything that would stop that I should know about now?

*Why it works:* restates the agreed criteria with data and surfaces blockers 14 days early, while there is still time to address them.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| PSI scoring from transcripts | LLM extracts the 5 dimensions with supporting quotes as JSON; writes to CRM | Founder audits 1 in 5 scores weekly; recalibrate prompt if drift exceeds 2 points | Model scores enthusiasm as pain; the gate becomes meaningless |
| Evidence-level updates | Workflow sets `Evidence_Level__c` on stage change, meeting attendee count, pilot invoice paid | Founder confirms L4+ manually | Inflated ladder counts mislead the board |
| Pilot health monitoring | Daily job compares pilot usage to success criteria; Slack alert if trend misses by 20%+ | GTM engineer calls the champion within 48 hours of an alert | Alert fatigue if thresholds are not tuned |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target |
|---|---|---|
| Qualified conversation rate | Conversations with PSI >= 10 / contacts sequenced x 100 | 3 to 6 per 100 contacts [Assumption] |
| High-pain share | Calls with PSI >= 10 / total discovery calls | 40%+ to pass gate 1 [Assumption] |
| Multi-stakeholder rate | Accounts reaching L2 / accounts at L1 | 50%+ [Assumption] |
| Design partner activation | Partners hitting weekly session + data access by day 14 / partners signed | 80%+ [Assumption] |

**Lagging indicators**

| Metric | Formula | Target |
|---|---|---|
| Pilot-to-paid conversion | Annual contracts signed / pilots completed | 60%+ [Assumption] |
| Price realization | Average signed ACV / target ACV in hypothesis | 85%+ [Assumption] |
| Time to L4 | Median days from first call to paid commitment | Under 75 days for mid-market [Assumption] |
| Reference density | L6 accounts / L5 accounts | 50%+ [Assumption] |

**Worked example of cell economics.** A cell produced 400 contacts sequenced, 18 calls with PSI >= 10 (4.5 per 100), 9 at L2, 5 at L3, 3 paid pilots at $12k, 2 annual conversions at $32k. Pilot-to-paid = 2 / 3 = 67%. Price realization = $32k / $35k target = 91%. Founder hours spent on the cell: 40 discovery calls x 1.5 hours (with prep and notes) + 3 pilots x 20 hours = 120 hours. That is 60 founder hours per annual customer, a number you will later compare against what an AE costs per closed deal.

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Friendly-fire validation | High PSI scores, zero cold conversions | Most calls came from founder network and investors | Require 60%+ of gate-1 calls from cold channels |
| Custom-build trap | Each design partner wants a different feature; roadmap fragments | Give-get not written; "roadmap influence" left open-ended | Partnership agreement scopes influence to the agreed problem only |
| Zombie pilots | Pilots running past day 60 with no decision | No written success criteria or conversion clause | No pilot starts without sponsor-signed criteria and a conversion date |
| Underpricing to learn | Every proposal accepted instantly; later price increases cause churn | Fear of rejection, pricing at cost-plus | Track `Price_Response__c`; raise target if acceptance exceeds 70% |
| Too many cells | 8 cells, 5 calls each, no statistical signal anywhere | Reluctance to choose | Cap at 4 active cells; minimum 15 calls per cell before judging |
| Champion mistaken for buyer | Enthusiastic manager, deal dies at budget review | No budget owner identified before L3 | PSI budget-owner dimension must score 2+ before a pilot is offered |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Ledgerline** is a seed-stage startup (6 people, $3.2M raised [Assumption]) building AI-assisted revenue reconciliation. Burn is $190k/month [Assumption].

**Register.** The founder picked 4 cells:

| Cell | Problem | Persona | Channel |
|---|---|---|---|
| C1 | Billing-to-GL reconciliation | Controller, SaaS 150 to 800 employees | Cold outbound |
| C2 | Same | Controller, SaaS 150 to 800 employees | Accountant partner referral |
| C3 | Intercompany reconciliation | AP manager, manufacturing 500 to 2,000 employees | Cold outbound |
| C4 | Audit prep evidence collection | VP Finance, pre-IPO SaaS | Founder network |

**Weeks 1 to 4 (gate 1).**

- C1: 410 contacts, 19 calls, 9 with PSI >= 10 (47%), 4 named budget owners. Passed.
- C2: 6 accounting firms briefed, 3 referrals, all PSI >= 11. Too few to judge; extended.
- C3: 400 contacts, 16 calls, 8 with PSI >= 10 (50%). Passed on pain.
- C4: 14 calls, PSI average 7.1. VPs cared, but audit prep is an annual event, so frequency scored 0 to 1. Killed.

**Weeks 5 to 12.** Ledgerline signed 7 design partners: 4 from C1, 2 from C3, 1 from C2. Partners paid $9k for 12 weeks (target annual ACV $36k [Assumption]).

**What went wrong.**

1. *C3 stalled at L3.* Both manufacturing partners ran on-premises ERPs. Data access took 7 and 9 weeks through IT security review, eating most of the pilot window. Pain was real; access cost was not in the hypothesis. The cell was killed at day 90 with a note to revisit after a cloud-ERP connector exists.
2. *One C1 partner churned at week 8.* The founder had agreed to a custom approval workflow outside the agreed problem; core matching accuracy slipped and the sponsor stopped attending. Afterward, every agreement capped scope to the written problem statement.
3. *Pricing was low.* All 4 C1 proposals at $36k were accepted with no negotiation. The next 5 proposals went out at $45k; 3 accepted, 1 negotiated to $40k, 1 rejected on price.

**Outcome at day 150.** 4 annual contracts from C1 (average ACV $39.5k), 1 from C2 at $42k. Pilot-to-paid in C1 was 3 of 4 pilots started (75%), plus one cold C1 account that went straight to an annual contract. Median time to L4 in C1 was 52 days. Two customers took reference calls (L6). Ledgerline's Series A narrative became: "Controllers at 150 to 800 person SaaS companies, reached by cold outbound, converting at $40k ACV with a 52-day path to paid commitment." That is a falsifiable, fundable claim, and it set up the ICP work in [02](02-icp-development-and-segmentation.md).

## 10. Reusable template

Standalone file: [../templates/01-hypothesis-register-and-evidence-ladder.md](../templates/01-hypothesis-register-and-evidence-ladder.md)

```yaml
# Hypothesis register: one block per cell. Review every Monday.
cells:
  - id: C1
    status: active            # active | extended | killed | beachhead
    problem: "{{problem statement in buyer language}}"
    persona: "{{title}} at {{industry}}, {{employee_band}} employees"
    channel: "{{cold outbound | network | partner | community}}"
    falsifiable_claim: >
      {{persona}} experiences {{problem}} at least {{frequency}},
      costing {{quantified cost}}, and will pay {{price range}}.
      {{channel}} produces {{N}} qualified conversations per 100 contacts.
    pricing:
      value_metric: "{{per entity | per contract | per seat}}"
      floor: {{cost_to_serve_x5}}
      target: {{pct_of_quantified_pain}}
      stretch: {{stretch}}
    gate_1:                   # end of week 4
      min_calls: 15
      pass_if: "share PSI>=10 >= 40% AND budget_owners_named >= 3"
    kill_criteria:            # day 90
      double_down: "3+ accounts at L4+, cycle < 75 days"
      extend_once: "1-2 accounts at L4; change ONE variable"
      kill: "0 accounts at L4 OR average PSI < 8"
    evidence_counts: {L1: 0, L2: 0, L3: 0, L4: 0, L5: 0, L6: 0, L7: 0}
    notes: ""
```

The standalone file adds the per-account evidence tracker (account, cell, PSI, budget owner, level, pilot criteria, conversion date, price response).

## Related playbooks

- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): turn the winning cell into a scored ICP.
- [03 · TAM and SAM modeling](03-tam-and-sam-modeling.md): size the beachhead before you commit the company to it.
- [04 · Signal-based outbound](04-signal-based-outbound.md): scale the channel that passed the test.
- [08 · Founder-led to repeatable sales](08-founder-led-to-repeatable-sales.md): what to do once 5+ customers look alike.
- [14 · GTM experimentation](14-gtm-experimentation.md): the statistical discipline behind cell tests.
