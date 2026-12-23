# 09 · Product-led growth combined with sales-led growth

> Sales should engage a self-serve account only when account-level usage, ICP fit and buying intent together predict a contract larger than self-serve would produce on its own, and that incremental lift should be measured with a holdout, not assumed.

| | |
|---|---|
| **Owner** | Head of Growth (score and in-product motion) and VP Sales (routing and follow-up), with RevOps or a GTM engineer owning the data pipeline |
| **Time to first signal** | 4 to 6 weeks to ship v1 scoring and routing; one quarter for holdout results |
| **Best fit stage** | Series A to C, 1,000+ signups or 300+ active workspaces per month, sales-assisted ACV at least 5x self-serve ARPA |
| **Primary metric** | Incremental ARR per product-qualified account (treated minus holdout) |

## 1. The business problem

A product with a self-serve funnel produces thousands of signups. Two default responses both lose money:

- **Sales ignores self-serve.** A 14-person team at a 900-employee company pays $420 a month on a credit card for a year. Nobody notices that 6 other teams at the same company are on free plans, that the security team just viewed the SSO docs, and that a $60k annual contract is available.
- **Sales calls every signup.** SDRs email each new user within an hour. Users who were mid-evaluation get annoyed, self-serve conversion falls, and AEs spend time on accounts that would have paid $30 a month without them, then claim commission on it.

The underlying mistake is scoring individual leads (PQLs) when B2B buying happens at the account level. Seven users from one domain each look small; together they are the strongest signal in your database. The fix is the product-qualified account (PQA): usage aggregated to the account, combined with ICP fit and intent, routed by explicit rules, synced from the warehouse into the CRM, and judged by incremental revenue.

## 2. When to use this (and when not to)

**Use it when:**

- You have meaningful self-serve volume: roughly 1,000+ signups or 300+ active workspaces per month [Assumption]. Below that, a person can review accounts weekly by hand.
- The product gets more valuable as more people at a company use it (collaboration, shared data, admin controls).
- There is a clear sales-assisted tier whose ACV is 5x or more the self-serve ARPA [Assumption]. Without that gap, an AE cannot pay for themselves on top of self-serve.
- Product events are already tracked with user and workspace IDs.

**Do not use it when:**

- The product is single-player and value does not grow with seats or teams. Sales assistance will mostly cannibalize self-serve.
- Self-serve ARPA and sales ACV are close (for example, $8k versus $12k). Invest in self-serve conversion instead.
- You cannot map users to companies (consumer-heavy signups on personal emails with no workspace concept). Fix identity first.

## 3. Required data and technology

**Data inputs**

| Field | Source | Refresh cadence | Owner |
|---|---|---|---|
| Product events (user_id, workspace_id, event_name, timestamp, properties) | Segment, RudderStack or PostHog into the warehouse | Streaming or hourly | Data engineering |
| User to workspace to account mapping | Product database plus email domain; enrichment for company name | Hourly | GTM engineer |
| Billing: plan, seats, MRR, payment method | Stripe or Chargebee | Hourly | Finance ops |
| ICP tier and disqualifiers | CRM `Account.ICP_Tier__c` (see [02](02-icp-development-and-segmentation.md)) | Nightly | RevOps |
| Intent events: pricing page, plan-limit hits, SSO or security docs, billing page | Web analytics plus product events | Hourly | Growth |
| Sales touches and outcomes | CRM activities and opportunities | Real time | RevOps |

**Tech stack**

| Layer | Example tools | Build vs buy note |
|---|---|---|
| Event collection | Segment, RudderStack, PostHog | Buy. Define an event taxonomy before tracking more events. |
| Warehouse | Snowflake, BigQuery, Databricks | Buy. The scoring must live here, not in the CRM. |
| Transformation | dbt | Build. PQA logic is a versioned dbt model. |
| Reverse ETL | Hightouch, Census | Buy. Writes scores and usage fields to CRM objects. |
| CRM and routing | Salesforce or HubSpot, plus assignment rules or a routing tool | Buy. |
| Alerts | Slack via reverse ETL destination or n8n | Build. Hot PQAs only, or alerts get muted. |
| In-product messaging | Intercom, Appcues, Pendo | Buy. For Tier C and pre-activation accounts. |

## 4. Execution workflow

**Step 1. Define value and intent events from data.** Owner: Head of Growth. SLA: 2 weeks.

For workspaces created 3 to 9 months ago, compare paid conversion and 90-day retention between those that did each candidate event in their first 14 days and those that did not. Keep events with a large, consistent gap. Typical output:

