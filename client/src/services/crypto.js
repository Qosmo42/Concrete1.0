/**
 * Real Client-Side End-to-End Encryption Engine (Web Crypto API)
 * - ECDH P-256 identity keypair for peer key verification
 * - PBKDF2-SHA256 -> AES-256-GCM room key derivation from room passphrase
 * - Authenticated AES-GCM encryption for text messages, JSON whiteboard strokes, and binary files
 */

const ROOM_SALT_PREFIX = 'huddleup-e2ee-v1:';

function toBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < arr.length; i += chunkSize) {
    binary += String.fromCharCode(...arr.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWebCryptoAvailable() {
  return Boolean(globalThis.crypto && globalThis.crypto.subtle);
}

/**
 * Generates or loads a persistent ECDH P-256 identity keypair for this browser user.
 */
export async function ensureIdentityKeypair() {
  if (!isWebCryptoAvailable()) {
    return { publicJwkString: 'webcrypto-unavailable', fingerprint: 'UNAVAILABLE' };
  }
  const stored = localStorage.getItem('huddleup_ecdh_jwk');
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      const fingerprint = await computeFingerprint(JSON.stringify(parsed.pub));
      return { publicJwkString: JSON.stringify(parsed.pub), fingerprint };
    } catch {
      // Regenerate below
    }
  }

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  localStorage.setItem('huddleup_ecdh_jwk', JSON.stringify({ pub, priv }));
  const publicJwkString = JSON.stringify(pub);
  const fingerprint = await computeFingerprint(publicJwkString);
  return { publicJwkString, fingerprint };
}

export async function computeFingerprint(input) {
  if (!isWebCryptoAvailable()) return 'LOCAL-DEV';
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(hash))
    .slice(0, 6)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  return hex;
}

/**
 * Derives a deterministic 256-bit AES-GCM CryptoKey for a given roomCode + passphrase.
 * Defaults to a shared workspace room secret if no custom passphrase is entered,
 * while letting users set a secret room passphrase for strict zero-knowledge E2EE.
 */
export async function deriveRoomKey(roomCode, passphrase = '') {
  const effectiveSecret = passphrase.trim() || `huddleup-workspace-default-${roomCode.toUpperCase()}`;
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(effectiveSecret),
    'PBKDF2',
    false,
    ['deriveKey', 'deriveBits']
  );

  const salt = enc.encode(`${ROOM_SALT_PREFIX}${roomCode.toUpperCase()}`);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const rawExport = await crypto.subtle.exportKey('raw', aesKey);
  const fingerprint = await computeFingerprint(rawExport);

  return {
    key: aesKey,
    fingerprint,
    isCustomPassphrase: Boolean(passphrase.trim()),
  };
}

export async function encryptText(aesKey, plaintext) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  return {
    ciphertext: toBase64(cipherBuf),
    iv: toBase64(iv),
  };
}

export async function decryptText(aesKey, ciphertextB64, ivB64) {
  const iv = fromBase64(ivB64);
  const cipherBytes = fromBase64(ciphertextB64);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBytes);
  return new TextDecoder().decode(plainBuf);
}

export async function encryptJSON(aesKey, obj) {
  return encryptText(aesKey, JSON.stringify(obj));
}

export async function decryptJSON(aesKey, ciphertextB64, ivB64) {
  const raw = await decryptText(aesKey, ciphertextB64, ivB64);
  return JSON.parse(raw);
}

export async function encryptBuffer(aesKey, arrayBuffer) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, arrayBuffer);
  return {
    encryptedBlob: new Blob([cipherBuf], { type: 'application/octet-stream' }),
    iv: toBase64(iv),
  };
}

export async function decryptBuffer(aesKey, arrayBuffer, ivB64) {
  const iv = fromBase64(ivB64);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, arrayBuffer);
}
