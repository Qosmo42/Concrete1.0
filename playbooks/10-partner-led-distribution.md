# 10 · Partner-led distribution

> Partners are a distribution channel with their own P&L, so a partner program works only when each partner makes money from your product, the overlap between your customer bases is mapped account by account, and attribution rules are strict enough that you know which pipeline is truly incremental.

| | |
|---|---|
| **Owner** | Head of Partnerships (program), Partner Managers (relationships), RevOps (attribution and deal registration) |
| **Time to first signal** | 60 to 90 days to first partner-sourced opportunity; 2 to 3 quarters to judge a partner |
| **Best fit stage** | Series A and later, after direct sales has a repeatable motion and 20+ customers in the target segment |
| **Primary metric** | Partner-sourced pipeline that would not have been created by direct sales, and its CAC payback versus direct |

## 1. The business problem

Direct sales gets expensive as you move into segments where buyers already trust someone else: the implementation firm that installed their ERP, the cloud provider they have a spend commitment with, the industry association whose conference they attend every year. Cold outbound into those accounts competes with relationships you do not have.

Partners solve that problem, but most partner programs fail in a predictable way. A startup signs 25 partners, announces the program, and 18 months later 3 partners produce 90% of the results, the rest never registered a deal, and nobody can say whether partner pipeline was incremental or just relabeled direct pipeline.

The economics are what matter:

```
Partner CAC = Partner payout + Allocated partner team cost + Direct sales cost to close
CAC payback (months) = Partner CAC / (Net ACV × Gross margin / 12)
```

A partner deal is worth doing when its payback beats direct, or when it reaches accounts direct cannot reach at any cost. A partner program is worth running when partner-sourced pipeline is incremental, measured against what the same accounts would have produced without the partner.

## 2. When to use this (and when not to)

**Use it when:**
- Your buyers already rely on a third party during the buying process (an SI for implementation, a reseller for procurement, a cloud marketplace for spend).
- Your product extends a platform that has an ecosystem (ERP, CRM, data warehouse, cloud provider) and integrating with it is a buying criterion.
- Direct CAC payback in a target segment exceeds 18 months [Assumption] and the segment is reachable through a small number of trusted intermediaries.
- You have a repeatable direct motion. Partners scale a motion that works. They do not discover one for you.

**Do not use it when:**
- You are pre-product-market fit. Partners will not risk their client relationships on an unproven product, and their feedback will be secondhand.
- You cannot fund a partner manager for at least 3 quarters. A program run part-time by a sales leader produces partner logos, not pipeline.
- Your product needs your own team for every implementation and you are unwilling to train partners. SIs need services revenue to care.
- Your gross margin is too thin for a 20% to 30% reseller discount [Assumption]. Choose referral or marketplace models instead.

**Partner types and what each one actually does for you:**

| Type | What they provide | How they make money | Typical economics [Assumption] | Best when |
|---|---|---|---|---|
| Systems integrators (SIs) and consultancies | Trusted advisor access; implementation capacity | Services revenue, sometimes a referral fee | Referral 10% to 15% of first-year ACV; services 0.5x to 1.5x ACV billed by the SI | Implementation is required and complex |
| Resellers and VARs | Procurement paper, local presence, bundling | Margin on resale | 20% to 30% discount off list | Fragmented or international mid-market |
| Technology alliances and integrations | Joint value, co-selling with their reps, marketplace listing in their app store | Their product becomes stickier | Usually no fee; sometimes a revenue share on app store sales | Your product makes theirs more valuable |
| Cloud marketplaces (AWS, Azure, Google Cloud) | Procurement on existing paper; eligible purchases may count against the buyer's cloud spend commitment | Listing fee on transactions | Fee is a percentage of transaction value; check the current fee schedule for your listing type | Buyers with large cloud commitments and slow procurement |
| Referral partners (advisors, fractional executives, agencies) | Warm introductions | One-time referral fee | 10% to 20% of first-year ACV | Small, trust-driven buying groups |
| Industry associations | Credibility and access to members | Sponsorship fees, member discounts, endorsement fees | Fixed sponsorship; member discount 5% to 10% | Concentrated verticals with strong associations |

## 3. Required data and technology

### Data inputs

