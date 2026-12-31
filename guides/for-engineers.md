# From requirement to regression check

Start with the [product profile](../profiles/banking-payments.md). Draw the steps that can change money or permissions, including workers and support tools. Assign an owner to each boundary.

Use the [timeout walkthrough](payment-timeout.md) for sample balances, support handoffs and both settlement outcomes. For [TRF-001](../controls/transfers-payments/TRF-001.md), use a local provider double that records settlement even when its response is lost. Submit one approved synthetic transfer, simulate that lost reply, then retry the same instruction. Inspect the durable operation, ledger and provider double. Expect one transfer identity, one intended debit and one settlement. Repeat across a worker restart. Record which failure windows you actually exercised.

MUST is a required outcome for an applicable control. SHOULD is the expected approach unless the team documents a reason to depart. MAY is optional. For each MUST, link the enforcement point and acceptance result to the control version. Flag gaps and unknowns separately in the [worksheet](launch-readiness.md).
