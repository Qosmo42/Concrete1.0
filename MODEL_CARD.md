# Model card: Argus payment-fraud scorer

## What it is

- A LightGBM gradient-boosted tree model (181 trees) that scores one card payment or bank transfer at a time.
- Its output is a calibrated probability of fraud, turned into a decision: approve, review (step-up check or analyst) or block.
- It also gives the three features that pushed the score up most, written as plain-language reasons (TreeSHAP).
- Serving cost: p50 13 ms and p99 33 ms per payment end to end over HTTP, measured in CI. That covers features, model, calibration and reasons, and it was measured while the live simulation was also running.

## Intended use

- Real-time screening of retail payments, with a human in the loop for the review band.
- Not intended to make final decisions about a customer without that review path.
- Not intended for credit, eligibility or any decision about a person beyond holding a single payment.

## Training data

- **Simulated UK bank.** An agent-based simulator of 6,000 customers over 75 days: card payments (in store and online) and Faster Payments transfers.
- **Attacks it contains:** card testing, account takeover, authorised push-payment (APP) scams and first-party disputes.
- **Messiness it contains:**
  - legit look-alikes: gamers' micro top-ups, VPN users, shared tablets, big first-time transfers;
  - 6% of fraud never reported;
  - label delays of hours to weeks.
- **Splits are by time:** train on days 10–49, tune on 50–57, calibrate on 58–63, test on 64–74.
- **No real customer data** is used for the deployed model.

## Evaluation

### Simulated bank: 11 unseen days, 131,687 payments, 611 fraud

| | Hand-written rules | Argus |
|---|---|---|
| Fraud caught | 50.1% | 96.1% |
| Alert precision | 18.7% | 65.3% |
| Total cost (missed fraud + £4 per review + £25 per wrongly blocked customer) | £60,178 | £10,035 |

- PR-AUC 0.890, ROC-AUC 0.998, Brier score 0.0009.
- Recall by attack type: account takeover 98.4%, APP scam 89.6%, card testing 99.5%.
- Conformal guarantees, both held on test:
  - fraud auto-approved: 3.9%, against a target of ≤ 10%;
  - good customers auto-blocked: 0.078%, against a target of ≤ 0.2%.

### Real card payments: ULB / Worldline, 284,807 payments, 492 fraud

`python -m argus.benchmark_real` runs the same method end to end:
- splits by time;
- Optuna-tuned LightGBM;
- isotonic calibration;
- conformal thresholds;
- a logistic-regression baseline.

Results on the last 9.6 hours (73,766 payments, 98 fraud):

| | Logistic regression | Argus |
|---|---|---|
| PR-AUC | 0.747 | 0.787 |
| ROC-AUC | 0.951 | 0.971 |
| Recall at 1% false positives | 84.7% | 85.7% |
| Recall at 0.1% false positives | 78.6% | 80.6% |

**Ranking:**
- In a paired bootstrap, Argus has the higher PR-AUC in 92% of 1,000 resamples (mean gain +0.038).
- The 95% interval is −0.009 to +0.098. With 98 test frauds, the gain is likely but not proven.

**Decision layer:**
- The calibration window holds only 38 fraud cases.
- The 10% guarantee on missed fraud still held on test (5.1% auto-approved).
- But keeping that promise with so little evidence means reviewing 25% of payments.
- A line tuned for cost on the same window lands wherever a few dozen cases put it. On test it did worse than the baseline's line.
- Conclusion: the model transfers to real data; the thresholds need weeks of labelled fraud before they can be trusted.

**Change made after seeing a test result:**
- On the first run, the thresholds sat on the isotonic-calibrated probability.
- With 38 calibration frauds, isotonic regression becomes a coarse staircase, and its ties wipe out the ranking.
- The thresholds now sit on the raw score. Conformal prediction is valid for any score.
- This is disclosed here because it was decided after looking at a test number.

## Limitations

- **First-party fraud is out of scope at payment time.**
  - This is a customer who makes a genuine purchase, then disputes it.
  - At the moment of payment, that purchase is indistinguishable from a normal one: same person, same device, same habits. So no payment-time model can catch it, and Argus catches 0%.
  - Banks handle it later, at dispute time: dispute history, delivery confirmation and chargeback-pattern models.
  - In the data these cases stay labelled as fraud, so the reported recall is honest about missing them rather than filtering them out.
- **The deployed model is trained on simulated data.** The real-data benchmark shows the method transfers. A production model would be retrained on the bank's own history and run in shadow mode before taking decisions.
- **Thresholds need volume.** The conformal guarantees hold for data that looks like the calibration window. A new attack breaks that assumption: the held-out crypto cash-out pattern does exactly this, and the Drift page shows it.
- **Thresholds are set per bank.** The cost figures (£4 a review, £25 a wrongly blocked customer) are assumptions. A real bank sets its own.

## Fairness and privacy

- The model has no protected attributes: no age, sex, ethnicity or postcode.
- Location enters only in three ways: distance from the customer's own usual area, whether the connection comes from abroad, and whether that country is new for this customer. "From abroad" can still correlate with nationality, so the live block rate for foreign connections should be monitored. Blocks always leave a review path.
- The public real dataset is PCA-anonymised by its publishers. No personal data is stored or shown.

## Monitoring and retraining

- **Drift:** PSI on every feature and on the score.
  - Watch level: 0.1. Drift level: 0.25.
- **Live check of the guarantee:** coverage is recomputed as labels arrive, one sim-hour after each payment.
- **Retraining triggers:** score PSI above 0.25, live fraud coverage below 85% (the 90% target minus a 5-point margin for small samples), or a new attack type in confirmed cases.
