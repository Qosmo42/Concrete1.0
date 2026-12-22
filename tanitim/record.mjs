// Fabwina tanıtım videosu: uygulamayı gerçek zamanlı kullanan "yönetmen" betiği.
// Uygulama (npm run dev → http://localhost:5173) açık olmalı. Çıktı: out/frames/*.jpg + out/timeline.json
//   · Ekran, Chrome'un ekran yayını (CDP screencast) ile kare kare alınır; uygulamanın kendi animasyonları
//     (kamera uçuşları, paneller, etiketler) olduğu gibi kaydedilir.
//   · Görünür imleç sayfaya eklenir; gerçek fare olaylarıyla hareket eder (hover kutuları, tıklamalar çalışır).
//   · Ekranda yazı yok denecek kadar az: yalnızca kısa bölüm etiketi.
//   · Akıcılık: kayıt sırasında uygulamanın saati ve animasyonları SLOW kat yavaş akar (performance.now,
//     requestAnimationFrame, setTimeout/setInterval, CSS animasyonları); videoda SLOW kat hızlandırılır.
//     Böylece saniye başına kare sayısı SLOW katına çıkar (60 fps çıktı, takılma yok).
import { chromium } from 'playwright';
import fs from 'fs';
import os from 'os';
import path from 'path';

const URL = process.env.APP_URL || 'http://localhost:5173';
const W = 1536, H = 864, DPR = 1.25; // 1920×1080 çıktı, arayüz %25 büyük (videoda okunaklı)
const OUT = 'out';
// Kareler proje dışına yazılır (proje klasörüne yazılırsa Vite dosya izleyicisi işlemciyi meşgul eder)
const FRAMES = process.env.FRAMES || path.join(os.tmpdir(), 'fabwina-tanitim-kareler');
const SLOW = Number(process.env.SLOW || 2);
fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
fs.rmSync(`${OUT}/frames`, { recursive: true, force: true });

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
page.on('pageerror', (e) => console.log('Sayfa hatası:', e.message));
await page.addInitScript((R) => {
  sessionStorage.clear(); localStorage.removeItem('fabwina:todo');
  // Uygulama zamanı R kat yavaş (videoda geri hızlandırılır)
  const pn = performance.now.bind(performance), p0 = pn();
  performance.now = () => p0 + (pn() - p0) / R;
  const dn = Date.now, d0 = dn();
  Date.now = () => d0 + (dn() - d0) / R;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf(() => cb(performance.now()));
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window);
  window.setTimeout = (f, ms = 0, ...a) => st(f, ms * R, ...a);
  window.setInterval = (f, ms = 0, ...a) => si(f, ms * R, ...a);
}, SLOW);
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__booted === true);
const cdp0 = await page.context().newCDPSession(page);
await cdp0.send('Animation.enable');
await cdp0.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW }); // CSS geçiş ve animasyonları da yavaş