| Event class | Example events | Role in score |
|---|---|---|
| Activation | First dashboard published with live data | Gate: no sales touch before this, unless requested |
| Depth | Integration connected, workflow scheduled, 3+ dashboards shared | Depth points |
| Breadth | Distinct weekly active users, distinct teams | Breadth points |
| Buying intent | Pricing page view, plan-limit hit, SSO settings viewed, security page viewed, admin invites 5+ users in a day | Intent points |

**Step 2. Resolve identity to accounts.** Owner: GTM engineer. SLA: 2 weeks.

- Map users to accounts by corporate email domain, then roll subsidiaries to the parent account using CRM hierarchy.
- For personal email domains (gmail.com, outlook.com), use workspace name plus enrichment; if no match, leave them unscored rather than guess.
- Mark education, agency and consultancy domains with a flag. Agencies create many users from many client domains and look like enterprise expansion when they are not.

**Step 3. Build the PQA score.** Owner: GTM engineer with Head of Growth. SLA: 1 week.

| Component | Points | Rule (14-day window unless stated) |
|---|---|---|
| Fit | 0 to 30 | ICP tier A = 30, B = 20, C = 5, Excluded = 0 |
| Breadth | 0 to 25 | Weekly active users: 1 = 0, 2 to 4 = 8, 5 to 9 = 16, 10+ = 25 |
| Depth | 0 to 20 | 2 points per key depth event, capped at 20 |
| Momentum | 0 to 15 | Weekly active users up 20%+ week over week, or 3+ new active users from zero |
| Intent | 0 to 10 | Any buying-intent event in the last 7 days |

Thresholds: `PQA` at 65+, `Hot PQA` at 80+, both only for ICP tier A or B.

```sql
-- models/marts/pqa_scores.sql (Snowflake syntax)
with usage as (
  select
    account_id,
    count(distinct iff(event_ts >= dateadd(day, -7, current_date), user_id, null)) as wau,
    count(distinct iff(event_ts <  dateadd(day, -7, current_date), user_id, null)) as wau_prev,
    count_if(event_name in ('integration_connected', 'workflow_scheduled', 'dashboard_shared')) as depth_events,
    max(iff(event_name in ('pricing_viewed', 'plan_limit_hit', 'sso_settings_viewed', 'security_page_viewed'),
            event_ts, null)) as last_intent_ts
  from {{ ref('fct_product_events') }}
  where event_ts >= dateadd(day, -14, current_date)
  group by 1
),
scored as (
  select
    u.account_id, a.icp_tier, u.wau, u.wau_prev, u.last_intent_ts,
    case a.icp_tier when 'A' then 30 when 'B' then 20 when 'C' then 5 else 0 end as fit_pts,
    case when u.wau >= 10 then 25 when u.wau >= 5 then 16 when u.wau >= 2 then 8 else 0 end as breadth_pts,
    least(u.depth_events * 2, 20) as depth_pts,
    case when u.wau_prev > 0 and u.wau::float / u.wau_prev >= 1.2 then 15
         when u.wau_prev = 0 and u.wau >= 3 then 15 else 0 end as momentum_pts,
    iff(u.last_intent_ts >= dateadd(day, -7, current_date), 10, 0) as intent_pts
  from usage u
  join {{ ref('dim_accounts') }} a on a.account_id = u.account_id
  where not a.is_agency and not a.is_edu
),
final as (
  select *, fit_pts + breadth_pts + depth_pts + momentum_pts + intent_pts as pqa_score
  from scored
)
select
  *,
  case when icp_tier in ('A', 'B') and pqa_score >= 80 then 'Hot PQA'
       when icp_tier in ('A', 'B') and pqa_score >= 65 then 'PQA'
       else 'None' end as pqa_status
from final
```

**Step 4. Sync warehouse to CRM.** Owner: GTM engineer. SLA: 1 week.

| CRM field (Account) | Type | Sync cadence |
|---|---|---|
| `PQA_Score__c` | Number | Hourly |
| `PQA_Status__c` | Picklist: None, PQA, Hot PQA, Disqualified | Hourly |
| `PQA_Entered_Date__c` | Date (set once per episode) | Hourly |
| `Active_Users_7d__c`, `Active_Users_28d__c` | Number | Hourly |
| `Paid_Seats__c`, `Self_Serve_MRR__c`, `Plan__c` | Number, currency, picklist | Hourly |
| `Last_Intent_Signal__c`, `Last_Intent_Signal_Date__c` | Text, date | Hourly |
| `Activation_Complete__c` | Checkbox | Hourly |
| `Workspace_IDs__c` | Long text | Nightly |
| Contact: `Product_Role__c` (Owner, Admin, Member), `Last_Active_Date__c` | Picklist, date | Nightly |

