# 05 · Competitive displacement campaigns

> Displacement is a timing and economics problem: find the installed base, engage before the notice window closes, and make the switching math work for the buyer's CFO, not just their frustrated admin.

| | |
|---|---|
| **Owner** | Product Marketing (competitive intel and proof), Sales leadership (offer approvals), RevOps (installed-base data) |
| **Time to first signal** | 3 to 4 weeks to a scored installed-base list; one renewal cycle (6 to 12 months) to read win rates |
| **Best fit stage** | Series A and later, in a category with an entrenched incumbent and annual contracts |
| **Primary metric** | Displacement win rate on accounts engaged inside the renewal window |

## 1. The business problem

In a mature category, most of your best-fit accounts already pay someone. Greenfield outbound into those accounts gets "we already have a tool" and dies. The buyers are not satisfied; they are locked. Three things lock them:

1. **Contract timing.** Annual or multi-year terms with auto-renewal and a 60 to 90 day notice clause [Assumption]. Miss the notice date and the next real opening is a year away.
2. **Switching cost.** Overlap fees, migration labor, retraining, integration rebuilds and the career risk of a failed migration. The champion feels the pain of the incumbent; the CFO feels the cost of leaving.
3. **Incumbent save tactics.** When the incumbent hears about your evaluation, it discounts. If your campaign only produces a cheaper renewal with the incumbent, you funded their retention program.

A displacement campaign wins when it reaches the account 4 to 7 months before renewal, quantifies switching cost honestly, neutralizes it with a bounded offer, and produces proof that survives the incumbent's counter-offer.

## 2. When to use this (and when not to)

**Use it when:**
- You can name a specific incumbent and identify at least a few hundred of its customers in your ICP.
- You win head-to-head evaluations at 35%+ [Assumption]. If you lose bake-offs, displacement campaigns accelerate losses.
- You have a credible migration path: export tooling, an import service, a documented runbook, and at least two reference customers who switched.
- The incumbent has a known, durable weakness (architecture, pricing model, support, a product it stopped investing in). Temporary weaknesses (one bad outage) make weak campaigns.

**Do not use it when:**
- You are pre-product-market fit. You need customers who chose you on merit before you pay them to switch.
- The incumbent is deeply embedded in a system of record (core ERP, EHR) with multi-year migration timelines. Run a "surround" play instead: land an adjacent use case and wait.
- Your gross margin cannot absorb the offer. If the buyout pushes CAC payback past 18 to 24 months [Assumption], you are buying revenue you cannot afford.
- Your only advantage is price. The incumbent can match price faster than you can build a moat.

## 3. Required data and technology

### Data inputs

| Field (CRM API name) | Source | Refresh cadence | Owner |
|---|---|---|---|
| `Incumbent_Vendor__c` | Technographics, job posts, reviews, discovery | Weekly, plus on discovery | RevOps |
| `Incumbent_Confidence__c` (confirmed, probable, possible) | Rules below | Weekly | RevOps |
| `Incumbent_Evidence__c` (URLs and dates) | Same | Weekly | RevOps |
| `Est_Renewal_Date__c`, `Renewal_Date_Source__c` (estimated, confirmed) | Anchor-event inference, then discovery | Monthly; confirmed in first call | AE |
| `Notice_Period_Days__c` | Discovery, typical terms | On discovery | AE |
| `Displacement_Engage_Date__c` | Formula (section 4) | Nightly | RevOps |
| `Incumbent_Annual_Spend_Est__c` | Seat count × published or field-reported price | On discovery | AE |
| `Switching_Cost_Est__c`, `Displacement_Offer_Type__c`, `Displacement_Offer_Value__c` | Business case worksheet | Per opportunity | AE, Deal Desk |
| `Competitor_Primary__c`, `Loss_Reason__c`, `Incumbent_Save_Tactic__c` | Opportunity close | On close | AE, PMM |
| Competitor mentions in calls | Gong or Chorus trackers | Real time | PMM |
| Public review themes | G2, TrustRadius, Gartner Peer Insights category pages | Monthly | PMM |

**Installed-base evidence rules:**

| Confidence | Rule | Typical sources |
|---|---|---|
| Confirmed | Account told us, or incumbent's own case study or press release under 24 months old | Discovery notes, incumbent website |
| Probable | 2+ independent indicators within 12 months | Job post requiring the incumbent's admin skills; employees listing the tool as a current skill; integration marketplace listing; technographic detection |
| Possible | 1 indicator, or any indicator older than 12 months | Same |

