/**
 * Standalone Offline `islx.execution-receipt/v1` Ed25519 Receipt Verifier,
 * SHA-256 Artifact Checker, and Deterministic WebAssembly Runner for SkimpCode.
 *
 * Clean-room open-core implementation built strictly on `node:crypto` and `WebAssembly`
 * with zero external dependencies. Verifies real receipts emitted by the SkimpCode Mac app.
 *
 * Licensed under Apache-2.0.
 */
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  checkPostconditions,
  evaluateRestrictedExpression,
  parseContract,
  parseRestrictedSource,
} from './contract.js';
import {
  EXECUTION_RECEIPT_API_VERSION,
  EXECUTION_RECEIPT_SCHEMA,
  type ExecutionReceiptCore,
  type ExecutionResult,
  type OwnedBundleInput,
  type OwnedIntelligenceReceipt,
  type ReceiptVerificationCheck,
  type ReceiptVerificationCode,
  type SignReceiptKeyInput,
  type VerificationErrorCode,
  type VerificationFailure,
  type VerificationResult,
  type VerifyReceiptOptions,
} from './types.js';

const WASM_MAGIC = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const HEX_SHA256_RE = /^[0-9a-f]{64}$/;

/**
 * Deterministic canonical JSON serialization with sorted object keys,
 * matching the `islx.execution-receipt/v1` signing specification.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'bigint') return JSON.stringify(value.toString());
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Non-finite numbers cannot be serialized in canonical JSON');
    }
    return JSON.stringify(value);
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((k) => record[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(',')}}`;
}

export const canonicalizeJson = canonicalJson;

/**
 * Computes lowercase SHA-256 hex digest of UTF-8 text, raw bytes, or canonical JSON of a structured value.
 */
