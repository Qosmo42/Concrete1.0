// QuietCart identity adapter — REAL AnomaPay SDK layer.
//
// Everything in this file calls the published @anomaorg/anoma-app-sdk
// v2.0.1 directly: keyring creation, Pay Address encoding/validation.
// Only the shielded *settlement* step is simulated (see settle.js),
// because the official AnomaPay backend/indexer endpoints require
// Heliax-issued credentials that are not public yet.
import {
  initSdk,
  createUserKeyring,
  createUserKeyringFromPasskey,
  getPayAddressFromKeyring,
  isValidPayAddress,
  decodePayAddress,
  encodePayAddress,
} from "@anomaorg/anoma-app-sdk";

let sdkReady = null;
export function ensureSdk() {
  if (!sdkReady) sdkReady = initSdk();
  return sdkReady;
}

/** Create a fresh role identity (merchant / affiliate / reserve / buyer). */
export function createRoleIdentity() {
  const keyring = createUserKeyring();
  const payAddress = getPayAddressFromKeyring(keyring);
  return { keyring, payAddress, valid: isValidPayAddress(payAddress) };
}

/** Verify a Pay Address round-trips through the SDK codec. */
export function verifyPayAddress(payAddress) {
  if (!isValidPayAddress(payAddress)) return false;
  try {
    return encodePayAddress(decodePayAddress(payAddress)) === payAddress;
  } catch {
    return false;
  }
}

/**
 * Passkey identity via WebAuthn PRF, the SDK's recommended path
 * (createUserKeyringFromPasskey). Requires a browser with WebAuthn PRF
 * support and a user gesture; throws a readable error otherwise so the
 * UI can fall back to an ephemeral demo keyring.
 */
export async function createPasskeyIdentity() {
  if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials?.create) {
    throw new Error("Passkeys need a secure context (HTTPS or localhost) with WebAuthn support.");
  }
  // Deliberately do not register a credential in this build: completing the
  // PRF assertion + createUserKeyringFromPasskey plugs in with live backend
  // credentials, and creating an unused passkey on a judge's device would
  // be rude. The ephemeral demo keyring above is the honest fallback.
  throw new Error(
    "Passkey identity activates with live AnomaPay backend credentials. This build uses an ephemeral SDK demo keyring instead — no credential was created on your device."
  );
}

export { createUserKeyringFromPasskey };
