# Template 08 · Sales process canvas

Companion to [playbooks/08-founder-led-to-repeatable-sales.md](../playbooks/08-founder-led-to-repeatable-sales.md). Fill this in from the founder's recorded calls before the first AE starts. Thresholds are starting points marked [Assumption]; set your own before the data arrives.

## 1. Sales process: {{company}} v{{version}}, owner {{name}}, last updated {{date}}

| Stage | Buyer exit criteria (all required) | CRM evidence | Required artifact | Historical conversion to Won |
|---|---|---|---|---|
| 1 Discovery | Pain quantified in buyer's numbers; ICP tier A or B; meeting booked with a second stakeholder | `Metrics__c`, second contact role on opp | Discovery notes in standard format | {{%}} |
| 2 Solution validation | Demo on buyer's own use case; champion identified and tested | `Champion__c`, `Champion_Tested__c` | Champion action log | {{%}} |
| 3 Business case | Economic buyer met by the rep; decision criteria confirmed in writing | `Economic_Buyer__c`, `EB_Met__c` | Business case doc | {{%}} |
| 4 Technical and security | Security questionnaire returned; integration confirmed by buyer's technical owner | Security review date | Security packet | {{%}} |
| 5 Proposal and negotiation | Mutual action plan signed with dated steps; paper process mapped | MAP link, `Paper_Process__c` | Mutual action plan | {{%}} |
| 6 Closed Won | Signed order form | Contract attached | Handoff doc to CS | 100% |

## 2. Discovery guide

| # | Must-ask question | Disqualifying answer | Appeared in won calls | Appeared in lost calls |
|---|---|---|---|---|
| 1 | {{question}} | {{answer}} | {{x of 10}} | {{x of 10}} |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |

Top 3 proof points that moved buyers: 1. {{ }} 2. {{ }} 3. {{ }}

Demo path used in winning calls (in order, with what to skip): {{ }}

## 3. Discovery scorecard (score 1 to 5 per call)

| Item | 1 | 3 | 5 | Score |
|---|---|---|---|---|
| Pain quantified | No numbers | Rep's estimate | Buyer's own numbers, confirmed | |
| Decision process | Unknown | Partially described | Steps, people and dates named | |
| Economic buyer | Unknown | Title known | Named person, budget line known | |
| Next step | None | Undated | Dated, with a second stakeholder | |
| Talk ratio | Rep over 70% | 50 to 70% | Under 50% | |

Certification: 3 consecutive discovery calls averaging 4+.

## 4. Ramp plan

| Phase | Weeks | Activity | Gate |
|---|---|---|---|
| Shadow | 1 to 2 | Attend 8 to 10 founder calls; write notes in standard format | 4 of last 5 notes capture exit-criteria evidence |
| Reverse shadow | 3 to 6 | AE leads, founder silent unless asked | 3 consecutive calls scored 4+ |
| Certification | 6 to 8 | Demo path plus mock pricing negotiation | Pass both |
| Solo | 8+ | Founder joins Stage 3+ only on written request | Monthly `Founder_Involvement__c` review |

## 5. Commercial rules

- Discount authority: AE up to {{10%}}, founder up to {{20%}}, above requires {{CEO/CFO}} [Assumption]
- Every discount trades for: {{multi-year | prepayment | case study | volume}}
- Comp: OTE {{$}}, split {{50/50}}, quota {{$}}, commission rate {{variable / quota}}, accelerator {{1.5x above 100%}}, ramp {{0, 0, 0, 33%, 66%, 100%}}, clawback {{90 days}}

## 6. Meeting cadence

| Meeting | Day | Length | Scope | Rule |
|---|---|---|---|---|
| Pipeline review | Monday | 45 min | All opps closing this quarter | No dated next step, move the opp out |
| Deal review | Thursday | 30 min | 2 deals at Stage 3+ | One dated action per MEDDPICC gap |
| Loss review | Monthly | 60 min | All Closed Lost | Validate loss reason against recording |
| Forecast | Weekly | Written | Commit, best case, pipeline | Commit needs EB met, paper process, dated MAP |

## 7. Repeatability gate (review quarterly; all must be true)

| Threshold | Formula | Target | Actual | Pass |
|---|---|---|---|---|
| Non-founder closers | AEs with 4+ wins at involvement None or Exec sponsor call | 2+ [Assumption] | | |
| Relative win rate | AE win rate / founder win rate, same tier | 70%+ [Assumption] | | |
| Relative cycle | AE median cycle / founder median cycle | 1.3x or less [Assumption] | | |
| ACV integrity | AE average ACV / founder average ACV | 0.8 to 1.2 [Assumption] | | |
| Pipeline independence | Non-founder-sourced pipeline / total pipeline | 50%+ [Assumption] | | |
| Forecast accuracy | abs(Commit - Actual) / Actual | Within 15%, 2 quarters [Assumption] | | |
