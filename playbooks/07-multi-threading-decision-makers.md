# 07 · Multi-threading decision-makers

> Deals are not lost in the meetings you attend but in the ones you are not invited to, so measure buying-group coverage by role and depth, and refuse to forecast deals that only one person is carrying.

| | |
|---|---|
| **Owner** | AE (coverage), Sales Manager (inspection), RevOps (scoring and forecast rules) |
| **Time to first signal** | 2 weeks to baseline thread coverage on open pipeline; one quarter to read the win rate impact |
| **Best fit stage** | Any team selling ACV above $30,000 [Assumption] or into 3+ person buying groups |
| **Primary metric** | Win rate by thread coverage band at Stage 3 |

## 1. The business problem

Most B2B purchases above a modest size involve several people who can say no and one or two who can say yes. A single-threaded deal depends on one person's influence, availability and job security. When that person goes on leave, changes roles, or loses an internal budget fight, the deal dies quietly and shows up in the forecast as "slipped."

Single-threading is also a forecasting problem. A rep with one enthusiastic contact reports high confidence because the only person they talk to is enthusiastic. The CRO sees a Stage 4 deal at 60% probability that is really a coach with no authority.

The cost compounds:

```
Expected_value_lost = Pipeline × (Win_rate_multithreaded − Win_rate_singlethreaded)
```

On $6 million of Stage 3+ pipeline, if multi-threaded deals win at 32% and single-threaded deals at 14% [Assumption], every 10 points of pipeline you move from single to multi-threaded is worth 0.10 × 6,000,000 × (0.32 − 0.14) = $108,000 of expected bookings, with no new pipeline required.

The fix is not "talk to more people." It is a defined buying group per deal type, a target number of engaged roles per stage, a definition of engaged that cannot be gamed, and a forecast rule that enforces it.

## 2. When to use this (and when not to)

**Use it when:**
- Your ACV is high enough that a buying group exists: typically $30,000+, or any deal that requires security, legal or procurement review.
- Your win rate drops sharply between Stage 3 and close, or slip rates are high.
- Deals have stalled after a champion left or was overruled.
- You sell a cross-functional product (data, security, AI platforms) where the user, the budget owner and the technical approver are different people.

**Do not use it when:**
- You sell transactional deals under about $15,000 [Assumption] decided by one person. Adding threads adds cycle time without changing outcomes.
- The champion has explicitly asked you not to go around them and you have no legitimate reason (security, procurement) to do so. Going around a strong champion without their knowledge destroys the deal you are trying to protect. Work through them.
- You have no map of who typically buys. Build it first from closed-won data (section 4, step 1).

## 3. Required data and technology

### Data inputs

| Field (CRM API name) | Source | Refresh cadence | Owner |
|---|---|---|---|
| `OpportunityContactRole.Role` (Salesforce standard; HubSpot deal-contact association labels) with values: economic_buyer, champion, technical_evaluator, user, blocker, procurement, legal, security | AE | On change | AE |
| `Contact_Depth__c` on the contact role (0 to 3) | Computed from activity, overridable by AE with a note | Nightly | RevOps |
| `Last_Two_Way_Touch__c` | Activity capture (Gong, Einstein Activity Capture, People.ai, HubSpot) | Nightly | RevOps |
| `Thread_Coverage__c` (0 to 1) | Computed (section 4) | Nightly | RevOps |
| `Champion_Tested__c`, `Champion_Tests_Passed__c` (access, information, action, candor) | AE, verified by manager | On test | AE |
| `Blocker_Identified__c`, `Blocker_Plan__c` | AE | Weekly | AE |
| `EB_Engaged_Date__c` | Calendar and call data | Nightly | RevOps |
| Meeting attendees and speaking time | Gong or Chorus | Per call | RevOps |
| Closed-won and closed-lost buying groups | Historical opportunity contact roles | Quarterly | RevOps |

**Depth definitions.** Depth must come from evidence, not from adding a name.

