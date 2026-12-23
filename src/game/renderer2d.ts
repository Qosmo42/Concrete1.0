import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type ObstacleKind,
  type PigType,
  type PlatformKind,
  type ThemeId,
} from './types';

interface ThemePalette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sun: string;
  sunGlow: string;
  cloud: string;
  mtnFar: string;
  mtnCap: string;
  hillBack: string;
  hillFront: string;
  treeDark: string;
  treeLight: string;
  trunk: string;
  grassTop: string;
  grassEdge: string;
  dirtTop: string;
  dirtDeep: string;
  flower: string;
}

const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  meadow: {
    skyTop: '#248ae8',
    skyMid: '#6fc3fb',
    skyHorizon: '#e4f6ff',
    sun: '#fff5b8',
    sunGlow: 'rgba(255, 240, 150, 0.35)',
    cloud: '#ffffff',
    mtnFar: '#6b94ad',
    mtnCap: '#f3faff',
    hillBack: '#6eb342',
    hillFront: '#53982e',
    treeDark: '#2a722d',
    treeLight: '#42a046',
    trunk: '#6e4522',
    grassTop: '#71c636',
    grassEdge: '#4f9421',
    dirtTop: '#9c6638',
    dirtDeep: '#6c4221',
    flower: '#facc15',
  },
  canyon: {
    skyTop: '#3e5aa8',
    skyMid: '#c67d7d',
    skyHorizon: '#ffd59c',
    sun: '#ffe082',
    sunGlow: 'rgba(255, 190, 95, 0.38)',
    cloud: '#ffe7cc',
    mtnFar: '#994e3a',
    mtnCap: '#d98a5f',
    hillBack: '#c8723d',
    hillFront: '#a65529',
    treeDark: '#557235',
    treeLight: '#709042',
    trunk: '#5b3922',
    grassTop: '#d7934c',
    grassEdge: '#a8642c',
    dirtTop: '#8c4926',
    dirtDeep: '#5b2d16',
    flower: '#fb923c',
  },
  alpine: {
    skyTop: '#1f4f88',
    skyMid: '#5fa0d8',
    skyHorizon: '#e4f3ff',
    sun: '#fffbe0',
    sunGlow: 'rgba(225, 245, 255, 0.35)',
    cloud: '#f4faff',
    mtnFar: '#516e8a',
    mtnCap: '#ffffff',
    hillBack: '#4c845a',
    hillFront: '#386b47',
    treeDark: '#1c5230',
    treeLight: '#2e6f4a',
    trunk: '#5b3e26',
    grassTop: '#5ca86a',
    grassEdge: '#3e7d4b',
    dirtTop: '#7d6b5d',
    dirtDeep: '#4c4037',
    flower: '#e0f2fe',
  },
};

const MOUNTAIN_PEAKS: ReadonlyArray<readonly [number, number, number]> = [
  [120, 260, 210],
  [430, 320, 260],
  [760, 250, 220],
  [1080, 360, 280],
  [1420, 290, 240],
];

const TREE_POSITIONS: readonly number[] = [60, 170, 420, 560, 690, 1340, 1520, 1660];
const EYE_OFFSETS_BIRD: readonly number[] = [-5, 7];
const SIDE_SIGNS: readonly number[] = [-1, 1];

let cachedSkyTheme: ThemeId | null = null;
let cachedSkyH = -1;
let cachedSkyGrad: CanvasGradient | null = null;
let cachedDirtTheme: ThemeId | null = null;
let cachedDirtGrad: CanvasGradient | null = null;

