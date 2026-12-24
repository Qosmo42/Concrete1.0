/**
 * Zero-dependency Node.js (>= 20) ESM runtime for `@skimpcode/owned-intelligence`.
 * Clean-room open-core implementation verifying real `islx.execution-receipt/v1` Ed25519 receipts
 * emitted by SkimpCode, plus `.islx` contracts and deterministic zero-import WebAssembly functions.
 *
 * Licensed under Apache-2.0.
 */
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export const EXECUTION_RECEIPT_SCHEMA = 'islx.execution-receipt/v1';
export const EXECUTION_RECEIPT_API_VERSION = '1.0.0';

const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UNSAFE_SOURCE_RE = /\b(import|require|fetch|process|globalThis|eval|Function|async|await|new|while|for|let|var)\b/;
const WASM_MAGIC = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const HEX_SHA256_RE = /^[0-9a-f]{64}$/;

function tokenizeArithmetic(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '(' || ch === ')') {
      tokens.push({ kind: 'op', op: ch });
      i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[0-9]/.test(expr[end])) end += 1;
      const num = Number(expr.slice(i, end));
      if (!Number.isSafeInteger(num)) {
        throw new Error(`Unsafe integer literal in expression: ${expr.slice(i, end)}`);
      }
      tokens.push({ kind: 'num', value: num });
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < expr.length && /[A-Za-z0-9_.]/.test(expr[end])) end += 1;
      tokens.push({ kind: 'ident', name: expr.slice(i, end) });
      i = end;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in restricted expression "${expr}"`);
  }
  return tokens;
}

export function evaluateRestrictedExpression(expression, bindings) {
  const tokens = tokenizeArithmetic(expression);
  if (tokens.length === 0) throw new Error('Empty arithmetic expression');
  let index = 0;

  const peek = () => tokens[index];
  const consume = () => {
    const tok = tokens[index];
    if (!tok) throw new Error('Unexpected end of arithmetic expression');
    index += 1;
    return tok;
  };

  const parseAdditive = () => {
    let left = parseMultiplicative();
    while (true) {
      const next = peek();
      if (!next || next.kind !== 'op' || (next.op !== '+' && next.op !== '-')) break;
      consume();
      const right = parseMultiplicative();
      left = next.op === '+' ? left + right : left - right;
      if (!Number.isSafeInteger(left)) throw new Error('Integer overflow in additive expression');
    }
    return left;
  };

  const parseMultiplicative = () => {
    let left = parseUnary();
    while (true) {
      const next = peek();
      if (!next || next.kind !== 'op' || next.op !== '*') break;
      consume();
      const right = parseUnary();
      left = left * right;
      if (!Number.isSafeInteger(left)) throw new Error('Integer overflow in multiplicative expression');
    }
    return left;
  };

  const parseUnary = () => {
    const next = peek();
    if (next && next.kind === 'op' && next.op === '-') {
      consume();
      const val = -parseUnary();
      if (!Number.isSafeInteger(val)) throw new Error('Integer overflow in unary negation');
      return val;
    }
    return parsePrimary();
  };

  const parsePrimary = () => {
    const tok = consume();
    if (tok.kind === 'num') return tok.value;
    if (tok.kind === 'ident') {
      const val = bindings[tok.name];
      if (val === undefined || !Number.isSafeInteger(val)) {
        throw new Error(`Unbound identifier "${tok.name}" in restricted expression`);
      }
      return val;
    }
    if (tok.kind === 'op' && tok.op === '(') {
      const inner = parseAdditive();
      const closing = consume();
      if (closing.kind !== 'op' || closing.op !== ')') {
        throw new Error('Expected closing parenthesis ")"');
      }
      return inner;
    }
    throw new Error('Expected number, identifier, or parenthesized expression');
  };

  const result = parseAdditive();
  if (index !== tokens.length) {
    throw new Error('Unexpected trailing tokens in arithmetic expression');
  }
  return result;
}

export function parseRestrictedSource(sourceText) {
  const stripped = String(sourceText ?? '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .trim();
  if (!stripped || stripped.length > 24_000) {
    throw new Error('Source file must be non-empty and at most 24,000 characters');
  }
  if (UNSAFE_SOURCE_RE.test(stripped)) {
    throw new Error('Source file contains disallowed non-pure keywords');
  }
  const match = stripped.match(
    /^(?:export\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*(?::\s*number\s*)?\{\s*return\s+([^;{}]+);\s*\}$/,
  );
  if (!match) {
    throw new Error('Source must be a single pure integer function returning an arithmetic expression');
  }
  const [, fnName, rawParams, rawExpr] = match;
  const expression = rawExpr.trim();
  if (!IDENTIFIER_RE.test(fnName) || !expression) {
    throw new Error('Invalid function identifier or empty return expression');
  }
  const params = rawParams.trim()
    ? rawParams.split(',').map((part) => {
        const cleaned = part.trim().replace(/\s*:\s*number\s*$/, '').trim();
        if (!IDENTIFIER_RE.test(cleaned)) {
          throw new Error(`Unsupported parameter declaration "${part.trim()}"`);
        }
        return cleaned;
      })
    : [];
  if (params.length === 0 || params.length > 8 || new Set(params).size !== params.length) {
    throw new Error('Function must declare between 1 and 8 distinct integer parameters');
  }
  const probeBindings = {};
  for (const param of params) probeBindings[param] = 0;
  evaluateRestrictedExpression(expression, probeBindings);
  return { fnName, params, expression };
}

export function parseContract(contractText) {
  if (!contractText || contractText.length > 64_000) {
    throw new Error('Contract JSON must be non-empty and at most 64,000 bytes');
  }
  const raw = JSON.parse(contractText);
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 'owned-intelligence.contract.v1') {
    throw new Error(`Unsupported contract schemaVersion "${String(raw.schemaVersion)}"`);
  }
  if (typeof raw.fnName !== 'string' || !IDENTIFIER_RE.test(raw.fnName)) {
    throw new Error('Contract fnName must be a valid identifier');
  }
  if (
    !Array.isArray(raw.params) ||
    raw.params.length === 0 ||
    raw.params.length > 8 ||
    !raw.params.every((p) => typeof p === 'string' && IDENTIFIER_RE.test(p)) ||
    new Set(raw.params).size !== raw.params.length
  ) {
    throw new Error('Contract params must be 1..8 distinct parameter names');
  }
  const pre = raw.normativeContract?.preconditions;
  const post = raw.normativeContract?.postconditions;
  if (
    !Array.isArray(pre) ||
    pre.length === 0 ||
    !pre.every((c) => typeof c === 'string' && c.trim().length > 0) ||
    !Array.isArray(post) ||
    post.length === 0 ||
    !post.every((c) => typeof c === 'string' && c.trim().length > 0)
  ) {
    throw new Error('Contract must specify non-empty preconditions and postconditions');
  }
  if (!Array.isArray(raw.independentTestVectors) || raw.independentTestVectors.length < 2) {
    throw new Error('Contract requires at least 2 independentTestVectors');
  }

  const distinctInputs = new Set();
  const vectors = raw.independentTestVectors.map((vec) => {
    if (
      !vec ||
      !Array.isArray(vec.args) ||
      vec.args.length !== raw.params.length ||
      !vec.args.every((n) => typeof n === 'number' && Number.isSafeInteger(n)) ||
      typeof vec.expected !== 'number' ||
      !Number.isSafeInteger(vec.expected)
    ) {
      throw new Error('Each independentTestVector must have safe integer args matching params and an integer expected value');
    }
    distinctInputs.add(JSON.stringify(vec.args));
    return { args: [...vec.args], expected: vec.expected };
  });
  if (distinctInputs.size < 2) {
    throw new Error('independentTestVectors must contain at least 2 distinct argument tuples');
  }

  const mins = {};
  const maxs = {};
  for (const clause of pre) {
    const m = clause.trim().match(/^input\.([A-Za-z_][A-Za-z0-9_]*)\s*(>=|<=|>|<|==)\s*(-?\d+)$/);
    if (!m) throw new Error(`Unsupported precondition clause "${clause}"`);
    const [, param, op, boundStr] = m;
    const bound = Number(boundStr);
    if (!raw.params.includes(param) || !Number.isSafeInteger(bound)) {
      throw new Error(`Precondition references unknown parameter or unsafe bound: "${clause}"`);
    }
    if (op === '>=') mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound);
    else if (op === '>') mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound + 1);
    else if (op === '<=') maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound);
    else if (op === '<') maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound - 1);
    else if (op === '==') {
      mins[param] = Math.max(mins[param] ?? Number.MIN_SAFE_INTEGER, bound);
      maxs[param] = Math.min(maxs[param] ?? Number.MAX_SAFE_INTEGER, bound);
    }
  }

  const bounds = {};
  for (const param of raw.params) {
    const min = mins[param];
    const max = maxs[param];
    if (min === undefined || max === undefined || min > max) {
      throw new Error(`Parameter "${param}" must have closed lower and upper integer bounds (min <= max)`);
    }
    bounds[param] = { min, max };
  }

  return {
    contract: {
      ...(raw.schemaVersion ? { schemaVersion: raw.schemaVersion } : {}),
      fnName: raw.fnName,
      params: [...raw.params],
      normativeContract: { preconditions: [...pre], postconditions: [...post] },
      independentTestVectors: vectors,
    },
    bounds,
  };
}

export function checkPostconditions(postconditions, params, args, resultValue) {
  const bindings = { 'result.value': resultValue };
  for (let i = 0; i < params.length; i += 1) {
    bindings[params[i]] = args[i];
    bindings[`input.${params[i]}`] = args[i];
  }
  for (const clause of postconditions) {
    const m = clause.trim().match(/^result\.value\s*(==|>=|<=|>|<)\s*(.+)$/);
    if (!m) return false;
    const [, op, rhsExpr] = m;
    const rhs = evaluateRestrictedExpression(rhsExpr, bindings);
    if (op === '==' && resultValue !== rhs) return false;
    if (op === '>=' && !(resultValue >= rhs)) return false;
    if (op === '<=' && !(resultValue <= rhs)) return false;
    if (op === '>' && !(resultValue > rhs)) return false;
    if (op === '<' && !(resultValue < rhs)) return false;
  }
  return true;
}

/**
 * Deterministic canonical JSON serialization with sorted object keys,
 * matching the `islx.execution-receipt/v1` signing specification.
 */
export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'bigint') return JSON.stringify(value.toString());
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite numbers cannot be serialized in canonical JSON');
    return JSON.stringify(value);
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export const canonicalizeJson = canonicalJson;

export function sha256Hex(input) {
  if (typeof input === 'string' || input instanceof Uint8Array) {
    return createHash('sha256').update(input).digest('hex');
  }
  return createHash('sha256').update(canonicalJson(input)).digest('hex');
}

function normalizePem(pem) {
  return String(pem).replace(/\r\n/g, '\n').trim();
}

function receiptCheckResult(valid, code, reason, meta, startedAt) {
  const signerPinned = Boolean(meta.signerPinned);
  return {
    ok: valid,
    valid,
    code,
    reason,
    receiptId: meta.receiptId,
    issuedAt: meta.issuedAt,
    coreSha256: meta.coreSha256,
    keyId: meta.keyId,
    signerPinned,
    trustMode: signerPinned ? 'pinned-signer' : 'integrity-only',
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}

/**
 * Verifies any real `islx.execution-receipt/v1` receipt offline.
 */
export function verifyExecutionReceipt(receipt, options = {}) {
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

  const receiptId = typeof receipt.receiptId === 'string' ? receipt.receiptId : null;
  const issuedAt = typeof receipt.issuedAt === 'string' ? receipt.issuedAt : null;
  const signer = receipt.signer && typeof receipt.signer === 'object' ? receipt.signer : null;
  const keyId = typeof signer?.keyId === 'string' ? signer.keyId : null;
  const reportedCoreSha = typeof receipt.coreSha256 === 'string' ? receipt.coreSha256 : null;

  if (receipt.schema !== EXECUTION_RECEIPT_SCHEMA) {
    return receiptCheckResult(
      false,
      'UNSUPPORTED_RECEIPT_SCHEMA',
      `Unsupported receipt schema "${String(receipt.schema)}"; expected "${EXECUTION_RECEIPT_SCHEMA}".`,
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (!receipt.core || typeof receipt.core !== 'object' || Array.isArray(receipt.core)) {
    return receiptCheckResult(
      false,
      'MISSING_RECEIPT_CORE',
      'Receipt core payload object is missing.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (typeof receipt.signatureBase64 !== 'string' || receipt.signatureBase64.length === 0) {
    return receiptCheckResult(
      false,
      'MISSING_SIGNATURE',
      'Receipt signatureBase64 is missing.',
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  if (signer?.algorithm !== undefined && signer.algorithm !== 'Ed25519') {
    return receiptCheckResult(
      false,
      'UNSUPPORTED_SIGNER_ALGORITHM',
      `Unsupported signer algorithm "${String(signer.algorithm)}"; expected "Ed25519".`,
      { receiptId, issuedAt, coreSha256: reportedCoreSha, keyId, signerPinned },
      startedAt,
    );
  }

  const publicKeyPem = typeof signer?.publicKeyPem === 'string' ? signer.publicKeyPem : null;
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

  const canonicalCore = canonicalJson(receipt.core);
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

  if (
    receiptId !== null &&
    typeof receipt.core.receiptId === 'string' &&
    receiptId !== receipt.core.receiptId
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
    const sigBytes = Buffer.from(receipt.signatureBase64, 'base64');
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
export function signOwnedReceipt(corePayload, keyInput) {
  const issuedAt =
    typeof corePayload.issuedAt === 'string' && corePayload.issuedAt
      ? corePayload.issuedAt
      : new Date().toISOString();
  const nonce =
    typeof corePayload.nonce === 'string' && corePayload.nonce
      ? corePayload.nonce
      : randomBytes(8).toString('hex');

  const coreWithoutId = {
    schema: EXECUTION_RECEIPT_SCHEMA,
    apiVersion: EXECUTION_RECEIPT_API_VERSION,
    ...corePayload,
    issuedAt,
    nonce,
  };
  delete coreWithoutId.receiptId;

  const receiptId =
    typeof corePayload.receiptId === 'string' && corePayload.receiptId
      ? corePayload.receiptId
      : `rcpt_${sha256Hex(coreWithoutId).slice(0, 24)}`;

  const core = {
    ...coreWithoutId,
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

function fail(code, reason, startedAt) {
  return {
    ok: false,
    code,
    reason,
    elapsedMs: Number((performance.now() - startedAt).toFixed(3)),
  };
}

function hasValidWasmHeader(bytes) {
  if (!bytes || bytes.byteLength < WASM_MAGIC.byteLength) return false;
  for (let i = 0; i < WASM_MAGIC.byteLength; i += 1) {
    if (bytes[i] !== WASM_MAGIC[i]) return false;
  }
  return true;
}

export function verifyOwnedReceipt(bundle) {
  const startedAt = performance.now();
  const { receipt, sourceText, contractText, wasmBytes } = bundle ?? {};

  const receiptCheck = verifyExecutionReceipt(receipt, {
    expectedPublicKeyPem: bundle?.expectedPublicKeyPem,
    expectedKeyId: bundle?.expectedKeyId,
    trustedPublicKeys: bundle?.trustedPublicKeys,
  });
  if (!receiptCheck.valid) {
    return fail(
      receiptCheck.code,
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
    !HEX_SHA256_RE.test(artifacts?.wasmSha256 ?? '')
  ) {
    return fail(
      'INVALID_RECEIPT',
      'Receipt core is missing Owned Intelligence function bindings (capabilityId, fnName, params, or 3x SHA-256 artifacts)',
      startedAt,
    );
  }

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

  let compiledModule;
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
    return fail('WASM_IMPORTS_FORBIDDEN', 'Owned Intelligence Wasm modules must declare zero host imports', startedAt);
  }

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
    return fail('INVALID_RECEIPT', 'Function signature mismatch across source, contract, and signed receipt core', startedAt);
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
      return fail('INVALID_RECEIPT', `Signed domain bounds for "${param}" disagree with .islx preconditions`, startedAt);
    }
  }

  for (const vec of contract.independentTestVectors) {
    const env = {};
    for (let i = 0; i < parsedSource.params.length; i += 1) {
      env[parsedSource.params[i]] = vec.args[i];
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

export async function executeOwnedFunction(bundle, args) {
  const startedAt = performance.now();
  const verified = verifyOwnedReceipt(bundle);
  if (!verified.ok) return verified;

  if (!Array.isArray(args) || args.length !== verified.params.length) {
    return fail(
      'DOMAIN_VIOLATION',
      `Expected ${verified.params.length} argument(s) for ${verified.fnName}, received ${Array.isArray(args) ? args.length : 0}`,
      startedAt,
    );
  }

  const env = {};
  for (let i = 0; i < verified.params.length; i += 1) {
    const param = verified.params[i];
    const value = args[i];
    const range = verified.domain[param];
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

  let wasmResult;
  try {
    const { instance } = await WebAssembly.instantiate(bundle.wasmBytes, {});
    const exported = instance.exports[verified.fnName];
    if (typeof exported !== 'function') {
      return fail('WASM_EXECUTION_ERROR', `Wasm module does not export function "${verified.fnName}"`, startedAt);
    }
    const rawOut = exported(...args);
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
