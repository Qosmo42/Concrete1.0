# 06 · Enterprise account penetration

> An enterprise is not one customer but a portfolio of business units with separate budgets, so land where you can prove value fastest and plan the route to the next three budgets before the first contract is signed.

| | |
|---|---|
| **Owner** | Enterprise AE (account plan), with SE, CSM and an assigned executive sponsor |
| **Time to first signal** | 90 days from land to first value proof; 6 to 9 months to second business unit |
| **Best fit stage** | Series A onward, once you have 3+ referenceable mid-market or enterprise customers |
| **Primary metric** | Account penetration: current ARR / modeled account potential |

## 1. The business problem

Enterprise deals look like the biggest prize in the funnel and are often the worst-run. The common pattern: a rep sells a $90,000 pilot to one team, the team is happy, renewal is flat, and two years later the account is still $90,000 while four other business units bought a competitor. Nobody mapped the account, so nobody knew the other budgets existed.

The math is simple. If an account has $1.2 million of potential and you hold $120,000, you are at 10% penetration with 90% whitespace. Most of the account's value sits in budgets you never sold to.

```
Account_Potential = Σ over (business unit × use case) cells of  Volume × Unit_price × Fit_probability
Penetration = Current_ARR / Account_Potential
Whitespace = Account_Potential − Current_ARR − Open_pipeline
```

Three things break enterprise penetration:
1. **No map.** The team knows its champion, not the org chart, the budget owners, or where the same problem exists elsewhere.
2. **Wrong land.** The first deal is chosen because it was inbound, not because it is the best beachhead for expansion.
3. **Process debt.** Each new business unit triggers another security review, another procurement cycle, another legal redline, each 30 to 90 days [Assumption], because nobody negotiated terms that carry across the enterprise.

## 2. When to use this (and when not to)

**Use it when:**
- Target accounts have 3+ business units or regions that buy independently.
- Your product has repeatable use cases across those units (same data type, same workflow, same persona).
- Modeled account potential is at least 5x the land deal [Assumption]. Below that, run a standard new-logo cycle.
- You can field an SE and a named executive sponsor. Enterprise penetration does not work as an AE-only motion.

**Do not use it when:**
- You have fewer than 3 referenceable customers in the segment. Enterprises want proof from peers before they expand.
- Your security posture cannot pass review (no SOC 2 Type II or equivalent, no DPA, unclear model data handling). You will land and then stall at every expansion.
- The account's buying is fully centralized through one procurement and one CIO decision. That is a single large deal, run with [07](07-multi-threading-decision-makers.md).
- Your ACV ceiling per unit is under $25,000 [Assumption]. The cost of an account plan and executive time exceeds the return; use a PLG expansion motion ([09](09-plg-plus-slg.md)).

## 3. Required data and technology

### Data inputs

| Field (CRM API name) | Source | Refresh cadence | Owner |
|---|---|---|---|
| Account hierarchy (`ParentId`, `Ultimate_Parent__c`) | ZoomInfo or D&B hierarchy, verified by AE | Quarterly | RevOps |
| `Business_Unit__c` records (custom object under Account) | Annual report segments, org charts, LinkedIn, discovery | Monthly | AE |
| `BU_Use_Case_Cell__c` (BU × use case: volume, current solution, status, potential ARR) | Discovery, customer usage data | Monthly | AE, SE |
| `Account_Potential__c`, `Account_Penetration__c` | Rollup of cells | Nightly | RevOps |
| `Exec_Sponsor_Internal__c`, `Exec_Sponsor_Customer__c` | Account plan | On change | AE |
| `MAP_Next_Milestone__c`, `MAP_Milestone_Due__c`, `MAP_Slip_Days__c` | Mutual action plan | Weekly | AE |
| `Security_Review_Status__c`, `Security_Review_Start__c` | Customer portal, trust team | Weekly | SE or Trust lead |
| `Paper_Status__c` (MSA, DPA, order form) | Legal tracker | Weekly | Deal Desk |
| Product usage by team or workspace | Product analytics, warehouse | Weekly | CSM |
| Public signals: earnings call themes, 10-K segment data, leadership changes | Public filings, investor relations pages, Sales Navigator | Quarterly | AE |

### Tech stack

