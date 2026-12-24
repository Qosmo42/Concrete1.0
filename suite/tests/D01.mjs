import { test, eq, ok, run } from "./dtest.mjs";
const tick = (ms) => new Promise(r => setTimeout(r, ms));
function deps(prices, opts = {}) {
  let active = 0, max = 0; const saved = [];
  return {
    saved, get max() { return max; },
    fetchPage: async (url) => { active++; max = Math.max(max, active); await tick(opts.delay ? opts.delay(url) : 5); active--; if (opts.fail && opts.fail.includes(url)) throw new Error("http 500"); return url; },
    parsePrice: (html) => prices[html],
    savePrice: async (id, cents) => { await tick(1); saved.push([id, cents]); },
  };
}
const L = (n) => Array.from({ length: n }, (_, i) => ({ id: "L" + i, url: "u" + i, lastPriceCents: 1000 }));
test("awaits all work and returns count", async m => { const d = deps({ u0: 11.0, u1: 12.5, u2: 10.0 }); const n = await m.updateAll(L(3), d); eq(n, 2); eq(d.saved.length, 2); });
test("saves integer cents", async m => { const d = deps({ u0: 19.99 }); await m.updateAll(L(1), d); eq(d.saved, [["L0", 1999]]); });
test("float noise is not a change", async m => { const d = deps({ u0: 0.1 + 0.2 }); const l = [{ id: "a", url: "u0", lastPriceCents: 30 }]; eq(await m.updateAll(l, d), 0); });
test("concurrency never exceeds 2", async m => { const d = deps(Object.fromEntries(L(8).map((x, i) => [x.url, 20 + i]))); await m.updateAll(L(8), d); ok(d.max <= 2, "max concurrency " + d.max); ok(d.max === 2, "should use 2 workers, saw " + d.max); });
test("skips null / non-finite prices", async m => { const d = deps({ u0: null, u1: NaN, u2: Infinity, u3: 5 }); eq(await m.updateAll(L(4), d), 1); eq(d.saved, [["L3", 500]]); });
test("one failing fetch does not abort the others", async m => { const d = deps({ u0: 20, u2: 30 }, { fail: ["u1"] }); eq(await m.updateAll(L(3), d), 2); });
test("empty list", async m => { eq(await m.updateAll([], deps({})), 0); });
test("all saves complete before resolve", async m => { const d = deps({ u0: 20, u1: 30, u2: 40 }, { delay: (u) => (u === "u0" ? 30 : 2) }); const n = await m.updateAll(L(3), d); eq(d.saved.length, n); eq(n, 3); });
await run("./solution.mjs");
