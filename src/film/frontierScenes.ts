import { GOOGLE_COLORS } from './chapters';
import type { SceneRenderHelpers } from './extendedScenes';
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

const TRANSLATE_SCRIPTS = [
  'Hello',
  '你好',
  'こんにちは',
  'Hola',
  'مرحبا',
  'Bonjour',
  '안녕하세요',
  'नमस्ते',
  'Hallo',
  'Olá',
];

const OSS_LABELS = ['Kubernetes', 'Go', 'TensorFlow', 'Chromium', 'Flutter', 'WebRTC'];

// -----------------------------------------------------------------------------
// 04 · TRANSLATE (2006): Universal Language
// -----------------------------------------------------------------------------
export function drawTranslateScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.03, 1.15, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'translate', zoom, lerp(-16, 16, p), lerp(8, -8, p), 0.65, '#0b182e');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.55, 'rgba(6,12,24,0.42)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.74)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Flowing cascading multilingual script ribbons orbiting a crystal center
  const cx = stageW * 0.67;
  const cy = stageH * 0.49;
  const enter = easeOutCubic(invLerp(0.4, 2.0, local));

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.strokeStyle = 'rgba(66,133,244,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 340, 210, -0.14, 0, Math.PI * 2);
  ctx.stroke();

  TRANSLATE_SCRIPTS.forEach((word, i) => {
    const ang = (i / TRANSLATE_SCRIPTS.length) * Math.PI * 2 + t * 0.22;
    const x = cx + Math.cos(ang) * 340;
    const y = cy + Math.sin(ang) * 210;
    const depth = (Math.sin(ang) + 1) / 2;

    ctx.save();
    ctx.globalAlpha = enter * lerp(0.28, 0.96, depth);
    ctx.font = `${depth > 0.6 ? 600 : 400} ${Math.round(lerp(24, 42, depth))}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = i % 3 === 0 ? '#93C5FD' : i % 3 === 1 ? '#F5F5F7' : GOOGLE_COLORS.yellow;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(word, x, y);
    ctx.restore();
  });

  // Central morphing translation glyph card
  roundRectPath(ctx, cx - 96, cy - 52, 192, 104, 20);
  ctx.fillStyle = 'rgba(11,16,28,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(66,133,244,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const cycleIdx = Math.floor(t * 1.1) % TRANSLATE_SCRIPTS.length;
  ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(TRANSLATE_SCRIPTS[cycleIdx], cx, cy);
  ctx.restore();

  h.drawChapterStamp(ctx, '04', 'Translate', '2006', GOOGLE_COLORS.blue, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'Translate', 108, 376, '300 116px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 132);
  h.drawMaskedText(ctx, 'Break every barrier', 108, 468, '400 44px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(0.8, 2.1, local), 'left', 60);
  h.drawMaskedText(ctx, 'between voices.', 108, 524, '400 44px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(1.0, 2.3, local), 'left', 60);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 600, 390, 1);
  const count = easeOutQuart(invLerp(1.8, 4.8, local));
  ctx.font = '600 88px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.blue;
  ctx.fillText(`${Math.floor(lerp(12, 249, count))}`, 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('Languages bridged in real time with neural AI', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 09 · OPEN SOURCE (2009–2015): Shared Foundations
// -----------------------------------------------------------------------------
export function drawOpenSourceScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.04, 1.15, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'opensource', zoom, 0, lerp(10, -14, p), 0.62, '#09191a');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.9)');
  scrim.addColorStop(0.55, 'rgba(6,14,18,0.45)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.74)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Connected architectural hex/node modules representing Kubernetes / Go / TensorFlow / Chromium
  const baseCx = stageW * 0.67;
  const baseCy = stageH * 0.5;
  const rOrbit = 225;
  const nodeIn = easeOutBack(invLerp(0.6, 2.0, local));

  ctx.save();
  if (nodeIn > 0.01) {
    const pts = OSS_LABELS.map((label, i) => {
      const ang = (i / OSS_LABELS.length) * Math.PI * 2 + t * 0.14 - Math.PI / 2;
      return {
        label,
        x: baseCx + Math.cos(ang) * rOrbit * nodeIn,
        y: baseCy + Math.sin(ang) * rOrbit * nodeIn,
        color: [GOOGLE_COLORS.blue, GOOGLE_COLORS.green, GOOGLE_COLORS.yellow][i % 3],
      };
    });

    // Polygon structural lattice lines
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    pts.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.stroke();

    pts.forEach((pt, i) => {
      const opp = pts[(i + 3) % pts.length];
      ctx.strokeStyle = 'rgba(52,168,83,0.22)';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(opp.x, opp.y);
      ctx.stroke();
    });

    pts.forEach((pt) => {
      roundRectPath(ctx, pt.x - 84, pt.y - 26, 168, 52, 12);
      ctx.fillStyle = 'rgba(11,16,22,0.88)';
      ctx.fill();
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.font = '500 20px "JetBrains Mono", monospace';
      ctx.fillStyle = '#F5F5F7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pt.label, pt.x, pt.y);
    });
  }
  ctx.restore();

  h.drawChapterStamp(ctx, '09', 'Open Source', '2009–2015', GOOGLE_COLORS.green, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'Open Source', 108, 376, '300 108px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 124);
  h.drawMaskedText(ctx, 'Shared tools powering', 108, 468, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(0.8, 2.1, local), 'left', 58);
  h.drawMaskedText(ctx, 'the modern web.', 108, 522, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(1.0, 2.3, local), 'left', 58);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 600, 390, 1);
  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.green;
  ctx.fillText('50M+', 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('Developers building on open Google foundations', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 12 · AMBIENT HOME / NEST (2014–2026): Quiet Everyday Help
// -----------------------------------------------------------------------------
export function drawAmbientHomeScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.12, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'nest', zoom, lerp(14, -14, p), lerp(-6, 6, p), 0.78, '#1e160d');

  const scrim = ctx.createLinearGradient(0, 0, stageW * 0.75, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.65, 'rgba(10,8,6,0.44)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.18)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Soft warm ambient acoustic ripple radiating from the linen speaker area
  const rcx = stageW * 0.695;
  const rcy = stageH * 0.54;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const rp = (t * 0.3 + i * 0.33) % 1;
    const rad = 58 + rp * 240 + energy * 18;
    ctx.strokeStyle = 'rgba(251,188,4,0.65)';
    ctx.globalAlpha = (1 - rp) * 0.42;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(rcx, rcy, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  h.drawChapterStamp(ctx, '12', 'Ambient Home', '2014–2026', GOOGLE_COLORS.yellow, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'Ambient Home', 108, 376, '300 100px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 118);
  h.drawMaskedText(ctx, 'Helpful technology that', 108, 468, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(0.8, 2.1, local), 'left', 58);
  h.drawMaskedText(ctx, 'recedes into calm.', 108, 522, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(1.0, 2.3, local), 'left', 58);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(108, 600, 400, 1);
  ctx.font = '600 76px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.yellow;
  ctx.fillText('140B+ kWh', 108, 698);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.78)';
  ctx.fillText('Home energy saved with adaptive Nest thermostats', 108, 744);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 14 · DEEPMIND & SCIENCE (2014–2026): AlphaFold, AlphaGo & GraphCast
// -----------------------------------------------------------------------------
export function drawDeepMindScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.14, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'deepmind', zoom, lerp(-14, 14, p), lerp(8, -8, p), 0.78, '#081726');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.9)');
  scrim.addColorStop(0.52, 'rgba(6,10,18,0.42)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Elegant scientific tags orbiting subtly along the molecular sculpture
  const pills = [
    { label: 'AlphaGo', x: stageW * 0.62, y: 248, color: GOOGLE_COLORS.blue },
    { label: 'AlphaFold 3', x: stageW * 0.78, y: 318, color: GOOGLE_COLORS.green },
    { label: 'GraphCast', x: stageW * 0.66, y: 760, color: GOOGLE_COLORS.yellow },
    { label: 'GNoME', x: stageW * 0.81, y: 690, color: GOOGLE_COLORS.blue },
  ];
  pills.forEach((item, i) => {
    const enter = easeOutCubic(invLerp(1.0 + i * 0.35, 2.2 + i * 0.35, local));
    if (enter <= 0.01) return;
    const bob = Math.sin(t * 1.4 + i * 1.2) * 8;
    ctx.save();
    ctx.globalAlpha = enter * 0.88;
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(item.x - 16, item.y + bob, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F5F5F7';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, item.x, item.y + bob);
    ctx.restore();
  });

  h.drawChapterStamp(ctx, '14', 'DeepMind & Science', '2014–2026', GOOGLE_COLORS.blue, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'DeepMind &', 108, 336, '300 98px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 114);
  h.drawMaskedText(ctx, 'Science', 108, 438, '300 98px "Fraunces", serif', '#F5F5F7', invLerp(0.7, 2.0, local), 'left', 114);
  h.drawMaskedText(ctx, 'Accelerating discovery across biology & climate.', 108, 514, '400 36px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.88)', invLerp(1.0, 2.3, local), 'left', 50);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 594, 410, 1);
  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.blue;
  ctx.fillText('200M+', 108, 696);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.74)';
  ctx.fillText('Protein structures mapped — Nobel-recognized AI', 108, 740);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 15 · QUANTUM COMPUTING (2019–2026): Sycamore & Willow
// -----------------------------------------------------------------------------
export function drawQuantumScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.16, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'quantum', zoom, lerp(40, 80, p), lerp(-12, 12, p), 0.78, '#1a1306');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.9)');
  scrim.addColorStop(0.5, 'rgba(6,8,12,0.44)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Subtle geometric Bloch-sphere latitude rings orbiting the chandelier core
  const qcx = stageW * 0.56;
  const qcy = stageH * 0.48;
  const qIn = easeOutExpo(invLerp(0.5, 2.2, local));
  ctx.save();
  ctx.translate(qcx, qcy);
  ctx.globalAlpha = qIn * 0.5;
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate(t * (0.22 + i * 0.08) * (i % 2 === 0 ? 1 : -1) + i * 0.9);
    ctx.strokeStyle = i === 0 ? GOOGLE_COLORS.yellow : '#93C5FD';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 290 * qIn, 96 * qIn, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Superposition qubit dot orbiting ring
    const ang = t * 1.4 + i * 2.1;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(Math.cos(ang) * 290 * qIn, Math.sin(ang) * 96 * qIn, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  h.drawChapterStamp(ctx, '15', 'Quantum Computing', '2019–2026', GOOGLE_COLORS.yellow, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'Quantum', 108, 376, '300 116px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 132);
  h.drawMaskedText(ctx, 'Computing at the edge', 108, 468, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(0.8, 2.1, local), 'left', 58);
  h.drawMaskedText(ctx, 'of physics.', 108, 522, '400 42px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(1.0, 2.3, local), 'left', 58);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(108, 600, 410, 1);
  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.yellow;
  ctx.fillText('15 mK', 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.74)';
  ctx.fillText('Sycamore & Willow chips colder than deep space', 108, 748);
  ctx.restore();
}

// -----------------------------------------------------------------------------
// 16 · CLEAN ENERGY (2007–2026): Carbon-Free Infrastructure
// -----------------------------------------------------------------------------
export function drawCleanEnergyScene(
  ctx: CanvasRenderingContext2D,
  t: number,
  local: number,
  p: number,
  _energy: number,
  h: SceneRenderHelpers
): void {
  const { stageW, stageH } = h;
  const zoom = lerp(1.02, 1.13, easeInOutSine(p));
  h.drawBackdropImage(ctx, 'energy', zoom, lerp(-20, 20, p), lerp(6, -6, p), 0.78, '#081b15');

  const scrim = ctx.createLinearGradient(0, 0, stageW, 0);
  scrim.addColorStop(0, 'rgba(5,5,5,0.88)');
  scrim.addColorStop(0.58, 'rgba(5,10,12,0.42)');
  scrim.addColorStop(1, 'rgba(5,5,5,0.42)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, stageW, stageH);

  // Clean 24-hour solar/wind arc dial gently animating on right horizon
  const ecx = stageW * 0.72;
  const ecy = stageH * 0.45;
  const sweep = easeOutQuart(invLerp(0.8, 4.4, local));
  ctx.save();
  ctx.translate(ecx, ecy);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 155, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = GOOGLE_COLORS.green;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 155, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * sweep);
  ctx.stroke();

  // Gentle traveling sunlight bead
  const ang = -Math.PI / 2 + Math.PI * 2 * sweep + t * 0.15;
  ctx.fillStyle = GOOGLE_COLORS.yellow;
  ctx.beginPath();
  ctx.arc(Math.cos(ang) * 155, Math.sin(ang) * 155, 6.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 48px "JetBrains Mono", monospace';
  ctx.fillStyle = '#F5F5F7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('24 / 7', 0, -8);
  ctx.font = '400 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.72)';
  ctx.fillText('Carbon-Free Grid', 0, 32);
  ctx.restore();

  h.drawChapterStamp(ctx, '16', 'Clean Energy', '2007–2026', GOOGLE_COLORS.green, invLerp(0.3, 1.3, local));
  h.drawMaskedText(ctx, 'Clean Energy', 108, 376, '300 108px "Fraunces", serif', '#F5F5F7', invLerp(0.45, 1.7, local), 'left', 124);
  h.drawMaskedText(ctx, 'Powering curiosity', 108, 468, '400 44px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(0.8, 2.1, local), 'left', 60);
  h.drawMaskedText(ctx, 'cleanly & sustainably.', 108, 524, '400 44px "Plus Jakarta Sans", sans-serif', 'rgba(245,245,247,0.9)', invLerp(1.0, 2.3, local), 'left', 60);

  ctx.save();
  ctx.globalAlpha = easeOutCubic(invLerp(1.6, 2.7, local));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(108, 600, 410, 1);
  ctx.font = '600 84px "JetBrains Mono", monospace';
  ctx.fillStyle = GOOGLE_COLORS.green;
  ctx.fillText('100%', 108, 704);
  ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(245,245,247,0.74)';
  ctx.fillText('Annual renewable electricity match since 2017', 108, 748);
  ctx.restore();
}

export function clampFrontier(v: number): number {
  return clamp(easeInOutCubic(v));
}