| Layer | Example tools | Build vs buy note |
|---|---|---|
| CRM and hierarchy | Salesforce with account hierarchies; HubSpot parent-child associations | Buy. Add a custom BU object; standard Account does not model BUs well. |
| Org charting | Sales Navigator, ZoomInfo, Clay; manual from discovery | Buy data, build the map in CRM or a shared doc. |
| Mutual action plans | Shared Google Doc or sheet; dedicated deal-room tools | Start with a shared doc. Buy only if it saves AEs time. |
| Conversation intel | Gong, Chorus | Buy. Use for exec meeting prep and stakeholder tracking. |
| Trust center | SOC 2 report portal, pre-filled SIG Lite and CAIQ, subprocessor list | Build content; buy a trust-portal tool if review volume is high. |
| Account research | LLM over 10-K, earnings transcripts and news | Build the prompt; verify every fact before it goes into a plan. |

## 4. Execution workflow

**Step A: map the account.** Build the business unit by use case matrix. Each cell gets a status: customer, active opportunity, whitespace, not a fit, blocked (incumbent under contract or policy).

```
Cell_Potential_ARR = Annual_volume × Unit_price × Fit_probability
Fit_probability: 0.8 proven use case with peer reference, 0.5 proven elsewhere,
                 0.2 plausible but unproven   [Assumption]
```

**Step B: choose the land.** Score candidate cells 1 to 5 on each criterion, then weight:

| Criterion | Weight [Assumption] | What a 5 looks like |
|---|---|---|
| Time to measurable value | 25% | Baseline metric exists, value visible in under 90 days |
| Adjacency to other cells | 25% | Same data or workflow used in 3+ other BUs |
| Budget authority | 20% | Buyer can sign under their own approval limit |
| Sponsor quality | 15% | Leader with influence across BUs, not just their own |
| Referenceability | 15% | Team willing to present results internally |

The best land is rarely the largest cell. It is the one whose success can be told to the next three budget owners.

**Step C: negotiate for expansion at land.** Put the enterprise terms in the first contract: an MSA and DPA that cover all affiliates, pre-agreed unit pricing for additional BUs, and a security review scoped to the platform rather than the use case. This is worth giving up some first-deal discount for.

**Steps:**

| # | Step | Owner | SLA |
|---|---|---|---|
| 1 | Build BU map and whitespace matrix from public filings and discovery. | AE, with RevOps | Within 2 weeks of account assignment |
| 2 | **Gate A: worth a plan.** Account potential at least 5x land size and 3+ viable cells. Otherwise run a standard opportunity. | Sales Manager | At plan review |
| 3 | Score land candidates; pick land and the next two expansion cells. | AE, SE | Week 3 |
| 4 | Assign an internal executive sponsor; brief them with a one-page plan. | CRO | Week 3 |
| 5 | Open a mutual action plan with the champion: milestones, owners on both sides, dates, through signature and go-live. | AE | Within 5 business days of qualified opportunity |
| 6 | Start security review at technical validation, not after verbal commit. Send the trust package proactively. | SE or Trust lead | Within 2 business days of technical evaluator engagement |
| 7 | Close the land with affiliate-wide MSA, DPA and pre-agreed expansion pricing. | AE, Deal Desk | Per MAP |
| 8 | Value proof: baseline captured at kickoff, measured at day 30, 60, 90. | CSM | Day 90 readout booked at kickoff |
| 9 | **Gate B: expand.** Proceed to the next cell only when the land has a documented metric improvement and the champion will present it internally. | AE, CSM | Day 90 |
| 10 | Internal referral: champion introduces you to the next BU leader, with the readout as the agenda. | AE | Within 30 days of readout |
| 11 | Quarterly executive business review with the customer sponsor: results, roadmap, next cells. | AE, exec sponsor | Every 90 days |
| 12 | **Gate C: enterprise agreement.** When 3+ BUs are live or committed, propose a platform agreement with committed volume. | AE, CRO | At annual planning |

**Executive sponsor program rules.**
- Each internal exec covers at most 3 accounts [Assumption] and commits about 4 hours per quarter per account.
- Pairing is by peer level: your CEO or CRO to their C-suite or division president; your CTO to their CIO or CDO.
- Every exec touch has a written ask (an introduction, a planning slot, a reference) prepared by the AE 48 hours ahead.
- The exec never negotiates price in a sponsor meeting. Commercial terms stay with the AE and Deal Desk.

