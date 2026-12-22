// One server pass: sync the wallet, read payments, move the vaults.
// Any failure pauses everything: vaults stay closed and nothing is deleted.
import { addPublicSizes, processPass } from './engine.js';

export const REOPEN_AFTER = 5; // consecutive failures before the wallet is rebuilt from the seed

// deps: { store, open(), payments(opened), tipTime(opened, height), sizeOf(opened, txid), aiUp(), now, classify, log }
export function createLoop(deps) {
  const { store, open, payments, tipTime, sizeOf, aiUp, now, classify, log = console.error } = deps;
  const state = { opened: null, failures: 0, chain: { ok: false, tipTime: 0, height: null } };
  async function pass() {
    try {
      state.opened ??= await open();
      const status = await state.opened.wallet.sync();
      const height = status.target?.height;
      if (!status.targetReached) throw new Error('not synced');
      const time = height === state.chain.height ? state.chain.tipTime : await tipTime(state.opened, height);
      const list = await payments(state.opened);
      state.chain = { ok: true, height, tipTime: time };
      await processPass(store, { payments: list, sync: state.chain, aiUp: aiUp(), ...(now ? { now } : {}), ...(classify ? { classify } : {}) });
      await addPublicSizes(store, (txid) => sizeOf(state.opened, txid));
      state.failures = 0;
    } catch (error) {
      state.chain = { ...state.chain, ok: false };
      state.failures += 1;
      log('sync paused, vaults stay closed:', error.code ?? error.name); // never the message: it could hold data
      if (state.failures >= REOPEN_AFTER) {
        const old = state.opened;
        state.opened = null;
        state.failures = 0;
        await old?.close().catch(() => {});
      }
    }
  }
  return { state, pass };
}
