#!/usr/bin/env node
/**
 * `skimpcode-verify` — Standalone offline CLI verifier for SkimpCode `islx.execution-receipt/v1`
 * Ed25519 receipts and Owned Intelligence (`.isl` / `.islx` + `.wasm`) bundles.
 *
 * Zero external dependencies; requires Node.js >= 20.
 * Licensed under Apache-2.0.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  executeOwnedFunction,
  verifyExecutionReceipt,
  verifyOwnedReceipt,
} from '../src/verifier.mjs';

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function printHelp() {
  console.log(`skimpcode-verify — Offline Ed25519 (islx.execution-receipt/v1) + SHA-256 + WebAssembly verifier

Usage:
  # 1. Verify any real SkimpCode execution receipt JSON offline:
  node packages/owned-intelligence/bin/skimpcode-verify.mjs --receipt <receipt.json> [--public-key <key.pem>] [--key-id <id>] [--json]

  # 2. Verify the bundled Owned Intelligence triad (& optionally call it):
  node packages/owned-intelligence/bin/skimpcode-verify.mjs --example [--public-key <key.pem>] [--key-id <id>] [--call <int,...>] [--json]

  # 3. Verify a custom Owned Intelligence source + .islx contract + .wasm + receipt bundle:
  node packages/owned-intelligence/bin/skimpcode-verify.mjs \\
    --receipt <file.receipt.json> --source <file.ts> --contract <file.islx.json> --wasm <file.wasm> [--public-key <key.pem>] [--key-id <id>] [--call <int,...>] [--json]

Notes:
  - Without --public-key or --key-id, verification proves integrity only (no bytes altered since signing).
  - Pass --public-key <key.pem> (and optionally --key-id <id>) to pin your workspace's Ed25519 key and prove signer authenticity.
`);
}

const argv = process.argv.slice(2);
if (argv.includes('--help') || argv.includes('-h')) {
  printHelp();
  process.exit(0);
}

function readFlag(name) {
  const idx = argv.indexOf(name);
  if (idx === -1 || idx + 1 >= argv.length) return null;
  return argv[idx + 1];
}

const useExample = argv.includes('--example');
const asJson = argv.includes('--json');
const examplesDir = join(pkgRoot, 'examples');

const receiptPath = useExample ? join(examplesDir, 'shipping.receipt.json') : readFlag('--receipt');
const sourcePath = useExample ? join(examplesDir, 'shipping.ts') : readFlag('--source');
const contractPath = useExample ? join(examplesDir, 'shipping.islx.json') : readFlag('--contract');
const wasmPath = useExample ? join(examplesDir, 'shipping.wasm') : readFlag('--wasm');
const publicKeyPath = readFlag('--public-key');
const expectedKeyId = readFlag('--key-id');
const expectedPublicKeyPem = publicKeyPath ? readFileSync(resolve(publicKeyPath), 'utf8') : null;
const callArg = readFlag('--call');

const trustLabel = (pinned) =>
  pinned ? 'VERIFIED (pinned signer)' : 'VERIFIED (integrity only: signer not pinned)';

if (!receiptPath) {
  printHelp();
  process.exit(1);
}

const receipt = JSON.parse(readFileSync(resolve(receiptPath), 'utf8'));

// Standalone receipt-only mode: verify any real `islx.execution-receipt/v1` receipt from SkimpCode.
if (!sourcePath && !contractPath && !wasmPath && callArg === null) {
  const check = verifyExecutionReceipt(receipt, { expectedPublicKeyPem, expectedKeyId });
  if (!check.valid) {
    if (asJson) {
      console.log(JSON.stringify(check, null, 2));
    } else {
      console.error(`[FAIL-CLOSED] ${check.code}: ${check.reason}`);
    }
    process.exit(1);
  }
  if (asJson) {
    console.log(JSON.stringify(check, null, 2));
  } else {
    console.log(
      `[${trustLabel(check.signerPinned)}] ${receipt.schema} · receipt ${check.receiptId} · signer ${check.keyId} · ` +
        `coreSha256 ${check.coreSha256.slice(0, 16)}… OK in ${check.elapsedMs} ms`,
    );
  }
  process.exit(0);
}

if (!sourcePath || !contractPath || !wasmPath) {
  console.error('Provide --source, --contract, and --wasm together with --receipt (or pass --receipt alone for standalone receipt verification).');
  process.exit(1);
}

const bundle = {
  sourceText: readFileSync(resolve(sourcePath), 'utf8'),
  contractText: readFileSync(resolve(contractPath), 'utf8'),
  wasmBytes: new Uint8Array(readFileSync(resolve(wasmPath))),
  receipt,
  expectedPublicKeyPem,
  expectedKeyId,
};

const verification = verifyOwnedReceipt(bundle);
if (!verification.ok) {
  if (asJson) {
    console.log(JSON.stringify(verification, null, 2));
  } else {
    console.error(`[FAIL-CLOSED] ${verification.code}: ${verification.reason}`);
  }
  process.exit(1);
}

if (callArg !== null) {
  const parsedArgs = callArg.split(',').map((s) => Number(s.trim()));
  const execResult = await executeOwnedFunction(bundle, parsedArgs);
  if (!execResult.ok) {
    if (asJson) {
      console.log(JSON.stringify(execResult, null, 2));
    } else {
      console.error(`[FAIL-CLOSED] ${execResult.code}: ${execResult.reason}`);
    }
    process.exit(1);
  }
  if (asJson) {
    console.log(JSON.stringify({ verification, execution: execResult }, null, 2));
  } else {
    console.log(
      `[${trustLabel(verification.signerPinned)}] ${execResult.fnName}(${execResult.args.join(', ')}) = ${execResult.value} ` +
        `(receipt ${execResult.receiptId}, ${execResult.tokensUsed} model tokens, ${execResult.elapsedMs} ms)`,
    );
  }
  process.exit(0);
}

if (asJson) {
  console.log(JSON.stringify(verification, null, 2));
} else {
  console.log(
    `[${trustLabel(verification.signerPinned)}] ${verification.fnName}(${verification.params.join(', ')}) · ` +
      `receipt ${verification.receiptId} · Ed25519 (${verification.schema}) + 3x SHA-256 OK in ${verification.elapsedMs} ms (${verification.tokensUsed} model tokens)`,
  );
}
