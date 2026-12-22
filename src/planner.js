// ─────────────────────────────────────────────────────────────
//  Öneri motoru – ERP verisiyle çalışır; sensör dosyası varsa sapmayı da kullanır
//  1) Plan simülasyonu (rota süreleri, ayar, stok, yoldaki sipariş)
//  2) Termin riski + sıra önerisi
//  3) Malzeme darboğazı + tedarik süresine göre sipariş zamanı
//  4) "Ne olursa": makine X saat durursa etkisi (sipariş + ₺)
//  5) Yatırım: yeni makine eklenirse darboğaz, kapasite, geri ödeme
//  6) Zaman çizelgesi: 7 gün geri / 30 gün ileri
//  7) Bakım planı ↔ yedek parça stoğu
//  8) Ölü stok, raf yerleşimi, soru-cevap
// ─────────────────────────────────────────────────────────────
import {
  db, workAdd, workNorm, materialTotal, clock, at, currentWO, lineStopReason, setupMin, DEAD_DAYS, STATUS, routeOf,
  productRate, bottleneck, spareOk, maintDue, dayName, leadStats, suppliersFor, sensorHealth,
} from './erp.js';

const fmt = (n, d = 0) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });
export const money = (n) => {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  return a >= 1e6 ? `${s}₺${fmt(a / 1e6, 2)} milyon` : a >= 1e3 ? `${s}₺${fmt(a / 1e3, 0)} bin` : `${s}₺${fmt(a)}`;
};
export function duration(min) {
  min = Math.max(0, min);
  if (min < 60) return `${Math.max(5, Math.round(min / 5) * 5)} dk`;
  if (min >= 2880) return `${fmt(min / 1440, 1)} gün`;
  const r = Math.round(min / 10) * 10;
  const h = Math.floor(r / 60), m = r % 60;
  return m ? `${h} sa ${m} dk` : `${h} saat`;
}
const hoursPerDay = () => db.config.gunluk_calisma_saati ?? 24;
const openPO = (code) => db.purchaseOrders.find((p) => p.code === code && p.status !== 'Teslim alındı');

// ── 1) Plan simülasyonu ──────────────────────────────────────
// opts.ovr: istasyon süre çarpanları (yatırım), opts.downs: { makine: şu zamana kadar duruyor }
export function simulate(seq = db.sequence, opts = {}) {
  // extra: geçici iş emirleri (satış denemesi), risk: arıza geçmişine göre yavaşlat,
  // ignoreDown / ignoreMaterial: kök neden analizi için "bu sorun olmasaydı" senaryoları
  // shift: { makine: dk } → makine o kadar erken dönmüş gibi (bilgi gecikmesi karşılaştırması, src/lag.js)
  const { ovr = {}, downs = {}, extra = {}, risk = false, ignoreDown = false, ignoreMaterial = false, shift = {} } = opts;
  const now = db.minute;
  const avail = {};
  Object.values(db.machines).forEach((m) => {
    let a = now;
    if (ignoreDown) { /* makine çalışıyor varsay */ } else if (m.status === 'fault') {
      if (spareOk(m) || !m.maint) a = now + 40;
      else {
        const po = openPO(m.maint.part);
        a = (po ? Math.max(now + 30, po.expected) : now + leadStats(m.maint.part).avg * 1440) + 30;
      }
    } else if (m.status === 'maintenance') a = now + m.maintenanceLeft;
    if (downs[m.id]) a = Math.max(a, downs[m.id]);
    if (shift[m.id]) a = Math.max(now, a - shift[m.id]);
    avail[m.id] = a;
  });

  const stock = Object.fromEntries(Object.keys(db.materials).map((c) => [c, materialTotal(c)]));
  const incoming = db.purchaseOrders.filter((p) => p.status !== 'Teslim alındı')
    // Planlama, siparişin tedarikçi ortalamasına göre beklenen varışını kullanır (gerçek varış farklı olabilir)
    .map((p) => ({ ...p, arrive: p.status === 'Yolda' ? Math.max(now + 30, p.expected ?? now + p.eta) : now + 10 })).sort((a, b) => a.arrive - b.arrive);
  const receiveUntil = (time) => {
    while (incoming.length && incoming[0].arrive <= time) { const p = incoming.shift(); stock[p.code] += p.qty; }
  };

  let t = workAdd(now, db.line.setupLeft); // vardiya takvimiyle
  let product = db.line.product;
  const orders = [], setups = [], shortages = {};
  for (const id of seq) {
    const w = extra[id] ?? db.workOrders[id];
    if (w.done >= w.qty) continue;
    const p = db.products[w.product];
    const route = routeOf(w.product);
    if (product && product !== w.product) { t = workNorm(t); setups.push({ at: t, from: product, to: w.product }); t = workAdd(t, setupMin()); }
    product = w.product;
    const per = 60 / productRate(p.code, ovr) / (risk ? routeAvailability(w.product) : 1);
    const start = t;
    let byDue = w.done;
    for (let k = 0; k < w.qty - w.done; k++) {
      t = workNorm(Math.max(t, ...route.map((s) => avail[s] ?? now)));
      receiveUntil(t);
      if (!ignoreMaterial && !(k === 0 && w.unit > 0)) {
        for (const b of p.bom) {
          if (stock[b.code] < b.qty) {
            const s = (shortages[b.code] ||= { code: b.code, at: t, wo: id, station: b.station, wait: 0 });
            const po = incoming.find((x) => x.code === b.code);
            if (po) { s.wait += po.arrive - t; s.po = po.id; t = workNorm(po.arrive); receiveUntil(t); }
          }
          stock[b.code] -= b.qty;
        }
      }
      t = workAdd(t, per * (k === 0 ? 1 - w.unit : 1));
      if (t <= w.due + 0.01) byDue++;
    }
    orders.push({ id, start, end: t, due: w.due, late: t - w.due, byDue: Math.floor(byDue), qty: w.qty });
  }
  receiveUntil(Infinity);
  Object.values(shortages).forEach((s) => (s.deficit = Math.max(0, -stock[s.code])));
  return { orders, setups, shortages: Object.values(shortages).sort((a, b) => a.at - b.at), end: t, stockAfter: stock };
}

// ── 2) Termin riski ──────────────────────────────────────────
// Sıra önerisi: geciken siparişi en fazla 8 sıra öne alarak dene. Kabul şartı:
// bu sipariş yetişsin ve şu an zamanında olan hiçbir sipariş gecikmeye düşmesin.
// (Eskiden tüm sıralar tam simülasyonla deneniyordu: 100 iş emrinde 24 sn.)
function findFix(lateId, base) {
  const seq = db.sequence;
  const i = seq.indexOf(lateId);
  const wasLate = new Set(base.orders.filter((o) => o.late > 0).map((o) => o.id));
  for (let j = i - 1; j >= Math.max(0, i - 8); j--) {
    const s = [...seq];
    s.splice(i, 1);
    s.splice(j, 0, lateId);
    const r = simulate(s).orders;
    if (r.find((o) => o.id === lateId)?.late <= 0 && r.every((o) => o.late <= 0 || wasLate.has(o.id))) return { seq: s, before: seq[j] };
  }
  return null;
}
let anCache = null, anSig = '';
export function analyze() {
  // Aynı dakikada aynı durum için yeniden hesaplama yok
  const sig = `${db.minute}|${db.sequence.join()}|${Object.values(db.machines).map((m) => m.status).join()}|${db.purchaseOrders.map((p) => p.status + p.eta).join()}|${Object.values(db.workOrders).map((w) => w.done + ':' + w.due).join()}|${Object.values(db.cells).reduce((a, c) => a + c.qty, 0)}`;
  if (anCache && sig === anSig) return anCache;
  const plan = simulate();
  const lateAll = plan.orders.filter((o) => o.late > 0);
  // En yakın termine sahip 3 geciken sipariş için sıra önerisi aranır
  const tryFix = new Set([...lateAll].sort((a, b) => a.due - b.due).slice(0, 3).map((o) => o.id));
  const late = lateAll.map((o) => ({ ...o, fix: tryFix.has(o.id) ? findFix(o.id, plan) : null }));
  anCache = { plan, late, shortages: plan.shortages.map(enrichShortage), maint: maintenanceAdvice(plan) };
  anSig = sig;
  return anCache;
}

// ── 3) Malzeme darboğazı ─────────────────────────────────────
// Tedarikçi seçenekleri: geçmiş teslim sürelerine göre ihtiyaç anına kim yetiştirir?
export function supplierOptions(code, needAt) {
  const now = db.minute;
  const main = db.materials[code].supplier;
  return suppliersFor(code).map((st) => ({
    ...st, main: st.supplier === main, arrive: now + st.avg * 1440, arriveP80: now + st.p80 * 1440,
    inTime: needAt == null || now + st.avg * 1440 <= needAt, safe: needAt == null || now + st.p80 * 1440 <= needAt,
  })).sort((a, b) => (b.main - a.main) || a.avg - b.avg);
}
// Ana tedarikçi güvenle yetişiyorsa o; ortalamada yetişip sık gecikiyorsa daha güvenli alternatif;
// hiç yetişmiyorsa yetişen en hızlı alternatif önerilir.
export function pickSupplier(opts) {
  const main = opts.find((o) => o.main) || opts[0];
  const fast = [...opts].sort((a, b) => a.avg - b.avg);
  if (main.safe) return { main, best: main, alt: null, why: null };
  if (main.inTime) {
    const safer = fast.find((o) => o.safe && o !== main);
    return { main, best: safer || main, alt: safer || null, why: safer ? 'güvenli' : 'riskli' };
  }
  const best = fast.find((o) => o.inTime) || fast[0];
  return { main, best, alt: best !== main ? best : null, why: 'geç' };
}

