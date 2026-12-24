import { test, eq, close, ok, throwsType, run } from "./dtest.mjs";
function ref(h, cx, cy, r) {
  return h.map((v, x) => {
    const dx = x - cx; if (Math.abs(dx) >= r) return v;
    const half = Math.sqrt(r * r - dx * dx), lo = Math.max(0, cy - half), hi = cy + half;
    return v - Math.max(0, Math.min(v, hi) - lo);
  });
}
function cmp(got, want) { ok(Array.isArray(got), "array"); eq(got.length, want.length, "length"); want.forEach((w, i) => close(got[i], w, 1e-9, `col ${i}`)); }
const base = [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10];
test("crater fully inside terrain", m => cmp(m.carveCrater(base, 5, 6, 3), ref(base, 5, 6, 3)));
test("crater above terrain partially", m => cmp(m.carveCrater(base, 5, 11, 3), ref(base, 5, 11, 3)));
test("crater entirely above terrain = no change", m => cmp(m.carveCrater(base, 5, 20, 3), base));
test("crater below bottom clamps at 0", m => cmp(m.carveCrater(base, 5, 0, 4), ref(base, 5, 0, 4)));
test("terrain above crater falls down", m => { const h = [30, 30, 30, 30, 30]; cmp(m.carveCrater(h, 2, 10, 2), ref(h, 2, 10, 2)); close(m.carveCrater(h, 2, 10, 2)[2], 26, 1e-9); });
test("non-integer centre", m => { const h = [5, 8, 3, 9, 4, 7, 6]; cmp(m.carveCrater(h, 2.5, 4.2, 2.2), ref(h, 2.5, 4.2, 2.2)); });
test("edge columns at exactly r unchanged", m => { const g = m.carveCrater(base, 5, 6, 3); close(g[2], 10, 1e-12); close(g[8], 10, 1e-12); });
test("crater off the left edge", m => cmp(m.carveCrater(base, -1, 8, 3), ref(base, -1, 8, 3)));
test("input not mutated", m => { const h = [...base]; m.carveCrater(h, 5, 6, 3); eq(h, base); });
test("returns new array", m => { const h = [...base]; ok(m.carveCrater(h, 5, 6, 3) !== h, "same array returned"); });
test("RangeError r<=0 or non-finite", m => { throwsType(RangeError, () => m.carveCrater(base, 5, 5, 0)); throwsType(RangeError, () => m.carveCrater(base, 5, 5, -1)); throwsType(RangeError, () => m.carveCrater(base, NaN, 5, 2)); });
await run("./solution.ts");
