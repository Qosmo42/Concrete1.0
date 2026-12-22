// ─────────────────────────────────────────────────────────────
//  ERP katmanı
//  Fabrika şablonu (public/data/<şablon>/fabrika.json) + ERP'den
//  dışa aktarılan CSV'ler: stok, tedarikçi, ürün, rota (operasyon
//  süreleri), reçete, iş emri, makine, bakım planı.
//  Sektör değişince kod değil, bu klasör değişir.
//  Gerçek kurulumda aynı tablolar ERP API'sinden çekilir.
//
//  Sensör şart değil: üretim ilerlemesi ERP üretim kayıtlarından,
//  duruşlar operatör bildirimlerinden gelir. Reybex'ten makine sensörü
//  (sensor.csv + sensor_esik.csv: titreşim, sıcaklık, akım) gelirse
//  arıza olmadan sapma yakalanır; dosyalar yoksa bu kısım kapalı kalır.
//  Demo zamanı hızlandırılmıştır: 1 saniye = 1 dakika.
// ─────────────────────────────────────────────────────────────

export const STATUS = {
  running: { label: 'Çalışıyor', color: '#22c55e' },
  idle: { label: 'Duruyor', color: '#f59e0b' },
  maintenance: { label: 'Bakımda', color: '#3b82f6' },
  fault: { label: 'Arızalı', color: '#ef4444' },
};
export const CATEGORY = { Hammadde: '#6b8bb0', Komponent: '#e08a2e', Ambalaj: '#c49a6c', Mamul: '#2bb3a3', 'Yedek Parça': '#a855f7' };
export const RACKS = ['A', 'B', 'C', 'D'];
export const BAYS = 6;
export const LEVELS = 4;
export const DEAD_DAYS = 90;
export const BASE_DATE = new Date(2026, 11, 19); // 19.12.2026 00:00

export const TEMPLATES = { metal: 'Metal işleme · Demo Makina', gida: 'Gıda · Demo Gıda' };
export const template = sessionStorage.getItem('erp:template') || 'metal';
// sensor_esik, sensor'dan önce olmalı: yüklenen dosya adı ilk eşleşene göre seçilir
const FILES = ['stok', 'tedarikci', 'urun', 'rota', 'recete', 'is_emri', 'makine', 'bakim', 'satinalma_gecmisi', 'musteri', 'ariza_gecmisi', 'sensor_esik', 'sensor'];
// Tekrarlanabilir demo: her açılışta aynı başlar (prova = canlı sunum)
let seed = 20261219;
export const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rand = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

// ── CSV okuma (Excel/ERP Türkçe formatı: ; ayraç, virgül ondalık) ──
// Başlıklar esnek eşleşir: "Stok Kodu", "stok kodu", "STOK_KODU" → stok_kodu
const TR = { ç: 'c', ğ: 'g', ı: 'i', i̇: 'i', ö: 'o', ş: 's', ü: 'u' };
export const normHead = (h) => h.trim().replace(/^"|"$/g, '').toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (c) => TR[c]).replace(/\u0307/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
// Tırnaklı alanları doğru böler: "Vida; M8" tek alan sayılır
function splitLine(l, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === d && !q) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}
export function parseCSV(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  // Ayraç otomatik: ; , veya sekme (Excel bölgesel ayarına göre değişir)
  const d = [';', '\t', ','].map((c) => [c, splitLine(lines[0], c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const head = splitLine(lines[0], d).map(normHead);
  return lines.slice(1).map((l, n) => {
    const v = splitLine(l, d);
    return Object.defineProperty(Object.fromEntries(head.map((h, i) => [h, v[i] ?? ''])), '_row', { value: n + 2 });
  });
}
// Metni çöz: UTF-8 değilse Excel'in Windows-1254 (Türkçe ANSI) kaydı say
export function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1254').decode(buf); }
}
// Sayılar: "14.500,00" "14500,5" "14500.5" "1.250" hepsi doğru okunur
export function num(v) {
  let s = String(v ?? '').trim().replace(/\s|₺|TL/gi, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
// Tarih: 19.12.2026 18:00 · 19/12/2026 · 2026-12-19 18:00 · 2026-12-19T18:00 (okunamazsa NaN)
export function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  let y, mo, d, h = 0, mi = 0;
  if (m) [, d, mo, y, h = 0, mi = 0] = m;
  else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/))) [, y, mo, d, h = 0, mi = 0] = m;
  else return NaN;
  return Math.round((new Date(+y, +mo - 1, +d, +h, +mi) - BASE_DATE) / 60000);
}
// Veri kalitesi: yüklemede bulunan sorunlar (uygulama durmaz, sorunlu satır atlanır)
export const issues = [];
const issue = (level, file, row, text) => issues.push({ level, file, row, text });
const REQUIRED = {
  stok: ['stok_kodu', 'stok_adi', 'lokasyon', 'miktar'], urun: ['urun_kodu', 'urun_adi'], rota: ['urun_kodu', 'istasyon', 'sure_dk'],
  recete: ['urun_kodu', 'stok_kodu', 'miktar'], is_emri: ['is_emri_no', 'urun_kodu', 'miktar', 'termin'], makine: ['makine_kodu', 'makine_adi'],
};
const OPTIONAL_COLS = {
  sensor_esik: ['makine_kodu', 'titresim_uyari', 'titresim_alarm', 'sicaklik_uyari', 'sicaklik_alarm', 'akim_uyari', 'akim_alarm'],
  sensor: ['makine_kodu', 'zaman', 'titresim_mm_s', 'sicaklik_c', 'akim_a'],
};

export const dataSource = { files: [], custom: false, template };
const base = () => `${import.meta.env?.BASE_URL ?? '/'}data/${template}/`;
const key = (f) => `erp:${template}:${f}`;

export async function loadData() {
  const out = { config: await (await fetch(`${base()}fabrika.json`)).json() };
  for (const f of FILES) {
    const custom = sessionStorage.getItem(key(f));
    const res = custom ? null : await fetch(`${base()}${f}.csv`);
    const text = custom ?? (res.ok ? decodeText(await res.arrayBuffer()) : '');
    if (!text.trim()) { out[f] = []; if (REQUIRED[f]) issue('error', f, null, `${f}.csv boş ya da yok`); continue; } // isteğe bağlı dosya yoksa boş geç
    out[f] = parseCSV(text);
    const miss = (REQUIRED[f] ?? OPTIONAL_COLS[f] ?? []).filter((c) => out[f].length && !(c in out[f][0]));
    if (miss.length) issue(REQUIRED[f] ? 'error' : 'warn', f, 1, `${f}.csv içinde beklenen sütun yok: ${miss.join(', ')} (bulunan: ${Object.keys(out[f][0] ?? {}).join(', ')})`);
    if (custom) dataSource.custom = true;
    dataSource.files.push({ name: `${f}.csv`, rows: out[f].length, custom: !!custom, url: `${base()}${f}.csv` });
  }
  return out;
}
export function useCustomFiles(files) {
  return Promise.all([...files].map(async (file) => {
    const k = FILES.find((f) => file.name.toLocaleLowerCase('tr-TR').startsWith(f));
    if (k) sessionStorage.setItem(key(k), decodeText(await file.arrayBuffer()));
    return k;
  }));
}
export function resetToSample() { FILES.forEach((f) => sessionStorage.removeItem(key(f))); }
export function setTemplate(t) { sessionStorage.setItem('erp:template', t); }

// ── Olaylar ──────────────────────────────────────────────────
const listeners = {};
export function on(evt, fn) { (listeners[evt] ||= []).push(fn); }
function emit(evt, payload) { (listeners[evt] || []).forEach((fn) => fn(payload)); }

