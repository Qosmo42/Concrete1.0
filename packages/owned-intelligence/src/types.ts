/**
 * Owned Intelligence (.isl / .islx) & Execution Receipt (`islx.execution-receipt/v1`)
 * Public TypeScript Domain Model.
 *
 * Licensed under Apache-2.0.
 */

export const EXECUTION_RECEIPT_SCHEMA = 'islx.execution-receipt/v1' as const;
export const EXECUTION_RECEIPT_API_VERSION = '1.0.0' as const;

export type ReceiptVerificationCode =
  | 'VERIFIED_ED25519_RECEIPT'
  | 'INVALID_RECEIPT_OBJECT'
  | 'UNSUPPORTED_RECEIPT_SCHEMA'
  | 'MISSING_RECEIPT_CORE'
  | 'MISSING_SIGNATURE'
  | 'MISSING_PUBLIC_KEY'
  | 'UNSUPPORTED_SIGNER_ALGORITHM'
  | 'SIGNER_MISMATCH'
  | 'UNTRUSTED_PUBLIC_KEY'
  | 'PUBLIC_KEY_NOT_IN_TRUST_SET'
  | 'CORE_HASH_MISMATCH'
  | 'RECEIPT_ID_MISMATCH'
  | 'SIGNATURE_INVALID'
  | 'CRYPTO_VERIFICATION_ERROR';

export type VerificationErrorCode =
  | Exclude<ReceiptVerificationCode, 'VERIFIED_ED25519_RECEIPT'>
  | 'INVALID_CONTRACT'
  | 'INVALID_SOURCE'
  | 'INVALID_RECEIPT'
  | 'LEASE_EXPIRED'
  | 'SOURCE_DRIFT_DETECTED'
  | 'CONTRACT_DRIFT_DETECTED'
  | 'WASM_TAMPERED'
  | 'WASM_IMPORTS_FORBIDDEN'
  | 'INDEPENDENT_VECTOR_FAILED'
  | 'DOMAIN_VIOLATION'
  | 'PARITY_MISMATCH'
  | 'POSTCONDITION_FAILED'
  | 'WASM_EXECUTION_ERROR';

export interface IntegerDomainRange {
  readonly min: number;
  readonly max: number;
}

export interface NormativeContract {
  readonly preconditions: readonly string[];
  readonly postconditions: readonly string[];
}

export interface IndependentTestVector {
  readonly args: readonly number[];
  readonly expected: number;
}

export interface OwnedIntelligenceContract {
  readonly schemaVersion?: 'owned-intelligence.contract.v1';
  readonly fnName: string;
  readonly params: readonly string[];
  readonly normativeContract: NormativeContract;
  readonly independentTestVectors: readonly IndependentTestVector[];
}

export interface ArtifactDigests {
  readonly sourceSha256: string;
  readonly contractSha256: string;
  readonly wasmSha256: string;
}

export interface ProofSummary {
  readonly tier: 'proven-local-wasm';
  readonly engines: readonly ('z3' | 'cvc5')[];
  readonly obligationsPassed: number;
  readonly independentVectorsPassed: number;
  readonly domain: Readonly<Record<string, IntegerDomainRange>>;
}

export interface ReceiptSigner {
  readonly algorithm: 'Ed25519';
  readonly keyId: string;
  readonly publicKeyPem: string;
}

/**
 * Core payload signed inside an `islx.execution-receipt/v1` envelope.
 * Real SkimpCode receipts may carry arbitrary execution, turn, or stdlib fields alongside
 * `schema`, `apiVersion`, `receiptId`, `issuedAt`, and `nonce`; Owned Intelligence function
 * receipts additionally carry `fnName`, `params`, `artifacts`, and `proof`.
 */
