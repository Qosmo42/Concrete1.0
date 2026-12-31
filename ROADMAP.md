# Banking and payments roadmap

Start with the [banking and payments profile](profiles/banking-payments.md). It maps each feature to a control and a piece of evidence to request. This edition contains 35 draft controls across thirteen modules. Merchants, currency conversion, incoming deposits and [refunds and disputes](controls/refunds-disputes/README.md) extend the six core modules.

Use the [infrastructure module](controls/infrastructure/README.md) alongside any product profile to review service identity propagation, containers, deployment privileges and allowed network paths.

## First-release coverage

| Decision | Where to review it |
| --- | --- |
| Who signed in, and can a retired device or worker credential still act? | [Authentication](controls/authentication/README.md) covers login, factors, sessions, device and credential changes, recovery and workload identity. |
| Who may see records, grant permissions or approve this instruction? | [Authorization](controls/authorization/README.md) covers ownership, tenants and privileged grants. [Recipient approval](controls/transfers-payments/TRF-003.md) covers the terms of the payment. |
| Can this customer move money at this tier? | [Identity and onboarding](controls/kyc-onboarding/README.md) covers trusted results, ambiguous identity matches, manual review and tier policies. |
| What is available to spend, and does the bank agree? | [Wallets and ledgers](controls/wallets-ledgers/README.md) covers atomic postings, exact units, pending funds, corrections, history and reconciliation. |
| Can the approved payment settle twice or for the wrong amount? | [Transfers](controls/transfers-payments/README.md) covers recipients, fees, limits, concurrency, retries, cancellation and uncertain outcomes. |
| Can a missed or repeated provider message change a balance incorrectly? | [Integrations](controls/webhooks-integrations/README.md) covers verification, freshness, ordering, duplicate effects, retry exhaustion and recovery. |

## Release checklist

| Criterion | Evidence or outstanding work |
| --- | --- |
| Browse without installing software | README, profile and controls are plain Markdown. Python 3 is optional for the worked exercises. |
| Exercises and catalog checks pass | [CI history](https://github.com/Commando-X/Fintech-Security-Playbook/actions/workflows/validate.yml) and [local commands](CONTRIBUTING.md). |
| Review output distinguishes demonstrated, partial, missing and unknown controls | The [sample report](examples/review.md) cites the fictional model and its actual observations. |
| Confirm the money flow and all six core modules with domain reviewers | Open. Start with [Ada’s payment](guides/payment-timeout.md). Each reviewer checks requirements, privacy and acceptance criteria, then records the decision against the control version. |
| Confirm founder usability | Open. Give a founder the timeout story. Ask what Ada can spend, who can release the hold and what evidence would change the decision. Record confusing wording. |
| Confirm two independent coding-agent reviews | Use the [practice assignment](examples/product-brief.md). Give reviewers the same inputs and compare observed results, citations and limitations. The [recorded run](examples/agent-review-results.md) covers Codex. The second completed report is outstanding. |
| Release ownership and terms | [MIT license](LICENSE), [contribution process](CONTRIBUTING.md) and [private reporting channel](SECURITY.md) in place. Maintainers still need to confirm reporting ownership and select a release version. |

The [financial-crime module](controls/financial-crime/README.md) connects shared limits and transaction monitoring to local policy and case ownership.

## Future coverage

Add product-specific controls and profiles as reviewers become available. Candidates include remittance, cards and lending. The [digital-asset wallet profile](profiles/digital-asset-wallets/README.md) starts with deposit finality and withdrawal retries. Custody governance, contract privileges, bridges and price feeds remain open. Provider-specific finality, regional verification rules and operational escalation times belong to the teams adopting the playbook.