| Depth | Definition | Evidence |
|---|---|---|
| 0 | Named only | Contact role exists, no interaction |
| 1 | One-way | We emailed or they attended a large meeting without speaking |
| 2 | Two-way, recent | Reply, 1:1 meeting, or spoke on a recorded call in the last 21 days [Assumption] |
| 3 | Advocating | Took an action for the deal: introduced someone, shared an internal document, scheduled an internal meeting, approved a step |

### Tech stack

| Layer | Example tools | Build vs buy note |
|---|---|---|
| CRM | Salesforce (OpportunityContactRole), HubSpot (association labels) | Buy. Add the depth and test fields. |
| Activity capture | Gong, Chorus, Einstein Activity Capture, People.ai | Buy. Depth scoring without automatic capture becomes a self-report exercise. |
| Scoring | dbt model in the warehouse, or CRM formula and flow | Build. Keep role weights in a seed table you can tune. |
| Org research | Sales Navigator, ZoomInfo, Clay | Buy. Used to find missing roles. |
| Forecast | Clari, Salesforce Forecasting, or a sheet | Either. The rule matters more than the tool. |
| Content | Persona one-pagers in your enablement tool | Build. |

## 4. Execution workflow

**Buying group by role.** Calibrate titles to your product; the roles are stable.

| Role | Typical titles (data platform example) | What they need to say yes | What makes them say no |
|---|---|---|---|
| Economic buyer | CDO, CIO, VP Data | ROI inside their budget cycle; strategic fit; low career risk | Unclear payback; competing priority for the same budget |
| Champion | Head of Data Platform, Director of Data Engineering | A personal win: a problem solved that they own | Losing face internally; implementation risk |
| Technical evaluator | Staff data engineer, architect | Works with the stack; no new operational burden | Integration gaps; performance; "we could build this" |
| User | Analysts, data stewards | Less manual work; easy adoption | Another tool to learn |
| Blocker | Owner of a competing internal build or incumbent tool | Preserved status or scope | Their project is replaced |
| Procurement | Category manager | Fair price, standard terms, vendor viability | Price outside benchmark; non-standard terms |
| Legal | Commercial counsel | Acceptable liability, IP and data terms | One-sided terms; AI output ownership questions |
| Security | CISO, security architect | Controls, data handling, model training policy | Data leaving region; training on customer data |

**Thread-count targets by stage.** A thread counts only at depth 2 or higher.

| Stage | Minimum engaged threads [Assumption] | Required roles at depth 2+ | Exit criterion |
|---|---|---|---|
| 1. Discovery | 2 | Champion candidate | Pain and owner confirmed |
| 2. Solution validation | 3 | Champion, technical evaluator | Technical success criteria in writing |
| 3. Business case | 4 | Champion, technical evaluator, economic buyer | EB agrees the problem is worth solving this year |
| 4. Procurement and legal | 6 | Above plus security, procurement, legal | Paper in redlines; security review started |
| 5. Commit | 6 | EB at depth 3 | Verbal from EB; signature date in MAP |

For ACV above $150,000, add one thread per stage from Stage 2 onward [Assumption].

**Thread coverage score.** Weighted by role importance for the current stage:

```
Thread_Coverage = Σ (Role_weight_r × Depth_r / 3) / Σ Role_weight_r     over the deal's buying-group roles (procurement and legal join at Stage 4)
Role weights [Assumption]: economic_buyer 0.30, champion 0.30, technical_evaluator 0.20,
                           security 0.10, user 0.10 (procurement and legal 0.05 each at Stage 4+)
```

Worked example, Stage 3 deal with champion at depth 3, EB at depth 1, technical evaluator at depth 2, user at depth 2, security at depth 0:

```
(0.30×3/3 + 0.30×1/3 + 0.20×2/3 + 0.10×2/3 + 0.10×0/3) / 1.00
= 0.300 + 0.100 + 0.133 + 0.067 + 0 = 0.60
```

**Deal risk score.**

```
Deal_Risk = 100 × (1 − Thread_Coverage) + penalties
Penalties [Assumption]: single-threaded at Stage 2+: +25; EB below depth 2 at Stage 3+: +20;
                        champion untested at Stage 3+: +15; blocker identified without plan: +15
Bands: 0 to 30 low, 31 to 55 medium, 56+ high
```

