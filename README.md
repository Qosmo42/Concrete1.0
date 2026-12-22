# QuietCart — Private Checkout Splits on AnomaPay

Stripe-style crypto checkout links where buyers pay privately and sellers are
paid **atomically together** with affiliates and reserves — while competitors
cannot see store GMV, customer net worth, or commission splits.

Built for the **BNB Chain Privacy Hackathon, AnomaPay track**
("Onchain Privacy Made Easy", $10,000 pool, deadline 15 January 2027).

## What is real, what is simulated — honestly

| Layer | Status |
|---|---|
| Keyring + Pay Address identity (`@anomaorg/anoma-app-sdk` v2.0.1) | **Real SDK**, runs in your browser; smoke-tested locally (keyring, Pay Address round-trip, deterministic IKM derivation, WASM init) |
| Atomic split engine (merchant/affiliate/reserve, basis points) | **Real code**, integer base-unit math, property-tested: shares always sum exactly to the cart total |
| Checkout link + order commitment hash | **Real code**; commitment binds order, total, split ratios, and all three receivers |
| Shielded settlement (mint → multi-receiver transfer → burn) | **Simulated and badged `SIMULATION MODE`** everywhere in the UI |

Why simulated settlement: the official AnomaPay backend/indexer endpoints
require Heliax-issued credentials
([docs.anoma.net/build-simple-app](https://docs.anoma.net/build-simple-app),
prerequisites), and chain configuration (forwarder, verifying keys, token
registry) comes from that credentialed backend — it is not in the published
SDK. No fake transaction hashes are produced. The settlement adapter
(`src/settle.js`) models the exact shape of one atomic multi-receiver
shielded transfer — one order, three receivers, all-or-nothing, replay
rejected — so swapping in live backend calls changes only that file once
credentials are granted.

## How it works

1. **Seller identities.** Merchant, affiliate, and reserve each get a real
   AnomaPay Pay Address from an SDK keyring. Parties share Pay Addresses,
   never wallets.
2. **Checkout link.** Item, price, and split ratios (basis points) are packed
   into a shareable link with a SHA-256 order commitment the merchant can
   verify — no trusting buyer screenshots. *Demo caveat: link metadata is
   plaintext in this build; production links would encrypt it.*
3. **Buyer checkout.** One payment settles merchant + affiliate + reserve
   atomically via AnomaPay's multi-receiver shielded transfer
   (`addReceiver` × 3). Rounding remainder goes deterministically to the
   merchant; replaying the same order is rejected.
4. **Role views.** Each party sees only their own credited share.
5. **Spy View.** Side-by-side: what a public observer sees for a normal
   ERC-20 checkout vs QuietCart.

Reference example: 49.99 USDC at 8500/1000/500 bps →
merchant **42.4915**, affiliate **4.999**, reserve **2.4995**. Exact to the
base unit, every time.

## Privacy model and honest limits

- Hidden on-chain: buyer source wallet and balance, cross-merchant purchase
  history, merchant GMV and order-volume correlation, commission percentages
  and cumulative affiliate/reserve earnings, split ratios.
- Visible at the edges: shielded contract activity, mint/burn boundary
  amounts, timestamps, gas payer. Amount/timing correlation at the edges is
  a real limit; a "top up a rounded shielded buffer" UX preset mitigates it.
- The proving backend's visibility boundary is exactly as the SDK defines
  it; this build makes no claim beyond that.

## Run it

```bash
npm install
npm test        # split engine: 7 tests incl. 2,000-case property test
npm run dev     # local demo
npm run build   # production build (includes AnomaPay WASM asset)
```

## AI disclosure

Built with AI assistance (design, code generation, adversarial review), then
compiled, unit-tested, smoke-tested against the real SDK, and verified
locally before submission. Simulation boundaries are labelled in the UI and
in this README, not hidden.