// ── Sahne katmanı: imleç, tıklama halkası, bölüm etiketi, giriş/kapanış ──
await page.addStyleTag({ content: `
  #vCursor { position: fixed; left: 0; top: 0; z-index: 99999; pointer-events: none; width: 26px; height: 26px; transform: translate(-100px, -100px); filter: drop-shadow(0 2px 4px rgba(0,0,0,.35)); }
  .vRipple { position: fixed; z-index: 99998; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; border: 3px solid #7b68ee; animation: vRip .55s ease-out forwards; }
  @keyframes vRip { from { transform: scale(.3); opacity: .9 } to { transform: scale(1.4); opacity: 0 } }
  #vCap { position: fixed; left: 50%; bottom: 74px; z-index: 99990; transform: translate(-50%, 12px); opacity: 0; transition: opacity .45s ease, transform .45s ease; pointer-events: none;
    font: 600 17px/1 Inter, system-ui, sans-serif; color: #fff; background: rgba(24,24,32,.82); padding: 11px 18px; border-radius: 999px; letter-spacing: .2px; display: flex; gap: 10px; align-items: center; }
  #vCap.on { opacity: 1; transform: translate(-50%, 0); }
  #vCap i { width: 8px; height: 8px; border-radius: 50%; background: #8f7dff; box-shadow: 0 0 10px #8f7dff; }
  #vOver { position: fixed; inset: 0; z-index: 100000; display: grid; place-items: center; background: radial-gradient(1200px 700px at 50% 60%, #171c44, #090b1c 70%); color: #fff; font-family: Inter, system-ui, sans-serif; transition: opacity .7s ease; }
  #vOver .lg { display: flex; align-items: center; gap: 26px; }
  #vOver .lo { width: 92px; height: 92px; border-radius: 26px; background: linear-gradient(135deg, #2f8cf0, #7b68ee); display: grid; grid-template-columns: repeat(3,1fr); align-items: end; gap: 6px; padding: 22px 20px; box-shadow: 0 20px 60px rgba(123,104,238,.45); }
  #vOver .lo span { background: #fff; border-radius: 3px; transform-origin: 50% 100%; animation: vBar .7s cubic-bezier(.3,1.6,.5,1) both; }
  #vOver .lo span:nth-child(1) { height: 40%; animation-delay: .15s } #vOver .lo span:nth-child(2) { height: 75%; animation-delay: .25s } #vOver .lo span:nth-child(3) { height: 100%; animation-delay: .35s }
  @keyframes vBar { from { transform: scaleY(0) } to { transform: scaleY(1) } }
  #vOver b { font-size: 78px; font-weight: 800; letter-spacing: -3px; animation: vUp .7s .3s ease-out both; }
  #vOver p { margin: 22px 0 0; text-align: center; font-size: 24px; color: #b9bdd6; animation: vUp .7s .7s ease-out both; }
  #vOver p strong { color: #fff; }
  @keyframes vUp { from { opacity: 0; transform: translateY(24px) } to { opacity: 1; transform: none } }
` });
await page.evaluate(() => {
  const c = document.createElement('div');
  c.id = 'vCursor';
  c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5l15.5 9.2-6.8 1.6 3.9 7.3-3 1.6-3.9-7.4-5 4.6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  document.body.append(c);
  document.addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)`; }, true);
  document.addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'vRipple'; r.style.left = `${e.clientX}px`; r.style.top = `${e.clientY}px`; document.body.append(r); setTimeout(() => r.remove(), 700); }, true);
  const cap = document.createElement('div'); cap.id = 'vCap'; document.body.append(cap);
  window.__cap = (t) => { if (!t) return cap.classList.remove('on'); cap.innerHTML = `<i></i>${t}`; cap.classList.add('on'); };
  window.__over = (html) => { let o = document.querySelector('#vOver'); if (!o) { o = document.createElement('div'); o.id = 'vOver'; document.body.append(o); } o.style.opacity = '1'; o.innerHTML = html; };
  window.__overOut = () => { const o = document.querySelector('#vOver'); if (o) { o.style.opacity = '0'; setTimeout(() => o.remove(), 800); } };
});
const LOGO = `<div><div class="lg"><div class="lo"><span></span><span></span><span></span></div><b>Fabwina</b></div><p>ERP verinizle çalışan <strong>3D fabrika dijital ikizi</strong></p></div>`;
await page.evaluate((h) => window.__over(h), LOGO); // açılışta logo hazır beklesin

// ── Yardımcılar ──
const rsleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sleep = (ms) => rsleep(ms * SLOW); // video süresi
let mx = W * 0.62, my = H * 0.55;
await page.mouse.move(mx, my);
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
// İmleç hareketi süreye bağlı (adım sayısına değil): kayıt yavaşlasa da hareket aynı sürer
async function moveTo(x, y, ms = 700) {
  const s0 = Date.now(), x0 = mx, y0 = my;
  ms *= SLOW;
  for (;;) {
    const k = Math.min(1, (Date.now() - s0) / ms);
    await page.mouse.move(x0 + (x - x0) * ease(k), y0 + (y - y0) * ease(k));
    if (k >= 1) break;
    await rsleep(8);
  }
  mx = x; my = y;
}
// Simülasyon hızı (gizli hız düğmesi 1 → 10 → 60 dk/sn döner)
async function simSpeed(v) {
  for (let i = 0; i < 3; i++) {
    const cur = await page.evaluate(() => document.querySelector('#speedBtn').title);
    if (cur === (v === 1 ? '1 sn = 1 dk' : v === 10 ? '1 sn = 10 dk' : '1 sn = 1 saat')) return;
    await page.evaluate(() => document.querySelector('#speedBtn').click());
  }
}
async function centerOf(sel) {
  const r = await page.evaluate((s) => { const e = typeof s === 'string' ? document.querySelector(s) : null; if (!e) return null; e.scrollIntoView?.({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
  if (!r) throw new Error(`Bulunamadı: ${sel}`);
  return r;
}
async function hover(sel, ms = 700) { const c = await centerOf(sel); await moveTo(c.x, c.y, ms); }
async function click(sel, ms = 700) { await hover(sel, ms); await sleep(100); await page.mouse.down(); await sleep(60); await page.mouse.up(); }
async function clickAt(x, y, ms = 700) { await moveTo(x, y, ms); await sleep(100); await page.mouse.down(); await sleep(60); await page.mouse.up(); }
const machineAt = (id) => page.evaluate((i) => window.fabrika.world.screenOf({ type: 'machine', id: i }), id);
const fly = (v) => page.evaluate((x) => window.fabrika.world.flyTo(x), v);
const cap = (t) => page.evaluate((x) => window.__cap(x), t);
const scrollPanel = (sel, ms = 0) => page.evaluate(([s]) => { const d = document.querySelector('#detail'); const t = [...d.querySelectorAll('.sec')].find((x) => x.querySelector('h4')?.innerText.includes(s)); const box = d.querySelector('.d-body') || d; const sc = [box, d, ...d.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 10 && getComputedStyle(x).overflowY !== 'visible'); if (t && sc) sc.scrollTo({ top: t.offsetTop - 70, behavior: 'smooth' }); }, [sel, ms]);

// ── Kayıt: Chrome ekran yayını ──
const cdp = await page.context().newCDPSession(page);
const frames = [];
const writes = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); // önce onay: bir sonraki kare beklemesin
  const i = frames.length;
  frames.push(metadata.timestamp);
  writes.push(fs.promises.writeFile(path.join(FRAMES, `${String(i).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64')));
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
const t0 = Date.now();
const marks = [];
const mark = (name) => { marks.push({ name, t: (Date.now() - t0) / 1000 }); console.log(`▶ ${name} · video ${((Date.now() - t0) / 1000 / SLOW).toFixed(1)} sn`); };

// ═══ Sahneler ═══════════════════════════════════════════════
mark('giris');
await sleep(2000);
await page.evaluate(() => window.__overOut());
await sleep(600);

mark('sabah');                                          // Sabah özeti: güne başla
await sleep(1200);
await click('#brief [data-bf="go"]', 600);
await sleep(200);

mark('fabrika');                                        // 3D fabrika turu
await moveTo(W * 0.72, H * 0.62, 400);
await fly({ pos: [-34, 34, 44], target: [-6, 0, -8] }); await sleep(1400);
await fly({ pos: [46, 30, 36], target: [14, 0, -10] }); await sleep(1400);

mark('depo');                                           // Eksik malzeme: uyarı → panel → satın almaya ilet
await cap('Depo · eksik malzeme');
await click('[data-view="depo"]', 500);
await sleep(1500);
await hover('.alert-tag', 500); await sleep(200);
await click('.alert-tag', 120);
if (!(await page.waitForSelector('#detail .primary-act button', { timeout: 1800 }).catch(() => null))) await page.evaluate(() => document.querySelector('.alert-tag')?.click());
await page.waitForSelector('#detail .primary-act button', { timeout: 4000 });
await sleep(900);
await click('#detail .primary-act button', 500);
await sleep(1300);
await cap('');

mark('hat');                                            // Duran makine: operatöre haber → makine çalışır
await page.evaluate(() => document.querySelector('#detail .close')?.click());
await click('[data-view="uretim"]', 500);
await sleep(1300);
await cap('Hat durdu · operatöre haber');
await click('#cards .card[data-key="i-M02"] [data-do="act"]', 600);
await sleep(600);
// Görev iletildi mi? (kart "Elif'e iletildi" rozeti gösterir) Değilse düğmeye doğrudan bas
if (!(await page.evaluate(() => !!document.querySelector('#cards .card[data-key="i-M02"] .c-req:not([hidden])')))) {
  console.log('  görev rozeti yok, düğmeye yeniden basılıyor');
  await page.evaluate(() => document.querySelector('#cards .card[data-key="i-M02"] [data-do="act"]')?.click());
}
await sleep(400);
await simSpeed(10); // operatörün yanıtı beklenirken saat hızlanır (10 dk/sn)
const started = await page.waitForFunction(() => window.fabrika.db.machines.M02.status === 'running', null, { timeout: 25000 }).then(() => true).catch(() => false);
if (!started) { console.log('  operatör yanıtı gecikti; makine başlatıldı'); await page.evaluate(() => window.fabrika.actions.start('M02')); }
await simSpeed(1);
await sleep(1200);
await cap('');

mark('sensor');                                         // Sensör uyarısı: hover → panel → bakım şefine ilet
await cap('Sensör uyarısı · bakım şefine');
let p = await machineAt('M04');
await moveTo(p.x, p.y, 600); await sleep(1000);
await clickAt(p.x, p.y, 100);
await sleep(1400);
await scrollPanel('Makine sensörü'); await sleep(1400);
console.log('  saat', await page.evaluate(() => document.querySelector('#clock').innerText), 'M04', await page.evaluate(() => window.fabrika.db.machines.M04.status));
await click('#cards .card[data-key="risk-sensor-M04"] [data-do="act"]', 600);
await sleep(1300);
await cap('');

mark('ariza');                                          // Arıza sahadan bildirilir → uygulama tepki verir → olay paneli
await page.evaluate(() => document.querySelector('#detail .close')?.click());
await page.evaluate(() => document.querySelector('[data-view="uretim"]').click());
await sleep(1100);
await cap('Arıza · etki zinciri');
await moveTo(W * 0.66, H * 0.5, 500);
// Operatör sahada "Arıza"ya basar (ERP'ye duruş kaydı düşer); ekranda makine kırmızıya döner
await page.evaluate(() => window.fabrika.actions.report('M02', 'Hidrolik kaçak'));
await sleep(1200);
const incSel = await page.waitForSelector('#cards .card[data-key^="inc-ariza"][data-key*="M02"]', { timeout: 15000 }).then(() => '#cards .card[data-key^="inc-ariza"][data-key*="M02"] [data-do="show"]').catch(() => '#cards .card[data-key^="inc-"] [data-do="show"]');
await page.evaluate(() => window.fabrika.world.focusMachine('M02'));
await sleep(1300);
await click(incSel, 700);
await sleep(1500);
await scrollPanel('Neler etkileniyor'); await sleep(1400);
await scrollPanel('Bilgi gecikmesi'); await sleep(1700);
await cap('');

mark('satis');                                          // Satış: söz vermeden önce kontrol
await cap('Satış · söz vermeden önce');
await click('[data-view="satis"]', 500);
await sleep(1000);
await click('#detail [data-scheck]', 500);
await sleep(2300);
await cap('');

mark('akis');                                           // Ürün akışı ve pasaport
await cap('Ürün akışı · pasaport');
await click('[data-view="akis"]', 500);
await sleep(1300);
await click('#detail [data-unit]', 500);
await sleep(1900);
await cap('');

mark('sevkiyat');                                       // Sevkiyat: rampalar ve araçlar
await cap('Sevkiyat');
await page.evaluate(() => document.querySelector('#detail .close')?.click());
await click('[data-view="sevkiyat"]', 500);
await sleep(1500);
const dock = await page.evaluate(() => { const ids = Object.keys(window.fabrika.db.shipments); const d = ids.find((k) => window.fabrika.db.shipments[k].status === 'ready') ?? ids[0]; return { d, p: window.fabrika.world.screenOf({ type: 'dock', id: Number(d) }) || window.fabrika.world.screenOf({ type: 'dock', id: d }) }; });
if (dock.p) { await moveTo(Math.min(dock.p.x, W - 480), dock.p.y, 600); await sleep(700); }
await page.mouse.down(); await sleep(60); await page.mouse.up();
await page.evaluate((d) => { if (!document.querySelector('#detail.open')) { const w = window.fabrika.world; w.select({ type: 'dock', id: Number(d) }, true); if (!document.querySelector('#detail.open')) w.select({ type: 'dock', id: d }, true); } }, dock.d);
await sleep(2200);
await cap('');

mark('satinalma');                                      // Satın alma: sipariş takvimi ve tedarikçi karnesi
await cap('Satın alma · tedarikçi karnesi');
await click('[data-view="satinalma"]', 500);
await sleep(1300);
await scrollPanel('Tedarikçi'); await sleep(1500);
await cap('');

mark('yatirim');                                        // Yatırım: sanal yerleştirme
await cap('Yatırım simülasyonu');
await click('[data-view="yatirim"]', 500);
await sleep(2300);
await click('#detail [data-cand="1"]', 500);
await sleep(2000);
await cap('');

mark('genis');                                          // Tüm fabrika: paneller kapanır, kamera en geniş açıya çekilir
await page.evaluate(() => { document.querySelector('#detail .close')?.click(); });
await sleep(300);
await click('#todoToggle', 600);
await sleep(300);
await moveTo(W * 0.5, 40, 500); // imleç 3D alanından çıkar (hover kutusu kapanır), sonra gizlenir
await page.evaluate(() => { document.querySelector('#vCursor').style.display = 'none'; document.querySelector('#tooltip').style.display = 'none'; });
await page.evaluate(() => document.querySelector('[data-view="genel"]').click()); // uygulamanın kendi "Fabrika" görünümü (ekrana göre)
await sleep(450);
await page.evaluate(() => window.fabrika.world.flyTo('genel')); // panel kapanırken kamera geri çekilmişse tekrar geniş açıya
await sleep(2300);

mark('kapanis');
await page.evaluate((h) => window.__over(h), LOGO);
await sleep(3200);
mark('son');

await cdp.send('Page.stopScreencast');
await rsleep(300);
await Promise.all(writes);
// Video zamanına çevir (SLOW kat hızlandırılmış)
const f0 = Math.min(...frames);
const vt = frames.map((t) => (t - f0) / SLOW);
const vm = marks.map((m) => ({ name: m.name, t: (t0 / 1000 + m.t - f0) / SLOW }));
fs.writeFileSync(`${OUT}/timeline.json`, JSON.stringify({ slow: SLOW, dir: FRAMES, frames: vt, marks: vm }, null, 1));
console.log(`✓ ${frames.length} kare · video ${Math.max(...vt).toFixed(1)} sn · ~${(frames.length / Math.max(...vt)).toFixed(0)} kare/sn`);
await browser.close();
