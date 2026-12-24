/**
 * Browser-Profile Non-Extractable WebCrypto Identity (Phase 4B — Trusted Device V2).
 *
 * Security invariants:
 *   - Uses native W3C WebCrypto ECDSA P-256 (`extractable: false`) inside a Secure Context
 *     (`http://127.0.0.1:<port>` is a W3C Potentially Trustworthy Origin).
 *   - Stores the non-extractable `CryptoKey` handle in IndexedDB (`luna_sol_device_identity_v2`),
 *     NEVER in `localStorage`, `sessionStorage`, URLs, or non-HttpOnly cookies.
 *   - Raw private key bytes cannot be exported by JavaScript (`crypto.subtle.exportKey` rejects).
 *   - Accurate scope: proves possession of this enrolled Chrome profile's WebCrypto key (NOT
 *     physical human presence and NOT protection against arbitrary same-UID OS malware reading
 *     the Chrome profile directory on disk).
 */

const IDB_NAME = 'luna_sol_device_identity_v2';
const IDB_VERSION = 1;
const IDB_STORE = 'keys';
const PRIMARY_SLOT = 'primary';

export interface StoredBrowserKeyRecord {
  slot: string;
  browser_key_id: string;
  device_id: string;
  origin: string;
  created_at_iso: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

export interface GeneratedBrowserKeyMaterial {
  browserKeyId: string;
  publicKeySpkiB64: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

export function isWebCryptoIdentityAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext) &&
    Boolean(window.crypto?.subtle) &&
    typeof window.indexedDB !== 'undefined'
  );
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function generateBrowserKeyId(): string {
  const buf = new Uint8Array(16);
  window.crypto.getRandomValues(buf);
  const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  return `bkey_${hex}`;
}

function openIdentityDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'slot' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB device identity store.'));
  });
}

export async function generateNonExtractableBrowserKey(): Promise<GeneratedBrowserKeyMaterial> {
  if (!isWebCryptoIdentityAvailable()) {
    throw new Error('WEBCRYPTO_UNAVAILABLE: WebCrypto SubtleCrypto or IndexedDB is unavailable in this context.');
  }
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false, // non-extractable: JavaScript cannot export raw private key bytes
    ['sign', 'verify']
  );
  const spkiBuf = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
  return {
    browserKeyId: generateBrowserKeyId(),
    publicKeySpkiB64: bytesToBase64Url(new Uint8Array(spkiBuf)),
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
  };
}

export async function saveBrowserKeyRecord(record: StoredBrowserKeyRecord): Promise<void> {
  const db = await openIdentityDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({ ...record, slot: PRIMARY_SLOT });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save browser key record to IndexedDB.'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function loadBrowserKeyRecord(): Promise<StoredBrowserKeyRecord | null> {
  if (!isWebCryptoIdentityAvailable()) {
    return null;
  }
  const db = await openIdentityDb();
  try {
    return await new Promise<StoredBrowserKeyRecord | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(PRIMARY_SLOT);
      req.onsuccess = () => {
        const val = req.result as StoredBrowserKeyRecord | undefined;
        resolve(val && val.browser_key_id && val.privateKey ? val : null);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read browser key record.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteBrowserKeyRecord(expectedBrowserKeyId?: string): Promise<void> {
  if (!isWebCryptoIdentityAvailable()) {
    return;
  }
  const db = await openIdentityDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(PRIMARY_SLOT);
      getReq.onsuccess = () => {
        const cur = getReq.result as StoredBrowserKeyRecord | undefined;
        if (!cur) return;
        // Never remove another active enrollment's key if browser_key_id does not match
        if (expectedBrowserKeyId && cur.browser_key_id !== expectedBrowserKeyId) {
          return;
        }
        store.delete(PRIMARY_SLOT);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete browser key record.'));
    });
  } finally {
    db.close();
  }
}

export async function signBrowserTranscript(privateKey: CryptoKey, transcript: string): Promise<string> {
  const data = new TextEncoder().encode(transcript);
  const sigBuf = await window.crypto.subtle.sign(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    privateKey,
    data
  );
  return bytesToBase64Url(new Uint8Array(sigBuf));
}

export function buildBrowserEnrollTranscript(
  deviceId: string,
  browserKeyId: string,
  origin: string,
  enrollNonceB64: string
): string {
  return `luna-sol-browser-enroll-v2|${deviceId}|${browserKeyId}|${origin}|${enrollNonceB64}`;
}

export function buildBrowserHandoffTranscript(
  handoffId: string,
  deviceId: string,
  browserKeyId: string,
  origin: string,
  browserNonceB64: string
): string {
  return `luna-sol-browser-session-v2|${handoffId}|${deviceId}|${browserKeyId}|${origin}|${browserNonceB64}`;
}

export function buildStepUpTranscript(
  challengeId: string,
  action: string,
  targetId: string,
  origin: string,
  nonceB64: string
): string {
  return `luna-sol-step-up-v1|${challengeId}|${action}|${targetId}|${origin}|${nonceB64}`;
}