| Field (CRM API name) | Source | Refresh cadence | Owner |
|---|---|---|---|
| `Partner_Account__c` (lookup to partner account) | Deal registration, partner touch log | On write | RevOps |
| `Partner_Role__c` (sourced, influenced, transacted, fulfilled) | Rules in section 4 | On registration and stage change | RevOps |
| `Deal_Reg_ID__c`, `Deal_Reg_Status__c`, `Deal_Reg_Submitted__c`, `Deal_Reg_Expiry__c` | PRM or deal registration form | Real time | Partner Manager |
| `Partner_Touch__c` (child object: partner, date, stage at touch, touch type, evidence) | Partner Manager, AE | On each touch | Partner Manager |
| `Partner_Tier__c` (registered, select, premier) | Tier scorecard | Quarterly | Head of Partnerships |
| `Partner_Payout__c`, `Partner_Payout_Status__c` | Finance | On close and payment | Finance |
| Account overlap (their customers and prospects against ours) | Crossbeam, Reveal, or a secure CSV exchange under NDA | Weekly | Partner Manager |
| Marketplace transactions and private offers | Cloud marketplace seller console | Daily | RevOps |
| Partner certifications and enablement completion | LMS or PRM | Monthly | Partner Manager |
| Partner-sourced customer health and retention | CS platform | Monthly | CSM |

### Tech stack

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Account mapping | Crossbeam, Reveal | Buy. Manual CSV swaps work for 2 or 3 partners and break at 10. |
| PRM and deal registration | PartnerStack, Impartner, or a CRM form plus approval flow | Start with a CRM form; buy a PRM once partner count passes about 15 [Assumption]. |
| Marketplace listing | AWS Marketplace, Azure Marketplace, Google Cloud Marketplace seller tools; listing-management services such as Tackle or Clazar | Buy listing help if you have no engineer to integrate metering and entitlement. |
| CRM | Salesforce or HubSpot with partner objects | Build the attribution model in your CRM; do not let the PRM be the system of record for revenue. |
| Enablement | LMS, demo environments, sandbox tenants per partner | Build content; buy the LMS. |
| Payouts | Finance system or PRM payouts | Either; tie payout to cash received, not booking. |

## 4. Execution workflow

**Step A: pick the first partners.** Score candidates on five criteria, 1 to 5 each:

| Criterion | Weight [Assumption] | What a 5 looks like |
|---|---|---|
| Customer overlap with your ICP | 30% | 100+ of their customers are your Tier 1 or 2 accounts |
| Economic motive | 25% | Your product creates services or margin for them in the same deal |
| Trusted-advisor position | 20% | Buyers ask them what to buy in your category |
| Capacity and enablement | 15% | A named practice lead and 3+ people who will certify |
| Conflict risk (inverse) | 10% | They do not sell a competing product or build it in-house |

Start with 3 to 5 partners, not 25. Activate them fully before adding more.

**Step B: account mapping and co-selling.** Run overlap through Crossbeam or Reveal, then work four lists:

| Overlap | Action | Who leads |
|---|---|---|
| Their customer, our prospect | Ask for introductions on top 20 accounts; this is partner-sourced pipeline | Partner |
| Our customer, their prospect | Give introductions back; this is how you earn priority | You |
| Shared open opportunity | Joint account plan; partner influence on a direct deal | AE |
| Shared customer | Integration adoption and expansion | CSM |

Give before you ask. Partners prioritize vendors who source deals for them.

**Step C: attribution rules.** Write them down before the first deal, and apply them in the CRM, not in a spreadsheet.

| Role | Definition | Evidence required | Rep and partner comp |
|---|---|---|---|
| Sourced | Partner introduced the opportunity; deal registration approved before our first meeting; no open opportunity or meeting with the account in the prior 90 days [Assumption] | Approved registration timestamp precedes opportunity creation | Partner earns payout; AE earns standard quota credit |
| Influenced | Partner took a documented action on an open opportunity: exec intro, reference, technical validation, joint call | `Partner_Touch__c` with date, type and evidence | No payout unless contracted; tracked for partner tiering |
| Transacted | Purchase went through the partner's paper or a marketplace | Order form or marketplace offer ID | Reseller margin or marketplace fee; not sourced by default |
| Fulfilled | Partner implemented or services the account | SOW reference | Services revenue to partner |

One opportunity can be transacted on a marketplace and sourced by an SI. Report each role separately. Never sum sourced and influenced into one "partner pipeline" number.

**Rules of engagement.** First approved registration wins. Registrations last 90 days and renew once with documented activity. If an account has an open direct opportunity, the partner can be influenced but not sourced. Direct AEs keep full quota credit on partner-sourced deals in their territory; otherwise reps fight the channel instead of using it.

**Partner tiering.**