// ── Durum ────────────────────────────────────────────────────
export const db = {
  config: {},
  minute: 10 * 60 + 30,
  shiftStart: 10 * 60 + 30, // vardiya özeti bu andan itibaren
  materials: {}, cells: {}, suppliers: {}, products: {}, workOrders: {}, sequence: [], machines: {},
  line: { product: null, setupLeft: 0, runMin: 0, stopMin: 0, stops: {} },
  purchaseOrders: [], shipments: {}, log: [],
  poHistory: [], // satın alma geçmişi: { code, supplier, ordered, delivered, days, qty }
  depts: {},        // departmanlar (fabrika.json)
  customers: {},    // müşteri önceliği ve satış temsilcisi
  faultHistory: [], // arıza kayıtları: { machine, at, dur, reason }
  messages: [],     // departmanlar arası mesajlar: { id, at, from, to, title, text, ref, ack, escalated }
  sensorLimit: {},  // makine → eşikler (sensor_esik.csv)
  sensorHist: {},   // makine → [{ at, vib, temp, amp }]
  sensorNow: {},    // makine → son okuma
  incidentLog: {},  // arıza olaylarının bilgi akışı (src/lag.js)
  producedToday: 0,
  stats: { delays: 0, stops: 0, savedMin: 0, layoutM: 0, maint: 0, failed: 0 },
  // Alınan önlemler sonuç gerçekleşene kadar "takipte"; ancak gerçekleşince sayaca yazılır
  claims: [],     // { kind: 'delay'|'stop', ref, label, at, done, ok }
  people: [],     // çalışanlar: { id, name, role: patron|yonetici|personel, dept, title, machine }
  day: 0,         // kaçıncı iş günü (gün sonu özetleri)
  dayReports: [], // gün sonu özetleri
};

// ── Vardiya takvimi ─────────────────────────────────────────
// Fabrika 24 saat çalışmıyor: hat yalnızca vardiya saatlerinde üretir, planlama da buna göre hesaplanır.
const hm = (v) => { const [h, m] = String(v).split(':').map(Number); return h * 60 + (m || 0); };
export const shift = () => (db.config.vardiya ? { s: hm(db.config.vardiya.baslangic), e: hm(db.config.vardiya.bitis), name: db.config.vardiya.ad || 'Vardiya' } : null);
const mod = (t) => ((t % 1440) + 1440) % 1440;
export const onShift = (t = db.minute) => { const sh = shift(); return !sh || (mod(t) >= sh.s && mod(t) < sh.e); };
// Vardiya dışındaysa bir sonraki vardiya başlangıcına atla
export function workNorm(t) {
  const sh = shift(); if (!sh) return t;
  const d = t - mod(t);
  if (mod(t) < sh.s) return d + sh.s;
  if (mod(t) >= sh.e) return d + 1440 + sh.s;
  return t;
}
// t anından itibaren "min" çalışma dakikası ekle (geceleri atlayarak)
export function workAdd(t, min) {
  const sh = shift(); if (!sh) return t + min;
  t = workNorm(t);
  while (min > 0) {
    const left = (t - mod(t) + sh.e) - t;
    if (min < left) return t + min;
    min -= left; t = t - mod(t) + 1440 + sh.s;
  }
  return t;
}
export const shiftEndOf = (t = db.minute) => { const sh = shift(); return sh ? t - mod(t) + sh.e : t - mod(t) + 1440; };
export const setupMin = () => db.config.ayar_suresi_dk ?? 20;

const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
export const dateOf = (min) => new Date(+BASE_DATE + min * 60000);
export const dayName = (min) => `${DAYS[dateOf(min).getDay()]} ${dateOf(min).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}`;
export function clock(min = db.minute) {
  const mod = (a, n) => ((a % n) + n) % n;
  const hm = `${String(mod(Math.floor(min / 60), 24)).padStart(2, '0')}:${String(mod(Math.floor(min), 60)).padStart(2, '0')}`;
  const day = Math.floor(min / 1440) - Math.floor(db.minute / 1440);
  return day === 0 ? hm : day === 1 ? `yarın ${hm}` : day === -1 ? `dün ${hm}` : `${dayName(min)} ${hm}`;
}
export const dateLabel = () => dayName(db.minute);
// Saat + bulunma eki: "12:39'da", "17:18'de", "13:40'ta"
const UNIT_SUF = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
const TENS_SUF = ['', 'da', 'de', 'da', 'ta', 'de'];
export function at(min) {
  const m = ((Math.floor(min) % 60) + 60) % 60, h = ((Math.floor(min / 60) % 24) + 24) % 24;
  const n = m || h;
  const suf = n === 0 ? 'da' : n % 10 ? UNIT_SUF[n % 10] : TENS_SUF[Math.floor(n / 10) % 10] || 'de';
  return `${clock(min)}'${suf}`;
}

