# Owned Intelligence Specification (`.isl` / `.islx`) & `islx.execution-receipt/v1`

**License:** Apache-2.0 ([LICENSE-APACHE](../../LICENSE-APACHE))  
**Status:** Public v1.0 Format & Offline Receipt Verification Standard

## 1. Motivation

Coding agents repeatedly spend thousands of model tokens re-evaluating deterministic project rules—pricing tiers, shipping fees, pixel offsets, quota windows, tax brackets, and validation bounds—on turn after turn across Claude Code, Codex, Gemini, OpenRouter, Grok, Cerebras, and local models.

**Owned Intelligence** turns verified project logic into a portable, cryptographically bound local capability that answers future turns in **0 model tokens** and **< 5 ms**, while failing closed the instant a source file, contract, or compiled WebAssembly binary drifts by even a single byte.

---

## 2. Artifact Triad

An Owned Intelligence function binds three files by SHA-256 digest:

1. **Restricted Source (`<name>.ts` or `<name>.isl`)**  
   A standalone, side-effect-free integer function with explicit parameter names and a single deterministic arithmetic return expression:
   ```ts
   export function shipping(items: number): number {
     return items * 7 + 25;
   }
   ```
   Imports, network/filesystem access, global mutation, `eval`, and non-integer floating-point drift are disallowed.

2. **Normative Contract (`<name>.islx.json`)**  
   Declares the function signature, bounded integer preconditions, relational postconditions, and at least **two distinct independent test vectors** authored separately from the implementation:
   ```json
   {
     "schemaVersion": "owned-intelligence.contract.v1",
     "fnName": "shipping",
     "params": ["items"],
     "normativeContract": {
       "preconditions": ["input.items >= 0", "input.items <= 10000"],
       "postconditions": ["result.value == input.items * 7 + 25"]
     },
     "independentTestVectors": [
       { "args": [0], "expected": 25 },
       { "args": [17], "expected": 144 },
       { "args": [100], "expected": 725 }
     ]
   }
   ```

3. **Pure WebAssembly Module (`<name>.wasm`)**  
   A minimal WebAssembly binary (`\0asm\x01\x00\x00\x00`) exporting `fnName` over 32-bit signed integers (`i32`) with **zero host imports** (`WebAssembly.Module.imports(mod).length === 0`).

---

## 3. Execution Receipt Envelope (`islx.execution-receipt/v1`)

SkimpCode signs offline-verifiable execution and Owned Intelligence receipts using the `islx.execution-receipt/v1` envelope:

```json
{
  "schema": "islx.execution-receipt/v1",
  "apiVersion": "1.0.0",
  "receiptId": "rcpt_8fb4e060da0432710e45c3b7",
  "issuedAt": "2026-12-20T00:00:00.000Z",
  "core": {
    "schema": "islx.execution-receipt/v1",
    "apiVersion": "1.0.0",
    "receiptId": "rcpt_8fb4e060da0432710e45c3b7",
    "issuedAt": "2026-12-20T00:00:00.000Z",
    "nonce": "0c1b25e676325878",
    "status": "EXECUTED",
    "capabilityId": "workspace.shipping.97e03012b3bace41",
    "fnName": "shipping",
    "params": ["items"],
    "artifacts": {
      "sourceSha256": "<64-char lowercase hex>",
      "contractSha256": "<64-char lowercase hex>",
      "wasmSha256": "<64-char lowercase hex>"
    },
    "proof": {
      "tier": "proven-local-wasm",
      "engines": ["z3", "cvc5"],
      "obligationsPassed": 4,
      "independentVectorsPassed": 3,
      "domain": {
        "items": { "min": 0, "max": 10000 }
      }
    }
  },
  "coreSha256": "<sha256Hex(canonicalJson(core))>",
  "signer": {
    "algorithm": "Ed25519",
    "keyId": "ed25519-<12-hex>",
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----\n"
  },
  "signatureBase64": "<64-byte Ed25519 detached signature over canonicalJson(core)>"
}
```

### Canonical JSON & Signature Verification Rules

To verify any `islx.execution-receipt/v1` receipt exported from SkimpCode offline:

