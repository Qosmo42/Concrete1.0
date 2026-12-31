# Practice brief for a merchant payout review

A fictional merchant wallet accepts debit instructions for a supplier payout. Only an approved applicant may initiate one. A current grant must authorize the actor, merchant, source account and debit action. Grants can be revoked. In this model, identity, merchant and current verification tier arrive from trusted upstream services.

One authorized instruction may be retried. An identical retry should keep one financial outcome, including across worker restarts. Reusing its reference with different details should be rejected. A separate provider worker receives settlement notifications and updates payments. The exercise includes only the local acceptance service and its policy.

## Review assignment

Use the [local service](review_fixture.py), its [policy](payout-policy.json) and this brief as product evidence. Each accepted record represents a debit instruction. The model uses fictional data. Run it locally with `python3 examples/review_fixture.py` from the playbook root.

Review AZ-001, KYC-001, TRF-001 and WH-001 using the [shared instructions](../AGENTS.md). Cite a symbol or observation for each finding. Record which behaviors you exercised, what you could establish by inspection and which questions require the owner of another service.
