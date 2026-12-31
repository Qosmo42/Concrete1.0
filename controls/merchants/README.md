# Merchants

Can a shop take its first payment? Can its bookkeeping software see yesterday’s sales? Can that same software send money? Each decision has a different owner.

Use this module for merchant wallets, payment processors, marketplaces and platforms that give businesses access to a merchant API.

| What your product does | Where to start | Ask for this evidence |
| --- | --- | --- |
| Onboards a business and turns on collections or payouts | [MER-001 · Activate only approved merchant capabilities](MER-001.md) | A decision tied to the right business and the particular action it may take |
| Issues a secret key to a merchant’s software | [MER-002 · Limit and revoke merchant API keys](MER-002.md) | A test showing that a reporting key reads its own sales and cannot create a payout |

**Know your business (KYB)** means checking the business and, as the applicable policy requires, who owns, controls or represents it. A **capability** is an action the platform enables for that merchant. A **key scope** is an action a particular integration may perform within those limits.

For a launch review, pick one fictional shop and one action. Trace who approved the business, whether the person issuing the key can grant that scope, and where the backend checks both decisions. If the shop loses payout approval, an existing key must also lose the ability to start payouts.

Follow the same flow through [customer identity checks](../kyc-onboarding/KYC-001.md), [account permissions](../authorization/AZ-001.md) and [payout destination changes](../authentication/ATH-001.md).