| Tier | Entry criteria (trailing 12 months) [Assumption] | Benefits |
|---|---|---|
| Registered | Signed agreement, 1 certified seller | Referral fee 10%, deal registration, portal access |
| Select | $150,000+ sourced ARR or 6+ sourced deals; 2 certified technical consultants; CSAT 4.0+ on implementations | Referral fee 15% or resale discount 20%, partner SE support, joint marketing |
| Premier | $500,000+ sourced ARR; 5 certified consultants; CSAT 4.3+; joint business plan | Referral fee 20% or resale discount 25% to 30%, marketing development funds, roadmap briefings, leads shared |

Tier reviews are quarterly. Partners drop a tier after two quarters below criteria.

**Steps:**

| # | Step | Owner | SLA |
|---|---|---|---|
| 1 | Score and select 3 to 5 launch partners; sign agreements with economics and rules of engagement. | Head of Partnerships | 6 weeks |
| 2 | Enable: sales certification (2 hours), technical certification (1 day), demo tenant per partner, joint value proposition one-pager. | Partner Manager | Within 30 days of signature |
| 3 | Run account mapping; agree top 20 introduction targets each way. | Partner Manager | Within 14 days of enablement |
| 4 | Joint business plan per partner: target intros, sourced pipeline, certifications, events, by quarter. | Partner Manager, partner practice lead | Within 30 days of signature |
| 5 | Approve or reject deal registrations. | RevOps, Partner Manager | 2 business days |
| 6 | **Gate A: conflict check.** Any registration on an account with direct activity in 90 days goes to the sales manager and partner manager together. | Sales Manager | Same 2 business days |
| 7 | Co-sell: joint discovery, partner leads the relationship, your AE and SE run the evaluation, partner scopes services. | AE, partner lead | Per MAP |
| 8 | Log partner touches on every partner-involved opportunity. | AE | Within 24 hours of touch |
| 9 | Pay out on cash received. | Finance | 30 days after customer payment |
| 10 | **Gate B: partner review.** Quarterly: sourced pipeline, win rate, implementation CSAT, certifications. Partners with zero sourced opportunities in two quarters move to registered tier and lose partner manager time. | Head of Partnerships | Quarterly |
| 11 | Incrementality check: compare partner-sourced accounts with matched accounts not introduced by partners. | RevOps | Semiannual |

**Marketplace motion specifics.** A marketplace listing is a procurement path, not a lead source. It helps when a buyer's procurement is slow or when eligible purchases count against a cloud spend commitment; confirm eligibility for your listing with the marketplace before telling buyers. Use private offers for negotiated deals. Co-selling with cloud provider field reps requires their own programs and qualification; treat it as a technology alliance with its own account mapping, not as an automatic benefit of listing.

## 5. Example messaging

**Partner recruitment, to an SI practice lead (84 words)**

> Subject: Services attached to {{our_category}} at your ERP clients
>
> {{first_name}}, {{overlap_count}} of your ERP clients match our customer profile, based on public case studies and our mapping. Our customers spend about {{services_ratio}} of license value on implementation and data work, which most of them want a trusted partner to do.
>
> We'd like to send you the services on deals we source, and pay {{referral_pct}} on deals you source.
>
> Open to a 30-minute look at the overlap list?

Why it works: it leads with the partner's economics (services revenue), proves overlap, and offers to give before asking.

