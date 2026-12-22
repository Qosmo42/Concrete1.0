// ─────────────────────────────────────────────────────────────
//  Ürün akışı ve izlenebilirlik
//  Her ürüne bir seri no verilir (iş emri + sıra: IE-24081-023).
//  Hat seri ve tek parça akışlı kabul edilir: her istasyonda bir
//  ürün vardır, darboğaz süresi (takt) dolunca hepsi bir istasyon
//  ilerler. Hangi ürünün nerede olduğu ERP üretim kayıtlarından
//  (iş emri tamamlanan adedi + rota) türetilir, ek veri gerekmez.
//
//  Her ürün için tutulan kayıt (ürün pasaportu):
//    · geçtiği istasyonlar, giriş/çıkış saati, operatör
//    · kullanılan malzeme: raf gözü + satın alma partisi + tedarikçi
//    · hattın durduğu anlarda nerede, ne sebeple ne kadar beklediği
//  Gerçek kurulumda istasyon geçişleri operatör tabletindeki
//  "bitti" dokunuşundan veya barkod okutmadan gelir.
// ─────────────────────────────────────────────────────────────
import { db, on, currentWO, routeOf, lineStopReason, productRate, bottleneck, dateOf } from './erp.js';

export const flow = { units: {}, finished: [] };

const pad = (n) => String(n).padStart(3, '0');
export const serialOf = (woId, n) => `${woId}-${pad(n)}`;
const takt = (product) => 60 / productRate(product);

// Bu malzeme şu an hangi raf gözünden, hangi partiden alınır? (önce az kalan göz boşaltılır)
function sourceOf(code, qty, station) {
  const m = db.materials[code];
  if (!m) return null;
  const cell = m.cellIds.map((id) => db.cells[id]).filter((c) => c.qty > 0).sort((a, b) => a.qty - b.qty)[0];
  const lot = db.poHistory.filter((x) => x.code === code && x.delivered <= db.minute).sort((a, b) => b.delivered - a.delivered)[0];
  return { code, name: m.name, unit: m.unit, qty, station, cell: cell?.id ?? null, lot: lot?.id ?? 'Açılış stoğu', supplier: lot?.supplier ?? m.supplier, lotDate: lot?.delivered ?? null };
}

// Ürün kaydı yoksa oluştur. Sistem açıldığında hatta olan ürünlerin geçmişi rota sürelerinden geriye doğru tamamlanır.
function ensureUnit(woId, n, stationIdx, enteredAt) {
  const serial = serialOf(woId, n);
  if (flow.units[serial]) return flow.units[serial];
  const w = db.workOrders[woId];
  const p = db.products[w.product];
  const route = routeOf(w.product);
  const t = takt(w.product);
  const steps = route.slice(0, stationIdx).map((st, i) => {
    const inn = Math.round(enteredAt - t * (stationIdx - i));
    return { station: st, in: inn, out: Math.round(inn + t) };
  });
  const u = {
    serial, wo: woId, n, product: w.product, customer: w.customer, started: steps[0]?.in ?? enteredAt,
    steps, cur: null, waits: [], status: 'line', finishedAt: null,
    materials: p.bom.map((b) => sourceOf(b.code, b.qty, b.station)).filter(Boolean),
  };
  steps.forEach((s) => (s.operator = db.machines[s.station]?.operator));
  flow.units[serial] = u;
  return u;
}

function enter(u, station) {
  if (u.cur === station) return;
  const last = u.steps.at(-1);
  if (last && last.out == null) last.out = db.minute;
  u.steps.push({ station, in: db.minute, out: null, operator: db.machines[station]?.operator });
  u.cur = station;
}

// Hattaki sıradaki ürünler: önce mevcut iş emrinin kalanları, sonra aynı ürünü yapan sonraki iş emirleri.
// Farklı ürüne geçilecekse hat o noktada boşalır (ürün değişim ayarı).
function upcoming(k) {
  const wo = currentWO();
  if (!wo) return [];
  const out = [];
  for (const id of db.sequence.slice(db.sequence.indexOf(wo.id))) {
    const w = db.workOrders[id];
    if (w.product !== wo.product) break;
    for (let n = Math.floor(w.done) + 1; n <= w.qty && out.length < k; n++) out.push({ wo: w.id, n });
    if (out.length >= k) break;
  }
  return out;
}

