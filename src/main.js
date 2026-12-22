import { mkdirSync, readFileSync } from 'node:fs';
import { aiStatus, probeAi } from './ai.js';
import { createLoop } from './loop.js';
import { createApp } from './server.js';
import { openStore } from './store.js';
import { assertTestnet, blockTime, listPayments, nextAddress, openWallet, publicSize } from './wallet.js';

assertTestnet();
mkdirSync('data', { recursive: true });
const store = openStore('data/vaults.json');
const loop = createLoop({
  store,
  open: openWallet,
  payments: async (opened) => (await listPayments(opened)).map((p) => ({ ...p, value: Number(p.value), paidAt: p.blockTime * 1000 })),
  tipTime: (opened, height) => blockTime(opened.light, height),
  sizeOf: (opened, txid) => publicSize(opened.light, txid),
  aiUp: () => aiStatus.state === 'available',
});

const deps = {
  store,
  chain: () => loop.state.chain,
  issueAddress: async () => {
    if (!loop.state.opened) throw Object.assign(new Error('The wallet is starting. Try again in a minute'), { status: 503 });
    return nextAddress(loop.state.opened);
  },
};
const port = Number(process.env.PORT ?? 3000);
createApp(deps).listen(port, '127.0.0.1', () => console.log(`Pulse (testnet) on http://localhost:${port}`));
// Optional, off by default: lets a phone on the same Wi-Fi open the pages.
// HTTPS is required because browsers disable WebCrypto on plain http outside localhost.
if (process.env.PHONE === '1') {
  const tls = { key: readFileSync('data/phone-key.pem'), cert: readFileSync('data/phone-cert.pem') };
  createApp({ ...deps, tls }).listen(3443, '0.0.0.0', () => console.log('Phone access on port 3443 (this network only)'));
}

const probe = () => probeAi().catch(() => {});
probe();
setInterval(probe, 2 * 60_000);

for (;;) {
  await loop.pass();
  await new Promise((r) => setTimeout(r, 3000));
}