export function init(t) {
  db.config = t.config;
  RACKS.forEach((r) => {
    for (let b = 1; b <= BAYS; b++) for (let l = 1; l <= LEVELS; l++) {
      const id = `${r}-${String(b).padStart(2, '0')}-${l}`;
      db.cells[id] = { id, rack: r, bay: b, level: l, material: null, qty: 0, cap: 0 };
    }
  });
  t.tedarikci.forEach((r) => {
    db.suppliers[r.tedarikci] = {
      name: r.tedarikci,
      promisedDays: num(r.soz_verilen_teslim_gun) || num(r.teslim_suresi_saat) / 24 || 3,
      priceDelta: num(r.fiyat_farki_yuzde),
    };
  });
  (db.config.departmanlar || [
    { kod: 'satis', ad: 'Satış' }, { kod: 'uretim', ad: 'Üretim & Planlama' }, { kod: 'satinalma', ad: 'Satın alma' }, { kod: 'bakim', ad: 'Bakım' },
    { kod: 'depo', ad: 'Depo' }, { kod: 'sevkiyat', ad: 'Sevkiyat' }, { kod: 'yonetim', ad: 'Yönetim' },
  ]).forEach((d) => (db.depts[d.kod] = { code: d.kod, name: d.ad, owner: d.sorumlu || d.ad, icon: d.ikon || '•' }));
  // Çalışanlar: fabrika.json (yönetici, patron, personel) + makine operatörleri (makine.csv)
  db.people = (db.config.calisanlar || []).map((c, i) => ({ id: `p${i + 1}`, name: c.ad, role: c.rol || 'personel', dept: c.departman || 'uretim', title: c.unvan || '', machine: null }));
  t.musteri.forEach((r) => (db.customers[r.musteri] = { name: r.musteri, priority: r.oncelik || 'B', rep: r.satis_temsilcisi || '' }));
  t.ariza_gecmisi.forEach((r) => db.faultHistory.push({ machine: r.makine_kodu, at: parseDate(r.baslangic), dur: num(r.sure_dk), reason: r.neden }));
  // Makine sensörü (isteğe bağlı): eşikler + son saatlerin okumaları
  (t.sensor_esik || []).forEach((r) => {
    if (!r.makine_kodu) return issue('warn', 'sensor_esik', r._row, 'Makine kodu boş, satır atlandı');
    db.sensorLimit[r.makine_kodu] = {
      vibBase: num(r.titresim_baz), vibWarn: num(r.titresim_uyari), vibAlarm: num(r.titresim_alarm),
      tempBase: num(r.sicaklik_baz), tempWarn: num(r.sicaklik_uyari), tempAlarm: num(r.sicaklik_alarm),
      ampBase: num(r.akim_baz), ampWarn: num(r.akim_uyari), ampAlarm: num(r.akim_alarm),
    };
  });
  (t.sensor || []).forEach((r) => {
    const at = parseDate(r.zaman);
    if (!r.makine_kodu) return issue('warn', 'sensor', r._row, 'Makine kodu boş, satır atlandı');
    if (!db.sensorLimit[r.makine_kodu]) return issue('warn', 'sensor', r._row, `${r.makine_kodu}: eşik kaydı yok, okuma atlandı`);
    if (!Number.isFinite(at)) return issue('warn', 'sensor', r._row, `${r.makine_kodu}: zaman okunamadı ("${r.zaman}")`);
    (db.sensorHist[r.makine_kodu] ||= []).push({ at, vib: num(r.titresim_mm_s), temp: num(r.sicaklik_c), amp: num(r.akim_a) });
  });
  Object.keys(db.sensorHist).forEach((id) => {
    db.sensorHist[id].sort((a, b) => a.at - b.at);
    db.sensorNow[id] = { ...db.sensorHist[id].at(-1) };
  });
  t.satinalma_gecmisi.forEach((r) => {
    const ordered = parseDate(r.siparis_tarihi), delivered = parseDate(r.teslim_tarihi);
    db.poHistory.push({ id: r.siparis_no, code: r.stok_kodu, supplier: r.tedarikci, ordered, delivered, days: (delivered - ordered) / 1440, qty: num(r.miktar) });
  });
  t.stok.forEach((r) => {
    const m = (db.materials[r.stok_kodu] ||= {
      code: r.stok_kodu, name: r.stok_adi, unit: r.birim, cat: r.kategori, cap: num(r.palet_kapasitesi),
      min: num(r.min_stok), price: num(r.birim_fiyat), idleDays: num(r.son_hareket_gun), supplier: r.tedarikci, cellIds: [],
    });
    const c = db.cells[r.lokasyon];
    if (!r.stok_kodu) return issue('warn', 'stok', r._row, 'Stok kodu boş, satır atlandı');
    if (!c) return issue('warn', 'stok', r._row, `${r.stok_kodu}: depoda "${r.lokasyon}" diye bir raf gözü yok; ${r.miktar} ${r.birim} stok rafa yerleşmedi`);
    let q = num(r.miktar);
    if (q < 0) { issue('warn', 'stok', r._row, `${r.stok_kodu}: negatif stok (${r.miktar}) 0 kabul edildi`); q = 0; }
    Object.assign(c, { material: m.code, qty: q, cap: m.cap });
    m.cellIds.push(c.id);
  });
  t.urun.forEach((r) => {
    db.products[r.urun_kodu] = { code: r.urun_kodu, name: r.urun_adi, price: num(r.satis_fiyati), cost: num(r.birim_maliyet), demand: num(r.aylik_talep), route: [], bom: [] };
  });
  t.rota.sort((a, b) => num(a.sira) - num(b.sira)).forEach((r) => db.products[r.urun_kodu]?.route.push({ station: r.istasyon, time: num(r.sure_dk) }));
  t.recete.forEach((r) => db.products[r.urun_kodu]?.bom.push({ code: r.stok_kodu, qty: num(r.miktar), station: r.istasyon }));
  Object.values(db.products).forEach((p) => (p.rate = productRate(p.code)));
  t.is_emri.forEach((r) => {
    if (db.workOrders[r.is_emri_no]) return issue('warn', 'is_emri', r._row, `${r.is_emri_no} iki kez geçiyor; ilki kullanıldı`);
    db.workOrders[r.is_emri_no] = {
      id: r.is_emri_no, customer: r.musteri, product: r.urun_kodu, qty: num(r.miktar), done: num(r.tamamlanan),
      unit: 0, due: parseDate(r.termin), order: num(r.sira), penalty: num(r.gecikme_cezasi_yuzde_gun) || 1, informed: false, _row: r._row, _raw: r.termin,
    };
  });
  db.producedToday = 0; // bu vardiyada çıkan: simülasyon ilerledikçe sayılır (uydurma başlangıç değeri yok)
  const maint = Object.fromEntries(t.bakim.map((r) => [r.makine_kodu, { last: parseDate(r.son_bakim), period: num(r.periyot_gun), dur: num(r.bakim_suresi_dk), part: r.yedek_parca, qty: num(r.adet) || 1 }]));
  t.makine.forEach((r, i) => {
    db.machines[r.makine_kodu] = {
      id: r.makine_kodu, name: r.makine_adi, type: r.tip, model: r.model || r.marka_model || null, operator: r.operator, power: num(r.guc_kw), index: i,
      status: 'running', stopReason: null, waitingFor: null, waitingSpare: null, maintenanceLeft: 0, maintKind: null, plannedMaint: false,
      maint: maint[r.makine_kodu] || null,
      produced: 20 + Math.floor(rnd() * 25), runMin: 140, downMin: 0, downs: {},
    };
  });
  validate();
  Object.values(db.machines).forEach((m) => {
    if (!m.operator) return;
    let p = db.people.find((x) => x.name === m.operator);
    if (!p) db.people.push(p = { id: `op-${m.id}`, name: m.operator, role: 'personel', dept: 'uretim', title: 'Operatör', machine: m.id });
    else p.machine = m.id;
  });
  if (!db.people.some((p) => p.role === 'patron')) db.people.unshift({ id: 'p0', name: db.depts.yonetim?.owner || 'Fabrika Müdürü', role: 'patron', dept: 'yonetim', title: 'Genel Müdür', machine: null });
  Object.values(db.depts).forEach((d) => { if (d.code !== 'yonetim' && !db.people.some((p) => p.role === 'yonetici' && p.dept === d.code)) db.people.push({ id: `m-${d.code}`, name: d.owner, role: 'yonetici', dept: d.code, title: `${d.name} sorumlusu`, machine: null }); });
  // Sonradan eklenen çalışanlar (bu tarayıcı oturumunda)
  try { JSON.parse(sessionStorage.getItem(`erp:${template}:people`) || '[]').forEach((p) => { if (!db.people.some((x) => x.id === p.id)) db.people.push(p); if (p.machine && db.machines[p.machine]) { db.people.forEach((x) => { if (x !== p && x.machine === p.machine) x.machine = null; }); db.machines[p.machine].operator = p.name; } }); } catch { /* bozuk kayıt yok sayılır */ }
  db.shiftStart = db.minute;
  const b = db.config.baslangic_bosta;
  if (b && db.machines[b.makine]) Object.assign(db.machines[b.makine], { status: 'idle', stopReason: b.neden });

  db.line.product = db.workOrders[db.sequence[0]]?.product;
  for (let d = 1; d <= 3; d++) createShipment(d, d === 1 ? 0.65 : d === 2 ? 0.2 : 1, d === 3 ? 'ready' : 'loading');
  log('info', 'Sistem', `${db.config.ad}: ERP verisi yüklendi (${dataSource.files.length} dosya).`);
}

// Ürünler, makineler ve iş emirleri arasındaki ilişkiyi denetler; bozuk satırı atlar, uyarı yazar.
function validate() {
  Object.values(db.products).forEach((p) => {
    const bad = p.route.filter((r) => !db.machines[r.station]);
    bad.forEach((r) => issue('warn', 'rota', null, `${p.code} rotasında makine listesinde olmayan istasyon "${r.station}" atlandı`));
    p.route.filter((r) => db.machines[r.station] && !(r.time > 0)).forEach((r) => issue('warn', 'rota', null, `${p.code} rotasında ${r.station} süresi 0 ya da okunamadı; istasyon atlandı`));
    p.route = p.route.filter((r) => db.machines[r.station] && r.time > 0);
    p.bom.filter((b) => !db.materials[b.code]).forEach((b) => issue('warn', 'recete', null, `${p.code} reçetesindeki ${b.code} stok listesinde yok`));
    p.bom = p.bom.filter((b) => db.materials[b.code]);
    if (!p.route.length) issue('error', 'rota', null, `${p.code} (${p.name}) için geçerli rota yok; bu ürünün iş emirleri planlanamaz`);
    p.rate = p.route.length ? productRate(p.code) : 0;
  });
  Object.values(db.workOrders).forEach((w) => {
    const why = !db.products[w.product] ? `ürün listesinde olmayan "${w.product}" ürününü istiyor`
      : !db.products[w.product].route.length ? `${w.product} ürününün rotası yok`
      : !Number.isFinite(w.due) ? `termin okunamadı ("${w._raw}"; beklenen 19.12.2026 18:00)`
      : !(w.qty > 0) ? 'miktar 0 ya da okunamadı' : null;
    if (why) { issue('error', 'is_emri', w._row, `${w.id} atlandı: ${why}`); delete db.workOrders[w.id]; return; }
    if (w.done > w.qty) { issue('warn', 'is_emri', w._row, `${w.id}: tamamlanan (${w.done}) miktardan (${w.qty}) fazla; ${w.qty} kabul edildi`); w.done = w.qty; }
  });
  db.sequence = Object.values(db.workOrders).sort((a, b) => a.order - b.order).map((w) => w.id);
  if (!Object.keys(db.machines).length) issue('error', 'makine', null, 'Makine listesi boş: üretim hattı çizilemez');
  if (!db.sequence.length) issue('error', 'is_emri', null, 'Planlanabilir iş emri yok');
  Object.keys(db.sensorLimit).forEach((id) => {
    if (!db.machines[id]) issue('warn', 'sensor_esik', null, `Makine listesinde olmayan "${id}" eşiği yok sayıldı`);
  });
  Object.keys(db.sensorHist).forEach((id) => {
    if (!db.machines[id]) {
      issue('warn', 'sensor', null, `Makine listesinde olmayan "${id}" okumaları yok sayıldı`);
      delete db.sensorHist[id];
      delete db.sensorNow[id];
    }
  });
}