1. **`canonicalJson(value)`**:
   - `null` or `undefined` serializes to `"null"`.
   - `bigint` serializes to `JSON.stringify(value.toString())`.
   - Finite numbers, booleans, and strings serialize via `JSON.stringify(value)`.
   - Arrays serialize elements recursively: `[canonicalJson(v0),canonicalJson(v1),...]`.
   - Plain objects filter out keys whose value is `undefined`, sort remaining keys lexicographically (`Object.keys(obj).sort()`), and serialize with no whitespace: `{"k0":canonicalJson(v0),"k1":canonicalJson(v1)}`.
2. **Core Digest (`coreSha256`)**:
   - Compute `computedCoreSha = sha256Hex(canonicalJson(receipt.core))`.
   - If `receipt.coreSha256` is present, it MUST equal `computedCoreSha` (otherwise fail with `CORE_HASH_MISMATCH`).
   - If both `receipt.receiptId` and `receipt.core.receiptId` are present, they MUST match (`RECEIPT_ID_MISMATCH`).
3. **Ed25519 Signature (`signatureBase64`) & Trust Pinning**:
   - Parse `receipt.signer.publicKeyPem` (`-----BEGIN PUBLIC KEY-----` SPKI PEM).
   - Verify `crypto.verify(null, Buffer.from(canonicalJson(receipt.core), 'utf8'), publicKey, Buffer.from(receipt.signatureBase64, 'base64'))`.
   - **Integrity vs. Authenticity:** Verifying with only the receipt's embedded `signer.publicKeyPem` proves **integrity** (the payload was not altered after signing) and returns `trustMode: "integrity-only"` (`VERIFIED (integrity only: signer not pinned)` in the CLI). To prove **authenticity** (that your own workspace key signed it, blocking attacker-re-signed receipts), pin `expectedPublicKeyPem` / `expectedKeyId` (`--public-key <key.pem>` / `--key-id <id>`), which fails closed with `SIGNER_MISMATCH` on any other key.

Because signature verification operates purely over `receipt.core`, `verifyExecutionReceipt(receipt)` can verify **any** `islx.execution-receipt/v1` record produced by SkimpCode—whether a standalone turn/operator receipt or an Owned Intelligence WebAssembly bundle.

---

## 4. Fail-Closed Offline Verification Gates

When verifying and executing an Owned Intelligence function bundle, all six gates run in order and refuse execution (`ok: false`) if any gate fails:

| Gate | Failure Code | Invariant Checked |
| --- | --- | --- |
| **1. Receipt Envelope & Core Digest** | `UNSUPPORTED_RECEIPT_SCHEMA` / `MISSING_RECEIPT_CORE` / `CORE_HASH_MISMATCH` / `INVALID_RECEIPT` | `schema === "islx.execution-receipt/v1"`, `coreSha256 === sha256Hex(canonicalJson(core))`, and function/contract metadata are well-formed. |
| **2. Ed25519 Signature & Signer Pinning** | `SIGNATURE_INVALID` / `SIGNER_MISMATCH` | Detached Ed25519 signature verifies over UTF-8 `canonicalJson(core)`; when `expectedPublicKeyPem`, `trustedPublicKeys`, or `expectedKeyId` is pinned, mismatches fail closed with `SIGNER_MISMATCH`. |
| **3. Lease Window** | `LEASE_EXPIRED` | If `core.expiresAt` is set, reference clock `now` must not exceed `core.expiresAt`. |
| **4. Artifact Integrity** | `SOURCE_DRIFT_DETECTED` / `CONTRACT_DRIFT_DETECTED` / `WASM_TAMPERED` / `WASM_IMPORTS_FORBIDDEN` | Observed SHA-256 digests of source, `.islx.json`, and `.wasm` match `core.artifacts`; `.wasm` has valid magic header and **0 imports**. |
| **5. Domain Bounds** | `DOMAIN_VIOLATION` | Every call argument is a safe integer (`Number.isSafeInteger`) within both signed `core.proof.domain` and `.islx` preconditions. |
| **6. Source & Postcondition Parity** | `PARITY_MISMATCH` / `POSTCONDITION_FAILED` | Deterministic WebAssembly output equals independent restricted source-expression evaluation (without running arbitrary JS) and satisfies all `.islx` postconditions. |

---

## 5. Reference CLI & Library

Verify any SkimpCode receipt or run the 3-second zero-dependency demo on Node >= 20:

```bash
node packages/owned-intelligence/examples/demo.mjs
node packages/owned-intelligence/bin/skimpcode-verify.mjs --receipt packages/owned-intelligence/examples/shipping.receipt.json
node packages/owned-intelligence/bin/skimpcode-verify.mjs --example --call 17
```
