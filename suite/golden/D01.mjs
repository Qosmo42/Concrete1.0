export async function updateAll(listings, { fetchPage, parsePrice, savePrice }) {
  let updated = 0, next = 0;
  async function worker() {
    while (next < listings.length) {
      const l = listings[next++];
      try {
        const price = parsePrice(await fetchPage(l.url));
        if (typeof price !== "number" || !Number.isFinite(price)) continue;
        const cents = Math.round(price * 100);
        if (cents !== l.lastPriceCents) { await savePrice(l.id, cents); updated++; }
      } catch { /* one failure must not abort the batch */ }
    }
  }
  await Promise.all([worker(), worker()]);
  return updated;
}
