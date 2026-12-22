# Unit Economics (`UNIT_ECONOMICS.md`)

## Customer Lifetime Value (LTV) to Meterline
Meterline sells committed-use LLM API capacity at a flat **20% discount off provider list prices** and operates an automated routing gateway.

- **Average target customer gross list spend**: **$6,000/month** ($72,000/year).
- **Customer invoice with Meterline (20% discount)**: **$4,800/month** ($57,600/year ARR).
- **Meterline gross margin assumption**: Meterline procures wholesale/committed capacity at ~32% below list and captures additional routing arbitrage on mixed workloads, yielding a conservative **15% net gross margin** on billed revenue (plus a $199/mo routing gateway platform fee on mid-market accounts, excluded here to stay conservative).
- **Gross profit per customer**: `$4,800 * 0.15 = $720/month` (`$8,640/year`).
- **Average customer retention**: **24 months** (annual committed contracts with sticky gateway SDK integration; ~4% monthly logo churn equivalent).
- **Customer LTV (gross profit basis)**: `$720/month * 24 months = $17,280 LTV` (and **$57,600** in annual contracted revenue / ARR per won logo).

## Customer Acquisition Cost (CAC) by GTM Channel
- **Organic Show HN / X / Dev.to content**: Essentially **$0 ad spend**. Including ~15 hours of founder/engineer time valued at $100/hr ($1,500) yielding 40 audits and 1–2 customers, blended **CAC ≈ $750–$1,500**.
- **Community Slack/Discord + Founder Outreach**: ~10 hours/month ($1,000 time cost) yielding ~30 audits and 1 customer → **CAC ≈ $1,000**.
- **Meterline Gateway Trial / Inbound Cross-Sell**: Zero incremental acquisition cost (prospect already in funnel); marginal email/compute cost <$1 → **CAC ≈ $50** (tool hosting + LLM intake cents).
- **LLM Intake API Cost**: Hard-capped at <=$0.02/parse and <=$5/day ($150/month max), negligible per lead (<$0.20/email lead).
- **Blended LTV:CAC Ratio**: At ~$900 blended CAC vs. $17,280 gross-profit LTV, **LTV:CAC ≈ 19:1** (payback period < 1.3 months).

## Required Conversion Funnel for Profitability
For TokenPilot to be profitable immediately on a channel with **$1,000** fully-loaded monthly content/outreach effort:
- Suppose **100 completed audits/month** (filtering for ≥$1,000/mo waste: ~35% = **35 qualified high-savings audits**).
- **Audit → Email & Call Booked**: **20%** of qualified high-savings users book a Meterline call (`35 * 0.20 = 7 calls/month`).
- **Call Booked → Paying Customer**: **25%** close rate (`7 * 0.25 ≈ 1.75 new customers/month`, conservatively **1–2 customers/month**).
- **End-to-end Audit → Paying Customer**: `0.35 * 0.20 * 0.25 = 1.75%` of all audits (or **5.0%** of >$1,000/mo audits).
- **Monthly Gross Profit Added**: `1.75 * $720/mo = $1,260/mo` recurring gross profit added *every month* (exceeding $1,000 monthly CAC in Month 1 and compounding).

## What Must Be True to Drive $1M ARR in 18 Months
- At **$57,600 ARR per customer** ($4,800/mo billed), **$1,000,000 ARR requires 18 active paying customers** (`18 * $57,600 = $1,036,800 ARR`).
- Accounting for ~15% annual logo churn over 18 months, Meterline needs **~21 closed-won customers** across 18 months (~**1.2 new customers/month**).
- Working backward through the funnel (`1.2 / 0.0175`): TokenPilot needs **~70 qualified/total audits per month** (~**1,260 total audits over 18 months**), **~250 qualified >$1k/mo leads**, and **~84 sales calls booked**.
- Key assumptions that must hold: (1) average customer maintains ≥$4,800/mo Meterline spend, (2) ≥30% of audits come from teams spending >$3k/mo, and (3) public `/report/[slug]` sharing creates a ≥1.2x referral viral coefficient inside engineering teams and CFO reviews.

