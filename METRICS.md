# Product & Growth Metrics (`METRICS.md`)

## North Star Metric
**Qualified High-Savings Reports Shared or Saved per Week** — specifically, unique audits identifying **>= $1,000/month** in deterministic savings where the user either generates a `/report/[slug]` share link or submits their email.

**Why this fits TokenPilot:** An LLM cost audit is an episodic, high-intent workflow that an engineering team runs 2–4 times per year (after a billing spike or new launch). Optimizing for Daily Active Users (DAU) would be completely wrong and encourage gimmicks. What actually drives revenue for Meterline is *high-waste teams trusting the math enough to circulate the report internally or request a quote*.

## 3 Input Metrics That Drive the North Star
1. **Calculator Completion Rate** (`% of landing visitors who complete at least one cost calculation`): Measures whether the Plain-English AI intake + CSV importer + manual builder remove token-estimation friction.
2. **AI Intake Acceptance Rate** (`% of AI-parsed drafts confirmed without discarding`): Measures prompt accuracy, alias mapping, and whether `AI-inferred` badges build trust rather than confusion.
3. **Report Share & Lead Conversion Rate** (`% of >$1,000/mo audits that generate a /report/[slug] link or submit email`): Measures whether the results dashboard, waterfall breakdown, and model trade-offs feel credible enough to send to a CTO or Meterline.

## What We Would Instrument First
Before adding complex cohort analytics, instrument **four lightweight funnel events** (zero PII in event payloads):
1. `intake_submitted` (`mode`: `"ai"` | `"csv"` | `"manual"`, `fallback_triggered`: boolean)
2. `audit_calculated` (`workload_count`, `baseline_bucket`: `"<500"` | `"500-2.5k"` | `">2.5k"`, `savings_bucket`: `"<50"` | `"50-1000"` | `">1000"`)
3. `report_shared` (`has_email`: boolean, `savings_bucket`)
4. `meterline_cta_clicked` (`savings_bucket`)

## What Number Would Make Us Change Direction
- **If Calculator Completion Rate < 20%** across 200 visitors: users are bouncing on token estimation—we would shift the hero directly into a 3-click preset/CSV flow rather than leading with an empty form.
- **If >$1,000/mo Report-to-Email/Call Conversion < 5%** across 100 high-savings audits: engineers see the savings but don't trust the recommendations or Meterline value prop—we would prioritize live side-by-side prompt spot-checks and tighter benchmark citations before scaling distribution.

