import { GOOGLE_COLORS, type ChapterId } from './chapters';
import {
  clamp,
  easeInOutCubic,
  easeInOutSine,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  easeOutQuart,
  invLerp,
  lerp,
  roundRectPath,
} from './math';

export interface SceneRenderHelpers {
  stageW: number;
  stageH: number;
  drawBackdropImage: (
    ctx: CanvasRenderingContext2D,
    id: ChapterId,
    scale: number,
    panX: number,
    panY: number,
    opacity: number,
    fallbackColor: string
  ) => void;
  drawMaskedText: (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    font: string,
    color: string,
    revealProgress: number,
    align?: CanvasTextAlign,
    lineHeight?: number
  ) => void;
  drawChapterStamp: (
    ctx: CanvasRenderingContext2D,
    index: string,
    label: string,
    year: string,
    accent: string,
    alpha: number
  ) => void;
}

/**
 * Draw crisp miniature vector glyphs for each product era (used in the
 * interconnected AI orbital culmination scene).
 */
export function drawProductGlyph(
  ctx: CanvasRenderingContext2D,
  id: string,
  r: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (id) {
    case 'search':
      ctx.beginPath();
      ctx.arc(-r * 0.14, -r * 0.14, r * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.2, r * 0.2);
      ctx.lineTo(r * 0.56, r * 0.56);
      ctx.stroke();
      break;
    case 'gmail':
      roundRectPath(ctx, -r * 0.65, -r * 0.45, r * 1.3, r * 0.9, r * 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.34);
      ctx.lineTo(0, r * 0.08);
      ctx.lineTo(r * 0.55, -r * 0.34);
      ctx.stroke();
      break;
    case 'maps':
      ctx.beginPath();
      ctx.moveTo(0, r * 0.62);
      ctx.bezierCurveTo(-r * 0.52, r * 0.08, -r * 0.56, -r * 0.55, 0, -r * 0.55);
      ctx.bezierCurveTo(r * 0.56, -r * 0.55, r * 0.52, r * 0.08, 0, r * 0.62);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'youtube':
      roundRectPath(ctx, -r * 0.68, -r * 0.46, r * 1.36, r * 0.92, r * 0.24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, -r * 0.22);
      ctx.lineTo(r * 0.26, 0);
      ctx.lineTo(-r * 0.16, r * 0.22);
      ctx.closePath();
      ctx.fill();
      break;
    case 'chrome':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.24);
      ctx.lineTo(r * 0.52, -r * 0.24);
      ctx.moveTo(-r * 0.21, r * 0.12);
      ctx.lineTo(-r * 0.48, -r * 0.34);
      ctx.moveTo(r * 0.21, r * 0.12);
      ctx.lineTo(0, r * 0.58);
      ctx.stroke();
      break;
    case 'android':
      ctx.beginPath();
      ctx.arc(0, r * 0.2, r * 0.5, Math.PI, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, -r * 0.25);
      ctx.lineTo(-r * 0.42, -r * 0.52);
      ctx.moveTo(r * 0.25, -r * 0.25);
      ctx.lineTo(r * 0.42, -r * 0.52);
      ctx.stroke();
      break;
    case 'photos':
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath();
        ctx.arc(r * 0.28, -r * 0.2, r * 0.26, Math.PI, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
      break;
    case 'cloud':
      ctx.beginPath();
      ctx.moveTo(-r * 0.46, r * 0.34);
      ctx.lineTo(r * 0.48, r * 0.34);
      ctx.arc(r * 0.34, r * 0.06, r * 0.28, Math.PI * 0.5, -Math.PI * 0.5, true);
      ctx.arc(-r * 0.04, -r * 0.1, r * 0.38, -Math.PI * 0.15, Math.PI * 1.05, true);
      ctx.arc(-r * 0.42, r * 0.12, r * 0.22, -Math.PI * 0.6, Math.PI * 0.5, true);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'pixel':
      roundRectPath(ctx, -r * 0.42, -r * 0.66, r * 0.84, r * 1.32, r * 0.16);
      ctx.stroke();
      roundRectPath(ctx, -r * 0.42, -r * 0.36, r * 0.84, r * 0.24, r * 0.08);
      ctx.fill();
      break;
    case 'translate':
      roundRectPath(ctx, -r * 0.62, -r * 0.44, r * 0.82, r * 0.68, r * 0.14);
      ctx.stroke();
      roundRectPath(ctx, -r * 0.18, -r * 0.18, r * 0.82, r * 0.68, r * 0.14);
      ctx.stroke();
      break;
    case 'opensource':
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.4);
      ctx.lineTo(-r * 0.64, 0);
      ctx.lineTo(-r * 0.28, r * 0.4);
      ctx.moveTo(r * 0.28, -r * 0.4);
      ctx.lineTo(r * 0.64, 0);
      ctx.lineTo(r * 0.28, r * 0.4);
      ctx.stroke();
      break;
    case 'nest':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, Math.PI * 0.8, Math.PI * 2.2);
      ctx.stroke();
      break;
    case 'deepmind':
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r * 0.26, -0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.62, r * 0.26, 0.55, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'quantum':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.64, r * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      break;
    case 'energy':
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.62);
      ctx.bezierCurveTo(r * 0.56, -r * 0.28, r * 0.52, r * 0.36, 0, r * 0.62);
      ctx.bezierCurveTo(-r * 0.52, r * 0.36, -r * 0.56, -r * 0.28, 0, -r * 0.62);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.36);
      ctx.lineTo(0, r * 0.44);
      ctx.stroke();
      break;
    case 'waymo':
      ctx.beginPath();
      ctx.arc(0, r * 0.12, r * 0.62, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.12, r * 0.38, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, r * 0.12, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
      ctx.stroke();
  }
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 05 · YOUTUBE (2005–2006): Global Storytelling
// -----------------------------------------------------------------------------
export function drawYouTubeScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.03, 1.14, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'youtube', zoom, lerp(-16, 16, p), lerp(8, -8, p), 0.62, '#280808');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.55, 'rgba(18,5,7,0.44)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Subtle horizontal film-frame strips drifting behind Play aperture
  ctx.save();
  const stripAlpha = easeOutCubic(invLerp(0.4, 2.0, local)) * 0.24;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = stripAlpha;
  for (let row = 0; row < 2; row++) {
    const dir = row === 0 ? 1 : -1;
    const baseY = row === 0 ? 220 : 790;
    const offset = ((t * 62 * dir) % 280 + 280) % 280;
    for (let x = -280; x < stageW + 280; x += 280) {
      roundRectPath(ctx, x + offset, baseY, 240, 128, 12);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Live audio-reactive vertical equalizer bars sweeping underneath Play aperture
  const barCount = 44;
  const barStartX = stageW * 0.5 + 32;
  const barSpacing = 14;
  const eqAlpha = easeOutCubic(invLerp(0.8, 2.4, local));
  ctx.save();
  ctx.globalAlpha = eqAlpha;
  for (let i = 0; i < barCount; i++) {
    const distCenter = Math.abs(i - (barCount - 1) / 2) / (barCount / 2);
    const wave =
      0.35 +
      0.65 *
        Math.abs(
          Math.sin(t * 5.2 + i * 0.42) * 0.6 +
            Math.cos(t * 3.1 - i * 0.25) * 0.4
        );
    const barH = (12 + wave * 74 * (0.65 + energy * 0.85)) * (1 - distCenter * 0.62);
    const x = barStartX + i * barSpacing;
    ctx.fillStyle = i % 5 === 0 ? '#FFFFFF' : GOOGLE_COLORS.red;
    ctx.globalAlpha = eqAlpha * lerp(0.85, 0.28, distCenter);
    roundRectPath(ctx, x, stageH * 0.72 - barH / 2, 5, barH, 3);
    ctx.fill();
  }
  ctx.restore();

  // Sculptural Crimson Play Aperture on right focal center
  const playIn = easeOutBack(invLerp(0.35, 1.5, local));
  if (playIn > 0.01) {
    const pcx = stageW * 0.665;
    const pcy = stageH * 0.47;
    const pulse = 1 + energy * 0.06;

    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(playIn * pulse, playIn * pulse);

    // Expanding sound rings
    for (let ring = 0; ring < 3; ring++) {
      const rp = (t * 0.55 + ring * 0.33) % 1;
      ctx.strokeStyle = GOOGLE_COLORS.red;
      ctx.globalAlpha = (1 - rp) * 0.34;
      ctx.lineWidth = 1.6;
      roundRectPath(
        ctx,
        -190 - rp * 120,
        -130 - rp * 82,
        380 + rp * 240,
        260 + rp * 164,
        66 + rp * 30
      );
      ctx.stroke();
    }

    // Fast radial crimson halo (avoids expensive Canvas shadowBlur GPU stalls)
    const halo = ctx.createRadialGradient(0, 0, 60, 0, 0, 300);
    halo.addColorStop(0, 'rgba(234,67,53,0.42)');
    halo.addColorStop(0.55, 'rgba(234,67,53,0.14)');
    halo.addColorStop(1, 'rgba(234,67,53,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 300, 0, Math.PI * 2);
    ctx.fill();

    // Crisp play plate
    ctx.globalAlpha = 0.96;
    roundRectPath(ctx, -180, -124, 360, 248, 56);
    ctx.fillStyle = '#EA4335';
    ctx.fill();

    // White play triangle
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-42, -62);
    ctx.lineTo(74, 0);
    ctx.lineTo(-42, 62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Left editorial typography
  h.drawChapterStamp(ctx, '05', 'YouTube', '2005–2006', GOOGLE_COLORS.red, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'YouTube',
    108,
    376,
    '300 116px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    130
  );
  h.drawMaskedText(
    ctx,
    'Every voice, broadcast',
    108,
    468,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.9)',
    invLerp(0.8, 2.1, local),
    'left',
    60
  );
  h.drawMaskedText(
    ctx,
    'to the world.',
    108,
    524,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.9)',
    invLerp(1.0, 2.3, local),
    'left',
    60
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 600, 390, 1);

  const count = easeOutQuart(invLerp(1.8, 4.8, local));
  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.red;
  ctx.fillText(`${Math.floor(lerp(20, 500, count))}+ hrs`, 108, 704);

  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('uploaded every single minute by global creators', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 06 · CHROME (2008): A Faster Web Canvas
// -----------------------------------------------------------------------------
export function drawChromeScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.15, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'chrome', zoom, 0, 0, 0.54, '#0c1324');

  const scrim = ctx.createRadialGradient(stageW * 0.64, stageH * 0.5, 90, stageW * 0.5, stageH * 0.5, stageW * 0.72);
  scrim.addColorStop(0, 'rgba(8,12,22,0.22)');
  scrim.addColorStop(0.6, 'rgba(5,6,10,0.68)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.92)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Precision geometric revolving 4-color Chrome iris aperture
  const irisIn = easeOutExpo(invLerp(0.3, 1.9, local));
  const icx = stageW * 0.66;
  const icy = stageH * 0.5;
  const rOuter = 235 * irisIn;

  if (irisIn > 0.02) {
    ctx.save();
    ctx.translate(icx, icy);

    // Outer thin orbital speedometer arc
    const speedSweep = easeOutQuart(invLerp(1.0, 5.2, local));
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 295 * irisIn, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = GOOGLE_COLORS.blue;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 295 * irisIn, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * speedSweep);
    ctx.stroke();

    // 3 classic segmented chromatic ring arcs rotating crisply
    ctx.save();
    ctx.rotate(t * 0.42);
    const arcCols = [GOOGLE_COLORS.red, GOOGLE_COLORS.yellow, GOOGLE_COLORS.green];
    arcCols.forEach((col, i) => {
      const start = (i * Math.PI * 2) / 3 - Math.PI / 2;
      const end = start + (Math.PI * 2) / 3 - 0.04;
      ctx.strokeStyle = col;
      ctx.lineWidth = 44 * irisIn;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, 0, rOuter * 0.72, start, end);
      ctx.stroke();
    });
    ctx.restore();

    // Clean cobalt center lens
    ctx.fillStyle = '#0B1220';
    ctx.beginPath();
    ctx.arc(0, 0, 96 * irisIn, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = GOOGLE_COLORS.blue;
    ctx.beginPath();
    ctx.arc(0, 0, 74 * irisIn, 0, Math.PI * 2);
    ctx.fill();

    // Inner white specular ring
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 74 * irisIn, 0, Math.PI * 2);
    ctx.stroke();

    // Speed readout underneath iris
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(245,245,247,0.8)';
    ctx.textAlign = 'center';
    ctx.fillText(`V8  ·  ${Math.round(lerp(18, 60, speedSweep))} FPS OPEN WEB`, 0, 344 * irisIn);
    ctx.restore();
  }

  // Fanned minimal browser tab planes drifting left → center
  const tabs = ['Search', 'Video', 'Maps', 'WebGL'];
  tabs.forEach((label, i) => {
    const enter = easeOutCubic(invLerp(0.8 + i * 0.25, 2.0 + i * 0.25, local));
    if (enter <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = enter * 0.7;
    const tx = 108 + i * 116;
    const ty = stageH - 134 - Math.sin(t * 1.4 + i) * 4;
    roundRectPath(ctx, tx, ty, 102, 34, 8);
    ctx.fillStyle = i === 1 ? 'rgba(66,133,244,0.28)' : 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.strokeStyle = i === 1 ? 'rgba(66,133,244,0.65)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#F5F5F7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, tx + 51, ty + 17);
    ctx.restore();
  });

  // Editorial typography
  h.drawChapterStamp(ctx, '06', 'Chrome', '2008', GOOGLE_COLORS.blue, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'Chrome',
    108,
    376,
    '300 120px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    134
  );
  h.drawMaskedText(
    ctx,
    'Built for the speed',
    108,
    470,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.9)',
    invLerp(0.8, 2.1, local),
    'left',
    60
  );
  h.drawMaskedText(
    ctx,
    'of modern apps.',
    108,
    526,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.9)',
    invLerp(1.0, 2.3, local),
    'left',
    60
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 600, 390, 1);

  ctx.font = '600 88px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.blue;
  ctx.fillText('3.4B+', 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('People exploring the open web every month', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 08 · PHOTOS & WORKSPACE (2012–2015): Memories & Creation Together
// -----------------------------------------------------------------------------
export function drawPhotosWorkspaceScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.03, 1.14, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'photos', zoom, lerp(-18, 18, p), lerp(8, -10, p), 0.68, '#1b160b');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.55, 'rgba(10,10,14,0.42)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Rotating 4-petal optical pinwheel + collaborative workspace card frames
  const pcx = stageW * 0.67;
  const pcy = stageH * 0.45;
  const wheelIn = easeOutBack(invLerp(0.4, 1.8, local));
  if (wheelIn > 0.01) {
    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(wheelIn, wheelIn);
    ctx.rotate(t * 0.28);

    const petalColors = [
      GOOGLE_COLORS.red,
      GOOGLE_COLORS.yellow,
      GOOGLE_COLORS.green,
      GOOGLE_COLORS.blue,
    ];
    petalColors.forEach((col, i) => {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(62, -46, 62, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
    ctx.restore();
  }

  // Floating translucent collaborative doc sheet + two animated cursor pointers
  const sheetIn = easeOutCubic(invLerp(1.6, 3.0, local));
  if (sheetIn > 0.01) {
    const sx = stageW * 0.56;
    const sy = stageH * 0.62 + lerp(40, 0, sheetIn);
    ctx.save();
    ctx.globalAlpha = sheetIn;
    roundRectPath(ctx, sx, sy, 480, 178, 18);
    ctx.fillStyle = 'rgba(16,18,24,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Animated doc wireframe lines
    for (let li = 0; li < 4; li++) {
      const lw = [320, 410, 260, 360][li] * easeOutCubic(invLerp(2.0 + li * 0.25, 3.2 + li * 0.25, local));
      ctx.fillStyle = li === 0 ? '#F5F5F7' : 'rgba(255,255,255,0.28)';
      roundRectPath(ctx, sx + 34, sy + 36 + li * 30, lw, li === 0 ? 10 : 7, 4);
      ctx.fill();
    }

    // Two live collaborative cursors gliding smoothly
    const c1x = sx + 120 + Math.sin(t * 1.6) * 90;
    const c1y = sy + 95 + Math.cos(t * 1.2) * 32;
    const c2x = sx + 320 + Math.cos(t * 1.4) * 75;
    const c2y = sy + 72 + Math.sin(t * 1.8) * 30;
    [
      { x: c1x, y: c1y, color: GOOGLE_COLORS.blue },
      { x: c2x, y: c2y, color: GOOGLE_COLORS.yellow },
    ].forEach((cur) => {
      ctx.fillStyle = cur.color;
      ctx.beginPath();
      ctx.moveTo(cur.x, cur.y);
      ctx.lineTo(cur.x + 14, cur.y + 8);
      ctx.lineTo(cur.x + 5, cur.y + 18);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  // Left editorial typography
  h.drawChapterStamp(ctx, '08', 'Photos & Workspace', '2012–2015', GOOGLE_COLORS.yellow, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'Photos &',
    108,
    330,
    '300 100px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    118
  );
  h.drawMaskedText(
    ctx,
    'Workspace',
    108,
    436,
    '300 100px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.7, 2.0, local),
    'left',
    118
  );
  h.drawMaskedText(
    ctx,
    'Memories & ideas kept together.',
    108,
    514,
    '400 38px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.88)',
    invLerp(1.0, 2.3, local),
    'left',
    52
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 594, 410, 1);

  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.yellow;
  ctx.fillText('4T+', 108, 696);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('Photos & moments safely organized by AI', 108, 740);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 10 · CLOUD & SILICON (2016): Infrastructure of Scale
// -----------------------------------------------------------------------------
export function drawCloudSiliconScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.18, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'cloud', zoom, 0, lerp(14, -14, p), 0.72, '#091529');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.9)');
  scrim.addColorStop(0.55, 'rgba(5,10,20,0.42)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Subtle glowing optical trace packets running horizontally & vertically across wafer
  ctx.save();
  const gridAlpha = easeOutCubic(invLerp(0.3, 1.8, local));
  ctx.globalAlpha = gridAlpha;
  for (let i = 0; i < 10; i++) {
    const u = ((t * 0.42 + i * 0.14) % 1);
    const y = 180 + i * 82;
    const x = lerp(stageW * 0.42, stageW, u);
    const grad = ctx.createLinearGradient(x - 140, y, x + 20, y);
    grad.addColorStop(0, 'rgba(66,133,244,0)');
    grad.addColorStop(1, i % 3 === 0 ? 'rgba(251,188,4,0.85)' : 'rgba(66,133,244,0.9)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 140, y);
    ctx.lineTo(x + 20, y);
    ctx.stroke();
  }

  // Sculptural central TPU compute matrix badge floating right
  const mcx = stageW * 0.69;
  const mcy = stageH * 0.5;
  const cells = 4;
  const gap = 18;
  const size = 44;
  const total = cells * size + (cells - 1) * gap;
  const mx0 = mcx - total / 2;
  const my0 = mcy - total / 2;

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const wave = 0.5 + 0.5 * Math.sin(t * 3.4 - (r + c) * 0.6);
      const col = (r + c) % 4 === 0 ? GOOGLE_COLORS.yellow : (r + c) % 2 === 0 ? GOOGLE_COLORS.blue : '#38BDF8';
      roundRectPath(ctx, mx0 + c * (size + gap), my0 + r * (size + gap), size, size, 8);
      ctx.fillStyle = col;
      ctx.globalAlpha = gridAlpha * (0.2 + wave * (0.55 + energy * 0.25));
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.globalAlpha = gridAlpha * 0.6;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Left editorial typography
  h.drawChapterStamp(ctx, '10', 'Cloud & Silicon', '2016', GOOGLE_COLORS.blue, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'Cloud &',
    108,
    330,
    '300 104px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    120
  );
  h.drawMaskedText(
    ctx,
    'TPU Silicon',
    108,
    438,
    '300 104px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.7, 2.0, local),
    'left',
    120
  );
  h.drawMaskedText(
    ctx,
    'Planetary infrastructure built for AI.',
    108,
    514,
    '400 38px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.88)',
    invLerp(1.0, 2.3, local),
    'left',
    52
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 594, 410, 1);

  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.blue;
  ctx.fillText('40+', 108, 696);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('Global Cloud regions powered by custom TPUs', 108, 740);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 11 · PIXEL (2016–2026): Hardware Meets Computational AI
// -----------------------------------------------------------------------------
export function drawPixelScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.15, easeInOutSine(p));

  // First draw dim muted base photo
  h.drawBackdropImage(ctx, 'pixel', zoom, lerp(18, -16, p), lerp(-6, 6, p), 0.36, '#18181b');

  // Computational Photography Split-Wipe reveal (Night Sight / HDR+ clarity beam!)
  const scanX = stageW * lerp(0.12, 0.94, easeInOutSine(invLerp(0.8, 7.2, local)));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scanX, stageH);
  ctx.clip();
  h.drawBackdropImage(ctx, 'pixel', zoom, lerp(18, -16, p), lerp(-6, 6, p), 0.92, '#18181b');
  ctx.restore();

  // Crisp glowing optical scan line separating raw vs enhanced computational optics
  if (local > 0.7 && local < 7.8) {
    ctx.save();
    const scanGlow = ctx.createLinearGradient(scanX - 60, 0, scanX + 20, 0);
    scanGlow.addColorStop(0, 'rgba(251,188,4,0)');
    scanGlow.addColorStop(0.8, 'rgba(251,188,4,0.22)');
    scanGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = scanGlow;
    ctx.fillRect(scanX - 60, 0, 80, stageH);

    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(scanX, 0);
    ctx.lineTo(scanX, stageH);
    ctx.stroke();

    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('HDR+  ·  NIGHT SIGHT', scanX + 18, 128);
    ctx.restore();
  }

  // Soft left scrim so typography stays crisp over the razor-sharp visor
  const scrim = ctx.createLinearGradient(0, 0, stageW * 0.65, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.65, 'rgba(5,5,5,0.45)');
  scrim.addColorStop(1, 'rgba(5,5,5,0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Autofocus optical aperture rings locking onto the visor lens
  const focusIn = easeOutExpo(invLerp(1.6, 3.2, local));
  if (focusIn > 0.01) {
    const fcx = stageW * 0.605;
    const fcy = stageH * 0.455;
    ctx.save();
    ctx.translate(fcx, fcy);
    ctx.globalAlpha = focusIn * 0.85;
    ctx.strokeStyle = GOOGLE_COLORS.yellow;
    ctx.lineWidth = 1.5;

    const r = lerp(160, 68, focusIn) + Math.sin(t * 2.5) * 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Precision crosshair ticks
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(r - 12, 0);
      ctx.lineTo(r + 12, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Left editorial typography
  h.drawChapterStamp(ctx, '11', 'Pixel', '2016–2026', GOOGLE_COLORS.yellow, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'Pixel',
    108,
    376,
    '300 124px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    136
  );
  h.drawMaskedText(
    ctx,
    'Tensor intelligence',
    108,
    470,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.92)',
    invLerp(0.8, 2.1, local),
    'left',
    60
  );
  h.drawMaskedText(
    ctx,
    'in your hand.',
    108,
    526,
    '400 44px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.92)',
    invLerp(1.0, 2.3, local),
    'left',
    60
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(108, 600, 390, 1);

  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.yellow;
  ctx.fillText('10 Gen', 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.76)';
  ctx.fillText('Custom silicon, optics & on-device AI fused', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 13 · WAYMO (2009–2026): Autonomous Mobility
// -----------------------------------------------------------------------------
export function drawWaymoScienceScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.15, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'waymo', zoom, 0, lerp(12, -12, p), 0.72, '#091826');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.55, 'rgba(6,12,20,0.4)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.78)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Concentric 360° LiDAR radar rings sweeping across rain-slicked avenue
  const lcx = stageW * 0.56;
  const lcy = stageH * 0.84;
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const rp = (t * 0.36 + i * 0.25) % 1;
    const rx = 120 + rp * 760;
    const ry = rx * 0.24;
    ctx.strokeStyle = i % 2 === 0 ? GOOGLE_COLORS.green : GOOGLE_COLORS.blue;
    ctx.globalAlpha = (1 - rp) * 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(lcx, lcy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Forward safe trajectory lane ribbons converging down the boulevard
  const pathAlpha = easeOutCubic(invLerp(0.8, 2.2, local));
  ctx.globalAlpha = pathAlpha * 0.72;
  ctx.strokeStyle = GOOGLE_COLORS.green;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lcx - 160, stageH);
  ctx.quadraticCurveTo(lcx - 80, stageH * 0.72, lcx + 22, stageH * 0.52);
  ctx.moveTo(lcx + 160, stageH);
  ctx.quadraticCurveTo(lcx + 80, stageH * 0.72, lcx + 38, stageH * 0.52);
  ctx.stroke();
  ctx.restore();

  // Elegant rotating double-helix strand on far right honoring DeepMind AlphaFold
  const hIn = easeOutCubic(invLerp(1.6, 3.2, local));
  if (hIn > 0.01) {
    const hx = stageW * 0.82;
    const hTop = 180;
    const hBot = 780;
    const steps = 26;
    ctx.save();
    ctx.globalAlpha = hIn * 0.78;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const y = lerp(hTop, hBot, u);
      const ang = u * Math.PI * 4 + t * 1.4;
      const x1 = hx + Math.sin(ang) * 58;
      const x2 = hx - Math.sin(ang) * 58;

      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();

      ctx.fillStyle = GOOGLE_COLORS.blue;
      ctx.beginPath();
      ctx.arc(x1, y, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = GOOGLE_COLORS.green;
      ctx.beginPath();
      ctx.arc(x2, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '500 16px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(245,245,247,0.68)';
    ctx.textAlign = 'center';
    ctx.fillText('ALPHAFOLD  ·  200M+ PROTEINS', hx, hBot + 38);
    ctx.restore();
  }

  // Left editorial typography
  h.drawChapterStamp(ctx, '13', 'Waymo', '2009–2026', GOOGLE_COLORS.green, invLerp(0.3, 1.3, local));

  h.drawMaskedText(
    ctx,
    'Waymo &',
    108,
    330,
    '300 104px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.45, 1.7, local),
    'left',
    120
  );
  h.drawMaskedText(
    ctx,
    'Science',
    108,
    438,
    '300 104px "Fraunces", serif',
    '#F5F5F7',
    invLerp(0.7, 2.0, local),
    'left',
    120
  );
  h.drawMaskedText(
    ctx,
    'Autonomous perception & discovery.',
    108,
    514,
    '400 38px "Plus Jakarta Sans", sans-serif',
    'rgba(245,245,247,0.88)',
    invLerp(1.0, 2.3, local),
    'left',
    52
  );

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 594, 410, 1);

  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.green;
  ctx.fillText('360°', 108, 696);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('LiDAR vision born from Street View mapping', 108, 740);
  ctx.restore();
}

export function clampLocal(local: number, a: number, b: number): number {
  return clamp(invLerp(a, b, local));
}
