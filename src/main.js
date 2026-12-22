// ─────────────────────────────────────────────────────────────
//  Uygulama: "Sadece ilgilenmen gerekeni göster"
//  Tüm öneriler ERP verisinden (stok, rota, reçete, iş emri,
//  tedarikçi, bakım planı) ve operatör bildirimlerinden üretilir.
// ─────────────────────────────────────────────────────────────
import {
  loadData, init, start, on, db, actions, clock, at, dateLabel, dayName, materialTotal, STATUS, DEAD_DAYS, dataSource,
  useCustomFiles, resetToSample, setTemplate, TEMPLATES, template, spareOk, maintDue, routeOf, bottleneck, currentWO,
  leadStats, setSpeed, speed, issues, pause, start as resumeSim, isRunning, rnd, onShift, shift, nextDay, shiftEndOf, log,
  sensorHealth, faultCode,
} from './erp.js';
import {
  analyze, deadStock, layoutSuggestion, lineSummary, usagePerDay, duration, money, ask, whatIf, investment, timeline,
  minStockAdvice, coverageDays, orderAdvice, invalidateAdvice, supplierScorecard, supplierOptions, pickSupplier,
  ctp, incidents, risks, suggestQty, sensorPlan,
} from './planner.js';
import { createWorld } from './world.js';
import { icon } from './icons.js';
import { flow, initFlow, lineView, findUnit, orderFlow, waitMin, dateStr } from './flow.js';
import { trackFaults, lagFor, lagForMachine, lagCost, lagSummary } from './lag.js';

const $ = (s) => document.querySelector(s);
const fmt = (n, d = 0) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });
const SOFT = { running: 'var(--green-soft)', idle: 'var(--amber-soft)', maintenance: 'var(--blue-soft)', fault: 'var(--red-soft)' };
const COLOR = { running: 'var(--green)', idle: 'var(--amber)', maintenance: 'var(--blue)', fault: 'var(--red)' };
const cust = (id) => db.workOrders[id]?.customer ?? id;
// Teslim süresini okunur yaz: 0,07 gün → "1,7 saat", 3,1 gün → "3,1 gün"
const lt = (days) => (days < 1 ? `${fmt(days * 24, 1)} saat` : `${fmt(days, 1)} gün`);
const ltDe = (days) => (days < 1 ? `${fmt(days * 24, 1)} saatte` : `${fmt(days, 1)} günde`);   // "3,1 günde"
const ltDen = (days) => (days < 1 ? `${fmt(days * 24, 1)} saatten` : `${fmt(days, 1)} günden`); // "5,6 günden" 
const supTxt = (o) => `${o.supplier} son ${o.n} siparişte ortalama <b>${ltDe(o.avg)}</b> getirdi`;

init(await loadData());
initFlow();
start();
window.fabrika = { db, actions }; // tarayıcı konsolundan inceleme için
const UNIT = db.config.birim_adi || 'adet';
$('#factoryName').textContent = db.config.ad;
document.title = `Fabwina · ${db.config.ad}`;
$('#askInput').placeholder = 'Ara ya da sor';
$('#askIc').innerHTML = icon('search', 18);
$('#roleIc').innerHTML = icon('user', 15);
$('#tourIc').innerHTML = icon('play', 13);
const speedLabel = (n) => `${icon('fast', 14)} ${n}×`;
$('#speedBtn').innerHTML = speedLabel(1);

let selected = null;
let detailSig = '';
let wiHours = null;      // "ne olursa" senaryosu süresi
let pendingWi = null;
let A = analyze();
let TL = null, tlAt = -1;
const getTL = () => { if (!TL || db.minute - tlAt >= 10) { TL = timeline(); tlAt = db.minute; } return TL; };
const invalidateTL = () => (TL = null);

const world = createWorld($('#viewport'), {
  onSelect(pick) {
    hideTip();
    // 3D'de rafa tıklanınca: o raftaki ürünler soldan açılan listede (sağ panel açılmaz)
    if (pick?.type === 'cell' && !pick.fromCode) { selected = null; renderDetail(); return openRack(pick.id); }
    closeRack();
    if (selected?.type === 'invest' && pick?.type !== 'invest') { world.clearGhost(); world.setBottlenecks(liveNecks()); }
    if (pick?.id !== selected?.id) wiHours = pendingWi;
    pendingWi = null;
    selected = pick;
    renderDetail();
  },
  onHover(pick, ev) {
    const tt = $('#tooltip');
    hoverPick = pick;
    if (!pick) { tt.style.display = 'none'; return; }
    const r = $('#viewport').getBoundingClientRect();
    tt.innerHTML = tooltipFor(pick);
    tt.style.display = 'block';
    // Kenara yaklaşınca kutu imlecin diğer tarafına geçer (taşmasın)
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const w = tt.offsetWidth, h = tt.offsetHeight;
    tt.style.left = (x + 14 + w > r.width - 8 ? Math.max(8, x - 14 - w) : x + 14) + 'px';
    tt.style.top = (y + 14 + h > r.height - 8 ? Math.max(8, y - 14 - h) : y + 14) + 'px';
  },
});

// İmleç makinenin üstündeyken kısa bilgi (ad, model, sorumlu); tıklayınca panelde anlık ayrıntılar
var hoverPick = null; // var: dünya kurulurken de erişilebilsin
function hideTip() { hoverPick = null; const tt = document.querySelector('#tooltip'); if (tt) tt.style.display = 'none'; }
// Fare 3D alanından çıkınca (panel, liste, menü) kutu kapanır
document.addEventListener('pointermove', (e) => { if (hoverPick && e.target.tagName !== 'CANVAS') hideTip(); });
const TYPE_TR = { laser: 'Lazer kesim', press: 'Abkant pres', cnc: 'CNC torna', robot: 'Kaynak robotu', paint: 'Boya kabini', assembly: 'Montaj istasyonu', pack: 'Paketleme', tank: 'Karıştırma tankı', tunnel: 'Pastörizasyon tüneli', carousel: 'Dolum karuseli' };
const modelOf = (m) => m.model || TYPE_TR[m.type] || m.type;
function machineTip(m) {
  return `<div class="tt-head"><b>${m.name}</b><span class="tt-st" style="color:${COLOR[m.status]};background:${SOFT[m.status]}">${STATUS[m.status].label}</span></div>
    <div class="tt-sub">${modelOf(m)} · ${m.id}</div>
    <div class="tt-sub">Sorumlu: <b>${m.operator || '—'}</b></div>`;
}
on('tick', () => {
  if (hoverPick && $('#tooltip').style.display === 'block') $('#tooltip').innerHTML = tooltipFor(hoverPick);
  // Makine panelinde yalnızca "Anlık durum" güncellenir (panelin tamamı yeniden çizilmez; tıklamalar kaybolmaz)
  const live = selected?.type === 'machine' && document.querySelector('#detail .live');
  if (live) live.innerHTML = machineLive(db.machines[selected.id]);
});
// Makine panelindeki "Anlık durum": kesintisiz çalışma, bugün, aşınma, arıza kodu (her dakika güncellenir)
function machineLive(m) {
  const now = db.minute;
  const row = (k, v) => `<div class="tt-row"><span>${k}</span><b>${v}</b></div>`;
  const since = m.status === 'running' ? (m.runSince ?? now - (m.downMin === 0 ? m.runMin : 0)) : null;
  // Aşınma: son bakımdan bu yana bakım periyodunun ne kadarı kullanıldı
  const wear = m.maint ? Math.max(0, Math.min(1.5, (now - m.maint.last) / (m.maint.period * 1440))) : null;
  const wearCol = wear == null ? '' : wear >= 1 ? 'var(--red)' : wear >= 0.8 ? 'var(--amber)' : 'var(--green)';
  const code = faultCode(m);
  return `${code ? `<div class="tt-fault"><b>${code}</b> · ${(m.stopReason || 'Arıza').split(' · ')[0]} · ${duration(now - m.faultAt)}${m.waitingSpare ? ' · parça bekleniyor' : ''}</div>` : m.status !== 'running' && m.stopReason ? `<div class="tt-note">${m.stopReason}</div>` : ''}
    ${since != null ? row('Kesintisiz çalışma', duration(Math.max(0, now - since))) : ''}
    ${row('Bugün', `${duration(m.runMin)} çalıştı · ${m.downMin} dk duruş`)}
    ${row('Bugün işlenen', `${fmt(m.produced)} ${UNIT}`)}
    ${wear != null ? `<div class="tt-row"><span>Aşınma (bakım periyodu)</span><b style="color:${wearCol}">%${fmt(wear * 100)}</b></div><div class="tt-bar"><i style="width:${Math.min(100, wear * 100)}%;background:${wearCol}"></i></div>` + row('Sonraki bakım', wear >= 1 ? '<span style="color:var(--red)">gecikti</span>' : clock(maintDue(m))) : ''}
    ${row('Model', `${modelOf(m)} · ${m.id}`)}`;
}
function tooltipFor(p) {
  if (p.type === 'machine') return machineTip(db.machines[p.id]);
  if (p.type === 'cell') {
    const c = db.cells[p.id];
    if (!c.material) return `<b>${c.id}</b><small>Boş göz</small>`;
    const mt = db.materials[c.material];
    return `<b>${mt.name}</b><small>${c.id} · ${fmt(c.qty, 1)} ${mt.unit}</small>`;
  }
  if (p.type === 'dock') return `<b>Rampa ${p.id}</b><small>${db.shipments[p.id].customer}</small>`;
  if (p.type === 'lab') return `<b>Kalite Laboratuvarı</b>`;
  return '';
}
// Şu an üretilen ürünün darboğaz istasyonu 3D'de rozetle gösterilir
// Depo uyarıları: plana yetmeyecek malzemeler ve sipariş zamanı gelenler, en az stoklu rafın üstünde
function stockAlerts() {
  if (timeDay !== 0) return [];
  const out = [], seen = new Set();
  const cellOf = (code) => [...(db.materials[code]?.cellIds ?? [])].sort((x, y) => db.cells[x].qty - db.cells[y].qty)[0];
  A.shortages.forEach((x) => {
    const c = cellOf(x.code);
    if (!c || seen.has(x.code)) return;
    seen.add(x.code);
    const late = x.openPO && x.wait > 0;
    if (x.openPO && !late) return; // sipariş yolda ve yetişiyor
    out.push({ id: c, level: x.openPO ? 'amber' : 'red', onClick: () => focus({ type: 'material', code: x.code }),
      html: `${icon('box', 12)}<b>${x.m.name}</b><em>${at(x.at)} biter${late ? ` · sipariş ${duration(x.wait)} geç` : ''}</em>` });
  });
  orderAdvice().filter((x) => (x.status === 'late' || x.status === 'now') && !seen.has(x.code)).slice(0, 3).forEach((x) => {
    const c = cellOf(x.code);
    if (!c) return;
    seen.add(x.code);
    out.push({ id: c, level: x.status === 'late' ? 'red' : 'amber', onClick: () => focus({ type: 'material', code: x.code }),
      html: `${icon('clock', 12)}<b>${x.m.name}</b><em>${x.status === 'late' ? 'sipariş gecikti' : `sipariş zamanı · en geç ${clock(Math.max(db.minute, x.latest))}`}</em>` });
  });
  return out.slice(0, 5);
}
function liveNecks() {
  const w = currentWO();
  return w ? { [bottleneck(w.product)]: '⚑ Darboğaz' } : {};
}

// Küçük etkili olaylar (birkaç dakika / birkaç yüz ₺) kırmızı alarm ve departman bildirimi üretmez
const isMinor = (i) => i.money < 3000 && i.orders.every((o) => (o.late ?? 0) < 120);
const incTitle = (i) => `${i.orders[0]?.w.customer ?? 'Siparişler'}${i.orders.length > 1 ? ` ve ${i.orders.length - 1} sipariş daha` : ' siparişi'} ${isMinor(i) ? 'biraz gecikebilir' : 'yetişmeyecek'}`;
// "En geç ... sipariş verilmeli" geçmişte kaldıysa bunu açıkça söyle
const orderByTxt = (t) => (t <= db.minute ? `sipariş için ${duration(db.minute - t)} geç kalındı, hemen sipariş ver` : `en geç ${at(t)} sipariş verilmeli`);
const DEPT_IC = { satis: 'tag', uretim: 'factory', satinalma: 'cart', bakim: 'wrench', depo: 'box', sevkiyat: 'truck', yonetim: 'user' };

