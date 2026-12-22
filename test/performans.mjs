// Büyük veri performansı: N ek iş emriyle analiz süresini ölçer.
// Kullanım (proje kökünden): node test/performans.mjs 200
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const n = Number(process.argv[2] ?? 100);
const dir = path.join(here, '..', 'public', 'data', 'metal');
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: () => {} };
const rows = fs.readFileSync(path.join(dir, 'is_emri.csv'), 'utf8').trim().split(/\r?\n/);
const b = rows[1].split(';');
const custs = ['Yıldız Otomotiv', 'Kuzey Gıda San.', 'Mavi Ambalaj Ltd.', 'Delta Lojistik', 'Ova Tarım Mak.'];
const prods = ['KM-200', 'PU-50', 'HP-10'];
for (let k = 0; k < n; k++) {
  const r = [...b]; r[0] = `IE-9${String(k).padStart(4, '0')}`; r[1] = custs[k % 5]; r[2] = prods[k % 3]; r[3] = String(10 + (k % 7) * 5); r[4] = '0';
  const day = 19 + Math.floor(k / 6); r[5] = `${String(((day - 1) % 31) + 1).padStart(2, '0')}.${day > 31 ? '01.2027' : '12.2026'} ${String(8 + (k % 10)).padStart(2, '0')}:00`;
  r[6] = String(100 + k); rows.push(r.join(';'));
}
const csv = rows.join('\n');
globalThis.fetch = async (u) => {
  const f = String(u).split('/').pop();
  const t = f === 'is_emri.csv' ? csv : fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : '';
  const buf = Buffer.from(t, 'utf8');
  return { ok: !!t, text: async () => t, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), json: async () => JSON.parse(t) };
};
const erp = await import(pathToFileURL(path.join(here, '..', 'src', 'erp.js')));
const pl = await import(pathToFileURL(path.join(here, '..', 'src', 'planner.js')));
erp.init(await erp.loadData());
const time = (f) => { const t = performance.now(); f(); return Math.round(performance.now() - t); };
const a = time(() => pl.analyze());
const i = time(() => pl.incidents());
const r = time(() => pl.risks());
const tl = time(() => pl.timeline());
console.log(`${Object.keys(erp.db.workOrders).length} iş emri: analyze ${a} ms · incidents ${i} ms · risks ${r} ms · timeline ${tl} ms · geciken ${pl.analyze().late.length}`);