The example deal scores 100 × 0.40 + 20 (EB at depth 1) = 60: high risk, despite a strong champion.

**Forecast rule.** A deal cannot be in Commit if Thread_Coverage is under 0.70 or the EB is below depth 2. It cannot be in Best Case if it is single-threaded. Managers can override with a written reason, and overrides are reviewed against outcomes each quarter.

**Champion testing.** A coach likes you. A champion has power and uses it for you. Test, do not assume.

| Test | The ask | Pass | Deadline |
|---|---|---|---|
| Access | "Can you get us 30 minutes with {{EB}} to confirm the priority?" | Meeting booked | 14 days from ask |
| Information | "How did the last purchase this size get approved, and who signed?" | Specific process and names | Same call |
| Action | "Would you present the business case at your staff meeting?" | They present, or co-present | Before Stage 4 |
| Candor | "What would make this not happen?" | Names a real risk (budget, competitor, blocker) | Same call |

Rule: no deal advances past Stage 3 until the champion passes access and action.

**Steps:**

| # | Step | Owner | SLA |
|---|---|---|---|
| 1 | Pull closed-won and closed-lost opportunities from the last 4 quarters; tabulate which roles were engaged at Stage 3 and win rate by coverage band. | RevOps | One-time, 2 weeks; refresh quarterly |
| 2 | Publish the role definitions, depth definitions and stage targets. | Sales leadership | Before rollout |
| 3 | Backfill contact roles and depth on all open Stage 2+ deals. | AE | 5 business days |
| 4 | For each missing role, identify a name and an entry path: champion intro (preferred), peer-to-peer (your SE to their engineer), or exec-to-exec. | AE | Within 3 business days of the gap appearing |
| 5 | Send persona-specific value messages (section 5); never forward the champion's deck to the EB. | AE, SE | Per MAP |
| 6 | Run champion tests at discovery (information, candor) and Stage 2 to 3 (access, action). | AE | Logged within 24 hours |
| 7 | **Gate A: Stage 3 entry.** Coverage at or above 0.50 and EB engaged, or manager approval with a dated plan to reach the EB. | Sales Manager | At stage change |
| 8 | Weekly deal review sorted by Deal_Risk, highest first; each high-risk deal leaves with one named thread action. | Sales Manager | Weekly |
| 9 | **Gate B: forecast.** Apply the forecast rule at the weekly call. | RevOps, CRO | Weekly |
| 10 | Quarterly: re-fit role weights and depth windows against outcomes. | RevOps | First week of quarter |

## 5. Example messaging

**To the economic buyer, after the champion's introduction (78 words)**

> Subject: {{initiative}} and {{quarter}} priorities
>
> {{first_name}}, {{champion_name}} suggested I reach out directly. Their team estimates {{hours_lost}} engineering hours a month go to {{pain}}, roughly {{cost_estimate}} a year at loaded cost.
>
> Before we go further, I want to confirm this is a priority for {{fiscal_year}} and not just for {{champion_team}}. If it isn't, we'll pause and save everyone time.
>
> Would 25 minutes the week of {{week}} work?

Why it works: it brings the EB a number from their own team and offers to stop, which is exactly what EBs want vendors to do with low-priority projects.

**To the technical evaluator, from your SE (61 words)**

> Subject: {{stack_component}} integration, the honest version
>
> {{first_name}}, I'm the engineer on {{our_company}}'s side. {{champion_name}} mentioned you're running {{stack_component}} with {{scale_detail}}. Two things we've seen at that scale: {{known_limit}} and how we handle it. I'd rather walk you through both before you find them.
>
> 45 minutes, your environment, no slides?

Why it works: peer-to-peer, leads with a limitation, which earns more trust with engineers than any feature claim.

**Champion access test, on a call**

> "{{first_name}}, you've been clear this matters to your team. In my experience, projects like this live or die on whether {{EB_name}} sees it as theirs too. Would you be comfortable setting up 30 minutes with {{EB_name}} in the next two weeks, with you leading and me supporting? If that's hard to get, that tells us something important too."

