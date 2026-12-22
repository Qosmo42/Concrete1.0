// Shared by the browser and Node (WebCrypto only).
// Letter key K = A XOR B. A goes to the recipient's card, B to the server.
const te = new TextEncoder();
const td = new TextDecoder();

export const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));
export const toHex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
export function fromHex(hex) {
  if (typeof hex !== 'string' || hex.length % 2 || !/^[0-9a-f]*$/.test(hex)) throw new Error('Invalid hex');
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
}
export function toBase64(u8) {
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s);
}
export const fromBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export function xor(a, b) {
  if (a.length !== 32 || b.length !== 32) throw new Error('Key halves must be 32 bytes');
  return a.map((v, i) => v ^ b[i]);
}

const aesKey = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);

// Returns { ciphertext, halfA, halfB }. Only ciphertext and halfB may be sent to the server.
export async function sealLetter(text) {
  const k = crypto.getRandomValues(new Uint8Array(32));
  const a = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(k, 'encrypt'), te.encode(text)));
  const packed = new Uint8Array(12 + ct.length);
  packed.set(iv);
  packed.set(ct, 12);
  const halfB = toHex(xor(k, a));
  k.fill(0);
  return { ciphertext: toBase64(packed), halfA: toHex(a), halfB };
}

// Throws if a half is wrong or the ciphertext was changed (AES-GCM authentication).
export async function openLetter({ ciphertext, halfA, halfB }) {
  const packed = fromBase64(ciphertext);
  const k = xor(fromHex(halfA), fromHex(halfB));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: packed.slice(0, 12) }, await aesKey(k, 'decrypt'), packed.slice(12));
  return td.decode(plain);
}

async function labelledHash(label, hex) {
  const l = te.encode(label);
  const v = fromHex(hex);
  const all = new Uint8Array(l.length + v.length);
  all.set(l);
  all.set(v, l.length);
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', all)));
}
// Proves the recipient has A without sending A.
export const recipientAuth = (halfA) => labelledHash('pulse-auth', halfA);
export const ownerAuth = (ownerSecret) => labelledHash('pulse-owner', ownerSecret);

// One-time code: bound to the vault, the action and the counter. 64 bits.
export async function checkInCode({ ownerSecret, vaultId, action, counter }) {
  const key = await crypto.subtle.importKey('raw', fromHex(ownerSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, te.encode(`${vaultId}|${action}|${counter}`)));
  return toHex(mac.slice(0, 8));
}

export const MAX_MEMO_BYTES = 512;
export async function buildMemo({ ownerSecret, vaultId, action, counter, phrase }) {
  const code = await checkInCode({ ownerSecret, vaultId, action, counter });
  const memo = `PULSE1 ${vaultId} ${action} ${counter} ${code}${action === 'CANCEL' ? ' ' + phrase : ''}`;
  if (te.encode(memo).length > MAX_MEMO_BYTES) throw new Error('Memo is longer than 512 bytes');
  return memo;
}
