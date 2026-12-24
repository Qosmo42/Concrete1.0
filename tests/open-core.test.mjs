import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditBenchmarkResults } from '../benchmarks/verify-results.mjs';
import {
  contrastRatio,
  validateBanzaiPlaybook,
  validateExtensionsDir,
  validateSkillMarkdown,
  validateTheme,
} from '../extensions/validate.mjs';
import {
  EXECUTION_RECEIPT_SCHEMA,
  canonicalJson,
  canonicalizeJson,
  evaluateRestrictedExpression,
  executeOwnedFunction,
  parseContract,
  parseRestrictedSource,
  sha256Hex,
  signOwnedReceipt,
  verifyExecutionReceipt,
  verifyOwnedReceipt,
} from '../packages/owned-intelligence/src/verifier.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const exDir = join(repoRoot, 'packages/owned-intelligence/examples');

function loadShippingBundle() {
  return {
    sourceText: readFileSync(join(exDir, 'shipping.ts'), 'utf8'),
    contractText: readFileSync(join(exDir, 'shipping.islx.json'), 'utf8'),
    wasmBytes: new Uint8Array(readFileSync(join(exDir, 'shipping.wasm'))),
    receipt: JSON.parse(readFileSync(join(exDir, 'shipping.receipt.json'), 'utf8')),
  };
}

