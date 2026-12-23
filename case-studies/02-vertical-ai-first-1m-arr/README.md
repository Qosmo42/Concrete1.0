# Case study 2 · Policyloom: a vertical AI SaaS company goes from $143K to $1M ARR

> **Hypothetical case study.** Policyloom, its customers, partners and every number below are invented to show how I would plan and run this motion. Nothing here describes a real company or my own employment history. The one real market figure (the number of independent agencies) is cited where it appears. Inputs marked `[Assumption]` live in the blue cells of [`model.xlsx`](model.xlsx).

| | |
|---|---|
| **Company** | Policyloom (fictional): AI assistant for independent property and casualty (P&C) insurance agencies |
| **Product** | Reads the agency's inbox and its agency management system (AMS), then drafts policy checks, certificate of insurance (COI) requests, endorsement changes and renewal remarketing packets for a human account manager to approve |
| **Stage** | Seed, $2.4M cash `[Assumption]`, two founders, four engineers |
| **Starting point** | 14 paying agencies, $11.9K MRR, $143K ARR `[Assumption]` |
| **Goal** | $1M ARR before the cash runs out, with a motion a Series A investor will believe repeats |
| **Model** | [`model.xlsx`](model.xlsx): Inputs, Plan (24 months), Territory, Account scoring |
| **Exports** | [`territory-plan.csv`](territory-plan.csv), [`account-scoring.csv`](account-scoring.csv) |

---

## 1. Situation

Policyloom's first 14 customers came from the founders' network. They like the product: the median customer runs 60+ policy checks a month through it `[Assumption]`. But the founders cannot say which agencies are the best fit, they have priced every deal differently, and their pipeline is whoever answered a LinkedIn message that week.