// Sevkiyat: tamamlanmış adedi olan gerçek iş emirlerinden (müşteri ve ürün uydurulmaz)
function createShipment(dock, progress = 0, status = 'loading') {
  const used = Object.values(db.shipments);
  const plates = ['34 KLM 482', '41 TR 2210', '16 AFB 907', '06 ZRT 114', '35 YNC 63', '59 BD 7751'];
  const free = Object.values(db.workOrders).filter((w) => !used.some((x) => x.wo === w.id));
  const w = free.find((x) => x.done > 0) ?? free[0];
  if (!w) return;
  const per = db.config.palet_basina_adet ?? Math.max(1, Math.round(w.qty / 8));
  db.shipments[dock] = {
    id: `SVK-${8800 + Math.floor(rnd() * 199)}`, dock, wo: w.id,
    customer: w.customer, plate: pick(plates.filter((p) => !used.some((x) => x.plate === p))),
    product: db.products[w.product]?.name ?? w.product, qty: Math.max(1, Math.ceil(Math.max(w.done, 1) / per)), progress, status,
  };
}

export function log(level, source, text) {
  const entry = { time: clock(), at: db.minute, level, source, text };
  db.log.unshift(entry);
  db.log.length = Math.min(db.log.length, 60);
  emit('log', entry);
}

// ── Yardımcılar ──────────────────────────────────────────────
export function materialTotal(code) {
  const m = db.materials[code];
  return m ? m.cellIds.reduce((s, id) => s + db.cells[id].qty, 0) : 0;
}
// Rota: ürün saatte kaç adet çıkar? En yavaş istasyon (darboğaz) belirler.
// ovr: { istasyon: süre çarpanı } – yatırım senaryoları için
export function productRate(code, ovr = {}) {
  const p = db.products[code];
  if (!p?.route.length) return 0;
  return 60 / Math.max(...p.route.map((r) => r.time * (ovr[r.station] ?? 1)));
}
export function bottleneck(code, ovr = {}) {
  const p = db.products[code];
  if (!p?.route.length) return Object.keys(db.machines)[0];
  return p.route.reduce((a, r) => (r.time * (ovr[r.station] ?? 1) > a.time * (ovr[a.station] ?? 1) ? r : a)).station;
}
export const currentWO = () => db.sequence.map((id) => db.workOrders[id]).find((w) => w.done < w.qty);
export const routeOf = (product) => (db.products[product]?.route ?? []).map((r) => r.station);
export const inCurrentRoute = (id) => { const w = currentWO(); return w ? routeOf(w.product).includes(id) : false; };
export const lineRunning = () => {
  const w = currentWO();
  return !!w && db.line.setupLeft === 0 && routeOf(w.product).every((id) => db.machines[id]?.status === 'running');
};
export function lineStopReason() {
  if (db.line.setupLeft > 0) return 'Ayar / ürün değişimi';
  const w = currentWO();
  if (!w) return null;
  const m = routeOf(w.product).map((id) => db.machines[id]).find((x) => x && x.status !== 'running');
  if (!m) return null;
  if (m.status === 'fault') return m.waitingSpare ? 'Yedek parça bekleme' : 'Arıza';
  if (m.status === 'maintenance') return 'Bakım';
  return m.waitingFor ? 'Malzeme bekleme' : 'Makine başlatılmadı';
}
// ── Tedarikçi teslim performansı (satın alma geçmişinden) ─────
// Bir malzemeyi bir tedarikçiden sipariş edince gerçekte kaç günde geliyor?
export function leadStats(code, supplier) {
  supplier ??= db.materials[code]?.supplier;
  const sup = db.suppliers[supplier] || { name: supplier, promisedDays: 3, priceDelta: 0 };
  let h = db.poHistory.filter((x) => x.code === code && x.supplier === supplier);
  let scope = 'malzeme';
  if (h.length < 2) { h = db.poHistory.filter((x) => x.supplier === supplier); scope = 'tedarikçi'; } // bu malzeme için az kayıt varsa tedarikçinin genel ortalaması
  if (!h.length) return { supplier, sup, n: 0, avg: sup.promisedDays, sd: 0, p80: sup.promisedDays * 1.2, min: sup.promisedDays, max: sup.promisedDays, onTime: null, promised: sup.promisedDays, priceDelta: sup.priceDelta, scope: 'söz', last: [] };
  const days = h.map((x) => x.days).sort((a, b) => a - b);
  const avg = days.reduce((a, b) => a + b, 0) / days.length;
  const sd = Math.sqrt(days.reduce((a, b) => a + (b - avg) ** 2, 0) / days.length);
  return {
    supplier, sup, n: h.length, avg, sd, p80: days[Math.min(days.length - 1, Math.floor(days.length * 0.8))], min: days[0], max: days.at(-1),
    onTime: Math.round((h.filter((x) => x.days <= sup.promisedDays + 0.01).length / h.length) * 100), promised: sup.promisedDays,
    priceDelta: sup.priceDelta, scope, last: [...h].sort((a, b) => b.ordered - a.ordered).slice(0, 5),
  };
}
// Bu malzemeyi daha önce kimlerden aldık? (ana tedarikçi + alternatifler)
export function suppliersFor(code) {
  const names = new Set([db.materials[code]?.supplier, ...db.poHistory.filter((x) => x.code === code).map((x) => x.supplier)]);
  return [...names].filter((n) => n && n !== '-').map((n) => leadStats(code, n));
}
let msgSeq = 0;
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

export const spareOk = (m) => !!m.maint && materialTotal(m.maint.part) >= m.maint.qty;
export const maintDue = (m) => (m.maint ? m.maint.last + m.maint.period * 1440 : Infinity);

function takeFromStock(code, amount) {
  const m = db.materials[code];
  if (!m) return;
  let left = amount;
  for (const c of m.cellIds.map((id) => db.cells[id]).filter((c) => c.qty > 0).sort((a, b) => a.qty - b.qty)) {
    const take = Math.min(c.qty, left);
    c.qty = +(c.qty - take).toFixed(2);
    left -= take;
    emit('cell', c);
    if (left <= 0) break;
  }
  m.idleDays = 0;
}
function addStock(code, amount) {
  const m = db.materials[code];
  let left = amount;
  for (const c of m.cellIds.map((id) => db.cells[id]).sort((a, b) => a.qty - b.qty)) {
    const put = Math.min(c.cap - c.qty, left);
    c.qty += put;
    left -= put;
    emit('cell', c);
    if (left <= 0) break;
  }
  const empty = Object.values(db.cells).filter((c) => !c.material).sort((a, b) => b.bay - a.bay || a.level - b.level);
  while (left > 0 && empty.length) {
    const c = empty.shift();
    const put = Math.min(m.cap, left);
    Object.assign(c, { material: code, qty: put, cap: m.cap });
    m.cellIds.push(c.id);
    left -= put;
    emit('cell', c);
  }
  return amount - left;
}