// Şu an hattın durumu: istasyon başına içindeki ürün
export function lineView() {
  const wo = currentWO();
  if (!wo) return { stations: [], wo: null };
  const route = db.products[wo.product].route;
  const k = route.length;
  const settingUp = db.line.setupLeft > 0 || wo.product !== db.line.product;
  const next = settingUp ? [] : upcoming(k);
  const neck = bottleneck(wo.product);
  const stations = route.map((r, j) => {
    const slot = next[k - 1 - j];
    return { station: r.station, machine: db.machines[r.station], time: r.time, neck: r.station === neck, unit: slot ? flow.units[serialOf(slot.wo, slot.n)] ?? null : null };
  });
  return { stations, wo, takt: takt(wo.product), frac: Math.min(1, wo.unit), setup: db.line.setupLeft, reason: lineStopReason() };
}

function blocker() {
  const wo = currentWO();
  if (!wo) return null;
  return routeOf(wo.product).map((id) => db.machines[id]).find((m) => m && m.status !== 'running') ?? null;
}

// Her simülasyon dakikası: ürünleri istasyonlara yerleştir, duruşları ürünlerin kaydına yaz
function step(countWait = true) {
  const wo = currentWO();
  if (!wo || db.line.setupLeft > 0 || wo.product !== db.line.product) return; // ayar sırasında hat boşalır
  const route = routeOf(wo.product);
  const k = route.length;
  const next = upcoming(k);
  const t = takt(wo.product);
  const live = [];
  next.forEach((slot, i) => {
    const j = k - 1 - i;
    const u = ensureUnit(slot.wo, slot.n, j, db.minute - Math.round(Math.min(1, wo.unit) * t));
    enter(u, route[j]);
    live.push(u);
  });
  const reason = lineStopReason();
  if (!reason || !countWait) return;
  const m = blocker();
  const cause = m ? `${reason}: ${m.name}${m.stopReason && ['Arıza', 'Yedek parça bekleme', 'Malzeme bekleme'].includes(reason) ? ` (${m.stopReason.split(' · ')[0]})` : ''}` : reason;
  live.forEach((u) => {
    const last = u.waits.at(-1);
    if (last && last.station === u.cur && last.cause === cause && last.end === db.minute - 1) last.end = db.minute;
    else u.waits.push({ station: u.cur, cause, start: db.minute - 1, end: db.minute });
  });
}

// Ürün son istasyondan çıktı
function finish({ wo, n }) {
  const u = flow.units[serialOf(wo.id, n)];
  if (!u) return;
  const last = u.steps.at(-1);
  if (last && last.out == null) last.out = db.minute;
  Object.assign(u, { status: 'done', finishedAt: db.minute, cur: null });
  flow.finished.unshift(u.serial);
}

export function initFlow() {
  // Açılışta son tamamlanan birkaç ürünün kaydı ERP üretim kayıtlarından oluşturulur
  const wo = currentWO();
  if (wo) {
    const t = takt(wo.product);
    const k = routeOf(wo.product).length;
    for (let n = Math.max(1, Math.floor(wo.done) - 5); n <= wo.done; n++) {
      const back = (wo.done - n + 1) * t;
      const u = ensureUnit(wo.id, n, k, db.minute - back);
      Object.assign(u, { status: 'done', finishedAt: u.steps.at(-1)?.out ?? db.minute });
      flow.finished.unshift(u.serial);
    }
  }
  step(false);
  on('unit', finish);
  on('minute', () => step());
}

// ── Sorgular ─────────────────────────────────────────────────
export function findUnit(q) {
  let s = String(q).trim().toLocaleUpperCase('tr-TR').replace(/\s+/g, '');
  if (/^\d/.test(s)) s = `IE-${s}`;
  if (flow.units[s]) return flow.units[s];
  const m = s.match(/(IE-[\w-]*?\d+(?:-B)?)[-\s]?(\d{1,4})$/);
  if (m) {
    const key = serialOf(m[1], Number(m[2]));
    if (flow.units[key]) return flow.units[key];
    const w = db.workOrders[m[1]];
    if (w && Number(m[2]) <= w.done) return { serial: key, wo: w.id, n: Number(m[2]), product: w.product, customer: w.customer, archived: true };
  }
  return null;
}

// İş emri bazında akış: kaç adet bitti, kaç adet hatta, kaç adet başlamadı
export function orderFlow(woId) {
  const w = db.workOrders[woId];
  const inLine = Object.values(flow.units).filter((u) => u.wo === woId && u.status === 'line').length;
  const done = Math.floor(w.done);
  return { w, done, inLine, waiting: Math.max(0, w.qty - done - inLine) };
}

// Bir ürünün toplam bekleme süresi (dk)
export const waitMin = (u) => (u.waits || []).reduce((s, x) => s + (x.end - x.start), 0);
export const dateStr = (min) => dateOf(min).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