describe('@skimpcode/owned-intelligence (islx.execution-receipt/v1)', () => {
  it('verifies the bundled islx.execution-receipt/v1 Ed25519 receipt and 3x SHA-256 digests with 0 model tokens', () => {
    const bundle = loadShippingBundle();
    assert.equal(bundle.receipt.schema, EXECUTION_RECEIPT_SCHEMA);
    const envelopeCheck = verifyExecutionReceipt(bundle.receipt);
    assert.equal(envelopeCheck.valid, true);
    assert.equal(envelopeCheck.code, 'VERIFIED_ED25519_RECEIPT');
    assert.equal(envelopeCheck.coreSha256, bundle.receipt.coreSha256);

    const res = verifyOwnedReceipt(bundle);
    assert.equal(res.ok, true);
    assert.equal(res.schema, EXECUTION_RECEIPT_SCHEMA);
    assert.equal(res.fnName, 'shipping');
    assert.equal(res.tokensUsed, 0);
    assert.deepEqual(res.domain.items, { min: 0, max: 10000 });
  });

  it('verifies standalone non-Wasm app receipts (operators / turn execution shape) via verifyExecutionReceipt', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
    const privateKeyPem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();

    const stdlibStyleReceipt = signOwnedReceipt(
      {
        mode: 'preview-only',
        operators: [
          {
            operatorId: 'op_multifile_sample',
            version: 1,
            roles: [{ roleId: 'role_provider', quantifier: 'EXACT_ONE' }],
          },
        ],
        issuedAt: '2026-12-20T00:00:00.000Z',
        nonce: '0c1b25e676325878',
      },
      { publicKeyPem, privateKeyPemOrDerBase64: privateKeyPem },
    );

    const check = verifyExecutionReceipt(stdlibStyleReceipt, { expectedPublicKeyPem: publicKeyPem });
    assert.equal(check.valid, true);
    assert.equal(check.code, 'VERIFIED_ED25519_RECEIPT');
    assert.equal(check.signerPinned, true);
    assert.equal(check.trustMode, 'pinned-signer');
    assert.match(check.keyId, /^ed25519-[0-9a-f]{12}$/);

    // Unpinned check explicitly reports integrity-only (signer not pinned).
    const unpinned = verifyExecutionReceipt(stdlibStyleReceipt);
    assert.equal(unpinned.valid, true);
    assert.equal(unpinned.signerPinned, false);
    assert.equal(unpinned.trustMode, 'integrity-only');

    // Attacker re-signing with a different key fails closed with SIGNER_MISMATCH when pinned.
    const attacker = generateKeyPairSync('ed25519');
    const attackerReceipt = signOwnedReceipt(stdlibStyleReceipt.core, {
      publicKeyPem: attacker.publicKey.export({ format: 'pem', type: 'spki' }).toString(),
      privateKeyPemOrDerBase64: attacker.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      keyId: 'attacker-key',
    });
    const pinnedReject = verifyExecutionReceipt(attackerReceipt, { expectedPublicKeyPem: publicKeyPem });
    assert.equal(pinnedReject.valid, false);
    assert.equal(pinnedReject.code, 'SIGNER_MISMATCH');

    const keyIdReject = verifyExecutionReceipt(stdlibStyleReceipt, { expectedKeyId: 'wrong-key-id' });
    assert.equal(keyIdReject.valid, false);
    assert.equal(keyIdReject.code, 'SIGNER_MISMATCH');

    // Tamper core without recomputing coreSha256 -> CORE_HASH_MISMATCH
    const tamperedHash = verifyExecutionReceipt({
      ...stdlibStyleReceipt,
      core: { ...stdlibStyleReceipt.core, mode: 'mutated' },
    });
    assert.equal(tamperedHash.valid, false);
    assert.equal(tamperedHash.code, 'CORE_HASH_MISMATCH');
  });

  it('executes WebAssembly deterministically and matches independent source evaluation', async () => {
    const bundle = loadShippingBundle();
    for (const [items, expected] of [
      [0, 25],
      [17, 144],
      [422, 2979],
      [10000, 70025],
    ]) {
      const out = await executeOwnedFunction(bundle, [items]);
      assert.equal(out.ok, true);
      assert.equal(out.value, expected);
      assert.equal(out.sourceParityValue, expected);
      assert.equal(out.tokensUsed, 0);
    }
  });

  it('fails closed on source drift, contract drift, tampered Wasm, domain violation, core hash mismatch, and forged signature', async () => {
    const bundle = loadShippingBundle();

    const driftedSource = await executeOwnedFunction(
      { ...bundle, sourceText: bundle.sourceText.replace('7', '9') },
      [17],
    );
    assert.equal(driftedSource.ok, false);
    assert.equal(driftedSource.code, 'SOURCE_DRIFT_DETECTED');

    const driftedContract = await executeOwnedFunction(
      { ...bundle, contractText: `${bundle.contractText}\n` },
      [17],
    );
    assert.equal(driftedContract.ok, false);
    assert.equal(driftedContract.code, 'CONTRACT_DRIFT_DETECTED');

    const mutatedWasm = new Uint8Array(bundle.wasmBytes);
    mutatedWasm[mutatedWasm.length - 2] ^= 0xff;
    const wasmFail = await executeOwnedFunction({ ...bundle, wasmBytes: mutatedWasm }, [17]);
    assert.equal(wasmFail.ok, false);
    assert.equal(wasmFail.code, 'WASM_TAMPERED');

    const outOfRange = await executeOwnedFunction(bundle, [-1]);
    assert.equal(outOfRange.ok, false);
    assert.equal(outOfRange.code, 'DOMAIN_VIOLATION');

    const forgedCore = { ...bundle.receipt.core, fnName: 'other' };
    const forged = await executeOwnedFunction(
      {
        ...bundle,
        receipt: {
          ...bundle.receipt,
          core: forgedCore,
          coreSha256: sha256Hex(canonicalJson(forgedCore)),
        },
      },
      [17],
    );
    assert.equal(forged.ok, false);
    assert.equal(forged.code, 'SIGNATURE_INVALID');
  });

  it('signs and verifies fresh islx.execution-receipt/v1 receipts with ephemeral Ed25519 keys and enforces lease expiry', () => {
    const bundle = loadShippingBundle();
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicKeyPem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
    const privPkcs8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');

    const signed = signOwnedReceipt(
      {
        receiptId: 'rcpt_ephemeral_test',
        status: 'EXECUTED',
        capabilityId: 'workspace.shipping.ephemeral',
        fnName: 'shipping',
        params: ['items'],
        artifacts: {
          sourceSha256: sha256Hex(bundle.sourceText),
          contractSha256: sha256Hex(bundle.contractText),
          wasmSha256: sha256Hex(bundle.wasmBytes),
        },
        proof: bundle.receipt.core.proof,
        issuedAt: '2026-12-20T00:00:00.000Z',
        expiresAt: '2026-12-21T00:00:00.000Z',
      },
      { publicKeyPem, privateKeyPemOrDerBase64: privPkcs8 },
    );

    const active = verifyOwnedReceipt({
      ...bundle,
      receipt: signed,
      now: '2026-12-20T12:00:00.000Z',
    });
    assert.equal(active.ok, true);

    const expired = verifyOwnedReceipt({
      ...bundle,
      receipt: signed,
      now: '2026-12-22T00:00:00.000Z',
    });
    assert.equal(expired.ok, false);
    assert.equal(expired.code, 'LEASE_EXPIRED');
  });

  it('canonicalizes JSON deterministically and evaluates restricted integer arithmetic safely', () => {
    assert.equal(canonicalizeJson({ b: 2, a: 1, skip: undefined }), '{"a":1,"b":2}');
    assert.equal(canonicalJson([null, undefined, 3n]), '[null,null,"3"]');
    assert.equal(evaluateRestrictedExpression('(x + 3) * (y - 2)', { x: 4, y: 7 }), 35);
    assert.throws(() => parseRestrictedSource('export function bad(x) { return fetch(x); }'));
    assert.ok(parseContract(bundleContractJson()));
  });
});

