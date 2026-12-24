"""D. Software: find and fix the bug (graded by tests that each target a bug)."""
from suite.c_code import code_item

CAT = "D. Software: find the bug"
ITEMS = []


def add(*a):
    code_item(ITEMS, CAT, *a)


add("D01", "Async loop that never waits (JavaScript)", "js", ["updateAll"], """
This JavaScript sometimes reports 0 updates, overwhelms the vendor with parallel requests, and saves prices that did not really change:

```js
export async function updateAll(listings, { fetchPage, parsePrice, savePrice }) {
  let updated = 0;
  listings.forEach(async (l) => {
    const html = await fetchPage(l.url);
    const price = parsePrice(html);
    if (price != l.lastPriceCents / 100) {
      await savePrice(l.id, price);
      updated++;
    }
  });
  return updated;
}
```

Fix it. Required behaviour of the corrected `updateAll(listings, { fetchPage, parsePrice, savePrice })`:
- Each listing is { id, url, lastPriceCents }. parsePrice returns a price in dollars, or null/NaN/Infinity when parsing fails.
- At most 2 listings are in progress at any moment, and 2 are used when there is enough work.
- Skip prices that are not finite numbers.
- Convert to integer cents with Math.round(price × 100); save and count only when cents !== lastPriceCents; call savePrice(id, cents).
- If fetching or saving one listing throws, skip that listing and continue with the rest.
- Resolve with the number of saved updates only after all work (including saves) has finished.
""")

add("D02", "Quantity price breaks (Python)", "python", ["def unit_price"], """
This Python function crashes for qty = 1, gives the wrong break at exact quantities, and rounds money with floats:

```python
BREAKS = [(1, 0.00), (10, 0.05), (50, 0.10), (100, 0.15)]  # (minimum qty, discount)

def unit_price(list_price, qty):
    for min_qty, disc in BREAKS:
        if qty > min_qty:
            d = disc
    return round(list_price * (1 - d), 2)
```

Fix it. Required behaviour of unit_price(list_price, qty) -> decimal.Decimal:
- list_price is a string like "12.35" or a Decimal; compute with Decimal.
- The discount is that of the highest break whose minimum quantity is <= qty (so qty 10 gets 5 %, qty 9 gets 0 %).
- Return list_price × (1 - discount) quantized to 0.01 with ROUND_HALF_UP.
- Raise ValueError if qty < 1 or list_price < 0.
""")

add("D03", "Projectile update that skips and mutates (TypeScript)", "ts", ["updateProjectiles"], """
This TypeScript update step sometimes leaves grounded projectiles alive, corrupts the caller's data, and explodes after a long frame pause:

```ts
export type P = { id: string; x: number; y: number; vx: number; vy: number };
export function updateProjectiles(ps: P[], dt: number, groundY: number): P[] {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.vy -= 9.81 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY) ps.splice(i, 1);
  }
  return ps;
}
```

Fix it. Required behaviour:
- Clamp dt into [0, 0.05] (a negative or non-finite dt acts as 0).
- Keep the same integration order: vy -= 9.81 × dt first, then x += vx × dt and y += vy × dt using the new vy.
- Remove every projectile whose new y <= groundY; never skip elements.
- Do not mutate the input array or its objects; return a new array of new objects, in the original order.
""")

add("D04", "Timer rollover and counter overflow (C++)", "cpp", ["intervalDue", "hzFromCount"], """
This Arduino-style C++ misbehaves after millis() wraps at 2^32, drifts over time, and overflows on fast signals:

```cpp
#include <cstdint>
bool intervalDue(uint32_t now, uint32_t& start, uint32_t interval) {
  if (now > start + interval) { start = now; return true; }
  return false;
}
uint32_t hzFromCount(uint32_t count, uint32_t elapsedMs) {
  return count * 1000 / elapsedMs;
}
```

Fix both functions (header-only; mark them `inline`). Required behaviour:
- intervalDue: true when at least `interval` ms have elapsed, computed rollover-safe as (uint32_t)(now - start) >= interval. When due, advance start by exactly interval (start += interval) to prevent drift.
- hzFromCount: return 0 if elapsedMs == 0. Otherwise count × 1000 / elapsedMs computed in 64-bit, rounded half up to the nearest integer, saturated at 4294967295.
""")

add("D05", "Out-of-order search responses (TypeScript)", "ts", ["makeSearch"], """
In this TypeScript search helper, a slow response for an old query can overwrite newer results; special characters break the URL; an empty box still searches; and a failed request rejects:

```ts
export function makeSearch(fetchJson: (url: string) => Promise<string[]>) {
  let results: string[] = [];
  return {
    async search(q: string) {
      const r = await fetchJson(`/api/search?q=${q}`);
      results = r;
      return results;
    },
    getResults() { return results; },
  };
}
```

Fix it. Required behaviour:
- Trim the query. If it is empty: set results to [], do not call fetchJson, resolve with [].
- Otherwise call fetchJson("/api/search?q=" + encodeURIComponent(trimmedQuery)).
- Only the most recent search() call (including an empty-query call) may change results. A call that has been superseded resolves to null and changes nothing.
- If fetchJson rejects, leave results unchanged and resolve to null (never reject).
- When a response is applied, resolve with the new results array.
""")

add("D06", "Writer GP% averaging bug (Python)", "python", ["def writer_gp_pct"], """
This Python function reports the wrong GP% for a service writer and crashes on some inputs:

```python
def writer_gp_pct(lines):
    pcts = [(l["retail"] - l["cost"]) / l["retail"] * 100 for l in lines]
    return round(sum(pcts) / len(pcts), 2)
```

Each line is {"cost": float, "retail": float (unit price), "qty": int}. Fix it so it returns the revenue-weighted GP%:
  sum((retail - cost) × qty) / sum(retail × qty) × 100, rounded with round(x, 2)
- Exclude lines with retail <= 0 or qty <= 0.
- Return None if no lines remain.
- Negative GP is allowed.
""")
