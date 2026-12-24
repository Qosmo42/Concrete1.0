import {
  LD_STOP,
  LD_KEYS,
  LD_BOOK,
  LD_X,
  LD_Z,
  PORT_LANDING,
  EXPO_X,
  EXPO_Z,
  liudongFootprints,
  inLiudong,
  liudongPlace,
} from '../map/landmarks/liudong/LiudongPlan.js';

const points = [
  ['会展中心', { x: LD_X + EXPO_X, z: LD_Z - 39 }, '看拱檐', -51, -69],
  ['图书馆', LD_BOOK, '读一封信', 113, -67],
  ['声光广场', LD_KEYS, '走过琴键', -51, 46],
  ['南站', LD_STOP, '免费返程', -99, 94],
];
const x0 = LD_X - 196,
  z0 = LD_Z - 135,
  S = 3;
let base = null;

// 缩景没有主城道路瓦片。大图和圆形小地图共用这张按米绘制的局部底图。
export function excursionMap() {
  if (base) return base;
  const canvas = document.createElement('canvas');
  canvas.width = 392 * S;
  canvas.height = 270 * S;
  const c = canvas.getContext('2d');
  c.scale(S, S);
  c.translate(196, 135);
  c.fillStyle = '#c5e6f5';
  c.fillRect(-196, -135, 392, 270);
  c.fillStyle = '#b6d8ad';
  c.fillRect(-196, -135, 392, 254);
  c.fillStyle = '#f5f6f1';
  c.fillRect(-170, -116, 340, 232);
  c.strokeStyle = '#d1d6da';
  c.lineWidth = 2;
  for (const r of [94, 108, 138, 168]) {
    c.beginPath();
    c.arc(EXPO_X, EXPO_Z, r, Math.PI * 1.33, Math.PI * 1.67);
    c.stroke();
  }
  c.strokeStyle = 'white';
  c.lineWidth = 6;
  for (const u of [-51, 42, 118]) {
    c.beginPath();
    c.moveTo(u, 104);
    c.lineTo(u, -40);
    c.stroke();
  }
  for (const [x, y, w, h] of [
    [-159, -3, 19, 95],
    [12, -6, 23, 90],
    [77, -1, 25, 80],
    [135, 0, 23, 70],
    [-44, 102, 197, 8],
    [-157, 102, 72, 8],
    [-29, 51, 14, 17],
    [-87, 51, 14, 17],
    [50, -65, 6, 151],
  ]) {
    c.fillStyle = '#b8dfb0';
    c.fillRect(x, y, w, h);
  }
  for (const { ring } of liudongFootprints()) {
    c.beginPath();
    for (const [x, z] of ring) c.lineTo(x - LD_X, z - LD_Z);
    c.closePath();
    c.fillStyle = '#9fc0ce';
    c.fill();
    c.strokeStyle = '#5d899e';
    c.lineWidth = 0.72;
    c.stroke();
  }
  c.fillStyle = '#c9eff1';
  c.beginPath();
  c.arc(-51, 65, 12, 0, 7);
  c.fill();
  for (let i = 0; i < 8; i++) {
    c.fillStyle = i % 2 ? '#60cfb4' : '#486b86';
    c.fillRect(-60 + i * 2.3, 61, 1.98, 8);
  }
  c.fillStyle = '#0c7664';
  for (const [, p] of points) {
    c.beginPath();
    c.arc(p.x - LD_X, p.z - LD_Z, 3.58, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'white';
    c.lineWidth = 1;
    c.stroke();
  }
  base = {
    drawable: canvas,
    S,
    width: canvas.width,
    height: canvas.height,
    X: (x) => (x - x0) * S,
    Z: (z) => (z - z0) * S,
  };
  return base;
}

const guideStyle = `
.lz-trip-map{position:absolute;inset:0;z-index:50;display:grid;place-items:center;background:rgba(20,24,31,.76);
  font-family:var(--font-ui);color:var(--lz-ink);overflow:auto;overscroll-behavior:contain;pointer-events:auto}
.lz-trip-map[hidden]{display:none}
.lz-trip-sheet{box-sizing:border-box;text-align:left;background:var(--lz-bg);border:2px solid var(--lz-ink);border-radius:22px;
  box-shadow:4px 5px 0 var(--lz-ink);padding:18px;width:min(832px,93vw);margin:10px 0}
.lz-trip-map header,.lz-trip-map footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.lz-trip-map header{margin:0 0 12px}
.lz-trip-map footer{margin:12px 0 0}
.lz-trip-map b{font-size:19px;font-weight:900}
.lz-trip-map small{font-size:12px;font-weight:650;line-height:1.48;color:var(--lz-sub)}
.lz-trip-map button{cursor:pointer;border:2px solid var(--lz-ink);color:var(--lz-ink);font:800 14px var(--font-ui);
  border-radius:14px;background:white;min-height:40px;padding:7px 12px;box-shadow:1px 2px 0 var(--lz-ink)}
.lz-trip-map button:hover,.lz-trip-map button:focus-visible{background:var(--lz-jade-bg)}
.lz-trip-map button:is(:active,.home){background:var(--lz-lime)}
.lz-trip-map header button,.lz-trip-map footer button{margin-left:auto}
.lz-trip-body{display:grid;grid-template-columns:1fr 211px;gap:15px;align-items:stretch}
.lz-trip-body nav{display:flex;flex-direction:column;justify-content:space-between;gap:8px}
.lz-trip-body nav button{display:flex;justify-content:space-between;flex-wrap:wrap;align-items:center;flex:1}
.lz-trip-body nav small{display:block;text-align:left;width:100%}
.lz-trip-body nav i{color:var(--lz-jade-ink);font:700 13px var(--font-mono)}
.lz-trip-body canvas{box-sizing:border-box;width:100%;border:1px solid var(--lz-border-soft);border-radius:15px;align-self:center}
@media(max-width:676px) and (orientation:portrait){
  .lz-trip-body{grid-template-columns:1fr;gap:10px}
  .lz-trip-body nav{display:grid;grid-template-columns:1fr 1fr}
  .lz-trip-sheet{padding:12px}.lz-trip-map header small{display:none}
  .lz-trip-map footer small{max-width:52%}
}
@media(max-height:520px) and (orientation:landscape){
  .lz-trip-sheet{padding:9px 14px;width:min(94vw,760px)}
  .lz-trip-map header{margin-bottom:6px}.lz-trip-map footer{margin-top:6px}
  .lz-trip-body canvas{max-height:calc(100dvh - 140px);width:auto;max-width:100%;justify-self:center}
  .lz-trip-body nav{gap:4px}.lz-trip-body nav button{padding:4px 9px;min-height:34px}
  .lz-trip-body nav small{display:none}
}
`;

function guideChart(canvas, p) {
  const c = canvas.getContext('2d');
  c.drawImage(excursionMap().drawable, 0, 0);
  c.save();
  c.scale(S, S);
  c.translate(196, 135);
  c.fillStyle = '#143c45';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '900 10px sans-serif';
  for (const [name, , , u, v] of points) c.fillText(name, u, v);
  c.fillText('阅览厅', 117, -22);
  c.fillText('北', 180, -122);
  c.fillStyle = '#335c78';
  c.fillText('柳  江', 32, 125);
  c.fillStyle = '#111d26';
  c.font = 'bold 8px sans-serif';
  c.fillText('20 m', -157, 91);
  c.fillRect(-167, 99, 20, 1.7);
  const x = p.x - LD_X,
    z = p.z - LD_Z;
  c.beginPath();
  c.arc(x, z, 5, 0, Math.PI * 2);
  c.fillStyle = '#f9503a';
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = 1.62;
  c.stroke();
  c.restore();
}

export function createExcursionGuide(map, { close, mark, returnTrip }) {
  const sheet = document.createElement('div');
  sheet.className = 'lz-trip-map';
  sheet.hidden = true;
  sheet.innerHTML = `<style>${guideStyle}</style>
    <section class="lz-trip-sheet" role="dialog" aria-label="柳东游览图">
      <header><b>柳东新区</b><small>实景缩景 · 红点是你</small><button type="button" data-close>继续逛</button></header>
      <div class="lz-trip-body"><canvas width="1176" height="810" aria-label="柳东新区示意图"></canvas>
        <nav>${points.map(([s, , tip], i) => `<button type="button" data-marker="${i}"><span>${s}</span><i></i><small>${tip}　·　标在小地图</small></button>`).join('')}</nav>
      </div>
      <footer><small></small><button type="button" data-city>主城地图</button><button type="button" class="home" data-return>回风情港</button></footer>
    </section>`;
  const canvas = sheet.querySelector('canvas');
  const elsewhere = Array.from(map.children);
  map.appendChild(sheet);
  const hide = () => {
    sheet.hidden = true;
    for (const el of elsewhere) el.inert = false;
  };
  sheet.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (!b) return;
    hide();
    if (b.hasAttribute('data-city')) return;
    close();
    if (b.hasAttribute('data-return')) returnTrip(PORT_LANDING);
    else if (b.hasAttribute('data-marker')) {
      const [name, q] = points[Number(b.dataset.marker)];
      mark({ name, x: q.x, z: q.z, localTrip: true });
    }
  });
  const show = (p) => {
    if (!inLiudong(p.x, p.z)) return;
    guideChart(canvas, p);
    sheet.querySelector('footer small').textContent = liudongPlace(p.x, p.z) + ' · 园内直线距离';
    sheet.querySelectorAll('nav i').forEach((el, i) => {
      const [, pt] = points[i];
      el.textContent = Math.round(Math.hypot(pt.x - p.x, pt.z - p.z)) + ' m';
    });
    for (const el of elsewhere) el.inert = true;
    sheet.hidden = false;
  };
  return { show, hide };
}
