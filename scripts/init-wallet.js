// Creates the testnet wallet once. The seed goes to .env and is never printed.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { generateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { WALLET_FILE, nextAddress, openLight, openWallet } from '../src/wallet.js';

if (process.env.PULSE_SEED || existsSync(WALLET_FILE)) {
  console.error('A wallet already exists. Nothing was changed.');
  process.exit(1);
}
const light = await openLight();
const birthdayHeight = (await light.getTip()).height;
const seed = generateMnemonic(wordlist, 256);
const opened = await openWallet({ seed, birthdayHeight });
const address = await nextAddress(opened);
appendFileSync('.env', `\nPULSE_SEED="${seed}"\n`, { mode: 0o600 });
mkdirSync('data', { recursive: true });
writeFileSync(WALLET_FILE, JSON.stringify({ birthdayHeight, address }, null, 2));
console.log(address);
await opened.close();
process.exit(0);