export interface ExecutionReceiptCore {
  readonly schema: typeof EXECUTION_RECEIPT_SCHEMA;
  readonly apiVersion: string;
  readonly receiptId: string;
  readonly issuedAt: string;
  readonly nonce: string;
  readonly capabilityId?: string | null;
  readonly fnName?: string;
  readonly params?: readonly string[];
  readonly artifacts?: ArtifactDigests;
  readonly proof?: ProofSummary;
  readonly expiresAt?: string;
  readonly [key: string]: unknown;
}

/**
 * Authentic `islx.execution-receipt/v1` receipt envelope produced by SkimpCode.
 * `signatureBase64` is the detached Ed25519 signature over `canonicalJson(core)`,
 * and `coreSha256` equals `sha256Hex(canonicalJson(core))`.
 */
export interface ExecutionReceiptEnvelope<TCore extends Record<string, unknown> = ExecutionReceiptCore> {
  readonly schema: typeof EXECUTION_RECEIPT_SCHEMA;
  readonly apiVersion: string;
  readonly receiptId: string;
  readonly issuedAt: string;
  readonly core: TCore;
  readonly coreSha256: string;
  readonly signer: ReceiptSigner;
  readonly signatureBase64: string;
}

export type OwnedIntelligenceReceipt = ExecutionReceiptEnvelope<ExecutionReceiptCore>;

export interface VerifyReceiptOptions {
  readonly expectedPublicKeyPem?: string | null;
  readonly expectedKeyId?: string | null;
  readonly trustedPublicKeys?: readonly string[] | null;
}

export type ReceiptTrustMode = 'pinned-signer' | 'integrity-only';

export interface ReceiptVerificationCheck {
  readonly ok: boolean;
  readonly valid: boolean;
  readonly code: ReceiptVerificationCode;
  readonly reason: string | null;
  readonly receiptId: string | null;
  readonly issuedAt: string | null;
  readonly coreSha256: string | null;
  readonly keyId: string | null;
  readonly signerPinned: boolean;
  readonly trustMode: ReceiptTrustMode;
  readonly elapsedMs: number;
}

export interface SignReceiptKeyInput {
  readonly publicKeyPem: string;
  readonly privateKeyPemOrDerBase64: string | Uint8Array;
  readonly keyId?: string;
}

export interface OwnedBundleInput {
  readonly sourceText: string;
  readonly contractText: string;
  readonly wasmBytes: Uint8Array;
  readonly receipt: OwnedIntelligenceReceipt;
  readonly expectedPublicKeyPem?: string | null;
  readonly expectedKeyId?: string | null;
  readonly trustedPublicKeys?: readonly string[] | null;
  readonly now?: Date | string | number;
}

export interface VerificationFailure {
  readonly ok: false;
  readonly code: VerificationErrorCode;
  readonly reason: string;
  readonly elapsedMs: number;
}

export interface ParsedRestrictedSource {
  readonly fnName: string;
  readonly params: readonly string[];
  readonly expression: string;
}

export interface VerificationSuccess {
  readonly ok: true;
  readonly schema: typeof EXECUTION_RECEIPT_SCHEMA;
  readonly receiptId: string;
  readonly capabilityId: string;
  readonly coreSha256: string;
  readonly keyId: string;
  readonly signerPinned: boolean;
  readonly trustMode: ReceiptTrustMode;
  readonly fnName: string;
  readonly params: readonly string[];
  readonly digests: ArtifactDigests;
  readonly domain: Readonly<Record<string, IntegerDomainRange>>;
  readonly parsedSource: ParsedRestrictedSource;
  readonly parsedContract: OwnedIntelligenceContract;
  readonly tokensUsed: 0;
  readonly elapsedMs: number;
}

export type VerificationResult = VerificationSuccess | VerificationFailure;

export interface ExecutionSuccess {
  readonly ok: true;
  readonly fnName: string;
  readonly args: readonly number[];
  readonly value: number;
  readonly sourceParityValue: number;
  readonly receiptId: string;
  readonly capabilityId: string;
  readonly coreSha256: string;
  readonly tokensUsed: 0;
  readonly elapsedMs: number;
}

export type ExecutionResult = ExecutionSuccess | VerificationFailure;
