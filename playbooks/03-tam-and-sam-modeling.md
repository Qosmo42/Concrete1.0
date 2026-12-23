# 03 · TAM and SAM modeling

> A market model is useful only if it is built bottom-up from countable accounts and defensible ACVs, reconciled against a top-down check, and carried all the way through to territory capacity, quota and hiring.

| | |
|---|---|
| **Owner** | Head of RevOps or Strategy & Ops, with the CFO as co-owner of the hiring math |
| **Time to first signal** | 1 to 2 weeks for v1; validate ACV and counts within one quarter of live selling |
| **Best fit stage** | Seed through Series C: fundraising, annual planning, entering a new segment |
| **Primary metric** | Bottom-up SAM to top-down ratio (0.67 to 1.5), and quota-to-territory-potential ratio |

## 1. The business problem

Most market sizing is a slide built backward from a number that sounds fundable: "a $40B market; we need 1%." It fails in three ways a CRO cares about:

1. **It cannot be sold into.** "1% of $40B" does not tell you which accounts, how many AEs, or what quota is realistic.
2. **It inflates capacity plans.** If the board approves 12 AEs against a TAM that only contains 800 serviceable accounts, the reps saturate the segment in 18 months and win rates collapse as they work down to poor-fit accounts.
3. **It hides the ACV assumption.** Market size is accounts times price. Most decks never show the price, so nobody notices it came from a single design partner's quote.

A useful model answers operational questions: How many accounts can we actually sell to? What is a realistic territory for one AE? What quota does that territory support? How many AEs can this segment absorb before we need a new one?

## 2. When to use this (and when not to)

**Use it when:**

- Raising a round and the investor will ask "how big can this get, and how do you know?"
- Building the annual operating plan: AE hiring, quota, territory carve.
- Deciding whether to enter a second segment or move upmarket.
- Win rates are falling and you suspect reps are working past the edge of the serviceable market.

**Do not use it when:**

- You do not yet know your ICP or ACV. A model with a guessed ACV is a guess multiplied by a count. Run [01](01-zero-to-one-gtm-strategy.md) until you have 3+ paid customers, then build v1 with an explicit ACV range.
- The decision is small. You do not need a three-tab model to decide whether to run a 400-contact outbound test.
- You are tempted to tune inputs until the answer matches the fundraising narrative. If you catch yourself doing this, freeze the inputs and have someone outside sales review them.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Account counts by segment (industry, size band, region) | US Census Bureau Statistics of U.S. Businesses for firm counts; ZoomInfo, Apollo or Crunchbase exports for company-level lists | Annually (Census), quarterly (vendor lists) | RevOps |
| Fit filters: technology, deployment, regulatory | BuiltWith, HG Insights, job-post parsing, discovery notes | Quarterly | RevOps |
| ACV by segment | Closed-won data; pilot proposals; pricing tests | Quarterly | RevOps plus Finance |
| Win rate, opp creation rate, cycle, slippage | CRM opportunity history | Monthly | RevOps |
| AE cost (OTE, loaded cost), ramp curve | Finance and comp plan | At each comp plan change | CFO |
| Top-down spend inputs (employees in industry, software spend per employee or per account) | Industry associations, public filings, analyst reports you have actually read | Annually | Strategy |

The Census Bureau's SUSB program publishes annual counts of firms and establishments with paid employees by industry and enterprise size ([source](https://census.gov/programs-surveys/susb/about.html)). Use firm counts, not establishment counts: a 40-branch company is one buyer, not 40.

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Model | Google Sheets or Excel | Build. A spreadsheet that the CFO can audit beats a BI dashboard nobody can trace. |
| Account universe | ZoomInfo, Apollo, Clay, Crunchbase | Buy. Export to the warehouse so the model and the CRM use the same list. |
| Warehouse | Snowflake, BigQuery | Optional at v1. Needed when the model drives live territory assignment. |
| Territory assignment | Salesforce territory management, LeanData, or a dbt model synced to CRM | Build the logic, buy the routing. |

## 4. Execution workflow