**Procurement and security navigation.** Sequence it in parallel, not series:

| Workstream | Typical asks | Pre-built asset | Start trigger | Typical duration [Assumption] |
|---|---|---|---|---|
| Supplier onboarding | Supplier portal registration (Coupa, Ariba), tax forms, insurance certificates, banking details | Vendor onboarding packet | Technical validation starts | 2 to 4 weeks |
| Security review | SIG Lite or CAIQ questionnaire, SOC 2 Type II report, pen test summary, SSO and access controls | Pre-filled questionnaires, trust portal | Technical evaluator engaged | 3 to 8 weeks |
| AI and data review | Whether customer data trains models, model providers and subprocessors, retention, data residency, human review of outputs | AI data-handling FAQ, subprocessor list, architecture diagram | Same as security | 2 to 6 weeks |
| Legal | MSA, DPA, liability caps, indemnities, IP in outputs | Redline playbook with pre-approved fallbacks | Business case agreed | 3 to 8 weeks |
| Procurement | Price benchmarking, multi-year terms, payment terms | Pricing justification, references | Economic buyer verbal | 2 to 4 weeks |

Run as a series, these add 12 to 28 weeks. Run in parallel, the critical path is usually the security and legal track at 6 to 8 weeks.

**Account plan cadence.**

| Cadence | Forum | Attendees | Output |
|---|---|---|---|
| Weekly | Account standup, 30 minutes | AE, SE, CSM | MAP status, slipped milestones, next touches |
| Monthly | Account plan review | AE, Sales Manager | Updated whitespace, cell statuses, risks |
| Quarterly | Customer EBR | Customer sponsor, champion, both exec sponsors | Results, next cells, roadmap input |
| Quarterly | Internal top-accounts review | CRO, top 10 account teams | Resource asks, exec sponsor assignments |
| Annually | Joint planning | Customer sponsor and BU leaders | Expansion plan aligned to their fiscal year |

## 5. Example messaging

**Executive sponsor introduction (from your CEO to their division president)**

> {{first_name}}, I'm {{ceo_name}}, CEO of {{our_company}}. Your {{land_bu}} team went live with us in {{month}} and cut {{metric}} from {{before}} to {{after}} in 90 days; {{champion_name}} presented the results to your ops council last week. I'd value 30 minutes to hear what {{customer_company}} is prioritizing for {{next_fiscal_year}}, and to make sure we are useful beyond one team. I'll bring no slides.

Why it works: peer-level, anchored on a result their own team already presented, and it asks for their priorities instead of pitching.

**Internal referral email to the second BU leader (82 words, sent after the champion's intro)**

> Subject: {{champion_name}} suggested we talk
>
> {{first_name}}, {{champion_name}} in {{land_bu}} suggested I reach out. Their team processes about {{land_volume}} {{document_type}} a month and is now handling {{pct_touchless}} with no manual keying.
>
> Your team handles {{target_volume_estimate}} {{target_document_type}}, which share most of the same fields. Your security and legal reviews are already complete under the enterprise agreement, so a pilot could start in about {{weeks}} weeks.
>
> Would you want to see {{champion_name}}'s readout first?

Why it works: it uses the internal referral, quantifies adjacency, and removes the biggest enterprise objection, process time, in one sentence.

**Mutual action plan kickoff note (to the champion)**

> {{first_name}}, attached is a draft plan from today to go-live on {{go_live_date}}. I've put your team's dates in yellow as guesses; please correct anything that's wrong. The two items that usually slip are the security questionnaire (I've sent ours pre-filled to {{security_contact}}) and legal redlines (our standard positions are on page 2). Can we review together Thursday for 20 minutes?

Why it works: it makes the plan shared rather than imposed, names where deals usually slip, and has already acted on the riskiest item.

**Note to the customer's security team**

> {{first_name}}, ahead of your review: our SOC 2 Type II report, pre-filled {{questionnaire_type}}, subprocessor list, and AI data-handling FAQ are in the trust portal at {{portal_link}}. Short version on data: customer documents are not used to train models, retention is {{retention_days}} days by default and configurable, and data stays in {{region}}. Happy to do a 30-minute architecture walkthrough if that would shorten your review.