function bundleContractJson() {
  return readFileSync(join(exDir, 'shipping.islx.json'), 'utf8');
}

describe('Community Extension SDK & Benchmark Auditor', () => {
  it('validates all bundled community extensions (themes, skills, Banzai playbooks)', () => {
    const res = validateExtensionsDir(join(repoRoot, 'extensions'));
    assert.equal(res.ok, true, res.failures.join('; '));
    assert.ok(res.checked.length >= 3);
  });

  it('enforces WCAG AA contrast on themes and safety fences on Banzai playbooks', () => {
    assert.ok(contrastRatio('#FFFFFF', '#000000') >= 20);
    const lowContrast = validateTheme({
      schemaVersion: 'skimpcode.theme.v1',
      id: 'unreadable',
      name: 'Unreadable',
      note: 'Dark on dark',
      mode: 'dark',
      author: '@contributor',
      palette: {
        canvas: '#111111',
        rail: '#101010',
        chrome: '#151515',
        border: '#222222',
        text: '#222222',
        muted: '#1A1A1A',
        dim: '#181818',
        accent: '#00CCFF',
      },
    });
    assert.equal(lowContrast.ok, false);

    const forbiddenApp = validateBanzaiPlaybook({
      schemaVersion: 'skimpcode.banzai-playbook.v1',
      id: 'unsafe-playbook',
      name: 'Unsafe Playbook',
      summary: 'Attempts to target a prohibited password manager.',
      voiceTrigger: 'Hey Banzai, run unsafe test',
      author: '@contributor',
      sharedBoard: { boardId: 'test-board', title: 'Test Board', tone: 'neutral' },
      agents: [
        {
          slot: 1,
          role: 'Test',
          fencedApp: 'Keychain Access',
          goal: 'Attempt forbidden app target',
          maxSteps: 5,
          confirmBefore: ['delete'],
          boardSection: { sectionId: 'sec-1', heading: 'Sec 1' },
        },
      ],
    });
    assert.equal(forbiddenApp.ok, false);

    const missingSection = validateSkillMarkdown('---\nname: tiny\ndescription: valid description text\nversion: 1.0.0\nlicense: Apache-2.0\ntags: [git]\n---\n# Tiny\n## When to Use\nTest only.\n');
    assert.equal(missingSection.ok, false);
  });

  it('audits benchmarks/RESULTS.md ratios and 0-token invariants offline', async () => {
    const audit = await auditBenchmarkResults(join(repoRoot, 'benchmarks'));
    assert.equal(audit.ok, true, audit.errors.join('; '));
    assert.equal(audit.costSavingsVsOpusPct, 98);
    assert.equal(audit.tokenSavingsVsOpusPct, 72);
    assert.equal(audit.wallTimeSavingsVsOpusPct, 32);
    assert.equal(audit.ownedIntelligenceZeroTokenVerified, true);
  });
});