Only Confirmed and Probable accounts get human outreach. Possible accounts go to a low-cost nurture until a second indicator appears.

### Tech stack

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Technographics | HG Insights, BuiltWith, Clay enrichment | Buy. Front-end detectable tools are easy; back-office tools usually need job-post and profile inference. |
| Job and profile mining | Clay, Sales Navigator, careers page scrapes | Build the keyword list; buy the capture. |
| Conversation intel | Gong, Chorus | Buy. Set trackers for incumbent name, product names, "renewal", "notice". |
| Business case | Spreadsheet or a calculator page tied to CRM fields | Build. It is your sales asset and must be editable by the buyer. |
| Deal desk | Salesforce approval processes, CPQ | Build approval rules; buy CPQ only at scale. |
| Win/loss | Interview program run by PMM or a third party; Clozd and similar tools | Either. Interviews must not be run by the AE who lost. |

## 4. Execution workflow

**Renewal window math.** Work backward from the notice date, not the renewal date:

```
Displacement_Engage_Date = Est_Renewal_Date − (Notice_Period + Procurement_Days + Eval_Days + Buffer)
Example: 90 + 30 + 45 + 15 = 180 days before renewal   [Assumption for each input]
```

**Estimating renewal dates.** Find an anchor event: incumbent case study or press release naming the account, the first job post mentioning the incumbent, the earliest employee profile listing it, or a public contract award (public sector awards are often published). Assume go-live 60 days after the anchor [Assumption] and roll forward in 12-month increments. Expect error of plus or minus 60 days; the first call must confirm the date and the notice clause.

**Switching-cost math.** Build this with the buyer, in their numbers:

```
Switching_Cost = Overlap_Fees + Migration_Labor + Retraining + Integration_Rebuild + Productivity_Dip
Overlap_Fees = Months_of_overlap × Incumbent_monthly_fee
Annual_Benefit = Price_Savings + (Capacity_Gain × Haircut)
Payback_Months = Switching_Cost / (Annual_Benefit / 12)
```

Apply a 50% haircut to soft productivity gains [Assumption]. CFOs discount them anyway; doing it first earns credibility. If payback exceeds 12 months, the deal needs an offer or a later start date.

**Offer design.** Use the cheapest offer that closes the payback gap, in this order:

| Offer | What it covers | Your cost | Guardrail [Assumption] |
|---|---|---|---|
| Aligned start | Go-live timed to incumbent renewal, no overlap | Forecast delay | Default; requires notice to be given on time |
| Migration credit | Free migration services, data import, parallel run | Services hours | Up to 15% of first-year ACV |
| Ramped pricing | Year 1 at a lower rate, stepping to list | Year 1 revenue | Requires multi-year term; year 2 at list |
| Contract buyout | Credit against overlap fees owed to incumbent | Cash or credit | Up to 30% of first-year ACV, 3-year term, CAC payback under 18 months |

Never pay a buyout in cash to the customer up front. Structure it as a credit on your invoice, released on signature of a multi-year term.

**Steps:**

| # | Step | Owner | SLA |
|---|---|---|---|
| 1 | Build the installed-base list: apply evidence rules to every ICP account; write confidence and evidence. | RevOps | Initial build 3 weeks; weekly refresh |
| 2 | Estimate renewal dates and compute `Displacement_Engage_Date__c`. | RevOps | Nightly |
| 3 | **Gate A: window.** Accounts with engage date in the next 60 days and confidence Probable or better enter the active campaign. | RevOps | Weekly |
| 4 | Assign to AE plus SDR pair. SDR runs a 4-week, 9-touch sequence to the system owner, function head and finance partner. | SDR Manager | First touch within 3 business days of entering |
| 5 | First meeting confirms renewal date, notice clause, spend, and top 3 incumbent pains. Update fields. | AE | Within 24 hours of the call |
| 6 | **Gate B: real window.** If notice date is under 75 days away, either fast-track (pre-built business case, 30-day eval) or move to next cycle with a scheduled re-engage task. | AE, Sales Manager | At discovery |
| 7 | Run a structured evaluation on the buyer's own data: 2 to 3 success criteria agreed in writing. | SE | Eval plan within 5 business days |
| 8 | Build the switching-cost business case with the champion and finance partner. | AE | Before economic buyer meeting |
| 9 | **Gate C: offer approval.** Deal Desk approves any offer above the migration credit tier. | Deal Desk | 2 business days |
| 10 | Pre-empt the save: tell the champion the incumbent will discount, by roughly how much, and agree in advance what a discount does not fix. | AE | Before notice is given |
| 11 | Win/loss interview on every closed displacement opportunity. | PMM | Within 14 days of close |
| 12 | Quarterly battlecard and offer refresh from win/loss data. | PMM | First week of quarter |