Why it works: it answers the three questions every AI security review asks before they are asked.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Account research brief | LLM summarizes 10-K segments, earnings call themes and leadership changes, each claim with a source link | AE verifies every fact before it enters the plan | A wrong fact in front of a division president ends the relationship |
| Org chart draft | Enrichment by title and department into a BU map | AE confirms reporting lines in discovery | Titles do not reveal budget authority |
| Whitespace rollup | Nightly calculation from cell records | Monthly manager review of fit probabilities | Inflated potential that justifies over-investment |
| Security questionnaire answers | LLM drafts from an approved answer library | Trust lead approves every answer | A wrong security answer can be a contractual misrepresentation |
| MAP slip alerts | CRM flow when `MAP_Milestone_Due__c` passes without completion | AE comments with a reason within 24 hours | Alert fatigue if milestones are unrealistic |
| EBR prep pack | Usage, metrics and support tickets compiled from warehouse | CSM writes the narrative | A data dump instead of a story about their goals |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Plan coverage | Strategic accounts with a current account plan (updated in 30 days) / Strategic accounts | 100% |
| Mapped cells | Cells with status and potential / Total cells identified | 80%+ by day 60 |
| MAP adherence | Milestones completed on time / Milestones due | 75%+ |
| Security review start lag | Days from technical evaluator engagement to review start | Under 5 days |
| Exec sponsor engagement | Exec meetings held / Planned | 90%+ |

**Lagging indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Account penetration | Current ARR / Account potential | Land at 8% to 12%; 30%+ by month 24 |
| Time to second BU | Days from land close to second BU close | Under 270 days |
| Account NRR | (Starting ARR + expansion − contraction − churn) / Starting ARR, trailing 12 months | 140%+ for strategic accounts |
| Expansion cycle time | Median days, expansion opp created to close | Under 50% of land cycle |
| Paper reuse rate | Expansions closed on existing MSA and DPA / Expansions | 90%+ |

**Success criteria at 12 months:** land delivered measured value by day 90, a second BU signed, an exec sponsor meeting held each quarter, and penetration at least doubled from land.

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Stranded land | Happy team, flat renewal, no intros | Land chosen for ease, not adjacency; no expansion path agreed | Score land candidates on adjacency; agree the internal referral as part of the day 90 readout |
| Process reset | Each BU expansion takes as long as the land | Contract and security review scoped to one use case | Affiliate-wide MSA and DPA, platform-scoped security review, pre-agreed expansion pricing at land |
| Sponsor departure | Momentum stops after a reorg | Single executive relationship | Two customer execs per strategic account; refresh map after any leadership change |
| Exec sponsor theater | Your CEO shows up, pitches, nothing happens | No written ask, exec not briefed | 48-hour brief with one specific ask; AE owns follow-up |
| Plan as paperwork | Account plans updated the night before reviews | Plans do not drive weekly actions | Review MAP slippage and next touches weekly, not the document |
| Whitespace fantasy | Large potential, no pipeline | Fit probabilities set optimistically | Fit probability over 0.5 requires a peer reference in the same use case |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Sableworks** sells an AI document processing platform that extracts and validates data from logistics and finance documents, priced per document processed. **Corridor Logistics Group** is a hypothetical global logistics company with six business units.

**The map.** Potential = annual documents × $0.40 per document [Assumption] × fit probability.

| BU | Use case | Docs per year | Fit | Potential ARR | Status at start |
|---|---|---|---|---|---|
| Customs Brokerage | Commercial invoices, packing lists | 900,000 | 0.8 | $288,000 | Land candidate |
| Ocean Freight | Bills of lading | 1,200,000 | 0.8 | $384,000 | Whitespace |
| Air Freight | Air waybills | 600,000 | 0.5 | $120,000 | Whitespace |
| Contract Logistics | Receiving docs | 500,000 | 0.5 | $100,000 | Whitespace |
| Shared Services | AP invoices | 1,500,000 | 0.5 | $300,000 | Blocked: RPA vendor contract through next year |
| Claims | Claim packets | 150,000 | 0.2 | $12,000 | Not a priority |
| **Total** | | | | **$1,204,000** | |

Customs Brokerage scored highest on the land criteria: a clear baseline (minutes per customs entry), documents that share fields with Ocean and Air, and a VP who sat on the operations council.