function enrichShortage(s) {
  const m = db.materials[s.code];
  const opts = supplierOptions(s.code, s.at);
  const { main, best, alt } = pickSupplier(opts);
  const { qty } = suggestQty(s.code, s.deficit, best.supplier);
  const orderBy = s.at - main.avg * 1440;
  return {
    ...s, m, qty, opts, main, best, alt, sup: { name: main.supplier, leadHours: main.avg * 24 }, orderBy,
    due: orderBy - db.minute < 240 || !main.inTime, inTime: best.inTime, lateBy: best.arrive - s.at, openPO: openPO(s.code),
  };
}

// ── 4) Ne olursa: makine X saat durursa ──────────────────────
export function capacity(ovr = {}) {
  const ps = Object.values(db.products).filter((p) => productRate(p.code, ovr) > 0);
  if (!ps.length) return { avail: hoursPerDay() * 30, hours: 0, util: 0, unitsAtMix: 0, units: 0, marginPerUnit: 0, marginPerHour: 0 };
  const avail = hoursPerDay() * 30;
  const hours = ps.reduce((s, p) => s + p.demand / productRate(p.code, ovr), 0) + (ps.length * 30 * setupMin()) / 60;
  const units = ps.reduce((s, p) => s + p.demand, 0);
  const margin = ps.reduce((s, p) => s + p.demand * (p.price - p.cost), 0);
  return { avail, hours, util: hours / avail, unitsAtMix: (units * avail) / hours, units, marginPerUnit: margin / units, marginPerHour: margin / hours };
}

export function whatIf(machineId, hours) {
  const now = db.minute;
  const base = simulate();
  const sc = simulate(db.sequence, { downs: { [machineId]: now + hours * 60 } });
  const rows = sc.orders.map((o) => {
    const b = base.orders.find((x) => x.id === o.id);
    const w = db.workOrders[o.id];
    const extraLate = Math.max(0, o.late) - Math.max(0, b.late);
    const value = w.qty * db.products[w.product].price;
    return { id: o.id, w, delta: o.end - b.end, late: o.late, wasLate: b.late, extraLate, penalty: (extraLate / 1440) * (w.penalty / 100) * value, end: o.end };
  });
  const lostHours = Math.max(0, (sc.end - base.end) / 60);
  const cap = capacity();
  const lineCost = lostHours * (db.config.hat_saatlik_maliyet ?? 10000);
  const penalty = rows.reduce((s, r) => s + r.penalty, 0);
  // Hat %85'ten doluysa kaybedilen saat ay içinde telafi edilemez → satılabilir katkı kaybı
  const lostMargin = cap.util > 0.85 ? lostHours * cap.marginPerHour * Math.min(1, (cap.util - 0.85) / 0.15) : 0;
  const m = db.machines[machineId];
  const uses = Object.values(db.products).filter((p) => routeOf(p.code).includes(machineId)).map((p) => p.name);
  const part = m.maint ? db.materials[m.maint.part] : null;
  return {
    m, hours, rows, affected: rows.filter((r) => r.delta > 1), newlyLate: rows.filter((r) => r.late > 0 && r.wasLate <= 0),
    lostHours, lineCost, penalty, lostMargin, total: lineCost + penalty + lostMargin, util: cap.util, uses,
    part, partStock: part ? materialTotal(part.code) : 0, partLead: part ? leadStats(part.code).avg * 24 : null,
  };
}

// ── 5) Yatırım simülasyonu ───────────────────────────────────
// Ek kapasite ancak satılabilirse kazançtır: talep tahmini (+ kullanıcının seçtiği büyüme) mevcut kapasiteyi aşan kısım satılabilir
export function investment(cand, growth = db.config.talep_buyume ?? 0.1) {
  const ovr = cand.etki === 'paralel' ? { [cand.istasyon]: 0.5 } : { [cand.istasyon]: cand.sure_carpani ?? 0.7 };
  const ps = Object.values(db.products);
  const products = ps.map((p) => ({
    p, before: { rate: productRate(p.code), neck: bottleneck(p.code) }, after: { rate: productRate(p.code, ovr), neck: bottleneck(p.code, ovr) },
    uses: routeOf(p.code).includes(cand.istasyon),
  }));
  const capB = capacity(), capA = capacity(ovr);
  const extraUnits = capA.unitsAtMix - capB.unitsAtMix;
  const demandAhead = capB.units * (1 + growth);
  const sellable = Math.max(0, Math.min(extraUnits, demandAhead - capB.unitsAtMix));
  const gain = sellable * capB.marginPerUnit;
  const energy = (cand.guc_kw ?? 0) * capA.avail * Math.min(1, capA.util) * (db.config.elektrik_kwh_tl ?? 3) * (cand.etki === 'paralel' ? 0.5 : 0.3);
  const net = gain - energy;
  const lateB = simulate().orders.filter((o) => o.late > 0).length;
  const lateA = simulate(db.sequence, { ovr }).orders.filter((o) => o.late > 0).length;
  const wasNeck = products.some((x) => x.uses && x.before.neck === cand.istasyon);
  return { cand, ovr, products, capB, capA, extraUnits, sellable, demandAhead, growth, gain, energy, net, payback: net > 1000 ? cand.fiyat / net : Infinity, lateB, lateA, wasNeck };
}

// ── 6) Zaman çizelgesi (−7 … +30 gün) ───────────────────────
let seedN = 1;
const srnd = () => ((seedN = (seedN * 16807) % 2147483647) / 2147483647);
// Tek günlük kullanım hesabı (tüm ekranlar bunu kullanır):
// aylık talep tahmini, hat kapasitesini aşamaz → üretilebilecek kadar malzeme tüketilir.
let useCache = null, useAt = -1;
export function dailyUse() {
  if (useCache && useAt === db.minute) return useCache;
  const cap = capacity();
  const total = Object.values(db.products).reduce((a, p) => a + (p.rate > 0 ? p.demand : 0), 0);
  const f = total ? Math.min(1, cap.unitsAtMix / total) : 0;
  const use = {};
  Object.values(db.products).forEach((p) => { if (p.rate > 0) p.bom.forEach((b) => (use[b.code] = (use[b.code] || 0) + (b.qty * p.demand * f) / 30)); });
  useCache = use; useAt = db.minute;
  return use;
}
export const usagePerDayDemand = dailyUse;
// Tek sipariş miktarı önerisi: eksik + min. stok, en az "tedarik süresi (%80) + 3 gün" ihtiyaç; palet katına yuvarlanır
export function suggestQty(code, deficit = 0, supplier) {
  const m = db.materials[code];
  const use = dailyUse()[code] || 0;
  const st = leadStats(code, supplier);
  const cap = m.cap || 1;
  const raw = Math.max(deficit + (m.min || 0), use * ((st.p80 ?? st.avg) + 3));
  const qty = Math.max(cap, Math.ceil(raw / cap) * cap);
  return { qty, days: use > 0 ? qty / use : null, use };
}
export function timeline() {
  const now = db.minute;
  const today0 = Math.floor(now / 1440) * 1440;
  const H = hoursPerDay();
  const use = usagePerDayDemand();
  const totals = Object.fromEntries(Object.keys(db.materials).map((c) => [c, materialTotal(c)]));
  const maxCap = (c) => db.materials[c].cap * Math.max(1, db.materials[c].cellIds.length);
  const ps = Object.values(db.products);
  const mixRate = ps.reduce((s, p) => s + p.demand, 0) / ps.reduce((s, p) => s + p.demand / productRate(p.code), 0);
  const days = [];

  // Geçmiş: ERP stok hareketleri + operatör duruş kayıtlarından geri hesaplanır (demo: tohumlu üretim)
  seedN = 97 + Object.keys(db.machines).length;
  for (let d = -7; d < 0; d++) {
    const stock = {};
    Object.keys(totals).forEach((c) => {
      let v = totals[c] + (use[c] || 0) * -d * (0.9 + srnd() * 0.2);
      if (v > maxCap(c)) v = maxCap(c) * (0.55 + srnd() * 0.4); // arada mal kabul olmuş
      stock[c] = v;
    });
    const machines = {};
    const events = [];
    let downTotal = 0;
    Object.values(db.machines).forEach((m) => {
      const down = srnd() < 0.3 ? Math.round(20 + srnd() * 110) : 0;
      const reason = ['Arıza', 'Malzeme bekleme', 'Ayar uzadı', 'Operatör yok'][Math.floor(srnd() * 4)];
      downTotal += down;
      machines[m.id] = { color: down > 90 ? '#ef4444' : down > 0 ? '#f59e0b' : '#22c55e', text: down ? `${down} dk duruş · ${reason}` : 'Duruş yok' };
      if (down > 60) events.push(`${m.name}: ${down} dk ${reason.toLocaleLowerCase('tr-TR')}`);
    });
    const availPct = Math.max(0.7, 1 - downTotal / (H * 60 * 2.5));
    days.push({ d, start: today0 + d * 1440, kind: 'past', stock, machines, events, produced: Math.round(H * mixRate * availPct), availPct });
  }

  const fut = futureDays('smart');
  const erpRun = futureDays('erp');
  days.push(...fut.days);
  const free30 = fut.days.filter((x) => x.d > 0).reduce((s, x) => s + x.freeHours, 0);
  const bestP = ps.reduce((a, p) => ((p.price - p.cost) * productRate(p.code) > (a.price - a.cost) * productRate(a.code) ? p : a));
  return {
    days, free30, freeUnits: free30 * productRate(bestP.code), bestP, util: capacity().util, backlog30: days.at(-1).backlog,
    stockedOut: fut.everOut, erpStockouts: erpRun.everOut, erpLostUnits: Math.max(0, fut.producedTotal - erpRun.producedTotal),
  };
}

