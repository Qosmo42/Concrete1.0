/**
 * Generates a clean-room cozy_48 2x4 NB3 pose mannequin card (140x105 virtual grid @ 15x = 2100x1575):
 *   - Top Row (F1-F4): Verbatim cozy_48 SE Standing Breathing Idle from nb3-pixel-character-craft
 *   - Bottom Row (F5-F8): cozy_48 SE Seated Typing at Desk (90-degree bent seated legs + alternating typing hands)
 * Strictly writes ONLY inside this project's nb3_pack/refs/ directory (read-only access to nb3 skill).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const NB3_SKILL_DIR = process.env.NB3_SKILL_DIR || path.join(os.homedir(), '.gemini', 'config', 'skills', 'nb3-pixel-character-craft');
const IDLE_2X4_SRC = path.join(NB3_SKILL_DIR, 'mannequins', 'cozy_48', 'iso8', 'cards', 'ref2_idle_SE_2x4.png');
const OUT_PATH = path.join(ROOT, 'nb3_pack', 'refs', 'mannequin_office_stand_sit_SE_2x4.png');

const VW = 140;
const VH = 105;
const SCALE = 15; // 140*15 = 2100, 105*15 = 1575 (exact 4:3 match!)

// Exact nb3-pixel-character-craft 4-tone limb-coding palette
const MAGENTA = [255, 0, 255, 255];
const OUTLINE = [18, 18, 22, 255];   // #121216
const C_LEFT  = [94, 98, 107, 255];  // #5E626B (character's LEFT / far limbs)
const C_MID   = [156, 160, 166, 255];// #9C9FA6 (head & waist belt)
const C_RIGHT = [216, 220, 227, 255];// #D8DCE3 (character's RIGHT / near limbs + torso)

const srcPng = PNG.sync.read(fs.readFileSync(IDLE_2X4_SRC));
const grid = new Uint8Array(VW * VH * 4);

function setV(x, y, rgba) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= VW || y >= VH) return;
  const i = (y * VW + x) * 4;
  grid[i] = rgba[0]; grid[i + 1] = rgba[1]; grid[i + 2] = rgba[2]; grid[i + 3] = rgba[3];
}

function getV(x, y) {
  if (x < 0 || y < 0 || x >= VW || y >= VH) return MAGENTA;
  const i = (y * VW + x) * 4;
  return [grid[i], grid[i + 1], grid[i + 2], grid[i + 3]];
}

function isMagenta(c) {
  return c[0] > 230 && c[1] < 30 && c[2] > 230;
}

// Fill canvas with pure magenta
for (let y = 0; y < VH; y++) {
  for (let x = 0; x < VW; x++) setV(x, y, MAGENTA);
}

// 1. Sample exact Top Row (y: 0..52) from official cozy_48 ref2_idle_SE_2x4.png
for (let vy = 0; vy < 52; vy++) {
  for (let vx = 0; vx < VW; vx++) {
    const sx = vx * SCALE + Math.floor(SCALE / 2);
    const sy = vy * SCALE + Math.floor(SCALE / 2);
    const si = (sy * srcPng.width + sx) * 4;
    setV(vx, vy, [srcPng.data[si], srcPng.data[si + 1], srcPng.data[si + 2], 255]);
  }
}

// Find exact head bbox in top-left slot (vx: 0..35, vy: 0..50) so we clone the exact cozy_48 head!
// Slot centers in cozy_48 2x4 are [18, 53, 88, 123], row base Y = [48, 100]
const CENTERS = [18, 53, 88, 123];

function drawFillDisc(buf, w, h, cx, cy, rx, ry, pid) {
  const x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) buf[y * w + x] = pid;
    }
  }
}

function drawCapsule(buf, w, h, x0, y0, x1, y1, r, pid) {
  const minX = Math.floor(Math.min(x0, x1) - r - 1);
  const maxX = Math.ceil(Math.max(x0, x1) + r + 1);
  const minY = Math.floor(Math.min(y0, y1) - r - 1);
  const maxY = Math.ceil(Math.max(y0, y1) + r + 1);
  const vx = x1 - x0, vy = y1 - y0;
  const len2 = vx * vx + vy * vy || 1;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
      const px = x0 + t * vx, py = y0 + t * vy;
      const d = Math.hypot(x - px, y - py);
      if (d <= r) buf[y * w + x] = pid;
    }
  }
}

// 2. Synthesize Bottom Row (F5-F8): cozy_48 SE Seated Typing at Desk (90-deg bent knees + typing hands!)
// PID codes: 0=empty, 1=HEAD(MID), 2=TORSO(RIGHT), 3=WAIST(MID), 4=R_ARM(RIGHT), 5=L_ARM(LEFT), 6=R_LEG(RIGHT), 7=L_LEG(LEFT), 9=OUTLINE
const PID_TO_COL = {
  1: C_MID,
  2: C_RIGHT,
  3: C_MID,
  4: C_RIGHT,
  5: C_LEFT,
  6: C_RIGHT,
  7: C_LEFT,
  9: OUTLINE,
};

const typingFrames = [
  // [headDy, rHandDx, rHandDy, lHandDx, lHandDy]
  { headDy: 0,  rDx: 7.5, rDy: 1.8, lDx: 9.8, lDy: -0.6 }, // F5: right hand taps down, left hand lifted
  { headDy: 0,  rDx: 7.8, rDy: -0.4, lDx: 10.0, lDy: 1.6 }, // F6: left hand taps down, right hand lifted
  { headDy: 1,  rDx: 8.2, rDy: 1.9, lDx: 9.6, lDy: -0.3 }, // F7: focused lean + right tap
  { headDy: 0,  rDx: 7.4, rDy: -0.2, lDx: 9.8, lDy: 1.5 }, // F8: settle + left tap
];

for (let fi = 0; fi < 4; fi++) {
  const f = typingFrames[fi];
  const sw = 34, sh = 48;
  const buf = new Uint8Array(sw * sh);
  const cx = 15; // slightly left of slot center so extended SE knees & typing hands stay comfortably inside 34px slot!
  const seatY = 31; // hip/seat height (feet touch y ~ 41)

  // Draw order: back to front (LEFT far limbs -> TORSO/WAIST -> RIGHT near limbs -> HEAD!)
  // 1) Far LEFT leg (seated 90° bend forward-right SE!)
  const lHipX = cx + 2.2, lHipY = seatY - 1.5;
  const lKneeX = cx + 7.2, lKneeY = seatY + 0.5;
  const lFootX = cx + 7.5, lFootY = seatY + 8.0;
  drawCapsule(buf, sw, sh, lHipX, lHipY, lKneeX, lKneeY, 2.1, 7);
  drawCapsule(buf, sw, sh, lKneeX, lKneeY, lFootX, lFootY, 1.85, 7);
  drawFillDisc(buf, sw, sh, lFootX + 1.2, lFootY + 0.5, 2.1, 1.3, 7);

  // 2) Far LEFT arm reaching forward-right onto keyboard (SE)
  const lShX = cx + 3.2, lShY = seatY - 9.0 + f.headDy * 0.5;
  const lElbX = cx + 5.6, lElbY = seatY - 4.8 + f.headDy * 0.5;
  const lHandX = cx + f.lDx, lHandY = seatY - 4.8 + f.lDy;
  drawCapsule(buf, sw, sh, lShX, lShY, lElbX, lElbY, 1.7, 5);
  drawCapsule(buf, sw, sh, lElbX, lElbY, lHandX, lHandY, 1.55, 5);
  drawFillDisc(buf, sw, sh, lHandX, lHandY, 1.65, 1.5, 5);

  // 3) Torso (upright slight forward desk focus) + Waist belt cleanly aligned with hip
  drawFillDisc(buf, sw, sh, cx - 0.1, seatY - 6.8 + f.headDy * 0.5, 4.7, 4.2, 2);
  drawFillDisc(buf, sw, sh, cx + 0.5, seatY - 2.2 + f.headDy * 0.3, 4.1, 2.5, 3);

  // 4) Near RIGHT leg (seated 90° bend forward-right SE, slightly lower/closer than far leg!)
  const rHipX = cx - 1.4, rHipY = seatY + 0.2;
  const rKneeX = cx + 3.4, rKneeY = seatY + 2.5;
  const rFootX = cx + 3.6, rFootY = seatY + 10.2;
  drawCapsule(buf, sw, sh, rHipX, rHipY, rKneeX, rKneeY, 2.25, 6);
  drawCapsule(buf, sw, sh, rKneeX, rKneeY, rFootX, rFootY, 1.95, 6);
  drawFillDisc(buf, sw, sh, rFootX + 1.3, rFootY + 0.5, 2.2, 1.35, 6);

  // 5) Near RIGHT arm reaching forward onto keyboard (SE)
  const rShX = cx - 3.6, rShY = seatY - 8.2 + f.headDy * 0.5;
  const rElbX = cx - 0.6, rElbY = seatY - 3.4 + f.headDy * 0.5;
  const rHandX = cx + f.rDx, rHandY = seatY - 3.2 + f.rDy;
  drawCapsule(buf, sw, sh, rShX, rShY, rElbX, rElbY, 1.85, 4);
  drawCapsule(buf, sw, sh, rElbX, rElbY, rHandX, rHandY, 1.65, 4);
  drawFillDisc(buf, sw, sh, rHandX, rHandY, 1.75, 1.55, 4);

  // 6) Cozy_48 round head (exact 6.8 x 6.4 radius matching top row!)
  const headX = cx + 0.6;
  const headY = seatY - 15.8 + f.headDy;
  drawFillDisc(buf, sw, sh, headX, headY, 6.6, 6.2, 1);

  // 7) Add crisp 1px outer black outline + internal leg/arm seam crease + 1x2 SE dot eyes!
  const out = new Uint8Array(buf);
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      if (buf[y * sw + x] !== 0) continue;
      if (
        buf[(y - 1) * sw + x] || buf[(y + 1) * sw + x] ||
        buf[y * sw + (x - 1)] || buf[y * sw + (x + 1)]
      ) {
        out[y * sw + x] = 9;
      }
    }
  }
  // Subtle separation crease between right thigh and left leg + right forearm and chest
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const p = buf[y * sw + x];
      if (p === 6 && (buf[y * sw + (x + 1)] === 7 || buf[(y - 1) * sw + x] === 7)) {
        out[y * sw + x] = 9;
      }
      if (p === 4 && buf[(y + 1) * sw + x] === 3) {
        out[(y + 1) * sw + x] = 9;
      }
    }
  }
  // Exact 1x2 dark dot eyes facing SE (matching cozy_48 Top Row!)
  const eye1x = Math.round(headX + 1);
  const eye2x = Math.round(headX + 4);
  const eyeY = Math.round(headY + 1);
  out[eyeY * sw + eye1x] = 9;
  out[(eyeY + 1) * sw + eye1x] = 9;
  out[(eyeY - 1) * sw + eye2x] = 9;
  out[eyeY * sw + eye2x] = 9;

  // Blit into Bottom Row slot (rowBaseY = 100, footY = seatY+11 = 42 -> dy = 58)
  const slotLeft = CENTERS[fi] - cx;
  const slotTop = 58;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const pid = out[y * sw + x];
      if (pid === 0) continue;
      setV(slotLeft + x, slotTop + y, PID_TO_COL[pid]);
    }
  }
}

// Upscale virtual 140x105 grid cleanly by exact integer 15x -> 2100x1575
const finalPng = new PNG({ width: VW * SCALE, height: VH * SCALE });
for (let vy = 0; vy < VH; vy++) {
  for (let vx = 0; vx < VW; vx++) {
    const col = getV(vx, vy);
    for (let dy = 0; dy < SCALE; dy++) {
      const py = vy * SCALE + dy;
      for (let dx = 0; dx < SCALE; dx++) {
        const px = vx * SCALE + dx;
        const idx = (py * finalPng.width + px) * 4;
        finalPng.data[idx] = col[0];
        finalPng.data[idx + 1] = col[1];
        finalPng.data[idx + 2] = col[2];
        finalPng.data[idx + 3] = 255;
      }
    }
  }
}

fs.writeFileSync(OUT_PATH, PNG.sync.write(finalPng));
console.log('Generated cozy_48 stand+sit 2x4 mannequin:', OUT_PATH, `${finalPng.width}x${finalPng.height}`);