**Timeline.**
- **Month 0:** Land at $120,000 ARR (300,000 documents committed in year 1). Penetration: 120,000 / 1,204,000 = 10%. Affiliate-wide MSA and DPA signed; expansion price locked at $0.40 per document for 24 months.
- **Month 3:** Day 90 readout: 71% of entries processed touchless, keying time per entry down from 14 to 5 minutes. Champion presented at the ops council.
- **Month 7:** Ocean Freight signed at $240,000 ARR. No new security or legal review; cycle time 64 days versus 190 for the land.
- **Month 9:** The Customs VP who sponsored the deal left. Sableworks had a second exec relationship with the COO through the EBR, which kept Air Freight alive, but the Air deal slipped 3 months.
- **Month 14:** Air Freight signed at $96,000.
- **Month 16:** Enterprise agreement proposed for Shared Services at the RPA contract end. Signed at month 19, adding $180,000.

**Outcome at month 19.** ARR $636,000, penetration 53%. Account NRR at month 12 (before Air and Shared Services): (120,000 + 240,000) / 120,000 = 300%.

**What went wrong.**
1. **Shared Services triggered a new data review**, because AP invoices contain supplier bank details, a data class the original review did not cover. It added 70 days. The platform-scoped review should have listed every data class the platform could process, not just the ones in the land.
2. **Sponsor risk was real.** The VP's departure cost a quarter on Air Freight. The fix, a second exec relationship, existed but was too thin; Sableworks now requires two customer executives on every account over $250,000 potential.
3. **The enterprise agreement gave a 28% volume discount** when the modeled break-even for Sableworks was 20%. The AE negotiated against list price instead of against the locked expansion rate.

## 10. Reusable template

Account plan. One per strategic account, reviewed monthly. Download: [06-account-plan.md](../templates/06-account-plan.md)

```markdown
# Account plan: {{account_name}}
Owner: {{ae}} | SE: {{se}} | CSM: {{csm}} | Exec sponsor: {{internal_exec}} | Updated: {{date}}

## 1. Snapshot
| Current ARR | Account potential | Penetration | Open pipeline | Whitespace | Renewal date |
|---|---|---|---|---|---|
| $ | $ | % | $ | $ | |

## 2. Business unit by use case map
| BU | Use case | Volume/yr | Unit price | Fit (0.2/0.5/0.8) | Potential ARR | Status | Owner (customer) | Budget cycle |
|---|---|---|---|---|---|---|---|---|

## 3. Land and expansion path
| Order | Cell | Land score (1-5 x weights) | Entry point | Proof needed | Target date |
|---|---|---|---|---|---|
| Land | | | | | |
| Expand 1 | | | | | |
| Expand 2 | | | | | |

## 4. Relationships
| Name | Title | BU | Role (EB, champion, technical, user, blocker, procurement, legal, security) | Last two-way touch | Strength (0-3) |
|---|---|---|---|---|---|
Customer exec sponsors (need 2): 1. ______ 2. ______

## 5. Mutual action plan (current opportunity)
| Milestone | Customer owner | Our owner | Due | Status | Slip days |
|---|---|---|---|---|---|
| Technical validation complete | | | | | |
| Security and AI data review complete | | | | | |
| Business case approved by EB | | | | | |
| Legal: MSA, DPA (affiliate-wide) | | | | | |
| Procurement and signature | | | | | |
| Kickoff and baseline captured | | | | | |
| Day 90 value readout | | | | | |

## 6. Paper that carries across the enterprise
- MSA covers affiliates: Y/N | DPA covers affiliates: Y/N
- Expansion pricing locked until: ____ | Security review scope: use case / platform
- Data classes approved: ______

## 7. Exec sponsor plan
| Quarter | Meeting | Our exec | Their exec | The ask | Outcome |
|---|---|---|---|---|---|

## 8. Risks and mitigations
| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|

## 9. Next 30 days
- [ ] 
```

## Related playbooks

- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): which enterprises merit a plan.
- [07 · Multi-threading decision-makers](07-multi-threading-decision-makers.md): buying group coverage inside each deal.
- [10 · Partner-led distribution](10-partner-led-distribution.md): SIs that already hold enterprise relationships.
- [12 · AI-powered prospect research](12-ai-powered-prospect-research.md): building the account research brief.
- [13 · Expansion and retention](13-expansion-and-retention.md): expansion mechanics after land.
