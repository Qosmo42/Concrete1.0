# Transfers and payments

A customer who taps Send again after a lost connection should be able to learn what happened without paying twice.

**Use this module** for internal transfers, external payouts and payment retries.

Idempotency means that retrying one instruction produces one financial outcome. Reconciliation means comparing independent records to establish what actually settled.

For the first instruction, check [TRF-002 · Validate the amount, currency and available funds](TRF-002.md). For a repeated instruction, check [TRF-001 · Prevent duplicate transfer execution](TRF-001.md).

Walk through [a payment with a missing provider reply](../../guides/payment-timeout.md) from the customer inquiry to the final balance.

Follow the money flow into [AZ-001](../authorization/AZ-001.md), [LED-001](../wallets-ledgers/LED-001.md), [WH-001](../webhooks-integrations/WH-001.md).

[TRF-003 · Send only the payment the customer approved](TRF-003.md)

For gateways, verify [which checkout was paid](TRF-004.md). For switches, check [when another route may be used](TRF-005.md).

For tier-based limits shared across accounts and channels, see [financial-crime controls](../financial-crime/FCR-001.md).