// ── Makine sensörü ───────────────────────────────────────────
// Son 6 saatin eğiliminden "bu gidişle kaç saatte alarm" tahmini
export function sensorHealth(id) {
  const lim = db.sensorLimit[id];
  const now = db.sensorNow[id];
  const hist = db.sensorHist[id] || [];
  if (!lim || !now) return null;
  const recent = hist.filter((x) => x.at >= db.minute - 6 * 60);
  const first = recent[0] || hist[0] || now;
  const hours = Math.max(0.5, (now.at - first.at) / 60);
  const vibSlope = (now.vib - first.vib) / hours;
  const tempSlope = (now.temp - first.temp) / hours;
  const metrics = [
    { key: 'titreşim', value: now.vib, warn: lim.vibWarn, alarm: lim.vibAlarm, slope: vibSlope, unit: 'mm/s', base: lim.vibBase },
    { key: 'sıcaklık', value: now.temp, warn: lim.tempWarn, alarm: lim.tempAlarm, slope: tempSlope, unit: '°C', base: lim.tempBase },
    { key: 'akım', value: now.amp, warn: lim.ampWarn, alarm: lim.ampAlarm, slope: 0, unit: 'A', base: lim.ampBase },
  ];
  const crossed = metrics.filter((x) => x.value >= x.warn);
  const worst = (crossed.length ? crossed : metrics).sort((a, b) => (b.value / b.warn) - (a.value / a.warn) || b.slope - a.slope)[0];
  const level = worst.value >= worst.alarm ? 'alarm' : worst.value >= worst.warn || (worst.slope > 0.15 && worst.value >= worst.base * 1.35) ? 'warn' : worst.value >= worst.base * 1.2 ? 'watch' : 'ok';
  const hoursToAlarm = worst.slope > 0.05 ? Math.max(0, (worst.alarm - worst.value) / worst.slope) : null;
  return { id, now, lim, hist, recent, worst, level, hoursToAlarm, vibSlope, tempSlope };
}
export function resetSensors(id) {
  const lim = db.sensorLimit[id];
  if (!lim) return;
  const row = { at: db.minute, vib: lim.vibBase, temp: lim.tempBase, amp: lim.ampBase };
  db.sensorNow[id] = row;
  (db.sensorHist[id] ||= []).push(row);
}
// Sensör gürültüsü ayrı tohumla: diğer demo olaylarının sırası değişmez
let sseed = 7331;
const srnd = () => { sseed = (sseed * 16807) % 2147483647; return sseed / 2147483647; };
function tickSensors() {
  Object.values(db.machines).forEach((m) => {
    const lim = db.sensorLimit[m.id];
    const cur = db.sensorNow[m.id];
    if (!lim || !cur || m.status === 'maintenance') return;
    const h = sensorHealth(m.id);
    const rising = h && (h.level === 'warn' || h.level === 'alarm' || h.vibSlope > 0.12);
    const drift = m.status === 'running' ? 1 : 0.25;
    const next = {
      at: db.minute,
      vib: Math.max(0.2, cur.vib + (rising ? 0.012 : (lim.vibBase - cur.vib) * 0.02) * drift + (srnd() - 0.5) * 0.03),
      temp: Math.max(15, cur.temp + (rising ? 0.04 : (lim.tempBase - cur.temp) * 0.02) * drift + (srnd() - 0.5) * 0.08),
      amp: Math.max(0.4, cur.amp + (rising ? 0.008 : (lim.ampBase - cur.amp) * 0.02) * drift + (srnd() - 0.5) * 0.04),
    };
    db.sensorNow[m.id] = next;
    if (db.minute % 15 === 0) db.sensorHist[m.id].push({ ...next });
    // Alarm eşiği aşıldıysa ve önleyici bakım başlamadıysa makine durur
    const after = sensorHealth(m.id);
    if (after?.level === 'alarm' && m.status === 'running' && (m.prevAt == null || m.prevAt > db.minute)) {
      Object.assign(m, { status: 'fault', stopReason: `${after.worst.key} alarm eşiğini aştı`, faultAt: db.minute, repairAt: null });
      log('error', m.name, `Sensör alarmı: ${after.worst.key} ${after.worst.value.toFixed(1)} ${after.worst.unit}`);
      emit('alert', { level: 'error', title: `${m.name} durdu`, text: `Sensör alarmı: ${after.worst.key} eşiği aşıldı.`, machine: m.id });
      emit('machine', m);
    }
  });
}

function startMaintenance(m, minutes, kind) {
  if (m.maint && materialTotal(m.maint.part) >= m.maint.qty) takeFromStock(m.maint.part, m.maint.qty);
  Object.assign(m, { status: 'maintenance', maintenanceLeft: minutes, maintKind: kind, waitingSpare: null, plannedMaint: false });
  emit('machine', m);
}

