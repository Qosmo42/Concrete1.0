/**
 * Module 2: 《网上柳州》晴空漫画实时热力图 (Anime Open-World Illustrated Atlas Heatmap)
 * Visual language matches src/ui/CityMapRenderer.js:
 * - Sunlit cloud-cream land (#f5f7f3) + karst hill sage contours + crisp drafting grid
 * - Vivid Liujiang sky-turquoise water (#7cd4f0 / #bfe9f7 shallow rim) + bold 2.5px #14181f comic riverbanks
 * - White-deck cross-river bridges with ink outlines + comic capsule landmarks + coral-amber heat clouds
 */
import { api } from '../api.js';
import {
  citizenKbd,
  confirmDialog,
  esc,
  fmtTime,
  hasPermission,
  icon,
  toast,
} from '../ui.js';

const MAP_BOUNDS = { minX: -3200, maxX: 3200, minZ: -2400, maxZ: 2400 };

// Real downsampled Liujiang peninsula main U-bend river polygon (collapsed southwest creek trimmed for crisp comic contour)
const LIUJIANG_RIVER_POLY = [
  [-4800, -4800], [-3476, -4590], [-1721, -3616], [-1479, -2893], [-1452, -1460],
  [-1372, -314], [-1125, 298], [-875, 501], [-458, 529], [-164, 475],
  [141, 271], [430, -40], [492, -205], [345, -996], [149, -2343],
  [125, -2859], [318, -4006], [869, -4560], [656, -3571], [609, -2958],
  [620, -2638], [695, -2045], [876, -1278], [949, -945], [1015, -584],
  [870, -183], [805, -65], [640, 218], [537, 533], [192, 749],
  [24, 772], [-169, 803], [-557, 791], [-929, 807], [-1078, 776],
  [-1161, 775], [-1654, 309], [-1783, 91],
  [-2030, -1290], [-1860, -2170], [-1944, -3071], [-2747, -3546],
];

// Iconic karst hills / scenic parks matching Liuzhou geography
const KARST_HILLS = [
  { x: -270, z: 1410, rx: 320, rz: 220, rot: -0.2 },  // 马鞍山
  { x: 180, z: 1120, rx: 210, rz: 165, rot: 0.25 },   // 鱼峰山
  { x: 890, z: 340, rx: 240, rz: 170, rot: -0.35 },   // 蟠龙山
  { x: -1020, z: -1650, rx: 310, rz: 210, rot: 0.15 }, // 雀儿山公园
  { x: 2050, z: -1720, rx: 290, rz: 220, rot: -0.1 }, // 莲花山脉
];

const MAJOR_BRIDGES = [
  { name: '文惠桥', x1: 60, z1: 310, x2: 330, z2: 675, dy: 14, dx: 20 },
  { name: '柳江大桥', x1: -430, z1: 495, x2: -450, z2: 830, dy: 18, dx: -4 },
  { name: '红光大桥', x1: -1020, z1: 440, x2: -1050, z2: 810, dy: 14, dx: -16 },
  { name: '广雅大桥', x1: -1860, z1: -260, x2: -1350, z2: -220, dy: -6, dx: 0 },
  { name: '文昌大桥', x1: 310, z1: -960, x2: 960, z2: -940, dy: -6, dx: 0 },
  { name: '壶东大桥', x1: 120, z1: -2260, x2: 720, z2: -2150, dy: -5, dx: -10 },
  { name: '壶西大桥', x1: -1950, z1: -2060, x2: -1410, z2: -2060, dy: -6, dx: 0 },
];

const LANDMARKS = [
  { name: '地王 / 五星', x: -490, z: -320, major: true, side: 'right' },
  { name: '风情港', x: -450, z: 435, major: true, side: 'top' },
  { name: '窑埠古镇', x: 1120, z: -560, major: true, side: 'right' },
  { name: '万象城', x: 2560, z: -1040, major: true, side: 'left' },
  { name: '东门城楼', x: 48, z: 220, major: false, side: 'top' },
  { name: '青云早市', x: -810, z: 195, major: false, side: 'left' },
  { name: '马鞍山', x: -270, z: 1410, major: false, side: 'right' },
  { name: '柳州文庙', x: 610, z: 530, major: false, side: 'right' },
  { name: '工业博物馆', x: 1320, z: -960, major: false, side: 'right' },
  { name: '白沙方向 ↑', x: 960, z: -2220, major: false, side: 'right' },
];

function drawRoundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

export function mountHeatmapView(container, ctx) {
  let disposed = false;
  let players = [];
  let selectedKey = '';
  let searchQuery = '';
  let showHeat = true;
  let showDots = true;
  let paused = false;
  let pollTimer = null;
  let lastUpdatedAt = 0;

  container.innerHTML = `
    <div class="stack">
      <div class="card">
        <div class="card-body row-between" style="padding:12px 16px;">
          <div class="row" style="gap:9px;">
            <span class="pill pill-success" data-hm-count>在线 0 人</span>
            <span class="pill pill-lime" data-hm-auth>注册 0</span>
            <span class="pill pill-neutral" data-hm-guest>游客 0</span>
            <span class="field-help tabular" data-hm-updated>等待刷新...</span>
          </div>
          <div class="row" style="gap:9px;">
            <input type="search" class="input input-sm" style="width:205px;" placeholder="搜索在线玩家昵称 / UID" data-hm-search />
            <label class="switch">
              <input type="checkbox" checked data-hm-toggle-heat />
              <span class="switch-track"></span>
              <span style="font-size:12.5px;font-weight:800;">热力云</span>
            </label>
            <label class="switch success">
              <input type="checkbox" checked data-hm-toggle-dots />
              <span class="switch-track"></span>
              <span style="font-size:12.5px;font-weight:800;">市民点位</span>
            </label>
            <button type="button" class="btn btn-sm btn-ghost" data-hm-pause>暂停轮询 (5s)</button>
            <button type="button" class="btn btn-sm btn-primary" data-hm-refresh>${icon('refresh', 'icon-sm')} 立即刷新</button>
          </div>
        </div>
      </div>

      <div class="heatmap-layout">
        <div class="heatmap-stage">
          <canvas class="heatmap-canvas" data-hm-canvas></canvas>
          <div class="heatmap-legend">
            <span><i class="legend-dot" style="background:#00b894;"></i>步行市民</span>
            <span><i class="legend-dot" style="background:#f59e0b;"></i>驾车/骑行</span>
            <span><i class="legend-dot" style="background:#ff4d5a;"></i>室内场景</span>
            <span><i class="legend-dot" style="background:#64748b;"></i>游客</span>
            <span style="color:var(--adm-text-muted);font-weight:700;">点击任意标记查看探针</span>
          </div>
        </div>

        <div class="stack" style="gap:14px;">
          <div class="card">
            <div class="card-header" style="padding:12px 15px;">
              <h3 class="card-title">${icon('players', 'icon-sm')} 选中市民实时探针</h3>
            </div>
            <div class="card-body" data-hm-inspector>
              <div class="empty-state" style="padding:20px 10px;">
                点击左侧漫画地图上的玩家标记或下方在线名单，即可查看坐标、载具、IP 并执行快捷风控。
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header" style="padding:11px 15px;">
              <h3 class="card-title">${icon('compass', 'icon-sm')} 全城在线市民速览</h3>
              <span class="lz-kbd light" data-hm-list-meta>0 人</span>
            </div>
            <div style="max-height:300px;overflow-y:auto;" data-hm-roster>
              <div class="loading-line">加载在线名单...</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('[data-hm-canvas]');
  const countEl = container.querySelector('[data-hm-count]');
  const authEl = container.querySelector('[data-hm-auth]');
  const guestEl = container.querySelector('[data-hm-guest]');
  const updatedEl = container.querySelector('[data-hm-updated]');
  const searchInput = container.querySelector('[data-hm-search]');
  const toggleHeat = container.querySelector('[data-hm-toggle-heat]');
  const toggleDots = container.querySelector('[data-hm-toggle-dots]');
  const pauseBtn = container.querySelector('[data-hm-pause]');
  const refreshBtn = container.querySelector('[data-hm-refresh]');
  const inspectorEl = container.querySelector('[data-hm-inspector]');
  const rosterEl = container.querySelector('[data-hm-roster]');
  const listMetaEl = container.querySelector('[data-hm-list-meta]');

  function playerKey(p) {
    return p.userId || p.peerId || '';
  }

  function matchesSearch(p) {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(p.nick || '').toLowerCase().includes(q)
      || String(p.username || '').toLowerCase().includes(q)
      || String(p.userId || '').toLowerCase().includes(q)
      || String(p.residentNo || '').toLowerCase().includes(q)
    );
  }

  function worldToScreen(x, z, w, h) {
    const pad = 26;
    const nx = (x - MAP_BOUNDS.minX) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
    const nz = (z - MAP_BOUNDS.minZ) / (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ);
    return [pad + nx * (w - pad * 2), pad + nz * (h - pad * 2)];
  }

  function drawMap() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(300, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    // 1. Sunlit Cloud-Cream Land Base (matching CityMapRenderer.js Scheme A)
    g.fillStyle = isDark ? '#151d2b' : '#f8fafc';
    g.fillRect(0, 0, w, h);

    // Subtle sunlit radial glow over central peninsula
    const glow = g.createRadialGradient(w * 0.48, h * 0.44, 24, w * 0.48, h * 0.44, w * 0.56);
    glow.addColorStop(0, isDark ? 'rgba(204, 247, 58, 0.05)' : 'rgba(204, 247, 58, 0.12)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    // 2. Karst Hills / Park Contours (马鞍山 / 鱼峰山 / 蟠龙山 / 雀儿山)
    const scaleX = (w - 52) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX);
    const scaleZ = (h - 52) / (MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ);
    for (const hill of KARST_HILLS) {
      const [hx, hy] = worldToScreen(hill.x, hill.z, w, h);
      const rx = hill.rx * scaleX;
      const rz = hill.rz * scaleZ;
      g.save();
      g.translate(hx, hy);
      g.rotate(hill.rot);
      g.beginPath();
      g.ellipse(0, 0, rx, rz, 0, 0, Math.PI * 2);
      g.fillStyle = isDark ? 'rgba(0, 184, 148, 0.14)' : '#ddf1d0';
      g.fill();
      g.strokeStyle = isDark ? 'rgba(0, 184, 148, 0.30)' : 'rgba(104, 152, 92, 0.32)';
      g.lineWidth = 1.4;
      g.stroke();

      g.beginPath();
      g.ellipse(0, 0, rx * 0.62, rz * 0.62, 0, 0, Math.PI * 2);
      g.fillStyle = isDark ? 'rgba(0, 184, 148, 0.18)' : '#c7e8b6';
      g.fill();
      g.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.68)';
      g.lineWidth = 1.2;
      g.stroke();
      g.restore();
    }

    // 3. Crisp Anime Drafting Coordinate Grid (every 800m)
    g.strokeStyle = isDark ? 'rgba(204, 247, 58, 0.08)' : 'rgba(20, 24, 31, 0.065)';
    g.lineWidth = 1;
    for (let x = -3200; x <= 3200; x += 800) {
      const [sx] = worldToScreen(x, 0, w, h);
      g.beginPath();
      g.moveTo(sx, 0);
      g.lineTo(sx, h);
      g.stroke();
    }
    for (let z = -2400; z <= 2400; z += 800) {
      const [, sy] = worldToScreen(0, z, w, h);
      g.beginPath();
      g.moveTo(0, sy);
      g.lineTo(w, sy);
      g.stroke();
    }

    // 4. Liujiang U-Bend River Polygon (Vivid Sky-Turquoise + Bold 2.5px Ink Comic Riverbanks!)
    const traceRiver = (ox = 0, oy = 0) => {
      g.beginPath();
      LIUJIANG_RIVER_POLY.forEach(([rx, rz], idx) => {
        const [sx, sy] = worldToScreen(rx, rz, w, h);
        if (idx === 0) g.moveTo(sx + ox, sy + oy);
        else g.lineTo(sx + ox, sy + oy);
      });
      g.closePath();
    };

    g.save();
    // Soft hard-offset comic drop shadow under river channel
    traceRiver(3, 3);
    g.fillStyle = isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(20, 24, 31, 0.10)';
    g.fill();

    // Shallow bank outer water fill
    traceRiver();
    g.fillStyle = isDark ? '#1c4d66' : '#bfe9f7';
    g.fill();

    // Inner deep sky-turquoise channel clipped inside river
    g.save();
    traceRiver();
    g.clip();
    traceRiver();
    g.fillStyle = isDark ? '#277092' : '#7cd4f0';
    g.fill();
    // Shallow edge inner highlight stroke
    g.strokeStyle = isDark ? '#3a91b8' : '#bfe9f7';
    g.lineWidth = 10;
    g.stroke();

    // Tilted river watermarks matching CityMapRenderer.js
    g.fillStyle = isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.62)';
    g.font = 'italic 900 12px "Barlow Condensed", "PingFang SC", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const wm of [
      { x: 560, z: -1580, angle: -1.42, text: '柳 江 · LIUJIANG' },
      { x: -1680, z: -1100, angle: 1.48, text: '柳 江 · LIUJIANG' },
      { x: -340, z: 660, angle: 0.02, text: '百 里 柳 江' },
    ]) {
      const [wx, wy] = worldToScreen(wm.x, wm.z, w, h);
      g.save();
      g.translate(wx, wy);
      g.rotate(wm.angle);
      g.fillText(wm.text, 0, 0);
      g.restore();
    }
    g.restore();

    // Bold 2.5px #14181f Comic Ink Riverbanks
    traceRiver();
    g.strokeStyle = isDark ? '#ccf73a' : '#14181f';
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();

    // 5. Major Cross-River Bridges (White deck + crisp #14181f comic outline)
    g.save();
    g.lineCap = 'round';
    for (const br of MAJOR_BRIDGES) {
      const [x1, y1] = worldToScreen(br.x1, br.z1, w, h);
      const [x2, y2] = worldToScreen(br.x2, br.z2, w, h);
      g.strokeStyle = '#14181f';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();

      g.strokeStyle = '#ffffff';
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();

      // Compact bridge label pill
      const mx = (x1 + x2) / 2 + (br.dx || 0);
      const my = (y1 + y2) / 2 + (br.dy || 0);
      g.font = '800 9.5px "DM Sans", "PingFang SC", sans-serif';
      const tw = g.measureText(br.name).width;
      const pw = tw + 10;
      const ph = 15;
      drawRoundRect(g, mx - pw / 2, my - ph / 2, pw, ph, 4);
      g.fillStyle = isDark ? '#181f2b' : 'rgba(255, 255, 255, 0.94)';
      g.fill();
      g.strokeStyle = isDark ? '#7cd4f0' : '#14181f';
      g.lineWidth = 1.2;
      g.stroke();
      g.fillStyle = isDark ? '#f4f6f9' : '#14181f';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(br.name, mx, my + 0.5);
    }
    g.restore();

    // 6. Heatmap Density Overlay (Vibrant Coral -> Amber -> Lime clouds on sunlit canvas)
    const positioned = players.filter((p) => p.hasPosition !== false && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z)));
    if (showHeat && positioned.length > 0) {
      g.save();
      for (const p of positioned) {
        const [sx, sy] = worldToScreen(Number(p.x), Number(p.z), w, h);
        const r = 42;
        const grad = g.createRadialGradient(sx, sy, 3, sx, sy, r);
        grad.addColorStop(0, 'rgba(255, 77, 90, 0.52)');
        grad.addColorStop(0.45, 'rgba(245, 158, 11, 0.30)');
        grad.addColorStop(0.78, 'rgba(204, 247, 58, 0.16)');
        grad.addColorStop(1, 'rgba(204, 247, 58, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(sx, sy, r, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // 7. Landmark Capsules (White bg + #14181f hard border + comic shadow, collision-free offsets)
    g.save();
    for (const lm of LANDMARKS) {
      const [sx, sy] = worldToScreen(lm.x, lm.z, w, h);
      g.font = lm.major ? '900 11px "DM Sans", "PingFang SC", sans-serif' : '800 10px "DM Sans", "PingFang SC", sans-serif';
      const tw = g.measureText(lm.name).width;
      const pw = tw + (lm.major ? 20 : 16);
      const ph = lm.major ? 20 : 17;
      let bx = sx + 8;
      let by = sy - ph / 2;
      if (lm.side === 'left') {
        bx = sx - pw - 8;
      } else if (lm.side === 'top') {
        bx = sx - pw / 2;
        by = sy - ph - 9;
      }

      // Hard comic offset shadow
      drawRoundRect(g, bx + 2, by + 2, pw, ph, ph / 2);
      g.fillStyle = 'rgba(20, 24, 31, 0.18)';
      g.fill();

      // Pill body
      drawRoundRect(g, bx, by, pw, ph, ph / 2);
      g.fillStyle = isDark ? '#181f2b' : '#ffffff';
      g.fill();
      g.strokeStyle = isDark ? (lm.major ? '#ccf73a' : '#93a1b5') : '#14181f';
      g.lineWidth = lm.major ? 1.8 : 1.3;
      g.stroke();

      // Anchor dot inside pill
      const cy = by + ph / 2;
      g.beginPath();
      g.arc(bx + 8, cy, lm.major ? 3.5 : 2.8, 0, Math.PI * 2);
      g.fillStyle = lm.major ? '#ccf73a' : '#00b894';
      g.fill();
      g.strokeStyle = '#14181f';
      g.lineWidth = 1.2;
      g.stroke();

      g.fillStyle = isDark ? '#f4f6f9' : '#14181f';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(lm.name, bx + 15, cy + 0.5);

      // Map coordinate pin dot
      g.beginPath();
      g.arc(sx, sy, lm.major ? 3.4 : 2.5, 0, Math.PI * 2);
      g.fillStyle = lm.major ? '#14181f' : '#5b6675';
      g.fill();
    }
    g.restore();

    // 8. Individual Bold Ink-Ringed Player Tokens
    if (showDots) {
      for (const p of positioned) {
        const [sx, sy] = worldToScreen(Number(p.x), Number(p.z), w, h);
        const key = playerKey(p);
        const isSel = key && key === selectedKey;
        const isMatch = searchQuery && matchesSearch(p);

        let col = '#00b894'; // registered on foot (jade)
        if (p.guest) col = '#64748b';
        else if (p.ind) col = '#ff4d5a';
        else if (p.veh && p.veh !== 'foot') col = '#f59e0b';

        if (isSel || isMatch) {
          g.beginPath();
          g.arc(sx, sy, isSel ? 14 : 11, 0, Math.PI * 2);
          g.fillStyle = 'rgba(204, 247, 58, 0.45)';
          g.fill();
          g.strokeStyle = '#14181f';
          g.lineWidth = 2;
          g.stroke();
        }

        // Crisp white halo + colored core + thick #14181f comic outline
        g.beginPath();
        g.arc(sx, sy, isSel ? 7.2 : 5.8, 0, Math.PI * 2);
        g.fillStyle = '#ffffff';
        g.fill();
        g.strokeStyle = '#14181f';
        g.lineWidth = 2;
        g.stroke();

        g.beginPath();
        g.arc(sx, sy, isSel ? 4.4 : 3.5, 0, Math.PI * 2);
        g.fillStyle = col;
        g.fill();

        if (isSel || isMatch) {
          const label = p.nick || p.username || '游客';
          g.font = '800 11px "DM Sans", "PingFang SC", sans-serif';
          const tw = g.measureText(label).width;
          const pw = tw + 14;
          const ph = 20;
          const lx = sx - pw / 2;
          const ly = sy - ph - 14;
          drawRoundRect(g, lx + 2, ly + 2, pw, ph, 6);
          g.fillStyle = '#ccf73a';
          g.fill();
          drawRoundRect(g, lx, ly, pw, ph, 6);
          g.fillStyle = '#14181f';
          g.fill();
          g.fillStyle = '#ccf73a';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(label, sx, ly + ph / 2 + 0.5);
        }
      }
    }

    // Top-left Atlas Stamp & Top-right Coordinate Bounds Capsule
    g.save();
    drawRoundRect(g, 14, 12, 162, 26, 8);
    g.fillStyle = '#14181f';
    g.fill();
    g.fillStyle = '#ccf73a';
    g.font = '900 11px "DM Sans", "PingFang SC", sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('桂B · 百里柳江实景热力', 24, 25.5);

    const boundsTxt = 'X[-3200..3200] Z[-2400..2400]';
    g.font = '800 10.5px ui-monospace, monospace';
    const bw = g.measureText(boundsTxt).width + 18;
    drawRoundRect(g, w - bw - 14, 12, bw, 24, 7);
    g.fillStyle = isDark ? '#181f2b' : 'rgba(255,255,255,0.92)';
    g.fill();
    g.strokeStyle = isDark ? '#3a475e' : '#14181f';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = isDark ? '#c6d0df' : '#14181f';
    g.textAlign = 'right';
    g.fillText(boundsTxt, w - 23, 24.5);
    g.restore();
  }

  function renderInspector() {
    const p = players.find((item) => playerKey(item) === selectedKey);
    if (!p) {
      inspectorEl.innerHTML = `<div class="empty-state" style="padding:20px 8px;">未选中在线市民。点击地图点位或右侧名单查看。</div>`;
      return;
    }
    const canMod = hasPermission(ctx.admin, ['players', 'players_mod', 'moderation']);
    const canDetail = hasPermission(ctx.admin, 'players');
    const isMuted = Number(p.mutedUntil) > Date.now();

    inspectorEl.innerHTML = `
      <div class="stack-sm">
        <div class="row-between">
          <div>
            <div style="font-weight:900;font-size:15.5px;">${esc(p.nick || p.username || '游客')}</div>
            <div class="mono" style="font-size:11.5px;color:var(--adm-text-muted);">${esc(p.userId || p.peerId)}</div>
          </div>
          ${p.guest ? `<span class="pill pill-neutral">游客</span>` : citizenKbd(p.residentNo || '注册市民')}
        </div>

        <div class="form-grid" style="gap:7px;font-size:12px;">
          <div class="flag-item" style="padding:8px 10px;">
            <div><div class="flag-key">世界坐标</div><div class="mono" style="font-weight:800;">${Math.round(p.x || 0)}, ${Math.round(p.y || 0)}, ${Math.round(p.z || 0)}</div></div>
          </div>
          <div class="flag-item" style="padding:8px 10px;">
            <div><div class="flag-key">状态 / 载具</div><div style="font-weight:800;">${p.ind ? '室内场景' : esc(p.veh || '步行')} · ${Math.round(p.spd || 0)} m/s</div></div>
          </div>
          <div class="flag-item" style="padding:8px 10px;">
            <div><div class="flag-key">连接 IP</div><div class="mono" style="font-weight:700;">${esc(p.clientIp || '—')}</div></div>
          </div>
          <div class="flag-item" style="padding:8px 10px;">
            <div><div class="flag-key">接入时间</div><div class="tabular" style="font-weight:700;">${fmtTime(p.connectedAt, { short: true })}</div></div>
          </div>
        </div>

        ${isMuted ? `<div class="pill pill-warning">禁言中，解禁时间：${fmtTime(p.mutedUntil, { short: true })}</div>` : ''}

        ${!p.guest && p.userId ? `
          <div class="row" style="gap:6px;margin-top:4px;">
            ${canMod ? `<button type="button" class="btn btn-xs btn-danger-soft" data-act-kick>踢下线</button>` : ''}
            ${canMod ? `<button type="button" class="btn btn-xs btn-warning-soft" data-act-mute="15">禁言 15m</button>` : ''}
            ${canMod ? `<button type="button" class="btn btn-xs btn-warning-soft" data-act-mute="1440">禁言 24h</button>` : ''}
            ${canDetail ? `<button type="button" class="btn btn-xs btn-primary" data-act-profile>跳转存档详情</button>` : ''}
          </div>
        ` : `<div class="field-help">游客会话无云端存档记录</div>`}
      </div>
    `;

    inspectorEl.querySelector('[data-act-kick]')?.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: '强制踢下线', message: `确定将玩家「${p.nick || p.userId}」踢出服务器吗？`, danger: true, confirmLabel: '踢下线' });
      if (!ok) return;
      try {
        await api.post(`/api/admin/players/${encodeURIComponent(p.userId)}/kick`, { reason: '管理员在实时地图执行请离' });
        toast('已将玩家请离服务器', 'success');
        loadPlayers();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    inspectorEl.querySelectorAll('[data-act-mute]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const minutes = Number(btn.dataset.actMute);
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(p.userId)}/mute`, { minutes, reason: '实时地图快捷禁言' });
          toast(`已禁言 ${minutes} 分钟`, 'success');
          loadPlayers();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    inspectorEl.querySelector('[data-act-profile]')?.addEventListener('click', () => {
      ctx.navigate('players', { uid: p.userId });
    });
  }

  function renderRoster() {
    const filtered = players.filter(matchesSearch);
    listMetaEl.textContent = `${filtered.length} / ${players.length} 人`;
    if (filtered.length === 0) {
      rosterEl.innerHTML = `<div class="empty-state" style="padding:18px;">暂无匹配的在线市民</div>`;
      return;
    }
    rosterEl.innerHTML = filtered.slice(0, 80).map((p) => {
      const key = playerKey(p);
      const active = key === selectedKey;
      return `
        <div class="row-between" data-pick-key="${esc(key)}" style="padding:9px 13px;border-bottom:1.5px solid var(--lz-border-soft);cursor:pointer;background:${active ? 'var(--lz-lime-soft)' : 'transparent'};">
          <div style="min-width:0;">
            <div style="font-weight:800;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.nick || p.username || '游客')}</div>
            <div class="mono" style="font-size:11px;color:var(--adm-text-muted);">(${Math.round(p.x || 0)}, ${Math.round(p.z || 0)}) · ${p.ind ? '室内' : esc(p.veh || '步行')}</div>
          </div>
          <span class="pill ${p.guest ? 'pill-neutral' : 'pill-success'}">${p.guest ? '游客' : '在线'}</span>
        </div>
      `;
    }).join('');

    rosterEl.querySelectorAll('[data-pick-key]').forEach((row) => {
      row.addEventListener('click', () => {
        selectedKey = row.dataset.pickKey;
        renderRoster();
        renderInspector();
        drawMap();
      });
    });
  }

  async function loadPlayers() {
    try {
      const res = await api.get('/api/admin/map/players');
      if (disposed) return;
      players = Array.isArray(res.players) ? res.players : [];
      lastUpdatedAt = Date.now();
      const authCnt = players.filter((p) => !p.guest).length;
      const guestCnt = players.length - authCnt;
      countEl.textContent = `在线 ${players.length} 人`;
      authEl.textContent = `注册 ${authCnt}`;
      guestEl.textContent = `游客 ${guestCnt}`;
      updatedEl.textContent = `刷新于 ${fmtTime(lastUpdatedAt, { short: true })}`;
      renderRoster();
      renderInspector();
      drawMap();
    } catch (err) {
      if (!disposed) toast(`热力图拉取失败：${err.message}`, 'error');
    }
  }

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best = null;
    let bestDist = 22;
    for (const p of players) {
      if (p.hasPosition === false) continue;
      const [sx, sy] = worldToScreen(Number(p.x || 0), Number(p.z || 0), rect.width, rect.height);
      const d = Math.hypot(sx - mx, sy - my);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (best) {
      selectedKey = playerKey(best);
      renderRoster();
      renderInspector();
      drawMap();
    }
  });

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    const first = players.find(matchesSearch);
    if (searchQuery && first) selectedKey = playerKey(first);
    renderRoster();
    renderInspector();
    drawMap();
  });

  toggleHeat.addEventListener('change', () => {
    showHeat = toggleHeat.checked;
    drawMap();
  });
  toggleDots.addEventListener('change', () => {
    showDots = toggleDots.checked;
    drawMap();
  });
  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.textContent = paused ? '恢复自动轮询' : '暂停轮询 (5s)';
    pauseBtn.classList.toggle('btn-warning-soft', paused);
    pauseBtn.classList.toggle('btn-ghost', !paused);
  });
  refreshBtn.addEventListener('click', loadPlayers);

  const onResize = () => drawMap();
  window.addEventListener('resize', onResize);

  loadPlayers();
  pollTimer = setInterval(() => {
    if (!paused) loadPlayers();
  }, 5000);

  return {
    refresh: loadPlayers,
    destroy: () => {
      disposed = true;
      clearInterval(pollTimer);
      window.removeEventListener('resize', onResize);
    },
  };
}
