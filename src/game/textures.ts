import * as THREE from 'three';
import { TOKENS } from '../theme/tokens';
import type { TrackPalette } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  opts: {
    srgb: boolean;
    repeatX?: number;
    repeatY?: number;
    wrap?: THREE.Wrapping;
    anisotropy?: number;
  }
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = opts.wrap ?? THREE.RepeatWrapping;
  tex.wrapT = opts.wrap ?? THREE.RepeatWrapping;
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  if (opts.anisotropy) {
    tex.anisotropy = opts.anisotropy;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp circular white racing number roundel CanvasTexture for car doors & hood.
 */
export function createNumberRoundelTexture(
  numberText: string,
  ringColor: string = TOKENS.ink
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);

  // Subtle rim ring
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = ringColor;
  ctx.fill();

  // Warm ivory enamel roundel face
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fillStyle = TOKENS.ivory;
  ctx.fill();

  // Crisp bold racing numeral
  ctx.fillStyle = TOKENS.ink;
  ctx.font = '800 58px "Space Grotesk", "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numberText, 64, 67);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Striped Riviera grandstand awning fabric texture.
 */
export function createAwningStripeTexture(
  colorA: string = TOKENS.vermilion,
  colorB: string = TOKENS.ivory
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  const stripes = 8;
  const w = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w, 128);
  }
  // Subtle scallop shadow along bottom edge
  ctx.fillStyle = 'rgba(23,26,33,0.14)';
  ctx.fillRect(0, 114, 256, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface TrackTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  finishMap: THREE.CanvasTexture;
  boostMap: THREE.CanvasTexture;
  chevronMap: THREE.CanvasTexture;
  gantryBannerMap: THREE.CanvasTexture;
  awningMap: THREE.CanvasTexture;
  shadowDiscMap: THREE.CanvasTexture;
  particleMap: THREE.CanvasTexture;
  waterMap: THREE.CanvasTexture | null;
  dispose: () => void;
}

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createTrackTextures(
  palette: TrackPalette,
  maxAnisotropy: number,
  trackId: string
): TrackTextureSet {
  const all: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };
  const rand = seededNoise(trackId === 'sunburst' ? 11 : trackId === 'tangerine' ? 23 : 37);

  // 1. Tactile micro-stipple tarmac aggregate + dark rubber racing grooves + crisp white shoulders
  const [ac, actx] = makeCanvas(512, 512);
  actx.fillStyle = palette.road;
  actx.fillRect(0, 0, 512, 512);

  // Soft rubber groove bands along racing lines
  const laneGrad = actx.createLinearGradient(0, 0, 512, 0);
  laneGrad.addColorStop(0.0, 'rgba(15,18,24,0.22)');
  laneGrad.addColorStop(0.06, 'rgba(255,255,255,0.03)');
  laneGrad.addColorStop(0.24, 'rgba(15,18,24,0.22)');
  laneGrad.addColorStop(0.32, 'rgba(15,18,24,0.16)');
  laneGrad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  laneGrad.addColorStop(0.68, 'rgba(15,18,24,0.16)');
  laneGrad.addColorStop(0.76, 'rgba(15,18,24,0.22)');
  laneGrad.addColorStop(0.94, 'rgba(255,255,255,0.03)');
  laneGrad.addColorStop(1.0, 'rgba(15,18,24,0.22)');
  actx.fillStyle = laneGrad;
  actx.fillRect(0, 0, 512, 512);

  // Fine mineral micro-stipple aggregate
  for (let i = 0; i < 9500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const sz = rand() < 0.75 ? 1.2 : 2.1;
    const v = rand();
    actx.fillStyle =
      v > 0.62
        ? 'rgba(250,246,238,0.065)'
        : v > 0.25
        ? 'rgba(0,0,0,0.10)'
        : 'rgba(20,24,32,0.16)';
    actx.fillRect(x, y, sz, sz);
  }

  // Subtle dashed tire-track sheen streaks
  actx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let i = 0; i < 18; i++) {
    const x = (i % 2 === 0 ? 128 : 352) + (rand() - 0.5) * 28;
    const y = rand() * 512;
    actx.fillRect(x, y, 4 + rand() * 5, 42 + rand() * 55);
  }

  // Crisp painted solid shoulder lines in Warm Ivory
  actx.fillStyle = palette.roadLine;
  actx.fillRect(8, 0, 11, 512);
  actx.fillRect(493, 0, 11, 512);

  const asphaltMap = track(finalizeTexture(ac, { srgb: true, anisotropy: maxAnisotropy }));

  const [bc, bctx] = makeCanvas(256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5800; i++) {
    const v = Math.floor(88 + rand() * 82);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  const asphaltBump = track(finalizeTexture(bc, { srgb: false, anisotropy: maxAnisotropy }));

  // 2. Gravel / sandstone runoff shoulder texture with organic grain
  const [gc, gctx] = makeCanvas(256, 256);
  gctx.fillStyle = palette.gravel;
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    gctx.fillStyle = rand() > 0.48 ? 'rgba(255,250,240,0.20)' : 'rgba(60,40,20,0.12)';
    gctx.fillRect(x, y, 2 + rand() * 2, 1.5 + rand() * 1.5);
  }
  const gravelMap = track(finalizeTexture(gc, { srgb: true, anisotropy: maxAnisotropy }));

  // 3. Stylized terrain biome texture (mowed coastal lawn / sandstone strata / alpine turf)
  const [tc, tctx] = makeCanvas(512, 512);
  tctx.fillStyle = palette.terrain;
  tctx.fillRect(0, 0, 512, 512);
  tctx.fillStyle = palette.terrainAlt;
  if (trackId === 'sunburst') {
    for (let x = 0; x < 512; x += 64) {
      tctx.fillRect(x, 0, 32, 512);
    }
  } else if (trackId === 'tangerine') {
    for (let y = 0; y < 512; y += 34) {
      tctx.globalAlpha = 0.22 + rand() * 0.24;
      tctx.fillRect(0, y, 512, 16 + rand() * 14);
    }
    tctx.globalAlpha = 1;
  } else {
    for (let i = 0; i < 28; i++) {
      tctx.globalAlpha = 0.16 + rand() * 0.18;
      tctx.beginPath();
      tctx.arc(rand() * 512, rand() * 512, 34 + rand() * 52, 0, Math.PI * 2);
      tctx.fill();
    }
    tctx.globalAlpha = 1;
  }
  for (let i = 0; i < 5600; i++) {
    tctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,24,20,0.065)';
    tctx.fillRect(rand() * 512, rand() * 512, 2.5, 2.5);
  }
  const terrainMap = track(
    finalizeTexture(tc, { srgb: true, repeatX: 18, repeatY: 18, anisotropy: maxAnisotropy })
  );

  // 4. Crisp painted Italian ceramic apex curb stripes
  const [kc, kctx] = makeCanvas(256, 256);
  kctx.fillStyle = palette.kerbB;
  kctx.fillRect(0, 0, 256, 256);
  kctx.fillStyle = palette.kerbA;
  kctx.fillRect(0, 0, 256, 128);
  kctx.fillStyle = 'rgba(23,26,33,0.12)';
  kctx.fillRect(0, 124, 256, 4);
  kctx.fillRect(0, 252, 256, 4);
  const curbMap = track(finalizeTexture(kc, { srgb: true, anisotropy: maxAnisotropy }));

  // 5. Crisp checkered start/finish line strip
  const [fc, fctx] = makeCanvas(512, 128);
  fctx.fillStyle = TOKENS.ivory;
  fctx.fillRect(0, 0, 512, 128);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  fctx.fillStyle = TOKENS.ink;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === 0) fctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  fctx.fillStyle = TOKENS.vermilion;
  fctx.fillRect(0, 0, 512, 8);
  fctx.fillRect(0, 120, 512, 8);
  const finishMap = track(
    finalizeTexture(fc, { srgb: true, wrap: THREE.ClampToEdgeWrapping, anisotropy: maxAnisotropy })
  );

  // 6. Glossy painted directional boost pad chevrons
  const [pc, pctx] = makeCanvas(256, 256);
  pctx.fillStyle = '#14171E';
  pctx.fillRect(0, 0, 256, 256);
  // Crisp enamel gold side rails
  pctx.fillStyle = TOKENS.gold;
  pctx.fillRect(0, 0, 22, 256);
  pctx.fillRect(234, 0, 22, 256);
  pctx.fillStyle = '#1F2430';
  pctx.fillRect(22, 0, 212, 256);
  for (let i = 0; i < 3; i++) {
    const baseY = i * 85 + 78;
    pctx.fillStyle = i === 1 ? '#FFE45E' : TOKENS.tangerine;
    pctx.beginPath();
    pctx.moveTo(34, baseY);
    pctx.lineTo(128, baseY - 48);
    pctx.lineTo(222, baseY);
    pctx.lineTo(222, baseY - 26);
    pctx.lineTo(128, baseY - 74);
    pctx.lineTo(34, baseY - 26);
    pctx.closePath();
    pctx.fill();
  }
  const boostMap = track(finalizeTexture(pc, { srgb: true, anisotropy: maxAnisotropy }));

  // 7. Bold vermilion/ivory hairpin chevron board
  const [cc, cctx] = makeCanvas(256, 160);
  cctx.fillStyle = TOKENS.ivory;
  cctx.fillRect(0, 0, 256, 160);
  cctx.fillStyle = TOKENS.vermilion;
  cctx.beginPath();
  cctx.moveTo(56, 18);
  cctx.lineTo(156, 18);
  cctx.lineTo(218, 80);
  cctx.lineTo(156, 142);
  cctx.lineTo(56, 142);
  cctx.lineTo(118, 80);
  cctx.closePath();
  cctx.fill();
  cctx.strokeStyle = TOKENS.ink;
  cctx.lineWidth = 10;
  cctx.strokeRect(5, 5, 246, 150);
  const chevronMap = track(
    finalizeTexture(cc, { srgb: true, wrap: THREE.ClampToEdgeWrapping, anisotropy: maxAnisotropy })
  );

  // 8. Studio Grand Prix overhead gantry banner (warm ivory ceramic plaque)
  const [gbc, gbctx] = makeCanvas(1024, 192);
  gbctx.fillStyle = TOKENS.ivory;
  gbctx.fillRect(0, 0, 1024, 192);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      gbctx.fillStyle = (r + c) % 2 === 0 ? TOKENS.ink : TOKENS.ivory;
      gbctx.fillRect(c * 32, r * 32, 32, 32);
      gbctx.fillRect(1024 - 128 + c * 32, r * 32, 32, 32);
    }
  }
  gbctx.fillStyle = TOKENS.vermilion;
  gbctx.fillRect(128, 0, 768, 22);
  gbctx.fillStyle = TOKENS.gold;
  gbctx.fillRect(128, 22, 768, 8);
  gbctx.fillStyle = TOKENS.ink;
  gbctx.fillRect(128, 174, 768, 18);
  gbctx.fillStyle = TOKENS.ink;
  gbctx.font = '800 76px "Space Grotesk", "Arial Black", system-ui, sans-serif';
  gbctx.textAlign = 'center';
  gbctx.textBaseline = 'middle';
  gbctx.fillText('APEX DROP 3D', 512, 104);
  const gantryBannerMap = track(
    finalizeTexture(gbc, { srgb: true, wrap: THREE.ClampToEdgeWrapping, anisotropy: maxAnisotropy })
  );

  // 9. Striped grandstand awning fabric
  const awningMap = track(createAwningStripeTexture(palette.kerbA, TOKENS.ivory));

  // 10. Soft radial contact shadow disc for cars
  const [shc, shctx] = makeCanvas(128, 128);
  const shGrad = shctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  shGrad.addColorStop(0.0, 'rgba(23, 26, 33, 0.56)');
  shGrad.addColorStop(0.6, 'rgba(23, 26, 33, 0.25)');
  shGrad.addColorStop(1.0, 'rgba(23, 26, 33, 0.0)');
  shctx.fillStyle = shGrad;
  shctx.fillRect(0, 0, 128, 128);
  const shadowDiscMap = track(finalizeTexture(shc, { srgb: true, wrap: THREE.ClampToEdgeWrapping }));

  // 11. Soft circular particle sprite
  const [ptc, ptctx] = makeCanvas(64, 64);
  const ptGrad = ptctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  ptGrad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  ptGrad.addColorStop(0.55, 'rgba(255,255,255,0.85)');
  ptGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ptctx.fillStyle = ptGrad;
  ptctx.fillRect(0, 0, 64, 64);
  const particleMap = track(finalizeTexture(ptc, { srgb: true, wrap: THREE.ClampToEdgeWrapping }));

  // 12. Porcelain turquoise coastal bay ripples (Sunburst only)
  let waterMap: THREE.CanvasTexture | null = null;
  if (palette.water) {
    const [wc, wctx] = makeCanvas(256, 256);
    wctx.fillStyle = palette.water;
    wctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 48; i++) {
      wctx.strokeStyle = 'rgba(250,246,238,0.28)';
      wctx.lineWidth = 2.5;
      const y = rand() * 256;
      const x = rand() * 256;
      wctx.beginPath();
      wctx.moveTo(x, y);
      wctx.quadraticCurveTo(x + 20, y - 3.5, x + 40, y);
      wctx.stroke();
    }
    waterMap = track(
      finalizeTexture(wc, { srgb: true, repeatX: 16, repeatY: 10, anisotropy: maxAnisotropy })
    );
  }

  return {
    asphaltMap,
    asphaltBump,
    gravelMap,
    terrainMap,
    curbMap,
    finishMap,
    boostMap,
    chevronMap,
    gantryBannerMap,
    awningMap,
    shadowDiscMap,
    particleMap,
    waterMap,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