Why it works: it frames the ask as protecting the champion's project and makes a no informative rather than awkward.

**To security, early (LinkedIn or email)**

> {{first_name}}, {{champion_name}} is evaluating {{our_company}} for {{use_case}}. Rather than land a questionnaire on you at the end, here is our trust package now: SOC 2 Type II, data flow diagram, and our policy on model training with customer data. Who on your team should own the review?

Why it works: it turns security from a late-stage blocker into an early thread, on security's terms.

**To users (in-product or email, after a pilot)**

> {{first_name}}, you've run {{task_count}} {{tasks}} in the pilot. Two questions, one line each is fine: what saved you the most time, and what would stop you using it daily?

Why it works: user feedback becomes the champion's evidence and surfaces adoption risk before the EB hears about it.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Depth scoring | Nightly job from email, calendar and call data mapped to contact roles | AE can override with a note; manager reviews overrides | Counting a CC'd executive as engaged |
| Gap detection | Compare required roles by stage to depth 2+ roles; create a task for each gap | AE chooses the entry path | Blind outreach that goes around the champion |
| Missing-role research | Enrichment by title and department at the account; LLM suggests likely role holders with sources | AE confirms who actually holds the role | Contacting the wrong person or someone who left |
| Persona message drafts | LLM drafts from the deal's call notes and the persona one-pager | AE or SE edits and sends | Generic copy to the most senior person in the deal |
| Risk-sorted deal review | Dashboard sorted by Deal_Risk | Manager runs the conversation | Reps learn to game the score instead of the deal |
| Champion departure alert | Job-change monitoring on all depth 3 contacts | AE calls the account the same day | Missing the moment a deal loses its owner |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Average engaged threads at Stage 3 | Mean count of depth 2+ contact roles on Stage 3 opportunities | 4+ |
| EB engagement by Stage 3 | Stage 3 opps with EB at depth 2+ / Stage 3 opps | 70%+ |
| Champion test completion | Stage 3+ opps with access and action passed / Stage 3+ opps | 80%+ |
| Single-threaded share of pipeline | Stage 2+ pipeline with one engaged thread / Stage 2+ pipeline | Under 15% |

**Lagging indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Win rate by coverage band | Won / Closed, grouped by Stage 3 coverage (under 0.5, 0.5 to 0.7, over 0.7) | Clear monotonic gap; top band 2x bottom |
| Slip rate | Commit deals not closed in quarter / Commit deals | Under 20% |
| Forecast accuracy | 1 − abs(Commit forecast − Actual) / Actual | Within 10% |
| Champion-loss rate | Lost or stalled deals where champion left / Lost or stalled deals | Under 10% |
| Cycle time impact | Median days to close, multi vs single-threaded | No more than 15% longer for multi |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Name padding | Contact roles jump, win rate does not | Counts based on names, not evidence | Only depth 2+ counts, from activity capture |
| Going around the champion | Champion goes cold after you email their boss | Threading without the champion's knowledge | Default path is champion introduction; tell the champion before any direct outreach except security and procurement |
| Same pitch to everyone | EB asks "why are you telling me this?" | Champion deck sent upward | Persona messages; EB gets cost, risk and timing, not features |
| Coach mistaken for champion | Enthusiastic contact, no movement | No champion tests | Access and action tests before Stage 4 |
| Blocker ignored | Late "we're building this ourselves" | Blocker not mapped, or avoided | Name blockers by Stage 2; meet them with the SE; give them a role in the project |
| Over-threading small deals | Longer cycles on simple deals | Targets applied regardless of ACV | Stage targets scale by ACV; under $15,000, two threads |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Pallas Data** sells an AI data governance platform to enterprise data teams. Average ACV $140,000 [Assumption]; 9 AEs.

**Baseline.** RevOps pulled 118 closed opportunities from the prior four quarters that reached Stage 3 and scored coverage at the Stage 3 entry date from activity history.

| Coverage at Stage 3 | Closed | Won | Win rate |
|---|---|---|---|
| Under 0.50 | 52 | 7 | 13% |
| 0.50 to 0.70 | 41 | 12 | 29% |
| Over 0.70 | 25 | 11 | 44% |

