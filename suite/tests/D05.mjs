import { test, eq, ok, run } from "./dtest.mjs";
function ctl() {
  const calls = [];
  const fetchJson = (url) => new Promise((resolve, reject) => calls.push({ url, resolve, reject }));
  return { calls, fetchJson };
}
const flush = () => new Promise(r => setTimeout(r, 0));
test("encodes query", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); const p = s.search("a&b c"); await flush(); eq(c.calls[0].url, "/api/search?q=" + encodeURIComponent("a&b c")); c.calls[0].resolve(["x"]); eq(await p, ["x"]); eq(s.getResults(), ["x"]); });
test("trims query before encoding", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); s.search("  brake "); await flush(); eq(c.calls[0].url, "/api/search?q=brake"); });
test("stale response cannot overwrite newer", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); const p1 = s.search("a"); const p2 = s.search("ab"); await flush(); c.calls[1].resolve(["new"]); eq(await p2, ["new"]); c.calls[0].resolve(["old"]); eq(await p1, null); eq(s.getResults(), ["new"]); });
test("empty query clears without fetching", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); const p1 = s.search("a"); await flush(); c.calls[0].resolve(["r"]); await p1; eq(await s.search("   "), []); eq(c.calls.length, 1); eq(s.getResults(), []); });
test("empty query also invalidates in-flight request", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); const p1 = s.search("a"); s.search(""); await flush(); c.calls[0].resolve(["late"]); eq(await p1, null); eq(s.getResults(), []); });
test("errors: resolves null, keeps previous results", async m => { const c = ctl(); const s = m.makeSearch(c.fetchJson); const p1 = s.search("a"); await flush(); c.calls[0].resolve(["keep"]); await p1; const p2 = s.search("b"); await flush(); c.calls[1].reject(new Error("500")); eq(await p2, null); eq(s.getResults(), ["keep"]); });
test("initial results empty", async m => { eq(m.makeSearch(ctl().fetchJson).getResults(), []); });
await run("./solution.ts");