// ═══ Yapılacaklar ════════════════════════════════════════════
let tasks = [];
function buildTasks() {
  const out = [];
  const push = (t) => out.push(t);

  Object.values(db.machines).forEach((m) => {
    const part = m.maint && db.materials[m.maint.part];
    if (m.status === 'fault') {
      const po = part && db.purchaseOrders.find((p) => p.code === part.code && p.status !== 'Teslim alındı');
      if (!part || spareOk(m)) {
        const loc = part?.cellIds.find((id) => db.cells[id].qty > 0);
        push({ key: `f-${m.id}`, rank: 0, sev: 'red', pill: 'Hat durdu', where: 'Üretim', title: `${m.name} arızalı`, sum: part ? 'Yedek parça depoda var · onarım ~30 dk' : 'Bakım ekibi müdahale etmeli',
          text: `Operatör bildirimi: ${m.stopReason}. ${part ? `Yedek parça (${part.name}) depoda var${loc ? `: ${loc}` : ''}. Onarım ~30 dk.` : ''}`,
          act: { label: 'Bakım ekibini çağır', cls: 'red', run: () => actions.resolveFault(m.id) }, focus: { type: 'machine', id: m.id } });
      } else if (!po) {
        const st = leadStats(part.code);
        const lead = st.avg * 24;
        const wi = whatIf(m.id, lead + 0.5);
        push({ key: `fs-${m.id}`, rank: 0, sev: 'red', pill: 'Yedek parça yok', where: 'Depo', title: `${m.name} arızalı, parça yok`, sum: `Parça ~${lt(st.avg)} sonra gelir · tahmini kayıp ${money(wi.total)}`,
          text: `${m.stopReason}. Gereken ${part.name} stokta yok; ${supTxt(st)}. Bu sürede ${wi.affected.length} sipariş etkilenir, tahmini etki ${money(wi.total)}.`,
          act: { label: 'Acil parça siparişi ver', cls: 'red', run: () => actions.orderSpare(m.id) }, focus: { type: 'machine', id: m.id } });
      } else {
        push({ key: `fw-${m.id}`, rank: 0, sev: 'red', pill: 'Hat durdu', where: 'Satın alma', title: `${m.name} yedek parça bekliyor`, sum: `Parça ${at(db.minute + po.eta)} geliyor, onarım sonra başlar`,
          text: `${part.name} siparişte, ${clock(db.minute + po.eta)}'da gelecek. Gelince onarım otomatik başlar.`,
          act: po.expedited ? null : { label: 'Acil teslim iste', cls: 'red', run: () => actions.expedite(po.id) }, focus: { type: 'machine', id: m.id } });
      }
    } else if (m.status === 'idle' && m.waitingFor) {
      const mat = db.materials[m.waitingFor];
      const po = db.purchaseOrders.find((p) => p.code === mat.code && p.status !== 'Teslim alındı');
      push({ key: `w-${m.id}`, rank: 0, sev: 'red', pill: 'Hat durdu', where: 'Depo', title: `Hat durdu: ${mat.name} bitti`, sum: po ? `Sipariş yolda, ${at(db.minute + po.eta)} geliyor` : 'Henüz sipariş verilmedi',
        text: po ? `Sipariş yolda, ${at(db.minute + po.eta)} gelecek. Gelince hat kendiliğinden devam eder.` : `${mat.name} bitti, ${m.name} durdu. Sipariş verilmedi.`,
        act: po ? (po.expedited ? null : { label: 'Acil teslim iste', cls: 'red', run: () => actions.expedite(po.id) }) : (() => {
          const f = pickSupplier(supplierOptions(mat.code, db.minute)).best, q = suggestQty(mat.code, 0, f.supplier).qty;
          return { label: `${fmt(q)} ${mat.unit} sipariş ver (${f.supplier})`, cls: 'red', confirm: `Onayla: ${f.supplier}, ~${lt(f.avg)} içinde gelir`, run: () => actions.order(mat.code, q, 'stop', f.supplier) };
        })(),
        focus: { type: 'material', code: mat.code } });
    } else if (m.status === 'idle') {
      const used = routeOf(currentWO()?.product).includes(m.id);
      push({ key: `i-${m.id}`, rank: used ? 1 : 3, sev: 'amber', pill: used ? 'Hat durdu' : 'Makine boşta', where: 'Üretim', title: `${m.name} çalışmıyor`, sum: used ? 'Hat bu makineyi bekliyor' : 'Sıradaki siparişler için gerekli',
        text: `${m.stopReason}. ${used ? 'Şu anki ürün bu istasyondan geçiyor; hat bekliyor.' : 'Şu anki ürün bu istasyonu kullanmıyor, ama sıradaki iş emirleri kullanacak.'}`,
        act: { label: 'Makineyi başlat', cls: 'green', run: () => actions.start(m.id) }, focus: { type: 'machine', id: m.id } });
    }
  });

  // Bir olaya dahil olan siparişler ayrıca kart olmaz (olay panelinde aynı aksiyonlar var)
  const inIncident = new Set(INC.flatMap((i) => i.orders.map((o) => o.id)));
  A.late.filter((l) => !inIncident.has(l.id)).forEach((l) => {
    const w = db.workOrders[l.id];
    const newDue = Math.ceil((l.end + 30) / 30) * 30;
    push({ key: `l-${l.id}`, rank: 1, sev: 'red', pill: 'Termin riski', where: w.id, title: `${w.customer} siparişi gecikecek`, sum: `${duration(l.late)} geç biter · termin ${clock(w.due)}${l.fix ? ' · sıra değişirse yetişir' : ''}`,
      text: `Plana göre ${at(l.end)} biter, söz verilen termin ${clock(w.due)}. ` +
        (l.fix ? `Çözüm: ${l.fix.before} (${cust(l.fix.before)}) siparişinin önüne alınırsa ikisi de zamanında yetişir.` : 'Sıra değişikliği yetmiyor; müşteriye yeni termin bildirilmeli.'),
      act: l.fix ? { label: 'Sırayı değiştir', cls: 'primary', run: () => actions.resequence(l.fix.seq, l.late) }
        : { label: `Müşteriye ${clock(newDue)} bildir`, cls: '', kind: 'inform', run: () => actions.informCustomer(l.id, newDue) },
      focus: { plan: true } });
  });

  A.shortages.forEach((s) => {
    if (db.machines[s.station]?.waitingFor === s.code) return;
    if (s.openPO) {
      if (s.wait > 0) push({ key: `p-${s.code}`, rank: 2, sev: 'amber', pill: 'Malzeme', where: 'Satın alma', title: `${s.m.name} geç gelecek`, sum: `Hat ~${duration(s.wait)} bekleyecek`,
        text: `${at(s.at)} gerekiyor ama sipariş ${at(db.minute + s.openPO.eta)} geliyor. Hat ~${duration(s.wait)} bekleyecek.`,
        act: s.openPO.expedited ? null : { label: 'Acil teslim iste', cls: 'primary', run: () => actions.expedite(s.openPO.id) }, focus: { type: 'material', code: s.code } });
      return;
    }
    if (!s.due) return;
    const supB = s.best.supplier;
    push({ key: `s-${s.code}`, rank: 2, sev: 'amber', pill: s.alt ? 'Malzeme · alternatif tedarikçi' : 'Malzeme', where: 'Depo', title: `${s.m.name} bitiyor`, sum: `${at(s.at)} yetmeyecek · ${s.alt ? `${s.alt.supplier} daha hızlı getirir` : s.inTime && s.orderBy > db.minute ? `en geç ${clock(s.orderBy)} sipariş ver` : 'sipariş için geç kalındı'}`,
      text: `${s.wo} (${cust(s.wo)}) için gerekiyor. ${supTxt(s.main)}` +
        (s.alt ? ` → yetişmez. ${s.alt.supplier} son ${s.alt.n} siparişte ortalama <b>${ltDe(s.alt.avg)}</b> getirdi${s.alt.priceDelta ? ` (fiyat +%${s.alt.priceDelta})` : ''}; şimdi verilirse ${at(s.alt.arrive)} gelir.`
          : s.inTime ? `; ${orderByTxt(s.orderBy)}.` : `; şimdi verilse bile ~${duration(s.lateBy)} geç gelir.`),
      act: { label: `${fmt(s.qty)} ${s.m.unit} sipariş ver (${supB})`, cls: 'primary', confirm: `Onayla: ${supB}, ~${lt(s.best.avg)} içinde gelir`, run: () => { actions.order(s.code, s.qty, 'stop', supB); invalidateAdvice(); toast({ level: 'success', title: 'Sipariş verildi', text: `${supB} · ${fmt(s.qty)} ${s.m.unit} ${s.m.name}` }); } },
      focus: { type: 'material', code: s.code } });
  });

  // Sipariş zamanı: ihtiyaç anı × tedarikçinin gerçek teslim geçmişi
  const nearCodes = new Set(A.shortages.map((x) => x.code));
  orderAdvice().filter((x) => (x.status === 'now' || x.status === 'late') && !nearCodes.has(x.code)).forEach((x) => {
    const sup = x.why === 'geç' ? x.alt : x.main;
    const arrive = db.minute + sup.avg * 1440;
    const text = `Stok ${clock(x.needAt)} tarihine kadar yetiyor. ${supTxt(x.main)} (söz verilen ${lt(x.main.promised)}, %${x.main.onTime ?? '—'} zamanında). ` +
      `Önerilen miktar: tedarik süresi + 5 günlük ihtiyaç. ` + (x.why === 'geç' ? `Şimdi verilse bile yetişmez. ${x.alt.supplier} ortalama <b>${ltDe(x.alt.avg)}</b> getiriyor${x.alt.priceDelta ? ` (fiyat +%${x.alt.priceDelta})` : ''}.`
        : `Şimdi sipariş verirsen ~${clock(arrive)} gelir, tam zamanında.` + (x.why === 'güvenli' && x.alt ? ` Ancak teslimatların %20'si ${ltDen(x.main.p80)} uzun sürmüş; daha garantisi ${x.alt.supplier} (${lt(x.alt.avg)}${x.alt.priceDelta ? `, +%${x.alt.priceDelta}` : ''}).` : ''));
    push({ key: `o-${x.code}`, rank: x.status === 'late' ? 1 : 2, sev: x.status === 'late' ? 'red' : 'ai', pill: '✦ Sipariş zamanı', where: 'Satın alma',
      title: `${x.m.name} için sipariş zamanı`, sum: `${duration(x.needAt - db.minute)} sonra lazım · ${sup.supplier} ortalama ${ltDe(sup.avg)} getiriyor`, text,
      act: { label: `Şimdi sipariş ver: ${fmt(x.qty)} ${x.m.unit} (${sup.supplier})`, cls: x.status === 'late' ? 'red' : 'ai', confirm: `Onayla: ${fmt(x.qty)} ${x.m.unit} · ${sup.supplier}`, run: () => { actions.order(x.code, x.qty, 'ahead', sup.supplier); invalidateAdvice(); invalidateTL(); toast({ level: 'success', title: 'Sipariş verildi', text: `${sup.supplier} · ${fmt(x.qty)} ${x.m.unit} ${x.m.name}, beklenen varış ${clock(arrive)}` }); } },
      focus: { type: 'material', code: x.code } });
  });

  // Bakım planı ↔ yedek parça
  A.maint.forEach((x) => {
    const when = x.left <= 0 ? 'gecikti' : `${duration(x.left)} sonra`;
    if (!x.ok && !x.po) {
      push({ key: `mp-${x.m.id}`, rank: 2, sev: 'amber', pill: 'Bakım · parça', where: 'Depo', title: `${x.m.name} bakımı için parça yok`, sum: `Bakım ${when} · parça siparişi gerekli`,
        text: `Periyodik bakım için ${x.part.name} gerekiyor, depoda yok. ${x.sup?.name} geçmiş siparişlerde ortalama ${ltDe(x.sup?.avg ?? 1)} getirdi` +
          (x.arrivesAfterDue ? ' — bakım tarihinden sonra gelir; hemen sipariş verilmezse bakım daha da kayar.' : '; şimdi sipariş verilirse bakıma yetişir.'),
        act: { label: 'Parçayı sipariş ver', cls: 'primary', run: () => { actions.order(x.part.code, Math.max(2, x.m.maint.qty * 2)); invalidateAdvice(); } }, focus: { type: 'machine', id: x.m.id } });
    } else if (x.ok && x.nextSetup && x.left < 1.5 * 1440) {
      push({ key: `ms-${x.m.id}`, rank: 3, sev: 'blue', pill: 'Bakım planı', where: 'Üretim', title: `${x.m.name} bakımını ürün değişimine denk getir`, sum: `${clock(x.nextSetup.at)} · ek duruş ${x.extra ? `${x.extra} dk` : 'olmaz'}`,
        text: `Periyodik bakım (${x.m.maint.dur} dk) ${clock(x.due)} tarihine kadar yapılmalı. ${clock(x.nextSetup.at)} ürün değişim ayarında yapılırsa ek duruş ${x.extra ? `${x.extra} dk` : 'olmaz'}; ayrı yapılsa hat ${x.m.maint.dur} dk durur. Parça depoda ✓`,
        act: { label: 'Ayara planla', cls: 'primary', run: () => actions.planMaintAtSetup(x.m.id) }, focus: { type: 'machine', id: x.m.id } });
    } else if (x.ok && x.left < 360) {
      push({ key: `mn-${x.m.id}`, rank: 3, sev: 'blue', pill: 'Bakım zamanı', where: 'Üretim', title: `${x.m.name} bakım zamanı`, sum: `${x.m.maint.dur} dk sürer · parça hazır`,
        text: `${x.m.maint.dur} dk sürer, parça depoda ✓.`, act: { label: 'Bakımı başlat', cls: 'primary', run: () => actions.maintainNow(x.m.id) }, focus: { type: 'machine', id: x.m.id } });
    }
  });

  // ERP minimum stokları tedarik sürelerine göre düşükse
  const tl = getTL();
  const adv = minStockAdvice();
  if (tl.erpStockouts.length >= 2 && adv.length) {
    push({ key: 'minstock', rank: 4, sev: 'blue', pill: 'Stok politikası', where: '30 gün', title: 'Minimum stoklar düşük', sum: `Böyle kalırsa 30 günde ${tl.erpStockouts.length} malzeme biter`,
      text: `ERP'deki minimum stoklarla önümüzdeki 30 günde ${tl.erpStockouts.length} malzeme bitiyor, ~${fmt(tl.erpLostUnits)} ${UNIT} üretim kaybediliyor. Tedarik süresi + 1 günlük emniyet stoğuna göre hesaplanan sipariş noktalarıyla ${tl.stockedOut.length ? `${tl.stockedOut.length} malzeme` : 'hiçbiri'} bitmiyor.`,
      act: { label: `Önerilen min. stokları ERP'ye yaz (${adv.length})`, cls: 'primary', run: () => { adv.forEach((x) => (x.m.min = x.rop)); db.stats.minfix = adv.length; invalidateTL(); toast({ level: 'success', title: 'Minimum stoklar güncellendi', text: `${adv.length} malzemenin sipariş noktası ERP'ye yazıldı.` }); } },
      focus: { time: 10 } });
  }

  Object.values(db.shipments).forEach((s) => {
    if (s.status !== 'ready') return;
    push({ key: `d-${s.dock}`, rank: 3, sev: 'green', pill: 'Sevkiyat', where: `Rampa ${s.dock}`, title: `${s.customer} sevke hazır`, sum: `Rampa ${s.dock} · ${s.qty} palet · ${s.plate}`,
      text: `${s.qty} palet yüklendi (${s.plate}). Sevk edilince irsaliye kesilir.`,
      act: { label: 'Sevk et', cls: 'green', confirm: `Onayla: ${s.customer} · ${s.plate}`, run: () => actions.dispatch(s.dock) }, focus: { type: 'dock', id: s.dock } });
  });

  const lay = layoutSuggestion();
  if (lay) {
    const fm = db.materials[lay.far.material], nm = db.materials[lay.near.material];
    push({ key: `y-${lay.far.id}-${lay.near.id}`, rank: 5, sev: 'blue', pill: 'Depo düzeni', where: 'Depo', title: `${fm.name} rafını hatta yaklaştır`, sum: `Taşıma yolu günde ~${fmt(lay.saving / 1000, 1)} km kısalır`,
      text: `Günde ~${fmt(lay.tf)} palet taşınıyor ama hatta en uzak gözlerden birinde (${lay.far.id}). ${lay.near.id}'deki ${nm.name}${nm.idleDays >= DEAD_DAYS ? ' (ölü stok)' : ''} ile yer değiştirirse taşıma yolu günde ~${fmt(lay.saving / 1000, 1)} km kısalır.`,
      act: { label: 'Taşıma emri oluştur', cls: 'primary', run: () => actions.swapCells(lay.far.id, lay.near.id, lay.saving) },
      focus: { cells: [lay.far.id, lay.near.id] } });
  }

  const d = deadStock();
  if (d.list.length) {
    push({ key: 'dead', rank: 6, sev: 'gray', pill: 'Bağlı sermaye', where: 'Depo', title: `${money(d.value)} değerinde ölü stok`, sum: `${d.list.length} malzeme ${DEAD_DAYS}+ gündür hareketsiz`,
      text: `${d.list.length} malzeme hiçbir ürün reçetesinde yok ve aylardır hareket görmedi: ${d.list.map((x) => x.m.name).join(', ')}. Satış veya iade değerlendirilebilir.`,
      act: { label: 'Listeyi indir (Excel)', cls: '', local: true, run: () => downloadDeadStock(d) },
      focus: { cells: d.list.flatMap((x) => x.m.cellIds) } });
  }
  // ── Departmanlar arası: kök neden + etki zinciri ──
  INC.forEach((i) => {
    const st = ackStatus(`inc:${i.key}:`);
    const minor = isMinor(i);
    const fixAct = i.acts.find((a) => a.label && a.run);
    push({ key: `inc-${i.key}`, rank: minor ? 1.8 : -1, sev: minor ? 'amber' : 'red', pill: '⛓ Departmanlar arası', where: `${i.depts.length} departman`, dept: 'yonetim', cc: i.depts,
      title: incTitle(i),
      sum: `Sebep: ${i.causeTxt}${i.money >= 1 ? ` · tahmini kayıp ${money(i.money)}` : ''}`, meta: st.total ? `${st.acked}/${st.total} departman üstlendi` : '',
      text: `${i.orders.length} sipariş termini kaçırıyor${i.others.length ? `, ${i.others.length} sipariş daha kayıyor` : ''}. Kök neden: <b>${i.causeTxt}</b>. Tahmini maliyet <b>${money(i.money)}</b>. Ortak çözüm planında her departmanın yapacağı iş hazır.`,
      act: fixAct ? { label: fixAct.label, cls: minor ? 'primary' : 'red', spec: fixAct.run, run: () => execSpec(fixAct.run) } : { label: 'Çözüm planını aç', cls: minor ? 'primary' : 'red', local: true, run: () => openIncident(i.key) },
      focus: { incident: i.key }, showLabel: 'Ayrıntılar' });
  });
  // ── Öngörü: henüz olmadı, olursa siparişleri vurur ──
  const slack = RISKS.filter((r) => r.kind === 'slack');
  if (slack.length > 1) {
    push({ key: 'risk-slack-all', rank: 1.6, sev: 'ai', pill: '✦ Öngörü', where: '', dept: 'uretim', cc: ['bakim', 'satis'],
      title: `${slack.length} sipariş tek arızada gecikebilir`, sum: slack.map((r) => db.workOrders[r.order.id]?.customer).join(', '),
      text: slack.map((r) => `<b>${db.workOrders[r.order.id]?.customer}</b>: ${r.text}`).join('<br><br>'), act: null, focus: { plan: true } });
  }
  RISKS.filter((r) => slack.length < 2 || r.kind !== 'slack').forEach((r) => {
    const first = r.acts.find((a) => a.label);
    const st = ackStatus(`risk:${r.key}:`);
    const sens = r.kind === 'sensor';
    push({ key: r.key, rank: sens ? (r.planned ? 2.2 : 0.8) : 1.5, sev: sens ? (r.planned ? 'gray' : 'amber') : 'ai', pill: sens ? 'Sensör uyarısı' : '✦ Öngörü', where: sens ? 'Reybex sensörü' : '', dept: r.acts[0].dept, cc: r.acts.map((a) => a.dept),
      title: r.title, sum: r.sum ?? 'Henüz olmadı · şimdi önlem alınabilir', meta: sens ? '' : st.total ? `${st.acked}/${st.total} departman üstlendi` : '', text: r.text,
      act: first ? { label: first.label, cls: 'ai', spec: first.run, run: () => execSpec(first.run) } : null, focus: { type: 'machine', id: r.m.id } });
  });
  // ── İletişim kopukluğu: üstlenilmeyen uyarılar ──
  // Departman başına tek kart (gürültü olmasın)
  const escByDept = db.messages.filter((m) => m.escalated && !m.ack).reduce((a, m) => ((a[m.to] ||= []).push(m), a), {});
  Object.entries(escByDept).forEach(([dept, ms]) => {
    const d = db.depts[dept];
    const oldest = Math.max(...ms.map((m) => db.minute - m.at));
    push({ key: `esc-${dept}`, rank: -0.5, sev: 'red', pill: 'İletişim kopukluğu', where: d?.name ?? '', dept: 'yonetim',
      title: `${d?.name} ${ms.length} uyarıya yanıt vermedi`, sum: `En eskisi ${duration(oldest)} önce · sorumlu ${d?.owner}`, text: `En eskisi ${duration(oldest)} önce: ${ms.slice(0, 3).map((m) => `"${m.title}"`).join(', ')}${ms.length > 3 ? ` ve ${ms.length - 3} tane daha` : ''}. Sorumlu: <b>${d?.owner}</b>.`,
 act: { label: 'Sorumluya hatırlat', cls: 'red', local: true, run: () => actions.notify('yonetim', dept, `Hatırlatma: ${ms.length} uyarı bekliyor`, `Yönetim şu uyarıların üstlenilmesini bekliyor: ${ms.map((m) => `"${m.title}"`).join(', ')}.`, `rem-${dept}-${db.minute}`, 'error') } });
  });
  out.forEach((t) => Object.assign(t, deptOf(t)));
  out.forEach((t) => { t.doer = t.act && !t.act.local ? doerOfTask(t) : null; });
  // ERP veri sağlığı: yüklemede atlanan / düzeltilen satırlar
  if (issues.length) {
    const errs = issues.filter((i) => i.level === 'error');
    push({ key: 'dq', rank: errs.length ? 1.2 : 3.5, sev: errs.length ? 'amber' : 'gray', pill: 'Veri', where: '', dept: 'yonetim',
      title: errs.length ? `ERP verisinde ${errs.length} kayıt planlanamadı` : `ERP verisinde ${issues.length} küçük düzeltme yapıldı`,
      sum: issues[0].text.replace(/<[^>]+>/g, '').slice(0, 90),
      text: `Yüklemede ${issues.length} sorun bulundu. Sorunlu satırlar atlandı ya da güvenli değerle düzeltildi; uygulama çalışmaya devam ediyor. Liste hesap menüsündeki "Veri kaynağı" panelinde, satır numarasıyla.`,
      act: { label: 'Sorunları gör', cls: errs.length ? 'primary' : '', local: true, run: () => focus({ datasrc: true }) }, focus: null });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

// Hangi kart hangi departmanın işi? (sahibi + bilgi alanlar)
function deptOf(t) {
  if (t.dept) return { dept: t.dept, cc: t.cc || [] };
  const map = [
    [/^(f|fs|fw)-/, 'bakim', ['uretim', 'satinalma']], [/^w-/, 'satinalma', ['uretim']], [/^i-/, 'uretim', []], [/^l-/, 'uretim', ['satis', 'sevkiyat']],
    [/^(s|p|o)-/, 'satinalma', ['uretim', 'depo']], [/^mp-/, 'satinalma', ['bakim']], [/^(ms|mn|risk-sensor)-/, 'bakim', ['uretim']], [/^minstock/, 'satinalma', ['yonetim']],
    [/^d-/, 'sevkiyat', ['satis']], [/^y-/, 'depo', []], [/^dead/, 'depo', ['yonetim', 'satis']],
  ];
  const hit = map.find(([re]) => re.test(t.key));
  return hit ? { dept: hit[1], cc: hit[2] } : { dept: 'yonetim', cc: [] };
}
const ackStatus = (prefix) => {
  const ms = db.messages.filter((m) => m.ref?.startsWith(prefix));
  return { total: ms.length, acked: ms.filter((m) => m.ack).length };
};
// Olay/öngörü görevlerini çalıştır (kart, olay paneli ve mesajlardan)
function runAct(r, title) {
  if (!r) return;
  routeAct(r, title || r.label || 'Görev');
}
function execSpec(r) {
  if (!r) return;
  if (r.do === 'resolve') actions.resolveFault(r.id);
  if (r.do === 'expedite') actions.expedite(r.id);
  if (r.do === 'start') actions.start(r.id);
  if (r.do === 'order') actions.order(r.code, r.qty, 'stop', r.supplier);
  if (r.do === 'reseq') actions.resequence(r.seq, r.saved);
  if (r.do === 'inform') actions.informCustomer(r.id, r.due);
  if (r.do === 'split') {
    const w = db.workOrders[r.id];
    actions.splitOrder(r.id, r.first, r.due);
    actions.notify('satis', ['uretim', 'sevkiyat'], `Kısmi teslim: ${w.customer}`, `${w.customer} kısmi teslimi kabul etti: ${fmt(r.first)} adet ${clock(w.due)}, kalan ${clock(r.due)}. Üretim sırası ve araç randevuları buna göre.`, `split-${r.id}`);
  }
  if (r.do === 'dispatch') actions.dispatch(r.dock ?? r.id);
  if (r.do === 'spare') actions.orderSpare(r.id);
  if (r.do === 'preventive') actions.planPreventive(r.id, r.at, r.by || managerOf('bakim')?.name);
  invalidateAdvice(); invalidateTL(); refreshAll();
}

function downloadDeadStock(d) {
  const rows = ['stok_kodu;stok_adi;miktar;birim;birim_fiyat;tutar;son_hareket_gun;lokasyonlar',
    ...d.list.map((x) => [x.m.code, x.m.name, x.total, x.m.unit, fmt(x.m.price, 2), fmt(x.value, 2), x.m.idleDays, x.m.cellIds.join(' ')].join(';'))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'olu-stok.csv';
  a.click();
}

// Kart iskeleti bir kez kurulur; yalnızca değişen parçalar güncellenir (tıklama kaybolmaz)
const GROUPS = [
  { id: 'now', name: 'Hemen', hint: 'Hat duruyor ya da sipariş kaçıyor' },
  { id: 'today', name: 'Bugün', hint: 'Bugün içinde karar ver' },
  { id: 'later', name: 'Fırsatlar', hint: 'Acil değil, kazandırır' },
];
const CAT = {
  'Termin riski': 'Gecikme', '✦ Sipariş zamanı': 'Sipariş zamanı', '⛓ Departmanlar arası': 'Ortak sorun', '✦ Öngörü': 'Öngörü',
  'İletişim kopukluğu': 'Yanıtsız uyarı', 'Malzeme · alternatif tedarikçi': 'Malzeme', 'Bakım · parça': 'Bakım',
};
const ICON_BY_KEY = [
  [/^inc-/, 'users'], [/^esc-/, 'bell'], [/^(f|fs|fw|i)-/, 'stop'], [/^w-/, 'stop'], [/^l-/, 'clock'], [/^(s|p)-/, 'box'], [/^o-/, 'cart'],
  [/^(mp|ms|mn)-/, 'wrench'], [/^minstock/, 'chart'], [/^d-/, 'truck'], [/^y-/, 'layers'], [/^dead/, 'coins'],
];
const iconOf = (t) => (ICON_BY_KEY.find(([re]) => re.test(t.key))?.[1]) ?? (t.sev === 'ai' ? 'spark' : 'list');
const groupOf = (t) => (t.sev === 'red' || t.pill === 'Hat durdu' ? 'now' : ['amber', 'ai', 'green'].includes(t.sev) ? 'today' : 'later');
const openWhy = new Set();
let armed = null; // iki adımlı onay bekleyen kart
let taskFilter = 'all';
const VIEW_IC = { calisan: 'users', gelecek: 'calendar', genel: 'map', depo: 'box', uretim: 'factory', akis: 'route', sevkiyat: 'truck', satis: 'tag', satinalma: 'cart', yatirim: 'chart' };
document.querySelectorAll('#views button').forEach((b) => { b.innerHTML = `${icon(VIEW_IC[b.dataset.view], 15)}<span>${b.textContent}</span>`; b.title = b.textContent; });
function makeCard(key) {
  const el = document.createElement('article');
  el.dataset.key = key;
  el.innerHTML = `<div class="c-row"><span class="c-ic"></span><div class="c-body"><h3 class="c-title"></h3><p class="c-sum"></p><div class="c-meta"></div></div></div>
    <p class="c-why" hidden></p>
    <div class="acts"><button class="btn" data-do="act"></button><span class="c-req" hidden></span><button class="link" data-do="why" aria-expanded="false">Neden?</button><button class="link show" data-do="show" title="Fabrikada göster" aria-label="Fabrikada göster">${icon('map', 17)}</button></div>`;
  return el;
}
function makeGroup(g) {
  const el = document.createElement('div');
  el.className = `g-head g-${g.id}`;
  el.dataset.key = `g-${g.id}`;
  el.innerHTML = `<h4>${g.name}</h4><span class="g-n"></span><small>${g.hint}</small>`;
  return el;
}
function setHTML(node, html) {
  if (node._html !== html) { node.innerHTML = html; node._html = html; }
}
function renderTasks() {
  if (role === 'personel') return renderStaff();
  tasks = buildTasks().filter((t) => role === 'yonetim' || t.dept === role || t.cc?.includes(role));
  const count = $('#todoCount');
  const urgent = tasks.filter((t) => groupOf(t) === 'now').length;
  count.textContent = tasks.length ? (urgent ? `${urgent} acil` : tasks.length) : 'Temiz';
  count.classList.toggle('zero', !tasks.length);
  count.classList.toggle('calm', !!tasks.length && !urgent);
  const box = $('#cards');
  box.querySelector('.allgood')?.remove();
  // Sıra: grup başlığı + o gruptaki kartlar
  const order = [];
  const nOf = (id) => tasks.filter((t) => groupOf(t) === id).length;
  if (taskFilter !== 'all' && !nOf(taskFilter)) taskFilter = 'all';
  setHTML($('#tfilter'), [{ id: 'all', name: 'Tümü', n: tasks.length }, ...GROUPS.map((g) => ({ ...g, n: nOf(g.id) }))]
    .map((f) => `<button role="tab" class="tf tf-${f.id}" data-tf="${f.id}" aria-selected="${taskFilter === f.id}" ${f.n ? '' : 'disabled'}>${f.name}<b>${f.n}</b></button>`).join(''));
  GROUPS.forEach((g) => {
    const list = tasks.filter((t) => groupOf(t) === g.id);
    if (!list.length || (taskFilter !== 'all' && taskFilter !== g.id)) return;
    order.push({ key: `g-${g.id}`, g, n: list.length });
    list.forEach((t) => order.push({ key: t.key, t }));
  });
  const keys = new Set(order.map((o) => o.key));
  [...box.children].forEach((el) => { if (!keys.has(el.dataset.key)) el.remove(); });
  const existing = new Map([...box.children].map((el) => [el.dataset.key, el]));
  order.forEach((o, i) => {
    let el = existing.get(o.key);
    if (o.g) {
      el ||= makeGroup(o.g);
      setHTML(el.querySelector('.g-n'), String(o.n));
    } else {
      const t = o.t;
      el ||= makeCard(t.key);
      const cls = `card ${t.sev} in-${groupOf(t)}`;
      if (el.className !== cls) el.className = cls;
      setHTML(el.querySelector('.c-ic'), icon(iconOf(t), 18));
      setHTML(el.querySelector('.c-title'), t.title);
      setHTML(el.querySelector('.c-sum'), t.sum ?? '');
      const cat = CAT[t.pill] ?? t.pill;
      const dept = t.dept && t.dept !== role ? db.depts[t.dept]?.name : '';
      setHTML(el.querySelector('.c-meta'), [cat, dept && role !== 'yonetim' ? `${dept} yapacak · bilgi için` : dept, t.meta].filter(Boolean).map((x) => `<span>${x}</span>`).join(''));
      const why = el.querySelector('.c-why');
      setHTML(why, t.text);
      const open = openWhy.has(t.key);
      why.hidden = !open;
      const wb = el.querySelector('[data-do="why"]');
      wb.setAttribute('aria-expanded', open);
      setHTML(wb, open ? 'Gizle' : 'Neden?');
      const sb = el.querySelector('[data-do="show"]');
      const sl = t.showLabel ? `${icon('list', 15)}` : icon('map', 17);
      setHTML(sb, sl);
      sb.title = t.showLabel ?? 'Fabrikada göster';
      sb.setAttribute('aria-label', sb.title);
      sb.hidden = !t.focus;
      const btn = el.querySelector('[data-do="act"]');
      const infoOnly = role !== 'yonetim' && t.dept !== role;
      const rq = activeReq(t.key);
      const rs = el.querySelector('.c-req');
      rs.hidden = !rq;
      if (rq) setHTML(rs, reqBadge(rq));
      btn.hidden = !t.act || infoOnly || !!rq;
      if (t.act && armed?.key !== t.key) {
        setHTML(btn, actLabel(t));
        const bc = `btn ${t.act.cls}`;
        if (btn.className !== bc) btn.className = bc;
      }
    }
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
  });
  if (!tasks.length) box.innerHTML = `<div class="allgood">${icon('check', 32)}<b>Her şey yolunda</b>Şu an ilgilenmen gereken bir konu yok.</div>`;
}

$('#cards').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-do]');
  if (!btn) return;
  const card = btn.closest('.card');
  const t = tasks.find((x) => x.key === card.dataset.key);
  if (!t) return;
  if (btn.dataset.do === 'why') { openWhy.has(t.key) ? openWhy.delete(t.key) : openWhy.add(t.key); return renderTasks(); }
  if (btn.dataset.do === 'act') {
    // Merkezden emir verilmez: iş sorumlusuna iletilir (kendi işiyse kişi kendisi yapar)
    if (t.doer && t.doer.id !== user?.id) {
      delegate({ key: t.key, title: t.title, what: t.act.label, to: t.doer.id, run: t.act.run });
      return renderTasks();
    }
    // Geri alınamaz işlemler (sipariş, sevk) iki adımlı: ilk tıklama ne olacağını yazar, ikincisi yapar
    if (t.act.confirm && armed?.key !== t.key) {
      armed = { key: t.key, until: Date.now() + 6000 };
      btn.textContent = t.act.confirm; btn.classList.add('armed');
      setTimeout(() => { if (armed?.key === t.key && Date.now() >= armed.until) { armed = null; btn._html = null; renderTasks(); } }, 6100);
      return;
    }
    armed = null; btn._html = null; btn.classList.remove('armed');
    t.act.run(); invalidateTL(); refreshAll();
  }
  else focus(t.focus);
});

function focus(f) {
  if (!f) return;
  if (f.shift) { world.clearHighlight(); world.select({ type: 'shift', id: 'shift' }); return; }
  if (f.prevday) { world.clearHighlight(); world.select({ type: 'prevday', id: 'prevday' }); return; }
  if (f.datasrc) { world.clearHighlight(); world.select({ type: 'datasrc', id: 'ds' }); return; }
  if (f.people) { world.clearHighlight(); world.select({ type: 'people', id: 'people' }); return; }
  if (f.view) { setView(f.view); return world.flyTo(f.view); }
  if (f.plan) { world.clearHighlight(); world.select({ type: 'plan', id: 'plan' }); setView('uretim'); return world.flyTo('uretim'); }
  if (f.invest) return openInvest();
  if (f.purchasing) { setView('satinalma'); world.clearHighlight(); return world.select({ type: 'purchasing', id: 'p' }); }
  if (f.incident) return openIncident(f.incident);
  if (f.sales) return openSales(f.sales);
  if (f.time != null) return setTime(f.time);
  if (f.whatIf) { pendingWi = f.hours; if (selected?.id === f.whatIf) { wiHours = f.hours; pendingWi = null; renderDetail(); return; } world.clearHighlight(); return world.select({ type: 'machine', id: f.whatIf }, true); }
  if (f.cells) { world.highlightCells(f.cells); world.select(null); setView('depo'); return world.flyTo('depo'); }
  if (f.type === 'material') {
    const m = db.materials[f.code];
    world.highlightCells(m.cellIds);
    const first = [...m.cellIds].sort((a, b) => db.cells[a].qty - db.cells[b].qty)[0];
    world.select({ type: 'cell', id: first, fromCode: true }, false);
    world.flyTo('depo');
    setView('depo');
    return;
  }
  world.clearHighlight();
  world.select(f, true);
}

// ═══ Üst bar ═════════════════════════════════════════════════
function renderTop() {
  const open = db.sequence.filter((id) => db.workOrders[id].done < db.workOrders[id].qty).length;
  const l = lineSummary();
  const dueShort = A.shortages.filter((s) => s.due || s.wait > 0).length;
  const d = deadStock();
  const ss = Object.values(db.shipments);
  const ready = ss.filter((s) => s.status === 'ready').length;
  const loading = ss.filter((s) => s.status === 'loading').length;
  const tile = (go, ic, bg, label, value, sub, subColor) =>
    `<button class="tile" data-go="${go}" title="${label}: ${value} · ${sub}"><span class="ic" style="background:${bg};color:${subColor === 'var(--muted)' ? 'var(--text)' : subColor}">${icon(ic, 17)}</span><div><small>${label}</small><b>${value}</b><em style="color:${subColor}">${sub}</em></div></button>`;
  setHTML($('#health'), [
    tile('plan', 'list', A.late.length ? 'var(--red-soft)' : 'var(--green-soft)', 'Siparişler', A.late.length ? `${A.late.length} gecikecek` : 'Zamanında',
      `${open} açık sipariş`, A.late.length ? 'var(--red)' : 'var(--green)'),
    tile('uretim', 'factory', l.running ? 'var(--green-soft)' : 'var(--red-soft)', 'Üretim hattı', l.running ? `Çalışıyor · ${fmt(l.rate, 1)}/saat` : 'Hat duruyor',
      l.running ? `Şu an: ${l.wo?.customer ?? '—'}` : l.reason, l.running ? 'var(--green)' : 'var(--red)'),
    tile('depo', 'box', dueShort ? 'var(--amber-soft)' : 'var(--green-soft)', 'Depo', dueShort ? `${dueShort} malzeme eksik` : 'Stok yeterli', dueShort ? 'Plana yetmeyecek' : `Bağlı sermaye ${money(d.value)}`, dueShort ? 'var(--amber)' : 'var(--muted)'),
    tile('sevkiyat', 'truck', ready ? 'var(--green-soft)' : 'var(--blue-soft)', 'Sevkiyat', ready ? `${ready} araç hazır` : `${loading} araç yükleniyor`, `${loading} yükleniyor · ${ready} hazır`, 'var(--muted)'),
  ].join(''));
  const st = db.stats;
  const pend = db.claims.filter((c) => !c.done).length;
  const wins = [st.delays && `<b>${st.delays}</b> gecikme önlendi`, st.stops && `<b>${st.stops}</b> hat duruşu önlendi`, pend && `<b>${pend}</b> önlem takipte`, st.maint && `<b>${st.maint}</b> bakım ayara denk getirildi`,
    st.failed && `<b>${st.failed}</b> önlem yetmedi`, st.prevented && `<b>${st.prevented}</b> arıza önlendi`, st.minfix && `<b>${st.minfix}</b> min. stok düzeltildi`, st.ahead && `<b>${st.ahead}</b> sipariş zamanında verildi`, st.layoutM && `taşıma yolu <b>−${fmt(st.layoutM / 1000, 1)} km/gün</b>`].filter(Boolean);
  setHTML($('#aiStat'), wins.length ? `${icon('check', 14)}<span>Bugün: ${wins.join(' · ')}</span>` : '');
  $('#aiStat').hidden = !wins.length;
  $('#clock').textContent = clock();
  $('#date').textContent = isRunning() ? `Demo · ${dateLabel()} · 1 sn = ${speed === 60 ? '1 saat' : `${speed} dk`}` : `Duraklatıldı · ${dateLabel()}`;
}
// Duraklat: sunumda bir noktayı anlatırken simülasyon akmasın
const pauseBtn = document.createElement('button');
pauseBtn.className = 'btn speed-btn'; pauseBtn.id = 'pauseBtn'; pauseBtn.hidden = true; // demo: sağ üstte sunum / hız / durdurma düğmesi yok
const pauseLabel = () => { const run = isRunning(); pauseBtn.innerHTML = run ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>' : icon('play', 14); pauseBtn.title = run ? 'Duraklat' : 'Devam et'; pauseBtn.setAttribute('aria-label', pauseBtn.title); pauseBtn.classList.toggle('paused', !run); $('#date').classList.toggle('paused', !run); };
$('#speedBtn').before(pauseBtn);
pauseBtn.addEventListener('click', () => { isRunning() ? pause() : resumeSim(); pauseLabel(); renderTop(); });
setTimeout(pauseLabel, 0);
$('#speedBtn').addEventListener('click', () => {
  const next = { 1: 10, 10: 60, 60: 1 }[speed] ?? 1;
  setSpeed(next);
  $('#speedBtn').innerHTML = speedLabel(next);
  $('#speedBtn').title = next === 1 ? '1 sn = 1 dk' : next === 10 ? '1 sn = 10 dk' : '1 sn = 1 saat';
  $('#date').textContent = `Demo · ${dateLabel()} · 1 sn = ${next === 60 ? '1 saat' : `${next} dk`}`;
});
$('#health').addEventListener('click', (e) => {
  const t = e.target.closest('.tile');
  if (!t) return;
  if (t.dataset.go === 'plan') return focus({ plan: true });
  world.flyTo(t.dataset.go);
  setView(t.dataset.go);
});

function setView(v) { document.body.dataset.view = v; document.querySelectorAll('#views button').forEach((b) => { b.classList.toggle('active', b.dataset.view === v); b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false'); }); }
$('#tfilter').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tf]');
  if (!b || b.disabled) return;
  taskFilter = b.dataset.tf;
  renderTasks();
  $('#cards').scrollTop = 0;
});
$('#views').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.view === 'yatirim') return openInvest();
  if (b.dataset.view === 'satinalma') return focus({ purchasing: true });
  if (b.dataset.view === 'satis') return openSales();
  if (b.dataset.view === 'akis') return openFlow();
  if (b.dataset.view === 'calisan') return focus({ people: true });
  if (b.dataset.view === 'gelecek') { setView('gelecek'); return setTime(timeDay); }
  setView(b.dataset.view);
  world.flyTo(b.dataset.view);
});

