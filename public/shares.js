// Optional 2-of-3 recipients. Half A is split with the audited package
// "shamir-secret-sharing"; split and combine are passed in, so Node and the browser share this file.
// A single card carries half A itself (64 hex). A share card carries "s" + 66 hex.
import { fromHex, toHex } from './crypto.js';

const SINGLE = /^[0-9a-f]{64}$/;
const SHARE = /^s[0-9a-f]{66}$/;

export const cardKind = (secret) => (SINGLE.test(secret) ? 'single' : SHARE.test(secret) ? 'share' : null);

export async function splitHalfA(halfA, split) {
  return (await split(fromHex(halfA), 3, 2)).map((s) => `s${toHex(s)}`);
}

// Reads a card link: { vaultId, secret }, or null if it is not one.
export function parseCardLink(link) {
  const m = /\/r\/([0-9a-f]{16})#(s?[0-9a-f]+)$/.exec(String(link).trim());
  return m && cardKind(m[2]) ? { vaultId: m[1], secret: m[2] } : null;
}

// Two cards of one vault give half A. A wrong combination cannot be detected here in general:
// the server then refuses it, because the proof made from the wrong half does not match.
export async function combineCards(a, b, combine) {
  if (a?.vaultId !== b?.vaultId) throw new Error('These cards belong to different letters.');
  if (cardKind(a.secret) !== 'share' || cardKind(b.secret) !== 'share') throw new Error('This link is not one of the three cards.');
  if (a.secret === b.secret) throw new Error('This is the same card. Use a different one.');
  return toHex(await combine([fromHex(a.secret.slice(1)), fromHex(b.secret.slice(1))]));
}
