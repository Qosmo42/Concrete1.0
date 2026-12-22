// Tek bir veri setini tarayıcısız yükler, analiz eder ve 10 saat simüle eder.
// Sonucu JSON olarak stdout'a yazar. Doğrudan değil, calistir.mjs üzerinden kullanılır.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..', 'src');
const store = new Map();
globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.fetch = async (url) => {
  const f = path.join(dir, String(url).split('/').pop());
  if (!fs.existsSync(f)) return { ok: false, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), json: async () => ({}) };
  const buf = fs.readFileSync(f);
  return { ok: true, text: async () => new TextDecoder('utf-8').decode(buf), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), json: async () => JSON.parse(buf.toString('utf8')) };
};
let ticker = null;
globalThis.setInterval = (fn) => { ticker = fn; return 1; };
globalThis.clearInterval = () => {};

const out = { set: path.basename(dir), hatalar: [], uyarilar: [], ozet: {} };
const err = (where, e) => out.hatalar.push(`${where}: ${e?.message ?? e}`);
const warn = (t) => out.uyarilar.push(t);
const bad = (s) => typeof s === 'string' && /NaN|undefined|Infinity|\[object Object\]/.test(s);

function scan(obj, where, seen = new Set(), depth = 0) {
  if (obj == null || depth > 6 || seen.has(obj)) return;
  if (typeof obj === 'number' && !Number.isFinite(obj) && !/payback$/.test(where)) return warn(`${where} = ${obj}`);
  if (typeof obj === 'string') { if (bad(obj)) warn(`${where} metni: "${obj.replace(/<[^>]+>/g, '').slice(0, 110)}"`); return; }
  if (typeof obj !== 'object') return;
  seen.add(obj);
  for (const [k, v] of Object.entries(obj)) {
    if (['group', 'parts', 'm', 'w', 'cust', 'main', 'best', 'alt', 'opts', 'sup'].includes(k) && depth > 0) continue;
    scan(v, `${where}.${k}`, seen, depth + 1);
  }
}

