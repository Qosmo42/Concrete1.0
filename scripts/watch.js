// Prints every received payment. For test payments only: it shows memos.
// Usage: npm run watch            keep watching
//        npm run watch -- --once  one sync, then exit
import { listPayments, openWallet } from '../src/wallet.js';

const once = process.argv.includes('--once');
const at = () => new Date().toISOString();
const opened = await openWallet();
const seen = new Set();
let lastHeight = 0;
for (;;) {
  try {
    const status = await opened.wallet.sync();
    const height = status.target?.height;
    if (height !== lastHeight) console.log(at(), 'synced height', height, 'targetReached', status.targetReached);
    lastHeight = height;
    for (const p of await listPayments(opened)) {
      const id = `${p.txid}:${p.pool}:${p.outputIndex}`;
      if (seen.has(id)) continue;
      seen.add(id);
      console.log(at(), 'PAYMENT', JSON.stringify({ ...p, value: String(p.value) }));
    }
  } catch (error) {
    console.log(at(), 'sync error', error.code ?? error.name, error.detail ?? '');
    if (once) process.exitCode = 1;
  }
  if (once) break;
  await new Promise((r) => setTimeout(r, 5000));
}
await opened.close();
process.exit();