// Sipariş noktası: tedarik süresi boyunca tüketim + 1 günlük emniyet stoğu
export function reorderPoint(code) {
  const use = usagePerDayDemand()[code] || 0;
  const m = db.materials[code];
  const lead = leadStats(code).p80; // geçmişte teslimatların %80'inin geldiği süre
  return Math.ceil(use * lead + use);
}
export function minStockAdvice() {
  return Object.keys(usagePerDayDemand()).map((code) => ({ m: db.materials[code], rop: reorderPoint(code) }))
    .filter((x) => x.m && x.rop > x.m.min * 1.15);
}

// Gelecek günler: açık iş emirleri → aylık talep tahmini; sipariş politikası 'erp' (ERP min. stok) veya 'smart' (önerilen sipariş noktası)
function futureDays(policy) {
  const now = db.minute;
  const today0 = Math.floor(now / 1440) * 1440;
  const H = hoursPerDay();
  const use = usagePerDayDemand();
  const ps = Object.values(db.products);
  const stock = Object.fromEntries(Object.keys(db.materials).map((c) => [c, materialTotal(c)]));
  const queue = db.sequence.map((id) => db.workOrders[id]).filter((w) => w.done < w.qty).map((w) => ({ product: w.product, rem: w.qty - w.done, wo: w.id }));
  const arrivals = db.purchaseOrders.filter((p) => p.status !== 'Teslim alındı').map((p) => ({ code: p.code, qty: p.qty, at: Math.max(now, p.expected ?? now + p.eta) }));
  const stockedOut = new Set(), everOut = new Set();
  const pending = new Set(arrivals.map((a) => a.code));
  const runOut = {}; // malzeme → ilk bittiği an (dakika)
  const days = [];
  let product = db.line.product, producedTotal = 0;
  const reorder = (d, when, events) => Object.keys(use).forEach((code) => {
    const m = db.materials[code];
    if (policy === 'none') return;
    const rop = policy === 'erp' ? m.min : reorderPoint(code);
    if (pending.has(code) || stock[code] >= rop) return;
    const lead = leadStats(code).avg * 1440;
    const qty = Math.ceil((use[code] * 7 + rop - Math.max(0, stock[code])) / m.cap) * m.cap;
    arrivals.push({ code, qty, at: when + lead });
    pending.add(code);
    if (d > 0) events.push(`Sipariş: ${m.name} (${duration(lead)} sonra gelir)`);
  });
  for (let d = 0; d <= 30; d++) {
    const dayStart = today0 + d * 1440, dayEnd = dayStart + 1440;
    const events = [], blocked = new Set();
    if (d >= 1) ps.forEach((p) => queue.push({ product: p.code, rem: p.demand / 30, forecast: true }));
    reorder(d, d === 0 ? now : dayStart, events);
    arrivals.filter((a) => a.at < dayEnd && !a.done).forEach((a) => { stock[a.code] += a.qty; a.done = true; pending.delete(a.code); stockedOut.delete(a.code); });
    let hours = d === 0 ? (H * (dayEnd - now)) / 1440 : H;
    let produced = 0;
    while (hours > 0.01 && queue.length) {
      const q = queue[0];
      const p = db.products[q.product];
      if (product !== q.product) { hours -= setupMin() / 60; product = q.product; }
      const rate = productRate(p.code);
      let units = Math.min(q.rem, hours * rate);
      let limitBy = null;
      p.bom.forEach((b) => { const can = Math.max(0, stock[b.code]) / b.qty; if (can < units) { units = can; limitBy = b; } });
      p.bom.forEach((b) => (stock[b.code] -= b.qty * units));
      q.rem -= units; hours -= units / rate; produced += units;
      if (limitBy) {
        runOut[limitBy.code] ??= dayStart + (d === 0 ? now - dayStart : 0) + ((d === 0 ? H * (dayEnd - now) / 1440 : H) - hours) * 60;
        if (policy === 'none') { stock[limitBy.code] = 1e12; continue; } // her malzemenin bitiş anı ayrı bulunsun
        if (!stockedOut.has(limitBy.code)) { stockedOut.add(limitBy.code); everOut.add(limitBy.code); events.push(`Biter: ${db.materials[limitBy.code].name} biter, ${p.name} üretimi durur`); }
        blocked.add(limitBy.station);
        break;
      }
      if (q.rem <= 0.01) queue.shift();
    }
    producedTotal += produced;
    const freeHours = queue.length ? 0 : Math.max(0, hours);
    const backlog = queue.reduce((s, q) => s + q.rem, 0);
    const machines = {};
    Object.values(db.machines).forEach((m) => {
      const due = maintDue(m);
      const maintToday = due >= dayStart && due < dayEnd;
      if (maintToday) events.push(`Bakım: ${m.name} periyodik bakımı${spareOk(m) ? '' : ' (yedek parça yok!)'}`);
      machines[m.id] = blocked.has(m.id) ? { color: '#ef4444', text: 'Malzeme yok, duruyor' }
        : maintToday ? { color: '#3b82f6', text: 'Periyodik bakım günü' }
          : d === 0 ? { color: STATUS[m.status].color, text: STATUS[m.status].label } : { color: '#22c55e', text: 'Planlı üretim' };
    });
    db.sequence.forEach((id) => {
      const w = db.workOrders[id];
      if (w.due >= dayStart && w.due < dayEnd && d > 0) events.push(`Termin: ${w.customer}`);
    });
    days.push({ d, start: dayStart, kind: d === 0 ? 'today' : 'future', stock: { ...stock }, machines, events, produced: Math.round(produced), freeHours, backlog: Math.round(backlog) });
  }
  return { days, everOut: [...everOut], producedTotal, runOut };
}
// "Kaç gün yeter": yeni sipariş VERİLMEZSE (yoldaki siparişler dahil) malzemenin bittiği gün.
// null = 30 gün içinde bitmiyor.
let covCache = null, covAt = -1;
export function coverageDays(code) {
  if (!covCache || db.minute - covAt >= 5) { covCache = futureDays('none').runOut; covAt = db.minute; }
  const t = covCache[code];
  return t == null ? null : Math.max(0, Math.floor((t - db.minute) / 1440));
}

// ── 6b) Sipariş zamanı: "X gün sonra lazım, tedarikçi Y günde getiriyor → şimdi ver"
// Yeni sipariş verilmezse malzemenin biteceği an (açık iş emirleri + talep tahmini),
// tedarikçinin GERÇEK teslim geçmişiyle karşılaştırılır.
let adviceCache = null, adviceAt = -1;
export function orderAdvice() {
  if (adviceCache && db.minute - adviceAt < 5) return adviceCache;
  const now = db.minute;
  const proj = futureDays('none');
  const use = usagePerDayDemand();
  const list = Object.entries(proj.runOut).map(([code, needAt]) => {
    const m = db.materials[code];
    const opts = supplierOptions(code, needAt);
    const { main, best, alt, why } = pickSupplier(opts);
    const latest = needAt - main.p80 * 1440;      // en geç sipariş (teslimatların %80'i yetişir)
    const latestAvg = needAt - main.avg * 1440;   // ortalamaya göre en geç
    const status = !main.inTime ? 'late' : latest - now < 1440 ? 'now' : latest - now < 3 * 1440 ? 'soon' : 'ok';
    const { qty } = suggestQty(code); // tüm ekranlarda aynı öneri
    return { code, m, needAt, opts, main, best, alt, why, latest, latestAvg, status, qty, coverDays: (needAt - now) / 1440, openPO: openPO(code) };
  }).filter((x) => !x.openPO && x.m.cat !== 'Mamul').sort((a, b) => a.latest - b.latest);
  adviceCache = list; adviceAt = now;
  return list;
}
export const invalidateAdvice = () => (adviceCache = null);

