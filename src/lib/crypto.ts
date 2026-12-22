/**
 * Шифрование данных на устройстве: PBKDF2-SHA-256 + AES-256-GCM.
 * Ключ шифрования (DEK) случайный и хранится только в зашифрованном виде (wrapKey),
 * ключ обёртки (KEK) выводится из PIN-кода и никогда не сохраняется.
 */

export const PIN_ITERATIONS = 600_000;
export const PBKDF2_MIN_ITERATIONS = 10_000;
export const PBKDF2_MAX_ITERATIONS = 2_000_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const KEY_BITS = 256;

const DEK_AAD = 'kartochki:dek:v1';
const VAULT_AAD = 'kartochki:vault:v1';

export interface EncryptedBlob {
  iv: string;
  data: string;
}

export function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function b64ToBytes(text: string): Uint8Array | null {
  if (typeof text !== 'string' || !text) return null;
  try {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const c = globalThis.crypto;
  if (!c?.getRandomValues) throw new Error('Браузер не поддерживает криптографию. Откройте приложение по HTTPS.');
  c.getRandomValues(bytes);
  return bytes;
}

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) {
    throw new Error('Браузер не поддерживает шифрование. Откройте приложение по HTTPS.');
  }
  return c.subtle;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function isIterationsValid(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= PBKDF2_MIN_ITERATIONS &&
    value <= PBKDF2_MAX_ITERATIONS
  );
}

/** KEK из PIN-кода. Используется только для обёртки/развёртки DEK. */
export async function deriveKek(pin: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const s = subtle();
  const material = await s.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return s.deriveKey(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: KEY_BITS },
    false,
    ['wrapKey', 'unwrapKey']
  );
}

export async function generateDek(extractable = true): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: KEY_BITS }, extractable, ['encrypt', 'decrypt']);
}

export async function wrapDek(dek: CryptoKey, kek: CryptoKey): Promise<EncryptedBlob> {
  const iv = randomBytes(IV_BYTES);
  const wrapped = await subtle().wrapKey('raw', dek, kek, {
    name: 'AES-GCM',
    iv: toArrayBuffer(iv),
    additionalData: new TextEncoder().encode(DEK_AAD)
  });
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(wrapped)) };
}

/** Возвращает null при неверном PIN-коде (ошибка проверки тега GCM). */
export async function unwrapDek(blob: EncryptedBlob, kek: CryptoKey): Promise<CryptoKey | null> {
  const iv = b64ToBytes(blob.iv);
  const data = b64ToBytes(blob.data);
  if (!iv || !data) return null;
  try {
    return await subtle().unwrapKey(
      'raw',
      toArrayBuffer(data),
      kek,
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: new TextEncoder().encode(DEK_AAD)
      },
      { name: 'AES-GCM', length: KEY_BITS },
      true,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

export async function encryptJson(
  dek: CryptoKey,
  value: unknown,
  aad = VAULT_AAD
): Promise<EncryptedBlob> {
  const iv = randomBytes(IV_BYTES);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const cipher = await subtle().encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: new TextEncoder().encode(aad)
    },
    dek,
    plain
  );
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
}

export async function decryptJson<T>(dek: CryptoKey, blob: EncryptedBlob, aad = VAULT_AAD): Promise<T> {
  const iv = b64ToBytes(blob.iv);
  const data = b64ToBytes(blob.data);
  if (!iv || !data) throw new Error('Повреждённый формат зашифрованных данных.');
  const plain = await subtle().decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: new TextEncoder().encode(aad)
    },
    dek,
    toArrayBuffer(data)
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

/** PBKDF2-хеш старого формата PIN (v1), только для миграции существующих данных. */
export async function deriveLegacyHash(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const s = subtle();
  const material = await s.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await s.deriveBits(
    { name: 'PBKDF2', salt: toArrayBuffer(salt), iterations, hash: 'SHA-256' },
    material,
    256
  );
  return new Uint8Array(bits);
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export { VAULT_AAD };