**Step 1. Define segments that change how you sell.** Owner: RevOps. SLA: 2 days.

Segments are defined by differences in ACV, buying process, or motion, not by what is easy to filter. Usually 3 to 5 segments: by employee band, and by vertical if verticals buy differently.

**Step 2. Count accounts per segment.** Owner: RevOps. SLA: 3 days.

Pull firm counts from two independent sources (for example, a Census table and a vendor export). If they disagree by more than 25% [Assumption], find out why before going further. Typical causes: establishment versus firm counts, different industry codes, vendor coverage gaps in small companies.

**Step 3. Assign ACV per segment.** Owner: RevOps plus Finance. SLA: 2 days.

Use realized ACV from closed-won deals where n >= 10. Below that, use a range and model the low end. Sanity check: ACV should be 10 to 20% of the quantified annual value to the customer [Assumption]. If your ACV implies the customer pays more than half the value you create, it will not hold.

**Step 4. Compute TAM, then apply SAM filters.** Owner: RevOps. SLA: 1 day.

```
TAM_segment         = Accounts x ACV
SAM_accounts_segment = Accounts x Geo_fit x Tech_fit x Motion_fit
SAM_segment         = SAM_accounts x ACV
```

Filters are percentages (or 0/1 for motion fit). Each filter needs a written source:

- **Geo fit:** regions you can legally and operationally serve (data residency, language, support hours).
- **Tech fit:** share of accounts on systems you integrate with today. Measure it from technographic data, not hope.
- **Motion fit:** 1 if your current motion can profitably sell to the segment, 0 if not. A segment with $3k ACV and a sales-led motion gets 0 even if the product fits.

**Step 5. Compute SOM from penetration and capacity.** Owner: RevOps. SLA: 1 day.

```
SOM_accounts (3 years) = SAM_accounts x Year-3 penetration
SOM = SOM_accounts x ACV
```

Penetration assumptions above 10% of SAM in three years need a specific reason (category leader, network effects, channel partner) [Assumption].

**Step 6. Run the top-down sanity check.** Owner: Strategy or Finance. SLA: 1 day.

```
Top-down = Employees in target industry x Software spend per employee x Category share of that spend
Ratio    = Bottom-up SAM / Midpoint of top-down range
```

**Decision gate 1:** if the ratio is above 1.5 or below 0.67 [Assumption], one side is wrong. Most often the bottom-up ACV is inflated or the account count includes establishments. Do not present the model until the ratio is inside the band or the gap is explained in writing.

**Step 7. Convert SAM into territory capacity and quota.** Owner: RevOps plus CFO. SLA: 3 days.

```
Accounts per AE        = Accounts an AE can actively work in a year (research, multi-thread, follow up)
Territory potential    = Accounts per AE x Annual opp rate x Win rate x ACV
Quota                  = Territory potential x Quota share (typically 0.7 to 0.85) [Assumption]
Quota to OTE           = Quota / AE OTE
Pipeline needed        = Quota / Win rate / (1 - Slippage)
Max AEs per segment    = SAM accounts / Accounts per AE
```

**Decision gate 2:** if quota-to-OTE is under 4x [Assumption], the segment cannot carry a fully loaded AE at that territory size. Options: increase accounts per AE with better tooling, raise ACV, or serve the segment with a cheaper motion (inside sales, self-serve, partners).

**Step 8. Build the hiring plan from ramped capacity.** Owner: CFO. SLA: 2 days.

```
Ramped months (year 1)    = Sum of monthly ramp percentages across the AE's months in seat
Effective capacity per AE = Quota x Expected attainment x Ramped months / 12
AEs required              = ROUNDUP(New ARR target / Effective capacity per AE)
```

**Decision gate 3:** if AEs required exceeds max AEs per segment, the plan saturates the segment. Reduce the target, add a segment, or add a channel. Never solve it by shrinking territories, which simply moves the saturation problem into lower win rates.

**Worked example (Mid-market, from the template).**

