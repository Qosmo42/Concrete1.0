# Payment gateways

**Two shops both have an order #104. Which one just got paid?** Follow one checkout from the merchant’s request to the confirmation that lets the shop release the order.

| Decision | Control | Evidence to request |
| --- | --- | --- |
| May this merchant collect live payments? | [Merchant activation](../../controls/merchants/MER-001.md) | A current collections grant for this merchant |
| May this integration create that checkout? | [Merchant API keys](../../controls/merchants/MER-002.md) | Key scope, merchant and test or live environment |
| Which order did the buyer pay for? | [Checkout confirmation](../../controls/transfers-payments/TRF-004.md) | Saved order terms and the matched provider result |
| What happens after a repeated or missing callback? | [Event matching](../../controls/webhooks-integrations/WH-001.md) and [delivery recovery](../../controls/webhooks-integrations/WH-002.md) | One paid order after redelivery and a way to resolve missing events |
| Did the merchant receive the expected funds? | [Reconciliation](../../controls/wallets-ledgers/LED-003.md) | Checkout-to-settlement references, fees and owned exceptions |

If your gateway also selects a processor or bank for each attempt, continue with the [payment switch profile](../payment-switches/README.md). If a partner settles directly to merchants, identify who can supply the settlement report.

For the platform behind this flow, review [infrastructure controls](../../controls/infrastructure/README.md).