// ═══ Asistan ═════════════════════════════════════════════════
let lastAnswer = null;
function runAsk(q) {
  if (!q.trim()) return;
  const t = q.toLocaleLowerCase('tr-TR');
  if (/(vardiya|gün sonu|bugün ne oldu|günün özeti|rapor)/.test(t)) { $('#answer').classList.remove('open'); return focus({ shift: true }); }
  if (/(sabah özeti|günaydın)/.test(t)) return showBrief(true);
  if (/(bilgi gecikme|geç haber|gecikmenin maliyet|kim ne zaman duy|haberdar)/.test(t)) {
    const S = lagSummary();
    const top = S.list.find((x) => x.cost > 1) || S.list[0];
    const txt = !S.recs.length ? 'Henüz arıza kaydı yok. Bir arıza olduğunda her departmanın ne zaman haberdar olduğu, ne zaman üstlendiği ve gecikmenin maliyeti kaydedilir.'
      : `${S.recs.length} arızada bilgi gecikmesinin tahmini maliyeti <b>${money(S.total)}</b>.${top ? ` En çok bekleten: <b>${db.depts[top.d]?.name}</b> (ortalama haberdar olma ${duration(top.avgInform)}${top.avgAck != null ? `, üstlenme ${duration(top.avgAck)}` : ''}${top.cost > 1 ? `, ${money(top.cost)}` : ''}).` : ''} Ayrıntı her arızanın olay panelinde.`;
    $('#answer').innerHTML = `<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div>${txt}</div>`;
    $('#answer').classList.add('open');
    return;
  }
  if (/(çalışan|personel|kim ne|kimler|operatör|ekip)/.test(t)) { $('#answer').classList.remove('open'); return focus({ people: true }); }
  // "5000 adet 10 günde" gibi miktar + süre içeren sorular da satış kontrolüne gider
  const qtyDays = /\d[\d.]*\s*(adet|kavanoz|şişe|parça|tane|birim)?\b.*\d+\s*gün|\d+\s*gün.*\d[\d.]*\s*(adet|kavanoz|şişe|parça|tane)/.test(t);
  if (qtyDays || /(satabilir|söz ver|taahhüt|alabilir miyiz|yetişir mi|yetiştirebilir|teslim tarihi ver|sipariş alsak)/.test(t)) {
    const days = Number((t.match(/(\d+)\s*gün/) || [])[1]) || null;
    const qty = (t.replace(/(\d)\.(\d{3})/g, '$1$2').match(/\d+/g) || []).map(Number).find((n) => n !== days) || null;
    const prod = Object.values(db.products).find((p) => t.includes(p.code.toLocaleLowerCase('tr-TR')) || t.includes(p.name.split(' ')[0].toLocaleLowerCase('tr-TR')));
    openSales({ ...(prod ? { product: prod.code } : {}), ...(qty ? { qty } : {}), ...(days ? { days } : {}), check: true });
    $('#answer').innerHTML = `<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div>Satış kontrolünü açtım: kapasite, malzemelerin tedarikçiden gerçek geliş süreleri ve makinelerin arıza geçmişine göre söz verilebilecek tarihi hesapladım.</div>`;
    $('#answer').classList.remove('open');
    return;
  }
  const sm = q.match(/(ie[-\s]?)?\d{5}(-b)?[-\s]\d{1,3}\b/i);
  if (sm && /(nerede|izle|seri|ürün|hangi|geçti|durum|\d)/.test(t)) {
    if (openUnit(sm[0])) {
      const u = flow.units[tracked];
      const where = !u || u.archived ? 'daha önce tamamlanmış' : u.status === 'done' ? `${clock(u.finishedAt)} tamamlandı` : `şu an ${db.machines[u.cur]?.name} istasyonunda`;
      $('#answer').innerHTML = `<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div><b>${tracked}</b> ${where}. Ürün pasaportunu açtım: geçtiği istasyonlar, operatörler, kullanılan malzemenin rafı ve partisi, beklediği süreler.</div>`;
      $('#answer').classList.remove('open');
    }
    return;
  }
  if (/(akış|akis|hatta ne|hattaki|hangi ürün.*(nerede|hatta)|ürünler nerede|izlenebilir)/.test(t)) {
    openFlow();
    const v = lineView();
    $('#answer').innerHTML = `<div class="who"><span>✦ Asistan</span><button data-close>✕</button></div><div>Hatta şu an <b>${v.stations.filter((s) => s.unit).length} ${UNIT}</b> var${v.reason ? `, hat duruyor (${v.reason})` : `, her ${fmt(v.takt || 0, 1)} dk'da bir ${UNIT} çıkıyor`}. Ürün akışı panelini açtım; bir seri no'ya tıklayınca o ürünün geçmişi açılır.</div>`;
    $('#answer').classList.remove('open');
    return;
  }
  const a = ask(q);
  lastAnswer = a;
  const el = $('#answer');
  el.innerHTML = `<div class="who"><span>✦ Asistan</span><button data-close title="Kapat">✕</button></div><div>${a.text}</div>
    ${a.buttons?.length ? `<div class="acts">${a.buttons.map((b, i) => `<button class="btn ${b.do === 'dispatch' ? 'green' : 'primary'}" data-b="${i}">${b.label}</button>`).join('')}</div>` : ''}`;
  el.classList.add('open');
  if (a.focus) focus(a.focus);
}
$('#askForm').addEventListener('submit', (e) => { e.preventDefault(); runAsk($('#askInput').value); });
// ═══ Hızlı arama: yazarken makine, malzeme, sipariş, seri no ve sayfalar ═══
const PAGES = [
  { k: 'ürün akışı akış izlenebilirlik seri hat', label: 'Ürün akışı', sub: 'Hattaki ürünler ve seri no takibi', ic: 'route', go: () => openFlow() },
  { k: 'üretim planı plan gantt termin sıra', label: 'Üretim planı', sub: 'Siparişlerin tahmini bitişi ve terminleri', ic: 'chart', go: () => focus({ plan: true }) },
  { k: 'satın alma sipariş tedarikçi karne', label: 'Satın alma', sub: 'Sipariş takvimi ve tedarikçi karnesi', ic: 'cart', go: () => focus({ purchasing: true }) },
  { k: 'satış söz teklif taahhüt yeni sipariş', label: 'Satış kontrolü', sub: 'Yeni siparişe söz vermeden önce kontrol', ic: 'tag', go: () => openSales() },
  { k: 'yatırım makine al kapasite geri ödeme', label: 'Yatırım simülasyonu', sub: 'Yeni makine alırsak ne değişir?', ic: 'spark', go: () => openInvest() },
  { k: 'depo raf stok', label: 'Depo', sub: 'Raflar ve stok durumu', ic: 'box', go: () => { setView('depo'); world.flyTo('depo'); } },
  { k: 'sevkiyat rampa tır araç', label: 'Sevkiyat', sub: 'Rampalar ve yüklemeler', ic: 'truck', go: () => { setView('sevkiyat'); world.flyTo('sevkiyat'); } },
];
const norm = (s) => String(s).toLocaleLowerCase('tr-TR');
let sugList = [], sugIdx = -1;
function suggestions(q) {
  const t = norm(q.trim());
  if (t.length < 2) return [];
  const has = (...xs) => xs.some((x) => norm(x).includes(t));
  const out = [];
  const unit = /\d{5}/.test(t) && findUnit(q.trim().split(/\s+/)[0]);
  if (unit) out.push({ ic: 'route', type: 'Ürün', label: unit.serial, sub: `${pName(unit.product)} · ${unit.customer}`, go: () => openUnit(unit.serial) });
  Object.values(db.workOrders).filter((w) => has(w.id, w.customer)).slice(0, 3).forEach((w) =>
    out.push({ ic: 'clock', type: 'Sipariş', label: `${w.customer}`, sub: `${w.id} · ${pName(w.product)} · ${fmt(Math.floor(w.done))}/${fmt(w.qty)} · termin ${clock(w.due)}`, go: () => focus({ plan: true }) }));
  Object.values(db.machines).filter((m) => has(m.name, m.id, m.operator)).slice(0, 3).forEach((m) =>
    out.push({ ic: 'factory', type: 'Makine', label: m.name, sub: `${STATUS[m.status].label}${m.stopReason ? ` · ${m.stopReason}` : ''} · ${m.operator}`, go: () => focus({ type: 'machine', id: m.id }) }));
  Object.values(db.materials).filter((m) => has(m.name, m.code)).slice(0, 4).forEach((m) => {
    const cell = [...m.cellIds].sort((a, b) => db.cells[b].qty - db.cells[a].qty)[0];
    out.push({ ic: 'box', type: 'Malzeme', label: m.name, sub: `${fmt(materialTotal(m.code), 1)} ${m.unit}${cell ? ` · Raf ${cell}` : ''}`, go: () => focus({ type: 'material', code: m.code }) });
  });
  Object.values(db.suppliers).filter((s) => has(s.name)).slice(0, 2).forEach((s) =>
    out.push({ ic: 'cart', type: 'Tedarikçi', label: s.name, sub: `Söz verilen teslim ${lt(s.promisedDays)}`, go: () => focus({ purchasing: true }) }));
  PAGES.filter((p) => has(p.label) || p.k.split(' ').some((w) => w.startsWith(t))).forEach((p) => out.push({ ic: p.ic, type: 'Sayfa', label: p.label, sub: p.sub, go: p.go }));
  return out.slice(0, 8);
}
function renderSuggest() {
  const box = $('#suggest');
  const q = $('#askInput').value;
  sugList = suggestions(q);
  if (!sugList.length) { box.hidden = true; $('#ask').classList.remove('suggesting'); return; }
  sugIdx = Math.min(sugIdx, sugList.length - 1);
  box.hidden = false;
  $('#ask').classList.add('suggesting');
  box.innerHTML = sugList.map((s, i) => `<button type="button" role="option" class="sg${i === sugIdx ? ' on' : ''}" data-sg="${i}" aria-selected="${i === sugIdx}">
    <span class="sg-ic">${icon(s.ic, 16)}</span><span class="sg-t"><b>${s.label}</b><small>${s.sub}</small></span><em>${s.type}</em></button>`).join('') +
    `<div class="sg-foot">↵ ile seç · ya da "<b>Sor</b>" ile asistana sor</div>`;
}
function closeSuggest() { $('#suggest').hidden = true; $('#ask').classList.remove('suggesting'); sugIdx = -1; }
function pickSuggest(i) {
  const s = sugList[i];
  if (!s) return;
  closeSuggest();
  $('#askInput').value = '';
  $('#answer').classList.remove('open');
  s.go();
}
$('#askInput').addEventListener('input', () => { sugIdx = -1; renderSuggest(); });
$('#askInput').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#suggest').hidden) { $('#askInput').blur(); return; } // sık sorulanlar da kapanır
  if ($('#suggest').hidden) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); sugIdx = (sugIdx + 1) % sugList.length; renderSuggest(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); sugIdx = (sugIdx - 1 + sugList.length) % sugList.length; renderSuggest(); }
  else if (e.key === 'Enter' && sugIdx >= 0) { e.preventDefault(); pickSuggest(sugIdx); }
  else if (e.key === 'Escape') closeSuggest();
});
$('#suggest').addEventListener('mousedown', (e) => { const b = e.target.closest('[data-sg]'); if (b) { e.preventDefault(); pickSuggest(Number(b.dataset.sg)); } });
$('#askInput').addEventListener('blur', () => setTimeout(closeSuggest, 120));
$('#askForm').addEventListener('submit', closeSuggest);

$('#chips').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $('#askInput').value = b.textContent;
  runAsk(b.textContent);
});
$('#answer').addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { $('#answer').classList.remove('open'); world.clearHighlight(); return; }
  const qb = e.target.closest('[data-q]');
  if (qb) { $('#askInput').value = qb.dataset.q; return runAsk(qb.dataset.q); }
  const btn = e.target.closest('[data-b]');
  if (!btn || !lastAnswer) return;
  const b = lastAnswer.buttons[Number(btn.dataset.b)];
  const res = routeAct(b, b.label);
  btn.disabled = true;
  btn.textContent = res === 'sent' ? `${dat(firstName(doerFor(b)?.name ?? 'Sorumlu'))} iletildi` : 'Yapıldı';
  refreshAll();
});

// ═══ Detay kartı ═════════════════════════════════════════════
const detail = $('#detail');
const kv = (k, v) => `<div class="kv"><span>${k}</span><span>${v}</span></div>`;
const num = (label, value) => `<div class="num"><small>${label}</small><b>${value}</b></div>`;
const head = (sub, title) => `<div class="d-head"><div><h2>${title}</h2>${sub ? `<div class="d-sub">${sub}</div>` : ''}</div><button class="close" title="Kapat" aria-label="Kapat">✕</button></div>`;
const state = (bg, dot, title, text) => `<div class="state" style="background:${bg}"><i style="background:${dot}"></i><div><b>${title}</b>${text}</div></div>`;
let investSel = 0;       // seçili yatırım adayı

function signature() {
  if (!selected) return 'none';
  const { type, id } = selected;
  if (type === 'machine') { const m = db.machines[id]; const sh = sensorHealth(id); return `m${id}${m.status}${m.stopReason}${m.waitingSpare}${m.plannedMaint}${m.prevAt ?? ''}${Object.values(m.downs).join()}${wiHours}${spareOk(m)}${sh ? `${sh.level}${sh.worst.value.toFixed(1)}` : ''}`; }
  if (type === 'cell') { const c = db.cells[id]; const s = A.shortages.find((x) => x.code === c.material); return `c${id}${c.material}${s ? Math.round(s.at / 15) + '' + !!s.openPO : ''}${db.purchaseOrders.filter((p) => p.code === c.material).map((p) => p.status).join()}`; }
  if (type === 'dock') { const s = db.shipments[id]; return `d${id}${s.status}${Math.round(s.progress * 100)}`; }
  if (type === 'plan') return `p${A.plan.orders.map((o) => o.id + Math.round(o.end / 10)).join()}${A.late.length}${JSON.stringify(db.line.stops)}${A.shortages.map((s) => s.code + !!s.openPO).join()}`;
  if (type === 'invest') return `i${investSel}${db.sequence.join()}`;
  if (type === 'incident') { const i = incidentOf(id); const rec = i && lagFor(i); const L = rec && lagCost(rec); return `in${id}${i ? i.chain.length + i.acts.length + Math.round(i.money / 1000) : 'x'}${db.messages.filter((m) => m.ref?.startsWith(`inc:${id}:`)).map((m) => m.ack).join()}${L ? Math.round(L.total) + L.depts.map((d) => d.state).join('') : ''}`; }
  if (type === 'sales') return `sa${salesSig}`;
  if (type === 'flow') return `fl${flowSig()}${tracked}`;
  if (type === 'unit') return `un${id}${unitSig(id)}`;
  if (type === 'purchasing') return `pu${orderAdvice().map((x) => x.code + x.status).join()}${db.poHistory.length}${db.purchaseOrders.map((p) => p.status).join()}`;
  return type + id;
}

function renderDetail() {
  detailSig = signature();
  document.body.classList.toggle('detail-open', !!selected);
  world.setRightInset(selected ? 390 : 0);
  if (!selected) { detail.classList.remove('open'); return; }
  detail.classList.add('open');
  const { type, id } = selected;
  let html = '';
  if (type === 'plan') html = head('Bugün ve yarın', 'Üretim planı') + planHTML();
  else if (type === 'invest') html = investHTML();
  else if (type === 'purchasing') html = purchasingHTML();
  else if (type === 'incident') html = incidentHTML(id);
  else if (type === 'sales') html = salesHTML();
  else if (type === 'flow') html = flowHTML();
  else if (type === 'unit') html = unitHTML(id);
  else if (type === 'shift') html = shiftHTML();
  else if (type === 'prevday') html = prevDayHTML();
  else if (type === 'people') html = peopleHTML();
  else if (type === 'future') html = futureHTML();
  else if (type === 'datasrc') html = datasrcHTML();
  else if (type === 'machine') html = machineHTML(db.machines[id]);
  else if (type === 'cell') html = cellHTML(db.cells[id]);
  else if (type === 'dock') {
    const s = db.shipments[id];
    const st = { loading: ['Yükleniyor', 'var(--amber)', 'var(--amber-soft)'], ready: ['Sevke hazır', 'var(--green)', 'var(--green-soft)'], departed: ['Yola çıktı', 'var(--blue)', 'var(--blue-soft)'], empty: ['Araç bekleniyor', 'var(--muted)', 'var(--soft)'] }[s.status];
    html = head(`Sevkiyat · Rampa ${s.dock}`, s.status === 'empty' ? 'Rampa boş' : s.customer) +
      state(st[2], st[1], st[0], s.status === 'empty' ? 'Yeni araç birazdan yanaşacak.' : `${Math.round(s.progress * s.qty)}/${s.qty} palet yüklendi`) +
      `<div class="bar"><i style="width:${s.progress * 100}%;background:${st[1]}"></i></div>
      ${s.status === 'ready' ? `<div class="primary-act"><button class="btn green big" data-a="dispatch">${viaLbl({ do: 'dispatch' }, 'Sevk et')}</button></div>` : ''}
      <div class="sec">${kv('Ürün', s.product)}${kv('Miktar', `${s.qty} palet`)}${kv('Araç', s.plate)}${kv('Sevk no', s.id)}</div>`;
  } else if (type === 'lab') {
    html = head('Kalite', 'Kalite Laboratuvarı') + state('var(--green-soft)', 'var(--green)', 'Normal', 'Ret oranı hedefin (%2) altında.') +
      `<div class="sec">${kv('CMM ölçüm makinesi', 'Kalibre')}${kv('Son kalibrasyon', '02.12.2026')}</div>`;
  }
  detail.innerHTML = html;
}

function machineHTML(m) {
  const wo = lineSummary().wo;
  const part = m.maint && db.materials[m.maint.part];
  const partStock = part ? materialTotal(part.code) : 0;
  const ok = spareOk(m);
  const sh = sensorHealth(m.id);
  const st = {
    running: sh && (sh.level === 'warn' || sh.level === 'alarm')
      ? ['Çalışıyor', `${sh.worst.key} ${fmt(sh.worst.value, 1)} ${sh.worst.unit} · uyarı eşiği ${fmt(sh.worst.warn, 1)}`]
      : ['Çalışıyor', 'Normal.'],
    idle: ['Duruyor', m.stopReason || ''],
    maintenance: ['Bakımda', `~${m.maintenanceLeft} dk sonra üretime dönecek.`], fault: ['Arızalı', m.stopReason?.includes('alarm') ? m.stopReason : `Operatör bildirimi: ${m.stopReason}`],
  }[m.status];
  const act = {
    idle: m.waitingFor ? '' : `<button class="btn green big" data-a="start">${viaLbl({ do: 'start', id: m.id }, 'Makineyi başlat')}</button>`,
    fault: m.waitingSpare ? '' : ok || !part ? `<button class="btn red big" data-a="resolve">${viaLbl({ do: 'resolve', id: m.id }, 'Bakım ekibini çağır')}</button>` : `<button class="btn red big" data-a="spare">Acil parça siparişi ver</button>`,
  }[m.status] || '';
  const total = m.runMin + m.downMin;
  const due = maintDue(m);
  const products = Object.values(db.products).filter((p) => routeOf(p.code).includes(m.id));
  const necks = products.filter((p) => bottleneck(p.code) === m.id).map((p) => p.name);
  const loc = part?.cellIds.find((id) => db.cells[id].qty > 0);
  return head(`Üretim hattı · ${m.id}`, m.name) + state(SOFT[m.status], COLOR[m.status], st[0], st[1]) +
    (act ? `<div class="primary-act">${act}</div>` : '') + `
    <div class="sec"><h4>Anlık durum</h4><div class="live">${machineLive(m)}</div><div class="nums" style="margin-top:10px">${num('Kullanılabilirlik', `%${fmt((m.runMin / total) * 100)}`)}${num('Duruş', `${m.downMin} dk`)}${num('Güç', `${m.power} kW`)}</div>
      ${Object.entries(m.downs).map(([k, v]) => kv(k, `${v} dk`)).join('')}</div>
    <div class="sec whatif"><h4>Ne olursa? Bu makine durursa…</h4>
      <div class="seg">${[1, 4, 24].map((h) => `<button class="${wiHours === h ? 'on' : ''}" data-wi="${h}">${h === 24 ? '1 gün' : `${h} saat`}</button>`).join('')}</div>
      ${wiHours ? whatIfHTML(whatIf(m.id, wiHours)) : `<p class="hint-txt">Süre seç: hangi siparişlerin gecikeceği ve kaç ₺ kaybedileceği hesaplansın.</p>`}
    </div>
    <div class="sec"><h4>Bakım & yedek parça</h4>
      ${m.maint ? kv('Sonraki periyodik bakım', `${clock(due)} <small>(${due - db.minute <= 0 ? 'gecikti' : `${duration(due - db.minute)} sonra`})</small>`) + kv('Bakım süresi', `${m.maint.dur} dk`) : kv('Bakım planı', 'tanımlı değil')}
      ${part ? kv('Gereken parça', `${part.name} × ${m.maint.qty}`) + kv('Depoda', ok ? `<span class="loc" data-cell="${loc}">${loc} · ${fmt(partStock)} adet</span>` : `<b style="color:var(--red)">yok</b> · ${part.supplier} ort. ${ltDe(leadStats(part.code).avg)} getiriyor`) : ''}
      ${m.plannedMaint ? kv('Plan', 'bir sonraki ürün değişim ayarında ✓') : ''}
      ${m.prevAt != null ? kv('Önleyici bakım', `${clock(m.prevAt)} · ${m.prevBy ?? 'Bakım'}`) : ''}
      ${part && !ok && !m.waitingSpare && m.status !== 'fault' ? `<div class="inline"><button class="btn primary" data-a="orderpart">Parçayı sipariş ver</button></div>` : ''}
    </div>
    ${sensorHTML(m)}
    ${m.status === 'fault' ? lagHTML({ down: [m.id], key: `ariza-${m.id}` }) : ''}
    <div class="sec">${kv('Kullanan ürünler', products.map((p) => p.name).join(', ') || '—')}${necks.length ? kv('Darboğaz olduğu ürünler', `<b style="color:var(--red)">${necks.join(', ')}</b>`) : ''}${kv('Operatör', m.operator)}${kv('Şu anki iş', wo ? `${wo.id} · ${wo.customer}` : '—')}</div>
    <div class="aibox"><div class="tag">${sensorHealth(m.id) ? 'Operatör + sensör' : 'Sensörsüz takip'}</div><p>${sensorHealth(m.id) ? 'Duruş bildirimi operatör tabletinden, sapma uyarısı makine sensöründen gelir.' : 'Durum operatörün tabletten tek dokunuşla verdiği bildirimden gelir.'}</p>
      ${m.status === 'running' ? `<div class="inline" style="flex-wrap:wrap">${['Arıza', 'Malzeme bekleme', 'Kalite sorunu'].map((r) => `<button class="btn" data-report="${r}">${r}</button>`).join('')}</div><small style="color:var(--muted)">Demo: operatör bildirimi gönder</small>` : ''}
      <button class="side-link" data-optab="${m.id}" style="border:none;padding:8px 0 0">Operatör tabletini göster <span>›</span></button>
    </div>`;
}
function sensorHTML(m) {
  const sh = sensorHealth(m.id);
  if (!sh) return '';
  const row = (label, value, unit, warn, alarm) => {
    const pct = Math.max(4, Math.min(100, (value / alarm) * 100));
    const col = value >= alarm ? 'var(--red)' : value >= warn ? 'var(--amber)' : 'var(--green)';
    return `<div class="sens-row"><span>${label}</span><div class="bar"><i style="width:${pct}%;background:${col}"></i></div><b>${fmt(value, 1)} ${unit}</b></div>`;
  };
  const hot = sh.level === 'warn' || sh.level === 'alarm';
  const pl = hot ? sensorPlan(m.id) : null;
  const spec = pl ? { do: 'preventive', id: m.id, at: pl.slot.at, deadline: pl.deadline } : null;
  return `<div class="sec"><h4>Makine sensörü</h4>
    ${row('Titreşim', sh.now.vib, 'mm/s', sh.lim.vibWarn, sh.lim.vibAlarm)}
    ${row('Sıcaklık', sh.now.temp, '°C', sh.lim.tempWarn, sh.lim.tempAlarm)}
    ${row('Akım', sh.now.amp, 'A', sh.lim.ampWarn, sh.lim.ampAlarm)}
    <p class="hint-txt">${hot
      ? `${sh.worst.key} uyarı eşiğinde (${fmt(sh.worst.value, 1)} ${sh.worst.unit}, eşik ${fmt(sh.worst.warn, 1)}). ${sh.hoursToAlarm != null ? `Bu eğilimle yaklaşık ${fmt(sh.hoursToAlarm, 1)} saat içinde alarm.` : ''} ${m.prevAt != null ? `Önleyici bakım ${clock(m.prevAt)} için planlandı.` : `Bakım en geç ${clock(pl.deadline)}.`}`
      : 'Titreşim, sıcaklık ve akım eşiklerin altında.'}</p>
    ${hot && m.prevAt == null && m.status === 'running' ? `<div class="inline"><button class="btn ai" data-a="preventive">${viaLbl(spec, 'Bakımı planla')}</button></div>` : ''}
  </div>`;
}

// ═══ Operatör tableti ═══════════════════════════════════════
// Sensör yerine: istasyondaki operatörün tek dokunuşluk bildirimi. Eldivenle basılabilecek büyüklükte 4 düğme.
let opMachine = null;
function renderOpTab() {
  let el = $('#opTab');
  if (!opMachine) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'opTab'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Operatör tableti'); document.body.append(el); }
  const m = db.machines[opMachine];
  const st = STATUS[m.status];
  const wo = currentWO();
  el.innerHTML = `<div class="op-dev">
    <div class="op-top"><span>${m.name}</span><button data-op="x" aria-label="Kapat">✕</button></div>
    <div class="op-who">${m.operator} · ${clock()}</div>
    <div class="op-st" style="--c:${st.color}"><i></i>${st.label}${m.stopReason ? `<small>${m.stopReason}</small>` : ''}</div>
    <div class="op-job">${wo ? `${wo.id} · ${wo.customer}<small>${fmt(wo.done)}/${fmt(wo.qty)} ${UNIT}</small>` : 'Atanmış iş yok'}</div>
    <div class="op-btns">
      <button data-op="run" class="g" ${m.status === 'running' ? 'disabled' : ''}>Çalışıyor</button>
      <button data-op="Malzeme bekleme" class="a">Malzeme yok</button>
      <button data-op="Arıza" class="r">Arıza</button>
      <button data-op="Kalite sorunu" class="b">Kalite sorunu</button>
    </div>
    <p class="op-foot">Bu ekran istasyondaki tablette ya da telefonda açılır. Basılan düğme ERP'ye duruş kaydı olarak yazılır; yönetici ekranı anında güncellenir.</p>
  </div>`;
}
document.addEventListener('click', (e) => {
  const o = e.target.closest('[data-optab]');
  if (o) { opMachine = o.dataset.optab; return renderOpTab(); }
  const b = e.target.closest('[data-op]');
  if (!b) { if (e.target.id === 'opTab') { opMachine = null; renderOpTab(); } return; }
  const v = b.dataset.op;
  if (v === 'x') opMachine = null;
  else if (v === 'run') actions.start(opMachine);
  else actions.report(opMachine, v);
  invalidateTL(); refreshAll(); renderOpTab();
  // Sunum sırasında tabletten arıza bildirilirse: tablet kapanır, olay etkisi açılır, sunum metni güncellenir
  if (tourStep >= 0 && v === 'Arıza') { const act = $('#tour [data-t="act"]'); if (act) act.click(); }
});

function whatIfHTML(r) {
  if (!r.uses.length) return `<p class="hint-txt">Bu makine hiçbir ürünün rotasında yok; durması üretimi etkilemez.</p>`;
  if (!r.affected.length) return `<div class="wi ok"><b>Etki yok</b><p>Açık iş emirleri bu sürede ${r.m.name}'nı kullanmıyor veya tampon yeterli.</p></div>`;
  return `<div class="wi">
    <div class="wi-total"><small>Tahmini toplam etki</small><b>${money(r.total)}</b></div>
    ${kv(`Hat duruş maliyeti (${fmt(r.lostHours, 1)} sa)`, money(r.lineCost))}
    ${kv('Gecikme cezaları (sözleşme)', money(r.penalty))}
    ${r.lostMargin ? kv(`Telafi edilemeyen kapasite (hat %${fmt(r.util * 100)} dolu)`, money(r.lostMargin)) : ''}
    <div class="wi-orders">${r.affected.map((x) => `<div><span>${x.w.customer}</span><span>+${duration(x.delta)}${x.late > 0 ? ` <b class="late">termin kaçar (${duration(x.late)})</b>` : ' ✓ yetişir'}</span></div>`).join('')}</div>
    ${r.part ? `<p class="hint-txt">Arıza yedek parça gerektirirse: ${r.part.name} ${r.partStock >= 1 ? `depoda var (${fmt(r.partStock)})` : `<b style="color:var(--red)">depoda yok</b>, ortalama ${ltDe((r.partLead ?? 24) / 24)} gelir`}.</p>` : ''}
  </div>`;
}

function cellHTML(c) {
  const kicker = `Depo · Raf ${c.rack} · Göz ${String(c.bay).padStart(2, '0')} · Kat ${c.level}`;
  if (!c.material) return head(kicker, 'Boş göz') + state('var(--soft)', 'var(--muted)', 'Boş', 'Yeni malzeme yerleştirilebilir.');
  const m = db.materials[c.material];
  const s = A.shortages.find((x) => x.code === m.code);
  const po = db.purchaseOrders.find((p) => p.code === m.code && p.status !== 'Teslim alındı');
  const perDay = usagePerDay()[m.code] || 0;
  const dead = m.idleDays >= DEAD_DAYS && !['Mamul', 'Yedek Parça'].includes(m.cat);
  const spareFor = Object.values(db.machines).filter((x) => x.maint?.part === m.code).map((x) => x.name);
  const cov = coverageDays(m.code);
  const stt = po ? state('var(--blue-soft)', 'var(--blue)', 'Sipariş yolda', `${po.id} · ${fmt(po.qty)} ${m.unit}, ${po.status === 'Yolda' ? `${at(db.minute + po.eta)} gelecek` : 'boşaltılıyor'}.`)
    : s ? state('var(--amber-soft)', 'var(--amber)', `${at(s.at)} yetmeyecek`, `Açık siparişlerin tamamı için ${fmt(s.deficit, 1)} ${m.unit} eksik; ilk yetmeyen ${s.wo} (${cust(s.wo)}). ${orderByTxt(s.orderBy).replace(/^./, (c) => c.toLocaleUpperCase('tr-TR'))}.`)
      : dead ? state('var(--soft)', '#9aa3ad', 'Ölü stok', `${m.idleDays} gündür hareket yok, ${money(materialTotal(m.code) * m.price)} bağlı.`)
        : spareFor.length ? state('var(--ai-soft)', 'var(--ai)', 'Yedek parça', `${spareFor.join(', ')} bakım ve arızaları için.`)
          : cov != null && cov <= 7 ? state('var(--amber-soft)', 'var(--amber)', `~${cov} gün sonra biter`, `Açık siparişler bugün için yetiyor ama yeni sipariş verilmezse talep tahminine göre ~${cov} günde biter. Sipariş zamanı Satın alma takviminde.`)
          : state('var(--green-soft)', 'var(--green)', 'Plan için yeterli', cov != null ? `Yeni sipariş verilmezse talep tahminine göre ~${cov} gün yeter.` : 'Önümüzdeki 30 günlük talebe yeter.');

  const needAt = s?.at ?? orderAdvice().find((x) => x.code === m.code)?.needAt;
  const bestSup = supplierOptions(m.code, needAt ?? db.minute).length ? pickSupplier(supplierOptions(m.code, needAt ?? db.minute)).best.supplier : m.supplier;
  const sq = suggestQty(m.code, s?.deficit ?? 0, bestSup);
  const qty = sq.qty;
  return head(kicker, m.name) + stt + `
    <div class="sec"><div class="nums">${num('Bu gözde', `<span data-k="cq">${fmt(c.qty, 1)}</span>`)}${num('Toplam', `<span data-k="ct">${fmt(materialTotal(m.code), 1)}</span>`)}${num('Günlük kullanım', fmt(perDay, 1))}</div></div>
    ${!po && !dead ? `<div class="primary-act"><button class="btn ${s ? 'primary' : ''} big" data-a="order" data-q="${qty}" data-sup="${bestSup}">${viaLbl({ do: 'order' }, `${fmt(qty)} ${m.unit} sipariş ver`)} · ${bestSup}</button><small class="hint">${sq.days ? `≈ ${fmt(sq.days, 0)} günlük ihtiyaç (tedarik süresi + 3 gün güvenlik)` : 'Palet kapasitesi kadar'}</small></div>` : ''}
    ${supplierSection(m, needAt, qty)}
    <div class="sec"><h4>Bu malzemenin rafları</h4>${m.cellIds.map((cid) => `<span class="loc ${cid === c.id ? 'cur' : ''}" data-cell="${cid}">${cid}</span>`).join('')}</div>
    <details class="more"><summary>Elle stok hareketi ve detaylar</summary>
      <div class="inline"><input type="number" id="amt" value="${Math.max(1, Math.round(m.cap * 0.1))}" min="1" />
      <button class="btn" data-a="in">+ Giriş</button><button class="btn" data-a="out">− Çıkış</button></div>
      ${kv('Stok kodu', m.code)}${kv('Minimum stok', `${fmt(m.min)} ${m.unit}`)}${kv('Birim fiyat', `₺${fmt(m.price, 2)}`)}${kv('Son hareket', `${m.idleDays} gün önce`)}
    </details>`;
}

// Raf kartında: bu malzemeyi kimden aldık, gerçekte kaç günde geldi, şimdi kimden alınmalı?
function supplierSection(m, needAt, qty) {
  const opts = supplierOptions(m.code, needAt);
  if (!opts.length) return '';
  const { best } = pickSupplier(opts);
  const maxD = Math.max(...opts.map((o) => o.max), 1);
  const po = db.purchaseOrders.find((p) => p.code === m.code && p.status !== 'Teslim alındı');
  return `<div class="sec"><h4>Tedarikçiler · gerçek teslim süreleri</h4>
    ${po ? `<div class="dq warn" style="margin-top:0"><b>Sipariş zaten yolda: ${po.id}</b><span>${fmt(po.qty)} ${m.unit} · ${po.supplier} · beklenen geliş ${clock(po.expected ?? db.minute + po.eta)}. Aşağıdaki butonlar <b>ek</b> sipariş verir.</span></div>` : ''}
    ${opts.map((o) => `<div class="sup-row ${o === best ? 'best' : ''}">
      <div class="sup-top"><b>${o.supplier}</b>${o.main ? '<span class="tag-s">ana</span>' : ''}${o === best && needAt ? '<span class="tag-s rec">önerilen</span>' : ''}<span class="sup-avg">ort. ${lt(o.avg)}</span></div>
      <div class="sup-bar"><i style="left:${(o.min / maxD) * 100}%;width:${Math.max(1.5, ((o.max - o.min) / maxD) * 100)}%"></i><em style="left:${(o.avg / maxD) * 100}%"></em><u style="left:${Math.min(100, (o.promised / maxD) * 100)}%" title="söz verilen"></u></div>
      <small>${o.n ? `${o.n} sipariş · en hızlı ${lt(o.min)}, en yavaş ${lt(o.max)} · söz ${lt(o.promised)} · %${o.onTime} zamanında` : 'geçmiş yok, söz verilen süre kullanılıyor'}${o.priceDelta ? ` · fiyat +%${o.priceDelta}` : ''}${needAt ? ` · ${o.inTime ? `<span style="color:var(--green)">${clock(o.arrive)} gelir ✓</span>` : `<span style="color:var(--red)">yetişmez</span>`}` : ''}</small>
      <div class="inline"><button class="btn ${o === best && needAt && !po ? 'primary' : ''}" data-a="order" data-q="${qty}" data-sup="${o.supplier}">${viaLbl({ do: 'order' }, `${po ? 'Ek sipariş: ' : ''}${fmt(qty)} ${m.unit} sipariş ver`)}</button></div>
    </div>`).join('')}
    ${opts[0].last?.length ? `<details class="more"><summary>Son teslimatlar (${opts[0].supplier})</summary>${opts[0].last.map((h) => kv(`${h.id}${h.live ? ' · canlı' : ''}`, `${dayName(h.ordered)} → ${lt(h.days)}`)).join('')}</details>` : ''}
  </div>`;
}

function purchasingHTML() {
  const adv = orderAdvice();
  const urgent = adv.filter((x) => x.status === 'now' || x.status === 'late');
  const chip = { late: ['Geç kalındı', 'var(--red)'], now: ['Şimdi', 'var(--ai)'], soon: ['Yakında', 'var(--amber)'], ok: ['Planlı', 'var(--green)'] };
  const card = supplierScorecard();
  const maxD = Math.max(...card.map((c) => Math.max(c.avg, c.s.promisedDays)), 1);
  return head('Satın alma', 'Sipariş takvimi') +
    state(urgent.length ? 'var(--ai-soft)' : 'var(--green-soft)', urgent.length ? 'var(--ai)' : 'var(--green)',
      urgent.length ? `${urgent.length} malzeme için sipariş zamanı geldi` : 'Şu an sipariş verilmesi gereken malzeme yok',
      'Her malzemenin ne zaman biteceği (açık iş emirleri + talep tahmini) ile tedarikçinin geçmişteki gerçek teslim süresi karşılaştırılır.') + `
    <div class="sec"><h4>En geç sipariş tarihleri</h4>
      ${adv.slice(0, 12).map((x) => `<div class="po-row" data-mat="${x.code}">
        <span class="chip-s" style="background:${chip[x.status][1]}">${chip[x.status][0]}</span>
        <div><b>${x.m.name}</b><small>${clock(x.needAt)} biter · ${x.main.supplier} ort. ${lt(x.main.avg)} · en geç ${x.status === 'late' ? '<b style="color:var(--red)">geçti</b>' : clock(x.latest)}${x.alt ? ` · alternatif ${x.alt.supplier} ${lt(x.alt.avg)}` : ''}</small></div>
      </div>`).join('') || '<p class="hint-txt">30 gün içinde biten malzeme yok.</p>'}
    </div>
    <div class="sec"><h4>Tedarikçi karnesi (gerçek ↔ söz verilen)</h4>
      ${card.map((c) => `<div class="score-row">
        <div class="sup-top"><b>${c.s.name}</b><span class="sup-avg ${c.delay > 0.5 ? 'bad' : ''}">${c.delay > 0.05 ? `+${lt(c.delay)} geç` : 'sözünde'}</span></div>
        <div class="sup-bar"><i style="left:0;width:${(c.avg / maxD) * 100}%"></i><u style="left:${(c.s.promisedDays / maxD) * 100}%"></u></div>
        <small>ort. ${lt(c.avg)} · söz ${lt(c.s.promisedDays)} · %${c.onTime} zamanında · ${c.n} sipariş${c.live ? ` (${c.live} canlı)` : ''}</small>
      </div>`).join('')}
    </div>
    <p class="hint-txt">Kaynak: satinalma_gecmisi.csv (ERP satın alma siparişleri + mal kabul tarihleri). Yeni teslimatlar geldikçe ortalamalar güncellenir. Planlama ERP'deki "söz verilen" süreyi değil gerçekleşen süreyi kullanır.</p>`;
}

// ═══ Departmanlar arası koordinasyon ═════════════════════════
// Oturum: kim giriş yaptı? (demo: şifresiz hesap seçimi)
const USER_KEY = `ft:${template}:user`;
// Demo: uygulama doğrudan yönetici (patron) panelinde açılır; hesap ya da departman seçtirilmez.
// Yönetici yalnızca yönetime gelen mesajları görür; departmanlar kendi bildirimlerini kendileri üstlenir.
const DEMO_MANAGER = true;
let user = DEMO_MANAGER ? db.people.find((p) => p.role === 'patron') || null : db.people.find((p) => p.id === sessionStorage.getItem(USER_KEY)) || null;
let role = !user ? 'yonetim' : user.role === 'patron' ? 'yonetim' : user.role === 'yonetici' ? user.dept : 'personel';
let INC = [], RISKS = [];
const dname = (d) => (d === 'sistem' ? `${icon('spark', 13)} Fabwina` : `${icon(DEPT_IC[d] ?? 'users', 13)} ${db.depts[d]?.name ?? d}`);

// Olay ve öngörüler otomatik olarak ilgili departmanlara iletilir (her departmana kendi işi)
// Yalnızca yapacak işi olan departmana gider; mesajda kendi görevi + zincirdeki kendi payı yazar
function notifyIncident(i, force = false) {
  const ids = [...new Set([...(i.down || []), ...String(i.key || '').split('-').slice(1)])];
  const faults = ids.map((id) => db.machines[id]?.faultAt).filter((t) => t != null);
  const stamp = faults.length ? `:${Math.max(...faults)}` : '';
  [...new Set(i.acts.map((a) => a.dept))].forEach((d) => {
    const mine = [...i.acts.filter((a) => a.dept === d).map((a) => a.text), ...i.chain.filter((c) => c.dept === d).map((c) => c.text)];
    actions.notify('sistem', d, `${i.causeTxt}: ${i.title}`, mine.join(' '), `inc:${i.key}:${d}${stamp}${force ? `:${db.minute}` : ''}`, 'error');
  });
}
// Öngörü: önlemin sahibi olan departmana tek mesaj (diğerlerinin payı bilgi olarak içinde)
function notifyRisk(r) {
  const owner = (r.acts.find((a) => a.label) || r.acts[0]).dept;
  const text = r.acts.map((a) => (a.dept === owner ? a.text : `${dname(a.dept)}: ${a.text}`)).join(' ');
  actions.notify('sistem', owner, `Öngörü: ${r.title}`, text, `risk:${r.key}:${owner}`, 'warn');
}

// Arıza olayının anahtarı o an duran makinelerden oluşur (ör. ariza-M02-M04); başka bir makine durup kalkınca
// anahtar değişir. Açık panel aynı arızalı makinenin güncel olayını göstermeye devam eder.
const incidentOf = (key) => INC.find((x) => x.key === key) || (key?.startsWith('ariza-')
  ? INC.find((x) => x.cause === 'ariza' && key.split('-').slice(1).some((id) => x.down?.includes(id) && db.machines[id]?.status === 'fault'))
  : null);
function incidentHTML(key) {
  const i = incidentOf(key);
  if (!i) return head('Departmanlar arası', 'Plan güncellendi') + state('var(--green-soft)', 'var(--green)', 'Şu anki plana göre zamanında', 'Bu olayın etkilediği siparişler güncel planda termine yetişiyor. Yeni bir duruş olursa sistem tekrar uyarır; sonuç sol üstte "takipte" olarak izleniyor.');
  const msgs = db.messages.filter((m) => m.ref?.startsWith(`inc:${i.key}:`));
  const ackOf = (d) => {
    const m = msgs.find((x) => x.to === d);
    return !m ? '<span class="ack none">bildirilmedi</span>' : m.ack ? `<span class="ack ok">✓ üstlendi (${m.ackAt - m.at} dk)</span>` : `<span class="ack wait">bekliyor · ${db.minute - m.at} dk</span>`;
  };
  const minor = isMinor(i);
  return head(`Sebep: ${i.causeTxt}`, incTitle(i)) +
    state(minor ? 'var(--amber-soft)' : 'var(--red-soft)', minor ? 'var(--amber)' : 'var(--red)', i.money >= 1 ? `Tahmini kayıp ${money(i.money)}` : 'Sözleşme cezası yok, termin kayıyor', `${i.orders.length} sipariş termini kaçırıyor${i.others.length ? `, ${i.others.length} sipariş kayıyor` : ''}.${minor ? ' Etkisi küçük, departmanlara alarm gönderilmedi.' : ' Her departmana kendi görevi iletildi.'}`) + `
    <div class="sec"><h4>Ne yapılmalı?</h4>
      ${i.acts.map((a, k) => `<div class="task"><div class="task-top"><span class="dchip">${dname(a.dept)}</span>${ackOf(a.dept)}</div><p>${a.text}</p>${a.label ? `<button class="btn primary" data-iact="${k}">${a.label}</button>` : ''}</div>`).join('')}
    </div>
    <div class="sec"><h4>Neler etkileniyor?</h4><div class="chain">${i.chain.map((c) => `<div class="link"><span class="dchip">${dname(c.dept)}</span><p>${c.text}</p></div>`).join('')}</div></div>
    ${lagHTML(i)}
    <div class="primary-act"><button class="btn big" data-inotify>Tüm departmanlara yeniden bildir</button></div>
    <p class="hint-txt">Üstlenilmeyen görevler ${db.config.yanitsiz_uyari_dk ?? 90} dakika sonra yönetime "iletişim kopukluğu" olarak düşer.</p>`;
}
function lagHTML(i) {
  const rec = (i?.down?.length === 1 && lagForMachine(i.down[0])) || lagFor(i);
  const L = rec && lagCost(rec);
  if (!L) return '';
  const stateTxt = { done: 'harekete geçti', acked: 'üstlendi', waiting: 'bekliyor', unaware: 'habersiz' };
  return `<div class="sec"><h4>Bilgi gecikmesinin maliyeti</h4>
    <p class="hint-txt" style="margin-top:0">Standart tepki ${L.std} dk. Geç kalan kritik iş hattı uzatır; tutarlar tahminidir.</p>
    <div class="lag">${L.depts.map((d) => `<div class="lag-row"><span>${dname(d.d)}</span><b>${stateTxt[d.state]}</b><small>${d.notified != null ? `haber ${clock(d.notified)}` : 'henüz bildirilmedi'}${d.acked != null ? ` · üstlenme ${clock(d.acked)}` : ''}${d.totalLag ? ` · ${duration(d.totalLag)} gecikme` : ''}</small></div>`).join('')}</div>
    ${L.comps.length ? L.comps.map((c) => kv(c.label, money(c.amount))).join('') : kv('Ek maliyet', 'şu an yok')}
    ${kv('Toplam', L.total ? `<b>${money(L.total)}</b>` : '₺0')}
    ${L.hourly ? `<p class="hint-txt" style="color:var(--red)">${L.critical === 'bakim' ? 'Onarım' : 'Yedek parça siparişi'} başlayana kadar her saat ≈ ${money(L.hourly)} daha.</p>` : ''}
  </div>`;
}
function openIncident(key) { world.clearHighlight(); world.select({ type: 'incident', id: key }); }

// ── Satış: söz vermeden önce kontrol ──
let salesForm = null, salesRes = null, salesSig = 0;
function defaultSalesForm() {
  // Şablondaki örnek satış (fabrika.json → satis_ornegi), yoksa kapasiteden türetilir
  const ex = db.config.satis_ornegi || {};
  const p = db.products[ex.urun] || Object.values(db.products)[0];
  return { customer: ex.musteri || Object.values(db.customers).find((c) => c.priority === 'A')?.name || '', product: p.code, qty: ex.miktar || Math.round((p.rate * 24 * 5) / 100) * 100, days: ex.gun || 6, hour: 17 };
}
function salesQuery() {
  const f = salesForm;
  const due = Math.floor(db.minute / 1440) * 1440 + f.days * 1440 + f.hour * 60;
  return { customer: f.customer || 'Yeni müşteri', product: f.product, qty: Math.max(1, Number(f.qty) || 1), due };
}
function readSalesForm() {
  salesForm = { customer: $('#sCust').value.trim(), product: $('#sProd').value, qty: Number($('#sQty').value), days: Number($('#sDays').value), hour: Number($('#sHour').value) };
}
function openSales(prefill) {
  const { check, ...rest } = prefill || {};
  salesForm = { ...(salesForm || defaultSalesForm()), ...rest };
  if (check) salesRes = ctp(salesQuery());
  salesSig++;
  setView('satis');
  world.clearHighlight();
  if (selected?.type === 'sales') renderDetail(); else world.select({ type: 'sales', id: 's' });
}
function salesHTML() {
  const f = salesForm || (salesForm = defaultSalesForm());
  const unitN = db.config.birim_adi || 'adet';
  let res = '';
  if (salesRes?.error) res = state('var(--red-soft)', 'var(--red)', 'Hesaplanamadı', salesRes.error);
  else if (salesRes) {
    const r = salesRes, q = r.wo;
    const dueTxt = clock(q.due);
    const V = {
      ok: ['var(--green-soft)', 'var(--green)', 'Söz verilebilir', `${fmt(q.qty)} ${unitN}, ${dueTxt} tarihine arıza payı ve malzeme dahil güvenle yetişir.`],
      risky: ['var(--amber-soft)', 'var(--amber)', 'Riskli söz', `İyimser planda yetişir (${clock(r.optEnd)}), ama arıza payı ve malzeme tedarik süresi hesaba katılınca güvenli bitiş ${clock(r.safeEnd)}.`],
      no: ['var(--red-soft)', 'var(--red)', 'Bu tarihte söz verilemez', `Güvenli bitiş ${clock(r.safeEnd)}; termine kadar güvenle ${r.unitsSafe ? `yalnızca ${fmt(r.unitsSafe)} ${unitN} hazır olur` : 'hiçbiri hazır olmaz'}.`],
    }[r.verdict];
    const safeDue = Math.ceil((r.safeEnd + 60) / 60) * 60;
    const leadTxt = (st) => (st.avg < 1 ? `${fmt(st.avg * 24, 1)} saatte` : `${fmt(st.avg, 1)} günde`);
    res = state(V[0], V[1], V[2], V[3]) + `
      <div class="sec"><div class="nums">${num('İyimser bitiş', clock(r.optEnd))}${num('Güvenli bitiş', clock(r.safeEnd))}${num('Termine güvenle', `${fmt(r.unitsSafe)}`)}</div></div>
      <div class="sec"><h4>Neden? (departmanların verisi)</h4>
        ${kv('🏭 Üretim', `rota çalışırlık %${fmt(r.routeAvail * 100, 1)}, arıza tamponu ${duration(r.buffer)}`)}
        ${r.weak.length ? kv('🔧 Bakım', r.weak.map((x) => `${x.m.name} 90 günde ${x.count} arıza`).join(', ')) : ''}
        ${r.spareRisks.length ? kv('🔧 Yedek parça', `<span style="color:var(--red)">${r.spareRisks.map((x) => `${x.m.name}: ${x.part?.name} yok (${fmt(x.spareLead, 1)} gün)`).join(', ')}</span>`) : ''}
        ${r.matIssues.length ? r.matIssues.map((x) => kv(x.m.name, `${fmt(x.short)} ${x.m.unit} eksik · ${x.st.supplier} ${leadTxt(x.st)} getiriyor → ${clock(x.ready)}`)).join('') : kv('🛒 Malzeme', 'stok + yoldaki siparişler yeterli ✓')}
      </div>
      <div class="sec"><h4>Seçenekler</h4>
        ${r.verdict === 'ok' ? `<button class="btn green big" data-sopt="asis">Onayla: ${fmt(q.qty)} ${unitN}, ${dueTxt}</button>` : ''}
        ${r.verdict !== 'ok' ? `<button class="btn primary big" data-sopt="safe">Güvenli tarihle onayla: ${clock(safeDue)}</button>` : ''}
        ${r.unitsSafe > 0 && r.unitsSafe < q.qty && r.verdict !== 'ok' ? `<button class="btn big" data-sopt="split">Kısmi teslim: ${fmt(r.unitsSafe)} ${unitN} ${dueTxt} + ${fmt(q.qty - r.unitsSafe)} ${unitN} ${clock(safeDue)}</button>` : ''}
        ${r.verdict !== 'ok' && r.prio.ok ? `<button class="btn big" data-sopt="prio">Öncelik vererek onayla (${dueTxt})</button>
          <p class="hint-txt">Öncelik verilirse etkilenenler: ${r.prio.impact.map((x) => `${x.w.customer} +${duration(x.delta)}${x.newlyLate ? ' <b style="color:var(--red)">termin kaçar</b>' : ''}`).join(', ') || 'yok'}.</p>` : ''}
        ${r.verdict === 'risky' ? `<button class="btn big" data-sopt="asis">Riski kabul ederek ${dueTxt} onayla</button>` : ''}
      </div>
      <p class="hint-txt">${user?.dept === 'satis' ? 'Onaylanınca iş emri ERP\'ye girer; Üretim, Satın alma, Depo, Sevkiyat ve gerekirse Bakım\'a kendi görevi otomatik iletilir.' : `Seçtiğin seçenek <b>Satış departmanına (${managerOf('satis')?.name ?? 'Satış'})</b> teklif olarak iletilir; müşteriyle teyit edip iş emrini onlar açar. Buradan doğrudan satış emri verilmez.`}</p>`;
  }
  return head('Satış · söz vermeden önce', 'Bu siparişi alabilir miyiz?') + `
    <div class="sform">
      <label>Müşteri<input id="sCust" list="custList" value="${f.customer}" /></label>
      <datalist id="custList">${Object.values(db.customers).map((c) => `<option value="${c.name}">${c.priority} müşteri</option>`).join('')}</datalist>
      <label>Ürün<select id="sProd">${Object.values(db.products).filter((p) => p.rate > 0).map((p) => `<option value="${p.code}" ${p.code === f.product ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label>
      <div class="srow"><label>Miktar<input id="sQty" type="number" min="1" value="${f.qty}" /></label>
      <label>Kaç gün sonra<input id="sDays" type="number" min="0" value="${f.days}" /></label>
      <label>Saat<input id="sHour" type="number" min="0" max="23" value="${f.hour}" /></label></div>
      <button class="btn ai big" data-scheck>✦ Kapasite, malzeme ve riski kontrol et</button>
    </div>${res}`;
}
function confirmSale(opt) {
  readSalesForm();
  const q = salesQuery();
  const r = salesRes;
  if (!r || r.error) return;
  // Satış kararını merkez vermez: talep Satış departmanına iletilir, müşteriyle onlar teyitleşir
  const sp = user?.dept === 'satis' ? null : managerOf('satis');
  if (sp) {
    const pn = db.products[q.product].name;
    delegate({ key: `sale-${q.customer}-${q.product}-${q.qty}`, title: `Sipariş teklifi: ${q.customer}, ${fmt(q.qty)} ${pn}`, what: 'Satış\'a iletildi', to: sp.id, run: () => applySale(opt, q, r) });
    salesRes = null; salesSig++;
    return renderDetail();
  }
  applySale(opt, q, r);
}
function applySale(opt, q, r) {
  const safeDue = Math.ceil((r.safeEnd + 60) / 60) * 60;
  const due = opt === 'safe' ? safeDue : q.due;
  const id = actions.addOrder({ ...q, due, position: opt === 'prio' ? r.prio.pos : null });
  if (opt === 'split') actions.splitOrder(id, r.unitsSafe, safeDue);
  const pn = db.products[q.product].name;
  actions.notify('satis', 'uretim', `Yeni sipariş: ${q.customer}`, `${id}: ${fmt(q.qty)} ${pn}, termin ${clock(due)}${opt === 'split' ? ` (kısmi: ${fmt(r.unitsSafe)} adet ${clock(q.due)})` : ''}${opt === 'prio' ? ', öncelikli' : ''}. Üretim planına eklendi.`, `sale-${id}-u`);
  if (r.matIssues.length) actions.notify('satis', 'satinalma', `Yeni sipariş için malzeme: ${q.customer}`, r.matIssues.map((x) => `${x.m.name}: ${fmt(x.short)} ${x.m.unit} eksik (${x.st.supplier})`).join('; ') + '. Sipariş zamanı kartlarına eklendi.', `sale-${id}-s`, 'warn');
  actions.notify('satis', 'depo', `Malzeme rezervasyonu: ${id}`, `${pn} × ${fmt(q.qty)} için reçete malzemeleri ayrılsın.`, `sale-${id}-d`);
  actions.notify('satis', 'sevkiyat', `Araç planla: ${q.customer}`, `${id} için ${clock(due)} sevkiyat randevusu.`, `sale-${id}-v`);
  if (r.weak.length || r.spareRisks.length) actions.notify('satis', 'bakim', `Riskli rota: ${id}`, `Siparişin rotasında: ${[...r.weak.map((x) => `${x.m.name} (${x.count} arıza)`), ...r.spareRisks.map((x) => `${x.m.name} için ${x.part?.name} yok`)].join(', ')}. Önleyici bakım önerilir.`, `sale-${id}-b`, 'warn');
  if (opt === 'prio') r.prio.impact.filter((x) => x.newlyLate).forEach((x) => actions.notify('uretim', 'satis', `Öncelik etkisi: ${x.w.customer}`, `${id} öne alındığı için ${x.w.customer} siparişi ${duration(x.delta)} kayıyor; müşteriye bilgi verilmeli.`, `prio-${id}-${x.id}`, 'warn'));
  toast({ level: 'success', title: 'Sipariş onaylandı', text: `${id} · ${q.customer}. İlgili departmanlara bildirildi.` });
  salesRes = null; salesSig++;
  invalidateAdvice(); invalidateTL(); refreshAll(); renderDetail();
}

// ── Mesaj kutusu (departman görünümüne göre) ──
function renderInbox() {
  const mine = db.messages.filter((m) => (role === 'yonetim' ? m.to === 'yonetim' : m.to === role)).slice(0, 30);
  const open = mine.filter((m) => !m.ack).length;
  $('#inboxCount').textContent = open ? String(open) : '';
  const deptStat = role === 'yonetim' && !DEMO_MANAGER ? `<div class="dstat">${Object.values(db.depts).filter((d) => d.code !== 'yonetim').map((d) => {
    const ms = db.messages.filter((m) => m.to === d.code), w = ms.filter((m) => !m.ack).length;
    return `<button class="ds ${w ? (ms.some((m) => !m.ack && m.escalated) ? 'bad' : 'wait') : 'ok'}" data-role="${d.code}" title="${d.owner} · görünümüne geç">${icon(DEPT_IC[d.code] ?? 'users', 13)} ${d.name}<b>${w || '✓'}</b></button>`;
  }).join('')}</div>` : '';
  setHTML($('#inboxList'), deptStat + (mine.map((m) => `<div class="msg ${m.level} ${m.ack ? 'acked' : ''}">
      <div class="msg-top"><span>${dname(m.from)} → ${dname(m.to)}</span><time>${clock(m.at)}</time></div>
      <b>${m.title}</b><p>${m.text}</p>
      <div class="acts">${m.ack ? `<small>✓ ${m.ackAt - m.at} dk sonra üstlenildi</small>` : `<button class="btn primary" data-ack="${m.id}">Üstlendim</button>`}${m.ref?.startsWith('inc:') ? `<button class="link" data-openinc="${m.ref.split(':')[1]}">Olayı aç →</button>` : ''}</div>
    </div>`).join('') || `<p class="hint-txt">${role === 'yonetim' ? `Yönetime gelen mesaj yok. Departmanlar kendi uyarılarını üstlenir; ${db.config.yanitsiz_uyari_dk ?? 90} dk içinde üstlenilmeyen uyarı buraya düşer.` : 'Bu departmana mesaj yok.'}</p>`));
}
$('#inboxList').addEventListener('click', (e) => {
  const a = e.target.closest('[data-ack]');
  if (a) { actions.ack(Number(a.dataset.ack)); renderInbox(); return refreshAll(); }
  const o = e.target.closest('[data-openinc]');
  if (o) return openIncident(o.dataset.openinc);
  const r = e.target.closest('[data-role]');
  if (r) setRole(r.dataset.role);
});
function setRole(r) {
  if (DEMO_MANAGER && r !== 'yonetim') return; // demo yalnızca yönetici panelinde çalışır
  if (user && user.role !== 'patron') return; // yöneticiler yalnızca kendi departmanını görür
  role = r;
  localStorage.setItem('fabrika:role', r);
  $('#roleSel').value = r;
  $('#todoTitle').textContent = r === 'yonetim' ? 'Yapılacaklar' : `${db.depts[r]?.name} · işlerim`;
  if (!r) return;
  renderInbox();
  refreshAll();
}
$('#roleSel').innerHTML = Object.values(db.depts).map((d) => `<option value="${d.code}">${d.code === 'yonetim' ? 'Yönetim (tümü)' : d.name}</option>`).join('');
$('#roleSel').value = role;
$('#roleSel').addEventListener('change', (e) => setRole(e.target.value));
// Sol panel açılır-kapanır; tercih tarayıcıda hatırlanır
function setTodoOpen(open) {
  document.body.classList.toggle('todo-closed', !open);
  const b = $('#todoToggle');
  b.setAttribute('aria-expanded', String(open));
  b.title = open ? 'Paneli kapat' : 'Yapılacaklar panelini aç';
  b.setAttribute('aria-label', b.title);
  localStorage.setItem('fabwina:todo', open ? '1' : '0');
}
setTodoOpen(localStorage.getItem('fabwina:todo') !== '0');
$('#todoToggle').addEventListener('click', (e) => { e.stopPropagation(); setTodoOpen(document.body.classList.contains('todo-closed')); });
$('#todo').addEventListener('click', () => { if (document.body.classList.contains('todo-closed')) setTodoOpen(true); });
$('#todoTitle').textContent = role === 'yonetim' ? 'Yapılacaklar' : role === 'personel' ? 'İşlerim' : `${db.depts[role]?.name} · işlerim`;
document.body.classList.toggle('staff', role === 'personel');

function planHTML() {
  const now = db.minute;
  const orders = A.plan.orders;
  const t1 = Math.max(...orders.map((o) => Math.max(o.end, o.due)), now + 60) + 30;
  const x = (t) => `${((t - now) / (t1 - now)) * 100}%`;
  const ticks = [];
  for (let h = Math.ceil(now / 240) * 240; h < t1; h += 240) ticks.push(`<span class="tick" style="left:${x(h)}">${clock(h)}</span>`);
  const l = lineSummary();
  const stops = Object.entries(l.stops);
  return `
    ${state(A.late.length ? 'var(--red-soft)' : 'var(--green-soft)', A.late.length ? 'var(--red)' : 'var(--green)', A.late.length ? `${A.late.length} sipariş gecikme riski taşıyor` : 'Tüm siparişler zamanında', 'Rota süreleri, ürün değişim ayarları, stok ve yoldaki siparişler hesaba katıldı.')}
    <div class="gantt"><div class="axis">${ticks.join('')}</div>
      ${orders.map((o) => {
        const w = db.workOrders[o.id];
        return `<div class="g-row"><div class="g-name"><b>${w.customer}</b><small>${w.id} · ${fmt(w.qty - w.done)} ${UNIT} · bitiş ${clock(o.end)}</small></div>
          <div class="g-track"><i class="g-bar ${o.late > 0 ? 'late' : ''}" style="left:${x(o.start)};width:calc(${x(o.end)} - ${x(o.start)})"></i><i class="g-due" style="left:${x(o.due)}" title="Termin ${clock(o.due)}"></i></div></div>`;
      }).join('')}
      <div class="g-legend"><span><i class="g-bar"></i>Tahmini üretim</span><span><i class="g-bar late"></i>Gecikecek</span><span><i class="g-due"></i>Termin</span></div>
    </div>
    ${A.late.filter((lt) => lt.fix).map((lt) => `<div class="primary-act"><button class="btn primary big" data-fix="${lt.id}">Sırayı değiştir: ${db.workOrders[lt.id].customer} yetişsin</button></div>`).join('')}
    <div class="sec"><h4>Bu vardiya hat duruşları (operatör bildirimlerinden)</h4>${stops.length ? stops.map(([k, v]) => kv(k, `${v} dk`)).join('') : kv('Duruş yok', '✓')}${kv('Hat kullanılabilirliği', `%${fmt(l.availability * 100)}`)}</div>
    <div class="sec"><h4>Yaklaşan malzeme ihtiyaçları</h4>${A.shortages.length ? A.shortages.map((s) => kv(s.m.name, s.openPO ? 'sipariş yolda' : `${clock(s.at)} · ${s.orderBy <= db.minute ? '<b class="red">sipariş gecikti</b>' : `en geç ${clock(s.orderBy)} sipariş`}`)).join('') : kv('Plan için tüm malzemeler yeterli', '✓')}</div>`;
}

// ═══ Yatırım simülasyonu ═════════════════════════════════════
const cands = () => db.config.yatirim_adaylari || [];
function openInvest(idx = investSel) {
  investSel = idx;
  setView('yatirim');
  world.clearHighlight();
  world.select({ type: 'invest', id: 'invest' });
  showInvestIn3D();
}
function showInvestIn3D() {
  const c = cands()[investSel];
  if (!c) return;
  const r = investment(c);
  world.showGhost(c, `<i style="background:#7b68ee"></i><b>✦ ${c.etki === 'paralel' ? 'Yeni' : 'Yenileme'}: ${c.ad}</b><em>${money(c.fiyat)}</em>`);
  const map = {};
  r.products.forEach((x) => { map[x.before.neck] = '⚑ Şimdiki darboğaz'; });
  r.products.forEach((x) => { if (x.after.neck !== x.before.neck) map[x.after.neck] = '→ Yatırım sonrası darboğaz'; });
  world.setBottlenecks(map);
}
let investGrowth = null; // null → fabrika.json varsayımı
function investHTML() {
  const list = cands();
  if (!list.length) return head('Yatırım', 'Aday yok') + `<p>fabrika.json içinde "yatirim_adaylari" tanımlanmamış.</p>`;
  const r = investment(list[investSel], investGrowth ?? undefined);
  const name = (id) => db.machines[id]?.name ?? id;
  const insight = r.extraUnits < 1
    ? `<b>Bu yatırım kapasiteyi artırmaz.</b> ${name(r.cand.istasyon)} hiçbir ürünün darboğazı değil; hat en yavaş istasyon kadar hızlı çalışır (${[...new Set(r.products.map((x) => name(x.before.neck)))].join(', ')}).`
    : `<b>Darboğaz kayıyor:</b> ${r.products.filter((x) => x.before.neck !== x.after.neck).map((x) => `${x.p.name}: ${name(x.before.neck)} → ${name(x.after.neck)}`).join('; ')}. Bir sonraki yatırım adayı yeni darboğaz olmalı.`;
  const row = (k, a, b, good) => `<tr><td>${k}</td><td>${a}</td><td class="${good === true ? 'up' : good === false ? 'down' : ''}">${b}</td></tr>`;
  return head('Sanal yerleştirme', 'Yatırım simülasyonu') + `
    <div class="cands">${list.map((c, i) => `<button class="cand ${i === investSel ? 'on' : ''}" data-cand="${i}"><b>${c.ad}</b><small>${c.aciklama} · ${money(c.fiyat)}</small></button>`).join('')}</div>
    <div class="state" style="background:${r.extraUnits < 1 ? 'var(--amber-soft)' : 'var(--ai-soft)'}"><div>${insight}</div></div>
    <table class="cmp"><thead><tr><th></th><th>Şimdi</th><th>Yatırımla</th></tr></thead><tbody>
      ${r.products.map((x) => row(x.p.name, `${fmt(x.before.rate, 1)}/sa<br><small>${name(x.before.neck)}</small>`, `${fmt(x.after.rate, 1)}/sa<br><small>${name(x.after.neck)}</small>`, x.after.rate > x.before.rate + 0.01 ? true : null)).join('')}
      ${row('Aylık kapasite (aynı ürün karması)', `${fmt(r.capB.unitsAtMix)} ${UNIT}`, `${fmt(r.capA.unitsAtMix)} ${UNIT}`, r.extraUnits > 1 ? true : null)}
      ${row('Hat doluluğu (talep tahminiyle)', `%${fmt(r.capB.util * 100)}`, `%${fmt(r.capA.util * 100)}`, r.capA.util < r.capB.util - 0.005 ? true : null)}
      ${row('Geciken açık sipariş', r.lateB, r.lateA, r.lateA < r.lateB ? true : r.lateA > r.lateB ? false : null)}
      ${row('Satılabilir ek üretim / ay', '—', `${fmt(r.sellable)} ${UNIT}${r.sellable < r.extraUnits - 1 ? `<br><small>${fmt(r.extraUnits - r.sellable)} ${UNIT} için alıcı yok</small>` : ''}`, r.sellable > 1 ? true : r.extraUnits > 1 ? false : null)}
      ${row('Ek katkı payı / ay', '—', money(r.gain), r.gain > 0 ? true : null)}
      ${row('Ek enerji / ay', '—', money(r.energy), false)}
      ${row('Geri ödeme', '—', isFinite(r.payback) ? `<b>${fmt(r.payback, 1)} ay</b>` : 'yok', isFinite(r.payback) ? true : false)}
    </tbody></table>
    <div class="sec"><h4>Talep varsayımı</h4><div class="seg" role="group" aria-label="Talep büyümesi">${[0, 0.1, 0.25, 0.5].map((g) => `<button class="${Math.abs(g - r.growth) < 0.001 ? 'on' : ''}" data-growth="${g}">${g ? `+%${g * 100}` : 'Aynı kalır'}</button>`).join('')}</div>
    <p class="hint-txt">Aylık talep tahmini ${fmt(r.capB.units)} ${UNIT}; varsayımla ${fmt(r.demandAhead)} ${UNIT}. Şu anki kapasite ${fmt(r.capB.unitsAtMix)} ${UNIT}. Ek kapasite yalnızca bu farkı karşıladığı kadar kazanç sayılır. Kapasite ERP rota sürelerinden, katkı payı satış fiyatı − maliyetten.</p></div>`;
}

// ═══ Vardiya özeti ═══════════════════════════════════════════
// Yöneticinin akşam elle yazıp WhatsApp grubuna attığı raporu sistem hazırlar:
// ne üretildi, ne durdu, hangi önlem tuttu, ne bekliyor. Düz metin → her yere yapıştırılır.
function shiftSummary() {
  const from = db.shiftStart, l = lineSummary();
  const since = db.log.filter((e) => (e.at ?? 0) >= from).reverse();
  const stops = since.filter((e) => e.level === 'error' || (e.level === 'warn' && /Üretim|Bakım|Depo/.test(e.source))).slice(-5);
  const claims = db.claims;
  const open = db.purchaseOrders.filter((p) => p.status !== 'Teslim alındı');
  const now = buildTasks().filter((t) => t.rank <= 1).slice(0, 4);
  const lines = [];
  lines.push(`*${db.config.ad} · ${onShift() ? 'Vardiya durumu' : 'Gün sonu özeti'}*`);
  lines.push(`${dateLabel()} · ${clock(from)}–${clock()}`);
  lines.push('');
  lines.push(`*Üretim:* ${fmt(db.producedToday)} ${UNIT} çıktı. Hat şu an ${l.running ? `çalışıyor (${fmt(l.rate, 1)} ${UNIT}/saat, ${l.wo?.customer ?? '—'})` : `duruyor: ${l.reason}`}.`);
  lines.push(`*Siparişler:* ${A.late.length ? `${A.late.length} sipariş gecikme riskinde: ${A.late.slice(0, 3).map((x) => `${cust(x.id)} (~${duration(x.late)})`).join(', ')}` : 'açık siparişlerin hepsi termine yetişiyor'}.`);
  if (stops.length) { lines.push('*Duruşlar / sorunlar:*'); stops.forEach((e) => lines.push(`- ${e.time} ${e.source}: ${e.text.replace(/<[^>]+>/g, '')}`)); }
  else lines.push('*Duruşlar:* kayıtlı duruş yok.');
  if (claims.length) {
    lines.push('*Alınan önlemler:*');
    claims.slice(-6).forEach((c) => lines.push(`- ${c.label}: ${!c.done ? 'takipte' : c.ok ? 'tuttu' : 'yetmedi'}`));
  }
  const hot = Object.values(db.machines).map((m) => ({ m, sh: sensorHealth(m.id) })).filter((x) => x.sh && (x.sh.level === 'warn' || x.sh.level === 'alarm'));
  if (hot.length) lines.push(`*Sensör uyarısı:* ${hot.map((x) => `${x.m.name} ${x.sh.worst.key} ${fmt(x.sh.worst.value, 1)} ${x.sh.worst.unit}${x.m.prevAt != null ? ` (bakım ${clock(x.m.prevAt)})` : ''}`).join('; ')}.`);
  const lag = lagSummary();
  if (lag.recs.length) lines.push(`*Bilgi gecikmesi:* ${lag.recs.length} arıza kaydı${lag.total ? `, tahmini ek maliyet ${money(lag.total)}` : ', ek maliyet yok'}.`);
  if (open.length) lines.push(`*Yoldaki siparişler:* ${open.map((p) => `${db.materials[p.code].name} ${fmt(p.qty)} ${db.materials[p.code].unit} (${p.supplier}, ${at(p.expected ?? db.minute + p.eta)})`).join('; ')}.`);
  const rqs = requests.filter((r) => r.at >= from || r.doneAt >= from);
  if (rqs.length) lines.push(`*Verilen görevler:* ${rqs.length} · yapılan ${rqs.filter((r) => r.status === 'yapildi').length} · hatırlatma gereken ${rqs.filter((r) => r.remindedAt).length}${rqs.filter((r) => r.status !== 'yapildi').length ? ` · bekleyen: ${rqs.filter((r) => r.status !== 'yapildi').map((r) => `${r.title} (${person(r.to)?.name})`).join('; ')}` : ''}.`);
  lines.push(now.length ? `*${onShift() ? 'Sıradaki işler' : 'Yarının ilk işleri'}:*\n${now.map((t) => `- ${t.title}`).join('\n')}` : '*Sıradaki işler:* acil iş yok.');
  lines.push('');
  lines.push('_Fabwina · ERP verisinden otomatik hazırlandı_');
  return lines.join('\n');
}
// Önceki günün gün sonu özeti: Fabwina'nın kaydettiği son rapor; yoksa dünün ERP kayıtlarından derlenir
function prevDayHTML() {
  const fmtTxt = (txt) => txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>');
  const r = db.dayReports.at(-1);
  if (r) {
    return head(r.at != null ? dayName(r.at) : 'Önceki gün', 'Gün sonu özeti') +
      `<p class="hint-txt" style="margin-top:0">Vardiya sonunda otomatik hazırlanan rapor.</p><div class="shift-txt">${fmtTxt(r.text)}</div>`;
  }
  const d0 = Math.floor(db.minute / 1440) * 1440, y0 = d0 - 1440;
  const faults = db.faultHistory.filter((f) => f.at >= y0 && f.at < d0);
  const recv = db.poHistory.filter((p) => p.delivered >= y0 && p.delivered < d0);
  const ordered = db.poHistory.filter((p) => p.ordered >= y0 && p.ordered < d0);
  const mname = (c) => db.materials[c]?.name ?? c;
  const lines = [`*${dayName(y0)} · gün sonu*`];
  // Üretim ve duruşlar: "Gelecek 30 gün" ekranındaki geçmiş günle aynı kayıt (örnek geçmiş)
  const past = getTL().days.find((x) => x.d === -1);
  if (past) {
    lines.push(`*Üretim:* ~${fmt(past.produced)} ${UNIT} · kullanılabilirlik %${fmt(past.availPct * 100)}.`);
    const stops = Object.entries(past.machines).filter(([, v]) => v.text !== 'Duruş yok').map(([id, v]) => `${db.machines[id]?.name}: ${v.text}`);
    if (stops.length) lines.push(`*Operatör duruş kayıtları:* ${stops.join('; ')}.`);
  }
  lines.push(faults.length ? `*Arızalar:* ${faults.map((f) => `${db.machines[f.machine]?.name ?? f.machine} ${f.reason ? `(${f.reason}) ` : ''}${duration(f.dur)}`).join('; ')}.` : '*Arızalar:* ERP bakım kaydında arıza yok.');
  lines.push(recv.length ? `*Mal kabul:* ${recv.length} teslimat · ${[...new Set(recv.map((p) => mname(p.code)))].slice(0, 4).join(', ')}${recv.length > 4 ? '…' : ''}.` : '*Mal kabul:* teslimat yok.');
  if (ordered.length) lines.push(`*Verilen siparişler:* ${ordered.length} · ${[...new Set(ordered.map((p) => p.supplier))].join(', ')}.`);
  const late = recv.filter((p) => { const s = db.suppliers[p.supplier]; return s && p.days > s.promisedDays + 0.05; });
  if (late.length) lines.push(`*Geç gelen:* ${late.map((p) => `${mname(p.code)} (${p.supplier}, ${fmt(p.days, 1)} gün)`).join('; ')}.`);
  return head(dayName(y0), 'Önceki gün sonu') +
    `<p class="hint-txt" style="margin-top:0"><b>Örnek geçmiş · demo verisi.</b> Dünün özeti ERP kayıtlarından (üretim, duruş, arıza ve satın alma geçmişi) derlendi. Bugünden itibaren gün sonu özeti her vardiya bitiminde otomatik hazırlanır ve burada saklanır.</p><div class="shift-txt">${fmtTxt(lines.join('\n'))}</div>`;
}
function shiftHTML() {
  const txt = shiftSummary();
  const html = txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>');
  return head('Şu ana kadar', 'Vardiya durumu') +
    `<p class="hint-txt" style="margin-top:0">Vardiya devam ediyor. Gün sonu özeti ${shift() ? hhmm(shift().e) : 'gün sonunda'} otomatik hazırlanır ve ekranın ortasında açılır.</p>
    <div class="shift-txt">${html}</div>
    <div class="inline" style="gap:8px;margin-top:12px"><button class="btn primary" id="shiftCopy">${icon('check', 14)} Metni kopyala</button><button class="btn" id="shiftTxt">İndir (.txt)</button></div>`;
}
document.addEventListener('click', async (e) => {
  if (e.target.closest('#shiftCopy')) {
    const b = e.target.closest('#shiftCopy');
    try { await navigator.clipboard.writeText(shiftSummary()); b.textContent = 'Kopyalandı'; }
    catch { const r = document.createRange(); r.selectNodeContents(detail.querySelector('.shift-txt')); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent = 'Seçildi, Ctrl+C ile kopyalayın'; }
  }
  if (e.target.closest('#shiftTxt')) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + shiftSummary().replace(/[*_]/g, '')], { type: 'text/plain;charset=utf-8' }));
    a.download = `vardiya-ozeti-${dateLabel().replace(/\s+/g, '-')}.txt`; a.click();
  }
});

// ═══ Ürün akışı ve izlenebilirlik ════════════════════════════
let tracked = null;      // izlenen ürünün seri no'su
let unitQuery = '';
const pName = (code) => db.products[code]?.name ?? code;
const shortSerial = (s) => s.replace(/-(\d{3})$/, '-<b>$1</b>');
function openFlow() {
  setView('akis');
  world.clearHighlight();
  world.select({ type: 'flow', id: 'flow' });
  world.flyTo('uretim');
}
function openUnit(serial) {
  const u = findUnit(serial);
  if (!u) { toast({ level: 'error', title: 'Ürün bulunamadı', text: `${serial} için kayıt yok. Örnek: ${flow.finished[0] ?? 'IE-24081-023'}` }); return false; }
  tracked = u.serial;
  setView('akis');
  world.clearHighlight();
  world.select({ type: 'unit', id: u.serial });
  if (u.cur) world.focusMachine(u.cur); else world.flyTo('uretim');
  return true;
}
function flowTags() {
  if (!['flow', 'unit'].includes(selected?.type) || timeDay !== 0) return {};
  const v = lineView();
  const map = {};
  v.stations.forEach((s) => {
    if (!s.unit) return;
    map[s.station] = { serial: s.unit.serial, tracked: s.unit.serial === tracked, wait: !!v.reason, html: `<span>${pName(s.unit.product).split(' ')[0]}</span>${shortSerial(s.unit.serial)}` };
  });
  return map;
}
function flowSig() {
  const v = lineView();
  return `${v.stations.map((s) => s.station + (s.unit?.serial ?? '-') + s.machine?.status).join()}${v.reason}${v.setup > 0}${flow.finished.length}${db.sequence.join()}${db.purchaseOrders.map((p) => p.status).join()}${Object.values(db.shipments).map((s) => s.status).join()}`;
}
function flowHTML() {
  const v = lineView();
  const inLine = v.stations.filter((s) => s.unit).length;
  const neckM = v.stations.find((s) => s.neck)?.machine;
  let st;
  if (!v.wo) st = state('var(--soft)', 'var(--muted)', 'Hat boş', 'Açık iş emri kalmadı.');
  else if (v.setup > 0 || db.line.product !== v.wo.product) st = state('var(--blue-soft)', 'var(--blue)', 'Ürün değişim ayarı', `${pName(v.wo.product)} için hat hazırlanıyor${v.setup > 0 ? `, ${v.setup} dk kaldı` : ''}. Hat boş.`);
  else if (v.reason) st = state('var(--red-soft)', 'var(--red)', `Hat duruyor: ${v.reason}`, `${inLine} ${UNIT} hatta bekliyor. Her dakika duruş, içerideki ürünlerin kaydına yazılıyor.`);
  else st = state('var(--green-soft)', 'var(--green)', 'Hat akıyor', `Her <strong>${fmt(v.takt, 1)} dk</strong>'da bir ${UNIT} çıkıyor. Hızı ${neckM?.name ?? 'darboğaz'} belirliyor.`);
  const yolda = db.purchaseOrders.filter((p) => p.status === 'Yolda').length;
  const bos = db.purchaseOrders.filter((p) => p.status === 'Boşaltılıyor').length;
  const crit = A.shortages.filter((s) => !s.openPO).length;
  const ready = Object.values(db.shipments).filter((s) => s.status === 'ready').length;
  const loading = Object.values(db.shipments).filter((s) => s.status === 'loading').length;
  const stage = (go, k, val, sub, warn) => `<button class="fl-stage${warn ? ' warn' : ''}" data-fgo="${go}"><small>${k}</small><b>${val}</b><em>${sub}</em></button>`;
  const strip = `<div class="fl-strip">
    ${stage('satinalma', 'Gelen', yolda + bos, bos ? `${bos} kapıda` : 'yolda')}<i>›</i>
    ${stage('depo', 'Depo', Object.keys(db.materials).length, crit ? `${crit} kritik` : 'kalem', crit)}<i>›</i>
    ${stage('uretim', 'Hat', inLine, 'içeride', !!v.reason)}<i>›</i>
    ${stage('uretim', 'Çıkan', fmt(db.producedToday), 'bugün')}<i>›</i>
    ${stage('sevkiyat', 'Sevk', ready + loading, ready ? `${ready} hazır` : 'yükleniyor')}
  </div>`;
  const rows = v.stations.map((s, j) => {
    const m = s.machine;
    const stop = m && m.status !== 'running';
    const u = s.unit;
    return `<div class="fl-st${stop ? ' stop' : ''}" data-machine="${s.station}">
      <div class="fl-idx" style="background:${COLOR[m?.status] ?? 'var(--muted)'}">${j + 1}</div>
      <div class="fl-main">
        <div class="fl-top"><b>${m?.name ?? s.station}</b>${s.neck ? '<span class="fl-neck">darboğaz</span>' : ''}<small>${fmt(s.time, 1)} dk/${UNIT}</small></div>
        <small>${stop ? `<span class="red">${m.stopReason || STATUS[m.status].label}</span>` : `${m?.operator ?? ''}`}</small>
        ${u ? `<div class="fl-unit" data-unit="${u.serial}"><span class="${u.serial === tracked ? 'trk' : ''}">${shortSerial(u.serial)}</span><small>${u.customer}</small></div>
          <div class="bar thin"><i data-k="fp" style="width:${Math.round(v.frac * 100)}%;background:${stop ? 'var(--red)' : 'var(--green)'}"></i></div>` : `<div class="fl-unit empty">boş</div>`}
      </div></div>`;
  }).join('');
  const orders = db.sequence.map((id) => db.workOrders[id]).filter((w) => w.done < w.qty).slice(0, 6).map((w) => {
    const o = orderFlow(w.id);
    const pl = A.plan.orders.find((x) => x.id === w.id);
    const late = pl && pl.end > w.due;
    const pc = (n) => (n / w.qty) * 100;
    return `<div class="fl-ord">
      <div class="fl-top"><b>${w.customer}</b><small>${w.id} · ${pName(w.product)}</small></div>
      <div class="fl-seg"><i style="width:${pc(o.done)}%;background:var(--green)"></i><i style="width:${pc(o.inLine)}%;background:var(--blue)"></i></div>
      <small>${o.done}/${w.qty} bitti · ${o.inLine} hatta · ${o.waiting} başlamadı${pl ? ` · tahmini bitiş <b class="${late ? 'red' : ''}">${clock(pl.end)}</b>${late ? ` (termin ${clock(w.due)})` : ''}` : ''}</small>
    </div>`;
  }).join('');
  const recent = flow.finished.slice(0, 5).map((s) => {
    const u = flow.units[s];
    const total = u.finishedAt - u.started;
    const wm = waitMin(u);
    return `<div class="po-row" data-unit="${s}"><div><b>${s}</b><small>${pName(u.product)} · ${u.customer} · ${clock(u.finishedAt)} çıktı · hatta ${duration(total)}${wm ? ` <span class="red">(${wm} dk bekleme)</span>` : ''}</small></div></div>`;
  }).join('');
  return head('Canlı · ERP üretim kayıtlarından', 'Ürün akışı') + st + strip +
    `<div class="sec"><h4>Hattaki ürünler${v.wo ? ` · ${pName(v.wo.product)}` : ''}</h4>${rows || '<small class="muted">Hat boş.</small>'}</div>
    <div class="sec"><h4>Siparişler hatta</h4>${orders || '<small class="muted">Açık sipariş yok.</small>'}
      <div class="fl-legend"><span><i style="background:var(--green)"></i>Bitti</span><span><i style="background:var(--blue)"></i>Hatta</span><span><i style="background:var(--soft)"></i>Başlamadı</span></div></div>
    <div class="sec"><h4>Seri no ile izle</h4>
      <form class="fl-search" data-fsearch><input id="unitQ" placeholder="ör. ${flow.finished[0] ?? 'IE-24081-023'}" value="${unitQuery}" autocomplete="off" /><button class="btn primary">İzle</button></form>
      <h4 style="margin-top:14px">Son tamamlananlar</h4>${recent || '<small class="muted">Henüz yok.</small>'}</div>`;
}
function unitSig(id) {
  const u = flow.units[id];
  return u ? `${u.status}${u.steps.length}${u.waits.length}${waitMin(u)}` : 'x';
}
function unitHTML(id) {
  const u = flow.units[id] ?? findUnit(id);
  const back = '<button class="btn fl-back" data-flowback>← Ürün akışı</button>';
  if (!u) return head('Ürün pasaportu', id) + state('var(--soft)', 'var(--muted)', 'Kayıt yok', '') + back;
  const w = db.workOrders[u.wo];
  const info = `<div class="sec">${kv('Sipariş', `${u.wo} · ${u.n}. ${UNIT}`)}${kv('Müşteri', u.customer)}${kv('Ürün', pName(u.product))}${w ? kv('Termin', clock(w.due)) : ''}</div>`;
  if (u.archived) {
    return head(`Ürün pasaportu · ${pName(u.product)}`, u.serial) +
      state('var(--green-soft)', 'var(--green)', 'Tamamlandı', 'Sistem açılmadan önce üretilmiş. ERP\'de tamamlandı olarak görünüyor, istasyon geçişleri bu demoda kaydedilmedi.') + info + back;
  }
  const route = db.products[u.product].route;
  const curIdx = route.findIndex((r) => r.station === u.cur);
  const m = db.machines[u.cur];
  const wm = waitMin(u);
  const st = u.status === 'done'
    ? state('var(--green-soft)', 'var(--green)', `Tamamlandı · ${clock(u.finishedAt)}`, `Hatta toplam ${duration(u.finishedAt - u.started)}${wm ? `, bunun ${wm} dk'sı bekleme` : ', hiç beklemedi'}.`)
    : (() => { const r = lineView().reason; return state(r ? 'var(--red-soft)' : 'var(--blue-soft)', r ? 'var(--red)' : 'var(--blue)', `${r ? 'Bekliyor' : 'Şu an'}: ${m?.name}`, `${curIdx + 1}/${route.length}. istasyon · operatör ${m?.operator}${r ? ` · hat duruyor (<strong>${r}</strong>)` : ''}`); })();
  const tl = route.map((r, i) => {
    const s = u.steps.find((x) => x.station === r.station);
    const mc = db.machines[r.station];
    const cls = !s ? 'todo' : s.out == null ? 'now' : 'done';
    const waits = u.waits.filter((x) => x.station === r.station);
    const mats = u.materials.filter((x) => x.station === r.station);
    const time = !s ? 'sırada' : s.out == null ? `${clock(s.in)} → şimdi` : `${clock(s.in)} → ${clock(s.out)} · ${duration(s.out - s.in)}`;
    return `<li class="${cls}"><i></i><div>
      <div class="fl-top"><b>${mc?.name ?? r.station}</b><small>${time}</small></div>
      ${s ? `<small>Operatör: ${s.operator ?? mc?.operator ?? '-'}</small>` : ''}
      ${waits.map((x) => `<small class="red">⏸ ${x.end - x.start} dk bekledi · ${x.cause} (${clock(x.start)})</small>`).join('')}
      ${mats.map((x) => `<small class="fl-mat">▣ ${x.name} · ${x.qty.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${x.unit} · ${x.cell ? `<span class="loc" data-cell="${x.cell}">Raf ${x.cell}</span>` : 'raf yok'} · Parti ${x.lot}${x.supplier ? ` (${x.supplier}${x.lotDate != null ? `, ${dateStr(x.lotDate)}` : ''})` : ''}</small>`).join('')}
    </div></li>`;
  }).join('');
  const waitBox = wm ? `<div class="aibox"><div class="tag">Bu ürün neden bekledi?</div><p>${[...new Set(u.waits.map((x) => x.cause))].map((c) => `${c}: <b>${u.waits.filter((x) => x.cause === c).reduce((a, x) => a + x.end - x.start, 0)} dk</b>`).join('<br>')}</p></div>` : '';
  return head(`Ürün pasaportu · ${pName(u.product)}`, u.serial) + st + waitBox + info +
    `<div class="sec"><h4>Geçtiği istasyonlar ve kullanılan malzeme</h4><ul class="fl-tl">${tl}</ul></div>` + back;
}

function refreshDetail() {
  if (!selected) return;
  if (signature() !== detailSig) return renderDetail();
  if (selected.type === 'flow') { const f = Math.round(Math.min(1, currentWO()?.unit ?? 0) * 100); detail.querySelectorAll('[data-k="fp"]').forEach((el) => (el.style.width = `${f}%`)); }
  if (selected.type === 'cell' && db.cells[selected.id].material) {
    const c = db.cells[selected.id];
    const q = detail.querySelector('[data-k="cq"]'), tt = detail.querySelector('[data-k="ct"]');
    if (q) q.textContent = fmt(c.qty, 1);
    if (tt) tt.textContent = fmt(materialTotal(c.material), 1);
  }
}

detail.addEventListener('submit', (e) => {
  if (!e.target.closest('[data-fsearch]')) return;
  e.preventDefault();
  const q = detail.querySelector('#unitQ').value;
  unitQuery = q;
  if (q.trim()) openUnit(q);
});
detail.addEventListener('input', (e) => { if (e.target.id === 'unitQ') unitQuery = e.target.value; });
detail.addEventListener('click', (e) => {
  if (e.target.closest('.close')) { wiHours = null; world.select(null); world.clearHighlight(); if (timeDay || playTimer) { stopPlay(); setTime(0, false); } if (['satis', 'satinalma', 'yatirim', 'akis', 'gelecek'].includes(document.querySelector('#views button.active')?.dataset.view)) setView('genel'); return; }
  const fu = e.target.closest('[data-unit]');
  if (fu) return openUnit(fu.dataset.unit);
  if (e.target.closest('[data-flowback]')) return openFlow();
  const fg = e.target.closest('[data-fgo]');
  if (fg) { const g = fg.dataset.fgo; if (g === 'satinalma') return focus({ purchasing: true }); world.select(null); setView(g); return world.flyTo(g); }
  const fm = e.target.closest('.fl-st');
  if (fm && selected?.type === 'flow') return world.select({ type: 'machine', id: fm.dataset.machine }, true);
  const loc = e.target.closest('.loc');
  if (loc?.dataset.cell && loc.dataset.cell !== 'undefined') { world.select({ type: 'cell', id: loc.dataset.cell, fromCode: true }, true); return; }
  const ia = e.target.closest('[data-iact]');
  if (ia) { const i = incidentOf(selected.id); runAct(i?.acts[Number(ia.dataset.iact)]?.run); return; }
  if (e.target.closest('[data-inotify]')) { const i = incidentOf(selected.id); if (i) notifyIncident(i, true); return renderDetail(); }
  if (e.target.closest('[data-scheck]')) { readSalesForm(); salesRes = ctp(salesQuery()); salesSig++; return renderDetail(); }
  const so = e.target.closest('[data-sopt]');
  if (so) return confirmSale(so.dataset.sopt);
  const pr = e.target.closest('.po-row');
  if (pr) return focus({ type: 'material', code: pr.dataset.mat });
  const wi = e.target.closest('[data-wi]');
  if (wi) { wiHours = Number(wi.dataset.wi); return renderDetail(); }
  const gr = e.target.closest('[data-growth]');
  if (gr) { investGrowth = Number(gr.dataset.growth); renderDetail(); return; }
  const cand = e.target.closest('[data-cand]');
  if (cand) { investSel = Number(cand.dataset.cand); renderDetail(); return showInvestIn3D(); }
  const rep = e.target.closest('[data-report]');
  if (rep) { actions.report(selected.id, rep.dataset.report === 'Arıza' ? 'Arıza bildirildi' : rep.dataset.report); return refreshAll(); }
  const fix = e.target.closest('[data-fix]');
  if (fix) { const l = A.late.find((x) => x.id === fix.dataset.fix); routeAct({ do: 'reseq', seq: l.fix.seq, saved: l.late }, `Sırayı değiştir: ${cust(l.id)}`); return refreshAll(); }
  const a = e.target.closest('[data-a]')?.dataset.a;
  if (!a || !selected) return;
  // Merkezden emir yok: makine, bakım, sipariş, sevk işleri sorumlusuna gider
  const SPEC = { start: 'start', resolve: 'resolve', spare: 'spare', dispatch: 'dispatch', orderpart: 'order', order: 'order', preventive: 'preventive' };
  if (SPEC[a]) {
    const el = e.target.closest('[data-a]');
    const id0 = selected.id;
    let spec = { do: SPEC[a], id: id0 };
    if (a === 'orderpart') { const m = db.machines[id0]; spec = { do: 'order', code: m.maint.part, qty: suggestQty(m.maint.part).qty }; }
    if (a === 'order') spec = { do: 'order', code: db.cells[id0].material, qty: Number(el.dataset.q), supplier: el.dataset.sup };
    if (a === 'dispatch') spec = { do: 'dispatch', dock: id0 };
    if (a === 'preventive') { const pl = sensorPlan(id0); spec = { do: 'preventive', id: id0, at: pl?.slot.at ?? db.minute, deadline: pl?.deadline }; }
    const p = doerFor(spec);
    if (p && p.id !== user?.id) {
      const title = a === 'start' ? `${db.machines[id0].name} makinesini başlat` : a === 'resolve' ? `${db.machines[id0].name} arızasına müdahale et` : a === 'dispatch' ? `Rampa ${id0} sevkiyatını yap`
        : a === 'preventive' ? `${db.machines[id0].name} önleyici bakımını planla`
        : `${fmt(spec.qty ?? 1)} ${db.materials[spec.code]?.unit ?? ''} ${db.materials[spec.code]?.name ?? 'yedek parça'} siparişi${spec.supplier ? ` (${spec.supplier})` : ''}`;
      delegate({ key: `panel-${a}-${id0}`, title, what: title, to: p.id, run: () => { execSpec(spec); } });
      return renderDetail();
    }
  }
  // Sipariş ve sevk iki adımlı: ilk tıklama onay ister (yanlışlıkla sipariş verilmesin)
  if (a === 'order' || a === 'dispatch' || a === 'orderpart') {
    const el = e.target.closest('[data-a]');
    if (!el.dataset.armed) {
      el.dataset.armed = '1'; el.dataset.label = el.innerHTML; el.classList.add('armed');
      el.innerHTML = `Onaylamak için tekrar tıkla${el.dataset.sup ? ` · ${el.dataset.sup}` : ''}`;
      setTimeout(() => { if (el.isConnected && el.dataset.armed) { delete el.dataset.armed; el.innerHTML = el.dataset.label; el.classList.remove('armed'); } }, 5000);
      return;
    }
  }
  const { id } = selected;
  if (a === 'start') actions.start(id);
  if (a === 'resolve') actions.resolveFault(id);
  if (a === 'spare') actions.orderSpare(id);
  if (a === 'preventive') { const pl = sensorPlan(id); actions.planPreventive(id, pl?.slot.at ?? db.minute, user?.name); }
  if (a === 'orderpart') { const m = db.machines[id]; actions.order(m.maint.part, suggestQty(m.maint.part).qty); }
  if (a === 'dispatch') actions.dispatch(id);
  if (a === 'in' || a === 'out') {
    const amt = Math.max(1, Number(detail.querySelector('#amt').value) || 1);
    a === 'in' ? actions.stockIn(id, amt) : actions.stockOut(id, amt);
  }
  if (a === 'order') {
    const code = db.cells[id].material;
    const el = e.target.closest('[data-a]');
    const q = Number(el.dataset.q);
    const sup = el.dataset.sup;
    actions.order(code, q, A.shortages.some((s) => s.code === code) ? 'stop' : orderAdvice().some((x) => x.code === code && x.status !== 'ok') ? 'ahead' : null, sup);
    invalidateAdvice();
    toast({ level: 'success', title: 'Sipariş verildi', text: `${sup || db.materials[code].supplier} · ${fmt(q)} ${db.materials[code].unit} ${db.materials[code].name}` });
  }
  invalidateTL();
  refreshAll();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.activeElement?.id !== 'askInput') { wiHours = null; world.select(null); world.clearHighlight(); }
});

// ═══ Gelecek 30 gün (sağ panel) ══════════════════════════════
// Gün gün üretim grafiği; seçilen gün 3D'de gösterilir, üstteki şeritten bugüne dönülür
let timeDay = 0, playTimer = null;
function setTime(d, open = true) {
  timeDay = Math.max(-7, Math.min(30, d));
  document.body.classList.toggle('time-mode', timeDay !== 0);
  const ban = $('#timeBanner');
  if (timeDay === 0) { world.clearSnapshot(); ban.hidden = true; }
  else {
    const day = getTL().days.find((x) => x.d === timeDay);
    world.showSnapshot(day);
    ban.innerHTML = `${icon('clock', 16)}<span>3D'de <b>${dayName(day.start)}</b> gösteriliyor (${day.kind === 'past' ? 'geçmiş' : 'tahmin'})</span><button data-tl="now">Bugüne dön</button>`;
    ban.hidden = false;
  }
  if (selected?.type === 'future') renderDetail();
  else if (open) { world.clearHighlight(); world.select({ type: 'future', id: 'future' }); }
}
function futureHTML() {
  const tl = getTL();
  const fut = tl.days.filter((x) => x.d > 0);
  const total = fut.reduce((s, x) => s + x.produced, 0);
  const max = Math.max(1, ...tl.days.map((x) => x.produced));
  const bars = tl.days.map((x) => {
    const out = x.events.some((e) => e.startsWith('Biter:')), mt = x.events.some((e) => e.startsWith('Bakım:'));
    const h = Math.max(3, Math.round((x.produced / max) * 100));
    const cls = [x.kind === 'past' ? 'past' : 'fut', x.d === 0 ? 'today' : '', x.d === timeDay ? 'sel' : '', out && x.produced < max * 0.25 ? 'out' : ''].join(' ');
    return `<button class="fb ${cls}" data-fday="${x.d}" title="${dayName(x.start)} · ${fmt(x.produced)} ${UNIT}"><i class="dot">${out ? '<em class="r"></em>' : mt ? '<em class="b"></em>' : ''}</i><span style="height:${h}%"></span></button>`;
  }).join('');
  const day = tl.days.find((x) => x.d === timeDay);
  const past = day.kind === 'past';
  const ev = (e) => {
    const [k, ...r] = e.split(': '); const t = r.join(': ');
    const ic = { Biter: ['stop', 'var(--red)'], Bakım: ['wrench', 'var(--blue)'], Sipariş: ['cart', 'var(--ai)'], Termin: ['truck', 'var(--green)'] }[k];
    return ic ? `<li>${icon(ic[0], 16).replace('<svg', `<svg style="color:${ic[1]}"`)}<span>${k === 'Sipariş' ? `${t.replace(/ \(/, ' siparişi (')}` : k === 'Termin' ? `${t} teslimi` : t}</span></li>` : `<li>${icon('clock', 16)}<span>${e}</span></li>`;
  };
  const rel = timeDay === 0 ? 'bugün' : timeDay > 0 ? `${timeDay} gün sonra` : `${-timeDay} gün önce`;
  return head('Açık siparişler + aylık talep tahmini', 'Önümüzdeki 30 gün') + `
    <div class="nums">${num('Tahmini üretim', `${fmt(total)} ${UNIT}`)}${num('Biten malzeme', `${tl.stockedOut.length}<small class="sub">(ERP ayarıyla ${tl.erpStockouts.length})</small>`)}${num('Boş kapasite', tl.free30 > 1 ? `${fmt(tl.free30)} sa` : 'yok')}</div>
    <div class="fc-head"><b>Gün gün üretim</b><span><i class="lg r"></i>malzeme biter <i class="lg b"></i>bakım</span></div>
    <div class="fchart">${bars}</div>
    <div class="fc-axis"><span>−7 gün</span><span>bugün</span><span>+30 gün</span></div>
    <div class="fc-ctl"><button class="btn" data-tl="prev" aria-label="Önceki gün">‹</button><button class="btn" data-tl="play">${playTimer ? 'Durdur' : 'Oynat'}</button><button class="btn" data-tl="next" aria-label="Sonraki gün">›</button><button class="btn" data-tl="today">Bugün</button></div>
    <div class="fday">
      <div class="fd-head"><span class="tag ${past ? 'past' : ''}">${past ? 'GEÇMİŞ' : timeDay === 0 ? 'BUGÜN' : 'TAHMİN'}</span><b>${dayName(day.start)}</b><small>${rel}</small></div>
      <div class="nums two">${num(past ? 'Üretilen' : 'Tahmini üretim', `${fmt(day.produced)} ${UNIT}`)}${past ? num('Kullanılabilirlik', `%${fmt(day.availPct * 100)}`) : num('Bekleyen iş', `${fmt(day.backlog)} ${UNIT}`)}</div>
      <ul class="fd-ev">${day.events.slice(0, 7).map(ev).join('') || `<li>${icon('check', 16)}<span>${past ? 'Önemli olay yok' : 'Planlı üretim, sorun beklenmiyor'}</span></li>`}</ul>
      ${past ? '<p class="hint-txt">Demo verisi: geçmiş günler örnek olarak üretilir; gerçek kurulumda ERP stok hareketlerinden okunur.</p>' : ''}
    </div>`;
}
function stopPlay() { clearInterval(playTimer); playTimer = null; if (selected?.type === 'future') renderDetail(); }
document.addEventListener('click', (e) => {
  const fd = e.target.closest('[data-fday]');
  if (fd) { stopPlay(); return setTime(Number(fd.dataset.fday)); }
  const b = e.target.closest('[data-tl]');
  if (!b) return;
  const a = b.dataset.tl;
  if (a === 'now') { stopPlay(); return setTime(0, false); }
  if (a === 'today') { stopPlay(); return setTime(0); }
  if (a === 'prev') { stopPlay(); return setTime(timeDay - 1); }
  if (a === 'next') { stopPlay(); return setTime(timeDay + 1); }
  if (a === 'play') {
    if (playTimer) return stopPlay();
    if (timeDay >= 30) setTime(0);
    playTimer = setInterval(() => { if (timeDay >= 30) return stopPlay(); setTime(timeDay + 1); }, 700);
    renderDetail();
  }
});

// ═══ Veri kaynağı & şablon ═══════════════════════════════════
function renderDataSource() { if (selected?.type === 'datasrc') renderDetail(); }
function dsInner() {
  return `
    <div class="kv"><span>Fabrika şablonu</span><span><select id="tplSel">${Object.entries(TEMPLATES).map(([k, v]) => `<option value="${k}" ${k === template ? 'selected' : ''}>${v}</option>`).join('')}</select></span></div>
    <p>${dataSource.custom ? '<b>Kendi yüklediğin dosyalar</b> kullanılıyor.' : `Sektör: ${db.config.sektor}. Bölümler, makineler, ürünler ve malzemeler tamamen bu klasördeki dosyalardan okunur; kod değişmez.`}</p>
    ${dataSource.files.map((f) => `<div class="kv"><span>${f.custom ? '⬆ ' : ''}<a href="${f.url}" download>${f.name}</a></span><span>${f.rows} satır</span></div>`).join('')}
    <div class="kv"><span><a href="${dataSource.files[0]?.url.replace('stok.csv', 'fabrika.json')}" download>fabrika.json</a></span><span>şablon</span></div>
    ${dqHTML()}
    <div class="inline"><button class="btn" id="upload">Kendi CSV'lerini yükle</button>${dataSource.custom ? '<button class="link" id="reset">Örnek veriye dön</button>' : ''}</div>`;
}
// Veri sağlığı: hangi dosyanın hangi satırında ne sorun var, ne yapıldı
function dqHTML() {
  if (!issues.length) return `<div class="dq ok">${icon('check', 15)}<span><b>Veri sağlığı: sorun yok.</b> Tüm satırlar okundu, ilişkiler tutarlı.</span></div>`;
  const errs = issues.filter((i) => i.level === 'error').length;
  const score = Math.max(0, 100 - errs * 12 - (issues.length - errs) * 3);
  return `<div class="dq ${errs ? 'bad' : 'warn'}"><b>Veri sağlığı ${score}/100</b><span>${errs} kayıt planlanamadı · ${issues.length - errs} satır düzeltildi. Uygulama sorunlu satırları atlayarak çalışıyor.</span>
    <ul>${issues.slice(0, 12).map((i) => `<li class="${i.level}"><code>${i.file}.csv${i.row ? `:${i.row}` : ''}</code> ${i.text}</li>`).join('')}</ul>
    ${issues.length > 12 ? `<small>+${issues.length - 12} sorun daha</small>` : ''}
    <button class="link" id="dqCsv">Sorun listesini indir (CSV)</button></div>`;
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#datasrcBody')) return;
  if (e.target.id === 'upload') $('#fileInput').click();
  if (e.target.id === 'reset') { resetToSample(); location.reload(); }
  if (e.target.id === 'dqCsv') {
    const rows = ['dosya;satir;seviye;sorun', ...issues.map((i) => [i.file + '.csv', i.row ?? '', i.level === 'error' ? 'planlanamadı' : 'düzeltildi', i.text.replace(/;/g, ',')].join(';'))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'veri-sorunlari.csv'; a.click();
  }
});
document.addEventListener('change', (e) => {
  if (!e.target.closest('#datasrcBody')) return;
  if (e.target.id === 'tplSel') { setTemplate(e.target.value); location.reload(); }
});
$('#fileInput').addEventListener('change', async (e) => {
  const keys = (await useCustomFiles(e.target.files)).filter(Boolean);
  if (keys.length) location.reload();
  else toast({ level: 'error', title: 'Dosya tanınmadı', text: 'Dosya adı stok, tedarikci, urun, rota, recete, is_emri, makine, bakim, sensor veya sensor_esik ile başlamalı.' });
});

// ═══ Sunum modu ══════════════════════════════════════════════
let tourStep = -1;
let tourList = [];
// Demo senaryosu: darboğaz makinede arıza + yedek parça depoda yok
// Demo senaryosu: sunucunun canlı bildirdiği arıza (operatör tabletindeki "Arıza" düğmesiyle aynı).
// Gizli değişiklik yok: stok sıfırlanmaz, başka makine sessizce başlatılmaz.
function scenarioFault() {
  const w = currentWO();
  const id = bottleneck(w?.product ?? Object.keys(db.products)[0]);
  const m = db.machines[id];
  if (m.status === 'fault') return id;
  actions.report(id, (m.type === 'robot' ? 'Torç çarpması' : 'Arıza') + ' (operatör bildirimi)');
  return id;
}

// Sunum adımları: her adımın metni GÖSTERİLDİĞİ AN güncel veriden yazılır (önceden hesaplanmış metin yok).
// Bir adımın şartı yoksa (ör. duran makine kalmadıysa) o adım atlanır.
function tourSteps() {
  const close = () => { world.select(null); world.clearHighlight(); setTime(0, false); if (role !== 'yonetim') setRole('yonetim'); };
  const neckNow = () => bottleneck(currentWO()?.product ?? Object.keys(db.products)[0]);
  // "Ne olursa" için: şu an çalışan ve durması en pahalıya patlayacak makine
  const worstRunning = () => routeOf(currentWO()?.product).filter((id) => db.machines[id]?.status === 'running')
    .map((id) => ({ id, r: whatIf(id, 4) })).sort((a, b) => b.r.total - a.r.total)[0];
  const invest = () => cands().map((c, i) => ({ i, r: investment(c) }));
  return [
    () => ({ t: 'Sabah özeti', x: `${db.config.ad}, saat ${clock()}. Yönetici ekranı açınca üstte fabrikanın durumunu, solda yalnızca aksiyon gerektiren konuları görür. Veriler ERP'den, duruşlar operatör bildiriminden gelir. Sensör dosyası varsa sapma arızadan önce görünür.`, run: () => { close(); world.flyTo('genel'); setView('genel'); } }),
    () => { const r = RISKS.find((x) => x.kind === 'sensor' && !x.planned); return r && { t: 'Sensör uyarısı', x: `${r.m.name}: ${r.health.worst.key} ${fmt(r.health.worst.value, 1)} ${r.health.worst.unit}. ${r.sum}. Öneri bakım şefine gider; makine merkezden durdurulmaz.`, run: () => { close(); focus({ type: 'machine', id: r.m.id }); }, act: r.acts[0]?.label ? [r.acts[0].label, () => routeAct(r.acts[0].run, r.acts[0].label)] : null }; },
    () => { const idle = Object.values(db.machines).find((m) => m.status === 'idle' && !m.waitingFor); return idle && { t: 'Hat durdu', x: `${idle.name}: "${idle.stopReason ?? 'başlatılmadı'}". Seri hat bu makineyi bekliyor. Makine merkezden çalıştırılmaz: operatörü ${idle.operator}'e haber gider, ${REMIND} dk içinde başlatmazsa sistem hatırlatır.`, run: () => { close(); focus({ type: 'machine', id: idle.id }); }, act: ['Operatöre haber ver', () => routeAct({ do: 'start', id: idle.id }, `${idle.name} makinesini başlat`)] }; },
    () => ({ t: 'Ürün akışı ve izlenebilirlik', x: 'Hattaki her ürünün bir seri numarası var: hangi istasyonda, hangi operatörden geçtiği, hangi raftan ve hangi satın alma partisinden malzeme kullandığı, nerede ne kadar beklediği. Kaynak: ERP üretim kaydı + rota (gerçek kurulumda istasyonda barkod okutma).', run: () => { close(); openFlow(); } }),
    () => ({ t: 'Satış söz vermeden önce', x: 'Satış büyük bir sipariş almak üzere. Söz vermeden önce sistem kapasiteyi, makinelerin arıza geçmişini ve malzemelerin tedarikçiden gerçekte kaç günde geldiğini birlikte kontrol eder: "3.000 sattık, 1.000 üretebildik" baştan engellenir.', run: () => { close(); openSales({ qty: 3000, days: 2, check: true }); } }),
    () => { const id = neckNow(), m = db.machines[id], ok = spareOk(m); return { t: 'Canlı arıza bildirimi', x: m.status === 'fault' ? `${m.name} arızalı. Sistem kök nedeni, etki zincirini ve her departmanın görevini çıkardı.` : `Ekranda ${m.name} operatörünün tableti açık. Operatör "Arıza"ya bassın (ya da aşağıdaki düğme). Sistem kök nedeni bulur, kaç adetin yetişmeyeceğini, hangi müşterilerin kayacağını ve maliyeti hesaplar, her departmana görevini gönderir. Yedek parça ${m.maint ? (ok ? 'depoda var' : 'depoda yok') : 'tanımlı değil'}.`, run: () => { close(); focus({ type: 'machine', id }); if (m.status !== 'fault') { opMachine = id; renderOpTab(); } }, act: m.status === 'fault' ? null : ['Arızayı bildir', () => { opMachine = null; renderOpTab(); scenarioFault(); refreshAll(); const i = INC.find((x) => x.cause === 'ariza' && x.down?.includes(id)) || INC.find((x) => x.cause === 'ariza'); if (i) openIncident(i.key); }] }; },
    () => ({ t: 'Departmanlar üstleniyor', x: `Arıza olunca her departmana yalnızca kendi görevi gider; yönetici diğer departmanların bildirimleriyle uğraşmaz. Olay panelinde kimin üstlendiği görünür. "Üstlendim" demeyen departman ${db.config.yanitsiz_uyari_dk ?? 90} dk sonra yönetime "iletişim kopukluğu" olarak düşer. Panelin altında bilgi gecikmesinin maliyeti: kim ne zaman duydu, geç kalan iş hattı kaç ₺ uzattı.`, run: () => { const i = INC.find((x) => x.down?.some((id) => db.machines[id]?.status === 'fault')) || INC.find((x) => !isMinor(x)) || INC[0]; if (i) openIncident(i.key); else world.select(null); $('#inbox').open = true; } }),
    () => { const w = worstRunning(); return w && { t: 'Ne olursa?', x: `${db.machines[w.id].name} 4 saat durursa: ${w.r.affected.length ? `${w.r.affected.length} sipariş kayar, ${w.r.newlyLate.length} sipariş termini kaçırır, tahmini maliyet ${money(w.r.total)}` : 'açık siparişler etkilenmez'}. Arıza olmadan önce hangi makinenin kritik olduğu bilinir.`, run: () => { close(); focus({ whatIf: w.id, hours: 4 }); } }; },
    () => { const mt = analyze().maint[0]; return mt && { t: 'Bakım ↔ depo', x: `${mt.m.name} bakımı ${duration(Math.max(0, mt.left))} sonra. Gereken ${mt.part.name} ${mt.ok ? 'depoda var; bakım ürün değişim ayarına denk getirilirse ek duruş olmaz' : `depoda yok; tedarikçi ortalama ${fmt(mt.sup?.leadHours ?? 0)} saatte getiriyor`}.`, run: () => { close(); wiHours = null; focus({ type: 'machine', id: mt.m.id }); } }; },
    () => { const a = analyze(); return { t: 'Termin riski', x: a.late.length ? `${a.late.length} sipariş gecikme riski taşıyor (ilki ${cust(a.late[0].id)}). Sistem her dakika sırayı yeniden hesaplar; yetişen bir sıralama varsa önerir.` : 'Plan şu an zamanında; Gantt her siparişin tahmini bitişini ve terminini gösterir.', run: () => { close(); focus({ plan: true }); } }; },
    () => { const sh = analyze().shortages.find((s) => !s.openPO); return sh && { t: 'Malzeme darboğazı', x: `${sh.m.name} ${at(sh.at)} yetmeyecek. Tedarikçinin gerçek teslim geçmişine göre en hızlı getiren önerilir ve "en geç ne zaman sipariş verilmeli" hesaplanır.`, run: () => { close(); focus({ type: 'material', code: sh.code }); } }; },
    () => { const x = orderAdvice().find((o) => o.status === 'now' || o.status === 'late'); return x && { t: 'Sipariş zamanı (tedarikçi geçmişi)', x: `${x.m.name} ${duration(Math.max(0, x.needAt - db.minute))} sonra lazım. ${x.main.supplier} geçmiş ${x.main.n} siparişte ortalama ${ltDe(x.main.avg)} getirmiş; bu yüzden sipariş ${x.status === 'late' ? 'gecikti, hemen' : 'şimdi'} verilmeli.`, run: () => { close(); focus({ purchasing: true }); } }; },
    () => { const tl = getTL(); return { t: 'Zamanda ileri sar', x: `30 gün ileri: ERP'deki mevcut minimum stoklarla ${tl.erpStockouts.length} malzeme biter, ~${fmt(tl.erpLostUnits)} ${UNIT} üretim kaybolur. Önerilen sipariş noktalarıyla ${tl.stockedOut.length || 'hiçbiri'}.`, run: () => { world.select(null); world.clearHighlight(); world.flyTo('genel'); setTime(14); } }; },
    () => { const best = invest().filter((x) => x.r.extraUnits >= 1).sort((a, b) => a.r.payback - b.r.payback)[0]; return best && { t: 'Yatırım: sanal yerleştirme', x: `${best.r.cand.ad} 3D'de yerine konur: darboğaz nereye kayar, kapasite ne kadar artar, ek kapasite satılabilir mi?`, run: () => { stopPlay(); setTime(0); openInvest(best.i); } }; },
    () => { const other = invest().find((x) => x.r.extraUnits < 1); return other && { t: 'Yanlış yatırım', x: `${other.r.cand.ad}: ${money(other.r.cand.fiyat)} harcanır ama darboğaz değişmediği için kapasite hiç artmaz. Tabloda değil, fabrikanın kendisinde görülür.`, run: () => openInvest(other.i) }; },
    () => ({ t: 'Başka sektör, aynı yazılım', x: 'Bölümler, makineler, ürünler ve malzemeler bir şablon klasöründen okunur; ERP dışa aktarımı yüklenince veri sağlığı otomatik denetlenir. Gıda ya da tekstil için kod değil dosya değişir.', run: () => { close(); world.flyTo('genel'); }, act: [template === 'metal' ? 'Gıda fabrikasını aç' : 'Metal fabrikasını aç', () => { setTemplate(template === 'metal' ? 'gida' : 'metal'); location.reload(); }] }),
  ];
}
function renderTour(dir = 1) {
  const el = $('#tour');
  if (tourStep < 0) { el.classList.remove('open'); return; }
  let s = null;
  while (tourStep >= 0 && tourStep < tourList.length && !(s = tourList[tourStep]())) tourStep += dir; // şartı olmayan adımı atla
  if (!s) { tourStep = -1; el.classList.remove('open'); return; }
  tourCur = s;
  el.innerHTML = `<div class="tour-top"><span>Sunum · ${tourStep + 1}/${tourList.length}</span><button data-t="x" aria-label="Sunumu kapat">✕</button></div>
    <b>${s.t}</b><p>${s.x}</p>
    <div class="acts">${s.act ? `<button class="btn primary" data-t="act">${s.act[0]}</button>` : ''}<span style="flex:1"></span>
      <button class="btn" data-t="prev" ${tourStep === 0 ? 'disabled' : ''}>‹</button><button class="btn ai" data-t="next">${tourStep === tourList.length - 1 ? 'Bitir' : 'İleri ›'}</button></div>`;
  el.classList.add('open');
  s.run?.();
}
let tourCur = null;
function startTour() { tourList = tourSteps(); tourStep = 0; renderTour(); }
$('#tourBtn').addEventListener('click', () => { if (tourStep < 0) startTour(); else { tourStep = -1; renderTour(); } });
$('#tour').addEventListener('click', (e) => {
  const t = e.target.closest('[data-t]')?.dataset.t;
  if (!t) return;
  const steps = tourList;
  if (t === 'x') tourStep = -1;
  if (t === 'prev') tourStep = Math.max(0, tourStep - 1);
  if (t === 'next') tourStep = tourStep >= steps.length - 1 ? -1 : tourStep + 1;
  if (t === 'act') {
    tourCur.act[1](); invalidateTL(); refreshAll();
    // Aksiyondan sonra metin güncel duruma göre yeniden yazılır (eylem butonu kaybolur)
    const fresh = tourList[tourStep]();
    $('#tour [data-t="act"]')?.remove();
    $('#tour p').innerHTML = fresh && !fresh.act ? fresh.x : `<b style="color:var(--green)">Yapıldı.</b> Sol listedeki ilgili kart kalktı; sonucu sol üstte görebilirsiniz.`;
    if (fresh) tourCur = { ...fresh, act: null, run: null };
    return;
  }
  opMachine = null; renderOpTab();
  if (tourStep < 0) { stopPlay(); setTime(0, false); if (role !== 'yonetim') setRole('yonetim'); }
  renderTour(t === 'prev' ? -1 : 1);
});

// ═══ Bildirimler & geçmiş ════════════════════════════════════
function toast({ level, title, text, machine }) {
  // Aynı başlıklı bildirim varsa birleştir (×2), ekranda en fazla 3 bildirim
  const same = [...$('#toasts').children].find((t) => t.dataset.title === title && !t.classList.contains('hide'));
  if (same) { same.dataset.n = String(Number(same.dataset.n || 1) + 1); same.querySelector('b').textContent = `${title} ×${same.dataset.n}`; same.lastChild.textContent = text.replace(/<[^>]+>/g, ''); return; }
  [...$('#toasts').children].slice(2).forEach((t) => t.remove());
  const el = document.createElement('div');
  el.dataset.title = title;
  el.className = `toast ${level}`;
  el.innerHTML = `<b>${title}</b><span>${text}</span>`;
  el.onclick = () => { if (machine) focus({ type: 'machine', id: machine }); el.remove(); };
  $('#toasts').prepend(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 400); }, 6000);
}
function renderHistory() {
  if (!$('#history ul')) return;
  $('#history ul').innerHTML = db.log.slice(0, 25).map((l) => `<li class="${l.level}"><time>${l.time}</time><span>${l.source}: ${l.text}</span></li>`).join('');
}

// ═══ Ekip: hesaplar, görev iletme, hatırlatma ═══════════════
// İlke: merkezden makineye ya da tedarikçiye emir verilmez. Her iş sorumlusuna iletilir;
// sorumlu yapınca ERP'ye işlenir. 15 dk içinde yapılmazsa sistem hatırlatır.
const REMIND = db.config.hatirlatma_dk ?? 15;
const person = (id) => db.people.find((p) => p.id === id);
const managerOf = (dept) => db.people.find((p) => p.role === 'yonetici' && p.dept === dept) || db.people.find((p) => p.dept === dept);
const staffOf = (dept) => db.people.find((p) => p.role === 'personel' && p.dept === dept && !p.machine) || managerOf(dept);
const operatorOf = (mid) => db.people.find((p) => p.machine === mid) || managerOf('uretim');
const initials = (n) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toLocaleUpperCase('tr-TR');
const firstName = (n) => n.split(' ')[0];
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// Türkçe yönelme eki: Seda'ya, Elif'e, Okan'a, Gül'e
const dat = (w) => { const v = [...w.toLocaleLowerCase('tr-TR')].filter((c) => 'aeıioöuü'.includes(c)).pop() || 'e'; const back = 'aıou'.includes(v); const endsV = 'aeıioöuü'.includes(w.slice(-1).toLocaleLowerCase('tr-TR')); return `${w}'${endsV ? 'y' : ''}${back ? 'a' : 'e'}`; };

// İşi kim yapar? (görev türüne göre)
function doerFor(spec) {
  switch (spec?.do) {
    case 'start': return operatorOf(spec.id);
    case 'resolve': return staffOf('bakim');
    case 'maint': case 'preventive': return managerOf('bakim');
    case 'spare': case 'order': case 'expedite': case 'minstock': return managerOf('satinalma');
    case 'reseq': return managerOf('uretim');
    case 'inform': case 'split': return managerOf('satis');
    case 'dispatch': return staffOf('sevkiyat');
    case 'swap': return staffOf('depo');
    default: return null;
  }
}
function doerOfTask(t) {
  if (t.act?.spec) return doerFor(t.act.spec);
  const k = t.key;
  if (/^i-/.test(k)) return operatorOf(k.slice(2));
  if (/^f-/.test(k)) return staffOf('bakim');
  if (/^(fs|fw|w|s|p|o|mp)-/.test(k) || k === 'minstock') return managerOf('satinalma');
  if (/^l-/.test(k)) return t.act?.kind === 'inform' ? managerOf('satis') : managerOf('uretim');
  if (/^(ms|mn|risk-sensor)-/.test(k)) return managerOf('bakim');
  if (/^d-/.test(k)) return staffOf('sevkiyat');
  if (/^y-/.test(k)) return staffOf('depo');
  return null;
}
function viaLbl(spec, orig) {
  const p = doerFor(spec);
  if (!p || p.id === user?.id) return orig;
  if (p.machine) return `Operatöre haber ver · ${firstName(p.name)}`;
  if (spec?.do === 'preventive') return `Bakım şefine ilet · ${firstName(p.name)}`;
  return `${VERB[p.dept] ?? 'Sorumluya ilet'}: ${orig.charAt(0).toLocaleLowerCase('tr-TR')}${orig.slice(1)}`;
}
const VERB = { uretim: 'Operatöre haber ver', bakim: 'Bakım\'a ilet', satinalma: 'Satın alma\'ya ilet', satis: 'Satış\'a ilet', sevkiyat: 'Sevkiyat\'a ilet', depo: 'Depo\'ya ilet' };
function actLabel(t) {
  if (!t.doer || t.doer.id === user?.id) return t.act.label;
  if (t.doer.machine) return `Operatöre haber ver · ${firstName(t.doer.name)}`;
  if (t.act.spec?.do === 'preventive') return `Bakım şefine ilet · ${firstName(t.doer.name)}`;
  if (t.doer.dept === 'uretim') return `Planlamaya ilet · ${firstName(t.doer.name)}`;
  return `${VERB[t.doer.dept] ?? 'Sorumluya ilet'} · ${firstName(t.doer.name)}`;
}
// Kartın "Neden?" metnine ne yapılacağı da yazılsın
function routeAct(spec, title) {
  const p = doerFor(spec);
  if (!p || p.id === user?.id) { execSpec(spec); return 'done'; }
  delegate({ key: `spec-${spec.do}-${spec.id ?? spec.code ?? spec.dock ?? ''}`, title, what: spec.label || title, to: p.id, run: () => execSpec(spec) });
  return 'sent';
}

const requests = []; // { id, key, title, what, to, by, at, status: bekliyor|hatirlatildi|yapildi, respondAt, remindedAt, doneAt, run }
let reqSeq = 0;
const activeReq = (key) => requests.find((r) => r.key === key && r.status !== 'yapildi');
function delegate({ key, title, what, to, run }) {
  if (activeReq(key)) return;
  const p = person(to);
  const r = { id: ++reqSeq, key, title, what, to, by: user?.name ?? 'Yönetim', at: db.minute, status: 'bekliyor', run, remindedAt: null, doneAt: null };
  // Demo: giriş yapmamış kişiler gerçekçi sürede yanıt verir; bazıları geç kalır (hatırlatma görülsün)
  const human = user && (user.id === to);
  r.respondAt = human ? Infinity : db.minute + (rnd() < 0.62 ? Math.round(3 + rnd() * 8) : Math.round(REMIND + 2 + rnd() * 12));
  requests.push(r);
  actions.notify(user?.role === 'yonetici' ? user.dept : 'yonetim', p.dept, `Görev: ${title}`, `${r.by} → ${p.name}: ${what}. ${REMIND} dk içinde yapılmazsa hatırlatılır.`, `req-${r.id}`, 'info');
  toast({ level: 'info', title: `${p.name} haberdar edildi`, text: `${title}. ${REMIND} dk içinde yapılmazsa hatırlatılacak.` });
  renderTasks(); renderStaffBadge();
}
function completeReq(r, byHand = false) {
  if (r.status === 'yapildi') return;
  r.status = 'yapildi'; r.doneAt = db.minute;
  try { r.run?.(); } catch (e) { console.warn(e); }
  const p = person(r.to);
  const msg = db.messages.find((m) => m.ref === `req-${r.id}`);
  if (msg && !msg.ack) actions.ack(msg.id);
  log('success', p?.name ?? 'Personel', `${r.title}: yapıldı (${r.doneAt - r.at} dk sonra${r.remindedAt ? ', hatırlatmadan sonra' : ''}).`);
  toast({ level: 'success', title: `${p?.name}: yapıldı`, text: r.title });
  invalidateAdvice(); invalidateTL(); refreshAll(); renderStaffBadge();
}
function processRequests() {
  if (!onShift()) return;
  // Giriş yapmamış departman sorumluları uyarıları gerçekçi sürede üstlenir; bazıları geç kalır → 15 dk hatırlatması görülür
  db.messages.forEach((m) => {
    if (m.ack || m.to === 'yonetim' || m.ref?.startsWith('req') || (user?.role === 'yonetici' && m.to === user.dept)) return;
    m.autoAt ??= m.at + Math.round(rnd() < 0.7 ? 3 + rnd() * 9 : REMIND + 1 + rnd() * 10);
    if (db.minute >= m.autoAt) actions.ack(m.id);
  });
  requests.forEach((r) => {
    if (r.status === 'yapildi') return;
    const p = person(r.to);
    if (db.minute >= r.respondAt) return completeReq(r);
    if (r.status === 'bekliyor' && db.minute - r.at >= REMIND) {
      r.status = 'hatirlatildi'; r.remindedAt = db.minute;
      if (isFinite(r.respondAt)) r.respondAt = Math.min(r.respondAt, db.minute + Math.round(2 + rnd() * 5));
      log('warn', 'Hatırlatma', `${p.name}: "${r.title}" ${REMIND} dk'dır yapılmadı, hatırlatma gönderildi.`);
      toast({ level: 'warn', title: `Hatırlatma: ${p.name}`, text: `"${r.title}" ${REMIND} dk'dır bekliyor.` });
      renderTasks(); renderStaffBadge();
    } else if (r.status === 'hatirlatildi' && !r.escalated && db.minute - r.at >= REMIND * 2) {
      r.escalated = true;
      actions.notify('sistem', 'yonetim', `Yapılmayan görev: ${r.title}`, `${p.name} (${db.depts[p.dept]?.name}) ${REMIND * 2} dk'dır yanıt vermedi; hatırlatma da yapıldı.`, `req-esc-${r.id}`, 'error');
    }
  });
}
function reqBadge(r) {
  const p = person(r.to);
  const age = db.minute - r.at;
  return r.status === 'hatirlatildi'
    ? `<b class="rq bad">${icon('bell', 13)} Hatırlatıldı</b> ${firstName(p.name)} · ${age} dk`
    : `<b class="rq">${icon('clock', 13)} ${dat(firstName(p.name))} iletildi</b> ${age ? `${age} dk önce` : 'şimdi'}`;
}

// ── Giriş ekranı ──
function renderLogin() {
  let el = $('#login');
  if (user) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'login'; document.body.append(el); }
  pause();
  const card = (p) => `<button class="acc" data-login="${p.id}"><span class="av">${initials(p.name)}</span><span><b>${p.name}</b><small>${p.machine ? `${p.title} · ${db.machines[p.machine]?.name}` : p.title || db.depts[p.dept]?.name}</small></span></button>`;
  const grp = (r) => db.people.filter((p) => p.role === r);
  el.innerHTML = `<div class="lg">
    <div class="lg-brand"><div class="logo"><span></span><span></span><span></span></div><div><b>Fabwina</b><small>${db.config.ad}</small></div></div>
    <h1>Giriş yap</h1>
    <p class="lg-sub">Hesabını seç. Her hesap yalnızca kendi işini görür. <span>Demo sürümünde şifre yoktur; gerçek kurulumda şirket hesabıyla giriş yapılır.</span></p>
    <h3>Patron</h3><div class="accs">${grp('patron').map(card).join('')}</div>
    <h3>Yöneticiler</h3><div class="accs">${grp('yonetici').map(card).join('')}</div>
    <h3>Personel</h3><div class="accs">${grp('personel').map(card).join('')}</div>
  </div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-login]');
  if (b) setUser(person(b.dataset.login));
});
// Hesap değişince sayfa yenilenmez: fabrika durumu ve iletilen görevler korunur
// (patron Elif'e iş gönderir → Elif olarak girince işi orada görür)
function setUser(p) {
  user = p || null;
  if (user) sessionStorage.setItem(USER_KEY, user.id); else sessionStorage.removeItem(USER_KEY);
  role = !user ? 'yonetim' : user.role === 'patron' ? 'yonetim' : user.role === 'yonetici' ? user.dept : 'personel';
  document.body.classList.toggle('staff', role === 'personel');
  requests.forEach((r) => {
    if (r.status === 'yapildi') return;
    if (user && r.to === user.id) r.respondAt = Infinity; // kendi işini kendisi yapar
    else if (!isFinite(r.respondAt)) r.respondAt = db.minute + Math.round(3 + rnd() * 8);
  });
  if (role !== 'personel') $('#roleSel').value = role;
  $('#todoTitle').textContent = role === 'yonetim' ? 'Yapılacaklar' : role === 'personel' ? 'İşlerim' : `${db.depts[role]?.name} · işlerim`;
  const box = $('#cards'); box.innerHTML = ''; box._html = null;
  closeRack(); selected = null; world.select(null); renderDetail();
  $('#brief')?.setAttribute('hidden', '');
  renderLogin(); renderUserChip(); renderInbox(); refreshAll();
  if (user && !showBrief() && !$('#dayEnd')) { resumeSim(); pauseLabel(); renderTop(); }
}
function logout() { setUser(null); }

// ── Hesap menüsü (üst sağ) ──
function renderUserChip() {
  if (!user) { $('#userChip')?.remove(); return; }
  const lab = $('#roleSel').closest('label');
  lab.hidden = DEMO_MANAGER || user.role !== 'patron';
  let chip = $('#userChip');
  if (!chip) { chip = document.createElement('div'); chip.id = 'userChip'; lab.before(chip); }
  chip.innerHTML = `<button class="uc" id="ucBtn" aria-haspopup="menu" aria-expanded="false"><span class="av sm">${initials(user.name)}</span><span><b>${user.name}</b><small>${user.title || db.depts[user.dept]?.name}</small></span></button>
    <div class="uc-menu" role="menu" hidden>
      ${user.role !== 'personel' ? '<button role="menuitem" data-um="prevday">Önceki gün sonu</button>' : ''}
      ${user.role === 'patron' ? '<button role="menuitem" data-um="datasrc">Veri kaynağı</button>' : ''}
      <button role="menuitem" data-um="brief">Sabah özeti</button>
      ${DEMO_MANAGER ? '' : '<button role="menuitem" data-um="logout">Çıkış yap</button>'}
    </div>
    ${DEMO_MANAGER ? '' : `<button class="uc-out" data-um="logout" title="Hesaptan çık" aria-label="Hesaptan çık">${icon('logout', 16)}<span>Çıkış</span></button>`}`;
}
document.addEventListener('click', (e) => {
  const menu = $('#userChip .uc-menu');
  if (!menu) return;
  if (e.target.closest('#ucBtn')) { menu.hidden = !menu.hidden; $('#ucBtn').setAttribute('aria-expanded', !menu.hidden); return; }
  const it = e.target.closest('[data-um]');
  if (!e.target.closest('#userChip')) menu.hidden = true;
  if (!it) return;
  menu.hidden = true;
  const k = it.dataset.um;
  if (k === 'logout') logout();
  if (k === 'people') focus({ people: true });
  if (k === 'prevday') focus({ prevday: true });
  if (k === 'datasrc') focus({ datasrc: true });
  if (k === 'brief') showBrief(true);
});

// ── Personel görünümü: yalnızca kendisine gelen işler + kendi makinesi ──
function renderStaff() {
  const mine = requests.filter((r) => r.to === user.id && r.status !== 'yapildi');
  const done = requests.filter((r) => r.to === user.id && r.status === 'yapildi').slice(-3).reverse();
  const m = user.machine && db.machines[user.machine];
  $('#todoTitle').textContent = 'İşlerim';
  const count = $('#todoCount');
  count.textContent = mine.length ? String(mine.length) : 'Temiz';
  count.classList.toggle('zero', !mine.length);
  const st = m && STATUS[m.status];
  setHTML($('#cards'), `
    ${m ? `<div class="staff-mc" style="--c:${st.color}"><small>Makinem</small><b>${m.name}</b><span class="op-st" style="--c:${st.color}"><i></i>${st.label}${m.stopReason ? ` · ${m.stopReason}` : ''}</span>
      <div class="op-btns sm">
        <button data-opm="run" class="g" ${m.status === 'running' ? 'disabled' : ''}>Çalışıyor</button>
        <button data-opm="Malzeme bekleme" class="a">Malzeme yok</button>
        <button data-opm="Arıza" class="r">Arıza</button>
        <button data-opm="Kalite sorunu" class="b">Kalite sorunu</button>
      </div></div>` : ''}
    <div class="g-head g-now"><h4>Bana gelen işler</h4><span class="g-n">${mine.length}</span><small>${REMIND} dk içinde yapılmazsa hatırlatılır</small></div>
    ${mine.map((r) => `<article class="card ${r.status === 'hatirlatildi' ? 'red' : 'amber'}"><div class="c-row"><span class="c-ic">${icon(r.status === 'hatirlatildi' ? 'bell' : 'list', 18)}</span><div class="c-body"><h3 class="c-title">${r.what && r.what !== r.title ? r.what : r.title}</h3><p class="c-sum">${r.what && r.what !== r.title ? `${r.title} · ` : ''}${r.by} · ${clock(r.at)}${r.status === 'hatirlatildi' ? ' · <b style="color:var(--red)">hatırlatıldı</b>' : ''}</p></div></div>
      <div class="acts"><button class="btn ${r.status === 'hatirlatildi' ? 'red' : 'primary'}" data-reqdone="${r.id}">Yaptım</button></div></article>`).join('') || `<div class="allgood">${icon('check', 32)}<b>Bekleyen işin yok</b>Yeni bir iş gelince burada görünür ve bildirim alırsın.</div>`}
    ${done.length ? `<div class="g-head g-later"><h4>Son yaptıklarım</h4></div>${done.map((r) => `<p class="hint-txt">${clock(r.doneAt)} · ${r.title}</p>`).join('')}` : ''}`);
}
$('#cards').addEventListener('click', (e) => {
  const d = e.target.closest('[data-reqdone]');
  if (d) { const r = requests.find((x) => x.id === Number(d.dataset.reqdone)); if (r) completeReq(r, true); return; }
  const o = e.target.closest('[data-opm]');
  if (o && user?.machine) {
    const v = o.dataset.opm;
    if (v === 'run') { actions.start(user.machine); requests.filter((r) => r.to === user.id && r.key.includes(user.machine) && r.status !== 'yapildi').forEach((r) => completeReq(r, true)); }
    else actions.report(user.machine, v);
    invalidateTL(); refreshAll();
  }
});
function renderStaffBadge() { if (role === 'personel') renderStaff(); if (selected?.type === 'people') renderDetail(); }

// ── Çalışanlar paneli ──
let peopleForm = false;
const savePeople = () => sessionStorage.setItem(`erp:${template}:people`, JSON.stringify(db.people.filter((p) => p.added)));
function peopleHTML() {
  const canAdd = user?.role === 'patron' || user?.role === 'yonetici';
  const depts = Object.values(db.depts);
  const workOf = (p) => {
    const rq = requests.filter((r) => r.to === p.id && r.status !== 'yapildi');
    const m = p.machine && db.machines[p.machine];
    const now = m ? `${m.name} · ${STATUS[m.status].label}${m.status === 'running' && currentWO() && routeOf(currentWO().product).includes(m.id) ? ` · ${currentWO().id}` : ''}` : rq[0] ? rq[0].title : p.role === 'yonetici' ? `${db.depts[p.dept]?.name} sorumlusu` : 'Atanmış iş yok';
    const chip = rq.some((r) => r.status === 'hatirlatildi') ? ['Hatırlatıldı', 'bad'] : rq.length ? [`${rq.length} iş bekliyor`, 'wait'] : m && m.status !== 'running' ? ['Makine duruyor', 'wait'] : ['Görevde', 'ok'];
    return { now, chip };
  };
  const row = (p) => { const w = workOf(p); return `<div class="pp"><span class="av sm">${initials(p.name)}</span><div><b>${p.name}</b><small>${p.title || (p.role === 'yonetici' ? 'Yönetici' : 'Personel')}</small><em>${w.now}</em></div><span class="pchip ${w.chip[1]}">${w.chip[0]}</span></div>`; };
  const visible = user?.role === 'yonetici' ? depts.filter((d) => d.code === user.dept) : depts;
  return head(`${db.people.length} çalışan`, 'Çalışanlar') + `
    <p class="hint-txt" style="margin-top:0">Kim hangi işte, kime iş gitti, kim hatırlatma aldı. Makine durumu operatörün tabletinden, sapma uyarısı sensörden gelir.</p>
    ${canAdd ? (peopleForm ? `<div class="sec pform"><h4>Çalışan ekle</h4>
      <label>Ad soyad<input id="pfName" placeholder="Örn. Hakan Yılmaz" /></label>
      <div class="srow"><label>Departman<select id="pfDept">${visible.filter((d) => d.code !== 'yonetim').map((d) => `<option value="${d.code}">${d.name}</option>`).join('')}</select></label>
      <label>Rol<select id="pfRole"><option value="personel">Personel</option>${user.role === 'patron' ? '<option value="yonetici">Yönetici</option>' : ''}</select></label></div>
      <label>Görev / unvan<input id="pfTitle" placeholder="Örn. Operatör, Depo Personeli" /></label>
      <label>Makine (operatörse)<select id="pfMachine"><option value="">Yok</option>${Object.values(db.machines).map((m) => `<option value="${m.id}">${m.name} · şu an ${m.operator || '—'}</option>`).join('')}</select></label>
      <div class="inline" style="gap:8px"><button class="btn primary" data-pf="save">Kaydet</button><button class="btn" data-pf="cancel">Vazgeç</button></div></div>`
      : `<div class="inline"><button class="btn primary" data-pf="open">+ Çalışan ekle</button></div>`) : ''}
    ${visible.map((d) => { const ps = db.people.filter((p) => p.dept === d.code); return ps.length ? `<div class="sec"><h4>${d.name}</h4>${ps.map(row).join('')}</div>` : ''; }).join('')}`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pf]');
  if (!b) return;
  const k = b.dataset.pf;
  if (k === 'open') { peopleForm = true; return renderDetail(); }
  if (k === 'cancel') { peopleForm = false; return renderDetail(); }
  const name = $('#pfName').value.trim();
  if (name.length < 3) { $('#pfName').focus(); $('#pfName').setAttribute('aria-invalid', 'true'); return; }
  const p = { id: `u${Date.now()}`, name, role: $('#pfRole').value, dept: $('#pfDept').value, title: $('#pfTitle').value.trim() || ($('#pfMachine').value ? 'Operatör' : 'Personel'), machine: $('#pfMachine').value || null, added: true };
  if (p.machine) { db.people.forEach((x) => { if (x.machine === p.machine) x.machine = null; }); db.machines[p.machine].operator = p.name; p.dept = 'uretim'; }
  db.people.push(p); savePeople();
  log('info', 'Personel', `${p.name} eklendi (${db.depts[p.dept]?.name}${p.machine ? ` · ${db.machines[p.machine].name} operatörü` : ''}).`);
  toast({ level: 'success', title: 'Çalışan eklendi', text: `${p.name} artık görev atamalarında.` });
  peopleForm = false; renderDetail();
});

// ── Raf listesi (3D'de rafa tıklayınca, soldan açılır) ──
let rackOpen = null;
function openRack(cellId) {
  const c0 = db.cells[cellId];
  if (!c0) return;
  rackOpen = c0.rack;
  let el = $('#rackPanel');
  if (!el) { el = document.createElement('aside'); el.id = 'rackPanel'; el.setAttribute('aria-label', 'Raf içeriği'); $('#app').append(el); }
  const cells = Object.values(db.cells).filter((c) => c.rack === c0.rack && c.material).sort((a, b) => a.bay - b.bay || b.level - a.level);
  const empty = Object.values(db.cells).filter((c) => c.rack === c0.rack && !c.material).length;
  el.innerHTML = `<div class="rk-head"><div><h2>Raf ${c0.rack}</h2><small>${cells.length} dolu göz${empty ? ` · ${empty} boş` : ''}</small></div><button class="close" data-rk="x" aria-label="Kapat">✕</button></div>
    <ul>${cells.map((c) => `<li><button data-rkcell="${c.id}" class="${c.id === cellId ? 'cur' : ''}"><b>${db.materials[c.material].name}</b><small>Depo · Raf ${c.rack} · Göz ${String(c.bay).padStart(2, '0')} · Kat ${c.level}</small></button></li>`).join('')}</ul>`;
  requestAnimationFrame(() => el.classList.add('open'));
  world.highlightCells(cells.map((c) => c.id));
}
function closeRack() { const el = $('#rackPanel'); if (el?.classList.contains('open')) { el.classList.remove('open'); world.clearHighlight(); } rackOpen = null; }
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-rk="x"]')) return closeRack();
  const b = e.target.closest('[data-rkcell]');
  if (b) { document.querySelectorAll('#rackPanel .cur').forEach((x) => x.classList.remove('cur')); b.classList.add('cur'); world.highlightCells([b.dataset.rkcell]); }
});

// ── Sabah özeti (vardiya başında ana ekranın ortasında) ──
function briefHTML() {
  const sh = shift();
  const hour = Number(clock().split(':')[0]);
  const hi = hour < 12 ? 'Günaydın' : hour < 18 ? 'İyi günler' : 'İyi akşamlar';
  const prev = db.dayReports.at(-1);
  const dueToday = db.sequence.map((id) => db.workOrders[id]).filter((w) => w.done < w.qty && w.due <= shiftEndOf());
  const idle = Object.values(db.machines).filter((m) => m.status !== 'running');
  const shorts = A.shortages.filter((x) => !x.openPO && x.at <= shiftEndOf());
  const mineTasks = role === 'personel' ? [] : buildTasks().filter((t) => role === 'yonetim' || t.dept === role).slice(0, 3);
  const myReqs = role === 'personel' ? requests.filter((r) => r.to === user.id && r.status !== 'yapildi') : [];
  const li = (x) => `<li>${x}</li>`;
  return `<div class="bf-top"><div><small>${dateLabel()} · ${sh ? `${sh.name} ${hhmm(sh.s)}–${hhmm(sh.e)}` : 'Bugün'}</small><h2>${hi}, ${firstName(user.name)}</h2></div><button class="close" data-bf="x" aria-label="Kapat">✕</button></div>
    ${prev ? `<div class="bf-sec"><h4>Dün</h4><p>${prev.short}</p></div>` : ''}
    <div class="bf-grid">
      <div><b>${dueToday.length}</b><small>bugün teslim edilecek sipariş</small></div>
      <div class="${A.late.length ? 'bad' : ''}"><b>${A.late.length}</b><small>gecikme riski</small></div>
      <div class="${idle.length ? 'warn' : ''}"><b>${idle.length}</b><small>çalışmayan makine</small></div>
      <div class="${shorts.length ? 'warn' : ''}"><b>${shorts.length}</b><small>bugün bitecek malzeme</small></div>
    </div>
    ${role === 'personel' ? `<div class="bf-sec"><h4>Sana gelen işler</h4><ul>${myReqs.map((r) => li(r.title)).join('') || li('Bekleyen işin yok.')}</ul></div>`
      : `<div class="bf-sec"><h4>Bugün önce bunlar</h4><ul>${mineTasks.map((t) => li(`${t.title}${t.doer && t.doer.id !== user.id ? ` <small>→ ${t.doer.name}</small>` : ''}`)).join('') || li('Acil iş yok.')}</ul></div>`}
    ${idle.length && role !== 'personel' ? `<div class="bf-sec"><h4>Makineler</h4><ul>${idle.slice(0, 4).map((m) => li(`${m.name}: ${STATUS[m.status].label.toLocaleLowerCase('tr-TR')}${m.stopReason ? ` (${m.stopReason})` : ''} · operatör ${m.operator}`)).join('')}</ul></div>` : ''}
    ${role !== 'personel' ? (() => { const hot = Object.values(db.machines).map((m) => ({ m, sh: sensorHealth(m.id) })).filter((x) => x.sh && (x.sh.level === 'warn' || x.sh.level === 'alarm') && x.m.status === 'running'); return hot.length ? `<div class="bf-sec"><h4>Sensör uyarısı</h4><ul>${hot.map((x) => li(`${x.m.name}: ${x.sh.worst.key} ${fmt(x.sh.worst.value, 1)} ${x.sh.worst.unit}`)).join('')}</ul></div>` : ''; })() : ''}
    ${dueToday.length && role !== 'personel' ? `<div class="bf-sec"><h4>Bugünkü teslimler</h4><ul>${dueToday.slice(0, 4).map((w) => li(`${w.customer} · ${fmt(w.qty - w.done)} ${UNIT} · ${clock(w.due)}`)).join('')}</ul></div>` : ''}
    <div class="bf-foot"><button class="btn primary big" data-bf="go">Güne başla</button><small>Gün sonu özeti ${sh ? hhmm(sh.e) : 'gün sonunda'} otomatik hazırlanır.</small></div>`;
}
function showBrief(force = false) {
  if (!user) return;
  const key = `ft:${template}:brief:${db.day}:${user.id}`;
  if (!force && sessionStorage.getItem(key)) return false;
  sessionStorage.setItem(key, '1');
  let el = $('#brief');
  if (!el) { el = document.createElement('div'); el.id = 'brief'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Sabah özeti'); $('#viewport').append(el); }
  el.innerHTML = `<div class="bf">${briefHTML()}</div>`;
  el.hidden = false;
  return true;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-bf]');
  if (b) { $('#brief').hidden = true; if (b.dataset.bf === 'go' && !isRunning() && !$('#dayEnd')) { resumeSim(); pauseLabel(); renderTop(); } }
});

// ── Gün sonu: vardiya bitince özet ortada açılır, simülasyon durur ──
function showDayEnd() {
  pause(); pauseLabel(); stopPlay?.(); refreshAll();
  const txt = shiftSummary();
  const done = requests.filter((r) => r.status === 'yapildi' && r.doneAt >= db.shiftStart);
  db.dayReports.push({ day: db.day, at: db.minute, text: txt, short: `${fmt(db.producedToday)} ${UNIT} üretildi · ${A.late.length} sipariş gecikme riskinde · ${done.length} görev yapıldı${done.filter((r) => r.remindedAt).length ? `, ${done.filter((r) => r.remindedAt).length} tanesi hatırlatmadan sonra` : ''}.` });
  let el = $('#dayEnd');
  if (!el) { el = document.createElement('div'); el.id = 'dayEnd'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Gün sonu özeti'); document.body.append(el); }
  const html = txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>');
  el.innerHTML = `<div class="de"><div class="bf-top"><div><small>${dateLabel()} · ${clock()}</small><h2>Gün sonu özeti</h2></div></div>
    <p class="hint-txt" style="margin-top:0">Vardiya bitti, hat durdu. Rapor hazır: kopyalayıp WhatsApp grubuna ya da e-postaya yapıştırın.</p>
    <div class="shift-txt">${html}</div>
    <div class="inline" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn" id="shiftCopy">Metni kopyala</button><button class="btn" id="shiftTxt">İndir (.txt)</button><span style="flex:1"></span><button class="btn primary" data-de="next">Ertesi güne geç · ${hhmm(shift().s)}</button></div></div>`;
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-de="next"]')) return;
  $('#dayEnd')?.remove();
  requests.filter((r) => r.status !== 'yapildi').forEach((r) => (r.carry = true));
  nextDay();
  requests.filter((r) => r.carry && r.status !== 'yapildi').forEach((r) => { r.at = db.minute; r.status = 'bekliyor'; if (isFinite(r.respondAt)) r.respondAt = db.minute + Math.round(3 + rnd() * 8); });
  resumeSim(); pauseLabel(); renderTop();
  showBrief(true);
});
on('dayEnd', () => { pause(); setTimeout(showDayEnd, 0); });
on('minute', processRequests);