| Input | Value |
|---|---|
| Mid-market firms | 1,100 [Assumption] |
| Tech fit | 70% [Assumption] |
| ACV | $72,000 [Assumption] |
| Accounts per AE | 150 [Assumption] |
| Annual opp rate | 30% [Assumption] |
| Win rate | 25% [Assumption] |
| Quota share of potential | 80% [Assumption] |
| AE OTE | $200,000 [Assumption] |
| Slippage | 15% [Assumption] |

- SAM accounts = 1,100 x 1.0 x 0.70 x 1 = 770. SAM = 770 x $72,000 = $55.4M.
- Territory potential = 150 x 0.30 x 0.25 x $72,000 = $810,000.
- Quota = $810,000 x 0.80 = $648,000. Quota to OTE = 3.24x. This fails gate 2 at 4x.
- Pipeline needed = $648,000 / 0.25 / 0.85 = $3.05M per year, or $762k per quarter, about 10.6 opportunities per quarter at $72k, about 21 first meetings per quarter at a 50% meeting-to-opp rate.
- Effective year-1 capacity per AE hired in month 1 (ramp 0%, 0%, 25%, 50%, 75%, then 100%) = $648,000 x 0.75 x 8.5 / 12 = $344,250.
- A $3M new-ARR target needs ROUNDUP($3,000,000 / $344,250) = 9 AEs. Max AEs the segment can absorb = 770 / 150 = 5.1. This fails gate 3.

The model just prevented a hiring plan that would have put 9 AEs into a segment that supports 5.

## 5. Example messaging

The audience here is internal and investor-facing, plus a small number of customer conversations to validate ACV.

**Board slide headline (market sizing).**

> We sell to {{sam_accounts}} US {{segment_definition}} on {{supported_systems}}. At a realized ACV of {{acv}} (n = {{n_deals}}), that is a {{sam}} serviceable market. A top-down check ({{top_down_method}}) gives {{top_down_range}}; our bottom-up figure is {{ratio}}x the midpoint. At current capacity we can reach {{som_accounts}} accounts ({{som}}) in 3 years without saturating any segment.

*Why it works:* every number has a source and a method, and the claim is about accounts a rep can call, not a percent of an abstract market.

**Note to the CFO on the hiring plan.**

> {{cfo_name}}, the {{target}} plan needs {{aes_required}} mid-market AEs at {{effective_capacity}} effective year-1 capacity each. The segment supports {{max_aes}} at {{accounts_per_ae}} accounts per AE. Recommend {{max_aes}} mid-market AEs, {{ent_aes}} enterprise AE, and an SMB inside-sales test, for {{revised_target}}. Model link and assumptions tab attached.

*Why it works:* states the constraint, proposes the fix, and quantifies the revised target before the CFO asks.

**ACV validation call opener (to an existing customer).**

> {{first_name}}, we're pressure-testing pricing before we plan next year. You told us {{product}} saves your team about {{value_metric}}. If you were buying it fresh today at {{company_size}}, what range would feel like an easy yes, and what number would trigger a procurement review?

*Why it works:* anchors on quantified value, asks for two thresholds instead of one "fair price," and the procurement trigger tells you where the sales cycle lengthens.

**Territory assignment note to an AE.**

> {{ae_name}}, your territory is {{account_count}} mid-market accounts, {{tier_a_count}} Tier A. At our current opp rate and win rate, it holds roughly {{territory_potential}} of new ARR per year; your quota is {{quota}}, {{quota_share}} of that. The account list and scoring are in the {{crm_view}} view.

