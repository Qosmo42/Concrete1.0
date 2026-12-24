#!/usr/bin/env node
/**
 * SkimpCode Owned Intelligence — 3-Second Zero-Dependency Offline Verification Demo
 *
 * Verifies an authentic `islx.execution-receipt/v1` Ed25519 receipt + 48-byte zero-import
 * WebAssembly shipping module with zero external dependencies on Node.js >= 20:
 *   node packages/owned-intelligence/examples/demo.mjs
 *
 * Licensed under Apache-2.0.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  canonicalJson,
  executeOwnedFunction,
  sha256Hex,
  signOwnedReceipt,
  verifyExecutionReceipt,
  verifyOwnedReceipt,
} from '../src/verifier.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const sourceText = readFileSync(join(here, 'shipping.ts'), 'utf8');
const contractText = readFileSync(join(here, 'shipping.islx.json'), 'utf8');
const wasmBytes = new Uint8Array(readFileSync(join(here, 'shipping.wasm')));
const receipt = JSON.parse(readFileSync(join(here, 'shipping.receipt.json'), 'utf8'));

// Exact 24 evaluation inputs across 4 workspace rounds from the published local-reuse benchmark.
const TWENTY_FOUR_INPUTS = [
  0, 43, 101, 8, 17, 422,
  2, 73, 511, 241, 36, 732,
  133, 59, 87, 974, 12, 3333,
  948, 26, 10000, 731, 1042, 5112,
];

const tty = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const bold = (s) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
const cyan = (s) => (tty ? `\x1b[36m${s}\x1b[0m` : s);
const green = (s) => (tty ? `\x1b[32m${s}\x1b[0m` : s);
const yellow = (s) => (tty ? `\x1b[33m${s}\x1b[0m` : s);
const dim = (s) => (tty ? `\x1b[2m${s}\x1b[0m` : s);

const pinnedPublicKeyPem = receipt.signer.publicKeyPem;
const pinnedKeyId = receipt.signer.keyId;
const bundle = { sourceText, contractText, wasmBytes, receipt };
const pinnedBundle = {
  ...bundle,
  expectedPublicKeyPem: pinnedPublicKeyPem,
  expectedKeyId: pinnedKeyId,
};

// Warm V8 crypto + WebAssembly once so reported verification timing reflects steady-state local execution (< 5 ms).
verifyExecutionReceipt(receipt);
verifyOwnedReceipt(pinnedBundle);
await executeOwnedFunction(pinnedBundle, [17]);

console.log('');
console.log(bold(cyan('SkimpCode Owned Intelligence — Offline Proof & WebAssembly Verifier')));
console.log(dim('Stop renting deterministic logic by the token. Prove once, verify offline, run in 0 tokens.'));
console.log('');

// Step 1: Unpinned integrity-only check, then pinned workspace-key authenticity check
const integrityCheck = verifyOwnedReceipt(bundle);
if (!integrityCheck.ok || integrityCheck.trustMode !== 'integrity-only') {
  console.error(`Unexpected integrity check failure:`, integrityCheck);
  process.exit(1);
}
const verifyCheck = verifyOwnedReceipt(pinnedBundle);
if (!verifyCheck.ok || !verifyCheck.signerPinned) {
  console.error(`Unexpected pinned receipt verification failure: ${verifyCheck.code} (${verifyCheck.reason})`);
  process.exit(1);
}

console.log(bold(`1. Cryptographic Receipt (${verifyCheck.schema}) & Signer Pinning`));
console.log(`   ${green('PASS')} Integrity check   VERIFIED (integrity only: signer not pinned)`);
console.log(`   ${green('PASS')} Pinned signer     VERIFIED (${verifyCheck.keyId}, core ${dim(verifyCheck.coreSha256.slice(0, 16) + '…')})`);
console.log(`   ${green('PASS')} Source SHA-256    ${dim(verifyCheck.digests.sourceSha256.slice(0, 24) + '…')}`);
console.log(`   ${green('PASS')} Contract SHA-256  ${dim(verifyCheck.digests.contractSha256.slice(0, 24) + '…')}`);
console.log(`   ${green('PASS')} Wasm SHA-256      ${dim(verifyCheck.digests.wasmSha256.slice(0, 24) + '…')} (${wasmBytes.byteLength} bytes, 0 imports)`);
console.log(`   ${green('PASS')} Verified in ${bold(`${verifyCheck.elapsedMs} ms`)} · ${bold('0 model tokens')}`);
console.log('');

// Step 2: 24 deterministic WebAssembly evaluations + independent source-AST & postcondition check
const evalStart = performance.now();
const samplePreview = [];
let totalTokens = 0;

for (const items of TWENTY_FOUR_INPUTS) {
  const res = await executeOwnedFunction(pinnedBundle, [items]);
  if (!res.ok || res.value !== items * 7 + 25) {
    console.error(`Evaluation failed for shipping(${items}):`, res);
    process.exit(1);
  }
  totalTokens += res.tokensUsed;
  if (samplePreview.length < 4 || items === 10000) {
    samplePreview.push(`shipping(${items}) -> ${res.value}¢`);
  }
}
const evalElapsedMs = Number((performance.now() - evalStart).toFixed(2));

console.log(bold('2. Deterministic WebAssembly Execution + Source Parity'));
console.log(
  `   ${green('PASS')} ${bold(`${TWENTY_FOUR_INPUTS.length}/${TWENTY_FOUR_INPUTS.length}`)} inputs verified locally in ${bold(`${evalElapsedMs} ms`)} · ${bold(`${totalTokens} model tokens`)}`,
);
console.log(`   ${dim('Samples:')} ${samplePreview.join(' · ')}`);
console.log('');

// Step 3: Fail-closed drift & tamper simulations
console.log(bold('3. Fail-Closed Drift & Tamper Defense'));

const driftedSource = sourceText.replace('items * 7 + 25', 'items * 8 + 25');
const sourceDriftRes = await executeOwnedFunction({ ...bundle, sourceText: driftedSource }, [17]);
if (sourceDriftRes.ok || sourceDriftRes.code !== 'SOURCE_DRIFT_DETECTED') {
  console.error('Expected SOURCE_DRIFT_DETECTED on modified source!', sourceDriftRes);
  process.exit(1);
}
console.log(`   ${yellow('BLOCKED')} Silent source edit (items * 8 + 25)    -> ${bold(sourceDriftRes.code)}`);

const tamperedWasm = new Uint8Array(wasmBytes);
tamperedWasm[tamperedWasm.length - 3] ^= 0x01;
const wasmTamperRes = await executeOwnedFunction({ ...bundle, wasmBytes: tamperedWasm }, [17]);
if (wasmTamperRes.ok || wasmTamperRes.code !== 'WASM_TAMPERED') {
  console.error('Expected WASM_TAMPERED on mutated WebAssembly bytes!', wasmTamperRes);
  process.exit(1);
}
console.log(`   ${yellow('BLOCKED')} 1-byte tampered WebAssembly binary     -> ${bold(wasmTamperRes.code)}`);

const outOfDomainRes = await executeOwnedFunction(bundle, [10001]);
if (outOfDomainRes.ok || outOfDomainRes.code !== 'DOMAIN_VIOLATION') {
  console.error('Expected DOMAIN_VIOLATION on out-of-range input 10001!', outOfDomainRes);
  process.exit(1);
}
console.log(`   ${yellow('BLOCKED')} Out-of-contract input shipping(10001)  -> ${bold(outOfDomainRes.code)}`);

// Recompute coreSha256 over a tampered core so the check reaches Ed25519 signature rejection directly.
const forgedCore = { ...receipt.core, capabilityId: 'workspace.shipping.forged0000000000' };
const forgedReceipt = {
  ...receipt,
  core: forgedCore,
  coreSha256: sha256Hex(canonicalJson(forgedCore)),
};
const forgedSigRes = await executeOwnedFunction({ ...bundle, receipt: forgedReceipt }, [17]);
if (forgedSigRes.ok || forgedSigRes.code !== 'SIGNATURE_INVALID') {
  console.error('Expected SIGNATURE_INVALID on tampered receipt core!', forgedSigRes);
  process.exit(1);
}
console.log(`   ${yellow('BLOCKED')} Forged Ed25519 receipt core payload    -> ${bold(forgedSigRes.code)}`);

// Re-sign the exact same payload using an attacker's Ed25519 keypair: passes integrity-only, blocked when pinned.
const attacker = generateKeyPairSync('ed25519');
const attackerReceipt = signOwnedReceipt(receipt.core, {
  publicKeyPem: attacker.publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  privateKeyPemOrDerBase64: attacker.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  keyId: 'attacker-ed25519-key',
});
const attackerRes = await executeOwnedFunction({ ...pinnedBundle, receipt: attackerReceipt }, [17]);
if (attackerRes.ok || attackerRes.code !== 'SIGNER_MISMATCH') {
  console.error('Expected SIGNER_MISMATCH on attacker-signed receipt!', attackerRes);
  process.exit(1);
}
console.log(`   ${yellow('BLOCKED')} Receipt re-signed with attacker key    -> ${bold(attackerRes.code)}`);

console.log('');
console.log(
  green(bold('All checks passed: ')) +
    `1 pinned Ed25519 receipt verified (${verifyCheck.elapsedMs} ms), ${TWENTY_FOUR_INPUTS.length}/24 deterministic calls proven, 5/5 tamper attempts blocked, 0 tokens spent.`,
);
console.log('');
