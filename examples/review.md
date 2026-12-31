# Sample review of a fictional debit service

Scope is the [local model](review_fixture.py) and its [policy fixture](payout-policy.json). Its only entry point takes trusted actor, tier and tenant values. Each accepted record represents one local debit instruction. The [product brief](product-brief.md) requires approved applicants for payouts and assigns settlement notifications to a separate provider worker. That worker is outside this checkout.

Run from the playbook root with Python 3 using `python3 examples/review_fixture.py`. The exercise intentionally exhibits an eligibility gap. These observations apply only to the model.

| Control v0.1 | Applicability and status | Evidence and verification | Business impact, priority and recommendation |
| --- | --- | --- | --- |
| KYC-001 | Applicable · not satisfied | In payout-policy.json, payout_tiers includes pending. In review_fixture.py, accept admitted a pending applicant under reference two. | High. An applicant can request a payout before approval. The onboarding owner should narrow the policy and test pending, suspended and stale decisions. |
| TRF-001 | Applicable · partially satisfied | accept returned existing for the second request and conflict for changed intent. Its records dictionary is in memory. The model loses these records at restart. Concurrent dispatch and external settlement were unverified. | High. A restart can lose the record needed to recognize a retry. The payments owner should demonstrate a durable reference and reconcile a simulated lost reply. |
| WH-001 | Applicable · not verified | The brief puts notification handling in another service. Neither local file includes it. No callback checks ran. | High if a callback releases funds. Request the worker, matching rules and redacted test evidence from its owner. |
| AZ-001 | Applicable · satisfied within this model | accept looks up the account tenant and exact debit grant before recording. observe admitted the delegate, denied the reader and other tenant, then denied the revoked grant. Two records existed, matching the two admitted references. | Essential for this shared account. The service owner should verify identity binding and all real entry points separately. |

The eligibility decision needs human review. The local observations do not establish deployment behavior.
