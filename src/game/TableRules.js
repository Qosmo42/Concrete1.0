// Both games use one price list and the same real-time decision clock.
// Only the server may authorize a paid match or grant a pass.
export const TABLE_TURN_MS = 10_000;
export const TABLE_STAKES = Object.freeze([0, 10, 50, 100, 500]);
export const MATCH_VERSION = 2;
export const PASS_PRICE = 30;
export const PASS_MS = 3_600_000;

export function validStake(amount, friends = false) {
  return (
    TABLE_STAKES.includes(amount) ||
    (friends && Number.isSafeInteger(amount) && amount >= 10 && amount <= TABLE_STAKES.at(-1))
  );
}

export function diceFloor(totalDice, face, zhai) {
  if (
    ![10, 15, 20].includes(totalDice) ||
    !Number.isInteger(face) ||
    face < 1 ||
    face > 6 ||
    typeof zhai !== 'boolean' ||
    (face === 1 && !zhai)
  )
    return Infinity;
  const players = totalDice / 5;
  return players + (face === 1 ? 0 : zhai ? 1 : 2);
}

// The floor for this table still applies after a conversion. Return a value
// above totalDice if there is no legal call, never clamp it back into range.
export function getMinValidDiceCount(prevBid, totalDice = 20, face = 2, zhai = false) {
  const floor = diceFloor(totalDice, face, zhai);
  if (!prevBid) return floor;
  const { count, face: previous } = prevBid;
  if (zhai !== prevBid.zhai) return Math.max(floor, zhai ? Math.floor(count / 2) + 1 : count * 2);
  return Math.max(floor, count + (face > previous ? 0 : 1));
}

export function isValidDiceBid(prev, bid, totalDice = 20) {
  return Boolean(
    bid &&
    Number.isInteger(bid.count) &&
    bid.count <= totalDice &&
    bid.count >= getMinValidDiceCount(prev, totalDice, bid.face ?? 0, bid.zhai ?? null)
  );
}

export function diceBidHint(prev, totalDice) {
  const n = totalDice / 5;
  const start = `${n} 个 1 起 · ${n + 1} 个斋起 · ${n + 2} 个飞起`;
  if (!prev) return start;
  const switchMin = getMinValidDiceCount(prev, totalDice, 2, !prev.zhai);
  const more = prev.count < totalDice ? '或加量' : '';
  if (prev.face === 6 && !more && switchMin > totalDice) return '已到上限，可以开盅';
  const same = prev.face < 6 ? '同量加点' + more : more ? '同点加量' : '';
  const convert =
    switchMin <= totalDice
      ? prev.zhai
        ? `转飞 ≥ ${switchMin} 个`
        : `转斋 ≥ ${switchMin} 个` +
          (switchMin > getMinValidDiceCount(prev, totalDice, 1, true) ? `，1 点 ≥ ${switchMin - 1} 个` : '')
      : '';
  return [same, convert].filter(Boolean).join(' · ');
}

// At most 20 × 11 calls. Order of taps is unrestricted. A partial choice
// never manufactures a hidden value when only one legal option remains.
export function legalDiceBids(prev, totalDice) {
  const bids = [];
  for (let count = totalDice / 5; count <= totalDice; count++) {
    for (let face = 1; face <= 6; face++) {
      for (const zhai of [true, false]) {
        const candidate = { count, face, zhai };
        if (isValidDiceBid(prev, candidate, totalDice)) bids.push(candidate);
      }
    }
  }
  return bids;
}
