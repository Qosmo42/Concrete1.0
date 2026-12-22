// Kapsama tutarlılığı: "X gün yeter" ekranı = stok / günlük kullanım mı?
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const dir = path.resolve(process.argv[2]);
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..', 'src');
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.fetch = async (url) => { const f = path.join(dir, String(url).split('/').pop()); if (!fs.existsSync(f)) return { ok: false, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({}) }; const b = fs.readFileSync(f); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString('utf8')), text: async () => b.toString('utf8') }; };
globalThis.setInterval = () => 1; globalThis.clearInterval = () => {};
const erp = await import(pathToFileURL(path.join(SRC, 'erp.js'))); const pl = await import(pathToFileURL(path.join(SRC, 'planner.js')));
erp.init(await erp.loadData());
const use = pl.dailyUse(); let bad = 0;
for (const m of Object.values(erp.db.materials)) {
  const u = use[m.code]; if (!u) continue;
  const tot = erp.materialTotal(m.code), cov = pl.coverageDays(m.code), naive = tot / u, q = pl.suggestQty(m.code);
  const flag = cov == null ? (naive < 28 ? 'TUTARSIZ' : '') : Math.abs(cov - naive) > 3 + naive * 0.5 ? 'fark' : '';
  if (flag) bad++;
  console.log(`${m.name.slice(0, 26).padEnd(26)} stok ${String(Math.round(tot)).padStart(7)} günlük ${u.toFixed(1).padStart(8)}  stok/gün=${naive.toFixed(1).padStart(6)}  ekran=${String(cov).padStart(4)}  öneri=${q.qty} (${q.days?.toFixed(1)} gün) ${flag}`);
}
console.log('tutarsız:', bad);
