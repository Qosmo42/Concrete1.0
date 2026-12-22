// PULSE1 <vaultId> OK <counter> <code>
// PULSE1 <vaultId> CANCEL <counter> <code> <phrase>
const OK = /^PULSE1 ([0-9a-f]{16}) OK ([1-9]\d{0,8}) ([0-9a-f]{16})$/;
const CANCEL = /^PULSE1 ([0-9a-f]{16}) CANCEL ([1-9]\d{0,8}) ([0-9a-f]{16}) (\S[\s\S]*)$/;

// Returns null for anything that is not a well-formed Pulse memo.
export function parseMemo(memo) {
  if (typeof memo !== 'string' || Buffer.byteLength(memo) > 512) return null;
  const text = memo.trim();
  const ok = OK.exec(text);
  if (ok) return { vaultId: ok[1], action: 'OK', counter: Number(ok[2]), code: ok[3] };
  const c = CANCEL.exec(text);
  if (c) return { vaultId: c[1], action: 'CANCEL', counter: Number(c[2]), code: c[3], phrase: c[4] };
  return null;
}