Hightouch or Census matches on a stable account ID, not on name. Write to a dedicated field set so reps cannot overwrite synced values.

**Step 5. Route with explicit rules and SLAs.** Owner: VP Sales plus RevOps. SLA: live in week 6.

| Condition | Route to | SLA | Motion |
|---|---|---|---|
| Hot PQA, owned Tier A account | Account owner AE, Slack alert | 4 business hours | Help-first outreach to workspace owner, then multi-thread |
| Hot PQA or PQA, unowned Tier A | AE round robin | 1 business day | Same |
| PQA, Tier B | Product specialist or SDR | 1 business day | Help-first, offer admin onboarding session |
| Paying self-serve account becomes PQA | Account manager | 2 business days | Expansion: consolidation, security tier |
| Tier C, or below 65 | No human | n/a | In-product nudges, lifecycle email |

**When sales should not engage:**

- Before `Activation_Complete__c` is true, unless the user requests contact. Interrupting a trial before value is seen lowers self-serve conversion.
- When usage is declining 3 weeks running. That is a retention signal; route to CS, not sales.
- When the account has an open support escalation.
- Agency, education and personal-domain workspaces.
- When the only signal is one heavy user at a large company with no team usage. Nurture in-product until a second user appears.

**Step 6. Draw the packaging boundary.** Owner: Head of Growth plus VP Sales, approved by CEO. SLA: before routing goes live.

Put features that the end user needs to get value in self-serve. Put features that IT, security, procurement or finance needs in the sales-assisted tier.

| Self-serve (Team) | Sales-assisted (Business, Enterprise) |
|---|---|
| Core product, unlimited dashboards | SSO/SAML and SCIM provisioning |
| Up to 25 seats, credit card, monthly or annual | 26+ seats, invoicing, purchase orders |
| Standard integrations | Audit logs, data residency, custom DPA |
| Community and email support | Named support, uptime SLA, admin controls |

Two rules keep the boundary honest. First, the sales-assisted floor ACV must be high enough to pay for the motion: here $15k [Assumption]. Second, never gate core value behind a sales call; that only adds friction for buyers who would have paid anyway.

**Step 7. Set credit rules and a holdout before launch.** Owner: VP Sales plus CFO. SLA: before routing goes live.

- AEs earn commission on sales-assisted contracts (Business or Enterprise, annual).
- On self-serve upgrades in a PQA account, AEs earn commission only on ARR above the account's self-serve MRR x 12 at the time it became a PQA. This stops paying for revenue that would have arrived anyway.
- Randomly hold out 20% of PQAs [Assumption] from all sales contact for one quarter. They still receive in-product messaging.

```
ARR per PQA (treated)  = (Sales-assisted ARR + self-serve ARR) from treated PQAs / treated PQAs
ARR per PQA (holdout)  = Same, for holdout PQAs
Incremental ARR per PQA = Treated - Holdout
Motion ROI             = (Incremental ARR per PQA x PQAs per quarter x Gross margin) / Quarterly cost of the sales team working PQAs
```

**Decision gate:** after one quarter, if incremental ARR per PQA does not cover the fully loaded cost of the team working PQAs within 12 months of gross-margin payback, tighten the threshold (score 75+) or narrow to Tier A only, and rerun.

**Step 8. Recalibrate monthly.** Owner: GTM engineer. SLA: first week of each month.

Track precision (PQAs that became opportunities) and recall (sales-assisted wins that were PQAs at least 7 days before opportunity creation). Adjust weights when precision falls below target or recall shows wins coming from accounts the score missed.

## 5. Example messaging

**Help-first email to the workspace owner (Hot PQA, Tier A).** Under 90 words.

> Subject: {{workspace_name}} setup
>
> {{first_name}}, I work with {{segment}} teams on {{product}}. Your workspace has grown to {{active_users}} people across {{team_count}} teams, which is usually when admins ask about permissions and {{integration}} limits. Happy to do a 20-minute review of your setup and show what {{peer_company_type}} teams standardized on at this stage. No change to your plan unless you want one.

*Why it works:* references aggregate workspace facts the owner already sees, offers help tied to the stage they are in, and removes the fear of a forced upgrade.

**In-product message at a plan-limit hit (Tier B, PQA).**

> You've reached the {{limit_name}} limit on Team. Most workspaces your size either archive older {{objects}} or move to Business for {{business_benefit}}. Book 15 minutes with {{specialist_name}} if you want help choosing, or upgrade here.

*Why it works:* appears at the moment of need, gives a non-sales option first, and lets the buyer self-select into a call.

**LinkedIn note to the economic buyer (after the owner engages).**

