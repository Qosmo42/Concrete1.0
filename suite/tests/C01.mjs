import { test, close, eq, ok, throwsType, run } from "./dtest.mjs";
function hits(dx, dy, v, g, deg) {
  const th = deg * Math.PI / 180, c = Math.cos(th);
  if (c <= 0) return false;
  const t = dx / (v * c);
  const y = v * Math.sin(th) * t - 0.5 * g * t * t;
  return Math.abs(y - dy) <= 1e-6 * Math.max(1, Math.abs(dy), dx);
}
function ref(dx, dy, v, g) {
  const d = v ** 4 - g * (g * dx * dx + 2 * dy * v * v);
  if (d < 0) return [];
  const s = Math.sqrt(d);
  return [...new Set([(v * v - s) / (g * dx), (v * v + s) / (g * dx)])].map(x => Math.atan(x) * 180 / Math.PI).sort((a, b) => a - b);
}
function checkCase(m, dx, dy, v, g) {
  const got = m.launchAngles(dx, dy, v, g);
  const want = ref(dx, dy, v, g);
  ok(Array.isArray(got), "must return an array");
  eq(got.length, want.length, "count");
  for (let i = 0; i < want.length; i++) {
    close(got[i], want[i], 1e-6, `angle ${i}`);
    ok(hits(dx, dy, v, g, got[i]), `angle ${got[i]} does not hit target`);
  }
}
test("flat ground two angles ascending", m => checkCase(m, 100, 0, 40, 9.81));
test("raised target", m => checkCase(m, 50, 20, 30, 9.81));
test("target below launch point (negative low angle)", m => checkCase(m, 100, -30, 25, 9.81));
test("lunar gravity", m => checkCase(m, 300, 15, 25, 1.62));
test("unreachable returns []", m => eq(m.launchAngles(1000, 0, 30, 9.81), []));
test("unreachable high target returns []", m => eq(m.launchAngles(10, 100, 20, 9.81), []));
test("degrees not radians", m => { const a = m.launchAngles(100, 0, 40, 9.81); ok(a[0] > 10 && a[0] < 30, "low angle ~18.9 deg"); });
test("RangeError dx<=0", m => { throwsType(RangeError, () => m.launchAngles(0, 0, 10, 9.81)); throwsType(RangeError, () => m.launchAngles(-5, 0, 10, 9.81)); });
test("RangeError speed<=0", m => throwsType(RangeError, () => m.launchAngles(10, 0, 0, 9.81)));
test("RangeError g<=0", m => throwsType(RangeError, () => m.launchAngles(10, 0, 10, 0)));
test("RangeError non-finite", m => { throwsType(RangeError, () => m.launchAngles(NaN, 0, 10, 9.81)); throwsType(RangeError, () => m.launchAngles(10, Infinity, 10, 9.81)); });
await run("./solution.ts");
