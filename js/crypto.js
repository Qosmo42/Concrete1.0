// PIN checking and encryption, using the browser's built-in Web Crypto.
// The PIN is never stored. A key is derived from it (PBKDF2-SHA256) and used to
// encrypt the records (AES-256-GCM) before they are saved in the browser.

export const ITERATIONS = 310000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function b64(bytes) {
  let s = "";
  const a = new Uint8Array(bytes);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}
export function randomB64(n = 16) { return b64(crypto.getRandomValues(new Uint8Array(n))); }

async function baseKey(pin) {
  return crypto.subtle.importKey("raw", enc.encode(String(pin)), "PBKDF2", false, ["deriveBits", "deriveKey"]);
}

// The value kept in config.js to check a PIN. Uses its own salt with a "check" label,
// so it can't be used as the encryption key.
export async function pinCheckValue(pin, saltB64, iterations = ITERATIONS) {
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations }, await baseKey("check:" + pin), 256);
  return b64(bits);
}

export async function verifyPin(pin, saltB64, checkB64) {
  const v = await pinCheckValue(pin, saltB64);
  if (v.length !== checkB64.length) return false;
  let diff = 0;
  for (let i = 0; i < v.length; i++) diff |= v.charCodeAt(i) ^ checkB64.charCodeAt(i);
  return diff === 0;
}

export async function deriveDataKey(pin, saltB64, iterations = ITERATIONS) {
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations },
    await baseKey("data:" + pin), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptJSON(obj, key, saltB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj)));
  return { format: "d365-access-control-encrypted", v: 1, kdf: "PBKDF2-SHA256", iterations: ITERATIONS,
    salt: saltB64, iv: b64(iv), data: b64(data) };
}

// Throws if the key is wrong or the data was changed.
export async function decryptJSON(blob, key) {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, key, unb64(blob.data));
  return JSON.parse(dec.decode(plain));
}
