// ─────────────────────────────────────────────────────────────
//  Departmanlar arası bilgi gecikmesi ve maliyeti
//  Her makine arızası için zaman çizelgesi tutulur (gerçekleşen zaman damgaları):
//    arıza → her departmanın haberdar olması (mesaj) → üstlenme → aksiyon → çözülme
//  Karşılaştırma: "herkes arıza anında haberdar olup standart tepki süresinde
//  (fabrika.json → standart_tepki_dk, varsayılan 15 dk) harekete geçseydi".
//  Fark = bilgi gecikmesinin maliyeti:
//    · Kritik aksiyon (onarım ya da yedek parça siparişi) geç başladı →
//      hat o kadar uzun durdu (hat saatlik maliyeti) + ek sözleşme cezası
//    · Satış haberdar olmadan yeni sipariş kabul etti → o siparişlerin ek cezası
//  Zaman damgaları gerçekleşen, ₺ değerleri tahminidir.
// ─────────────────────────────────────────────────────────────
import { db, spareOk, routeOf, currentWO } from './erp.js';
import { simulate } from './planner.js';

export const DEPT_ORDER = ['uretim', 'bakim', 'satinalma', 'depo', 'satis', 'sevkiyat', 'yonetim'];
const STD = () => db.config.standart_tepki_dk ?? 15;
const hourly = () => db.config.hat_saatlik_maliyet ?? 10000;
const value = (w) => w.qty * (db.products[w.product]?.price ?? 0);
const penaltyOf = (w, lateMin) => (Math.max(0, lateMin) / 1440) * ((w.penalty ?? 1) / 100) * value(w);
const penaltyTotal = (plan) => plan.orders.reduce((s, o) => s + (db.workOrders[o.id] ? penaltyOf(db.workOrders[o.id], o.late) : 0), 0);

// Açık arıza olaylarını kaydet / güncelle; makine çalışmaya dönünce olay kapanır
export function trackFaults(INC = []) {
  const now = db.minute;
  Object.values(db.machines).forEach((m) => {
    if (m.faultAt == null) return;
    const key = `ariza-${m.id}-${m.faultAt}`;
    const rec = (db.incidentLog[key] ||= { key, machine: m.id, name: m.name, reason: m.stopReason, occurredAt: m.faultAt, detectedAt: m.faultAt, depts: { bakim: {}, uretim: {}, satis: {}, sevkiyat: {} }, actions: [], orders: [], resolvedAt: null, final: null, spareAtStart: !m.maint || spareOk(m) });
    INC.filter((i) => i.down?.includes(m.id) || String(i.key || '').split('-').includes(m.id) || i.orders?.some((o) => routeOf(db.workOrders[o.id]?.product).includes(m.id))).forEach((i) => {
      i.orders.forEach((o) => { if (!rec.orders.includes(o.id)) rec.orders.push(o.id); });
      i.depts.forEach((d) => (rec.depts[d] ||= {}));
    });
    sync(rec, m);
    rec.last = lagCost(rec);
  });
  Object.values(db.incidentLog).forEach((rec) => {
    const m = db.machines[rec.machine];
    if (rec.resolvedAt || (m && m.faultAt === rec.occurredAt)) return;
    rec.resolvedAt = now;
    rec.final = rec.last ? { ...rec.last, resolved: true, end: now } : null;
  });
}

