// A second testnet wallet that plays the owner, for real check-ins without a phone wallet.
// Its seed is separate (OWNER_SEED in .env) and is never printed.
//   node --env-file=.env scripts/owner-wallet.js init             create it once
//   node --env-file=.env scripts/owner-wallet.js balance          both wallets, after a full rescan
//   node --env-file=.env scripts/owner-wallet.js fund             program wallet -> owner wallet, 0.005 TAZ
//   node --env-file=.env scripts/owner-wallet.js checkin <name>   owner wallet -> vault in data/<name>.json, 0.001 TAZ
// CANCEL_PHRASE='...' node --env-file=.env scripts/owner-wallet.js cancel <name>   exact cancel phrase only, deletes the letter
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { buildMemo, ownerAuth } from '../public/crypto.js';
import { nextAddress, openLight, openWallet } from '../src/wallet.js';

const FILE = 'data/owner-wallet.json';
const MAX_FEE = 50_000n; // real fees were 10 000 zatoshi
const [command, name] = process.argv.slice(2);
const at = () => new Date().toISOString();

// Waits until the money can be spent, sends one shielded payment and prints only its txid.
async function pay(opened, { to, zat, memo }) {
  const { light, wallet, signer, accountId } = opened;
  for (let i = 0; ; i++) {
    await wallet.sync();
    const b = (await wallet.getBalance({ accountId })).amounts?.ironwood;
    if (b && b.spendable >= zat + MAX_FEE) break;
    if (i % 6 === 0) console.log(at(), `waiting for funds: total ${b?.total ?? 0n}, spendable ${b?.spendable ?? 0n} zatoshi`);
    if (i > 180) throw new Error('No spendable funds after 15 minutes');
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(at(), 'sending');
  const pending = await wallet.send({ signer, accountId, to, amount: zat, maxFee: MAX_FEE, ...(memo ? { memo: { text: memo } } : {}) });
  const state = await pending.snapshot();
  console.log(at(), 'sent', state.phase, state.steps.map((s) => s.txid).join(' '));
  // Ask the light server directly: pending.wait() did not see the block without extra syncs.
  for (const { txid } of state.steps) {
    for (let i = 0; ; i++) {
      const seen = (await light.getTransaction({ txid }).catch(() => null))?.observation;
      if (seen?.state === 'mined') { console.log(at(), 'mined', txid, 'in block', seen.inclusion.height); break; }
      if (i > 200) throw new Error('Not mined after 10 minutes');
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

if (command === 'init') {
  if (process.env.OWNER_SEED || existsSync(FILE)) throw new Error('An owner wallet already exists. Nothing was changed.');
  const light = await openLight();
  const birthdayHeight = (await light.getTip()).height;
  const seed = generateMnemonic(wordlist, 256);
  const opened = await openWallet({ seed, birthdayHeight });
  const address = await nextAddress(opened);
  appendFileSync('.env', `\nOWNER_SEED="${seed}"\n`, { mode: 0o600 });
  writeFileSync(FILE, JSON.stringify({ birthdayHeight, address }, null, 2));
  await opened.close();
  console.log('owner wallet created:', address);
} else if (command === 'balance') {
  const owner = { seed: process.env.OWNER_SEED, birthdayHeight: JSON.parse(readFileSync(FILE, 'utf8')).birthdayHeight };
  await Promise.all([['program', {}], ['owner', owner]].map(async ([label, options]) => {
    const opened = await openWallet(options);
    const { target, targetReached } = await opened.wallet.sync();
    const b = (await opened.wallet.getBalance({ accountId: opened.accountId })).amounts?.ironwood;
    console.log(label, `synced to ${target?.height}, complete: ${targetReached}, total ${Number(b?.total ?? 0n) / 1e8} TAZ, spendable ${Number(b?.spendable ?? 0n) / 1e8} TAZ`);
    await opened.close();
  }));
} else if (command === 'fund') {
  const opened = await openWallet();
  await pay(opened, { to: JSON.parse(readFileSync(FILE, 'utf8')).address, zat: 500_000n });
  await opened.close();
} else if (command === 'checkin' || command === 'cancel') {
  const phrase = process.env.CANCEL_PHRASE;
  if (command === 'cancel' && !phrase) throw new Error('CANCEL_PHRASE is missing.');
  if (!process.env.OWNER_SEED) throw new Error('OWNER_SEED is missing. Run init first.');
  const v = JSON.parse(readFileSync(`data/${name}.json`, 'utf8'));
  const res = await fetch(`http://localhost:${process.env.PORT ?? 3000}/api/vaults/${v.vaultId}/owner`, { method: 'POST', body: JSON.stringify({ auth: await ownerAuth(v.ownerSecret) }) });
  const view = await res.json();
  const memo = await buildMemo({ ownerSecret: v.ownerSecret, vaultId: v.vaultId, action: command === 'cancel' ? 'CANCEL' : 'OK', counter: view.nextCounter, phrase });
  const opened = await openWallet({ seed: process.env.OWNER_SEED, birthdayHeight: JSON.parse(readFileSync(FILE, 'utf8')).birthdayHeight });
  await pay(opened, { to: view.address, zat: BigInt(view.priceZat), memo });
  await opened.close();
} else throw new Error('Use: init, balance, fund, checkin <name> or cancel <name>');
process.exit(0);