// ── Eylemler (ERP'ye yazılan işlemler) ───────────────────────
export const actions = {
  start(id) {
    const m = db.machines[id];
    Object.assign(m, { status: 'running', stopReason: null });
    log('info', m.name, 'Makine başlatıldı.');
    emit('machine', m);
  },
  report(id, reason) {
    const m = db.machines[id];
    Object.assign(m, { status: 'fault', stopReason: reason, faultAt: db.minute, repairAt: null });
    log('error', m.name, `Operatör bildirdi: ${reason}`);
    emit('alert', { level: 'error', title: `${m.name} durdu`, text: `Operatör bildirimi: ${reason}`, machine: m.id });
    emit('machine', m);
  },
  // Arıza: yedek parça depodaysa bakım hemen başlar, yoksa parça siparişi gerekir
  // Sensör uyarısı: bakım şefi önleyici bakımı bir zamana planlar (merkezden makine durdurulmaz).
  // Parça depoda yoksa önce parça siparişi açılır; bakım parça gelince yapılır.
  planPreventive(id, at = db.minute, by = null) {
    const m = db.machines[id];
    if (!m || m.status === 'maintenance') return;
    m.prevAt = Math.max(db.minute, at);
    m.prevBy = by;
    if (m.maint && !spareOk(m) && !db.purchaseOrders.some((p) => p.code === m.maint.part && p.status !== 'Teslim alındı')) actions.order(m.maint.part, Math.max(2, m.maint.qty * 2), 'ahead');
    log('info', m.name, `${by ?? 'Bakım'} önleyici bakımı ${clock(m.prevAt)} için planladı.`);
    emit('machine', m);
  },
  resolveFault(id) {
    const m = db.machines[id];
    m.repairAt ??= db.minute; // bilgi akışı: bakımın harekete geçtiği an
    if (!spareOk(m)) return actions.orderSpare(id);
    log('info', m.name, `Bakım ekibi müdahale ediyor, ${db.materials[m.maint.part].name} depodan alındı.`);
    startMaintenance(m, 30, 'repair');
  },
  orderSpare(id) {
    const m = db.machines[id];
    const part = db.materials[m.maint.part];
    actions.order(part.code, Math.max(m.maint.qty * 2, 2));
    m.waitingSpare = part.code;
    m.stopReason = `${m.stopReason} · yedek parça bekleniyor`;
    emit('machine', m);
  },
  // Periyodik bakımı bir sonraki ürün değişim ayarına denk getir (ek duruş olmaz)
  planMaintAtSetup(id) {
    const m = db.machines[id];
    m.plannedMaint = true;
    db.stats.maint++;
    log('info', m.name, 'Periyodik bakım bir sonraki ürün değişim ayarına planlandı.');
  },
  maintainNow(id) {
    const m = db.machines[id];
    log('info', m.name, 'Periyodik bakım başlatıldı.');
    startMaintenance(m, m.maint?.dur ?? 30, 'periodic');
  },
  order(code, qty, reason, supplier) {
    const m = db.materials[code];
    supplier ||= m.supplier;
    const st = leadStats(code, supplier);
    // Planlama ortalamayı bekler; gerçek teslimat geçmişteki dağılıma göre biraz erken/geç olabilir
    const actualDays = Math.max(0.03, st.avg + gauss() * (st.sd || st.avg * 0.1));
    const eta = Math.max(5, Math.round(actualDays * 1440));
    const po = { id: `SAS-${5101 + db.purchaseOrders.length}`, code, qty, status: 'Yolda', eta, supplier, orderedAt: db.minute, expected: db.minute + Math.round(st.avg * 1440) };
    db.purchaseOrders.push(po);
    if (reason === 'stop') db.claims.push({ kind: 'stop', ref: code, po: po.id, label: `${m.name} siparişi (${po.id})`, at: db.minute, done: false });
    if (reason === 'ahead') db.stats.ahead = (db.stats.ahead || 0) + 1;
    log('info', 'Satın alma', `${po.id}: ${supplier} firmasına ${qty} ${m.unit} ${m.name}. Bu tedarikçi geçmişte ortalama ${st.avg < 1 ? `${(st.avg * 24).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} saatte` : `${st.avg.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} günde`} getirdi, beklenen varış ${clock(po.expected)}.`);
    emit('purchase', po);
    return po;
  },
  expedite(poId) {
    const po = db.purchaseOrders.find((p) => p.id === poId);
    po.eta = Math.max(5, Math.round(po.eta * 0.5));
    po.expected = db.minute + Math.round((po.expected - db.minute) * 0.5);
    po.expedited = true;
    log('info', 'Satın alma', `${po.id} için acil teslim istendi (${clock(db.minute + po.eta)}).`);
  },
  receive(poId) {
    const po = db.purchaseOrders.find((p) => p.id === poId);
    if (!po || po.status === 'Teslim alındı') return;
    po.status = 'Teslim alındı';
    const m = db.materials[po.code];
    const put = addStock(po.code, po.qty);
    // Gerçekleşen teslim süresi geçmişe eklenir → tedarikçi ortalaması öğrenir
    const before = leadStats(po.code, po.supplier);
    const delivered = po.arrivedAt ?? db.minute;
    const days = (delivered - po.orderedAt) / 1440;
    db.poHistory.push({ id: po.id, code: po.code, supplier: po.supplier, ordered: po.orderedAt, delivered, days, qty: po.qty, live: true });
    const after = leadStats(po.code, po.supplier);
    const f1 = (v) => (v < 1 ? `${(v * 24).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} saat` : `${v.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} gün`);
    log('success', 'Mal Kabul', `${po.id} teslim alındı (${f1(days)}), ${put} ${m.unit} ${m.name} rafa yerleşti. ${po.supplier} ortalaması: ${f1(before.avg)} → ${f1(after.avg)}.`);
    emit('alert', { level: 'success', title: 'Malzeme geldi', text: `${m.name} +${put} ${m.unit}. ${po.supplier} bu sefer ${f1(days)} sürdü; ortalama ${f1(before.avg)} → ${f1(after.avg)} olarak güncellendi.` });
    Object.values(db.machines).forEach((mc) => {
      if (mc.waitingFor === po.code) {
        Object.assign(mc, { status: 'running', stopReason: null, waitingFor: null });
        log('success', mc.name, 'Malzeme geldi, üretim devam ediyor.');
        emit('machine', mc);
      }
      if (mc.waitingSpare === po.code) {
        log('success', mc.name, 'Yedek parça geldi, onarım başladı.');
        startMaintenance(mc, 30, 'repair');
      }
    });
  },
  // ── Departmanlar arası iletişim ──
  notify(from, to, title, text, ref, level = 'info') {
    const ids = [];
    [].concat(to).forEach((dept) => {
      if (ref && db.messages.some((x) => x.ref === ref && x.to === dept)) return; // aynı uyarı aynı departmana bir kez gider
      const msg = { id: ++msgSeq, at: db.minute, from, to: dept, title, text, ref, level, ack: false, escalated: false };
      db.messages.unshift(msg);
      ids.push(msg.id);
    });
    if (ids.length) {
      log('info', 'İletişim', `${db.depts[from]?.name ?? 'Sistem'} → ${[].concat(to).map((d) => db.depts[d]?.name).join(', ')}: ${title}`);
      emit('message', ids);
    }
    return ids;
  },
  ack(id) {
    const m = db.messages.find((x) => x.id === id);
    if (!m || m.ack) return;
    m.ack = true;
    m.ackAt = db.minute;
    log('success', db.depts[m.to]?.name ?? 'Departman', `"${m.title}" uyarısını üstlendi (${db.minute - m.at} dk sonra).`);
    emit('message', [id]);
  },
  // Satış: yeni sipariş ERP'ye girilir (taahhüt kontrolünden sonra)
  addOrder({ customer, product, qty, due, position }) {
    const n = Math.max(...Object.keys(db.workOrders).map((k) => Number(k.replace(/\D/g, '').slice(0, 5)) || 0)) + 1;
    const id = `IE-${n}`;
    const prio = db.customers[customer]?.priority;
    db.workOrders[id] = { id, customer, product, qty, done: 0, unit: 0, due, order: 99, penalty: prio === 'A' ? 2 : 1, informed: false, source: 'satis', createdAt: db.minute };
    if (position == null || position >= db.sequence.length) db.sequence.push(id);
    else db.sequence.splice(position, 0, id);
    db.customers[customer] ||= { name: customer, priority: 'B', rep: db.depts.satis?.owner };
    log('success', 'Satış', `${id}: ${customer} için ${qty} ${db.products[product].name} siparişi onaylandı, termin ${clock(due)}.`);
    return id;
  },
  // Kısmi teslim: siparişi şimdi yetişen + sonra gelecek iki parçaya böl
  splitOrder(woId, firstQty, secondDue) {
    const w = db.workOrders[woId];
    const first = Math.max(Math.ceil(w.done), Math.floor(firstQty));
    const rest = w.qty - first;
    if (rest <= 0) return null;
    w.qty = first;
    w.split = true;
    const id = `${woId}-B`;
    db.workOrders[id] = { ...w, id, qty: rest, done: 0, unit: 0, due: secondDue, informed: true, split: true };
    db.sequence.splice(db.sequence.indexOf(woId) + 1, 0, id);
    log('success', 'Satış', `${w.customer} kısmi teslimi kabul etti: ${first} adet ${clock(w.due)}, kalan ${rest} adet ${clock(secondDue)}.`);
    return id;
  },
  resequence(newSeq, savedMin, woId) {
    const before = db.sequence;
    db.sequence = newSeq;
    db.stats.savedMin += savedMin;
    // Öne alınan sipariş: yeni sırada indeksi en çok azalan
    woId ??= newSeq.reduce((best, id, i) => (before.indexOf(id) - i > (before.indexOf(best) - newSeq.indexOf(best)) ? id : best), newSeq[0]);
    const w = db.workOrders[woId];
    if (w && !db.claims.some((c) => c.kind === 'delay' && c.ref === woId && !c.done)) db.claims.push({ kind: 'delay', ref: woId, label: `${w.customer} siparişi`, at: db.minute, done: false });
    log('success', 'Planlama', `Üretim sırası güncellendi: ${newSeq.filter((id) => db.workOrders[id].done < db.workOrders[id].qty).join(' → ')}`);
  },
  informCustomer(woId, newDue) {
    const w = db.workOrders[woId];
    w.due = newDue;
    w.informed = true;
    log('info', 'Satış', `${w.customer} bilgilendirildi, yeni termin ${clock(newDue)}.`);
  },
  swapCells(a, b, meters) {
    const A = db.cells[a], B = db.cells[b];
    const fix = (c) => {
      if (!c.material) return;
      const m = db.materials[c.material];
      m.cellIds = m.cellIds.filter((id) => id !== a && id !== b);
      m.cellIds.push(c.id);
    };
    const [ma, qa, ka] = [A.material, A.qty, A.cap];
    Object.assign(A, { material: B.material, qty: B.qty, cap: B.cap });
    Object.assign(B, { material: ma, qty: qa, cap: ka });
    fix(A); fix(B);
    db.stats.layoutM += meters;
    log('success', 'Depo', `Taşıma emri: ${a} ↔ ${b}. Forklift yolu günde ~${Math.round(meters)} m kısalır.`);
    emit('cell', A);
    emit('cell', B);
  },
  stockIn(cellId, amount) {
    const c = db.cells[cellId];
    const put = Math.min(amount, c.cap - c.qty);
    c.qty += put;
    log('info', 'Depo', `${c.id}: +${put} giriş.`);
    emit('cell', c);
  },
  stockOut(cellId, amount) {
    const c = db.cells[cellId];
    const take = Math.min(amount, c.qty);
    c.qty -= take;
    log('info', 'Depo', `${c.id}: −${take} çıkış.`);
    emit('cell', c);
  },
  dispatch(dock) {
    const s = db.shipments[dock];
    if (!s || s.status !== 'ready') return;
    s.status = 'departed';
    log('success', 'Sevkiyat', `${s.customer} sevkiyatı yola çıktı (${s.plate}), irsaliye kesildi.`);
    emit('shipment', s);
  },
};