function act(rec, dept, label, at) {
  if (at == null || rec.actions.some((a) => a.dept === dept && a.label === label)) return;
  rec.actions.push({ dept, label, at });
  const x = (rec.depts[dept] ||= {});
  if (x.actedAt == null || at < x.actedAt) x.actedAt = at;
}
function sync(rec, m) {
  // Mesajlar: inc:<olay anahtarı>:<departman> → olay anahtarı bu makineyi içeriyorsa bu arızaya aittir
  db.messages.forEach((msg) => {
    if (msg.at < rec.occurredAt) return;
    const [kind, key, dept] = msg.ref?.split(':') ?? [];
    const faultMsg = msg.ref === `fault:${rec.machine}:${rec.occurredAt}`;
    const mine = kind === 'inc' && (key?.split('-').includes(rec.machine) || msg.title?.includes(rec.name) || msg.text?.includes(rec.name));
    if (!mine && !faultMsg && !(msg.ref?.startsWith('req-') && msg.title?.includes(rec.name))) return;
    const d = faultMsg ? msg.to : mine ? dept : msg.to;
    const x = (rec.depts[d] ||= {});
    if (x.notifiedAt == null || msg.at < x.notifiedAt) x.notifiedAt = msg.at;
    if (msg.ack && (x.ackAt == null || msg.ackAt < x.ackAt)) x.ackAt = msg.ackAt;
  });
  // Aksiyonlar ERP kayıtlarından okunur
  if (m.repairAt != null) act(rec, 'bakim', m.waitingSpare ? 'Yedek parça talep edildi' : 'Onarım başladı', m.repairAt);
  const part = m.maint?.part;
  const po = part && db.purchaseOrders.find((p) => p.code === part && (p.orderedAt ?? p.at ?? 0) >= rec.occurredAt);
  if (po) act(rec, 'satinalma', 'Yedek parça siparişi', po.orderedAt ?? po.at ?? db.minute);
  rec.orders.forEach((id) => { const w = db.workOrders[id]; if (w?.informedAt != null && w.informedAt >= rec.occurredAt) act(rec, 'satis', 'Müşteri bilgilendirildi', w.informedAt); });
}

const cache = new Map();
export function lagCost(rec) {
  if (!rec) return null;
  if (rec.final) return rec.final;
  const ck = `${db.minute}|${db.messages.length}|${rec.actions.length}|${db.sequence.length}|${db.purchaseOrders.length}`;
  if (cache.get(rec.key)?.ck === ck) return cache.get(rec.key).res;
  const now = db.minute, d0 = rec.detectedAt, std = STD(), end = rec.resolvedAt ?? now;
  const m = db.machines[rec.machine];

  // Departman kulvarları
  const depts = DEPT_ORDER.filter((d) => rec.depts[d] && (d !== 'yonetim' || rec.depts[d].notifiedAt != null)).map((d) => {
    const x = rec.depts[d];
    const respond = x.actedAt ?? x.ackAt ?? null;
    return {
      d, notified: x.notifiedAt ?? null, acked: x.ackAt ?? null, acted: x.actedAt ?? null,
      hasTask: rec.actions.some((a) => a.dept === d) || d === 'bakim' || (d === 'satinalma' && !rec.spareAtStart),
      totalLag: Math.max(0, (respond ?? end) - (d0 + std)),
      state: x.actedAt != null ? 'done' : x.ackAt != null ? 'acked' : x.notifiedAt != null ? 'waiting' : 'unaware',
    };
  });

  // 1) Kritik aksiyon: parça depodaysa onarımın başlaması, değilse yedek parça siparişi
  const critical = rec.spareAtStart ? 'bakim' : 'satinalma';
  const chainStd = rec.spareAtStart ? std : std * 2; // bakım parça ister → satın alma sipariş verir
  const actedAt = rec.depts[critical]?.actedAt ?? null;
  const rootLagMin = Math.max(0, (actedAt ?? end) - (d0 + chainStd));
  const onLine = !!m && (routeOf(currentWO()?.product).includes(m.id) || rec.orders.some((id) => routeOf(db.workOrders[id]?.product).includes(m.id)));
  const comps = [];
  let lostCost = 0, penDelta = 0;
  if (rootLagMin > 0 && onLine) {
    lostCost = (rootLagMin / 60) * hourly();
    // Ek sözleşme cezası: makine hâlâ duruyorsa, Δ dakika erken dönseydi plan ne olurdu?
    if (m.status !== 'running') penDelta = Math.max(0, penaltyTotal(simulate()) - penaltyTotal(simulate(db.sequence, { shift: { [m.id]: rootLagMin } })));
    comps.push({ dept: critical, kind: 'root', label: critical === 'bakim' ? 'Onarım geç başladı, hat daha uzun durdu' : 'Yedek parça siparişi geç verildi, hat daha uzun durdu', minutes: rootLagMin, amount: lostCost + penDelta });
  }
  // 2) Satış habersizken yeni sipariş kabul etti
  const aware = rec.depts.satis?.ackAt ?? rec.depts.satis?.notifiedAt ?? end;
  const blind = Object.values(db.workOrders).filter((w) => w.createdAt != null && w.createdAt > d0 && w.createdAt < aware && w.done < w.qty);
  if (blind.length) {
    const actual = simulate();
    const without = simulate(db.sequence.filter((id) => !blind.some((b) => b.id === id)));
    const blindCost = Math.max(0, penaltyTotal(actual) - penaltyTotal(without));
    comps.push({ dept: 'satis', kind: 'blind', label: `Satış arızadan habersizken ${blind.length} sipariş kabul etti (${blind.map((b) => b.customer).join(', ')})`, amount: blindCost, orders: blind.map((b) => b.id) });
  }
  const total = comps.reduce((s, c) => s + c.amount, 0);
  const pending = actedAt == null && onLine && m && m.status === 'fault';
  const worst = depts.filter((x) => x.hasTask).sort((a, b) => b.totalLag - a.totalLag)[0];
  const res = { total, comps, depts, rootLagMin, critical, hourly: pending ? hourly() : 0, bottleneck: worst && worst.totalLag > 0 ? worst.d : null, d0, end, std, resolved: !!rec.resolvedAt };
  cache.set(rec.key, { ck, res });
  return res;
}