try {
  const erp = await import(pathToFileURL(path.join(SRC, 'erp.js')));
  const pl = await import(pathToFileURL(path.join(SRC, 'planner.js')));
  const fl = await import(pathToFileURL(path.join(SRC, 'flow.js')));
  const { db } = erp;
  const raw = await erp.loadData();
  try { erp.init(raw); } catch (e) { err('init (veri yükleme)', e); }
  // Sessiz veri kayıpları
  const rows = (f) => raw[f]?.length ?? 0;
  const reported = (f) => erp.issues.some((i) => i.file === f);
  out.ozet.veriSorunu = erp.issues.length;
  out.veriSorunlari = erp.issues.slice(0, 8).map((i) => `${i.file}${i.row ? ':' + i.row : ''} ${i.text}`);
  const placed = Object.values(db.cells).filter((c) => c.material).length;
  if (placed < rows('stok') && !reported('stok')) warn(`stok.csv ${rows('stok')} satır, rafa yerleşen ${placed} satır: ${rows('stok') - placed} satır sessizce düştü`);
  const missingCols = (f, cols) => { const h = Object.keys(raw[f]?.[0] ?? {}); const m = cols.filter((c) => !h.includes(c)); if (raw[f]?.length && m.length && !reported(f)) warn(`${f}.csv beklenen sütunlar yok: ${m.join(', ')}`); };
  missingCols('stok', ['stok_kodu', 'stok_adi', 'lokasyon', 'miktar']);
  missingCols('is_emri', ['is_emri_no', 'urun_kodu', 'miktar', 'termin']);
  Object.values(db.products).forEach((p) => {
    if (!p.route.length && !reported('rota')) warn(`Ürün ${p.code} için rota yok`);
    if ((!Number.isFinite(p.rate) || p.rate <= 0) && !reported('rota')) warn(`Ürün ${p.code} saatlik hızı geçersiz: ${p.rate}`);
    p.route.forEach((r) => { if (!db.machines[r.station]) warn(`Ürün ${p.code} rotasında bilinmeyen makine ${r.station}`); });
    p.bom.forEach((b) => { if (!db.materials[b.code]) warn(`Ürün ${p.code} reçetesinde bilinmeyen malzeme ${b.code}`); });
    if (p.price === 0) warn(`Ürün ${p.code} satış fiyatı 0 okundu (ham değer: ${raw.urun.find((r) => r.urun_kodu === p.code)?.satis_fiyati})`);
  });
  Object.values(db.workOrders).forEach((w) => {
    if (!db.products[w.product]) warn(`İş emri ${w.id} bilinmeyen ürün ${w.product}`);
    if (!Number.isFinite(w.due)) warn(`İş emri ${w.id} termini okunamadı (ham: ${raw.is_emri.find((r) => r.is_emri_no === w.id)?.termin})`);
    if (w.done > w.qty) warn(`İş emri ${w.id} tamamlanan ${w.done} > miktar ${w.qty}`);
  });
  if (rows('is_emri') !== Object.keys(db.workOrders).length && !reported('is_emri')) warn(`is_emri.csv ${rows('is_emri')} satır, yüklenen ${Object.keys(db.workOrders).length} iş emri (yinelenen ya da okunamayan)`);
  Object.values(db.materials).forEach((m) => { if (/[ÃÄÅ�]/.test(m.name)) warn(`Türkçe karakter bozuk: ${m.name}`); });
  Object.values(db.customers).forEach((c) => { if (/[ÃÄÅ�]/.test(c.name)) warn(`Türkçe karakter bozuk (müşteri): ${c.name}`); });
  Object.values(db.workOrders).forEach((w) => { if (/[ÃÄÅ�]/.test(w.customer)) warn(`Türkçe karakter bozuk (iş emri müşterisi): ${w.customer}`); });
  Object.values(db.cells).forEach((c) => { if (c.qty < 0) warn(`Raf ${c.id} negatif stok ${c.qty}`); });

  const t0 = Date.now();
  const run = (name, fn) => { try { const r = fn(); scan(r, name); return r; } catch (e) { err(name, e); } };
  try { fl.initFlow(); } catch (e) { err('initFlow', e); }
  const A = run('analyze', () => pl.analyze());
  run('incidents', () => pl.incidents(A));
  run('risks', () => pl.risks(A));
  run('orderAdvice', () => pl.orderAdvice());
  run('timeline', () => pl.timeline());
  run('minStockAdvice', () => pl.minStockAdvice());
  run('supplierScorecard', () => pl.supplierScorecard());
  run('deadStock', () => pl.deadStock());
  run('lineView', () => fl.lineView());
  (db.config.yatirim_adaylari ?? []).forEach((c) => run(`investment ${c.kod}`, () => pl.investment(c)));
  const m0 = Object.keys(db.machines)[0];
  if (m0) run('whatIf', () => pl.whatIf(m0, 4));
  const p0 = Object.keys(db.products)[0];
  if (p0) run('ctp', () => pl.ctp({ customer: 'Test', product: p0, qty: 100, due: db.minute + 2 * 1440 }));
  ['geciken sipariş var mı', 'boş kapasite var mı', 'bakımlar ne durumda', 'ne zaman sipariş vermeliyim', 'hasan usta neden erken çıktı', ''].forEach((q) => run(`ask("${q}")`, () => pl.ask(q)));
  out.ozet.analizMs = Date.now() - t0;

  // 10 saat simülasyon
  const t1 = Date.now();
  erp.start();
  let tickErr = null;
  for (let i = 0; i < 600 && ticker; i++) {
    try { ticker(); } catch (e) { tickErr ||= `${db.minute}. dk: ${e.message}`; break; }
    if (i % 60 === 59) { try { const B = pl.analyze(); pl.incidents(B); } catch (e) { err(`analyze @${erp.clock()}`, e); break; } }
  }
  if (tickErr) err('simülasyon', tickErr);
  out.ozet.simMs = Date.now() - t1;
  scan(db.workOrders, 'db.workOrders'); scan(db.machines, 'db.machines'); scan(db.cells, 'db.cells');
  out.ozet.uretilen = Object.values(db.workOrders).reduce((s, w) => s + w.done, 0);
  out.ozet.isEmri = Object.keys(db.workOrders).length;
  out.ozet.malzeme = Object.keys(db.materials).length;
  out.ozet.makine = Object.keys(db.machines).length;
  out.ozet.olay = (() => { try { return pl.incidents(pl.analyze()).length; } catch { return '?'; } })();
  out.ozet.hatDurumu = (() => { try { return erp.lineStopReason()?.label ?? erp.lineStopReason() ?? 'çalışıyor'; } catch { return '?'; } })();
} catch (e) { err('modül yükleme', e); }
out.uyarilar = [...new Set(out.uyarilar)].slice(0, 25);
process.stdout.write(JSON.stringify(out));