**Legal and ethical lines.** Comparative selling is legal and normal. These are the lines that keep it that way. This is operating guidance, not legal advice; have counsel review claims and offer terms.

- **Truthful and substantiated.** Every comparative claim ("2x faster scoring") has a substantiation file: method, data set, version of both products, date. If it is more than 12 months old, retest or retire it.
- **No disparagement.** Do not comment on the competitor's finances, layoffs, lawsuits, security incidents or roadmap rumors. Compete on what you can prove about your product.
- **Trademarks.** Use the competitor's name only to identify it. Nothing in ads, URLs or landing pages may suggest affiliation or endorsement.
- **Confidential information.** Do not solicit or use the competitor's confidential pricing, roadmaps, or contract terms from former employees or partners. A prospect may share its own invoice to build its own business case; do not redistribute it.
- **No inducing breach.** Offers align to renewal or cover obligations the customer already owes. Never suggest a customer stop paying, ignore a notice clause, or break a contract.
- **Testing the competitor's product.** Do not access it under a false identity or in violation of its terms. Some licenses restrict publishing benchmarks; check before publishing any head-to-head results.

## 5. Example messaging

The fictional incumbent in these examples is "Orvex QA." Variables are in braces.

**Renewal-window email to the system owner (74 words)**

> Subject: {{company}} and the {{renewal_month}} Orvex renewal
>
> {{first_name}}, teams on Orvex with {{agent_count}}+ agents usually start their renewal review around now, since the notice window closes {{notice_days}} days out.
>
> {{reference_customer}} moved {{ref_agent_count}} agents off Orvex in {{migration_weeks}} weeks, went from scoring {{old_coverage}} of calls to all of them, and timed go-live to their renewal so they paid no overlap.
>
> Worth comparing on a sample of your own calls before the window closes?

Why it works: it creates urgency from the buyer's own contract mechanics, not from you, and removes the overlap objection before it is raised.

**Review-theme email to the function head (68 words)**

> Subject: Calibration time
>
> {{first_name}}, a recurring theme in public reviews of legacy QA tools is supervisors spending hours each week calibrating scores by hand. If that is true at {{company}}, it is roughly {{supervisor_count}} × {{hours}} hours a week.
>
> We publish our scoring rubric and let supervisors override and retrain it in the product. Happy to show it on {{sample_size}} of your calls.
>
> Is calibration a real cost for you?

Why it works: it names a cost category in the buyer's own math and invites them to confirm it, without quoting any individual reviewer or making an unsubstantiated claim about the incumbent.

**Executive note with an offer (to the economic buyer, after a successful eval)**

> {{first_name}}, your team's evaluation hit all three criteria you set: {{criterion_1_result}}, {{criterion_2_result}}, {{criterion_3_result}}. The remaining question is the cost of switching. On a 3-year agreement we will credit {{credit_amount}} against year one, which covers the {{overlap_months}} months of overlap your team estimated, and our team runs the migration. Payback on your finance team's numbers is {{payback_months}} months. Can we hold 20 minutes with {{finance_partner}} next week?

Why it works: it anchors on criteria the buyer wrote, ties the offer to a cost the buyer quantified, and asks for the finance meeting that actually decides.

**Call opener (to an Orvex admin)**

> "{{first_name}}, it's {{rep_name}} at {{our_company}}. I'll be quick: you're listed as the Orvex admin at {{company}}, and I'm calling admins before their renewal to ask one question: if you could change one thing about how scoring works today, what would it be? If the answer is nothing, I'll leave you alone."