**Co-sell introduction request, after mapping (to the partner's account lead)**

> {{first_name}}, {{account}} shows up as your client and as a fit for us. Their {{signal}} suggests {{pain}} is live this quarter. Would you be comfortable introducing us to {{target_persona}}? In return, {{our_customer}} is evaluating {{partner_service}} and I'd like to introduce you to their {{their_persona}}.

Why it works: it is specific to one account, explains why now, and offers a reciprocal introduction in the same message.

**Partner-to-client email, drafted for the partner to send**

> {{client_first_name}}, we've worked with {{our_company}} on {{use_case}} for clients like yours, and I think it fits the {{project}} we discussed. They reduced {{metric}} at {{reference_type}} by {{result}}. If useful, I can join a 30-minute call with their team next week so you have someone in the room you already know.

Why it works: the partner's credibility does the work, and their presence on the call lowers the buyer's risk.

**Association partnership proposal (to the association's executive director)**

> {{first_name}}, {{member_count}} of your members are {{member_type}}, and the top operational issue in your last member survey was {{survey_issue}}. We'd like to fund a benchmark report on {{topic}} with your research team, offer members {{discount}} and a free assessment, and present findings at {{event}}. No endorsement required unless results justify it.

Why it works: it gives the association content its members value, and leaves endorsement as an earned outcome rather than the price of entry.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| Account overlap refresh | Weekly Crossbeam or Reveal sync into CRM fields | Partner Manager picks the top 20 to work | Mass intro requests that burn partner goodwill |
| Deal registration intake | CRM form with automatic duplicate and open-opportunity check | Manager approves conflicts | Auto-approval creates channel conflict and paid-for deals you already had |
| Partner touch capture | Detect partner email domains on opportunity activities and calls | AE confirms touch type | Influence inflated by CC'd partner emails |
| Payout calculation | Rule-based on partner role, tier and cash received | Finance reviews before payment | Paying on bookings that never collect |
| Partner enablement nudges | LMS triggers for incomplete certifications | Partner Manager reviews quarterly | Low risk |
| Joint account research | LLM summarizes overlap accounts with signals and a suggested intro angle | Partner Manager edits before sending to partner | Sending partners generic or wrong account notes |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Active partner rate | Partners with 1+ approved registration this quarter / Signed partners | 50%+ |
| Time to first sourced opportunity | Days from partner signature to first approved registration | Under 90 days |
| Deal registration SLA | Registrations decided within 2 business days / Registrations | 95%+ |
| Intro give-get ratio | Intros we sent to partner / Intros partner sent to us | 0.5 to 1.0 |
| Certified consultants per Select+ partner | Count | 2+ |

**Lagging indicators**

| Metric | Formula | Target [Assumption] |
|---|---|---|
| Partner-sourced pipeline share | Sourced pipeline / Total new pipeline | 15% to 30% by month 12 |
| Partner-sourced win rate | Won / Closed, sourced opportunities | 1.3x to 2x direct |
| Partner CAC payback | (Payout + allocated partner team cost + direct cost to close) / (Net ACV × GM / 12) | At least 30% faster than direct |
| Incremental pipeline | Sourced pipeline × (1 − share of sourced accounts already engaged by direct in prior 180 days) | Report alongside gross sourced |
| Partner-sourced GRR | Gross revenue retention, partner-sourced cohort vs direct cohort | Equal to or better than direct |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Logo collection | 25 partners, 3 active | Recruited for announcement value, no business plans | Launch with 3 to 5; joint business plan per partner; quarterly tier review |
| Channel conflict | Direct reps refuse partner involvement or race partners to register | Reps lose credit on partner deals; unclear first-registration rule | Neutral comp for AEs; documented rules of engagement; 2-day conflict decision |
| Relabeled pipeline | Partner pipeline grows, total pipeline does not | Influence counted as sourced; marketplace transactions counted as sourced | Separate roles; evidence for each; incrementality check |
| Services conflict | SIs stop referring | Your professional services team competes for implementation | Route implementation to partners in their accounts; your team does escalation and complex work |
| Margin erosion | Gross margin drops as channel grows | Reseller discounts stacked with direct discounts | Discount floors per tier; deal desk approval for stacked discounts |
| Partner-sourced churn | Partner cohort churns faster | Partner oversold fit or under-implemented | Implementation CSAT in tiering; your CSM joins kickoff |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Lumacore** sells AI demand forecasting to mid-market manufacturers and distributors that run a mid-market cloud ERP. Average ACV $60,000 [Assumption], gross margin 78% [Assumption]. Direct CAC per new customer $54,000 [Assumption].

**Unit economics before launch.**

```
Direct payback        = 54,000 / (60,000 × 0.78 / 12)                     = 54,000 / 3,900 = 13.8 months
Referral-sourced CAC  = 9,000 payout (15%) + 12,000 AE and SE cost to close
                        + 8,000 allocated partner team cost               = 29,000
Referral payback      = 29,000 / 3,900                                    = 7.4 months
Partner manager break-even = 180,000 loaded cost / (54,000 − 21,000 saved per deal) = 5.5 incremental deals per year
```

**Launch.** Lumacore scored 22 candidate ERP implementation firms and signed 4: three regional SIs and one national firm. It also listed on a cloud marketplace and signed a referral agreement with a fractional CFO network. A partner manager was hired in month 1.

**Results at month 12.**

| Partner | Sourced opps | Won | Sourced ARR | Influenced opps | Notes |
|---|---|---|---|---|---|
| Regional SI A | 14 | 6 | $372,000 | 9 | Premier by month 9 |
| Regional SI B | 9 | 3 | $165,000 | 4 | Select |
| Regional SI C | 1 | 0 | $0 | 2 | Practice lead left in month 4 |
| National SI | 3 | 1 | $90,000 | 11 | Mostly influence on large deals |
| Fractional CFO network | 6 | 2 | $96,000 | 0 | Small deals, fast cycles |
| Marketplace | 0 sourced | 4 transacted | n/a | n/a | All 4 were direct deals using the marketplace for procurement |
| **Total sourced** | **33** | **12** | **$723,000** | | |

Partner-sourced win rate: 12 / 33 = 36% against a direct win rate of 22%. Partner-sourced share of new pipeline reached 24% by month 12.

**What went wrong.**
1. **The first quarterly report counted marketplace transactions as sourced**, overstating partner ARR by $280,000. All four had been direct deals where the buyer asked to use cloud spend. RevOps separated transacted from sourced; the marketplace was still worth keeping because those four deals averaged 34 fewer days in procurement.
2. **Channel conflict with a direct AE.** Regional SI A registered an account the AE had emailed (with no reply) 60 days earlier. The AE protested. Under the written rule (no meeting or open opportunity in 90 days) the registration stood, but the dispute took 9 days to resolve. Lumacore moved conflict decisions to a 2-day SLA and kept AEs whole on quota credit.
3. **Incrementality was lower than the gross number.** RevOps found that 7 of the 33 sourced accounts had been engaged by direct outbound in the prior 180 days. Incremental sourced pipeline was about 79% of gross. The program still cleared the partner manager break-even (12 wins versus 5.5 needed), but the board deck now shows both numbers.

## 10. Reusable template

Partner program design file. Keep it in version control and change it only at quarterly reviews. Download: [10-partner-program-design.yaml](../templates/10-partner-program-design.yaml)

```yaml
# Partner program design. All economics are starting assumptions to be tuned quarterly.
program:
  owner: "{{head_of_partnerships}}"
  review_cadence: quarterly
  launch_partner_limit: 5
partner_selection_weights:
  icp_customer_overlap: 0.30
  economic_motive: 0.25
  trusted_advisor_position: 0.20
  capacity_and_enablement: 0.15
  conflict_risk_inverse: 0.10
economics:
  referral_fee_pct_first_year_acv: { registered: 0.10, select: 0.15, premier: 0.20 }
  resale_discount_pct: { select: 0.20, premier: 0.25 }
  max_stacked_discount_pct: 0.35
  payout_trigger: cash_received
  payout_days_after_cash: 30
attribution:
  sourced:
    requires: approved_deal_registration_before_first_meeting
    lookback_no_direct_activity_days: 90
  influenced:
    requires: partner_touch_record_with_evidence
    touch_types: [exec_intro, reference, technical_validation, joint_call, services_scoping]
  transacted:
    requires: partner_paper_or_marketplace_offer_id
    counts_as_sourced: false
  fulfilled:
    requires: partner_sow_reference
  report_roles_separately: true
rules_of_engagement:
  first_approved_registration_wins: true
  registration_valid_days: 90
  registration_renewals: 1
  open_direct_opportunity: influenced_only
  conflict_decision_sla_business_days: 2
  direct_ae_quota_credit_on_sourced: full
tiers:
  registered:
    criteria: { signed_agreement: true, certified_sellers: 1 }
  select:
    criteria: { sourced_arr_ttm: 150000, or_sourced_deals_ttm: 6, certified_technical: 2, implementation_csat_min: 4.0 }
    benefits: [partner_se_support, joint_marketing]
  premier:
    criteria: { sourced_arr_ttm: 500000, certified_technical: 5, implementation_csat_min: 4.3, joint_business_plan: true }
    benefits: [mdf, roadmap_briefings, shared_leads]
  demotion_rule: two_consecutive_quarters_below_criteria
enablement:
  sales_certification_hours: 2
  technical_certification_days: 1
  demo_tenant_per_partner: true
  joint_value_prop_one_pager: true
joint_business_plan:   # one per partner, per quarter
  - partner: "{{partner_name}}"
    quarter: "{{quarter}}"
    intros_to_us_target: 0
    intros_to_partner_target: 0
    sourced_pipeline_target: 0
    certifications_target: 0
    events: []
metrics:
  active_partner_rate_target: 0.50
  time_to_first_sourced_opp_days_max: 90
  sourced_pipeline_share_target: 0.20
  report_incremental_alongside_gross: true
```

## Related playbooks

- [03 · TAM and SAM modeling](03-tam-and-sam-modeling.md): partner reach as a SAM multiplier, not an assumption.
- [05 · Competitive displacement campaigns](05-competitive-displacement.md): SIs often know incumbent renewal dates first.
- [06 · Enterprise account penetration](06-enterprise-account-penetration.md): SIs and alliances that already hold enterprise relationships.
- [09 · PLG plus SLG](09-plg-plus-slg.md): integration marketplaces as a product-led acquisition path.
- [11 · Sales funnel diagnostics](11-sales-funnel-diagnostics.md): comparing partner and direct conversion by stage.
- [13 · Expansion and retention](13-expansion-and-retention.md): partner-sourced cohort retention.
