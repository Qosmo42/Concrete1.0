# Did Ada’s supplier get paid?

Ada has ₦4,000. She sends her supplier ₦2,500 with no fee. The payment provider receives the instruction, but its reply never arrives. Ada opens her wallet again.

**What should she see?** “Processing,” the original reference and ₦1,500 available. The wallet has set ₦2,500 aside. If she taps Send again to retry, she sees the same payment.

## What support can tell Ada

“We’re checking your ₦2,500 payment. Here’s your reference and when we’ll update you.” Support opens a case. Payments operations checks the provider’s record against the account, reference, supplier, amount and currency. Only the settlement service can post the debit or release the hold.

| What payments operations confirms | What happens to Ada’s money |
| --- | --- |
| The supplier was paid. | **Paid.** The service clears the hold and records one ₦2,500 debit with its balancing entry. Ada has ₦1,500 available. |
| The payment failed definitively, no money settled and the instruction can no longer be sent. | **Failed.** The service releases the hold once. Ada has ₦4,000 available and can authorize a new payment. |
| The evidence is missing or conflicts. | **Still checking.** ₦1,500 remains available. The case owner updates Ada and escalates by the agreed deadline. |

## What to show before launch

Run the worked example from the playbook root with Python 3. It simulates a lost provider reply, reopens a temporary wallet and checks four outcomes against fictional settlement records.

```sh
python3 examples/payment_timeout.py
```

The example models one pre-authorized instruction and final provider evidence. Dispatch, provider authentication, accounting entries and the operations queue still need verification in your application.

For a product review, use a fictional wallet and a local stand-in for the provider. Check permission and save the approved instruction and hold before dispatch. While the hold is active, the wallet still has ₦4,000 on its books.

- **Paid.** Have the provider record settlement and drop its reply. Retry the instruction, restart the worker and repeat the confirmation. Expect one provider payment, one debit and no remaining hold.
- **Failed.** In a fresh run, confirm final failure. Expect zero debits, no hold and ₦4,000 available.
- **Still checking.** Withhold a conclusive result. Show who owns the case and when Ada gets an update.

Keep the decision and its evidence reference. Conflicting news after closure opens an exception case and preserves the original postings. Record observed results in the [launch worksheet](launch-readiness.md).

For implementation details, see [account permissions](../controls/authorization/AZ-001.md), [retry handling](../controls/transfers-payments/TRF-001.md) and [provider confirmations](../controls/webhooks-integrations/WH-001.md). Use your provider’s definitions of finality and safe retries. [Adyen’s retry guidance](https://docs.adyen.com/development-resources/api-idempotency/)
