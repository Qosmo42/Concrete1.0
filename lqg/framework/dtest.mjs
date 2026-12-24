// Tiny deterministic test framework for hidden tests (TypeScript/JavaScript items).
const cases = [];
export function test(name, fn) { cases.push([name, fn]); }
export function eq(got, want, msg = "") {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) throw new Error(`${msg} got ${g} want ${w}`);
}
export function close(got, want, tol = 1e-6, msg = "") {
  if (typeof got !== "number" || !Number.isFinite(got) || Math.abs(got - want) > tol)
    throw new Error(`${msg} got ${got} want ${want} ±${tol}`);
}
export function ok(cond, msg = "assertion failed") { if (!cond) throw new Error(msg); }
export function throwsType(Type, fn, msg = "") {
  try { fn(); } catch (e) {
    if (e instanceof Type) return;
    throw new Error(`${msg} expected ${Type.name}, got ${e && e.constructor && e.constructor.name}`);
  }
  throw new Error(`${msg} expected ${Type.name}, nothing thrown`);
}
function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`timeout ${ms}ms`)), ms); })])
    .finally(() => clearTimeout(t));
}
export async function run(modPath) {
  let m = null, err = null;
  try { m = await import(modPath); } catch (e) { err = e; }
  let passed = 0; const failures = [];
  for (const [name, fn] of cases) {
    try {
      if (err) throw new Error("import failed: " + (err && err.message || err));
      await withTimeout(Promise.resolve().then(() => fn(m)), 5000);
      passed++;
    } catch (e) { failures.push(`${name}: ${String(e && e.message || e).slice(0, 240)}`); }
  }
  process.stdout.write("\nLQG_RESULT " + JSON.stringify({ passed, total: cases.length, failures }) + "\n");
  process.exit(0);
}