*Why it works:* shows the rep that quota is derived from their book, which builds trust in the number and makes later capacity conversations factual.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Account universe refresh | Scheduled vendor export into the warehouse; dedupe by domain and parent ID | RevOps reviews count changes over 10% quarter over quarter | Vendor coverage changes look like market growth |
| Tech-fit tagging | Clay or BuiltWith lookups plus LLM classification of job posts for stack mentions | Spot-check 50 accounts against discovery notes | Mis-tagging inflates SAM by double-digit percentages |
| ACV refresh | Query of closed-won ACV by segment, trailing 4 quarters | Finance reviews discounting and multi-year effects | Large one-off deals skew ACV |
| Territory carve | dbt model balances accounts by score-weighted potential; reverse ETL to CRM | Sales leadership approves before release | Algorithm splits existing relationships across reps |
| Capacity alerts | Monthly job compares active AEs x accounts per AE with SAM accounts by segment | CRO reviews when utilization exceeds 80% | No one notices saturation until win rates fall |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target |
|---|---|---|
| Source agreement on account counts | abs(Source A - Source B) / average | Under 25% [Assumption] |
| Bottom-up to top-down ratio | Bottom-up SAM / top-down midpoint | 0.67 to 1.5 [Assumption] |
| ACV sample size per segment | Count of closed-won deals used | 10+ [Assumption] |
| Quota to OTE | Quota / OTE | 4x to 5x [Assumption] |

**Lagging indicators**

