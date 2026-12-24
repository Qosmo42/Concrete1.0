# LearnLoop: Does the first week decide retention and payments?

**Role played:** Product Analyst at a fictional edtech selling a course in 3 instalments.
**Data:** synthetic (4,000 users, Jan-Jun 2026 signups, activity observed to Sep 2026). Patterns were planted by the generator, so the findings show method, not real-world truth.

## Questions
1. Where do users drop off, and does channel matter?
2. How does weekly retention decay by cohort?
3. Is first-week activation linked to later instalment payment?
4. Did an onboarding nudge (randomised A/B) improve activation?
5. Whom should the team contact this week?

## Metric definitions
- **Activated:** 3+ lessons completed in the first 7 days
- **Week N retained:** at least one event in days 7N to 7N+6 after signup
- **At risk:** joined in the last 60 days and no lesson for 14+ days

## Findings
<table>
  <tr><th>Area</th><th>Result</th></tr>
  <tr><td>Activation by channel</td><td>Referral 73.8%, organic 59.0%, paid 46.7%</td></tr>
  <tr><td>Retention</td><td>Week 1: 82-89%; week 12: 21-26%</td></tr>
  <tr><td>Instalment 3 paid</td><td>Activated 82.0% vs not activated 44.8%</td></tr>
  <tr><td>A/B test</td><td>Nudge 60.2% vs control 51.8% (+8.4 points, z = 5.36)</td></tr>
</table>


## Recommendations
1. Roll out the nudge and keep a small holdout to check the effect on instalment 3.
2. Review paid-channel targeting and onboarding, since it activates worst.
3. Contact idle new users before their next instalment is due.

## Limitations
- Activation and payment are correlated here; this does not prove activation causes payment.
- The A/B result covers activation only, not revenue.

## Run it
    python3 generate_data.py   # creates learnloop.db (SQLite)
    python3 run.py             # runs sql/*.sql, writes results/*.csv