export function sha256Hex(input: unknown): string {
  if (typeof input === 'string' || input instanceof Uint8Array) {
    return createHash('sha256').update(input).digest('hex');
  }
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

function normalizePem(pem: string): string {
  return pem.replace(/\r\n/g, '\n').trim();
}

function receiptCheckResult(
  valid: boolean,
  code: ReceiptVerificationCode,
  reason: string | null,
  meta: {
    readonly receiptId: string | null;
    readonly issuedAt: string | null;
    readonly coreSha256: string | null;
    readonly keyId: string | null;
    readonly signerPinned: boolean;
  },
  startedAt: number,
): ReceiptVerificationCheck {
  return {
    ok: valid,
    valid,
    code,
    reason,
    receiptId: meta.receiptId,
    issuedAt: meta.issuedAt,
    coreSha256: meta.coreSha256,
    keyId: meta.keyId,
    signerPinned: meta.signerPinned,
    trustMode: meta.signerPinned ? 'pinned-signer' : 'integrity-only',
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}

/**
 * Verifies any real `islx.execution-receipt/v1` receipt offline:
 *   1. Validates envelope schema (`islx.execution-receipt/v1`), `core` object, signer metadata, and signature presence.
 *   2. Enforces optional `expectedPublicKeyPem` / `trustedPublicKeys` trust pinning.
 *   3. Recomputes `sha256Hex(canonicalJson(receipt.core))` and checks `receipt.coreSha256` + `receiptId` consistency.
 *   4. Verifies the detached Ed25519 signature over `Buffer.from(canonicalJson(receipt.core), 'utf8')` using `signer.publicKeyPem`.
 */
export function verifyExecutionReceipt(
  receipt: unknown,
  options: VerifyReceiptOptions = {},
): ReceiptVerificationCheck {
  const startedAt = performance.now();
  const signerPinned = Boolean(
    options.expectedPublicKeyPem ||
      options.expectedKeyId ||
      (Array.isArray(options.trustedPublicKeys) && options.trustedPublicKeys.length > 0),
  );
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    return receiptCheckResult(
      false,
      'INVALID_RECEIPT_OBJECT',
      'Receipt must be a JSON object.',
      { receiptId: null, issuedAt: null, coreSha256: null, keyId: null, signerPinned },
      startedAt,
    );
  }

  const env = receipt as Record<string, unknown>;
  const receiptId = typeof env['receiptId'] === 'string' ? env['receiptId'] : null;
  const issuedAt = typeof env['issuedAt'] === 'string' ? env['issuedAt'] : null;
  const signer =
    env['signer'] && typeof env['signer'] === 'object'
      ? (env['signer'] as Record<string, unknown>)
      : null;
  const keyId = typeof signer?.['keyId'] === 'string' ? signer['keyId'] : null;
  const reportedCoreSha = typeof env['coreSha256'] === 'string' ? env['coreSha256'] : null;

  if (env['schema'] !== EXECUTION_RECEIPT_SCHEMA) {
    return receiptCheckResult(
      false,
      'UNSUPPORTED_RECEIPT_SCHEMA',
      `Unsupported receipt schema "${String(env['schema'])}"; expected "${EXECUTION_RECEIPT_SCHEMA}".`,
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const core = env['core'];
  if (!core || typeof core !== 'object' || Array.isArray(core)) {
    return receiptCheckResult(
      false,
      'MISSING_RECEIPT_CORE',
      'Receipt core payload object is missing.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const signatureBase64 = env['signatureBase64'];
  if (typeof signatureBase64 !== 'string' || signatureBase64.length === 0) {
    return receiptCheckResult(
      false,
      'MISSING_SIGNATURE',
      'Receipt signatureBase64 is missing.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (signer?.['algorithm'] !== undefined && signer['algorithm'] !== 'Ed25519') {
    return receiptCheckResult(
      false,
      'UNSUPPORTED_SIGNER_ALGORITHM',
      `Unsupported signer algorithm "${String(signer['algorithm'])}"; expected "Ed25519".`,
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const publicKeyPem = typeof signer?.['publicKeyPem'] === 'string' ? signer['publicKeyPem'] : null;
  if (!publicKeyPem) {
    return receiptCheckResult(
      false,
      'MISSING_PUBLIC_KEY',
      'Receipt signer.publicKeyPem is missing.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const normEmbeddedPem = normalizePem(publicKeyPem);
  if (options.expectedPublicKeyPem && normEmbeddedPem !== normalizePem(options.expectedPublicKeyPem)) {
    return receiptCheckResult(
      false,
      'SIGNER_MISMATCH',
      'Receipt signer.publicKeyPem does not match pinned expectedPublicKeyPem.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (
    Array.isArray(options.trustedPublicKeys) &&
    options.trustedPublicKeys.length > 0 &&
    !options.trustedPublicKeys.some((k) => normalizePem(k) === normEmbeddedPem)
  ) {
    return receiptCheckResult(
      false,
      'SIGNER_MISMATCH',
      'Receipt signer.publicKeyPem is not in pinned trustedPublicKeys.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (options.expectedKeyId && keyId !== options.expectedKeyId) {
    return receiptCheckResult(
      false,
      'SIGNER_MISMATCH',
      `Receipt signer.keyId "${String(keyId)}" does not match pinned expectedKeyId "${options.expectedKeyId}".`,
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const canonicalCore = canonicalJson(core);
  const computedCoreSha = sha256Hex(canonicalCore);
  if (reportedCoreSha !== null && reportedCoreSha !== computedCoreSha) {
    return receiptCheckResult(
      false,
      'CORE_HASH_MISMATCH',
      'Receipt coreSha256 does not match canonicalJson(core) digest.',
      { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const coreObj = core as Record<string, unknown>;
  if (
    receiptId !== null &&
    typeof coreObj['receiptId'] === 'string' &&
    receiptId !== coreObj['receiptId']
  ) {
    return receiptCheckResult(
      false,
      'RECEIPT_ID_MISMATCH',
      'Envelope receiptId disagrees with signed core.receiptId.',
      { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  try {
    const pubKey = createPublicKey(publicKeyPem);
    if (pubKey.asymmetricKeyType !== 'ed25519') {
      return receiptCheckResult(
        false,
        'SIGNATURE_INVALID',
        'Signer public key is not an Ed25519 key.',
        { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
        startedAt,
      );
    }
    const sigBytes = Buffer.from(signatureBase64, 'base64');
    if (
      sigBytes.byteLength !== 64 ||
      !verify(null, Buffer.from(canonicalCore, 'utf8'), pubKey, sigBytes)
    ) {
      return receiptCheckResult(
        false,
        'SIGNATURE_INVALID',
        'Ed25519 signature verification failed over canonicalJson(core).',
        { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
        startedAt,
      );
    }
  } catch (err) {
    return receiptCheckResult(
      false,
      'CRYPTO_VERIFICATION_ERROR',
      err instanceof Error ? err.message : String(err),
      { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  return receiptCheckResult(
    true,
    'VERIFIED_ED25519_RECEIPT',
    null,
    { receiptId, issuedAt, coreSha256: computedCoreSha, keyId, signerPinned },
    startedAt,
  );
}

/**
 * Signs a real `islx.execution-receipt/v1` receipt envelope over `corePayload` using Ed25519.
 */
export function signOwnedReceipt(
  corePayload: Omit<Partial<ExecutionReceiptCore>, 'schema'> & Record<string, unknown>,
  keyInput: SignReceiptKeyInput,
): OwnedIntelligenceReceipt {
  const issuedAt =
    typeof corePayload.issuedAt === 'string' && corePayload.issuedAt
      ? corePayload.issuedAt
      : new Date().toISOString();
  const nonce =
    typeof corePayload.nonce === 'string' && corePayload.nonce
      ? corePayload.nonce
      : randomBytes(8).toString('hex');

  const coreWithoutId: Record<string, unknown> = {
    schema: EXECUTION_RECEIPT_SCHEMA,
    apiVersion: EXECUTION_RECEIPT_API_VERSION,
    ...corePayload,
    issuedAt,
    nonce,
  };
  delete coreWithoutId['receiptId'];

  const receiptId =
    typeof corePayload.receiptId === 'string' && corePayload.receiptId
      ? corePayload.receiptId
      : `rcpt_${sha256Hex(coreWithoutId).slice(0, 24)}`;

  const core: ExecutionReceiptCore = {
    ...coreWithoutId,
    schema: EXECUTION_RECEIPT_SCHEMA,
    apiVersion:
      typeof corePayload.apiVersion === 'string' && corePayload.apiVersion
        ? corePayload.apiVersion
        : EXECUTION_RECEIPT_API_VERSION,
    issuedAt,
    nonce,
    receiptId,
  };

  const canonicalCore = canonicalJson(core);
  const coreSha256 = sha256Hex(canonicalCore);

  const privateKey =
    typeof keyInput.privateKeyPemOrDerBase64 === 'string' &&
    keyInput.privateKeyPemOrDerBase64.includes('BEGIN')
      ? createPrivateKey(keyInput.privateKeyPemOrDerBase64)
      : createPrivateKey({
          key:
            typeof keyInput.privateKeyPemOrDerBase64 === 'string'
              ? Buffer.from(keyInput.privateKeyPemOrDerBase64, 'base64')
              : keyInput.privateKeyPemOrDerBase64,
          format: 'der',
          type: 'pkcs8',
        });

  const signatureBase64 = sign(
    null,
    Buffer.from(canonicalCore, 'utf8'),
    privateKey,
  ).toString('base64');

  const keyId =
    keyInput.keyId ?? `ed25519-${sha256Hex(keyInput.publicKeyPem).slice(0, 12)}`;

  return {
    schema: EXECUTION_RECEIPT_SCHEMA,
    apiVersion: core.apiVersion,
    receiptId,
    issuedAt,
    core,
    coreSha256,
    signer: {
      algorithm: 'Ed25519',
      keyId,
      publicKeyPem: keyInput.publicKeyPem,
    },
    signatureBase64,
  };
}

function fail(
  code: VerificationErrorCode,
  reason: string,
  startedAt: number,
): VerificationFailure {
  return {
    ok: false,
    code,
    reason,
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}

function hasValidWasmHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < WASM_MAGIC.byteLength) return false;
  for (let i = 0; i < WASM_MAGIC.byteLength; i += 1) {
    if (bytes[i] !== WASM_MAGIC[i]) return false;
  }
  return true;
}

/**
 * Verifies an Owned Intelligence artifact bundle (`.ts`/`.isl` source + `.islx.json` contract + `.wasm` binary)
 * against a real `islx.execution-receipt/v1` signed receipt.
 */
export function verifyOwnedReceipt(bundle: OwnedBundleInput): VerificationResult {
  const startedAt = performance.now();
  const { receipt, sourceText, contractText, wasmBytes } = bundle;

  // Gates 1 & 2: Authentic `islx.execution-receipt/v1` envelope & Ed25519 signature over canonicalJson(core)
  const receiptCheck = verifyExecutionReceipt(receipt, {
    expectedPublicKeyPem: bundle.expectedPublicKeyPem,
    expectedKeyId: bundle.expectedKeyId,
    trustedPublicKeys: bundle.trustedPublicKeys,
  });
  if (!receiptCheck.valid || receiptCheck.code !== 'VERIFIED_ED25519_RECEIPT') {
    const errCode =
      receiptCheck.code === 'VERIFIED_ED25519_RECEIPT' ? 'INVALID_RECEIPT' : receiptCheck.code;
    return fail(
      errCode,
      receiptCheck.reason ?? 'Execution receipt verification failed',
      startedAt,
    );
  }

  const core = receipt.core;
  const capabilityId =
    typeof core.capabilityId === 'string' && core.capabilityId ? core.capabilityId : null;
  const fnName = typeof core.fnName === 'string' && core.fnName ? core.fnName : null;
  const params = Array.isArray(core.params) ? core.params : null;
  const artifacts = core.artifacts;

  if (
    !capabilityId ||
    !fnName ||
    !params ||
    !HEX_SHA256_RE.test(artifacts?.sourceSha256 ?? '') ||
    !HEX_SHA256_RE.test(artifacts?.contractSha256 ?? '') ||
    !HEX_SHA256_RE.test(artifacts?.wasmSha256 ?? '') ||
    !artifacts
  ) {
    return fail(
      'INVALID_RECEIPT',
      'Receipt core is missing Owned Intelligence function bindings (capabilityId, fnName, params, or 3x SHA-256 artifacts)',
      startedAt,
    );
  }

  // Gate 3: Optional lease expiry check on core.expiresAt
  if (core.expiresAt !== undefined) {
    const expiresMs = Date.parse(core.expiresAt);
    const nowMs =
      bundle.now === undefined
        ? Date.now()
        : typeof bundle.now === 'number'
          ? bundle.now
          : bundle.now instanceof Date
            ? bundle.now.getTime()
            : Date.parse(bundle.now);
    if (!Number.isFinite(expiresMs) || !Number.isFinite(nowMs) || nowMs > expiresMs) {
      return fail('LEASE_EXPIRED', `Receipt lease expired at ${core.expiresAt}`, startedAt);
    }
  }

  // Gate 4: Triple SHA-256 artifact integrity + zero-import Wasm module validation
  const observedSourceHash = sha256Hex(sourceText);
  if (observedSourceHash !== artifacts.sourceSha256) {
    return fail(
      'SOURCE_DRIFT_DETECTED',
      `Source SHA-256 drifted from signed receipt (expected ${artifacts.sourceSha256.slice(0, 12)}…, got ${observedSourceHash.slice(0, 12)}…)`,
      startedAt,
    );
  }

  const observedContractHash = sha256Hex(contractText);
  if (observedContractHash !== artifacts.contractSha256) {
    return fail(
      'CONTRACT_DRIFT_DETECTED',
      `Contract SHA-256 drifted from signed receipt (expected ${artifacts.contractSha256.slice(0, 12)}…, got ${observedContractHash.slice(0, 12)}…)`,
      startedAt,
    );
  }

  const observedWasmHash = sha256Hex(wasmBytes);
  if (observedWasmHash !== artifacts.wasmSha256) {
    return fail(
      'WASM_TAMPERED',
      `Wasm SHA-256 mismatch against signed receipt (expected ${artifacts.wasmSha256.slice(0, 12)}…, got ${observedWasmHash.slice(0, 12)}…)`,
      startedAt,
    );
  }

  if (!hasValidWasmHeader(wasmBytes)) {
    return fail('WASM_TAMPERED', 'Invalid WebAssembly binary magic header', startedAt);
  }

  let compiledModule: WebAssembly.Module;
  try {
    compiledModule = new WebAssembly.Module(wasmBytes);
  } catch (err) {
    return fail(
      'WASM_TAMPERED',
      `WebAssembly compilation failed: ${err instanceof Error ? err.message : String(err)}`,
      startedAt,
    );
  }

  if (WebAssembly.Module.imports(compiledModule).length > 0) {
    return fail(
      'WASM_IMPORTS_FORBIDDEN',
      'Owned Intelligence Wasm modules must declare zero host imports',
      startedAt,
    );
  }

  // Parse restricted source & contract and verify agreement with signed receipt core
  let parsedSource;
  try {
    parsedSource = parseRestrictedSource(sourceText);
  } catch (err) {
    return fail('INVALID_SOURCE', err instanceof Error ? err.message : String(err), startedAt);
  }

  let parsedContractInfo;
  try {
    parsedContractInfo = parseContract(contractText);
  } catch (err) {
    return fail('INVALID_CONTRACT', err instanceof Error ? err.message : String(err), startedAt);
  }

  const { contract, bounds } = parsedContractInfo;
  if (
    parsedSource.fnName !== fnName ||
    contract.fnName !== fnName ||
    JSON.stringify(parsedSource.params) !== JSON.stringify(params) ||
    JSON.stringify(contract.params) !== JSON.stringify(params)
  ) {
    return fail(
      'INVALID_RECEIPT',
      'Function signature mismatch across source, contract, and signed receipt core',
      startedAt,
    );
  }

  for (const param of params) {
    const receiptRange = core.proof?.domain?.[param];
    const contractRange = bounds[param];
    if (
      !receiptRange ||
      !contractRange ||
      receiptRange.min !== contractRange.min ||
      receiptRange.max !== contractRange.max
    ) {
      return fail(
        'INVALID_RECEIPT',
        `Signed domain bounds for "${param}" disagree with .islx preconditions`,
        startedAt,
      );
    }
  }

  for (const vec of contract.independentTestVectors) {
    const env: Record<string, number> = {};
    for (let i = 0; i < parsedSource.params.length; i += 1) {
      const p = parsedSource.params[i];
      const v = vec.args[i];
      if (p !== undefined && v !== undefined) env[p] = v;
    }
    const evaluated = evaluateRestrictedExpression(parsedSource.expression, env);
    if (evaluated !== vec.expected) {
      return fail(
        'INDEPENDENT_VECTOR_FAILED',
        `Independent vector ${fnName}(${vec.args.join(', ')}) expected ${vec.expected}, got ${evaluated}`,
        startedAt,
      );
    }
  }

  return {
    ok: true,
    schema: EXECUTION_RECEIPT_SCHEMA,
    receiptId: receipt.receiptId,
    capabilityId,
    coreSha256: receiptCheck.coreSha256 ?? receipt.coreSha256,
    keyId: receiptCheck.keyId ?? receipt.signer.keyId,
    signerPinned: receiptCheck.signerPinned,
    trustMode: receiptCheck.trustMode,
    fnName,
    params: [...params],
    digests: { ...artifacts },
    domain: bounds,
    parsedSource,
    parsedContract: contract,
    tokensUsed: 0,
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}

export async function executeOwnedFunction(
  bundle: OwnedBundleInput,
  args: readonly number[],
): Promise<ExecutionResult> {
  const startedAt = performance.now();
  const verified = verifyOwnedReceipt(bundle);
  if (!verified.ok) return verified;

  // Gate 5: Precondition & signed integer domain check
  if (!Array.isArray(args) || args.length !== verified.params.length) {
    return fail(
      'DOMAIN_VIOLATION',
      `Expected ${verified.params.length} argument(s) for ${verified.fnName}, received ${args.length}`,
      startedAt,
    );
  }

  const env: Record<string, number> = {};
  for (let i = 0; i < verified.params.length; i += 1) {
    const param = verified.params[i]!;
    const value = args[i];
    const range = verified.domain[param]!;
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      return fail('DOMAIN_VIOLATION', `Argument "${param}" must be a safe integer`, startedAt);
    }
    if (value < range.min || value > range.max) {
      return fail(
        'DOMAIN_VIOLATION',
        `Argument ${param}=${value} is outside verified domain [${range.min}, ${range.max}]`,
        startedAt,
      );
    }
    env[param] = value;
  }

  // Gate 6: Deterministic WebAssembly execution + independent source-AST & postcondition parity
  let wasmResult: number;
  try {
    const { instance } = await WebAssembly.instantiate(bundle.wasmBytes, {});
    const exported = instance.exports[verified.fnName];
    if (typeof exported !== 'function') {
      return fail(
        'WASM_EXECUTION_ERROR',
        `Wasm module does not export function "${verified.fnName}"`,
        startedAt,
      );
    }
    const rawOut = (exported as (...callArgs: number[]) => unknown)(...args);
    if (typeof rawOut !== 'number' || !Number.isSafeInteger(rawOut)) {
      return fail('WASM_EXECUTION_ERROR', 'Wasm export returned a non-integer value', startedAt);
    }
    wasmResult = rawOut;
  } catch (err) {
    return fail(
      'WASM_EXECUTION_ERROR',
      `Wasm execution failed: ${err instanceof Error ? err.message : String(err)}`,
      startedAt,
    );
  }

  const sourceParityValue = evaluateRestrictedExpression(verified.parsedSource.expression, env);
  if (wasmResult !== sourceParityValue) {
    return fail(
      'PARITY_MISMATCH',
      `Wasm output (${wasmResult}) disagreed with independent source evaluation (${sourceParityValue})`,
      startedAt,
    );
  }

  const postOk = checkPostconditions(
    verified.parsedContract.normativeContract.postconditions,
    verified.params,
    args,
    wasmResult,
  );
  if (!postOk) {
    return fail(
      'POSTCONDITION_FAILED',
      `Output ${wasmResult} violated .islx postcondition for ${verified.fnName}(${args.join(', ')})`,
      startedAt,
    );
  }

  return {
    ok: true,
    fnName: verified.fnName,
    args: [...args],
    value: wasmResult,
    sourceParityValue,
    receiptId: verified.receiptId,
    capabilityId: verified.capabilityId,
    coreSha256: verified.coreSha256,
    tokensUsed: 0,
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}