Why it works: the admin is the person who absorbs migration risk; asking for their pain first, with an honest exit, earns a real answer.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Installed-base detection | Clay tables for job posts and profiles with incumbent keywords; technographic sync | RevOps spot-checks 25 Probable accounts monthly | Wrong-incumbent outreach is instantly discrediting |
| Renewal date estimation | Warehouse model from anchor dates | AE confirms in discovery; overwrite flag | Engaging after the notice window, wasting a cycle |
| Engage-date task creation | CRM flow creates tasks 7 days before engage date | SDR Manager reviews weekly load | Queue spikes when many contracts share a January renewal |
| Business case draft | LLM fills the worksheet from discovery notes and call transcript, citing the source line for each input | AE and champion validate every number | Invented inputs in a document the CFO will scrutinize |
| Competitive mention tracking | Gong trackers feeding a weekly PMM digest | PMM reads before battlecard updates | Over-reacting to one loud call |
| Comparative claim review | Checklist in the content workflow | Counsel signs off on new claims | Legal exposure and a public retraction |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Installed-base precision | Confirmed incumbent at discovery / Accounts called as Probable | 80%+ |
| Renewal date accuracy | Accounts with estimate within 60 days of confirmed / Accounts confirmed | 60%+ |
| In-window engagement rate | Accounts with first meeting before notice date − 75 days / Accounts entering campaign | 15% to 25% |
| Eval start rate | Structured evals started / First meetings | 30%+ |

**Lagging indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Displacement win rate | Won / (Won + Lost + No decision), displacement opportunities | 30% to 40% |
| Incumbent save rate | Lost to incumbent after a completed eval / Completed evals | Under 35% |
| Concession rate | (Offer value + discount) / First-year list ACV | Under 20% average |
| Displacement CAC payback | (Sales and marketing cost + offer cost) / (ACV × Gross margin / 12) | Under 18 months |
| Cycle time | Median days, first meeting to close | Inside the window, so under 150 days |

**Offer economics, worked.** First-year ACV $182,400 [Assumption], gross margin 75% [Assumption], fully loaded acquisition cost $90,000 [Assumption]. Monthly gross profit = 182,400 × 0.75 / 12 = $11,400. Payback without offer = 90,000 / 11,400 = 7.9 months. With a $54,720 buyout credit (30% of ACV) treated as acquisition cost: 144,720 / 11,400 = 12.7 months. Inside the 18-month guardrail, so approvable with a 3-year term.

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Funding the incumbent's retention | Evals end in "we renewed at a discount" | Champion used you as leverage; no pre-agreed criteria the discount cannot fix | Get written success criteria and a decision date before the eval; pre-empt the save in step 10 |
| Late engagement | Good first meetings, then "we just auto-renewed" | Renewal estimates off; campaign started at renewal date instead of engage date | Engage from the notice date backward; confirm dates in the first call; schedule next-cycle tasks |
| Offer anchoring | Every deal asks for the buyout | Offer advertised in outbound copy | Never lead with the offer; reveal it only after a successful eval, at Deal Desk approval |
| Claim exposure | Cease-and-desist letter or a prospect forwards your email to the incumbent | Unsubstantiated or disparaging claims in rep-written copy | Approved claim library only; counsel review for new claims; train reps on the lines in section 4 |
| Migration failure | Won deal churns at month 6 | Underscoped migration, no parallel run | Migration runbook with exit criteria; services sign-off before close |
| Price-only positioning | Win rate falls when incumbent cuts list price | Campaign sold savings rather than capability | Lead with the capability gap; price is the tiebreaker |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Halvard** sells AI quality assurance for contact centers: it scores every call against a rubric instead of the 1% to 3% sample a QA analyst listens to [Assumption]. The fictional incumbent, **Orvex QA**, is a legacy suite with per-agent pricing and manual calibration.

**Installed base.** Of 1,100 ICP contact centers (200+ agents), RevOps tagged 310 as Orvex accounts: 42 Confirmed, 128 Probable, 140 Possible. Estimated renewals in the next 12 months for Confirmed and Probable: 160 accounts.

**The business case template, applied to one account.** 400 agents on Orvex at $45 per agent per month [Assumption] = $216,000 per year. Halvard at $38 = $182,400.

