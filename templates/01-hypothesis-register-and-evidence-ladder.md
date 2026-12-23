# Template 01 · Hypothesis register and evidence ladder

Companion to [playbooks/01-zero-to-one-gtm-strategy.md](../playbooks/01-zero-to-one-gtm-strategy.md). Copy into a shared doc or sheet. Review every Monday. Thresholds are starting points marked [Assumption]; adjust them before the data arrives, never after.

## Part A: Hypothesis register (one block per cell, max 4 active)

```yaml
cells:
  - id: C1
    status: active            # active | extended | killed | beachhead
    owner: "{{founder}}"
    start_date: "{{YYYY-MM-DD}}"
    problem: "{{problem statement in buyer language}}"
    persona: "{{title}} at {{industry}}, {{employee_band}} employees"
    channel: "{{cold outbound | network | partner | community}}"
    falsifiable_claim: >
      {{persona}} experiences {{problem}} at least {{frequency}},
      costing {{quantified cost}}, and will pay {{price range}}.
      {{channel}} produces {{N}} qualified conversations per 100 contacts.
    pricing:
      value_metric: "{{per entity | per contract | per seat}}"
      floor: "{{cost_to_serve x 5}}"            # [Assumption]
      target: "{{10-20% of quantified annual pain}}"  # [Assumption]
      stretch: "{{stretch price}}"
    test_size:
      accounts: 150
      contacts: 400
      min_discovery_calls: 15
    gate_1:                   # end of week 4
      pass_if: "share of calls with PSI >= 10 is 40%+ AND budget owners named >= 3"  # [Assumption]
    kill_criteria:            # day 90
      double_down: "3+ accounts at L4+, median cycle < 75 days"
      extend_once: "1-2 accounts at L4; change ONE variable (persona or price) for 45 days"
      kill: "0 accounts at L4 OR average PSI < 8"
      network_only: "L4 accounts all from founder network -> extend 45 days, cold-only"
    evidence_counts: {L1: 0, L2: 0, L3: 0, L4: 0, L5: 0, L6: 0, L7: 0}
    decision_log: []          # date, decision, reason, who decided
```

## Part B: Pain Severity Index (score within 24 hours of each call)

| Dimension | 0 | 1 | 2 | 3 | Score |
|---|---|---|---|---|---|
| Frequency | Rare | Quarterly | Monthly | Weekly or more | |
| Cost of status quo | Not quantified | Hours, low-paid staff | Days, senior staff | Revenue, audit or compliance exposure | |
| Current workaround spend | None | Spreadsheet | Headcount allocated | Paid tool or contractor | |
| Budget owner identified | No | "Probably my boss" | Named person | Named person with known budget line | |
| Urgency trigger | None | Vague | Dated event within 12 months | Dated event within 90 days | |
| **PSI total (0 to 15)** | | | | | |

Supporting quote for each score: paste the transcript line.

## Part C: Evidence ladder definitions

| Level | Buyer commitment | CRM rule for `Evidence_Level__c` |
|---|---|---|
| L0 | Opinion | Default |
| L1 | Problem confirmed, PSI >= 10 | PSI field >= 10 |
| L2 | Second meeting with an additional stakeholder | 2+ meetings and 2+ distinct contacts attended |
| L3 | Shares real data or grants access | Manual check: data received date populated |
| L4 | Pays for pilot or design partnership | Pilot invoice paid |
| L5 | Annual contract | Closed-won, term >= 12 months |
| L6 | Reference call with a stranger | Reference log entry |
| L7 | Expansion or unprompted referral | Expansion opp or referral source populated |

## Part D: Per-account tracker

| Account | Cell | PSI | Budget owner (name, title) | Evidence level | Pilot success criteria (3, numeric) | Conversion date | Price quoted | Price response | Next step and date |
|---|---|---|---|---|---|---|---|---|---|
| {{account}} | C1 | {{0-15}} | {{name, title}} | L{{0-7}} | 1. {{ }} 2. {{ }} 3. {{ }} | {{date}} | {{$}} | Accepted / Negotiated / Rejected-price / Rejected-other | {{ }} |

## Part E: Design partner agreement checklist

- [ ] Problem statement in one paragraph; roadmap influence limited to it
- [ ] Weekly 30-minute session for 12 weeks, named attendee
- [ ] Data sample or system access within 14 days
- [ ] Executive sponsor named; attends kickoff and week-12 review
- [ ] Three numeric success criteria signed by the sponsor
- [ ] Partner price and locked year-one annual price
- [ ] Conversion clause: criteria met means annual contract on {{date}}
- [ ] Reference and case study rights on success