44% of Stage 3 deals had entered with coverage under 0.50. Twelve of the 45 losses in that band were tagged "champion left or reorganized."

**Rollout (quarter 1).** Role and depth definitions published, open pipeline backfilled in a week, Gate A and the forecast rule enforced from week 3. Managers ran the weekly review sorted by Deal_Risk.

**Results after two quarters.** Share of Stage 3 deals entering under 0.50 fell from 44% to 21%. Stage 3 to close win rate went from 25% (30 of 118) to 31%. On $11.2 million of Stage 3 pipeline per half-year, that is 0.06 × 11,200,000 = $672,000 of additional expected bookings. Commit forecast accuracy improved from 74% to 89%.

**What went wrong.**
1. **Name padding in month 1.** Contact roles per deal rose from 2.1 to 5.4 in two weeks, because the first version counted depth 1. RevOps changed the definition to depth 2+ from activity capture; the average settled at 3.6.
2. **A champion revolt.** One AE emailed a CDO directly after the champion delayed the intro. The champion stopped responding and a $210,000 deal was lost. The rule became: tell the champion first, give them 5 business days, then escalate with their knowledge.
3. **Cycle time grew 11 days** on deals under $40,000, where the full targets added meetings without changing win rates. Pallas adopted the ACV scaling rule in quarter 2.

## 10. Reusable template

Buying group scorecard. One per opportunity at Stage 2 and later. Download: [07-buying-group-scorecard.md](../templates/07-buying-group-scorecard.md)

```markdown
# Buying group scorecard: {{opportunity_name}}
Stage: {{stage}} | ACV: {{acv}} | AE: {{ae}} | Updated: {{date}}

## Coverage
| Role | Weight | Name | Title | Depth (0-3) | Last two-way touch | Evidence | Next action | Owner | Due |
|---|---|---|---|---|---|---|---|---|---|
| Economic buyer | 0.30 | | | | | | | | |
| Champion | 0.30 | | | | | | | | |
| Technical evaluator | 0.20 | | | | | | | | |
| User | 0.10 | | | | | | | | |
| Security | 0.10 | | | | | | | | |
| Procurement (Stage 4+) | 0.05 | | | | | | | | |
| Legal (Stage 4+) | 0.05 | | | | | | | | |
| Blocker | n/a | | | | | | Plan: | | |

Thread_Coverage = Σ(weight × depth / 3) / Σ(weights of roles in scope at this stage; procurement and legal from Stage 4) = ____
Engaged threads (depth 2+) = ____  Stage target = ____

## Champion tests
| Test | Ask made (date) | Result | Pass/Fail |
|---|---|---|---|
| Access: EB meeting within 14 days | | | |
| Information: how purchases this size are approved | | | |
| Action: presents business case internally | | | |
| Candor: names a real risk | | | |

## Risk
| Item | Points |
|---|---|
| 100 × (1 − Thread_Coverage) | |
| Single-threaded at Stage 2+ (+25) | |
| EB below depth 2 at Stage 3+ (+20) | |
| Champion untested at Stage 3+ (+15) | |
| Blocker without plan (+15) | |
| **Deal_Risk** (0-30 low, 31-55 medium, 56+ high) | |

Forecast eligibility: Commit requires coverage 0.70+ and EB depth 2+. Best Case requires 2+ engaged threads.

## Persona messages sent
| Role | Message angle | Date | Response |
|---|---|---|---|
```

## Related playbooks

- [06 · Enterprise account penetration](06-enterprise-account-penetration.md): mapping across business units, not just within one deal.
- [08 · Founder-led to repeatable sales](08-founder-led-to-repeatable-sales.md): founders often multi-thread by instinct; this makes it teachable.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): Stage 3 to close conversion is where thread coverage shows up.
- [12 · AI-powered prospect research](12-ai-powered-prospect-research.md): finding who holds each role.
- [14 · GTM experimentation](14-gtm-experimentation.md): testing the stage targets and weights.