```
Migration labor      320 h × $85          = $27,200
Retraining           400 agents × 1.5 h × $32 + 40 supervisors × 8 h × $55 = $36,800
Integration rebuild  120 h × $110         = $13,200
Switching cost (aligned to renewal, no overlap)  = $77,200

Price savings        216,000 − 182,400    = $33,600
Capacity gain        4 QA FTE × $62,000 × 50% haircut = $124,000
Annual benefit                             = $157,600
Payback              77,200 / (157,600 / 12) = 5.9 months
```

Had the account wanted to switch with 7 months left on Orvex, overlap would add 7 × $18,000 = $126,000, pushing payback to 15.5 months. That is the scenario where the buyout credit applies.

**Campaign results over 9 months.** 160 accounts entered; 38 first meetings; 31 structured evaluations. Outcomes: 9 won, 12 lost to an Orvex save, 6 no decision, 4 open. Win rate on closed: 9 / 27 = 33%. Average ACV $165,000; new ARR $1.49 million. Two buyout credits approved, averaging 22% of ACV.

**What went wrong.**
1. **Save rate of 12 / 31 = 39%**, above target. Win/loss interviews showed Orvex offering 20% to 30% renewal discounts plus a free module. Halvard added step 10 in month 4; save rate in months 5 to 9 fell to 4 of 15 evals.
2. **Renewal estimates were off by more than 60 days for 45% of accounts**, because anchor events were case-study publish dates, often months after go-live. RevOps switched the anchor to the earliest job post mentioning Orvex.
3. **A rep's email claimed Orvex was "sunsetting" a product**, based on a rumor. The incumbent's counsel sent a letter; the campaign paused for 11 days while counsel reviewed every template. Halvard moved to an approved claim library and has not had a repeat.

## 10. Reusable template

Displacement business case and account worksheet. Fill one per opportunity; the inputs map to CRM fields. Download: [05-displacement-business-case.yaml](../templates/05-displacement-business-case.yaml)

```yaml
# Displacement business case. All inputs are buyer-validated estimates.
account: "{{account_name}}"
incumbent:
  vendor: "{{incumbent}}"
  confidence: probable          # confirmed | probable | possible
  evidence: ["{{url_1}}", "{{url_2}}"]
contract:
  renewal_date: "YYYY-MM-DD"
  renewal_date_source: estimated  # estimated | confirmed
  notice_period_days: 90
  annual_spend: 0
  months_remaining_at_switch: 0   # 0 if go-live aligned to renewal
timeline:
  procurement_days: 30
  eval_days: 45
  buffer_days: 15
  engage_date: "= renewal_date - (notice + procurement + eval + buffer)"
switching_cost:
  overlap_fees: "= months_remaining_at_switch * annual_spend / 12"
  migration_labor: { hours: 0, loaded_rate: 0 }
  retraining:
    - { group: "end users", headcount: 0, hours_each: 0, rate: 0 }
    - { group: "admins and supervisors", headcount: 0, hours_each: 0, rate: 0 }
  integration_rebuild: { hours: 0, rate: 0 }
  productivity_dip: 0
  total: "= sum of above"
benefit:
  our_annual_price: 0
  price_savings: "= annual_spend - our_annual_price"
  capacity_gain_gross: 0
  haircut: 0.5
  annual_benefit: "= price_savings + capacity_gain_gross * haircut"
  payback_months: "= total / (annual_benefit / 12)"
decision_criteria:              # written by the buyer before eval
  - "{{criterion_1}}"
  - "{{criterion_2}}"
  - "{{criterion_3}}"
incumbent_save_plan:
  expected_discount_pct: 0.25
  what_discount_does_not_fix: "{{capability_gap}}"
offer:
  type: aligned_start           # aligned_start | migration_credit | ramped_pricing | buyout_credit
  value: 0
  term_years: 3
  guardrails:
    max_migration_credit_pct_acv: 0.15
    max_buyout_pct_acv: 0.30
    max_cac_payback_months: 18
  deal_desk_approval: pending
```

## Related playbooks

- [04 · Signal-based outbound](04-signal-based-outbound.md): tech uninstall and leadership-change signals inside the installed base.
- [07 · Multi-threading decision-makers](07-multi-threading-decision-makers.md): displacement deals die when only the frustrated admin is engaged.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): measuring save rate and late-stage leakage.
- [13 · Expansion and retention](13-expansion-and-retention.md): the same playbook, run defensively against your own base.
- [14 · GTM experimentation](14-gtm-experimentation.md): testing offer types against each other.