export function supplierScorecard() {
  return Object.values(db.suppliers).map((s) => {
    const h = db.poHistory.filter((x) => x.supplier === s.name);
    if (!h.length) return null;
    const avg = h.reduce((a, x) => a + x.days, 0) / h.length;
    const onTime = Math.round((h.filter((x) => x.days <= s.promisedDays + 0.01).length / h.length) * 100);
    const mats = [...new Set(h.map((x) => db.materials[x.code]?.name).filter(Boolean))];
    return { s, n: h.length, avg, onTime, delay: avg - s.promisedDays, mats, live: h.filter((x) => x.live).length };
  }).filter(Boolean).sort((a, b) => b.delay - a.delay);
}

// ── 7) Bakım planı ↔ yedek parça ─────────────────────────────
function maintenanceAdvice(plan) {
  const now = db.minute;
  const out = [];
  Object.values(db.machines).forEach((m) => {
    if (!m.maint || m.status === 'maintenance' || m.plannedMaint) return;
    const due = maintDue(m);
    const left = due - now;
    if (left > 3 * 1440) return;
    const part = db.materials[m.maint.part];
    const st = part ? leadStats(part.code) : null;
    const sup = st && { name: st.supplier, leadHours: st.avg * 24, avg: st.avg, n: st.n };
    const po = part && openPO(part.code);
    const ok = spareOk(m);
    const nextSetup = plan.setups.find((s) => s.at > now && s.at < due + 360);
    const nextUses = nextSetup ? routeOf(nextSetup.to).includes(m.id) : true;
    const extra = nextSetup ? (nextUses ? Math.max(0, m.maint.dur - setupMin()) : 0) : m.maint.dur;
    out.push({ m, due, left, part, sup, po, ok, nextSetup, extra, arrivesAfterDue: st ? now + st.avg * 1440 > due : false });
  });
  return out.sort((a, b) => a.left - b.left);
}

// ── 8) Ölü stok, yerleşim ────────────────────────────────────
export function deadStock() {
  const used = new Set(Object.values(db.products).flatMap((p) => p.bom.map((b) => b.code)));
  const list = Object.values(db.materials)
    .filter((m) => m.idleDays >= DEAD_DAYS && !used.has(m.code) && !['Mamul', 'Yedek Parça'].includes(m.cat))
    .map((m) => ({ m, total: materialTotal(m.code), value: materialTotal(m.code) * m.price }));
  return { list, value: list.reduce((s, x) => s + x.value, 0) };
}
const cellCost = (c) => Math.abs(-32.1 + (c.bay - 0.5) * 2.7 + 11) + (c.level - 1) * 4;
export function usagePerDay() { return dailyUse(); }
export function layoutSuggestion() {
  const use = usagePerDay();
  const trips = (code) => (code ? (use[code] || 0) / db.materials[code].cap : 0);
  const cells = Object.values(db.cells).filter((c) => c.material && c.qty > 0);
  let best = null;
  cells.forEach((far) => {
    const tf = trips(far.material);
    if (tf < 3) return;
    cells.forEach((near) => {
      if (near.material === far.material || db.materials[near.material].cat === 'Yedek Parça') return;
      const tn = trips(near.material);
      if (tn > 0.5) return;
      const d = cellCost(far) - cellCost(near);
      const saving = (tf - tn) * 2 * d;
      if (d > 5 && saving > 150 && (!best || saving > best.saving)) best = { far, near, saving, tf };
    });
  });
  return best;
}

export function lineSummary() {
  const total = db.line.runMin + db.line.stopMin || 1;
  const wo = currentWO();
  return { running: !lineStopReason(), reason: lineStopReason(), availability: (db.line.runMin + 140) / (total + 140), stopMin: db.line.stopMin, stops: db.line.stops, wo, rate: wo ? productRate(wo.product) : 0 };
}