| Metric | Formula | Target |
|---|---|---|
| Realized vs modeled ACV | Actual ACV / modeled ACV, by segment | 0.85 to 1.15 [Assumption] |
| Territory utilization | Accounts touched in 12 months / accounts assigned | 70 to 90% [Assumption] |
| Segment saturation | Accounts with a closed opp in 24 months / SAM accounts | Below 60% before adding AEs [Assumption] |
| Quota attainment distribution | Share of ramped AEs at 70%+ of quota | 60%+ [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Establishment double counting | Account count far above vendor lists | Using establishment tables instead of firm counts | Use firm counts; dedupe to parent account |
| Design-partner ACV | Modeled ACV 1.5x+ realized ACV within two quarters | ACV taken from one early, heavily engaged account | Model the low end until n >= 10 |
| Motion blindness | Segment looks huge but never pays back | Motion fit set to 1 for a segment the sales-led motion cannot serve profitably | Motion fit 0 until a cheaper motion exists |
| Saturation surprise | Win rates fall 2 to 3 quarters after hiring | AEs required exceeded segment capacity | Gate 3 on every hiring plan |
| Quota disconnected from territory | Half the team misses; top rep has the best accounts | Quota set top-down without territory potential | Derive quota from territory potential; balance territories on potential, not count |
| Model never updated | Plan uses last year's win rate and ACV | No owner or refresh cadence | Quarterly refresh of ACV, win rate and opp rate inputs |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Haulwise** sells AI quoting and carrier matching to US freight brokerages. Series A, $2.6M ARR [Assumption], 3 AEs, mostly mid-market. The CEO's plan for next year: $3M of new ARR, 9 new mid-market AEs.

**v1 model (the template numbers).** TAM $269.2M across four size bands. SAM $141.7M after tech-fit filters and excluding micro brokerages (motion fit 0 at $3k ACV). Top-down check: 160,000 brokerage employees [Assumption] x $2,400 software spend per employee [Assumption] x 25 to 35% category share [Assumption] = $96M to $134M, midpoint $115.2M. Ratio 1.23, inside the band, so the model looked fine.

**What went wrong.** Two problems surfaced in the first month of selling against the model:

1. *Enterprise ACV.* The $250k enterprise ACV came from a single proposal to a design partner. Six enterprise discovery calls showed realistic first-year ACV of $140k [Assumption], because enterprises ran pilots on one division first. Enterprise SAM fell from $18.0M to $10.1M.
2. *Mid-market counts.* The 1,100 mid-market figure was an establishment count that included branch offices. Deduping to parent firms gave 820 [Assumption]. Mid-market SAM accounts fell from 770 to 574; SAM from $55.4M to $41.3M.

**v2 model.** SAM = $10.1M (enterprise) + $41.3M (mid-market) + $68.3M (SMB) = $119.7M. Ratio to the top-down midpoint: 1.04. The top-down check had passed v1 because the 0.67 to 1.5 band is wide. A passing sanity check is necessary, not sufficient.

**Capacity consequences.** Max mid-market AEs = 574 / 150 = 3.8. The CEO's 9-AE plan would have assigned each rep about 64 accounts, roughly 40% of a workable book, and pushed the team into Tier C accounts by month 8.

**Revised plan approved by the board.**

| Motion | Headcount | Year-1 effective capacity | Basis |
|---|---|---|---|
| Mid-market AEs (including existing) | 4 | 4 x $344,250 = $1.38M | Template math; conservative, since the 3 existing reps are already ramped |
| Enterprise AE | 1 | $400k | $1M quota, 9-month ramp [Assumption] |
| SMB inside sales reps | 2 | 2 x $200k = $400k | $360k quota, 3-month ramp [Assumption] |
| **Total** | **7** | **$2.18M** | |

New-ARR target revised from $3M to $2.2M, and the board deck showed why. Quota-to-OTE for mid-market stayed at 3.24x, below the 4x gate, so the company funded a Clay plus LLM research workflow ([12](12-ai-powered-prospect-research.md)) with the explicit goal of raising accounts per AE from 150 to 200, which lifts territory potential to $1.08M and quota-to-OTE to 4.3x. That became a measurable Q2 objective rather than a hope.

## 10. Reusable template

Standalone file (opens in Excel or Google Sheets with live formulas): [../templates/03-tam-sam-som-model.csv](../templates/03-tam-sam-som-model.csv)

Structure of the template:

| Block | Rows | Key formulas |
|---|---|---|
| Segment model | 2 to 6 | `TAM =B2*C2`, `SAM_Accounts =B2*E2*F2*G2`, `SAM =H2*C2`, `SOM =K2*C2`, `AEs_to_cover_SAM =IFERROR(H2/M2,0)`, totals with `=SUM()` |
| Top-down check | 9 to 15 | `Top_down_low =B9*B10*B11`, `Ratio =I6/AVERAGE(B13:B14)` |
| Territory and quota | 18 to 31 | `Territory_potential =B18*B20*B21*B19`, `Pipeline_needed =B24/B21/(1-B27)` |
| Hiring plan | 34 to 39 | `Effective_capacity =B24*B35*B36/12`, `AEs_required =ROUNDUP(B34/B37,0)`, `Max_AEs =ROUNDDOWN(N3,0)` |

```csv
Segment,Accounts,ACV,TAM,Geo_Fit,Tech_Fit,Motion_Fit,SAM_Accounts,SAM,Yr3_Penetration,SOM_Accounts,SOM,Accounts_per_AE,AEs_to_cover_SAM
Enterprise (500+ employees),180,250000,=B2*C2,1,0.4,1,=B2*E2*F2*G2,=H2*C2,0.08,=H2*J2,=K2*C2,40,=IFERROR(H2/M2,0)
Mid-market (100-499),1100,72000,=B3*C3,1,0.7,1,=B3*E3*F3*G3,=H3*C3,0.06,=H3*J3,=K3*C3,150,=IFERROR(H3/M3,0)
SMB (20-99),6500,14000,=B4*C4,1,0.75,1,=B4*E4*F4*G4,=H4*C4,0.03,=H4*J4,=K4*C4,400,=IFERROR(H4/M4,0)
Micro (under 20),18000,3000,=B5*C5,1,0.6,0,=B5*E5*F5*G5,=H5*C5,0,=H5*J5,=K5*C5,0,=IFERROR(H5/M5,0)
Total,=SUM(B2:B5),=IFERROR(D6/B6,0),=SUM(D2:D5),,,,=SUM(H2:H5),=SUM(I2:I5),,=SUM(K2:K5),=SUM(L2:L5),,=SUM(N2:N5)
```

All inputs in the template are [Assumption] placeholders from the Haulwise v1 example. Replace them with your own sourced values.

## Related playbooks

- [01 · Zero-to-one GTM strategy](01-zero-to-one-gtm-strategy.md): get to a real ACV before sizing.
- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): tier the SAM so territories are balanced on potential.
- [06 · Enterprise account penetration](06-enterprise-account-penetration.md): how enterprise ACV grows from a first-division land.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): monitor the opp rate and win rate inputs.
- [12 · AI-powered prospect research](12-ai-powered-prospect-research.md): raise accounts per AE without adding headcount.
