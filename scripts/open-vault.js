// Plays the recipient: proves it has half A, gets ciphertext and B, opens the letter.
// Usage: node scripts/open-vault.js <name> [--wrong-card]
import { readFileSync } from 'node:fs';
import { openLetter, ownerAuth, randomHex, recipientAuth } from '../public/crypto.js';

const [name = 'demo', flag] = process.argv.slice(2);
const base = process.env.BASE ?? 'http://localhost:3000';
const card = JSON.parse(readFileSync(`data/${name}.json`, 'utf8'));
const post = async (path, auth) => {
  const res = await fetch(`${base}/api/vaults/${card.vaultId}/${path}`, { method: 'POST', body: JSON.stringify({ auth }) });
  return { status: res.status, body: await res.json() };
};
const owner = (await post('owner', await ownerAuth(card.ownerSecret))).body;
console.log('owner page:', owner.state, '| deadline', owner.deadline && new Date(owner.deadline).toISOString(), '| check-ins', owner.beats?.length);
const halfA = flag === '--wrong-card' ? randomHex(32) : card.halfA;
const r = await post('open', await recipientAuth(halfA));
if (r.status !== 200) console.log('refused:', r.status, r.body.error);
else console.log('opened letter:', await openLetter({ ...r.body, halfA }));
