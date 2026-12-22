// Testnet wallet on top of @zcashlabs/zcash.js.
// Storage is in memory because persistent Node wallets need Linux. After a restart
// the wallet is rebuilt from the seed plus the saved birthday height and rescans.
import { readFileSync } from 'node:fs';
import { accountIndex, createLightClient, createWalletClient, resolveBirthday } from '@zcashlabs/zcash.js';

export const ENDPOINT = 'https://testnet.zec.rocks:443';
export const WALLET_FILE = new URL('../data/wallet.json', import.meta.url);

export function assertTestnet(network = process.env.ZCASH_NETWORK ?? 'testnet') {
  if (network !== 'testnet') throw new Error('Pulse runs on Zcash testnet only. Refusing to start.');
}

export async function openLight() {
  assertTestnet();
  return createLightClient(ENDPOINT, { network: 'testnet' });
}

export async function openWallet({ seed = process.env.PULSE_SEED, birthdayHeight } = {}) {
  assertTestnet();
  if (!seed) throw new Error('PULSE_SEED is missing. Run: npm run init');
  birthdayHeight ??= JSON.parse(readFileSync(WALLET_FILE, 'utf8')).birthdayHeight;
  const light = await openLight();
  const wallet = await createWalletClient(ENDPOINT, { network: 'testnet', storage: { kind: 'memory' } });
  const mnemonic = new TextEncoder().encode(seed);
  try {
    const birthday = await resolveBirthday({ light, firstScanHeight: birthdayHeight });
    const { account, signer } = await wallet.accounts.import({ mnemonic, accountIndex: accountIndex(0), birthday });
    return {
      light, wallet, signer, accountId: account.id,
      async close() { await wallet.close(); await signer.dispose(); },
    };
  } catch (error) {
    await wallet.close();
    throw error;
  } finally {
    mnemonic.fill(0);
  }
}

// The single place that issues vault addresses (shielded receivers only).
export async function nextAddress({ wallet, accountId }) {
  const request = { format: 'unified', transparent: 'omit', sapling: 'omit', ironwood: 'require' };
  return (await wallet.addresses.next({ accountId, request })).address;
}

// Mined incoming payments, oldest first: one entry per received output.
export async function listPayments({ wallet, accountId }) {
  const entries = [];
  let cursor;
  do {
    const page = await wallet.getHistory({ accountId, limit: 200, ...(cursor ? { cursor } : {}) });
    entries.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  const payments = [];
  for (const e of entries) {
    if (e.minedHeight === null || e.totalReceived === 0n) continue;
    const tx = await wallet.getTransaction({ txid: e.txid });
    for (const o of tx?.outputs ?? []) {
      if (!o.receivingAccountIds.includes(accountId) || o.isChange) continue;
      payments.push({
        txid: e.txid, pool: o.pool, outputIndex: o.outputIndex, value: o.value, address: o.address,
        memo: o.memo.kind === 'text' ? o.memo.text : null,
        height: e.minedHeight, blockTime: e.blockTime,
      });
    }
  }
  return payments.sort((a, b) => a.height - b.height);
}

// Time of a block in ms. TreeState protobuf: 1 network, 2 height, 3 hash, 4 time (seconds).
export function treeStateTime(bytes) {
  let i = 0;
  const varint = () => {
    let n = 0, mul = 1, b;
    do { b = bytes[i++]; n += (b & 127) * mul; mul *= 128; } while (b & 128);
    return n;
  };
  while (i < bytes.length) {
    const tag = varint();
    if ((tag & 7) === 2) { const len = varint(); i += len; continue; }
    if ((tag & 7) !== 0) break;
    const value = varint();
    if (tag >> 3 === 4) return value * 1000;
  }
  throw new Error('Block time is missing');
}
// Size in bytes of the public transaction, as any node or explorer sees it.
export async function publicSize(light, txid) {
  return (await light.getTransaction({ txid }))?.raw.length ?? null;
}
export async function blockTime(light, height) {
  return treeStateTime((await light.getTreeState({ height })).encoded);
}