// ── Veri kaynağı paneli ──
function datasrcHTML() { return head('Şablon ve ERP dosyaları', 'Veri kaynağı') + `<div id="datasrcBody">${dsInner()}</div>`; }

// ═══ ERP olayları ════════════════════════════════════════════
function refreshAll() {
  A = analyze();
  INC = incidents(A);
  RISKS = risks(A);
  INC.filter((i) => !isMinor(i)).forEach((i) => notifyIncident(i));
  RISKS.filter((r) => r.kind !== 'sensor').forEach((r) => notifyRisk(r)); // sensör önerisini yönetici bakım şefine iletir
  Object.values(db.machines).forEach((m) => {
    if (m.status === 'fault' && m.faultAt != null) actions.notify('sistem', 'bakim', `${m.name} arızalı`, `${m.stopReason}. Onarım veya yedek parça gerekiyor.`, `fault:${m.id}:${m.faultAt}`, 'error');
  });
  trackFaults(INC);
  renderInbox();
  renderTop();
  renderTasks();
  world.setCritical(A.shortages.filter((s) => !s.openPO).map((s) => s.code));
  world.setAlerts(stockAlerts());
  if (selected?.type !== 'invest') world.setBottlenecks(timeDay === 0 ? liveNecks() : {});
  world.setFlowTags(flowTags(), openUnit);
  Object.values(db.machines).forEach((m) => world.updateMachine(m, machinePred(m)));
  if (!['amt', 'unitQ'].includes(document.activeElement?.id)) refreshDetail();
}
function machinePred(m) {
  const sh = sensorHealth(m.id);
  if (m.status !== 'running' || !sh) return {};
  if (sh.level === 'warn' || sh.level === 'alarm') return { risk: 1, note: `${sh.worst.key} ${fmt(sh.worst.value, 1)} ${sh.worst.unit}` };
  if (m.prevAt != null) return { risk: 0.6, note: `bakım ${clock(m.prevAt)}` };
  return {};
}
on('machine', (m) => world.updateMachine(m, machinePred(m)));
on('cell', (c) => world.updateCell(c));
on('shipment', (s) => world.updateShipment(s));
on('shipment-new', (s) => world.newTruckArrives(s));
on('purchase-arrived', (po) => world.purchaseDelivery(po));
on('log', renderHistory);
on('alert', (a) => { if (!DEMO_MANAGER) toast(a); });
on('message', () => renderInbox());
on('tick', refreshAll);

Object.values(db.machines).forEach((m) => world.updateMachine(m, machinePred(m)));
renderLogin();
renderUserChip();
refreshAll();
window.__booted = true;
window.fabrika.world = world; // tarayıcı konsolu ve tanıtım videosu kaydı için (kamera, 3D nesne konumları)
if (user) setTimeout(() => showBrief(), 300);
if (sessionStorage.getItem('erp:tour')) { sessionStorage.removeItem('erp:tour'); startTour(); }