export function shipmentLeft(dock) {
  db.shipments[dock].status = 'empty';
  emit('shipment', db.shipments[dock]);
  setTimeout(() => {
    createShipment(dock, 0, 'loading');
    log('info', 'Sevkiyat', `Rampa ${dock}: yeni araç yanaştı.`);
    emit('shipment-new', db.shipments[dock]);
    emit('shipment', db.shipments[dock]);
  }, 6000);
}

// ── Simülasyon: her saniye = 1 dakika ────────────────────────
// Arıza kodu: makine tipi + arıza nedeni (ERP bakım modülündeki kod tablosu gibi). Sensör alarmı S-, operatör/mekanik arıza E-
const TYPE_CODE = { laser: 'LZR', press: 'PRS', cnc: 'CNC', robot: 'ROB', paint: 'BYA', assembly: 'MNT', pack: 'PKT', tank: 'TNK', tunnel: 'TNL', carousel: 'DLM' };
export function faultCode(m) {
  if (!m || m.faultAt == null) return null;
  const r = (m.stopReason || '').split(' · ')[0];
  const pre = TYPE_CODE[m.type] || 'GEN';
  const i = (FAULTS[m.type] || []).indexOf(r);
  if (i >= 0) return `E-${pre}-${String(i + 1).padStart(2, '0')}`;
  if (/titreşim/.test(r)) return `S-${pre}-VIB`;
  if (/sıcaklık/.test(r)) return `S-${pre}-TMP`;
  if (/akım/.test(r)) return `S-${pre}-AMP`;
  return `E-${pre}-00`; // operatör bildirimi (nedeni sonra bakımda girilir)
}
const FAULTS = {
  laser: ['Nozul hasarı', 'Lens kirlendi'], press: ['Hidrolik kaçak', 'Conta patladı'], cnc: ['Kesici uç kırıldı'],
  robot: ['Torç çarpması', 'Tel besleme sıkıştı'], paint: ['Tabanca tıkandı'], assembly: ['Tornavida arızası'],
  pack: ['Streç film koptu'], tank: ['Mil keçesi kaçırıyor'], tunnel: ['Conta kaçağı'], carousel: ['Nozul tıkandı', 'Başlık aşındı'],
};

function tick(emitTick = true) {
  db.minute++;
  // Vardiya dışı: hat çalışmaz; yalnızca tedarikçi teslimatları ilerler
  if (!onShift(db.minute - 1) || !onShift()) {
    poTick();
    checkClaims();
    if (shift() && mod(db.minute) === shift().e) { log('info', 'Vardiya', `${shift().name} bitti (${clock()}). Hat durdu.`); emit('dayEnd'); }
    emit('minute');
    if (emitTick) emit('tick');
    return;
  }
  const ms = Object.values(db.machines);
  const running = lineRunning();

  ms.forEach((m) => {
    if (m.waitingFor) {
      const need = db.products[currentWO()?.product]?.bom.find((b) => b.code === m.waitingFor)?.qty ?? 1;
      if (materialTotal(m.waitingFor) >= need) {
        Object.assign(m, { status: 'running', stopReason: null, waitingFor: null });
        log('success', m.name, 'Malzeme hazır, üretim devam ediyor.');
      }
    }
    if (m.status === 'maintenance' && --m.maintenanceLeft <= 0) {
      if (m.maintKind === 'periodic' && m.maint) m.maint.last = db.minute;
      // Arıza süresi bakım kayıtlarına eklenir → makine güvenilirliği güncellenir
      if (m.maintKind === 'repair' && m.faultAt != null) {
        db.faultHistory.push({ machine: m.id, at: m.faultAt, dur: db.minute - m.faultAt, reason: (m.stopReason || 'Arıza').split(' · ')[0], live: true });
        m.faultAt = null;
      }
      const wasPrev = m.maintKind === 'preventive';
      Object.assign(m, { status: 'running', stopReason: null, maintKind: null });
      resetSensors(m.id);
      log('success', m.name, wasPrev ? 'Önleyici bakım bitti; sensör değerleri normale döndü, arıza önlendi.' : 'Bakım bitti, üretime döndü.');
      if (wasPrev) db.stats.prevented = (db.stats.prevented || 0) + 1;
    } else if (m.status === 'running' && m.prevAt != null && db.minute >= m.prevAt) {
      // Bakım şefinin planladığı önleyici bakım zamanı geldi (parça depodaysa)
      if (!m.maint || spareOk(m)) {
        m.prevAt = null;
        log('info', m.name, `Önleyici bakım başladı (${m.prevBy ?? 'Bakım'} planladı).`);
        startMaintenance(m, 20, 'preventive');
      }
    } else if (m.status === 'running' && running && inCurrentRoute(m.id) && rnd() < 0.00015) {
      Object.assign(m, { status: 'fault', stopReason: pick(FAULTS[m.type] || ['Arıza']), faultAt: db.minute, repairAt: null });
      const part = m.maint && db.materials[m.maint.part];
      log('error', m.name, `Operatör bildirdi: ${m.stopReason}`);
      emit('alert', { level: 'error', title: `${m.name} durdu`, text: `${m.stopReason}. ${part ? (spareOk(m) ? 'Yedek parça depoda var.' : 'Yedek parça depoda YOK!') : ''}`, machine: m.id });
    }
    // Kesintisiz çalışma başlangıcı (hover kutusunda "kaç saattir çalışıyor")
    if (m.status === 'running') m.runSince ??= db.minute - (m.downMin === 0 ? m.runMin : 0); else m.runSince = null;
    if (m.status === 'running') m.runMin++;
    else {
      m.downMin++;
      const r = m.status === 'fault' ? (m.waitingSpare ? 'Yedek parça bekleme' : 'Arıza') : m.status === 'maintenance' ? 'Bakım' : m.waitingFor ? 'Malzeme bekleme' : 'Başlatılmadı';
      m.downs[r] = (m.downs[r] || 0) + 1;
    }
    emit('machine', m);
  });
  tickSensors();

  const wo = currentWO();
  if (db.line.setupLeft > 0) {
    if (--db.line.setupLeft === 0) log('info', 'Üretim', `Ayar bitti, ${db.products[db.line.product].name} üretimi başladı.`);
  } else if (wo && lineRunning()) {
    const p = db.products[wo.product];
    if (wo.product !== db.line.product) {
      db.line.product = wo.product;
      db.line.setupLeft = setupMin();
      log('info', 'Üretim', `Ürün değişimi: ${p.name} için ${setupMin()} dk ayar.`);
      // Ayar sırasına planlanmış bakımlar şimdi yapılır
      ms.filter((m) => m.plannedMaint).forEach((m) => {
        log('success', m.name, `Periyodik bakım ayar süresinde yapılıyor (ek duruş: ${Math.max(0, m.maint.dur - setupMin())} dk).`);
        startMaintenance(m, m.maint.dur, 'periodic');
      });
    } else {
      if (wo.unit === 0) {
        const missing = p.bom.find((b) => materialTotal(b.code) < b.qty);
        if (missing) {
          const mc = db.machines[missing.station];
          const mat = db.materials[missing.code];
          Object.assign(mc, { status: 'idle', stopReason: `Malzeme yok: ${mat.name}`, waitingFor: mat.code });
          log('error', mc.name, `Malzeme bitti (${mat.name}), hat durdu.`);
          emit('alert', { level: 'error', title: 'Hat malzeme bekliyor', text: `${mat.name} bitti, ${mc.name} durdu.`, machine: mc.id });
          emit('machine', mc);
        } else {
          p.bom.forEach((b) => takeFromStock(b.code, b.qty));
        }
      }
      if (lineRunning()) {
        wo.unit += p.rate / 60;
        if (wo.unit >= 1) {
          wo.unit = 0;
          wo.done++;
          db.producedToday++;
          routeOf(wo.product).forEach((id) => db.machines[id] && db.machines[id].produced++);
          emit('unit', { wo, n: wo.done }); // ürün son istasyondan çıktı (izlenebilirlik kaydı)
          if (wo.done >= wo.qty) {
            log('success', 'Üretim', `${wo.id} (${wo.customer}) tamamlandı.`);
            emit('alert', { level: 'success', title: 'İş emri tamamlandı', text: `${wo.id} · ${wo.customer}` });
          }
        }
      }
    }
  }
  const reason = lineStopReason();
  if (reason) {
    db.line.stopMin++;
    db.line.stops[reason] = (db.line.stops[reason] || 0) + 1;
  } else db.line.runMin++;

  Object.values(db.shipments).forEach((s) => {
    if (s.status !== 'loading') return;
    s.progress = Math.min(1, s.progress + rand(0.004, 0.012));
    if (s.progress >= 1) {
      s.status = 'ready';
      log('info', 'Sevkiyat', `Rampa ${s.dock}: ${s.customer} yüklemesi bitti.`);
    }
    emit('shipment', s);
  });

  poTick();

  // Üstlenilmeyen uyarılar →
  escalate();
  checkClaims();
  emit('minute');
  if (emitTick) emit('tick');
}

