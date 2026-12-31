# Digital-asset settlement

A wallet can see a transfer before it is safe to spend. **Finality** is the point at which the wallet’s documented policy treats the network outcome as settled. A **reorganization** occurs when the network’s accepted history changes and a previously observed transfer can disappear or move.

- For inbound funds, use [DAW-001 · Credit a finalized deposit once](DAW-001.md).
- For outbound funds, use [DAW-002 · Resolve a withdrawal before retrying it](DAW-002.md).

The [digital-asset wallet profile](../../profiles/digital-asset-wallets/README.md) connects both decisions to payment approval, wallet holds and ledger reconciliation.