// Olayın kaydı: arızalı makinelerden biri bu olayın içindeyse
export function lagFor(i) {
  if (!i) return null;
  const ids = new Set([...(i.down || []), ...String(i.key || '').split('-').slice(1)]);
  (i.orders || []).forEach((o) => routeOf(db.workOrders[o.id]?.product).forEach((id) => ids.add(id)));
  const recs = Object.values(db.incidentLog).filter((r) => ids.has(r.machine) && !r.resolvedAt);
  if (recs.length) return recs.sort((a, b) => b.occurredAt - a.occurredAt)[0];
  return Object.values(db.incidentLog).filter((r) => !r.resolvedAt).sort((a, b) => b.occurredAt - a.occurredAt)[0] ?? null;
}
export function lagForMachine(id) {
  return Object.values(db.incidentLog).filter((r) => r.machine === id && !r.resolvedAt).sort((a, b) => b.occurredAt - a.occurredAt)[0] ?? null;
}

// Yönetim raporu: tüm arızalarda departman bazında haberdar olma / üstlenme süresi ve maliyet
export function lagSummary() {
  const by = {};
  const recs = Object.values(db.incidentLog);
  recs.forEach((rec) => {
    const L = lagCost(rec);
    if (!L) return;
    L.depts.forEach((x) => {
      const b = (by[x.d] ||= { d: x.d, n: 0, inform: 0, ack: 0, ackN: 0, cost: 0 });
      b.n++;
      b.inform += Math.max(0, (x.notified ?? L.end) - L.d0);
      if (x.acked != null && x.notified != null) { b.ack += x.acked - x.notified; b.ackN++; }
    });
    L.comps.forEach((c) => { (by[c.dept] ||= { d: c.dept, n: 0, inform: 0, ack: 0, ackN: 0, cost: 0 }).cost += c.amount; });
  });
  const list = Object.values(by).map((b) => ({ ...b, avgInform: b.n ? b.inform / b.n : 0, avgAck: b.ackN ? b.ack / b.ackN : null })).sort((a, b) => b.cost - a.cost || b.avgInform - a.avgInform);
  return { recs, list, total: list.reduce((s, b) => s + b.cost, 0) };
}