function poTick() {
  db.purchaseOrders.forEach((po) => {
    // Mal kabul: araç geldikten ~15 dk sonra stok ERP'ye işlenir
    if (po.status === 'Boşaltılıyor' && db.minute - po.arrivedAt >= 15) actions.receive(po.id);
    if (po.status === 'Yolda' && --po.eta <= 0) {
      po.status = 'Boşaltılıyor';
      po.arrivedAt = db.minute; // teslim süresi aracın kapıya vardığı an ölçülür
      emit('purchase-arrived', po);
    }
  });
}

function escalate() {
  // Üstlenilmeyen uyarılar belirli süre sonra yönetime taşınır (iletişim kopukluğu alarmı)
  // Yalnızca aksiyon gerektirenler eskale olur: olay uyarıları (error) ve departmanlar arası devirler.
  // Bilgi amaçlı öngörüler eskale olmaz. Yönetime departman başına tek özet gider.
  const limit = db.config.yanitsiz_uyari_dk ?? 90;
  const newly = db.messages.filter((m) => !m.ack && !m.escalated && m.to !== 'yonetim' && !m.ref?.startsWith('req') && onShift() && db.minute - m.at >= limit && (m.level === 'error' || m.from !== 'sistem'));
  newly.forEach((m) => (m.escalated = true));
  const byDept = newly.reduce((a, m) => ((a[m.to] ||= []).push(m), a), {});
  Object.entries(byDept).forEach(([dept, ms]) => {
    const d = db.depts[dept];
    actions.notify('sistem', 'yonetim', `Yanıtsız uyarı: ${d?.name}`, `${ms.length} uyarı ${limit}+ dakikadır ${d?.name} tarafından üstlenilmedi: ${ms.map((m) => `"${m.title}"`).join(', ')}. Sorumlu: ${d?.owner}.`, `esc-${dept}-${db.minute}`, 'error');
  });
  // Sorumluya otomatik hatırlatma (15 dk)
  Object.entries(byDept).forEach(([dept, ms]) => log('warn', 'Hatırlatma', `${db.depts[dept]?.owner} (${db.depts[dept]?.name}): ${ms.length} uyarı ${limit} dk'dır bekliyor, hatırlatma gönderildi.`));
  if (newly.length) emit('alert', { level: 'warn', title: 'Hatırlatma gönderildi', text: `${Object.keys(byDept).map((k) => db.depts[k]?.name).join(', ')}: ${newly.length} uyarı ${limit} dakikadır üstlenilmedi; sorumlulara hatırlatıldı.` });
}

// Önlem sonuç takibi: "önlendi" yalnızca gerçekten önlendiyse yazılır
function checkClaims() {
  db.claims.filter((c) => !c.done).forEach((c) => {
    if (c.kind === 'delay') {
      const w = db.workOrders[c.ref];
      if (!w) return Object.assign(c, { done: true, ok: null });
      if (w.done >= w.qty) settle(c, db.minute <= w.due + 1, `${c.label} termininde bitti`, `${c.label} yine de ${Math.round((db.minute - w.due) / 6) / 10} saat geç bitti`);
      else if (db.minute > w.due) settle(c, false, '', `${c.label} termini geçti, henüz bitmedi`);
    } else if (c.kind === 'stop') {
      if (Object.values(db.machines).some((m) => m.waitingFor === c.ref)) c.waited = true;
      const po = db.purchaseOrders.find((p) => p.id === c.po);
      if (po?.status === 'Teslim alındı') settle(c, !c.waited, `${c.label} hat durmadan geldi`, `${c.label} geldi ama hat bu malzemeyi bekleyerek durdu`);
      else if (c.waited && db.minute - c.at > 24 * 60) settle(c, false, '', `${c.label} gelmeden hat durdu`);
    }
  });
}
function settle(c, ok, okText, failText) {
  Object.assign(c, { done: true, ok, endedAt: db.minute });
  if (ok) { db.stats[c.kind === 'delay' ? 'delays' : 'stops']++; log('success', 'Takip', `Önlem tuttu: ${okText}.`); }
  else { db.stats.failed++; log('warn', 'Takip', `Önlem yetmedi: ${failText}.`); emit('alert', { level: 'warn', title: 'Önlem yetmedi', text: `${failText}. Yeni öneriler Yapılacaklar listesinde.` }); }
}

let timer = null;
// Gece atlanır: tedarikçi teslimatları işlenir, ertesi vardiya başında günlük sayaçlar sıfırlanır
export function nextDay() {
  let guard = 0;
  while (!onShift() && guard++ < 2000) tick(false);
  db.producedToday = 0;
  db.shiftStart = db.minute;
  db.day++;
  Object.assign(db.line, { runMin: 0, stopMin: 0, stops: {} });
  Object.values(db.machines).forEach((m) => Object.assign(m, { runMin: 0, downMin: 0, downs: {}, produced: 0, runSince: m.status === 'running' ? db.minute : null }));
  log('info', 'Vardiya', `${shift()?.name ?? 'Vardiya'} başladı (${clock()}).`);
  emit('dayStart');
  emit('tick');
}
export let speed = 1; // her saniye kaç simülasyon dakikası
export function setSpeed(n) { speed = n; }
export function start() {
  timer ||= setInterval(() => { for (let i = 0; i < speed && timer; i++) tick(i === speed - 1 || !onShift()); }, 1000);
}
export function pause() { clearInterval(timer); timer = null; }
export const isRunning = () => !!timer;
