# Digital banking and payment processing

Trace one journey from the person giving the instruction to the record that proves where the money ended up. A wallet provider may own every step. A processor may delegate identity checks or balances to a partner. Record who enforces each applicable requirement and what evidence your team can obtain.

| Feature present in this flow | Start with | Evidence to request |
| --- | --- | --- |
| Merchant starts collecting payments or requesting payouts | [MER-001](../controls/merchants/MER-001.md) | Business verification decision tied to the requested capability |
| Merchant connects a server using a secret API key | [MER-002](../controls/merchants/MER-002.md) | Merchant, environment and action limits plus revocation evidence |
| Customer changes a payout account | [ATH-001](../controls/authentication/ATH-001.md) | Fresh approval tied to the destination |
| Account access can be recovered | [ATH-002](../controls/authentication/ATH-002.md) | Recovery decision, expired sessions and separate payout approval |
| Applicant or sender receives identity or beneficiary details | [AZ-004](../controls/authorization/AZ-004.md) | Permitted response fields, including errors, receipts and logs |
| A verification provider looks up a person | [KYC-003](../controls/kyc-onboarding/KYC-003.md) | Authorized case, lookup budget and zero provider calls for denials |
| Application becomes a financial account or gains payout access | [KYC-004](../controls/kyc-onboarding/KYC-004.md) | Current market and tier decision for each transition |
| Transfers share limits or trigger risk review | [FCR-001](../controls/financial-crime/FCR-001.md) | Cross-channel reservations, dispatch decisions and owned cases |
| Customer views records or downloads a statement | [AZ-002](../controls/authorization/AZ-002.md) | Owner and delegate results, including exports after revocation |
| Staff can invite teammates or change roles | [AZ-003](../controls/authorization/AZ-003.md) | Allowed grants, denied self-promotion and effective revocation |
| Customer initiates a transfer or payout | [TRF-002](../controls/transfers-payments/TRF-002.md) | Exact amount, fee-inclusive funds and limit checks before dispatch |
| Customer pays in a different currency | [FX-001](../controls/currency-conversion/FX-001.md) | Accepted quote, both ledger amounts and provider units |
| Customer or delegate instructs a debit | [AZ-001](../controls/authorization/AZ-001.md) | Account and action permission decision |
| Payout eligibility depends on identity checks | [KYC-001](../controls/kyc-onboarding/KYC-001.md) | Verified decision and current tier policy |
| Service posts both sides of an internal transfer | [LED-001](../controls/wallets-ledgers/LED-001.md) | Matching entries that commit together |
| Client or worker can retry a payment | [TRF-001](../controls/transfers-payments/TRF-001.md) | One settlement across retries |
| Provider pushes payment status | [WH-001](../controls/webhooks-integrations/WH-001.md) | Verified, matching event and resulting posting |
| Customer signs in or changes a trusted device | [ATH-003](../controls/authentication/ATH-003.md) | Session, factor and revocation outcomes |
| Payment workers call internal services | [ATH-004](../controls/authentication/ATH-004.md) | Scoped workload identity and rotation record |
| Identity matches conflict or a reviewer changes a tier | [KYC-002](../controls/kyc-onboarding/KYC-002.md) | Tier policy, case and decision history |
| Customer confirms a recipient or schedules a payment | [TRF-003](../controls/transfers-payments/TRF-003.md) | Approved recipient, fee and terms at dispatch |
| A payout reserves wallet funds | [LED-002](../controls/wallets-ledgers/LED-002.md) | Posted and available balances for each final outcome |
| A provider issues settlement reports | [LED-003](../controls/wallets-ledgers/LED-003.md) | Two-way matching and owned exceptions |
| Provider events retry or go missing | [WH-002](../controls/webhooks-integrations/WH-002.md) | Durable receipt, redrive and recovery evidence |
| Merchant returns all or part of a purchase | [RFD-001](../controls/refunds-disputes/RFD-001.md) | Remaining refundable principal including pending refunds |
| Bank or provider opens a dispute | [DSP-001](../controls/refunds-disputes/DSP-001.md) | Case deadline, linked refunds and matched provider movements |
| Gateway confirms a checkout | [TRF-004](../controls/transfers-payments/TRF-004.md) | Paid order linked to the correct merchant and verified provider result |
| Switch routes through multiple participants | [TRF-005](../controls/transfers-payments/TRF-005.md) | One payment identity and final evidence for each route change |
| External deposits fund a wallet | [DEP-001](../controls/deposits-withdrawals/DEP-001.md) | Final, uniquely matched settlement and one posting |

For a worked example across payment, wallet and support teams, follow [Ada’s payment after a timeout](../guides/payment-timeout.md).

For a processor that never holds a balance, establish which partner is authoritative for settlement. If you cannot see how it handles retries, record the dependency and request evidence. For another product type, browse the [feature index](../README.md) and add product-specific risks to your worksheet.

For the platform behind this flow, review [infrastructure controls](../controls/infrastructure/README.md).