The independent agency channel is large and fragmented. The Independent Insurance Agents & Brokers of America and Future One estimate about **39,000 independent P&C agencies and brokers** in the US in 2024 ([source](https://www.independentagent.com/news/big-i-and-future-one-release-2024-agency-universe-findings/)). Most are small businesses with no IT department, a principal who still sells, and account managers buried in servicing work.

## 2. The $1M ARR math

```
$1,000,000 ARR / 12             = $83,333 MRR needed
Blended new-agency MRR          = 50% × $450 + 42% × $1,350 + 8% × $3,900 = $1,104   [Assumption]
Net agencies needed at $1,104   ≈ 75 more than today, plus replacement for churn
```

There are two ways to get there, and the plan deliberately mixes them:

| Path | Agencies needed | What it requires | Why not only this |
|---|---|---|---|
| **Volume: small and mid agencies** | about 70 to 80 net new | Short cycles (30 to 45 days), self-guided pilot, low-touch onboarding | Higher churn, sensitive to price, needs a lot of top-of-funnel |
| **Upmarket: large agencies and clusters** | about 20 at $3,900 MRR | Security review, multi-location rollout, AMS edge cases | 4 to 6 month cycles; 20 large deals with two founders and one AE is not realistic in 12 months |

The model targets a mix of 50% small, 42% mid and 8% large agencies `[Assumption]`. The mid-size agency (11 to 50 staff, commercial-lines heavy) is the center of the ICP: big enough to feel servicing pain every day, small enough that the principal signs.

## 3. GTM thesis

**Win the account manager's day, sold to the principal as capacity: "handle 30% more accounts per account manager before you hire the next one."**

1. **Sell capacity, not AI.** Principals do not buy technology; they buy the ability to grow the book without adding payroll. Every message, demo and ROI page talks about accounts per account manager and hours of servicing work removed.
2. **Pilot on their own work.** A 14-day pilot connected to the agency's real inbox and AMS, with a target of 25 completed policy checks. Agencies that hit that number convert; agencies that don't, don't. That makes the pilot itself the qualification step.
3. **Human approval is the product, not a limitation.** An AI that misses a coverage gap creates errors and omissions (E&O) exposure for the agency. Every output is a draft with the source documents linked, approved by a licensed person. This is also the answer to the principal's first objection.
4. **Geographic density before national reach.** Independent agents talk to each other at state association events, in agency networks and in peer groups. Ten customers in one region sell the eleventh. Ten customers scattered over ten states do not.

## 4. ICP and account scoring model

| Criterion | Weight | What earns a 5 | How to find it |
|---|---|---|---|
| Commercial lines share | 20 | 60%+ of premium is commercial lines (more certificates, endorsements and policy checks) | Agency website, carrier appointments, LinkedIn titles |
| Supported AMS in use | 20 | Runs an AMS Policyloom integrates with today | Job posts naming the AMS, discovery call |
| Staffing strain | 20 | Open customer service rep (CSR) or account manager roles for 60+ days, or posted turnover | Job boards, careers page |
| Growth or M&A trigger | 15 | Acquired a book, joined a network or opened a location in the last 12 months | State filings, press, association news |
| Principal reachable | 15 | Owner or COO active in the state association or reachable through a mutual contact | Association rosters, customer referrals |
| Cat-exposed book | 10 | Meaningful coastal or wind-exposed property book (renewal remarketing pressure every spring) | Location, carrier mix |

```
Score = Σ (criterion score × weight) / (5 × Σ weights) × 100
Tier A ≥ 70   Tier B ≥ 52   Tier C ≥ 38   below 38 = nurture
```

The 30 fictional agencies in [`account-scoring.csv`](account-scoring.csv) split 8 Tier A, 11 Tier B, 5 Tier C and 6 nurture. **Staffing strain** carries a high weight because it is both a pain signal and a timing signal: an agency with an open account manager role for 60 days is feeling the problem now, and has a budget line (the unfilled salary) that the product can partly replace.

**Negative ICP** (do not pursue even if inbound): personal-lines-only agencies under five staff (low volume, price-driven), captive agents (carrier controls their tech stack), agencies on an AMS with no integration (the pilot cannot show value).

## 5. Territory plan: beachhead sequencing

Policyloom sells by geography, in waves, because referrals and association events are regional. The national total comes from the source above; the split by region and the share on a supported AMS are planning assumptions to be replaced with a licensed agency list.

| Wave | Geography | Agencies (assumed) | On a supported AMS (assumed) | Serviceable | Coverage |
|---|---|---|---|---|---|
| 1 (M1-M6) | Gulf South: AL, MS, LA, FL Panhandle | 2,400 | 45% | 1,080 | Founder |
| 1 (M1-M6) | Georgia and Tennessee | 2,900 | 40% | 1,160 | Founder + AE1 |
| 2 (M7-M12) | Texas | 6,000 | 40% | 2,400 | AE1 + partner |
| 2 (M7-M12) | Carolinas and Virginia | 3,800 | 40% | 1,520 | AE2 |
| 3 (M13-M24) | Midwest (OH, IN, IL, MI) | 7,200 | 35% | 2,520 | AE3 + partner |
| 3 (M13-M24) | Rest of US | 16,700 | 30% | 5,010 | Partner and inbound only |
| | **Total** | **39,000** | | **13,690** | |

**Why the Gulf South first:** coastal property renewals and carrier non-renewals create a spike of remarketing and policy-checking work every spring, which makes the pain obvious and the pilot easy to measure. It is also close enough for in-person visits at state association events, which matter in this channel.

**Saturation check:** the model needs about 72 new agencies by month 13. Waves 1 and 2 hold 6,160 serviceable agencies `[Assumption]`. At a 15% meeting-to-close rate the team needs roughly 480 first meetings, about 8% of the serviceable base in those regions. That is achievable without burning through the market, which is the check [playbook 03](../../playbooks/03-tam-and-sam-modeling.md) asks for.

## 6. Campaign strategy

### Campaign 1: "before you hire the next account manager" (signal-based outbound)

- **Trigger:** the agency has posted a CSR or account manager role, or the role has been open 30+ days. Scored and routed within 48 hours (see [playbook 04](../../playbooks/04-signal-based-outbound.md)).
- **Who:** the principal or agency operations lead, never the open role's future peers.
- **Sequence:** 10 business days: email, call, LinkedIn, email with a one-page capacity calculator, call, break-up email.

> Subject: your commercial lines account manager opening
>
> {{first_name}}, saw {{agency}} is hiring a commercial lines account manager. Most agencies we work with are short-staffed on exactly that seat. Policyloom drafts policy checks and COI requests from your inbox and {{ams}}, and your team approves each one. One Mobile agency now handles about 30% more accounts per account manager. Worth 20 minutes before you fill the role?

Why it works: the trigger is specific and current, the message offers an alternative to a cost the principal is about to take on, and "your team approves each one" answers the E&O worry before it is raised. (The Mobile agency and the 30% figure are part of this hypothetical case; in real use, quote only verified customer results with permission.)

### Campaign 2: spring renewal season (event-driven, Gulf South and Texas)

- **Timing:** February to May, ahead of coastal property renewals.
- **Offer:** a free "renewal remarketing backlog" check: connect the AMS read-only, Policyloom lists the renewals in the next 120 days that need remarketing and drafts the first five packets.
- **Channel:** co-hosted webinar with a state agents association, followed by AE outreach to attendees within 24 hours.

### Campaign 3: agency network and cluster partnerships

- **Partners:** agency networks and clusters that give member agencies carrier access and shared services. Members trust their network's vendor list.
- **Deal:** member pricing (10% off) plus a 15% revenue share to the network on network-sourced MRR `[Assumption]`, with co-branded onboarding.
- **AMS marketplace:** list Policyloom in the integration marketplace of each supported AMS. This is a credibility asset more than a lead source at first.
- **Target:** partners produce 0.5 new agencies in month 7, growing by 0.35 a month to a cap of 5 a month `[Assumption]`. Partner economics and the co-selling motion follow [playbook 10](../../playbooks/10-partner-led-distribution.md).

### Campaign 4: referral

- Every paying agency gets one month free for each referred agency that pays for two months.
- Ask at the moment of value: the first month the agency passes 100 completed policy checks, the CSM asks for one introduction.
- Modeled at 1.2% of the customer base per month `[Assumption]`, which becomes a meaningful channel only after 100 customers.

## 7. Sales process

| Stage | Exit criteria | Target time |
|---|---|---|
| 1. Discovery | Principal confirms servicing workload, AMS in use, accounts per account manager today | Day 0 |
| 2. Pilot setup | Read-only AMS connection and inbox access live; pilot success metric agreed (25 completed checks in 14 days) | Day 3 |
| 3. Pilot | Weekly check-in; usage tracked by account manager | Day 3 to 17 |
| 4. Business case | Hours saved and accounts-per-manager math reviewed with principal | Day 18 |
| 5. Closed | Annual agreement with monthly billing, or monthly with a 10% premium | Day 21 to 35 |

**Pilot-to-paid is the metric that matters.** Target 60%+ `[Assumption]`. Below 45% means either the wrong agencies are entering pilots (fix the ICP gate) or time to first value is too slow (fix onboarding).

## 8. Financial model

The model runs 24 months. New customers are expected values per month, so fractional agencies appear; read them as run rates.

**Core formulas**

```
New agencies(m)   = Founder + Ramped AEs × 3.0 + Partner(m) + Referral rate × Customers(m − 1)
Closing MRR(m)    = Opening + New agencies × $1,104 + Opening × 1.5% expansion − Opening × 1.2% churn
Net burn(m)       = Payroll + COGS + partner rev share + marketing + G&A − MRR
Burn multiple     = Net burn over trailing 3 months / net new ARR over the same 3 months
```

**Outputs** (base case)

| | M1 | M6 | M12 | M13 | M18 | M24 |
|---|---|---|---|---|---|---|
| Paying agencies | 16 | 34 | 70 | 80 | 138 | 227 |
| MRR | $14.9K | $35.4K | $80.6K | $92.4K | $164.6K | $281.4K |
| ARR | $179K | $425K | $967K | **$1.11M** | $1.98M | $3.38M |
| Monthly cost | $106K | $130K | $153K | $155K | $187K | $206K |
| Net burn | $92K | $94K | $72K | $62K | $23K | cash-flow positive |
| Ending cash | $2.31M | $1.84M | $1.32M | $1.26M | $1.03M | $1.23M |

- **$1M ARR in month 13**, having used about $1.14M of the $2.4M seed.
- **Lowest cash point is $1.02M in month 19**, and the company turns cash-flow positive in month 20.
- **Burn multiple** falls from 1.6 in month 6 to 0.74 in month 12 and 0.58 in month 13. Below 1.0 is a strong signal for a Series A investor.
- **Gross margin** sits around 84% after LLM, infrastructure and API costs of $160 per agency per month and partner revenue share `[Assumption]`.

**Where the first $1M comes from** (new agencies, months 1 to 13)

| Channel | New agencies | Share |
|---|---|---|
| AE-sourced | 33.0 | 46% |
| Founder-led | 22.0 | 31% |
| Partner-sourced | 10.8 | 15% |
| Referral | 5.7 | 8% |
| **Total** | **71.5** | |

By month 24, partners and referral produce 43% of new agencies each month. That shift is the repeatability story: the company stops depending on founder selling, and its acquisition cost falls as partner and referral volume grows.

**Unit economics check**

```
AE cost per month              = $125,000 OTE × 1.2 load / 12          = $12,500
Ramped AE output               = 3 agencies × $1,104 MRR               = $3,312 new MRR per month
AE acquisition cost per agency = $12,500 / 3                           ≈ $4,170
Payback on gross margin        = $4,170 / ($1,104 × 84%)               ≈ 4.5 months
Annual new ARR per ramped AE   = $3,312 × 12 × 12                      ≈ $477K, about 3.8x OTE
```

A 4.5-month payback looks excellent, which is exactly why it needs testing early. The two assumptions most likely to be wrong are AE productivity (3 closed agencies a month at a 30 to 45 day cycle) and churn (1.2% a month, about 13% a year). Small agencies churn when the principal who bought the product retires or sells the agency. Track logo churn by size band from month one.

## 9. 30/60/90-day execution plan

| Phase | Workstream | Deliverable | Owner | Exit criterion |
|---|---|---|---|---|
| **Days 1-30** | ICP | Win/loss review of all 14 customers and 20 lost deals; scoring model v1 | Founder (CEO) | Written ICP with negative ICP; 300 Gulf South and Georgia/Tennessee agencies scored |
| | Pricing | Three published tiers by agency size; annual agreement with monthly billing | CEO | Every new proposal uses the price book |
| | Pilot | 14-day pilot playbook with the 25-check success metric and a time-to-first-value target of 48 hours | Founder (CTO) + CSM | 3 new pilots run on the new playbook |
| | Data | CRM fields: AMS, size band, commercial share, staffing signal, pilot checks completed | Founder + contractor | Dashboard shows pilot progress per agency |
| | Hiring | AE1 offer out (starts month 3) | CEO | Accepted |
| **Days 31-60** | Outbound | Campaign 1 live in Wave 1; founder runs 40 first meetings | CEO | 12 pilots started; pilot-to-paid ≥ 50% on completed pilots |
| | Proof | Three customer case studies with verified hours saved, approved by the customers | CEO + CSM | Published, with permission |
| | Partners | Shortlist of agency networks and AMS marketplaces; first two partner conversations | CEO | One partner agrees to a pilot program for members |
| | Events | One state association event and one co-hosted webinar booked for renewal season | CEO | Dates confirmed |
| **Days 61-90** | Sales process | Written sales process and discovery guide for AE1, drawn from the founder's calls (see [playbook 08](../../playbooks/08-founder-led-to-repeatable-sales.md)) | CEO | AE1 shadows 10 calls and runs 5 with the founder observing |
| | Referral | Referral program live; ask triggered at 100 completed checks | CSM | First 3 referred meetings |
| | Retention | Health score: weekly active account managers, checks completed, open support tickets (see [playbook 13](../../playbooks/13-expansion-and-retention.md)) | CSM | Every customer has a health score; at-risk agencies have a save plan |
| | Review | 90-day board update against the model | CEO | ARR ≥ $250K and pilot-to-paid ≥ 55% |

## 10. Leading indicators and kill criteria

| Metric | Target `[Assumption]` | Act if |
|---|---|---|
| Time to first value (first approved policy check) | ≤ 48 hours from connection | Over 5 days: onboarding problem, fix before more pilots |
| Pilot-to-paid | ≥ 60% | Below 45% for 2 months: tighten the ICP gate on pilots |
| First meeting to pilot | ≥ 35% | Below 25%: messaging or targeting problem |
| Weekly active account managers per customer | ≥ 70% of seats | Below 50%: churn risk, CSM save play |
| Monthly logo churn | ≤ 1.2% | Above 2% for a quarter: pause partner expansion, fix retention first |
| Burn multiple, trailing 3 months | ≤ 1.0 by month 12 | Above 1.5 in month 12: cut programs, delay AE3 |

## 11. Risks

| Risk | Early warning | Mitigation |
|---|---|---|
| E&O exposure from an AI miss | Customer or carrier asks who is liable for a missed exclusion | Human approval on every output with linked source documents; clear terms; ask an insurance attorney to review contract language |
| AMS vendor restricts API access | Integration errors, changes in partner terms | Read-only, documented APIs only; second integration path via email and document parsing |
| Agency consolidation | Customer acquired by an aggregator that mandates its own tools | Treat acquirers as an upmarket segment; build a cluster offering |
| Seasonality | Pipeline drops in Q4 as agencies handle year-end renewals | Front-load outbound in Q1 to Q2; use Q4 for referrals and expansion |
| Founder becomes the bottleneck again | Founder still runs more than 30% of first meetings at month 6 | AE1 ramp schedule with dates; founder moves to partners at month 7 as the model assumes |

## 12. Assumptions register

The ones that move the answer most, in order: AE productivity (3 agencies a month), monthly churn (1.2%), blended price ($1,104 MRR), partner ramp (start month 7, +0.35 a month), and the AE start months (3, 9, 15). All are blue cells on the Inputs sheet.