> {{first_name}}, {{active_users}} people on your {{department}} team are now using {{product}} for {{use_case}}, and {{owner_name}} asked us about SSO and centralized billing. I'd like to make sure the rollout fits {{company}}'s security requirements. Worth a short call with {{owner_name}} next week?

*Why it works:* only sent after the workspace owner opts in, names the internal champion, and frames the call around the buyer's risk (security), not a price.

**Expansion note to a paying self-serve admin.**

> {{first_name}}, you're paying for {{paid_seats}} seats, and {{free_workspaces}} other teams at {{company}} have started free workspaces. Consolidating into one account would give you a single admin view and SSO, and annual pricing would come to {{annual_price}}, about {{savings_pct}} less per seat than today. Want me to send a side-by-side?

*Why it works:* the trade is concrete (consolidation, control, lower unit price) and the ask is a document, not a meeting.

Privacy note: reference usage at the workspace level, never an individual's activity to a manager or buyer.

## 6. Automation opportunities

| Task | Automation approach | Human-in-the-loop checkpoint | Risk if fully automated |
|---|---|---|---|
| PQA scoring | dbt model on a schedule; tests on row counts and score distribution | GTM engineer reviews weekly score distribution | Silent pipeline break routes zero accounts, or every account |
| CRM sync | Hightouch or Census, hourly for status fields | RevOps monitors sync error reports daily | Overwrites, or matching on the wrong account |
| Hot PQA alerts | Slack message with account, score components, top users by role, suggested opener | AE decides whether and how to reach out | Auto-sent emails feel surveillance-like and hurt conversion |
| Account research brief | LLM summarizes usage pattern, ICP data and recent company news into 5 bullets on the account | AE verifies before using any fact in outreach | Hallucinated facts in a first email |
| Holdout assignment | Random assignment by hash of account ID at PQA entry | CFO or RevOps audits that holdout accounts received no sales touches | Reps contact holdout accounts and void the test |

## 7. Metrics and success criteria

**Leading indicators**

| Metric | Formula | Target |
|---|---|---|
| PQA volume | Accounts entering PQA or Hot PQA per week | Enough to fill 60 to 80% of assigned rep capacity [Assumption] |
| Speed to first touch (Hot PQA) | Median business hours from `PQA_Entered_Date__c` to first logged activity | Under 4 [Assumption] |
| PQA precision | PQAs that create an opportunity within 45 days / PQAs worked | 20 to 35% [Assumption] |
| Sync health | Successful sync runs / scheduled runs | 99%+ [Assumption] |

**Lagging indicators**

| Metric | Formula | Target |
|---|---|---|
| Incremental ARR per PQA | Treated ARR per PQA - holdout ARR per PQA | Positive and covering team cost within 12 months [Assumption] |
| Recall | Sales-assisted wins that were PQAs 7+ days before opp creation / sales-assisted wins from self-serve accounts | 70%+ [Assumption] |
| ACV multiple | Sales-assisted ACV / self-serve ARPA | 5x+ [Assumption] |
| Cannibalization check | Self-serve conversion rate in treated vs holdout PQAs | Treated not lower than holdout [Assumption] |

## 8. Failure modes

| Failure mode | Symptom | Root cause | Fix |
|---|---|---|---|
| Agency and edu false positives | High score, low precision, odd domains | Many users from many domains, no fit gate | Flag and exclude agency and edu; require Tier A or B |
| Pre-activation interruption | Self-serve conversion drops for treated accounts | Sales reaches out during the first days of a trial | `Activation_Complete__c` gate |
| Paying for inevitable revenue | Sales comp rises, total ARR does not | Credit given for self-serve upgrades | Credit only ARR above the pre-PQA self-serve baseline |
| Stale scores | Rep calls an account two days after usage spiked | Nightly sync | Hourly sync for status fields; real-time alerts for Hot PQA |
| No holdout | Leadership cannot tell whether the team adds revenue | Every PQA worked | 20% random holdout for at least one quarter |
| Gating core value | Fewer signups convert at all | Useful features moved to sales-only tiers | Gate IT, security and procurement needs, not user value |

## 9. Realistic example

> **Hypothetical example.** Company names, figures and results are invented for illustration.

**Tallyforge** sells an AI analytics workspace. $18M ARR [Assumption], 12,000 signups per month, Team plan at $30 per seat per month (self-serve ARPA about $6k), Business tier with SSO and audit logs at a $15k floor (average $32k). Sales had been calling every signup from a company with 200+ employees.

**v1.** The team built the score in Step 3 and routed PQAs to 4 AEs and 1 product specialist. 410 accounts reached PQA in the first quarter. 20% (82) were held out at random.