// ── Soru-cevap (demo: anahtar kelime; gerçek: dil modeli) ────
const norm = (s) => s.toLocaleLowerCase('tr-TR').replace(/[?!.,'’]/g, ' ');
const STOP = new Set('nerede hangi kaç var mı mi ne zaman durumu nasıl bana göster stok stoğu sipariş siparişi siparişim malzeme makine makinesi biter bitecek bitiyor gecikecek gecikir yetişir yetişecek bugün durursa olur saat saatlik'.split(' '));
const words = (s) => norm(s).split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
function bestMatch(q) {
  const qw = words(q);
  let best = null;
  const score = (name) => qw.reduce((s, w) => s + (words(name).some((n) => n.startsWith(w) || w.startsWith(n)) ? 1 : 0), 0);
  const consider = (kind, id, name) => { const sc = score(name); if (sc && (!best || sc > best.score)) best = { kind, id, score: sc }; };
  Object.values(db.materials).forEach((m) => consider('material', m.code, `${m.name} ${m.code}`));
  Object.values(db.machines).forEach((m) => consider('machine', m.id, `${m.name} ${m.id}`));
  Object.values(db.workOrders).forEach((w) => consider('wo', w.id, `${w.customer} ${w.id}`));
  return best;
}

// ── Makine sensörü: arıza öncesi uyarı ───────────────────────
// Şimdi 20 dk planlı bakım ile "arıza olursa" duruş maliyeti karşılaştırılır
export function sensorImpact(id) {
  const m = db.machines[id];
  const sh = sensorHealth(id);
  if (!m || !sh) return null;
  const spare = m.maint ? spareOk(m) : true;
  const waitH = spare ? 0.7 : (m.maint ? leadStats(m.maint.part).avg * 24 + 0.5 : 4);
  const faultHours = Math.max(2, waitH);
  const wi = whatIf(id, faultHours);
  const onRoute = routeOf(currentWO()?.product).includes(id);
  const hourly = db.config.hat_saatlik_maliyet ?? 10000;
  const nowCost = (20 / 60) * (onRoute ? hourly : (db.config.iscilik_saat_tl ?? 450) * 2);
  return { m, sh, wi, spare, faultHours, nowCost, faultCost: wi.total, saved: Math.max(0, wi.total - nowCost), customers: [...new Set(wi.affected.map((x) => x.w.customer))] };
}
// Öneri: en geç ne zaman (alarm eşiğine gelmeden) ve en uygun ne zaman (hat zaten dururken: ürün değişim ayarı)
export function sensorPlan(id) {
  const sh = sensorHealth(id);
  if (!sh) return null;
  const now = db.minute;
  const m = db.machines[id];
  const margin = 30; // alarmdan önce güvenlik payı
  const deadline = sh.hoursToAlarm != null ? Math.max(now + 20, Math.round(now + sh.hoursToAlarm * 60 - margin)) : now + 4 * 60;
  const plan = simulate();
  const setup = plan.setups.find((x) => x.at > now + 10 && x.at + 20 <= deadline); // ayar sırasında tüm seri hat durur
  const partOk = !m.maint || spareOk(m);
  const slot = setup ? { at: setup.at, why: `ürün değişim ayarı sırasında hat zaten duruyor, ek duruş olmaz` }
    : { at: now, why: `yakın zamanda ürün değişimi yok; 20 dk planlı duruş, plansız arızadan ucuz` };
  return { deadline, slot, partOk, part: m.maint && db.materials[m.maint.part] };
}

export function ask(q) {
  const t = norm(q);
  const has = (...k) => k.some((w) => t.includes(w));
  const a = analyze();
  const b = bestMatch(q);

  if (has('sensör', 'sensor', 'titreşim', 'sıcaklık', 'kestirim', 'önleyici')) {
    const list = Object.keys(db.sensorNow).map(sensorHealth).filter(Boolean).sort((x, y) => (y.level === 'alarm') - (x.level === 'alarm') || (y.level === 'warn') - (x.level === 'warn') || (y.worst.value / y.worst.alarm) - (x.worst.value / x.worst.alarm));
    if (!list.length) return { text: 'Bu fabrikada makine sensör kaydı yok. Durumlar ERP ve operatör bildirimiyle izleniyor.', focus: null };
    const hot = list.filter((x) => x.level === 'warn' || x.level === 'alarm');
    const top = hot[0] || list[0];
    return {
      text: hot.length
        ? hot.map((x) => { const pl = sensorPlan(x.id); return `<b>${db.machines[x.id].name}</b>: ${x.worst.key} ${fmt(x.worst.value, 1)} ${x.worst.unit} (uyarı ${fmt(x.worst.warn, 1)}). Bakım için son saat <b>${clock(pl.deadline)}</b>${db.machines[x.id].prevAt != null ? `; ${clock(db.machines[x.id].prevAt)} için planlandı` : ''}.`; }).join('<br>')
        : `Tüm makinelerin titreşim, sıcaklık ve akımı eşiklerin altında. En yüksek: <b>${db.machines[top.id].name}</b> ${top.worst.key} ${fmt(top.worst.value, 1)} ${top.worst.unit}.`,
      focus: { type: 'machine', id: top.id },
    };
  }
  if (has('ne zaman sipariş', 'sipariş vermeli', 'sipariş zamanı', 'tedarikçi', 'kaç günde', 'satın alma', 'satın alma')) {
    if (b?.kind === 'material') {
      const m = db.materials[b.id];
      const adv = orderAdvice().find((x) => x.code === m.code);
      const opts = supplierOptions(m.code);
      return {
        text: `<b>${m.name}</b> tedarikçileri: ` + opts.map((o) => `${o.supplier} ort. <b>${fmt(o.avg, 1)} gün</b> (${o.n} sipariş, söz ${fmt(o.promised, 1)} gün)`).join('; ') + '. ' +
          (adv ? `Yeni sipariş verilmezse <b>${duration(adv.needAt - db.minute)}</b> sonra biter; en geç <b>${clock(adv.latest)}</b> sipariş verilmeli.` : 'Önümüzdeki 30 gün için yeterli.'),
        buttons: adv && adv.status !== 'ok' ? [{ label: `${fmt(adv.qty)} ${m.unit} sipariş ver (${adv.best.supplier})`, do: 'order', code: m.code, qty: adv.qty, supplier: adv.best.supplier }] : [],
        focus: { type: 'material', code: m.code },
      };
    }
    const adv = orderAdvice().filter((x) => x.status !== 'ok');
    return {
      text: adv.length ? adv.map((x) => `<b>${x.m.name}</b>: ${duration(x.needAt - db.minute)} sonra lazım, ${x.main.supplier} ort. ${fmt(x.main.avg, 1)} günde getiriyor → ${x.status === 'late' ? `<b style="color:var(--red)">geç kalındı</b>${x.alt ? `, ${x.alt.supplier} ${fmt(x.alt.avg, 1)} günde yetiştirir` : ''}` : x.status === 'now' ? '<b>şimdi sipariş ver</b>' : `en geç ${clock(x.latest)}`}`).join('<br>') : 'Önümüzdeki 3 günde sipariş verilmesi gereken malzeme yok.',
      buttons: adv.filter((x) => x.status !== 'soon').slice(0, 3).map((x) => ({ label: `${x.m.name}: ${fmt(x.qty)} ${x.m.unit} (${x.best.supplier})`, do: 'order', code: x.code, qty: x.qty, supplier: x.best.supplier })),
      focus: { purchasing: true },
    };
  }
  if (has('durursa', 'dursa', 'arızalanırsa', 'bozulursa')) {
    const id = b?.kind === 'machine' ? b.id : bottleneck(currentWO()?.product ?? Object.keys(db.products)[0]);
    const h = Number((t.match(/(\d+)\s*(saat|sa)/) || [])[1]) || (has('gün') ? 24 : 4);
    const r = whatIf(id, h);
    return {
      text: `<b>${r.m.name}</b> ${h} saat durursa: ${r.affected.length ? `${r.affected.length} sipariş gecikir (${r.affected.map((x) => x.w.customer).join(', ')})` : 'açık siparişler etkilenmez'}. Tahmini etki <b>${money(r.total)}</b>.`,
      focus: { whatIf: id, hours: h },
    };
  }
  if (has('yatırım', 'alsak', 'eklesek', 'alırsak', 'eklersek')) {
    const list = (db.config.yatirim_adaylari || []).map(investment);
    return { text: list.map((x) => `<b>${x.cand.ad}</b>: ${x.extraUnits > 1 ? `+${fmt(x.extraUnits)} ${db.config.birim_adi}/ay, geri ödeme ${isFinite(x.payback) ? `${fmt(x.payback, 1)} ay` : 'yok'}` : 'darboğaz değişmediği için kapasite artmaz'}`).join('<br>'), focus: { invest: true } };
  }
  if (has('boş kapasite', 'satılabilir', 'ek sipariş', 'kapasite')) {
    const tl = timeline();
    return { text: tl.free30 > 1 ? `Önümüzdeki 30 günde talep tahminine göre ~<b>${fmt(tl.free30)} saat</b> boş kapasite var: yaklaşık <b>${fmt(tl.freeUnits)} ${db.config.birim_adi} ${tl.bestP.name}</b> daha satılabilir.` : 'Önümüzdeki 30 günde hat tam dolu; ek sipariş için kapasite yok.', focus: { time: 14 } };
  }
  if (b?.kind === 'wo') {
    const w = db.workOrders[b.id];
    const o = a.plan.orders.find((x) => x.id === w.id);
    if (!o) return { text: `<b>${w.customer}</b> siparişi (${w.id}) tamamlandı.` };
    const l = a.late.find((x) => x.id === w.id);
    return {
      text: `<b>${w.customer}</b> (${w.id}): ${w.done}/${w.qty} hazır. Plana göre <b>${at(o.end)}</b> biter, termin ${clock(w.due)}. ` +
        (l ? `<b style="color:var(--red)">${duration(l.late)} gecikme riski.</b> ${l.fix ? `Çözüm: ${l.fix.before} siparişinin önüne alınırsa ikisi de yetişir.` : ''}` : `<b style="color:var(--green)">Zamanında yetişir.</b>`),
      buttons: l?.fix ? [{ label: 'Sırayı değiştir', do: 'reseq', seq: l.fix.seq, saved: l.late }] : [],
      focus: { plan: true },
    };
  }
  if (b?.kind === 'material') {
    const m = db.materials[b.id];
    const cells = m.cellIds.filter((id) => db.cells[id].qty > 0);
    const s = a.shortages.find((x) => x.code === m.code);
    const cov = coverageDays(m.code);
    return {
      text: `<b>${m.name}</b> depoda <b>${cells.length} gözde</b> (${cells.join(', ')}), toplam <b>${fmt(materialTotal(m.code), 1)} ${m.unit}</b>. ` +
        (s ? `Mevcut plana göre <b>${at(s.at)}</b> ${s.wo} için yetmeyecek.` : cov != null ? `Yeni sipariş verilmezse ~${cov} gün yeter.` : 'Önümüzdeki 30 gün için yeterli.') + ' Raflarını işaretledim.',
      buttons: s && !s.openPO ? [{ label: `${fmt(s.qty)} ${m.unit} sipariş ver (${s.best?.supplier ?? m.supplier})`, do: 'order', code: m.code, qty: s.qty, supplier: s.best?.supplier }] : [],
      focus: { type: 'material', code: m.code },
    };
  }
  if (b?.kind === 'machine') {
    const m = db.machines[b.id];
    const downs = Object.entries(m.downs).map(([k, v]) => `${k} ${v} dk`).join(', ');
    return { text: `<b>${m.name}</b>: ${STATUS[m.status].label.toLocaleLowerCase('tr-TR')}${m.stopReason ? ` (${m.stopReason})` : ''}. Bugünkü duruşları: ${downs || 'yok'}. Sonraki periyodik bakım: ${m.maint ? clock(maintDue(m)) : '—'}.`, focus: { type: 'machine', id: m.id } };
  }
  if (has('gecik', 'termin', 'yetiş', 'teslim')) {
    const parts = a.plan.orders.map((o) => `${db.workOrders[o.id].customer}: ${clock(o.end)} ${o.late > 0 ? `<b style="color:var(--red)">(${duration(o.late)} geç)</b>` : '✓'}`);
    const fix = a.late.find((l) => l.fix);
    return {
      text: (a.late.length ? `<b>${a.late.length} sipariş</b> gecikme riski taşıyor.` : 'Tüm siparişler zamanında yetişiyor.') + '<br>' + parts.join('<br>'),
      buttons: fix ? [{ label: `Sırayı değiştir (${db.workOrders[fix.id].customer} yetişsin)`, do: 'reseq', seq: fix.fix.seq, saved: fix.late }] : [],
      focus: { plan: true },
    };
  }
  if (has('bakım', 'yedek', 'parça')) {
    return { text: a.maint.length ? a.maint.map((x) => `<b>${x.m.name}</b>: bakım ${clock(x.due)}, ${x.part.name} ${x.ok ? 'depoda var ✓' : x.po ? 'siparişte' : '<b style="color:var(--red)">depoda yok</b>'}`).join('<br>') : 'Önümüzdeki 3 günde periyodik bakım yok.', focus: { view: 'uretim' } };
  }
  if (has('eksik', 'bit', 'yeter', 'malzeme', 'stok')) {
    if (!a.shortages.length) return { text: 'Mevcut üretim planı için tüm malzemeler yeterli.', focus: { view: 'depo' } };
    return {
      text: a.shortages.map((s) => `<b>${s.m.name}</b>: ${at(s.at)} ${s.wo} için bitecek${s.openPO ? ' (sipariş yolda)' : ''}.`).join('<br>'),
      buttons: a.shortages.filter((s) => !s.openPO).map((s) => ({ label: `${s.m.name}: ${fmt(s.qty)} ${s.m.unit} sipariş`, do: 'order', code: s.code, qty: s.qty })),
      focus: { type: 'material', code: a.shortages[0].code },
    };
  }
  if (has('ölü', 'hareketsiz', 'sermaye', 'bağlı', 'atıl')) {
    const d = deadStock();
    return { text: `${DEAD_DAYS}+ gündür hareket görmeyen <b>${d.list.length} malzemede ${money(d.value)}</b> bağlı: ${d.list.map((x) => `${x.m.name} (${x.m.idleDays} gün)`).join(', ')}.`, focus: { cells: d.list.flatMap((x) => x.m.cellIds) } };
  }
  if (has('dur', 'arıza', 'duruş', 'neden')) {
    const l = lineSummary();
    const stops = Object.entries(l.stops).map(([k, v]) => `${k} ${v} dk`).join(', ');
    return { text: `Hat şu an ${l.running ? '<b>çalışıyor</b>' : `<b>duruyor</b> (${l.reason})`}. Bu vardiya duruş: ${l.stopMin} dk${stops ? ` (${stops})` : ''}.`, focus: { view: 'uretim' } };
  }
  if (has('üretim', 'üretti', 'ürün', 'kaç', 'adet', 'koli')) {
    const l = lineSummary();
    return { text: `Bugün <b>${db.producedToday} ${db.config.birim_adi}</b> üretildi. Şu an ${l.wo ? `${l.wo.id} (${l.wo.customer}) üretiliyor, saatte ${fmt(l.rate, 1)}` : 'açık iş emri yok'}.`, focus: { view: 'uretim' } };
  }
  if (has('sevk', 'kamyon', 'tır', 'rampa')) {
    return { text: Object.values(db.shipments).map((s) => `Rampa ${s.dock}: ${s.status === 'empty' ? 'boş' : `${s.customer} — ${s.status === 'ready' ? '<b>sevke hazır</b>' : s.status === 'loading' ? `%${Math.round(s.progress * 100)} yüklendi` : 'yolda'}`}`).join('<br>'), focus: { view: 'sevkiyat' } };
  }
  const ex = ['Geciken sipariş var mı?', 'Bugün kaç ürün çıktı?', 'Boş kapasite var mı?', 'Bakımlar ne durumda?', 'Ne zaman sipariş vermeliyim?'];
  return { text: `Bunu henüz cevaplayamıyorum. Makine, malzeme ya da müşteri adı yazarsan aramada bulurum. Şunları da sorabilirsin:<div class="qx">${ex.map((q) => `<button class="q" data-q="${q}">${q}</button>`).join('')}</div>` };
}
export { dayName };

// ═════════════════════════════════════════════════════════════
//  DEPARTMANLAR ARASI KOORDİNASYON
// ═════════════════════════════════════════════════════════════

// Makine güvenilirliği: ERP bakım modülündeki arıza kayıtlarından (son 90 gün)
export function reliability(id) {
  const m = db.machines[id];
  const since = db.minute - 90 * 1440;
  const h = db.faultHistory.filter((f) => f.machine === id && f.at > since);
  const total = h.reduce((a, f) => a + f.dur, 0);
  const reasons = Object.entries(h.reduce((a, f) => ((a[f.reason] = (a[f.reason] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
  const part = m?.maint ? db.materials[m.maint.part] : null;
  return {
    m, count: h.length, mttr: h.length ? total / h.length : 0, avail: Math.max(0.5, 1 - total / (90 * 1440)),
    topReason: reasons[0]?.[0], spare: m ? (m.maint ? spareOk(m) : true) : true, part,
    spareLead: part ? leadStats(part.code).avg : 0,
  };
}
// Seri hatta bir ürünün rotasındaki tüm makinelerin birlikte çalışır olma olasılığı
export function routeAvailability(product) {
  return routeOf(product).reduce((a, id) => a * reliability(id).avail, 1);
}

// ── Satış taahhüt kontrolü (Capable-to-Promise) ──────────────
// "Bu müşteriye bu miktarı bu tarihte söz verebilir miyim?"
export function ctp({ customer, product, qty, due }) {
  const now = db.minute;
  const id = '__YENI__';
  const p = db.products[product];
  if (!p || !(productRate(product) > 0)) return { error: `${p?.name ?? product} için geçerli rota yok; teslim tarihi hesaplanamaz.` };
  const wo = { id, customer, product, qty, done: 0, unit: 0, due, penalty: 1 };
  const extra = { [id]: wo };
  const base = simulate();
  const own = (sim) => sim.orders.find((x) => x.id === id);

  // 1) Sıraya en sona eklenirse (kimse etkilenmez)
  const seqEnd = [...db.sequence, id];
  const opt = own(simulate(seqEnd, { extra }));
  const risky = own(simulate(seqEnd, { extra, risk: true }));

  // 2) Arıza tamponu: rotada sık arızalanan makinelerin bir arızası
  const rel = routeOf(product).map((mid) => reliability(mid));
  const buffer = Math.max(0, ...rel.filter((r) => r.count >= 2).map((r) => r.mttr));
  const weak = rel.filter((r) => r.count >= 3).sort((a, b) => b.count - a.count);
  const spareRisks = rel.filter((r) => r.count >= 2 && !r.spare);

  // 3) Malzeme: mevcut planın tükettiğinden sonra kalan + yoldaki siparişler
  const perSafe = 60 / productRate(product) / routeAvailability(product);
  const fromStock = Math.min(qty, ...p.bom.map((b) => Math.floor(Math.max(0, base.stockAfter[b.code] ?? 0) / b.qty)));
  // Eksik malzeme en geç ne zaman fabrikada olmalı? (termin − kalan üretim süresi − arıza tamponu)
  const needBy = due - buffer - (qty - fromStock) * perSafe;
  const mats = p.bom.map((b) => {
    const need = b.qty * qty;
    const left = Math.max(0, base.stockAfter[b.code] ?? 0);
    const short = Math.max(0, need - left);
    // O ana güvenle yetiştiren tedarikçi (geçmiş teslimlerin %80'i): önce ana tedarikçi, yoksa en hızlı alternatif
    const opts = supplierOptions(b.code, needBy).sort((x, y) => x.p80 - y.p80);
    const st = opts.find((o) => o.main && o.safe) || opts.find((o) => o.safe) || opts[0] || leadStats(b.code);
    return { b, m: db.materials[b.code], need, left, short, st, ready: now + st.p80 * 1440 };
  });
  const matIssues = mats.filter((x) => x.short > 0.001);
  const matReady = matIssues.length ? Math.max(...matIssues.map((x) => x.ready)) : now;

  let safeEnd = risky.end + (risky.end - now > 600 ? buffer : 0);
  if (matIssues.length) safeEnd = Math.max(safeEnd, matReady + (qty - fromStock) * perSafe);
  // Termine kadar güvenle kaç adet yetişir?
  let unitsSafe = Math.max(0, Math.min(qty, Math.floor((due - buffer - risky.start) / perSafe)));
  if (matIssues.length) unitsSafe = Math.min(unitsSafe, fromStock + Math.max(0, Math.floor((due - buffer - matReady) / perSafe)));

  // 4) Öncelik verilirse (termine göre araya girer) kim etkilenir?
  let pos = db.sequence.findIndex((x) => db.workOrders[x].done < db.workOrders[x].qty && db.workOrders[x].due > due);
  if (pos < 0) pos = db.sequence.length;
  const seqPrio = [...db.sequence];
  seqPrio.splice(pos, 0, id);
  const prioSim = simulate(seqPrio, { extra, risk: true });
  const prio = own(prioSim);
  const prioEnd = prio.end + (prio.end - now > 600 ? buffer : 0);
  const impact = prioSim.orders.filter((x) => x.id !== id).map((x) => {
    const b = base.orders.find((y) => y.id === x.id);
    return { ...x, w: db.workOrders[x.id], delta: x.end - b.end, newlyLate: x.late > 0 && b.late <= 0, cust: db.customers[db.workOrders[x.id].customer] };
  }).filter((x) => x.delta > 1);
  // Sıranın sonuna zaten giriyorsa "öncelik" bir şey değiştirmez
  const prioOk = pos < db.sequence.length && prioEnd <= due && (!matIssues.length || matReady <= due);

  const verdict = safeEnd <= due ? 'ok' : opt.end <= due && (!matIssues.length || matReady <= due) ? 'risky' : 'no';
  return {
    wo, verdict, optEnd: opt.end, safeEnd, buffer, unitsSafe, weak, spareRisks, mats, matIssues, matReady,
    prio: { pos, end: prioEnd, ok: prioOk, impact, newlyLate: impact.filter((x) => x.newlyLate) }, routeAvail: routeAvailability(product),
  };
}

// ── Olaylar: kök neden + etki zinciri + departman görevleri ──
const deptName = (d) => db.depts[d]?.name ?? d;
let incCache = null, incAt = -1, incSig = '';
export function incidents(A = analyze()) {
  const sig = `${db.minute}|${db.sequence.join()}|${Object.values(db.machines).map((m) => m.status).join()}|${db.purchaseOrders.length}`;
  if (incCache && sig === incSig) return incCache;
  const now = db.minute;
  const base = A.plan;
  const noDown = simulate(db.sequence, { ignoreDown: true });
  const noMat = simulate(db.sequence, { ignoreMaterial: true });
  const cap = capacity();
  const hourly = db.config.hat_saatlik_maliyet ?? 10000;
  const value = (w) => w.qty * db.products[w.product].price;
  const penaltyOf = (w, lateMin) => (Math.max(0, lateMin) / 1440) * (w.penalty / 100) * value(w);
  const groups = {};

  base.orders.forEach((o) => {
    if (o.late <= 0) return;
    const w = db.workOrders[o.id];
    const nd = noDown.orders.find((x) => x.id === o.id);
    const nm = noMat.orders.find((x) => x.id === o.id);
    const route = routeOf(w.product);
    const down = Object.values(db.machines).filter((m) => route.includes(m.id) && (m.status === 'fault' || m.status === 'maintenance' || (m.status === 'idle' && !m.waitingFor)));
    let cause;
    const fixable = A.late.some((l) => l.id === o.id && l.fix);
    // Kök neden önceliği: hattı ŞU AN durduran şey neyse odur (kaybedilen süre geri gelmez, karşı senaryo bunu göremez)
    const waitingMat = route.some((id) => db.machines[id]?.waitingFor);
    if (down.length && (down.some((m) => m.status === 'idle') || (nd && nd.late <= 0))) cause = 'ariza';
    else if (waitingMat || (nm && nm.late <= 0)) cause = 'malzeme';
    else cause = fixable ? 'siralama' : 'kapasite';
    const key = cause === 'ariza' ? `ariza-${Object.values(db.machines).filter((m) => m.status !== 'running').map((m) => m.id).join('-')}` : cause === 'malzeme' ? `malzeme-${A.shortages.map((x) => x.code).join('-')}` : cause;
    const g = (groups[key] ||= { key, cause, down: [], orders: [] });
    down.forEach((m) => { if (!g.down.includes(m)) g.down.push(m); });
    // "sorun olmasaydı" bitiş: arıza/malzeme için karşı senaryo, sıralama/kapasite için termin
    const cf = cause === 'ariza' ? nd?.end : cause === 'malzeme' ? nm?.end : null;
    // Karşı senaryo fark göstermiyorsa (süre zaten kaybedildi) gecikmenin tamamı bu nedene yazılır → ₺0 görünmez
    const clean = cf != null && cf < o.end - 1 ? cf : Math.min(o.end, w.due);
    g.orders.push({ ...o, w, cust: db.customers[w.customer], short: Math.max(0, w.qty - o.byDue), cleanEnd: clean });
  });

  const list = Object.values(groups).map((g) => {
    const cmp = g.cause === 'ariza' ? noDown : g.cause === 'malzeme' ? noMat : base;
    const unit = db.config.birim_adi || 'adet';
    const lostMin = Math.max(0, base.end - cmp.end);
    const lostUnits = Math.round((lostMin / 60) * (lineSummary().rate || 0));
    const others = base.orders.filter((o) => !g.orders.some((x) => x.id === o.id)).map((o) => ({ o, w: db.workOrders[o.id], delta: o.end - (cmp.orders.find((x) => x.id === o.id)?.end ?? o.end) })).filter((x) => x.delta > 30);
    const penalty = g.orders.reduce((a, x) => a + penaltyOf(x.w, x.late) - penaltyOf(x.w, x.cleanEnd - x.w.due), 0);
    const money = (lostMin / 60) * hourly + penalty;
    const main = [...g.orders].sort((a, b) => ('ABC'.indexOf(a.cust?.priority ?? 'B') - 'ABC'.indexOf(b.cust?.priority ?? 'B')) || b.short - a.short)[0];
    const chain = [];
    const acts = [];
    if (g.cause === 'ariza') {
      g.down.forEach((m) => {
        const r = reliability(m.id);
        const po = r.part && db.purchaseOrders.find((p) => p.code === r.part.code && p.status !== 'Teslim alındı');
        const state = m.status === 'fault' ? `arızalı (${m.stopReason})` : m.status === 'maintenance' ? `bakımda (${m.maintenanceLeft} dk)` : 'başlatılmamış';
        chain.push({ dept: m.status === 'idle' ? 'uretim' : 'bakim', text: `${m.name} ${state}.${m.status === 'fault' && r.part ? (r.spare ? ` Yedek parça depoda var.` : po ? ` Yedek parça siparişte (${clock(po.expected)}).` : ` <b>Yedek parça yok</b>, ${r.part.supplier} ort. ${fmt(r.spareLead, 1)} günde getiriyor.`) : ''}` });
        if (m.status === 'fault' && !m.waitingSpare) acts.push({ dept: 'bakim', text: r.spare || !r.part ? `${m.name} onarımını hemen başlat (parça depoda).` : `${r.part.name} için acil parça siparişi ver; gelir gelmez onarım.`, label: r.spare || !r.part ? 'Onarımı başlat' : 'Acil parça siparişi', run: { do: 'resolve', id: m.id } });
        if (m.status === 'fault' && po && !po.expedited) acts.push({ dept: 'satinalma', text: `${r.part.name} siparişi (${po.id}) için tedarikçiden acil teslim iste.`, label: 'Acil teslim iste', run: { do: 'expedite', id: po.id } });
        if (m.status === 'idle') acts.push({ dept: 'uretim', text: `${m.name} makinesini başlat.`, label: 'Makineyi başlat', run: { do: 'start', id: m.id } });
      });
    } else if (g.cause === 'malzeme') {
      A.shortages.forEach((x) => {
        chain.push({ dept: 'satinalma', text: `${x.m.name} ${at(x.at)} bitiyor${x.openPO ? `; sipariş yolda ama ${x.wait > 0 ? `${duration(x.wait)} geç geliyor` : 'yetişiyor'}` : '; sipariş verilmedi'}.` });
        if (!x.openPO) acts.push({ dept: 'satinalma', text: `${x.m.name}: ${fmt(x.qty)} ${x.m.unit} sipariş ver (${x.best.supplier}, ort. ${fmt(x.best.avg * 24, 1)} saat).`, label: 'Sipariş ver', run: { do: 'order', code: x.code, qty: x.qty, supplier: x.best.supplier } });
        else if (!x.openPO.expedited) acts.push({ dept: 'satinalma', text: `${x.m.name} siparişi için acil teslim iste.`, label: 'Acil teslim iste', run: { do: 'expedite', id: x.openPO.id } });
      });
    } else if (g.cause === 'siralama') {
      chain.push({ dept: 'uretim', text: `Mevcut üretim sırasıyla bu sipariş geç kalıyor; kapasite yeterli, sıra değişikliği çözüyor.` });
    } else {
      const hoursNeeded = base.orders.reduce((a, o) => a + (o.end - o.start), 0) / 60;
      chain.push({ dept: 'satis', text: `Taahhüt edilen siparişler kapasiteyi aşıyor: açık işler ~${fmt(hoursNeeded)} saat, hat doluluğu %${fmt(cap.util * 100)}. Kaybedilen süre ve mevcut taahhütlerle bu termin artık yetişmiyor; müşteriyle yeni termin veya kısmi teslim konuşulmalı.` });
    }
    if (lostMin > 1) chain.push({ dept: 'uretim', text: `Hat yaklaşık <b>${duration(lostMin)}</b> kayıp yaşayacak → ~${fmt(lostUnits)} ${db.config.birim_adi || 'adet'} daha az üretim.` });
    g.orders.forEach((x) => chain.push({ dept: 'satis', text: `<b>${x.w.customer}</b>${x.cust?.priority === 'A' ? ' (A müşteri)' : ''}: termine kadar ${fmt(x.w.qty)} ${unit} yerine ${x.byDue > 0 ? `<b>yalnızca ${fmt(x.byDue)} ${unit}</b> hazır olur` : '<b>hiçbiri hazır olmaz</b>'}; tamamı ${duration(x.late)} geç (${clock(x.end)}).` }));
    if (others.length) chain.push({ dept: 'uretim', text: `Diğer müşteriler de kayıyor: ${others.map((x) => `${x.w.customer} +${duration(x.delta)}`).join(', ')}.` });
    chain.push({ dept: 'sevkiyat', text: `Araç randevuları kaydırılmalı: ${g.orders.map((x) => `${x.w.customer} → ${clock(x.end)}`).join(', ')}.` });
    chain.push({ dept: 'yonetim', text: `Tahmini maliyet: <b>${money_(money)}</b> (duruş + sözleşme cezası).` });

    // Çözüm görevleri
    const fix = A.late.find((l) => g.orders.some((x) => x.id === l.id) && l.fix);
    if (fix) acts.push({ dept: 'uretim', text: `Sırayı değiştir: ${fix.fix.before} önüne alınırsa ${db.workOrders[fix.id].customer} yetişir.`, label: 'Sırayı değiştir', run: { do: 'reseq', seq: fix.fix.seq, saved: fix.late } });
    const splittable = main && main.short > 0 && main.byDue - main.w.done >= Math.max(1, main.w.qty * 0.1);
    if (splittable) {
      const second = Math.ceil((main.end + 60) / 60) * 60;
      acts.push({ dept: 'satis', text: `${main.w.customer} için kısmi teslim öner: <b>${fmt(main.byDue)} adet ${clock(main.w.due)}</b>, kalan ${fmt(main.w.qty - main.byDue)} adet ${clock(second)}.`, label: 'Kısmi teslimle güncelle', run: { do: 'split', id: main.id, first: main.byDue, due: second } });
    }
    if (!fix || g.cause !== 'siralama') g.orders.filter((x) => x !== main || !splittable).forEach((x) => {
      const nd = Math.ceil((x.end + 60) / 60) * 60;
      acts.push({ dept: 'satis', text: `${x.w.customer} için yeni termin bildir: ${clock(nd)}.`, label: 'Yeni termini bildir', run: { do: 'inform', id: x.id, due: nd } });
    });
    acts.push({ dept: 'sevkiyat', text: `Etkilenen siparişlerin araç randevularını yeni bitiş saatlerine göre kaydır.`, label: null });
    if (g.cause === 'kapasite') acts.push({ dept: 'yonetim', text: `Ek vardiya / fason üretim değerlendir; satışa kapasite tablosunu paylaş.`, label: null });

    const more = g.orders.length > 1 ? ` (+${g.orders.length - 1} sipariş)` : '';
    const titleOrder = !main ? 'Siparişler gecikecek' : main.byDue > 0 ? `${main.w.customer}: ${fmt(main.w.qty)} ${unit} yerine ${fmt(main.byDue)} ${unit} yetişecek${more}` : `${main.w.customer}: ${fmt(main.w.qty)} ${unit} termine yetişmeyecek${more}`;
    const causeTxt = g.cause === 'ariza' ? `${g.down.map((m) => m.name).join(', ')} ${g.down.some((m) => m.status === 'fault') ? 'arızası' : g.down.every((m) => m.status === 'idle') ? 'başlatılmadı' : 'duruşu'}` : g.cause === 'malzeme' ? 'malzeme eksikliği' : g.cause === 'siralama' ? 'üretim sıralaması' : 'kapasite yetmiyor';
    return { key: g.key, cause: g.cause, down: g.down.map((m) => m.id), causeTxt, title: titleOrder, orders: g.orders, others, chain, acts, money, lostMin, depts: [...new Set([...chain.map((c) => c.dept), ...acts.map((a) => a.dept)])] };
  });
  incCache = list; incSig = sig; incAt = now;
  return list;
}

// ── Öngörü: henüz olmadı ama olursa siparişleri vurur ────────
export function risks(A = analyze()) {
  const now = db.minute;
  const out = [];
  const lateIds = new Set(A.late.map((l) => l.id));
  const open = A.plan.orders.filter((o) => !lateIds.has(o.id));
  Object.values(db.machines).forEach((m) => {
    if (m.status !== 'running') return;
    const sh = sensorHealth(m.id);
    if (sh && (sh.level === 'warn' || sh.level === 'alarm')) {
      const imp = sensorImpact(m.id);
      const pl = sensorPlan(m.id);
      const planned = m.prevAt != null;
      const val = `${sh.worst.key} ${fmt(sh.worst.value, 1)} ${sh.worst.unit}`;
      out.push({
        key: `risk-sensor-${m.id}`, m, kind: 'sensor', health: sh, impact: imp, plan: pl, planned,
        title: planned ? `${m.name}: önleyici bakım ${clock(m.prevAt)} için planlandı` : `${m.name}: ${sh.worst.key} artıyor, bakım zamanı`,
        sum: planned ? `${m.prevBy ?? 'Bakım şefi'} planladı${pl.partOk ? '' : ' · parça bekleniyor'} · arıza olursa ${money_(imp.faultCost)}`
          : `Bakım için son saat ${clock(pl.deadline)} · şimdi ${money_(imp.nowCost)}, arıza olursa ${money_(imp.faultCost)}`,
        text: `Reybex sensörü: ${val} (normali ${fmt(sh.worst.base, 1)}, uyarı eşiği ${fmt(sh.worst.warn, 1)}). ${sh.hoursToAlarm != null ? `Bu eğilimle yaklaşık <b>${fmt(sh.hoursToAlarm, 1)} saat</b> içinde alarm eşiğine gelir.` : ''}<br><br>`
          + `<b>Öneri:</b> önleyici bakım için son saat <b>${clock(pl.deadline)}</b> (alarm eşiğinden 30 dk önce). En uygun zaman <b>${pl.slot.at <= db.minute + 5 ? 'şimdi' : clock(pl.slot.at)}</b>: ${pl.slot.why}. ${pl.partOk ? 'Gereken parça depoda.' : `${pl.part?.name} depoda yok; parça siparişi de bakım şefine iletilir.`}<br><br>`
          + `Şimdi 20 dk bakım ≈ <b>${money_(imp.nowCost)}</b>. Arıza olursa hat ~${fmt(imp.faultHours, 1)} saat durur, tahmini etki <b>${money_(imp.faultCost)}</b>${imp.customers.length ? ` (${imp.customers.join(', ')})` : ''}. Makineye merkezden müdahale edilmez: öneri bakım şefine iletilir, şef planlar, sistem takip eder.`,
        acts: [{ dept: 'bakim', text: `${m.name}: ${val}. Önleyici bakımı ${pl.slot.at <= db.minute + 5 ? 'hemen' : clock(pl.slot.at)} planla (en geç ${clock(pl.deadline)}).`, label: planned ? null : 'Bakımı planla', run: { do: 'preventive', id: m.id, at: pl.slot.at, deadline: pl.deadline } }],
      });
    }
    const r = reliability(m.id);
    if (r.count < 2) return;
    const uses = open.filter((o) => routeOf(db.workOrders[o.id].product).includes(m.id));
    if (!uses.length) return;
    // a) Yedek parça yoksa bir arıza günler sürer
    if (!r.spare && r.part) {
      const po = db.purchaseOrders.find((p) => p.code === r.part.code && p.status !== 'Teslim alındı');
      if (po) return;
      const wi = whatIf(m.id, r.spareLead * 24 + 0.5);
      if (!wi.affected.length) return;
      out.push({
        key: `risk-spare-${m.id}`, m, r, kind: 'spare',
        title: `${m.name} arızalanırsa ${fmt(r.spareLead, 1)} gün durur`,
        sum: `Yedek parça depoda yok · ${wi.affected.length} sipariş etkilenir`,
        text: `Son 90 günde ${r.count} kez arızalandı (ort. ${fmt(r.mttr)} dk, en sık: ${r.topReason}). ${r.part.name} depoda yok; arıza olursa parça ${fmt(r.spareLead, 1)} günde gelir → ${wi.affected.length} sipariş gecikir (${wi.newlyLate.map((x) => x.w.customer).join(', ') || 'tampon eriyor'}), etki ~${money_(wi.total)}.`,
        acts: [
          { dept: 'satinalma', text: `${r.part.name}: yedek olarak şimdi sipariş ver.`, label: 'Yedek parçayı sipariş et', run: { do: 'order', code: r.part.code, qty: Math.max(2, (m.maint?.qty ?? 1) * 2) } },
          { dept: 'bakim', text: `${m.name}: önleyici kontrol (${r.topReason}).`, label: null },
          { dept: 'satis', text: `${uses.map((o) => db.workOrders[o.id].customer).join(', ')} siparişleri ${m.name}'den geçiyor; risk bilgisi.`, label: null },
        ],
      });
    }
  });
  // b) Termin tamponu, rotasındaki tek bir arızadan kısa (sipariş başına tek uyarı)
  open.forEach((o) => {
    const w = db.workOrders[o.id];
    const slack = o.due - o.end;
    if (slack < 0) return;
    const rs = routeOf(w.product).map((id) => reliability(id)).filter((r) => r.count >= 2 && r.m.status === 'running' && slack < r.mttr * 1.5).sort((a, b) => b.count - a.count);
    if (!rs.length) return;
    const top = rs[0];
    out.push({
      key: `risk-slack-${o.id}`, kind: 'slack', order: o, m: top.m, r: top,
      title: `${w.customer} siparişi tek arızada gecikebilir`,
      sum: `Sadece ${duration(slack)} pay var · ${top.m.name} sık arızalanıyor`,
      text: `Termin ${clock(w.due)}, tahmini bitiş ${clock(o.end)}. Rotasındaki makineler son 90 günde sık arızalandı: ${rs.map((r) => `${r.m.name} ${r.count} kez (ort. ${fmt(r.mttr)} dk)`).join(', ')}. Tek bir arıza termini kaçırır.`,
      acts: [
        { dept: 'bakim', text: `${rs.map((r) => r.m.name).join(', ')}: vardiya başında önleyici kontrol${top.part ? `, ${top.part.name} hazır tut` : ''}.`, label: null },
        { dept: 'satis', text: `${w.customer} için olası gecikme senaryosu hazırla (kısmi teslim seçeneği).`, label: null },
        { dept: 'uretim', text: `${w.id} üretimini yakından izle; arıza olursa sıra değişikliği hazır.`, label: null },
      ],
    });
  });
  return out;
}
const money_ = (n) => money(n);