export function drawSkyBackdrop(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  theme: ThemeId,
  time: number,
  camX: number,
): void {
  const pal = THEME_PALETTES[theme];
  if (cachedSkyTheme !== theme || cachedSkyH !== viewH || !cachedSkyGrad) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, pal.skyTop);
    grad.addColorStop(0.55, pal.skyMid);
    grad.addColorStop(1, pal.skyHorizon);
    cachedSkyGrad = grad;
    cachedSkyTheme = theme;
    cachedSkyH = viewH;
  }
  ctx.fillStyle = cachedSkyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  // Glowing sun
  const sunX = viewW * 0.78 - camX * 0.03;
  const sunY = viewH * (theme === 'canyon' ? 0.32 : 0.2);
  const glow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 130);
  glow.addColorStop(0, pal.sun);
  glow.addColorStop(0.32, pal.sunGlow);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy drifting clouds (parallax!)
  ctx.fillStyle = pal.cloud;
  for (let i = 0; i < 6; i++) {
    const base = (i * 310 + time * (10 + (i % 3) * 5) - camX * 0.08) % (viewW + 320);
    const cx = (base < -160 ? base + viewW + 320 : base) - 60;
    const cy = 72 + (i % 3) * 52;
    const s = 0.78 + (i % 3) * 0.2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.arc(28, -10, 32, 0, Math.PI * 2);
    ctx.arc(62, -2, 26, 0, Math.PI * 2);
    ctx.arc(-26, 4, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function drawWorldScenery(
  ctx: CanvasRenderingContext2D,
  theme: ThemeId,
  time: number,
  camX: number,
): void {
  const pal = THEME_PALETTES[theme];
  const gY = WORLD_2D.GROUND_Y;

  // Far mountain peaks (slow parallax)
  const mOff = camX * 0.35;
  ctx.fillStyle = pal.mtnFar;
  for (let i = 0; i < MOUNTAIN_PEAKS.length; i++) {
    const peak = MOUNTAIN_PEAKS[i];
    const px = peak[0];
    const h = peak[1];
    const w = peak[2];
    const x = px + mOff;
    ctx.beginPath();
    ctx.moveTo(x - w, gY);
    ctx.lineTo(x, gY - h);
    ctx.lineTo(x + w, gY);
    ctx.closePath();
    ctx.fill();

    // Snow / sunlit cap
    ctx.fillStyle = pal.mtnCap;
    ctx.beginPath();
    ctx.moveTo(x, gY - h);
    ctx.lineTo(x - w * 0.32, gY - h * 0.68);
    ctx.lineTo(x - w * 0.08, gY - h * 0.74);
    ctx.lineTo(x + w * 0.1, gY - h * 0.66);
    ctx.lineTo(x + w * 0.32, gY - h * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.mtnFar;
  }

  // Rolling back hills
  const hOff = camX * 0.18;
  ctx.fillStyle = pal.hillBack;
  ctx.beginPath();
  ctx.moveTo(-400, gY);
  for (let x = -400; x <= 2200; x += 40) {
    const y = gY - 82 - Math.sin((x - hOff) * 0.0042) * 48 - Math.cos((x - hOff) * 0.0085) * 20;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(2200, gY + 10);
  ctx.closePath();
  ctx.fill();

  // Iconic rotating windmill on background hill
  const wmX = 1430 + hOff * 0.2;
  const wmY = gY - 122;
  ctx.fillStyle = '#f5ede0';
  ctx.beginPath();
  ctx.moveTo(wmX - 28, wmY + 105);
  ctx.lineTo(wmX - 16, wmY);
  ctx.lineTo(wmX + 16, wmY);
  ctx.lineTo(wmX + 28, wmY + 105);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c2410c';
  ctx.beginPath();
  ctx.moveTo(wmX - 22, wmY + 2);
  ctx.lineTo(wmX, wmY - 28);
  ctx.lineTo(wmX + 22, wmY + 2);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(wmX, wmY + 12);
  ctx.rotate(time * 0.55);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = pal.trunk;
    ctx.fillRect(-3, 0, 6, 58);
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(3, 14, 15, 40);
  }
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rolling foreground hills
  ctx.fillStyle = pal.hillFront;
  ctx.beginPath();
  ctx.moveTo(-400, gY);
  for (let x = -400; x <= 2200; x += 40) {
    const y = gY - 34 - Math.sin(x * 0.0055 + 1.2) * 32 - Math.cos(x * 0.011) * 12;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(2200, gY + 10);
  ctx.closePath();
  ctx.fill();

  // Stylized background trees
  for (let i = 0; i < TREE_POSITIONS.length; i++) {
    const tx = TREE_POSITIONS[i];
    const scale = 0.78 + (i % 3) * 0.16;
    ctx.save();
    ctx.translate(tx, gY - 6);
    ctx.scale(scale, scale);

    ctx.fillStyle = pal.trunk;
    ctx.fillRect(-7, -54, 14, 58);

    if (theme === 'alpine' || i % 2 === 1) {
      for (let t = 0; t < 3; t++) {
        ctx.fillStyle = t % 2 === 0 ? pal.treeDark : pal.treeLight;
        ctx.beginPath();
        ctx.moveTo(0, -142 + t * 28);
        ctx.lineTo(-34 + t * 5, -72 + t * 26);
        ctx.lineTo(34 - t * 5, -72 + t * 26);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = pal.treeDark;
      ctx.beginPath();
      ctx.arc(0, -76, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.treeLight;
      ctx.beginPath();
      ctx.arc(-10, -84, 24, 0, Math.PI * 2);
      ctx.arc(16, -78, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Wooden ranch fence along the mid-lane
  ctx.fillStyle = '#8b5e36';
  ctx.fillRect(360, gY - 26, 360, 6);
  ctx.fillRect(360, gY - 14, 360, 6);
  for (let fx = 360; fx <= 720; fx += 60) {
    ctx.fillStyle = '#6f4826';
    ctx.fillRect(fx - 4, gY - 36, 8, 38);
  }

  // Solid layered ground + lush turf lip + wildflowers
  if (cachedDirtTheme !== theme || !cachedDirtGrad) {
    const dirtGrad = ctx.createLinearGradient(0, gY, 0, gY + 320);
    dirtGrad.addColorStop(0, pal.dirtTop);
    dirtGrad.addColorStop(1, pal.dirtDeep);
    cachedDirtGrad = dirtGrad;
    cachedDirtTheme = theme;
  }
  ctx.fillStyle = cachedDirtGrad;
  ctx.fillRect(-500, gY + 12, 2800, 420);

  // Subtle pebbles in soil
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let sx = -200; sx <= 1900; sx += 95) {
    ctx.beginPath();
    ctx.ellipse(sx, gY + 42 + ((sx * 7) % 28), 16, 7, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grass edge
  ctx.fillStyle = pal.grassEdge;
  ctx.fillRect(-500, gY + 4, 2800, 14);
  ctx.fillStyle = pal.grassTop;
  ctx.fillRect(-500, gY - 2, 2800, 12);

  // Crisp grass blades & little wildflowers along the ground
  for (let gx = -240; gx <= 1850; gx += 48) {
    ctx.fillStyle = pal.grassTop;
    ctx.beginPath();
    ctx.moveTo(gx, gY + 2);
    ctx.lineTo(gx + 5, gY - 9);
    ctx.lineTo(gx + 10, gY + 2);
    ctx.fill();

    if (gx % 144 === 0) {
      ctx.fillStyle = pal.flower;
      ctx.beginPath();
      ctx.arc(gx + 18, gY - 4, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawSlingshotBack(
  ctx: CanvasRenderingContext2D,
  pouchX: number,
  pouchY: number,
  pullRatio = 0,
): void {
  const sx = WORLD_2D.SLING_X;
  const gY = WORLD_2D.GROUND_Y;
  const clampedPull = Math.max(0, Math.min(1, pullRatio));
  const bandW = 10 - clampedPull * 4.4;
  const anchorX = sx + 20;
  const anchorY = WORLD_2D.POUCH_Y - 4;
  const midX = (anchorX + pouchX) * 0.5;
  const midY = (anchorY + pouchY) * 0.5 + clampedPull * 5.5;

  // Contact shadow mound
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.ellipse(sx, gY + 4, 42, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back prong (slightly darker for 2D depth)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#3b210e';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(sx + 6, gY - 76);
  ctx.lineTo(sx + 20, WORLD_2D.POUCH_Y - 2);
  ctx.stroke();

  ctx.strokeStyle = '#603519';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(sx + 6, gY - 76);
  ctx.lineTo(sx + 20, WORLD_2D.POUCH_Y - 2);
  ctx.stroke();

  // Brass band tip
  ctx.fillStyle = '#d4a04a';
  ctx.fillRect(sx + 11, WORLD_2D.POUCH_Y - 8, 18, 8);

  // Back elastic band (thins & curves with tension!)
  ctx.strokeStyle = clampedPull > 0.72 ? '#451f10' : '#2b190f';
  ctx.lineWidth = bandW;
  ctx.beginPath();
  ctx.moveTo(anchorX, anchorY);
  ctx.quadraticCurveTo(midX, midY, pouchX, pouchY);
  ctx.stroke();
  if (clampedPull > 0.2) {
    ctx.strokeStyle = `rgba(255, 224, 178, ${0.18 + clampedPull * 0.24})`;
    ctx.lineWidth = Math.max(1.2, bandW * 0.28);
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY - 1);
    ctx.quadraticCurveTo(midX, midY - 1.5, pouchX, pouchY - 1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSlingshotFront(
  ctx: CanvasRenderingContext2D,
  pouchX: number,
  pouchY: number,
  pullRatio = 0,
): void {
  const sx = WORLD_2D.SLING_X;
  const gY = WORLD_2D.GROUND_Y;
  const clampedPull = Math.max(0, Math.min(1, pullRatio));
  const bandW = 10 - clampedPull * 4.4;
  const anchorX = sx - 18;
  const anchorY = WORLD_2D.POUCH_Y - 4;
  const endX = pouchX - 3;
  const midX = (anchorX + endX) * 0.5;
  const midY = (anchorY + pouchY) * 0.5 + clampedPull * 5.5;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Leather pouch hugging & stretching slightly around the bird
  ctx.save();
  ctx.translate(pouchX - 3, pouchY);
  if (clampedPull > 0.08) {
    const tilt = Math.atan2(WORLD_2D.POUCH_Y - pouchY, Math.max(8, WORLD_2D.SLING_X - pouchX));
    ctx.rotate(tilt * 0.65);
    ctx.scale(1 - clampedPull * 0.14, 1 + clampedPull * 0.12);
  }
  ctx.fillStyle = '#5c3317';
  ctx.strokeStyle = '#2d180a';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-7, -11, 14, 22, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Front elastic band (deforms smoothly & catches rubber sheen under load)
  ctx.strokeStyle = clampedPull > 0.72 ? '#5c2814' : '#3d2214';
  ctx.lineWidth = bandW;
  ctx.beginPath();
  ctx.moveTo(anchorX, anchorY);
  ctx.quadraticCurveTo(midX, midY, endX, pouchY);
  ctx.stroke();
  if (clampedPull > 0.18) {
    ctx.strokeStyle =
      clampedPull > 0.85
        ? `rgba(254, 202, 202, ${0.26 + clampedPull * 0.25})`
        : `rgba(255, 228, 196, ${0.2 + clampedPull * 0.26})`;
    ctx.lineWidth = Math.max(1.2, bandW * 0.28);
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY - 1);
    ctx.quadraticCurveTo(midX, midY - 1.5, endX, pouchY - 1);
    ctx.stroke();
  }

  // Stone base collar
  ctx.fillStyle = '#7c8b99';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(sx - 28, gY - 14, 56, 18, 6);
  ctx.fill();
  ctx.stroke();

  // Main oak trunk + front fork
  ctx.strokeStyle = '#3b210e';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(sx, gY - 10);
  ctx.lineTo(sx, gY - 78);
  ctx.lineTo(sx - 18, WORLD_2D.POUCH_Y - 2);
  ctx.stroke();

  ctx.strokeStyle = '#8b5228';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(sx, gY - 10);
  ctx.lineTo(sx, gY - 78);
  ctx.lineTo(sx - 18, WORLD_2D.POUCH_Y - 2);
  ctx.stroke();

  // Warm bark highlight
  ctx.strokeStyle = 'rgba(255, 220, 175, 0.25)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(sx - 4, gY - 16);
  ctx.lineTo(sx - 4, gY - 78);
  ctx.lineTo(sx - 21, WORLD_2D.POUCH_Y - 2);
  ctx.stroke();

  // Brass wraps
  ctx.fillStyle = '#eab308';
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 2;
  ctx.fillRect(sx - 27, WORLD_2D.POUCH_Y - 8, 19, 8);
  ctx.strokeRect(sx - 27, WORLD_2D.POUCH_Y - 8, 19, 8);
  ctx.fillRect(sx - 15, gY - 78, 30, 9);
  ctx.strokeRect(sx - 15, gY - 78, 30, 9);

  ctx.restore();
}

export function drawTerrainPlatform2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: PlatformKind,
  theme: ThemeId,
  opts?: {
    detached?: boolean;
    anchorY?: number;
    topY?: number;
    time?: number;
    motionAxis?: 'x' | 'y';
  },
): void {
  const pal = THEME_PALETTES[theme];
  const hw = w / 2;
  const hh = h / 2;

  ctx.save();
  if (kind === 'moving') {
    // Riveted steel floating lift chassis with amber chevron rails & glowing thrusters
    const grad = ctx.createLinearGradient(0, -hh, 0, hh);
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 7);
    ctx.fill();
    ctx.stroke();

    // Caution amber trim bar
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-hw + 8, -hh + 3, w - 16, 6);
    ctx.fillStyle = 'rgba(15,23,42,0.45)';
    for (let sx = -hw + 14; sx < hw - 14; sx += 20) {
      ctx.fillRect(sx, -hh + 3, 8, 6);
    }

    // Center rivets
    ctx.fillStyle = '#cbd5e1';
    for (let rx = -hw + 14; rx <= hw - 14; rx += Math.max(24, w / 4)) {
      ctx.beginPath();
      ctx.arc(rx, 4, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft pulsing thruster glows beneath moving platform
    const pulse = 0.72 + 0.28 * Math.sin((opts?.time ?? 0) * 10);
    ctx.fillStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
    for (const tx of [-hw * 0.58, hw * 0.58]) {
      ctx.beginPath();
      ctx.ellipse(tx, hh + 6, 12, 8 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(224, 242, 254, ${0.7 * pulse})`;
      ctx.beginPath();
      ctx.ellipse(tx, hh + 3, 6, 4 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
    }
    ctx.restore();
    return;
  }

  if (kind === 'suspended') {
    // Timber & iron cargo platform hung by twin steel cables
    const cableLen =
      opts?.anchorY !== undefined && opts?.topY !== undefined
        ? Math.max(20, opts.topY - opts.anchorY)
        : 220;
    if (!opts?.detached) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      for (const cx of [-hw * 0.68, hw * 0.68]) {
        ctx.beginPath();
        ctx.moveTo(cx, -hh);
        ctx.lineTo(cx, -hh - cableLen);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - 1, -hh);
        ctx.lineTo(cx - 1, -hh - cableLen);
        ctx.stroke();

        // Anchor shackle bolt at top of deck
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#1f2937';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, -hh + 1, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 4;
      }
    }

    const grad = ctx.createLinearGradient(0, -hh, 0, hh);
    grad.addColorStop(0, '#c08446');
    grad.addColorStop(1, '#78481d');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#291a0d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Metal corner brackets
    ctx.fillStyle = '#475569';
    ctx.fillRect(-hw + 1, -hh + 1, 10, h - 2);
    ctx.fillRect(hw - 11, -hh + 1, 10, h - 2);

    ctx.restore();
    return;
  }

  if (kind === 'island') {
    const grad = ctx.createLinearGradient(0, -hh, 0, hh + 18);
    grad.addColorStop(0, pal.dirtTop);
    grad.addColorStop(1, pal.dirtDeep);
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#3b210e';
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw + 2, -hh + 4);
    ctx.lineTo(hw - 2, -hh + 4);
    ctx.lineTo(hw - 12, hh - 4);
    ctx.lineTo(hw * 0.35, hh + 8);
    ctx.lineTo(0, hh + 20);
    ctx.lineTo(-hw * 0.35, hh + 8);
    ctx.lineTo(-hw + 12, hh - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Layered soil strata lines & pebbles
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-hw + 14, -hh + h * 0.42);
    ctx.lineTo(hw - 14, -hh + h * 0.38);
    ctx.moveTo(-hw + 22, -hh + h * 0.72);
    ctx.lineTo(hw - 22, -hh + h * 0.68);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(-hw * 0.32, 0, 10, 5, 0.2, 0, Math.PI * 2);
    ctx.ellipse(hw * 0.28, 6, 8, 4.5, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(0, -hh, 0, hh);
    grad.addColorStop(0, pal.dirtTop);
    grad.addColorStop(1, pal.dirtDeep);
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#3b210e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Stepped earth brick seams
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 2;
    const rows = Math.max(1, Math.floor(h / 26));
    for (let r = 1; r < rows; r++) {
      const ry = -hh + (r * h) / rows;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, ry);
      ctx.lineTo(hw - 4, ry);
      ctx.stroke();
    }
    const cols = Math.max(2, Math.floor(w / 54));
    for (let c = 1; c < cols; c++) {
      const cx = -hw + (c * w) / cols;
      ctx.beginPath();
      ctx.moveTo(cx, -hh + 10);
      ctx.lineTo(cx, hh - 4);
      ctx.stroke();
    }
  }

  // Overhanging lush turf cap
  ctx.fillStyle = pal.grassEdge;
  ctx.beginPath();
  ctx.roundRect(-hw - 4, -hh - 2, w + 8, 13, 5);
  ctx.fill();
  ctx.fillStyle = pal.grassTop;
  ctx.beginPath();
  ctx.roundRect(-hw - 4, -hh - 5, w + 8, 9, 4);
  ctx.fill();

  // Crisp grass blades along the top lip
  ctx.fillStyle = pal.grassTop;
  for (let gx = -hw + 8; gx <= hw - 12; gx += 22) {
    ctx.beginPath();
    ctx.moveTo(gx, -hh - 2);
    ctx.lineTo(gx + 4, -hh - 10);
    ctx.lineTo(gx + 8, -hh - 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawObstacle2D(
  ctx: CanvasRenderingContext2D,
  kind: ObstacleKind,
  opts: { r?: number; w?: number; h?: number; bounceTimer?: number },
): void {
  ctx.save();
  if (kind === 'bumper') {
    const r = opts.r ?? 24;
    const bounce = opts.bounceTimer && opts.bounceTimer > 0 ? Math.sin(opts.bounceTimer * 28) * 0.22 : 0;
    ctx.scale(1 + bounce, 1 - bounce);

    ctx.fillStyle = 'rgba(15,23,42,0.28)';
    ctx.beginPath();
    ctx.arc(0, 4, r + 2, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.15, 0, 0, r);
    grad.addColorStop(0, '#fbcfe8');
    grad.addColorStop(0.55, '#ec4899');
    grad.addColorStop(1, '#9d174d');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#831843';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bouncy star ring
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const w = opts.w ?? 24;
    const h = opts.h ?? 150;
    const hw = w / 2;
    const hh = h / 2;
    const grad = ctx.createLinearGradient(-hw, 0, hw, 0);
    grad.addColorStop(0, '#475569');
    grad.addColorStop(0.35, '#94a3b8');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Diagonal hazard cap & steel rivets
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-hw + 2, -hh + 4, w - 4, 10);
    ctx.fillStyle = '#e2e8f0';
    for (let ry = -hh + 26; ry <= hh - 16; ry += 28) {
      ctx.beginPath();
      ctx.arc(-hw * 0.35, ry, 2.2, 0, Math.PI * 2);
      ctx.arc(hw * 0.35, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawWindStreaks(
  ctx: CanvasRenderingContext2D,
  windX: number,
  time: number,
): void {
  if (Math.abs(windX) < 0.00004) return;
  const dir = windX > 0 ? 1 : -1;
  const strength = Math.min(1, Math.abs(windX) / 0.0003);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.18 + strength * 0.24})`;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const speed = 150 + strength * 240 + (i % 3) * 45;
    const rawX = (i * 210 + time * speed * dir) % 1900;
    const x = rawX < -200 ? rawX + 1900 : rawX;
    const y = 95 + (i % 5) * 95 + Math.sin(time * 2 + i) * 14;
    const len = 42 + strength * 44;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5 * dir, y - 5, x + len * dir, y + 2);
    ctx.stroke();
  }
  ctx.restore();
}

function traceBlockPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shape: BlockShape,
  radius = 3,
): void {
  const hw = w / 2;
  const hh = h / 2;
  ctx.beginPath();
  if (shape === 'triangle') {
    ctx.moveTo(-hw, hh);
    ctx.lineTo(0, -hh);
    ctx.lineTo(hw, hh);
    ctx.closePath();
  } else if (shape === 'wedge_l') {
    ctx.moveTo(-hw, hh);
    ctx.lineTo(-hw, -hh);
    ctx.lineTo(hw, hh);
    ctx.closePath();
  } else if (shape === 'wedge_r') {
    ctx.moveTo(-hw, hh);
    ctx.lineTo(hw, -hh);
    ctx.lineTo(hw, hh);
    ctx.closePath();
  } else {
    ctx.roundRect(-hw, -hh, w, h, radius);
  }
}

export function drawBlock2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  material: BlockMaterial,
  damageStage: 0 | 1 | 2,
  flash = 0,
  time = 0,
  shape: BlockShape = 'rect',
): void {
  const hw = w / 2;
  const hh = h / 2;

  ctx.save();
  if (shape !== 'rect') {
    // Clip internal detail/cracks cleanly inside triangle & wedge silhouettes
    traceBlockPath(ctx, w, h, shape);
    ctx.save();
    ctx.clip();
  }

  if (material === 'glass') {
    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, damageStage === 2 ? 'rgba(240,249,255,0.92)' : 'rgba(224,247,255,0.88)');
    grad.addColorStop(0.5, damageStage === 2 ? 'rgba(186,230,253,0.8)' : 'rgba(125,211,252,0.68)');
    grad.addColorStop(1, 'rgba(56,189,248,0.84)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = damageStage === 2 ? '#e0f2fe' : '#0284c7';
    ctx.lineWidth = 2.5;
    traceBlockPath(ctx, w, h, shape, 3);
    ctx.fill();
    if (shape === 'rect') ctx.stroke();

    // Specular shine stripe
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 2);
    ctx.lineTo(-hw + Math.min(w * 0.42, 16), -hh + 2);
    ctx.lineTo(-hw + 2, -hh + Math.min(h * 0.42, 18));
    ctx.closePath();
    ctx.fill();
  } else if (material === 'stone') {
    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, damageStage === 2 ? '#94a3b8' : '#b8c4cf');
    grad.addColorStop(1, damageStage === 2 ? '#475569' : '#738190');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.8;
    traceBlockPath(ctx, w, h, shape, 4);
    ctx.fill();
    if (shape === 'rect') ctx.stroke();

    if (shape === 'rect') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-hw + 4, -hh + 4, Math.max(2, w - 8), Math.max(2, h - 8));
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (shape === 'wedge_l') {
        ctx.moveTo(-hw + 4, -hh + 10);
        ctx.lineTo(hw - 10, hh - 4);
      } else if (shape === 'wedge_r') {
        ctx.moveTo(hw - 4, -hh + 10);
        ctx.lineTo(-hw + 10, hh - 4);
      } else {
        ctx.moveTo(0, -hh + 8);
        ctx.lineTo(-hw + 10, hh - 4);
      }
      ctx.stroke();
    }
  } else if (material === 'tnt') {
    const pulse = damageStage >= 1 ? 0.5 + 0.5 * Math.sin(time * 22) : 0;
    if (damageStage >= 1) {
      ctx.strokeStyle = `rgba(251, 146, 60, ${0.45 + pulse * 0.45})`;
      ctx.lineWidth = 6 + pulse * 3;
      ctx.beginPath();
      ctx.roundRect(-hw - 2, -hh - 2, w + 4, h + 4, 7);
      ctx.stroke();
    }
    ctx.fillStyle = damageStage >= 1 && pulse > 0.5 ? '#ef4444' : '#dc2626';
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-hw + 3, -10, w - 6, 20);
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 14px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TNT', 0, 1);

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(-hw + 6, -hh + 6, 2.2, 0, Math.PI * 2);
    ctx.moveTo(hw - 3.8, -hh + 6);
    ctx.arc(hw - 6, -hh + 6, 2.2, 0, Math.PI * 2);
    ctx.moveTo(-hw + 8.2, hh - 6);
    ctx.arc(-hw + 6, hh - 6, 2.2, 0, Math.PI * 2);
    ctx.moveTo(hw - 3.8, hh - 6);
    ctx.arc(hw - 6, hh - 6, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (material === 'barrel') {
    // Volatile steel explosive hazard barrel (red drum, yellow hazard band, dark hoops)
    const pulse = damageStage >= 1 ? 0.5 + 0.5 * Math.sin(time * 24) : 0;
    if (damageStage >= 1) {
      ctx.strokeStyle = `rgba(249, 115, 22, ${0.45 + pulse * 0.45})`;
      ctx.lineWidth = 6 + pulse * 3;
      ctx.beginPath();
      ctx.roundRect(-hw - 2, -hh - 2, w + 4, h + 4, 8);
      ctx.stroke();
    }
    const grad = ctx.createLinearGradient(-hw, 0, hw, 0);
    grad.addColorStop(0, '#991b1b');
    grad.addColorStop(0.32, '#ef4444');
    grad.addColorStop(0.68, '#dc2626');
    grad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Yellow hazard belly stripe
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-hw + 2, -9, w - 4, 18);
    // Steel ribs
    ctx.fillStyle = '#334155';
    ctx.fillRect(-hw - 1, -hh + 6, w + 2, 4.5);
    ctx.fillRect(-hw - 1, hh - 10.5, w + 2, 4.5);

    // Hazard flame diamond
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    grad.addColorStop(0, damageStage === 2 ? '#c88340' : '#dfa05c');
    grad.addColorStop(0.5, damageStage === 2 ? '#b06a2c' : '#c9843e');
    grad.addColorStop(1, damageStage === 2 ? '#8a4d1e' : '#ae6c2e');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#5c3412';
    ctx.lineWidth = 2.6;
    traceBlockPath(ctx, w, h, shape, 3);
    ctx.fill();
    if (shape === 'rect') ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 228, 181, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (w > h) {
      ctx.moveTo(-hw + 6, -hh + 5);
      ctx.lineTo(hw - 6, -hh + 5);
    } else {
      ctx.moveTo(-hw + 5, -hh + 6);
      ctx.lineTo(-hw + 5, hh - 6);
    }
    ctx.stroke();

    if (shape === 'rect') {
      ctx.fillStyle = '#4a2b12';
      ctx.beginPath();
      ctx.arc(-hw + 5, -hh + 5, 1.8, 0, Math.PI * 2);
      ctx.moveTo(hw - 3.2, -hh + 5);
      ctx.arc(hw - 5, -hh + 5, 1.8, 0, Math.PI * 2);
      ctx.moveTo(-hw + 6.8, hh - 5);
      ctx.arc(-hw + 5, hh - 5, 1.8, 0, Math.PI * 2);
      ctx.moveTo(hw - 3.2, hh - 5);
      ctx.arc(hw - 5, hh - 5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distinctive material-specific 3-stage damage visuals
  if (damageStage >= 1 && (material === 'tnt' || material === 'barrel')) {
    const sparkR = 4.5 + Math.sin(time * 32) * 2;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.quadraticCurveTo(5, -hh - 9, 10, -hh - 12);
    ctx.stroke();
    ctx.fillStyle = damageStage === 2 ? '#ef4444' : '#fb923c';
    ctx.beginPath();
    ctx.arc(10, -hh - 12, sparkR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(10, -hh - 12, sparkR * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else if (damageStage >= 1 && material === 'glass') {
    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = damageStage === 2 ? 2.2 : 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.55, -hh * 0.65);
    ctx.lineTo(0, 0);
    ctx.lineTo(hw * 0.6, hh * 0.5);
    ctx.moveTo(hw * 0.45, -hh * 0.55);
    ctx.lineTo(0, 0);
    ctx.lineTo(-hw * 0.5, hh * 0.62);
    if (damageStage === 2) {
      ctx.moveTo(-hw * 0.88, -hh * 0.15);
      ctx.lineTo(hw * 0.15, -hh * 0.12);
      ctx.lineTo(hw * 0.86, -hh * 0.25);
      ctx.moveTo(-hw * 0.18, hh * 0.88);
      ctx.lineTo(hw * 0.22, hh * 0.22);
      ctx.lineTo(hw * 0.72, hh * 0.82);
    }
    ctx.stroke();
  } else if (damageStage >= 1 && material === 'stone') {
    ctx.strokeStyle = 'rgba(15,23,42,0.88)';
    ctx.lineWidth = damageStage === 2 ? 2.8 : 2.1;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.3, -hh * 0.25);
    ctx.lineTo(-hw * 0.04, hh * 0.08);
    ctx.lineTo(hw * 0.24, hh * 0.32);
    ctx.lineTo(hw * 0.42, hh * 0.78);
    ctx.moveTo(-hw * 0.04, hh * 0.08);
    ctx.lineTo(-hw * 0.46, hh * 0.5);
    if (damageStage === 2) {
      ctx.moveTo(hw * 0.55, -hh * 0.3);
      ctx.lineTo(hw * 0.14, hh * 0.15);
      ctx.lineTo(hw * 0.72, hh * 0.35);
      // Chipped stone edge notch
      ctx.fillStyle = 'rgba(15,23,42,0.45)';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(-hw + Math.min(12, w * 0.3), -hh);
      ctx.lineTo(-hw, -hh + Math.min(10, h * 0.3));
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();
  } else if (damageStage >= 1) {
    ctx.strokeStyle = 'rgba(42,22,8,0.88)';
    ctx.lineWidth = damageStage === 2 ? 2.8 : 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (w > h) {
      ctx.moveTo(-hw * 0.68, -hh * 0.25);
      ctx.lineTo(-hw * 0.1, 0);
      ctx.lineTo(hw * 0.52, -hh * 0.15);
      if (damageStage === 2) {
        ctx.moveTo(-hw * 0.35, hh * 0.62);
        ctx.lineTo(hw * 0.15, hh * 0.15);
        ctx.lineTo(hw * 0.72, hh * 0.52);
        ctx.moveTo(-hw * 0.08, -hh);
        ctx.lineTo(hw * 0.08, 0);
        ctx.lineTo(-hw * 0.05, hh);
      }
    } else {
      ctx.moveTo(-hw * 0.15, -hh * 0.72);
      ctx.lineTo(hw * 0.12, -hh * 0.12);
      ctx.lineTo(-hw * 0.1, hh * 0.56);
      if (damageStage === 2) {
        ctx.moveTo(hw * 0.42, -hh * 0.45);
        ctx.lineTo(0, hh * 0.15);
        ctx.lineTo(hw * 0.48, hh * 0.72);
        ctx.moveTo(-hw, hh * 0.08);
        ctx.lineTo(0, -hh * 0.04);
        ctx.lineTo(hw, hh * 0.14);
      }
    }
    ctx.stroke();
  }

  if (flash > 0) {
    ctx.globalAlpha = Math.min(0.65, flash * 6.5);
    ctx.fillStyle = '#ffffff';
    traceBlockPath(ctx, w, h, shape, 3);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (shape !== 'rect') {
    ctx.restore();
    // Crisp outer border on polygon shapes
    ctx.strokeStyle =
      material === 'glass'
        ? damageStage === 2
          ? '#e0f2fe'
          : '#0284c7'
        : material === 'stone'
          ? '#334155'
          : '#5c3412';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    traceBlockPath(ctx, w, h, shape);
    ctx.stroke();
  }
  ctx.restore();
}

export type BirdExpression = 'idle' | 'aiming' | 'flying' | 'ability' | 'hurt' | 'victory';

export interface BirdAnimOpts {
  aimPower?: number;
  flying?: boolean;
  abilityReady?: boolean;
  abilityUsed?: boolean;
  fuseUrgent?: boolean;
  isEgg?: boolean;
  inflated?: boolean;
  expression?: BirdExpression;
  launchStretch?: number;
  abilityPulse?: number;
}

const BIRD_BODY_COLORS: Record<BirdType, [string, string, string]> = {
  red: ['#ff6b6b', '#dc2626', '#991b1b'],
  chuck: ['#fef08a', '#facc15', '#ca8a04'],
  bomb: ['#64748b', '#1e293b', '#0f172a'],
  blues: ['#7dd3fc', '#0ea5e9', '#0369a1'],
  matilda: ['#ffffff', '#f1f5f9', '#cbd5e1'],
  terence: ['#dc2626', '#991b1b', '#450a0a'],
  hal: ['#4ade80', '#16a34a', '#14532d'],
  bubbles: ['#fdba74', '#f97316', '#c2410c'],
  stella: ['#f9a8d4', '#ec4899', '#9d174d'],
  silver: ['#e2e8f0', '#94a3b8', '#475569'],
};

const BIRD_TAIL_COLORS: Record<BirdType, string> = {
  red: '#111827',
  chuck: '#111827',
  bomb: '#0f172a',
  blues: '#0369a1',
  matilda: '#1e293b',
  terence: '#450a0a',
  hal: '#14532d',
  bubbles: '#7c2d12',
  stella: '#be185d',
  silver: '#334155',
};

const BIRD_BELLY_COLORS: Record<BirdType, string> = {
  red: '#fdecc8',
  chuck: '#fef9c3',
  bomb: '#64748b',
  blues: '#e0f2fe',
  matilda: '#f8fafc',
  terence: '#fecaca',
  hal: '#dcfce7',
  bubbles: '#ffedd5',
  stella: '#fce7f3',
  silver: '#f1f5f9',
};

export function drawBird2D(
  ctx: CanvasRenderingContext2D,
  type: BirdType,
  time = 0,
  opts?: BirdAnimOpts,
): void {
  const aimPower = opts?.aimPower ?? 0;
  const flying = opts?.flying ?? false;
  const abilityReady = opts?.abilityReady ?? false;
  const abilityUsed = opts?.abilityUsed ?? false;
  const fuseUrgent = opts?.fuseUrgent ?? false;
  const isEgg = opts?.isEgg ?? false;
  const inflated = opts?.inflated ?? false;
  const launchStretch = opts?.launchStretch ?? 0;
  const abilityPulse = opts?.abilityPulse ?? 0;
  const expression: BirdExpression =
    opts?.expression ??
    (flying ? (abilityPulse > 0 ? 'ability' : 'flying') : aimPower > 0 ? 'aiming' : 'idle');

  // Matilda's explosive egg bomb
  if (isEgg) {
    ctx.save();
    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-4, -5, 5, 7, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const baseR = BIRD_META[type].radius;
  const inflateBounce =
    inflated && abilityPulse > 0 ? 1 + Math.sin(abilityPulse * Math.PI * 3) * 0.22 * abilityPulse : 1;
  const r = inflated ? baseR * 2.15 * inflateBounce : baseR;

  ctx.save();

  // Snappy launch & ability activation squash-and-stretch pose
  if (launchStretch > 0.01) {
    const sx = 1 + launchStretch * 0.28;
    const sy = 1 - launchStretch * 0.2;
    ctx.scale(sx, sy);
  } else if (abilityPulse > 0.01) {
    if (type === 'chuck') {
      ctx.scale(1 + abilityPulse * 0.34, 1 - abilityPulse * 0.22);
    } else if (type === 'terence' || type === 'silver') {
      ctx.scale(1 - abilityPulse * 0.16, 1 + abilityPulse * 0.24);
    } else if (type === 'red') {
      const puff = 1 + abilityPulse * 0.22;
      ctx.scale(puff, puff);
    } else if (type === 'stella' || type === 'hal') {
      ctx.rotate(Math.sin(abilityPulse * Math.PI * 4) * 0.22 * abilityPulse);
    } else if (type === 'matilda') {
      ctx.scale(1 - abilityPulse * 0.12, 1 + abilityPulse * 0.18);
    }
  }

  // Ability-ready aura ring when airborne & untapped
  if (flying && abilityReady) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 14);
    ctx.save();
    ctx.strokeStyle = `${BIRD_META[type].accent}${Math.round((0.48 + pulse * 0.4) * 255)
      .toString(16)
      .padStart(2, '0')}`;
    ctx.lineWidth = 3 + pulse * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 9 + pulse * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Distinct post-ability visual identity per movie bird
  if (flying && abilityUsed && type === 'chuck') {
    const coneGrad = ctx.createLinearGradient(-r - 52, 0, r * 0.6, 0);
    coneGrad.addColorStop(0, 'rgba(250, 204, 21, 0)');
    coneGrad.addColorStop(0.7, 'rgba(253, 224, 71, 0.38)');
    coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0.75)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(r + 14, 2);
    ctx.lineTo(-r - 48, -24);
    ctx.lineTo(-r - 36, 0);
    ctx.lineTo(-r - 48, 24);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.94)';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r - 8, -10);
    ctx.lineTo(-r - 40, -18);
    ctx.moveTo(-r - 10, 0);
    ctx.lineTo(-r - 48, 0);
    ctx.moveTo(-r - 8, 10);
    ctx.lineTo(-r - 40, 18);
    ctx.stroke();
  } else if (flying && abilityUsed && (type === 'terence' || type === 'silver')) {
    const auraColor = type === 'silver' ? 'rgba(186, 230, 253,' : 'rgba(251, 191, 36,';
    const slamGrad = ctx.createRadialGradient(0, 4, r * 0.4, 0, 4, r + 18);
    slamGrad.addColorStop(0, `${auraColor} 0.38)`);
    slamGrad.addColorStop(1, `${auraColor} 0)`);
    ctx.fillStyle = slamGrad;
    ctx.beginPath();
    ctx.arc(0, 4, r + 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = type === 'silver' ? 'rgba(224,242,254,0.92)' : 'rgba(253,230,138,0.92)';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r - 4);
    ctx.lineTo(-r * 0.78, -r - 36);
    ctx.moveTo(0, -r - 10);
    ctx.lineTo(0, -r - 44);
    ctx.moveTo(r * 0.78, -r - 4);
    ctx.lineTo(r * 0.78, -r - 36);
    ctx.stroke();
  } else if (flying && abilityUsed && type === 'hal') {
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 11, time * 12, time * 12 + Math.PI * 1.5);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (flying && abilityUsed && type === 'stella') {
    ctx.strokeStyle = 'rgba(249, 168, 212, 0.85)';
    ctx.fillStyle = 'rgba(251, 207, 232, 0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (flying && abilityUsed && type === 'blues') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-r - 6, -6);
    ctx.lineTo(-r - 24, -10);
    ctx.moveTo(-r - 6, 6);
    ctx.lineTo(-r - 24, 10);
    ctx.stroke();
  } else if (flying && fuseUrgent && type === 'bomb') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 34);
    ctx.save();
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.45 + pulse * 0.45})`;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 14 + pulse * 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (flying && type === 'red') {
    if (abilityUsed) {
      // Battle cry crimson sonic arcs bursting forward
      const wave = abilityPulse > 0 ? 1 - abilityPulse : 0.6;
      ctx.strokeStyle = `rgba(248, 113, 113, ${abilityPulse > 0 ? 0.92 : 0.55})`;
      ctx.lineWidth = abilityPulse > 0 ? 4.5 : 3;
      ctx.lineCap = 'round';
      for (let w = 0; w < 2; w++) {
        ctx.beginPath();
        ctx.arc(r * 0.4, 0, r + 10 + w * 12 + wave * 18, -0.7, 0.7);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.65)';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r - 8, -7);
      ctx.lineTo(-r - 22, -9);
      ctx.moveTo(-r - 8, 7);
      ctx.lineTo(-r - 22, 9);
      ctx.stroke();
    }
  } else if (flying && abilityUsed && type === 'matilda') {
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 8, Math.PI * 0.25, Math.PI * 1.1);
    ctx.stroke();
  }

  // Pull tension wobble when stretched near max
  if (aimPower > 0.72) {
    const jitter = (aimPower - 0.72) * 5;
    ctx.translate(Math.sin(time * 58) * jitter, Math.cos(time * 64) * jitter * 0.6);
  }

  const flutter = flying
    ? Math.sin(time * 28) * 0.16
    : aimPower > 0
      ? Math.sin(time * 16) * 0.08
      : Math.sin(time * 4.5) * 0.05;

  // Tail feathers (at -X)
  ctx.fillStyle = BIRD_TAIL_COLORS[type];
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    ctx.save();
    ctx.rotate(i * 0.28 + flutter);
    ctx.beginPath();
    ctx.roundRect(-r - 11, -3.5, 15, 7, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Distinctive top crests / fuse
  const [cLight, cMain, cDark] = BIRD_BODY_COLORS[type];
  if (type === 'bomb') {
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -r + 2);
    ctx.quadraticCurveTo(4, -r - 12, -4, -r - 16);
    ctx.stroke();
    const sparkSpeed = fuseUrgent ? 38 : 18;
    const sparkBase = fuseUrgent ? 8.5 : 5;
    const pulse = sparkBase + Math.sin(time * sparkSpeed) * (fuseUrgent ? 3 : 2);
    ctx.fillStyle = fuseUrgent ? '#ef4444' : '#f97316';
    ctx.beginPath();
    ctx.arc(-4, -r - 17, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-4, -r - 17, pulse * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'matilda') {
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-4, -r - 4, 5, 9, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, -r - 5, 5, 9, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (type === 'silver') {
    ctx.fillStyle = cDark;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -r + 3);
    ctx.quadraticCurveTo(-2, -r - 14, 10, -r - 8);
    ctx.quadraticCurveTo(2, -r - 3, 4, -r + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (type === 'bubbles') {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(-3, -r + 2);
    ctx.lineTo(-1, -r - 9);
    ctx.lineTo(3, -r + 1);
    ctx.lineTo(7, -r - 7);
    ctx.lineTo(8, -r + 3);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'stella') {
    ctx.fillStyle = '#f472b6';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-5, -r - 4, 6, 10, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(2, -r - 6, 5, 9, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = cMain;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-4, -r - 4, 5, 9, -0.35 + flutter * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, -r - 2, 4, 7, 0.25 + flutter * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Main body silhouette
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = '#0f172a';
  if (type === 'chuck') {
    // Iconic triangular yellow body
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, cLight);
    g.addColorStop(0.55, cMain);
    g.addColorStop(1, cDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.18);
    ctx.quadraticCurveTo(r * 0.9, r * 0.1, r * 1.05, r * 0.86);
    ctx.quadraticCurveTo(0, r * 1.08, -r * 1.05, r * 0.86);
    ctx.quadraticCurveTo(-r * 0.88, r * 0.08, 0, -r * 1.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (type === 'matilda') {
    // Plump oval white hen
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.15, 0, 0, r * 1.15);
    g.addColorStop(0, cLight);
    g.addColorStop(1, cDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.94, r * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.15, 0, 0, r * 1.1);
    if (type === 'bomb' && fuseUrgent && Math.sin(time * 32) > 0) {
      grad.addColorStop(0, '#fb923c');
      grad.addColorStop(1, '#7f1d1d');
    } else {
      grad.addColorStop(0, cLight);
      grad.addColorStop(0.6, cMain);
      grad.addColorStop(1, cDark);
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Soft belly patch
  ctx.fillStyle = BIRD_BELLY_COLORS[type];
  ctx.beginPath();
  ctx.ellipse(3, r * 0.56, r * 0.62, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stella rosy cheeks / Matilda pink cheeks
  if (type === 'stella' || type === 'matilda') {
    ctx.fillStyle = type === 'stella' ? 'rgba(244,114,182,0.55)' : 'rgba(251,113,133,0.45)';
    ctx.beginPath();
    ctx.ellipse(r * 0.52, r * 0.16, r * 0.18, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Silver wing band accent
  if (type === 'silver') {
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-r * 0.2, r * 0.15, r * 0.42, 0.2, 2.2);
    ctx.stroke();
  }

  // Eyes facing +X with expressive reaction states (hurt, victory, aiming, ability, flying, idle)
  const ex = type === 'chuck' ? 1 : r * 0.26;
  const ey = -r * 0.12;
  const eyeScale = expression === 'flying' || expression === 'ability' ? 1.16 : 1;
  const eyeR = Math.min(r * 0.24, 9) * eyeScale;
  if (expression === 'victory') {
    // Happy curved celebration eyes (^ ^)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < EYE_OFFSETS_BIRD.length; i++) {
      const ox = EYE_OFFSETS_BIRD[i] * (inflated ? 1.55 : 1);
      ctx.beginPath();
      ctx.arc(ex + ox, ey + 2, eyeR * 0.78, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  } else if (expression === 'hurt') {
    // Dizzy X-eyes on heavy impact
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < EYE_OFFSETS_BIRD.length; i++) {
      const ox = EYE_OFFSETS_BIRD[i] * (inflated ? 1.55 : 1);
      const s = eyeR * 0.62;
      ctx.beginPath();
      ctx.moveTo(ex + ox - s, ey - s);
      ctx.lineTo(ex + ox + s, ey + s);
      ctx.moveTo(ex + ox + s, ey - s);
      ctx.lineTo(ex + ox - s, ey + s);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    for (let i = 0; i < EYE_OFFSETS_BIRD.length; i++) {
      const ox = EYE_OFFSETS_BIRD[i] * (inflated ? 1.55 : 1);
      ctx.beginPath();
      ctx.arc(ex + ox, ey, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      const pupilR = expression === 'ability' ? eyeR * 0.34 : eyeR * 0.42;
      ctx.beginPath();
      ctx.arc(ex + ox + 2.2, ey + (expression === 'aiming' ? 0.8 : 0.5), pupilR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
    }
  }

  // Determined eyebrows (skip during happy victory / dizzy hurt)
  if (expression !== 'victory' && expression !== 'hurt') {
    const browDrop = aimPower * 3.5 + (expression === 'ability' ? 2.5 : 0);
    ctx.strokeStyle = type === 'terence' ? '#1c1917' : type === 'bomb' ? '#92400e' : '#0f172a';
    ctx.lineWidth = type === 'terence' ? 6.2 : type === 'stella' || type === 'matilda' ? 2.6 : 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (type === 'stella' && expression !== 'ability') {
      ctx.moveTo(ex - 9, ey - 10);
      ctx.quadraticCurveTo(ex - 4, ey - 14, ex + 1, ey - 10);
      ctx.moveTo(ex + 3, ey - 10);
      ctx.quadraticCurveTo(ex + 8, ey - 14, ex + 13, ey - 10);
    } else {
      ctx.moveTo(ex - 11, ey - 9 + browDrop);
      ctx.lineTo(ex + 2, ey - 4 + browDrop);
      ctx.lineTo(ex + 13, ey - 10 + browDrop);
    }
    ctx.stroke();
  }

  // Beak pointing right (+X) — open wide during ability shout / hurt / cheering victory!
  const beakOpen = expression === 'ability' || expression === 'hurt' ? 5.5 : expression === 'victory' ? 3.5 : 0;
  ctx.fillStyle = type === 'hal' ? '#fb923c' : '#f59e0b';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  if (type === 'hal') {
    ctx.beginPath();
    ctx.moveTo(ex + 6, ey + 1 - beakOpen * 0.35);
    ctx.quadraticCurveTo(r + 22, ey - 3, r + 26, ey + 16);
    ctx.quadraticCurveTo(r + 12, ey + 12 + beakOpen * 0.4, ex + 5, ey + 14 + beakOpen * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (beakOpen > 0) {
    // Open upper + lower beak with dark mouth interior
    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.moveTo(ex + 7, ey + 5);
    ctx.lineTo(r + (inflated ? 9 : 11), ey + 8);
    ctx.lineTo(ex + 7, ey + 14 + beakOpen);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(ex + 7, ey + 2 - beakOpen * 0.35);
    ctx.lineTo(r + (inflated ? 10 : 13), ey + 5 - beakOpen * 0.25);
    ctx.lineTo(ex + 7, ey + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex + 7, ey + 10 + beakOpen * 0.45);
    ctx.lineTo(r + (inflated ? 8 : 10), ey + 11 + beakOpen * 0.5);
    ctx.lineTo(ex + 7, ey + 16 + beakOpen * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(ex + 7, ey + 3);
    ctx.lineTo(r + (inflated ? 10 : 12), ey + 7);
    ctx.lineTo(ex + 7, ey + 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Orbiting dizzy stars when stunned by impact
  if (expression === 'hurt') {
    ctx.fillStyle = '#fde047';
    for (let s = 0; s < 3; s++) {
      const a = time * 8 + (s * Math.PI * 2) / 3;
      const sx = Math.cos(a) * (r * 0.65);
      const sy = -r - 8 + Math.sin(a) * 6;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expression === 'victory') {
    // Celebratory floating sparkle glints
    const twinkle = 0.5 + 0.5 * Math.sin(time * 10);
    ctx.fillStyle = `rgba(254, 240, 138, ${0.55 + twinkle * 0.45})`;
    const sp = r + 9 + twinkle * 4;
    ctx.beginPath();
    ctx.arc(-sp * 0.65, -sp * 0.72, 3.2, 0, Math.PI * 2);
    ctx.arc(sp * 0.72, -sp * 0.62, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawPig2D(
  ctx: CanvasRenderingContext2D,
  type: PigType,
  blinking: boolean,
  hpRatio = 1,
  time = 0,
  scared = false,
  flash = 0,
  phaseOffset = 0,
): void {
  const r = PIG_STATS[type].radius;
  const breath = Math.sin(time * 2.8 + phaseOffset) * 0.03;
  const hurt = hpRatio < 0.72;

  ctx.save();
  ctx.scale(1 - breath, 1 + breath);

  // Perked ears
  ctx.fillStyle = '#6ad449';
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < SIDE_SIGNS.length; i++) {
    const side = SIDE_SIGNS[i];
    ctx.beginPath();
    ctx.arc(side * r * 0.56, -r * 0.72, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Round body with juicy shading
  const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.15, 0, 0, r * 1.05);
  if (type === 'king') {
    grad.addColorStop(0, '#86efac');
    grad.addColorStop(1, '#22a34a');
  } else {
    grad.addColorStop(0, '#9be86a');
    grad.addColorStop(1, '#4ea832');
  }
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bruise scuff mark when damaged
  if (hurt) {
    ctx.fillStyle = 'rgba(126, 34, 206, 0.24)';
    ctx.beginPath();
    ctx.ellipse(r * 0.42, -r * 0.28, r * 0.28, r * 0.18, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Guard helmet
  if (type === 'guard') {
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -2, r * 1.03, Math.PI * 1.02, Math.PI * 1.98);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-5, -r - 2);
    ctx.lineTo(0, -r - 14);
    ctx.lineTo(5, -r - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // King crown with subtle glint
  if (type === 'king') {
    const glint = 0.5 + 0.5 * Math.sin(time * 4 + phaseOffset);
    ctx.fillStyle = glint > 0.7 ? '#fef08a' : '#facc15';
    ctx.strokeStyle = '#854d0e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r + 4);
    ctx.lineTo(-r * 0.68, -r - 18);
    ctx.lineTo(-r * 0.24, -r - 6);
    ctx.lineTo(0, -r - 22);
    ctx.lineTo(r * 0.24, -r - 6);
    ctx.lineTo(r * 0.68, -r - 18);
    ctx.lineTo(r * 0.56, -r + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Expressive eyes facing -X (toward player slingshot!)
  const ey = -r * 0.1;
  const eyeRadius = scared ? r * 0.27 : r * 0.22;
  for (let i = 0; i < 2; i++) {
    const ox = i === 0 ? -r * 0.34 : r * 0.16;
    if (blinking && !scared) {
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox - 5, ey);
      ctx.lineTo(ox + 5, ey);
      ctx.stroke();
    } else if (hurt && i === 1) {
      // Squinted bruised eye
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox - 4.5, ey - 3.5);
      ctx.lineTo(ox + 3.5, ey);
      ctx.lineTo(ox - 4.5, ey + 3.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, ey, eyeRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#14532d';
      ctx.beginPath();
      ctx.arc(ox - 2.2, ey + 0.5, scared ? r * 0.075 : r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Big iconic snout facing left
  ctx.fillStyle = '#bef287';
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(-r * 0.14, r * 0.2, r * 0.42, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Nostrils
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.ellipse(-r * 0.26, r * 0.18, r * 0.08, r * 0.11, 0, 0, Math.PI * 2);
  ctx.moveTo(-r * 0.02 + r * 0.08, r * 0.18);
  ctx.ellipse(-r * 0.02, r * 0.18, r * 0.08, r * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Scared open "O" mouth
  if (scared && type !== 'king') {
    ctx.fillStyle = '#14532d';
    ctx.beginPath();
    ctx.arc(-r * 0.14, r * 0.62, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }

  // King mustache
  if (type === 'king') {
    ctx.fillStyle = '#3f2e1f';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, r * 0.48, 12, 5, -0.2, 0, Math.PI * 2);
    ctx.ellipse(r * 0.06, r * 0.48, 12, 5, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brief impact flash
  if (flash > 0) {
    ctx.globalAlpha = Math.min(0.6, flash * 6);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