**What went wrong.**

1. *Precision was 9% in the first month.* The breadth component rewarded raw user counts. Marketing agencies and two universities dominated the Hot PQA list. Adding the agency and edu flags and the Tier A or B gate raised precision to 27% by month three.
2. *Early-trial interruption.* For the first 5 weeks, AEs contacted accounts before activation. Treated Tier B accounts converted to self-serve at 3.1% versus 4.4% in the holdout. After the activation gate, the gap closed.
3. *A comp dispute.* Two AEs claimed commission on self-serve upgrades that happened with no sales contact. The CFO introduced the baseline rule in Step 7 mid-quarter, which caused friction; it should have been in the plan before launch.
4. *Sync lag.* Nightly sync meant a median of 31 hours to first touch on Hot PQAs. Moving status fields to hourly sync brought it to 3.5 business hours.

**Holdout results after one quarter.**

| Group | PQAs | Sales-assisted wins | Self-serve upgrades | ARR | ARR per PQA |
|---|---|---|---|---|---|
| Treated | 328 | 22 at $32k = $704k | 18 at $6k = $108k | $812k | $2,476 |
| Holdout | 82 | 1 inbound at $30k | 8 at $6k = $48k | $78k | $951 |

- Incremental ARR per PQA = $2,476 - $951 = $1,525.
- Quarterly incremental ARR = $1,525 x 410 PQAs = $625k (applying the effect to all PQAs going forward).
- Quarterly loaded cost of the PQA team: 4 AEs and 1 specialist at about $275k per quarter [Assumption].
- Each quarter's $625k of incremental ARR yields $625k x 0.80 = $500k of annual gross profit at 80% gross margin [Assumption]. Payback on each quarter's team cost = $275k / ($500k / 12) = 6.6 months.

**Outcome.** Tallyforge stopped calling every signup from 200+ employee companies, which freed 3 SDRs for signal-based outbound ([04](04-signal-based-outbound.md)). The PQA motion became the main source of Business-tier pipeline (61% of new Business opportunities by the second quarter). Self-serve conversion in treated accounts matched the holdout after the activation gate. The holdout was reduced to 10% and kept permanently to keep measuring lift.

## 10. Reusable template

Standalone file: [../templates/09-pqa-scoring-and-routing.yaml](../templates/09-pqa-scoring-and-routing.yaml)

```yaml
pqa_model:
  version: "v1.0"
  window_days: 14
  exclusions: [agency, edu, personal_domain_unmatched, icp_tier_excluded]
  components:
    fit:       {max: 30, map: {A: 30, B: 20, C: 5, Excluded: 0}}
    breadth:   {max: 25, wau_bands: [{min: 10, pts: 25}, {min: 5, pts: 16}, {min: 2, pts: 8}]}
    depth:     {max: 20, pts_per_event: 2, events: ["{{depth_event_1}}", "{{depth_event_2}}"]}
    momentum:  {max: 15, rule: "WAU up 20%+ WoW, or 3+ new active users from zero"}
    intent:    {max: 10, lookback_days: 7, events: [pricing_viewed, plan_limit_hit, sso_settings_viewed]}
  thresholds: {pqa: 65, hot_pqa: 80, eligible_tiers: [A, B]}
  gates: {require_activation: true, exclude_declining_weeks: 3, exclude_open_escalation: true}
routing:
  - {when: "hot_pqa AND tier == A AND owned", to: account_owner, sla_business_hours: 4, alert: slack}
  - {when: "pqa AND tier == A AND NOT owned", to: ae_round_robin, sla_business_hours: 8}
  - {when: "pqa AND tier == B", to: product_specialist, sla_business_hours: 8}
  - {when: "pqa AND paying_self_serve", to: account_manager, sla_business_hours: 16}
  - {when: "otherwise", to: in_product_nudges}
credit:
  sales_assisted_contracts: full
  self_serve_upgrades_in_pqa: "ARR above self_serve_mrr_at_pqa_entry x 12 only"
holdout: {share: 0.20, assignment: "hash(account_id) at PQA entry", min_duration_days: 90}
```

## Related playbooks

- [02 · ICP development and segmentation](02-icp-development-and-segmentation.md): the fit component of the score.
- [04 · Signal-based outbound](04-signal-based-outbound.md): where freed SDR capacity goes.
- [06 · Enterprise account penetration](06-enterprise-account-penetration.md): what to do after the first Business contract lands.
- [13 · Expansion and retention](13-expansion-and-retention.md): PQA logic applied to paying accounts.
- [14 · GTM experimentation](14-gtm-experimentation.md): holdout design and sample sizes.
