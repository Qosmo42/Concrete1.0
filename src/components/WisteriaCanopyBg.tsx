import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export interface WisteriaCanopyBgProps {
  /** When true (e.g., hovering the primary submit button), the 3D canopy disperses into glowing orbs & petals gust outward. */
  dispersing?: boolean;
  /** When true (right after login), rushes the camera forward through the arbor with a luminous warp & petal sweep. */
  entering?: boolean;
  /** Toggle ambient procedural night-garden sound (starts muted). */
  soundEnabled?: boolean;
  /** Called once textures & scene are ready so the UI can fade in gracefully. */
  onReady?: () => void;
  /** Optional class override for container stacking/opacity transitions (e.g. during post-login reveal). */
  className?: string;
}

// ============================================================================
// Seeded PRNG for deterministic canopy & atlas generation
// ============================================================================
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// Procedural Sprite Atlas Generator (8 cols x 7 rows, zero external assets)
// Stored upside down because the WebGL canvas is flipped with CSS scaleY(-1),
// so wisteria hangs downward and grape stems point upward on screen!
// ============================================================================
const ATLAS_COLS = 8;
const ATLAS_ROWS = 7;
const CELL = 128; // 1024 x 896 atlas — crisp detail, fast startup decode

function drawBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  deep: string,
  mid: string,
  light: string,
  petals: number,
  rot: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    const g = ctx.createRadialGradient(0, r * 0.45, r * 0.05, 0, r * 0.52, r * 0.65);
    g.addColorStop(0, light);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, deep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.52, r * 0.36, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.28);
  core.addColorStop(0, '#fff3d6');
  core.addColorStop(0.6, '#ffc48c');
  core.addColorStop(1, deep);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a hanging wisteria raceme upside-down in atlas coordinates:
 * narrow tip at top of cell (y small), wide base at bottom of cell (y large).
 * After CSS scaleY(-1), wide base is at the top and delicate tip hangs down!
 */
function drawWisteriaRaceme(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rand: () => number,
  deepCol: string,
  midCol: string,
  lightCol: string,
  dense = true
) {
  const cx = x + size * 0.5;
  const topY = y + size * 0.07; // becomes hanging bottom tip on screen
  const botY = y + size * 0.93; // becomes wide top stem on screen
  const len = botY - topY;

  // Soft stem (wine/plum, never green)
  ctx.strokeStyle = 'rgba(118, 38, 72, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, botY + 2);
  ctx.quadraticCurveTo(cx + (rand() - 0.5) * 10, topY + len * 0.5, cx + (rand() - 0.5) * 6, topY + 6);
  ctx.stroke();

  const strands = dense ? 3 : 2;
  for (let s = 0; s < strands; s++) {
    const strandOffset = (s - (strands - 1) / 2) * (size * 0.14);
    const strandLen = s === 1 || strands === 2 ? len * (0.86 + rand() * 0.12) : len * (0.64 + rand() * 0.2);
    const startY = botY;
    const steps = dense ? 11 : 8;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = wide top on screen, 1 = hanging tip on screen
      const py = startY - t * strandLen;
      const spread = (1 - t * 0.85) * (size * 0.21);
      const count = Math.max(1, Math.round((1 - t * 0.72) * 3.5));

      for (let k = 0; k < count; k++) {
        const px = cx + strandOffset * (1 - t * 0.55) + (rand() - 0.5) * spread * 1.45;
        const br = (4.5 + (1 - t) * 7.5 + rand() * 3.2) * (size / 128);
        const glow = ctx.createRadialGradient(px, py - br * 0.2, 0, px, py, br);
        glow.addColorStop(0, lightCol);
        glow.addColorStop(0.55, midCol);
        glow.addColorStop(1, deepCol);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(
          px,
          py,
          br * (0.85 + rand() * 0.25),
          br * (1.05 + rand() * 0.35),
          (rand() - 0.5) * 0.6,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }
}

/**
 * Draws a peach grape bunch upside-down in atlas coordinates:
 * stem at bottom of cell, tapering berries toward top of cell.
 * After CSS scaleY(-1), stem points UP and berries hang down!
 */
function drawGrapeBunch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rand: () => number
) {
  const cx = x + size * 0.5;
  const stemY = y + size * 0.9; // top on screen

  // Bronze stem
  ctx.strokeStyle = 'rgba(130, 74, 44, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, stemY + 6);
  ctx.lineTo(cx, stemY - size * 0.14);
  ctx.stroke();

  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1); // 0 = wide top on screen, 1 = tip
    const py = stemY - size * 0.08 - t * size * 0.66;
    const cols = Math.max(1, Math.round(4.4 - t * 3.5));
    const spacing = size * 0.145;
    for (let c = 0; c < cols; c++) {
      const px = cx + (c - (cols - 1) / 2) * spacing + (rand() - 0.5) * 5;
      const br = (size * 0.088) * (0.92 + rand() * 0.22);
      const g = ctx.createRadialGradient(px - br * 0.28, py + br * 0.28, br * 0.08, px, py, br);
      g.addColorStop(0, '#fff0d2');
      g.addColorStop(0.32, '#ffd8a8');
      g.addColorStop(0.72, '#f0a060');
      g.addColorStop(1, '#a94f28');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, br, 0, Math.PI * 2);
      ctx.fill();
      // specular highlight
      ctx.fillStyle = 'rgba(255, 248, 232, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px - br * 0.3, py + br * 0.32, br * 0.26, br * 0.14, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBlossomSpray(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rand: () => number,
  palette: [string, string, string]
) {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  const count = 6 + Math.floor(rand() * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.5;
    const dist = (0.08 + rand() * 0.24) * size;
    const bx = cx + Math.cos(a) * dist;
    const by = cy + Math.sin(a) * dist;
    const r = size * (0.12 + rand() * 0.09);
    drawBlossom(ctx, bx, by, r, palette[0], palette[1], palette[2], 5, rand() * Math.PI * 2);
  }
  drawBlossom(ctx, cx, cy, size * 0.18, palette[0], palette[1], palette[2], 5, rand() * Math.PI * 2);
}

/**
 * Draws dim wine, bronze, or plum vine leaf clusters (NO GREEN anywhere).
 */
function drawFoliageCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rand: () => number,
  tint: string,
  highlight: string
) {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  const leaves = 6 + Math.floor(rand() * 4);
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const dist = size * (0.08 + rand() * 0.18);
    const lx = cx + Math.cos(a) * dist;
    const ly = cy + Math.sin(a) * dist;
    const lr = size * (0.16 + rand() * 0.1);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(a + Math.PI * 0.5);
    const g = ctx.createRadialGradient(0, -lr * 0.2, lr * 0.08, 0, 0, lr * 1.15);
    g.addColorStop(0, highlight);
    g.addColorStop(0.6, tint);
    g.addColorStop(1, 'rgba(20, 8, 18, 0.25)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -lr);
    ctx.bezierCurveTo(lr * 0.72, -lr * 0.45, lr * 0.68, lr * 0.55, 0, lr * 0.95);
    ctx.bezierCurveTo(-lr * 0.68, lr * 0.55, -lr * 0.72, -lr * 0.45, 0, -lr);
    ctx.fill();
    ctx.restore();
  }
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const cx = x + size * 0.5;
  const cy = y + size * 0.5;
  const coreR = size * 0.1;
  const haloR = coreR * 3.2;

  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
  halo.addColorStop(0, 'rgba(255, 224, 184, 0.9)');
  halo.addColorStop(0.28, 'rgba(255, 196, 140, 0.42)');
  halo.addColorStop(0.65, 'rgba(255, 176, 130, 0.12)');
  halo.addColorStop(1, 'rgba(255, 176, 130, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 1.4);
  core.addColorStop(0, 'rgba(255, 250, 238, 1)');
  core.addColorStop(0.6, 'rgba(255, 210, 165, 0.85)');
  core.addColorStop(1, 'rgba(255, 196, 140, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR * 1.4, 0, Math.PI * 2);
  ctx.fill();
}

function createSpriteAtlases(): { sheetA: HTMLCanvasElement; sheetB: HTMLCanvasElement } {
  const w = ATLAS_COLS * CELL;
  const h = ATLAS_ROWS * CELL;
  const sheetA = document.createElement('canvas');
  sheetA.width = w;
  sheetA.height = h;
  const ctx = sheetA.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const rand = mulberry32(42077);

  for (let row = 0; row < ATLAS_ROWS; row++) {
    for (let col = 0; col < ATLAS_COLS; col++) {
      const x = col * CELL;
      const y = row * CELL;
      if (row === 0) {
        // Pool 0a: peach grape bunches alternating with pink blossom sprays
        if (col % 2 === 0) drawGrapeBunch(ctx, x, y, CELL, rand);
        else drawBlossomSpray(ctx, x, y, CELL, rand, ['#a82850', '#ff7fb0', '#ffc2de']);
      } else if (row === 1) {
        // Pool 0b: pink and rose blossom sprays
        const pal: [string, string, string] =
          col % 2 === 0 ? ['#a82c56', '#e85a8b', '#ffc2de'] : ['#8a2648', '#d8466e', '#ffb8cf'];
        drawBlossomSpray(ctx, x, y, CELL, rand, pal);
      } else if (row === 2) {
        // Pool 1 (dominant): lilac wisteria racemes
        const pal: [string, string, string] =
          col % 3 === 0
            ? ['#5e3cb8', '#9c7be0', '#e5d6ff']
            : col % 3 === 1
            ? ['#6e4fc8', '#b08ff0', '#efe4ff']
            : ['#7b52c9', '#ab8ee8', '#dcc8ff'];
        drawWisteriaRaceme(ctx, x, y, CELL, rand, pal[0], pal[1], pal[2], true);
      } else if (row === 3) {
        // Pool 2a: pink blossoms alternating with violet wisteria
        if (col % 2 === 0) {
          drawWisteriaRaceme(ctx, x, y, CELL, rand, '#4b2fa0', '#6e4fc8', '#cfbaff', true);
        } else {
          drawBlossomSpray(ctx, x, y, CELL, rand, ['#9c2c58', '#ff7fb0', '#ffd6e8']);
        }
      } else if (row === 4) {
        // Pool 2b: mixed sprays (wisteria + white-pink blossoms + grapes)
        if (col % 3 === 0) {
          drawWisteriaRaceme(ctx, x, y, CELL, rand, '#6444b8', '#a884ea', '#f4ecff', false);
          drawBlossom(ctx, x + CELL * 0.62, y + CELL * 0.56, CELL * 0.16, '#b04872', '#ffb0d4', '#fff0f6', 5, rand() * 3);
        } else if (col % 3 === 1) {
          drawGrapeBunch(ctx, x, y, CELL, rand);
        } else {
          drawBlossomSpray(ctx, x, y, CELL, rand, ['#9e7be0', '#e2d2ff', '#fff7fc']);
        }
      } else if (row === 5) {
        // Leaves (NO green!): 7 wine / bronze / plum clusters + 1 warm sparkle
        if (col === 7) {
          drawSparkle(ctx, x, y, CELL);
        } else if (col % 3 === 0) {
          drawFoliageCluster(ctx, x, y, CELL, rand, '#762648', '#b34670');
        } else if (col % 3 === 1) {
          drawFoliageCluster(ctx, x, y, CELL, rand, '#703e28', '#aa6342');
        } else {
          drawFoliageCluster(ctx, x, y, CELL, rand, '#4e2860', '#864ea0');
        }
      } else {
        // Row 6 (ceiling sprites): alternating pink blossom sprays & lilac wisteria
        if (col % 2 === 0) {
          drawBlossomSpray(ctx, x, y, CELL, rand, ['#8e2d56', '#d85c8c', '#ffc8df']);
        } else {
          drawWisteriaRaceme(ctx, x, y, CELL, rand, '#5a3db5', '#9c7be0', '#e4d6ff', false);
        }
      }
    }
  }

  // Sheet B: mirror each cell horizontally
  const sheetB = document.createElement('canvas');
  sheetB.width = w;
  sheetB.height = h;
  const ctxB = sheetB.getContext('2d')!;
  for (let row = 0; row < ATLAS_ROWS; row++) {
    for (let col = 0; col < ATLAS_COLS; col++) {
      ctxB.save();
      ctxB.translate(col * CELL + CELL, row * CELL);
      ctxB.scale(-1, 1);
      ctxB.drawImage(sheetA, col * CELL, row * CELL, CELL, CELL, 0, 0, CELL, CELL);
      ctxB.restore();
    }
  }

  return { sheetA, sheetB };
}

function createDustTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 224, 192, 0.9)');
  g.addColorStop(0.35, 'rgba(220, 188, 255, 0.45)');
  g.addColorStop(1, 'rgba(200, 160, 240, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGodRayTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(220, 196, 255, 0.34)');
  g.addColorStop(0.45, 'rgba(255, 196, 168, 0.14)');
  g.addColorStop(1, 'rgba(20, 12, 28, 0)');
  ctx.fillStyle = g;

  const hMask = ctx.createRadialGradient(w / 2, 0, 10, w / 2, h * 0.25, w * 0.72);
  hMask.addColorStop(0, 'rgba(255, 232, 210, 0.4)');
  hMask.addColorStop(0.5, 'rgba(210, 175, 255, 0.12)');
  hMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = hMask;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Falling Petals 2D Sprite Pre-renderer (exact colors & blur levels)
// ============================================================================
const PETAL_GRADIENTS: [string, string][] = [
  ['#c93a7c', '#ffc2de'],
  ['#d8466e', '#ffd0d9'],
  ['#7c4ad0', '#e0cbff'],
  ['#e2804a', '#ffdcb4'],
  ['#b0378f', '#ffb3e0'],
];
const PETAL_BLURS = [0, 1.5, 4, 8];

function createPetalSprites(): HTMLCanvasElement[][] {
  const spriteSize = 64;
  const pad = 20;
  const full = spriteSize + pad * 2;
  const s = spriteSize * 0.68;

  return PETAL_GRADIENTS.map(([deep, light]) =>
    PETAL_BLURS.map((blur) => {
      const c = document.createElement('canvas');
      c.width = full;
      c.height = full;
      const ctx = c.getContext('2d')!;
      ctx.save();
      ctx.translate(full / 2, full / 2);
      if (blur > 0) ctx.filter = `blur(${blur}px)`;

      const grad = ctx.createLinearGradient(0, -s * 0.55, 0, s * 0.55);
      grad.addColorStop(0, light);
      grad.addColorStop(1, deep);
      ctx.fillStyle = grad;

      // Teardrop with notched tip
      ctx.beginPath();
      ctx.moveTo(0, s * 0.48);
      ctx.bezierCurveTo(s * 0.56, s * 0.28, s * 0.54, -s * 0.36, s * 0.04, -s * 0.44);
      ctx.lineTo(0, -s * 0.38);
      ctx.lineTo(-s * 0.04, -s * 0.44);
      ctx.bezierCurveTo(-s * 0.54, -s * 0.36, -s * 0.56, s * 0.28, 0, s * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return c;
    })
  );
}

// ============================================================================
// Post-processing shader: Chromatic Split + Speed Vignette + Subtle Film Grain
// ============================================================================
const AtmospherePostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSplit: { value: 0.0022 },
    uVigShrink: { value: 0 },
    uGrain: { value: 0.02 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSplit;
    uniform float uVigShrink;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      float offset = uSplit * dist;
      float r = texture2D(tDiffuse, vUv + dir * offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - dir * offset).b;
      vec3 col = vec3(r, g, b);

      // Soft warm-dark floor like the #0E0E0E stage
      float vigOuter = mix(0.86, 0.58, clamp(uVigShrink, 0.0, 0.5));
      float vig = smoothstep(vigOuter, 0.16, dist);
      col *= mix(0.32, 1.0, vig);

      // Subtle film grain
      float n = (rand(vUv * 480.0 + fract(uTime * 11.3)) - 0.5) * uGrain;
      col += n;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// ============================================================================
// Canopy Point Cloud Custom GLSL Shaders
// ============================================================================
const CANOPY_VERTEX_SHADER = `
  attribute float aSeed;
  attribute float aPool; // 0=pool0(rows 0-1), 1=pool1(row 2), 2=pool2(rows 3-4), 3=leaves(row 5), 4=floor/ceiling(row 6)
  attribute float aNoise;
  attribute float aScale;
  attribute vec3 aDisperse;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uCamZ;
  uniform float uTunnelLen;
  uniform float uHoverProgress;
  uniform vec2 uMouse;
  uniform vec2 uTapPos;
  uniform float uTapPulse;
  uniform float uFlowerBaseScale;
  uniform float uLeavesBaseScale;
  uniform float uFlowerBloomDist;
  uniform float uLeafGrowDist;
  uniform float uRepulsion;
  uniform float uIntro;
  uniform float uNear;
  uniform float uFar;

  varying float vSeed;
  varying float vPool;
  varying float vNoise;
  varying float vHover;
  varying float vDisperse;
  varying float vFog;
  varying float vWorldY;
  varying float vGrow;

  void main() {
    vSeed = aSeed;
    vPool = aPool;
    vNoise = aNoise;

    // Seamless infinite tunnel wrap along Z relative to camera
    vec3 pos = position;
    float relZ = mod(pos.z - uCamZ + uTunnelLen, uTunnelLen) - uTunnelLen + 6.0;
    pos.z = relZ;

    // Gentle living breeze sway
    float breeze = sin(uTime * (0.45 + aSeed * 0.4) + aSeed * 12.0 + pos.x * 0.25);
    pos.x += breeze * 0.22;
    pos.y += cos(uTime * (0.35 + aNoise * 0.3) + aNoise * 10.0) * 0.14;

    // Distance-based bloom/grow as camera glides forward
    float dist = max(1.0, -relZ);
    float isLeaf = step(2.5, aPool) * (1.0 - step(3.5, aPool));
    float grow = smoothstep(
      isLeaf > 0.5 ? uLeafGrowDist : uFlowerBloomDist + 24.0,
      isLeaf > 0.5 ? 6.0 : 4.0,
      dist
    ) * uIntro;
    vGrow = grow;
    vWorldY = pos.y;

    // Smoothstep dispersal outward into glowing bokeh field on CTA hover
    float p = clamp(uHoverProgress, 0.0, 1.0);
    float smoothP = p * p * (3.0 - 2.0 * p);
    vDisperse = smoothP;
    vec3 dispersedPos = pos + aDisperse * smoothP * 1.334;

    vec4 mvPos = modelViewMatrix * vec4(dispersedPos, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;
    vec2 ndc = clipPos.xy / max(0.0001, clipPos.w);

    // Cursor push & brighten (uMouse is in 0..1 with Y inverted for scaleY(-1))
    vec2 mNdc = uMouse * 2.0 - 1.0;
    vec2 diff = ndc - mNdc;
    diff.x *= 1.45;
    float dMouse = length(diff);
    float hover = smoothstep(0.42, 0.0, dMouse) * (1.0 - smoothP * 0.7);

    // Interactive tap/click shockwave ripple push & glow
    vec2 tNdc = uTapPos * 2.0 - 1.0;
    vec2 tDiff = ndc - tNdc;
    tDiff.x *= 1.45;
    float dTap = length(tDiff);
    float ringPos = (1.0 - uTapPulse) * 1.15;
    float tapWave = smoothstep(0.32, 0.0, abs(dTap - ringPos)) * uTapPulse;

    vHover = clamp(hover + tapWave * 1.35, 0.0, 1.5);

    // Push flowers & leaves smoothly outward from cursor and tap shockwave
    float pushStrength = hover * uRepulsion * (isLeaf > 0.5 ? 1.8 : 3.2);
    vec2 pushDir = normalize(diff + vec2(0.0001));
    dispersedPos.x += pushDir.x * pushStrength;
    dispersedPos.y += pushDir.y * pushStrength;
    dispersedPos.z += hover * 0.6;

    if (tapWave > 0.001) {
      vec2 tapDir = normalize(tDiff + vec2(0.0001));
      dispersedPos.x += tapDir.x * tapWave * 4.2;
      dispersedPos.y += tapDir.y * tapWave * 4.2;
      dispersedPos.z += tapWave * 1.1;
    }

    mvPos = modelViewMatrix * vec4(dispersedPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float depth = max(1.0, -mvPos.z);
    float base = isLeaf > 0.5 ? uLeavesBaseScale : uFlowerBaseScale;
    float sizeFactor = (base * aScale * (0.45 + 0.55 * grow)) / (depth * 42.0);
    // Shrink gently into glowing bokeh orbs when dispersed
    sizeFactor *= mix(1.0, 0.58 + aSeed * 0.45, smoothP);
    sizeFactor *= (1.0 + hover * 0.35);

    gl_PointSize = clamp(sizeFactor * uPixelRatio, 2.0, 118.0);

    // Fog falloff (fades to dark at far end and very near clip)
    float farFade = smoothstep(uFar, uNear + 12.0, depth);
    float nearFade = smoothstep(1.2, 6.2, depth);
    vFog = farFade * nearFade;
  }
`;

const CANOPY_FRAGMENT_SHADER = `
  uniform sampler2D uSheetA;
  uniform sampler2D uSheetB;
  uniform float uTime;
  uniform float uBrightnessOnTouch;

  varying float vSeed;
  varying float vPool;
  varying float vNoise;
  varying float vHover;
  varying float vDisperse;
  varying float vFog;
  varying float vWorldY;
  varying float vGrow;

  void main() {
    float isLeaf = step(2.5, vPool) * (1.0 - step(3.5, vPool));
    float isFloor = step(3.5, vPool);

    // Determine atlas row (0..6, flipped so canvas row 0 maps cleanly)
    float row = 2.0;
    if (vPool < 0.5) {
      row = vSeed > 0.48 ? 0.0 : 1.0;
    } else if (vPool < 1.5) {
      row = 2.0;
    } else if (vPool < 2.5) {
      row = vSeed > 0.5 ? 3.0 : 4.0;
    } else if (vPool < 3.5) {
      row = 5.0;
    } else {
      row = 6.0;
    }
    float col = floor(clamp(isLeaf > 0.5 ? vSeed : vNoise, 0.0, 0.999) * 8.0);

    // Gentle sway rotation; only leaves and floor sprites take random angle!
    float baseAngle = (vSeed * 6.28318 * 2.0 - 6.28318) * max(isLeaf, isFloor);
    float sway = sin(vSeed * 9.0 + uTime * (0.4 + vSeed * 0.45)) * 0.24;
    float ang = baseAngle * vGrow + sway;
    float cs = cos(ang);
    float sn = sin(ang);

    vec2 puv = gl_PointCoord - 0.5;
    vec2 ruv = vec2(puv.x * cs - puv.y * sn, puv.x * sn + puv.y * cs) + 0.5;
    if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) discard;

    vec2 cellSize = vec2(1.0 / 8.0, 1.0 / 7.0);
    // WebGL flipY=true => row 0 is at top (v = 1 - (row + ruv.y)/7)
    vec2 atlasUv = vec2(
      (col + ruv.x) * cellSize.x,
      1.0 - (row + ruv.y) * cellSize.y
    );

    vec4 colA = texture2D(uSheetA, atlasUv);
    vec4 colB = texture2D(uSheetB, atlasUv);
    float sigMix = 1.0 / (1.0 + exp(-15.0 * (vSeed - 0.5)));
    vec4 tex = mix(colA, colB, sigMix);

    // Soft glowing bokeh orb when hovering CTA to disperse
    float distCenter = length(gl_PointCoord - 0.5) * 2.0;
    float orbAlpha = smoothstep(1.0, 0.08, distCenter);
    orbAlpha = pow(orbAlpha, 1.85);

    vec3 orbColor = vec3(0.84, 0.72, 0.98);
    if (vPool < 0.5) orbColor = vec3(1.0, 0.78, 0.58);      // warm peach gold
    else if (vPool < 1.5) orbColor = vec3(0.82, 0.68, 1.0); // glowing lilac
    else if (vPool < 2.5) orbColor = vec3(1.0, 0.58, 0.78); // luminous rose pink
    else if (vPool < 3.5) orbColor = vec3(0.95, 0.74, 0.58);// amber sparkle

    vec3 rgb = tex.rgb;
    float alpha = tex.a;

    // Warm lilac sheen on leaves (no green)
    if (isLeaf > 0.5) {
      vec3 sheen = mix(vec3(1.0), vec3(0.92, 0.78, 0.98) * 1.45, clamp((vWorldY + 1.5) * 0.35, 0.0, 1.0));
      rgb *= sheen * 0.78;
      // Leaves fade away during dispersal so only luminous orbs float
      alpha *= (1.0 - vDisperse * 0.92);
    }

    // Cursor hover brightness boost on flowers
    rgb *= 1.0 + (1.0 - isLeaf) * uBrightnessOnTouch * vHover * 4.5;

    // Subtle sparkle twinkle on warm sparkle cell (row 5, col 7)
    if (isLeaf > 0.5 && col > 6.5) {
      float twinkle = 0.65 + 0.55 * sin(uTime * 2.8 + vSeed * 25.0);
      rgb *= vec3(1.25, 1.08, 0.9) * twinkle;
    }

    // Blend flower sprites into glowing bokeh orbs on dispersal
    vec3 finalRgb = mix(rgb, orbColor * 1.35, vDisperse);
    float finalAlpha = mix(alpha, orbAlpha * 0.92, vDisperse);
    if (isLeaf > 0.5 && col < 6.5) {
      finalAlpha *= (1.0 - vDisperse * 0.85);
    }

    finalAlpha *= vFog;
    if (finalAlpha < 0.02) discard;

    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

export function WisteriaCanopyBg({
  dispersing = false,
  entering = false,
  soundEnabled = false,
  onReady,
  className = '',
}: WisteriaCanopyBgProps) {
  const webglMountRef = useRef<HTMLDivElement>(null);
  const petalsCanvasRef = useRef<HTMLCanvasElement>(null);
  const dispersingRef = useRef(dispersing);
  const enteringRef = useRef(entering);
  const soundEnabledRef = useRef(soundEnabled);
  const onReadyRef = useRef(onReady);
  const audioStateRef = useRef<{
    ctx: AudioContext | null;
    master: GainNode | null;
    filter: BiquadFilterNode | null;
  }>({ ctx: null, master: null, filter: null });

  useEffect(() => {
    dispersingRef.current = dispersing;
    // Muffle ambient audio softly when hovering CTA
    const audio = audioStateRef.current;
    if (audio.ctx && audio.filter && audio.master && soundEnabledRef.current && !enteringRef.current) {
      const now = audio.ctx.currentTime;
      audio.filter.frequency.cancelScheduledValues(now);
      audio.filter.frequency.setTargetAtTime(dispersing ? 260 : 880, now, 0.25);
    }
  }, [dispersing]);

  useEffect(() => {
    enteringRef.current = entering;
    if (entering) {
      const audio = audioStateRef.current;
      if (audio.ctx && audio.master && audio.filter) {
        const now = audio.ctx.currentTime;
        audio.filter.frequency.cancelScheduledValues(now);
        audio.filter.frequency.setTargetAtTime(1600, now, 0.45);
        audio.master.gain.cancelScheduledValues(now);
        audio.master.gain.setTargetAtTime(0.0, now, 0.9);
      }
    }
  }, [entering]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    if (soundEnabled && !audioStateRef.current.ctx) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = 0.0;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 880;
        filter.Q.value = 0.7;

        // Lush night-garden ambient chord (Dmaj9-ish ethereal pad)
        const freqs = [146.83, 220.0, 277.18, 329.63, 415.3];
        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
          osc.frequency.value = f;
          osc.detune.value = (idx - 2) * 3.5;

          const g = ctx.createGain();
          g.gain.value = idx === 0 ? 0.14 : 0.07;

          // Subtle slow breath LFO
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = 0.09 + idx * 0.03;
          lfoGain.gain.value = 0.025;
          lfo.connect(lfoGain).connect(g.gain);
          lfo.start();

          osc.connect(g).connect(filter);
          osc.start();
        });

        filter.connect(master).connect(ctx.destination);
        audioStateRef.current = { ctx, master, filter };
      } catch {
        // Audio unsupported
      }
    }

    const audio = audioStateRef.current;
    if (audio.ctx && audio.master) {
      if (soundEnabled && audio.ctx.state === 'suspended') {
        audio.ctx.resume().catch(() => {});
      }
      const now = audio.ctx.currentTime;
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setTargetAtTime(soundEnabled ? 0.18 : 0.0, now, 0.45);
    }
  }, [soundEnabled]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  // Main WebGL & 2D Petals effect (mounts once)
  useEffect(() => {
    const mount = webglMountRef.current;
    const petalsCanvas = petalsCanvasRef.current;
    if (!mount || !petalsCanvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Detect software WebGL strictly from renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    // ------------------------------------------------------------------------
    // Three.js Scene Setup
    // ------------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09070d);

    const baseFov = 32;
    const camera = new THREE.PerspectiveCamera(baseFov, width / height, 1, 90);
    camera.position.set(0, 0.4, 0);

    const breathGroup = new THREE.Group();
    scene.add(breathGroup);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    // Procedural Sprite Atlases
    const { sheetA, sheetB } = createSpriteAtlases();
    const texA = new THREE.CanvasTexture(sheetA);
    texA.colorSpace = THREE.SRGBColorSpace;
    texA.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texA.needsUpdate = true;

    const texB = new THREE.CanvasTexture(sheetB);
    texB.colorSpace = THREE.SRGBColorSpace;
    texB.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texB.needsUpdate = true;

    // ------------------------------------------------------------------------
    // Build Arched Canopy Point Cloud Geometry (looping tunnel)
    // Remember: canvas is flipped with CSS scaleY(-1), so negative Y in 3D
    // appears at the TOP of the screen! We build the valley floor at negative Y
    // (ceiling on screen) and arch down on left/right sides with a dark open center.
    // ------------------------------------------------------------------------
    const TUNNEL_LEN = 76;
    const PARTICLE_COUNT = 2650;
    const rand = mulberry32(9931);

    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const seeds = new Float32Array(PARTICLE_COUNT);
    const pools = new Float32Array(PARTICLE_COUNT);
    const noises = new Float32Array(PARTICLE_COUNT);
    const scales = new Float32Array(PARTICLE_COUNT);
    const disperses = new Float32Array(PARTICLE_COUNT * 3);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const z = -rand() * TUNNEL_LEN;
      const u = rand();

      // Decide pool: keep lilac wisteria dominant, wine/plum leaves framing flanks, peach grapes accents
      let pool = 1;
      if (u < 0.34) pool = 3; // wine/bronze/plum foliage (most numerous base framing)
      else if (u < 0.62) pool = 1; // lilac wisteria (dominant blossom!)
      else if (u < 0.77) pool = 0; // peach grapes + pink blossoms
      else if (u < 0.91) pool = 2; // violet wisteria + mixed sprays
      else pool = 4; // ceiling spray fill

      // Arch angle: keep lower/center corridor wide open and dark behind the auth card!
      // Angle around top-half arch (from -0.15π to 1.15π around valley floor)
      const angle = (rand() - 0.5) * Math.PI * 1.48;
      // Push radial distance farther out around center (angle near 0) so headline/form stays dark & clear
      const sideFactor = Math.abs(Math.sin(angle));
      const radiusX = 7.4 + sideFactor * 6.8 + rand() * 8.2;
      const radiusY = 5.4 + rand() * 4.4;

      // In world coords (flipped by scaleY(-1)):
      // cos(angle) > 0 => bottom of 3D => TOP of screen (hanging arch!)
      let px = Math.sin(angle) * radiusX;
      let py = -Math.cos(angle) * radiusY - 1.2 + rand() * 2.4;

      // Ceiling sprites fill upper canopy edges
      if (pool === 4) {
        px = (rand() - 0.5) * 26;
        py = -5.2 - rand() * 3.8;
      }

      // Carve extra open dark negative space in the middle behind the login card
      const centerDist = Math.abs(px);
      if (centerDist < 5.6 && py > -4.8) {
        px += (px >= 0 ? 1 : -1) * (4.8 - centerDist * 0.55);
        py -= 1.8;
      }

      // Drape delicate hanging lilac curtains slightly lower at the edges
      if ((pool === 1 || pool === 0 || pool === 2) && centerDist > 6.0 && rand() > 0.45) {
        py += rand() * 5.6;
      }

      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = z;

      seeds[i] = rand();
      pools[i] = pool;
      noises[i] = rand();
      scales[i] = pool === 3 ? 0.65 + rand() * 0.85 : 0.72 + rand() * 1.05;

      // Outward dispersed glowing orb position within ±100 × ±65
      disperses[i * 3] = (rand() - 0.5) * 62 + Math.sign(px || 1) * 14;
      disperses[i * 3 + 1] = (rand() - 0.5) * 42;
      disperses[i * 3 + 2] = (rand() - 0.5) * 28;
    }

    const canopyGeo = new THREE.BufferGeometry();
    canopyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    canopyGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    canopyGeo.setAttribute('aPool', new THREE.BufferAttribute(pools, 1));
    canopyGeo.setAttribute('aNoise', new THREE.BufferAttribute(noises, 1));
    canopyGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    canopyGeo.setAttribute('aDisperse', new THREE.BufferAttribute(disperses, 3));

    const canopyUniforms = {
      uSheetA: { value: texA },
      uSheetB: { value: texB },
      uTime: { value: 0 },
      uPixelRatio: { value: dpr },
      uCamZ: { value: 0 },
      uTunnelLen: { value: TUNNEL_LEN },
      uHoverProgress: { value: 0 },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uTapPos: { value: new THREE.Vector2(0.5, 0.5) },
      uTapPulse: { value: 0 },
      uFlowerBaseScale: { value: 3853.0 },
      uLeavesBaseScale: { value: 2500.0 },
      uFlowerBloomDist: { value: 24.0 },
      uLeafGrowDist: { value: 55.0 },
      uRepulsion: { value: 0.5 },
      uBrightnessOnTouch: { value: 0.5 },
      uIntro: { value: 0.0 },
      uNear: { value: 10.0 },
      uFar: { value: 77.0 },
    };

    const canopyMat = new THREE.ShaderMaterial({
      uniforms: canopyUniforms,
      vertexShader: CANOPY_VERTEX_SHADER,
      fragmentShader: CANOPY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const canopyPoints = new THREE.Points(canopyGeo, canopyMat);
    canopyPoints.frustumCulled = false;
    breathGroup.add(canopyPoints);

    // ------------------------------------------------------------------------
    // Floating Atmospheric Dust Motes
    // ------------------------------------------------------------------------
    const dustCount = 120;
    const dustPos = new Float32Array(dustCount * 3);
    const dustPhase = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 32;
      dustPos[i * 3 + 1] = (rand() - 0.5) * 18;
      dustPos[i * 3 + 2] = -4 - rand() * 44;
      dustPhase[i] = rand() * Math.PI * 2;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));
    const dustTex = createDustTexture();
    const dustMat = new THREE.PointsMaterial({
      map: dustTex,
      size: 0.95,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xf4dcf8,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    breathGroup.add(dustPoints);

    // ------------------------------------------------------------------------
    // Three Soft God-Ray Light Shafts (overhead, subtle)
    // ------------------------------------------------------------------------
    const godRayTex = createGodRayTexture();
    const rayMeshes: THREE.Mesh[] = [];
    const rayGeo = new THREE.PlaneGeometry(18, 28);
    const raySpecs = [
      { x: -11, y: -2, z: -26, rot: 0.28, opacity: 0.14 },
      { x: 0, y: -3.5, z: -34, rot: -0.05, opacity: 0.11 },
      { x: 11, y: -1.8, z: -28, rot: -0.32, opacity: 0.14 },
    ];
    raySpecs.forEach((spec) => {
      const m = new THREE.MeshBasicMaterial({
        map: godRayTex,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(rayGeo, m);
      mesh.position.set(spec.x, spec.y, spec.z);
      mesh.rotation.z = spec.rot;
      breathGroup.add(mesh);
      rayMeshes.push(mesh);
    });

    // ------------------------------------------------------------------------
    // Post-Processing Composer (Bloom + Chromatic Split + Speed Vignette + Grain)
    // Skipped on software WebGL so rendering stays fast & responsive
    // ------------------------------------------------------------------------
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let postPass: ShaderPass | null = null;

    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));

      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.45, 0.32, 0.36);
      composer.addPass(bloomPass);

      postPass = new ShaderPass(AtmospherePostShader);
      composer.addPass(postPass);

      renderer.compile(scene, camera);
    }

    // ------------------------------------------------------------------------
    // Falling Petals 2D Canvas Engine
    // ------------------------------------------------------------------------
    const pCtx = petalsCanvas.getContext('2d')!;
    const petalSprites = createPetalSprites();

    interface Petal {
      x: number;
      y: number;
      z: number;
      size: number;
      speed: number;
      swayAmp: number;
      swayFreq: number;
      swayPhase: number;
      rot: number;
      spin: number;
      flip: number;
      flipSpeed: number;
      colIdx: number;
      blurIdx: number;
      vx: number;
      vy: number;
    }

    const getPetalCount = (w: number, h: number) =>
      Math.max(30, Math.min(80, Math.round((w * h) / 18000)));

    const spawnPetal = (p: Petal, w: number, h: number, initial = false) => {
      const z = Math.random();
      p.z = z;
      p.size = 9 + z * z * 44;
      p.speed = 18 + z * 46 + Math.random() * 10;
      p.swayAmp = 14 + Math.random() * 30;
      p.swayFreq = 0.5 + Math.random() * 0.9;
      p.swayPhase = Math.random() * Math.PI * 2;
      p.rot = Math.random() * Math.PI * 2;
      p.spin = (Math.random() - 0.5) * 1.6;
      p.flip = Math.random() * Math.PI * 2;
      p.flipSpeed = 1.2 + Math.random() * 2.2;
      p.colIdx = Math.floor(Math.random() * PETAL_GRADIENTS.length);
      p.blurIdx = z > 0.88 ? 3 : z > 0.72 ? 2 : z < 0.12 ? 1 : 0;
      p.x = Math.random() * w;
      p.y = initial ? Math.random() * h : -(60 + Math.random() * 270);
      p.vx = 0;
      p.vy = 0;
    };

    const resizePetals = () => {
      const pdpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      petalsCanvas.width = Math.round(width * pdpr);
      petalsCanvas.height = Math.round(height * pdpr);
      petalsCanvas.style.width = `${width}px`;
      petalsCanvas.style.height = `${height}px`;
      pCtx.setTransform(pdpr, 0, 0, pdpr, 0, 0);
    };
    resizePetals();

    const petals: Petal[] = [];
    const targetCount = getPetalCount(width, height);
    for (let i = 0; i < targetCount; i++) {
      const p = {} as Petal;
      spawnPetal(p, width, height, true);
      petals.push(p);
    }

    // ------------------------------------------------------------------------
    // Interaction State (Pointer, Virtual Scroll, Dispersal, Intro)
    // ------------------------------------------------------------------------
    let mouseTargetX = 0.5;
    let mouseTargetY = 0.5;
    let mouseAnimX = 0.5;
    let mouseAnimY = 0.5;

    let virtualScrollU = 0;
    let camScrollAnim = 0;
    let scrollVelocity = 0;
    let autoScrollFactor = 1.0;

    let hoverProgress = 0;
    let gust = 0;
    let enterProgress = 0;
    let enterTriggered = false;
    let introProgress = 0;
    let petalsAlpha = 0;
    let readyFired = false;
    let tapPulse = 0;

    interface BurstPetal {
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      rot: number;
      spin: number;
      life: number;
      maxLife: number;
      colIdx: number;
    }
    const burstPetals: BurstPetal[] = [];

    const triggerTapBurst = (clientX: number, clientY: number) => {
      const nx = clientX / Math.max(1, window.innerWidth);
      const ny = clientY / Math.max(1, window.innerHeight);
      canopyUniforms.uTapPos.value.set(nx, ny);
      tapPulse = 1.0;

      if (prefersReduced) return;
      const count = isSoftwareGl ? 6 : 10;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const speed = 75 + Math.random() * 145;
        burstPetals.push({
          x: clientX,
          y: clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 25,
          size: 12 + Math.random() * 16,
          rot: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 6,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          colIdx: Math.floor(Math.random() * PETAL_GRADIENTS.length),
        });
      }
      // Keep burst array bounded
      if (burstPetals.length > 60) {
        burstPetals.splice(0, burstPetals.length - 60);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      mouseTargetX = e.clientX / Math.max(1, window.innerWidth);
      mouseTargetY = e.clientY / Math.max(1, window.innerHeight);
    };

    const handlePointerDown = (e: PointerEvent) => {
      mouseTargetX = e.clientX / Math.max(1, window.innerWidth);
      mouseTargetY = e.clientY / Math.max(1, window.innerHeight);
      triggerTapBurst(e.clientX, e.clientY);
    };

    const handleWheel = (e: WheelEvent) => {
      virtualScrollU += e.deltaY * 0.85;
      scrollVelocity = THREE.MathUtils.clamp(scrollVelocity + e.deltaY * 0.04, -10, 10);
    };

    let lastTouchY: number | null = null;
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) lastTouchY = e.touches[0].clientY;
    };
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0 && lastTouchY !== null) {
        const dy = (lastTouchY - e.touches[0].clientY) * 2.2;
        lastTouchY = e.touches[0].clientY;
        virtualScrollU += dy;
        scrollVelocity = THREE.MathUtils.clamp(scrollVelocity + dy * 0.05, -10, 10);
      }
    };
    const handleTouchEnd = () => {
      lastTouchY = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') virtualScrollU += 120;
      else if (e.key === 'ArrowUp') virtualScrollU -= 120;
    };

    const handleResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height);
      canopyUniforms.uPixelRatio.value = dpr;
      if (composer) composer.setSize(width, height);
      if (bloomPass) bloomPass.resolution.set(width, height);
      resizePetals();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);

    // ------------------------------------------------------------------------
    // Animation Loop (with software-WebGL afterDraw pacing)
    // ------------------------------------------------------------------------
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += prefersReduced ? dt * 0.25 : dt;

      // Fire ready callback cleanly after first setup
      if (!readyFired) {
        readyFired = true;
        window.setTimeout(() => {
          if (!disposed) onReadyRef.current?.();
        }, 120);
      }

      // Intro ease
      introProgress = THREE.MathUtils.clamp(introProgress + dt * 0.9, 0, 1);
      const easedIntro = 1 - Math.pow(1 - introProgress, 3);
      canopyUniforms.uIntro.value = easedIntro;

      // Entry fly-through ramp after login (0 -> 1 over ~2.1s)
      const isEntering = enteringRef.current;
      if (isEntering && !enterTriggered) {
        enterTriggered = true;
        canopyUniforms.uTapPos.value.set(0.5, 0.5);
        tapPulse = 1.0;
        // Celebratory petal burst outward from center as portal opens
        if (!prefersReduced) {
          const count = isSoftwareGl ? 12 : 24;
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const speed = 150 + Math.random() * 280;
            burstPetals.push({
              x: width * 0.5,
              y: height * 0.5,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 16 + Math.random() * 24,
              rot: Math.random() * Math.PI * 2,
              spin: (Math.random() - 0.5) * 7,
              life: 0,
              maxLife: 1.05 + Math.random() * 0.55,
              colIdx: Math.floor(Math.random() * PETAL_GRADIENTS.length),
            });
          }
        }
      }
      if (isEntering) {
        enterProgress = THREE.MathUtils.clamp(enterProgress + dt * 0.48, 0, 1);
      } else {
        enterProgress = Math.max(0, enterProgress - dt * 1.4);
      }
      // Smooth bell curve for rush peak & eased forward dive
      const enterBell = Math.sin(enterProgress * Math.PI);
      const enterEase = enterProgress * enterProgress * (3 - 2 * enterProgress);

      // Dispersal & gust transition (releases cleanly during entry dive so you fly through blossoms)
      const targetHover = isEntering ? 0.0 : dispersingRef.current ? 1.0 : 0.0;
      const rate = dispersingRef.current && !isEntering ? 2.5 : 3.2;
      hoverProgress += (targetHover - hoverProgress) * Math.min(1, dt * rate);
      gust += (Math.max(targetHover, enterBell * 1.35) - gust) * Math.min(1, dt * 3.0);
      canopyUniforms.uHoverProgress.value = hoverProgress;

      // Pause auto-scroll drift while dispersed
      const targetAuto = dispersingRef.current && !isEntering ? 0.0 : 1.0;
      autoScrollFactor += (targetAuto - autoScrollFactor) * Math.min(1, dt * 3.5);

      // Gentle idle forward drift + exhilarating post-login fly-through rush
      if (!prefersReduced) {
        const entrySpeed = isEntering ? (220 + enterBell * 1150) * dt : 0;
        virtualScrollU += 28 * autoScrollFactor * dt + entrySpeed;
      }

      const rangeA = Math.min(15 * Math.max(width, height), 20000);
      const scrollTarget = (virtualScrollU / Math.max(1000, rangeA)) * TUNNEL_LEN * 1.65;
      camScrollAnim += (scrollTarget - camScrollAnim) * Math.min(1, dt * (isEntering ? 6.5 : 4.2));
      scrollVelocity *= Math.exp(-dt * 4.5);

      // Decay tap shockwave smoothly (slower during entry so the wave sweeps further)
      if (tapPulse > 0) {
        tapPulse = Math.max(0, tapPulse - dt * (isEntering ? 1.05 : 1.6));
      }
      canopyUniforms.uTapPulse.value = tapPulse;

      // Cursor ease (invert Y because WebGL canvas is mirrored with scaleY(-1))
      mouseAnimX += (mouseTargetX - mouseAnimX) * Math.min(1, dt * 6.0);
      mouseAnimY += (mouseTargetY - mouseAnimY) * Math.min(1, dt * 6.0);
      canopyUniforms.uMouse.value.set(mouseAnimX, mouseAnimY);

      // Camera breath & FOV widen on dispersal or entry fly-through
      breathGroup.rotation.x =
        (1 - easedIntro) * -0.09 + Math.sin(elapsed * 0.35) * 0.018 * (1 - enterEase * 0.6);
      breathGroup.rotation.y =
        Math.sin(elapsed * 0.22) * 0.015 * (1 - enterEase * 0.6) + (mouseAnimX - 0.5) * 0.03 * (1 - enterEase);
      breathGroup.rotation.z = enterBell * 0.035;
      breathGroup.position.y = (mouseAnimY - 0.5) * 0.22 * (1 - enterEase);

      const targetFov = baseFov * (1 + hoverProgress * 0.42 + enterEase * 0.85);
      if (Math.abs(camera.fov - targetFov) > 0.01) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      canopyUniforms.uTime.value = elapsed;
      canopyUniforms.uCamZ.value = -camScrollAnim;

      // Subtle god-ray breathing + luminous swell as the portal opens
      rayMeshes.forEach((mesh, idx) => {
        const mat = mesh.material as THREE.MeshBasicMaterial;
        const baseOp = idx === 1 ? 0.1 : 0.13;
        mat.opacity =
          (baseOp * (0.82 + 0.18 * Math.sin(elapsed * 0.4 + idx * 1.9)) + enterBell * 0.28) *
          (1 - hoverProgress * 0.4);
      });

      // Dust slow forward drift + warp speed during entry
      dustPoints.position.z = ((elapsed * (0.65 + enterBell * 6.5)) % 14);

      if (postPass) {
        postPass.uniforms.uTime.value = elapsed;
        postPass.uniforms.uSplit.value =
          THREE.MathUtils.clamp(1 - (1 - (width - 768) / 672) * 0.6, 0.4, 1) * 0.0026 +
          enterBell * 0.0075;
        postPass.uniforms.uVigShrink.value = Math.min(
          0.5,
          Math.abs(scrollVelocity) * 0.05 + enterBell * 0.35
        );
      }

      // Render WebGL
      if (composer) composer.render();
      else renderer.render(scene, camera);

      // Render Falling Petals 2D Canvas
      petalsAlpha = Math.min(1, petalsAlpha + dt * 1.2);
      pCtx.clearRect(0, 0, width, height);

      if (petalsAlpha > 0.01) {
        const cx = width * 0.5;
        const cy = height * 0.5;
        const parallaxX = -(mouseAnimX - 0.5) * 60;
        const parallaxY = -(mouseAnimY - 0.5) * 34;

        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          const fallMul = 1 + gust * 0.6;
          p.y += p.speed * fallMul * dt;
          p.x += Math.sin(elapsed * p.swayFreq + p.swayPhase) * p.swayAmp * 0.35 * dt;
          p.rot += p.spin * dt;
          p.flip += p.flipSpeed * dt;

          // Outward gust during CTA hover dispersal
          if (gust > 0.01) {
            const dx = p.x - cx;
            const dy = p.y - cy;
            const len = Math.max(40, Math.hypot(dx, dy));
            p.vx += (dx / len) * 260 * (0.35 + p.z) * gust * dt;
            p.vy += (dy / len) * 160 * (0.35 + p.z) * gust * dt;
          }
          p.vx *= Math.exp(-dt * 2.4);
          p.vy *= Math.exp(-dt * 2.4);
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          if (p.y > height + 90 || p.x < -120 || p.x > width + 120) {
            spawnPetal(p, width, height, false);
          }

          const drawX = p.x + parallaxX * (0.2 + p.z);
          const drawY = p.y + parallaxY * (0.2 + p.z);
          const flipScale = 0.25 + 0.75 * Math.abs(Math.cos(p.flip));
          const alpha =
            petalsAlpha *
            (0.55 + p.z * 0.42) *
            (0.55 + 0.45 * Math.abs(Math.cos(p.flip)));

          const sprite = petalSprites[p.colIdx][p.blurIdx];
          const drawSize = p.size * 1.62;

          pCtx.save();
          pCtx.globalAlpha = alpha;
          pCtx.translate(drawX, drawY);
          pCtx.rotate(p.rot);
          pCtx.scale(flipScale, 1);
          pCtx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          pCtx.restore();
        }

        // Render tap/click burst petals radiating from pointer
        for (let i = burstPetals.length - 1; i >= 0; i--) {
          const bp = burstPetals[i];
          bp.life += dt;
          if (bp.life >= bp.maxLife) {
            burstPetals.splice(i, 1);
            continue;
          }
          const t = bp.life / bp.maxLife;
          bp.vy += 120 * dt;
          bp.vx *= Math.exp(-dt * 2.1);
          bp.vy *= Math.exp(-dt * 1.4);
          bp.x += bp.vx * dt;
          bp.y += bp.vy * dt;
          bp.rot += bp.spin * dt;

          const bAlpha = (1 - t) * (1 - t) * 0.95;
          const bScale = 0.75 + (1 - t) * 0.45;
          const bSprite = petalSprites[bp.colIdx][0];
          const bSize = bp.size * bScale * 1.5;

          pCtx.save();
          pCtx.globalAlpha = bAlpha;
          pCtx.translate(bp.x, bp.y);
          pCtx.rotate(bp.rot);
          pCtx.drawImage(bSprite, -bSize / 2, -bSize / 2, bSize, bSize);
          pCtx.restore();
        }
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);

      canopyGeo.dispose();
      canopyMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      dustTex.dispose();
      rayGeo.dispose();
      godRayTex.dispose();
      rayMeshes.forEach((m) => (m.material as THREE.Material).dispose());
      texA.dispose();
      texB.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Clean up Web Audio on unmount
  useEffect(() => {
    return () => {
      const audio = audioStateRef.current;
      if (audio.ctx) {
        audio.ctx.close().catch(() => {});
        audioStateRef.current = { ctx: null, master: null, filter: null };
      }
    };
  }, []);

  return (
    <div className={`fixed inset-0 pointer-events-none ${className}`}>
      {/* 3D WebGL canopy flipped vertically so the glowing valley hangs overhead */}
      <div
        ref={webglMountRef}
        aria-hidden="true"
        className="fixed inset-0 z-0 overflow-hidden bg-black [&_canvas]:block [&_canvas]:w-full [&_canvas]:h-full [&_canvas]:-scale-y-100"
      />
      {/* Falling pink, rose, lilac & peach petals (2D canvas over 3D, under UI) */}
      <canvas
        ref={petalsCanvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-10 pointer-events-none"
      />
    </div>
  );
}
