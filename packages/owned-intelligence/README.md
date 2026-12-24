# `@skimpcode/owned-intelligence`

Zero-dependency TypeScript & Node.js (`>= 20`) verifier for real SkimpCode `islx.execution-receipt/v1` Ed25519 receipts, `.isl` / `.islx` contracts, SHA-256 artifact integrity, and deterministic WebAssembly functions.

- **Specification:** [SPEC.md](SPEC.md)
- **License:** Apache-2.0 ([LICENSE-APACHE](../../LICENSE-APACHE))
- **Runtime dependencies:** `0` (uses built-in `node:crypto` and `WebAssembly`)

## Run the 3-Second Demo

```bash
node packages/owned-intelligence/examples/demo.mjs
```

What the demo verifies offline in `< 5 ms` with **0 model tokens**:

1. Verifies the real `islx.execution-receipt/v1` Ed25519 signature (`canonicalJson(receipt.core)` + `coreSha256` + `signer.publicKeyPem` via `node:crypto`) and SHA-256 digests of [examples/shipping.ts](examples/shipping.ts), [examples/shipping.islx.json](examples/shipping.islx.json), and [examples/shipping.wasm](examples/shipping.wasm) against [examples/shipping.receipt.json](examples/shipping.receipt.json).
2. Evaluates 24 distinct shipping-tier inputs locally in WebAssembly (`WebAssembly.instantiate`) and cross-checks every result against the independent restricted expression evaluator and `.islx` postcondition (`items * 7 + 25`).
3. Simulates five adversarial failure modes—silent source drift, a 1-byte tampered `.wasm` binary, an out-of-domain input (`10001`), a tampered `receipt.core` payload, and a receipt re-signed with an attacker's Ed25519 key—and confirms every one is caught and rejected fail-closed.

> **Integrity vs. Authenticity:** Running without `--public-key` / `--key-id` verifies receipt **integrity only** (nothing changed since signing) and reports `VERIFIED (integrity only: signer not pinned)`. Pass `--public-key <workspace-key.pem>` (or `expectedPublicKeyPem` in code) to pin your workspace's public key and prove **authenticity** (`SIGNER_MISMATCH` if signed by any other key).

## CLI Usage

```bash
# 1. Verify any real `islx.execution-receipt/v1` receipt JSON exported from SkimpCode (add --public-key <key.pem> to pin the signer):
node packages/owned-intelligence/bin/skimpcode-verify.mjs \
  --receipt packages/owned-intelligence/examples/shipping.receipt.json \
  --public-key <workspace-public-key.pem>

# 2. Verify the bundled example triad + evaluate shipping(17) -> 144:
node packages/owned-intelligence/bin/skimpcode-verify.mjs --example --call 17

# 3. Verify custom Owned Intelligence artifacts:
node packages/owned-intelligence/bin/skimpcode-verify.mjs \
  --receipt packages/owned-intelligence/examples/shipping.receipt.json \
  --source packages/owned-intelligence/examples/shipping.ts \
  --contract packages/owned-intelligence/examples/shipping.islx.json \
  --wasm packages/owned-intelligence/examples/shipping.wasm \
  --call 422
```

## Programmatic Usage

```ts
import { readFileSync } from 'node:fs';
import {
  verifyExecutionReceipt,
  verifyOwnedReceipt,
  executeOwnedFunction,
} from '@skimpcode/open-core/owned-intelligence';

const receipt = JSON.parse(readFileSync('packages/owned-intelligence/examples/shipping.receipt.json', 'utf8'));

// Standalone verification of any `islx.execution-receipt/v1` envelope:
const envelopeCheck = verifyExecutionReceipt(receipt);
if (!envelopeCheck.valid) throw new Error(envelopeCheck.reason ?? envelopeCheck.code);

// Full Owned Intelligence source + contract + Wasm bundle verification & execution:
const bundle = {
  sourceText: readFileSync('packages/owned-intelligence/examples/shipping.ts', 'utf8'),
  contractText: readFileSync('packages/owned-intelligence/examples/shipping.islx.json', 'utf8'),
  wasmBytes: readFileSync('packages/owned-intelligence/examples/shipping.wasm'),
  receipt,
};

const verification = verifyOwnedReceipt(bundle);
if (!verification.ok) throw new Error(verification.reason);

const call = await executeOwnedFunction(bundle, [17]);
console.log(call); // { ok: true, value: 144, tokensUsed: 0, ... }
```
