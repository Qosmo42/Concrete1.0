/**
 * Builds the v0.4 refined cozy_48 2x4 seated pose mannequin (140x105 @ 15x = 2100x1575)
 * modeled directly after our user-approved dev_worker_sit gold standard:
 *   - Top Row (F1-F4): Compact natural SE Seated Typing (relaxed angled forearms over knees/keyboard, NEVER stiff zombie arms!)
 *   - Bottom Row (F5-F8): Relaxed SE Seated Lounge / Sofa (hands resting naturally in lap/knees, subtle breathing!)
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_PATH = path.join(ROOT, 'nb3_pack', 'refs', 'mannequin_v04_sit_2x4.png');

const VW = 140;
const VH = 105;
const SCALE = 15;

const MAGENTA = [255, 0, 255, 255];
const OUTLINE = [18, 18, 22, 255];
const C_LEFT  = [94, 98, 107, 255];
const C_MID   = [156, 160, 166, 255];
const C_RIGHT = [216, 220, 227, 255];
const PID_TO_COL = { 1: C_MID, 2: C_RIGHT, 3: C_MID, 4: C_RIGHT, 5: C_LEFT, 6: C_RIGHT, 7: C_LEFT, 9: OUTLINE };

const grid = new Uint8Array(VW * VH * 4);
function setV(x, y, rgba) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= VW || y >= VH) return;
  const i = (y * VW + x) * 4;
  grid[i] = rgba[0]; grid[i + 1] = rgba[1]; grid[i + 2] = rgba[2]; grid[i + 3] = rgba[3];
}
function getV(x, y) {
  const i = (y * VW + x) * 4;
  return [grid[i], grid[i + 1], grid[i + 2], grid[i + 3]];
}
for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) setV(x, y, MAGENTA);

function drawFillDisc(buf, w, h, cx, cy, rx, ry, pid) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) buf[y * w + x] = pid;
    }
  }
}

function drawCapsule(buf, w, h, x0, y0, x1, y1, r, pid) {
  const vx = x1 - x0, vy = y1 - y0, len2 = vx * vx + vy * vy || 1;
  for (let y = Math.floor(Math.min(y0, y1) - r - 1); y <= Math.ceil(Math.max(y0, y1) + r + 1); y++) {
    for (let x = Math.floor(Math.min(x0, x1) - r - 1); x <= Math.ceil(Math.max(x0, x1) + r + 1); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
      if (Math.hypot(x - (x0 + t * vx), y - (y0 + t * vy)) <= r) buf[y * w + x] = pid;
    }
  }
}

const CENTERS = [18, 53, 88, 123];

function renderSeatedSlot(slotLeft, slotTop, { headDy, rHandDx, rHandDy, lHandDx, lHandDy, relaxed }) {
  const sw = 34, sh = 48;
  const buf = new Uint8Array(sw * sh);
  const cx = 16;
  const seatY = 31;

  // 1) Far LEFT leg (clean cozy_48 bent seated knee with relaxed open shoe stance like dev_worker_sit!)
  drawCapsule(buf, sw, sh, cx + 2.0, seatY - 1.5, cx + 6.4, seatY + 0.6, 2.0, 7);
  drawCapsule(buf, sw, sh, cx + 6.4, seatY + 0.6, cx + 6.6, seatY + 8.0, 1.8, 7);
  drawFillDisc(buf, sw, sh, cx + 7.7, seatY + 8.5, 2.0, 1.3, 7);

  // 2) Far LEFT arm (compact natural downward bend — NEVER straight horizontal zombie arm!)
  const lShX = cx + 2.8, lShY = seatY - 8.6 + headDy * 0.5;
  const lElbX = cx + 4.4, lElbY = seatY - 4.0 + headDy * 0.5;
  const lHandX = cx + lHandDx, lHandY = seatY - 2.6 + lHandDy;
  drawCapsule(buf, sw, sh, lShX, lShY, lElbX, lElbY, 1.65, 5);
  drawCapsule(buf, sw, sh, lElbX, lElbY, lHandX, lHandY, 1.5, 5);
  drawFillDisc(buf, sw, sh, lHandX, lHandY, 1.55, 1.45, 5);

  // 3) Compact Torso & Waist
  drawFillDisc(buf, sw, sh, cx - 0.1, seatY - 6.8 + headDy * 0.5, 4.7, 4.2, 2);
  drawFillDisc(buf, sw, sh, cx + 0.4, seatY - 2.2 + headDy * 0.3, 4.2, 2.5, 3);

  // 4) Near RIGHT leg (natural seated bend matching dev_worker_sit!)
  drawCapsule(buf, sw, sh, cx - 1.2, seatY + 0.2, cx + 3.0, seatY + 2.5, 2.15, 6);
  drawCapsule(buf, sw, sh, cx + 3.0, seatY + 2.5, cx + 3.2, seatY + 10.0, 1.9, 6);
  drawFillDisc(buf, sw, sh, cx + 4.4, seatY + 10.5, 2.1, 1.35, 6);

  // 5) Near RIGHT arm (dropped elbow + compact relaxed forearm resting neatly at lap/keyboard height!)
  const rShX = cx - 3.4, rShY = seatY - 8.0 + headDy * 0.5;
  const rElbX = cx - 1.2, rElbY = seatY - 2.8 + headDy * 0.5;
  const rHandX = cx + rHandDx, rHandY = seatY - 1.6 + rHandDy;
  drawCapsule(buf, sw, sh, rShX, rShY, rElbX, rElbY, 1.8, 4);
  drawCapsule(buf, sw, sh, rElbX, rElbY, rHandX, rHandY, 1.6, 4);
  drawFillDisc(buf, sw, sh, rHandX, rHandY, 1.65, 1.5, 4);

  // 6) Exact cozy_48 Round Head
  const headX = cx + (relaxed ? 0.2 : 0.6);
  const headY = seatY - 15.8 + headDy;
  drawFillDisc(buf, sw, sh, headX, headY, 6.6, 6.2, 1);

  // 7) 1px crisp outer outline + internal seam + 1x2 SE dot eyes
  const out = new Uint8Array(buf);
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      if (buf[y * sw + x] !== 0) continue;
      if (buf[(y - 1) * sw + x] || buf[(y + 1) * sw + x] || buf[y * sw + (x - 1)] || buf[y * sw + (x + 1)]) {
        out[y * sw + x] = 9;
      }
    }
  }
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const p = buf[y * sw + x];
      if (p === 6 && (buf[y * sw + (x + 1)] === 7 || buf[(y - 1) * sw + x] === 7)) out[y * sw + x] = 9;
    }
  }
  const eye1x = Math.round(headX + 1), eye2x = Math.round(headX + 4), eyeY = Math.round(headY + 1);
  out[eyeY * sw + eye1x] = 9; out[(eyeY + 1) * sw + eye1x] = 9;
  out[(eyeY - 1) * sw + eye2x] = 9; out[eyeY * sw + eye2x] = 9;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const pid = out[y * sw + x];
      if (pid) setV(slotLeft + x, slotTop + y, PID_TO_COL[pid]);
    }
  }
}

// Top Row (F1-F4): Compact dev_worker-standard Seated Typing (hands stay neatly over knees/desk, subtle alternating tap!)
const typing = [
  { headDy: 0, rHandDx: 4.5, rHandDy: 0.8,  lHandDx: 6.5, lHandDy: -0.6, relaxed: false },
  { headDy: 0, rHandDx: 4.8, rHandDy: -0.5, lHandDx: 6.6, lHandDy: 0.7,  relaxed: false },
  { headDy: 1, rHandDx: 5.0, rHandDy: 0.9,  lHandDx: 6.3, lHandDy: -0.4, relaxed: false },
  { headDy: 0, rHandDx: 4.4, rHandDy: -0.3, lHandDx: 6.5, lHandDy: 0.6,  relaxed: false },
];

// Bottom Row (F5-F8): Relaxed Seated on Sofa / Lounge (hands resting warmly on lap/thighs, gentle breathing bob!)
const sofa = [
  { headDy: 0, rHandDx: 2.2, rHandDy: 1.8, lHandDx: 4.5, lHandDy: 1.5, relaxed: true },
  { headDy: 0, rHandDx: 2.3, rHandDy: 1.8, lHandDx: 4.6, lHandDy: 1.5, relaxed: true },
  { headDy: 1, rHandDx: 2.2, rHandDy: 2.1, lHandDx: 4.5, lHandDy: 1.8, relaxed: true },
  { headDy: 0, rHandDx: 2.2, rHandDy: 1.8, lHandDx: 4.5, lHandDy: 1.5, relaxed: true },
];

for (let i = 0; i < 4; i++) {
  renderSeatedSlot(CENTERS[i] - 16, 6, typing[i]);
  renderSeatedSlot(CENTERS[i] - 16, 58, sofa[i]);
}

const finalPng = new PNG({ width: VW * SCALE, height: VH * SCALE });
for (let vy = 0; vy < VH; vy++) {
  for (let vx = 0; vx < VW; vx++) {
    const col = getV(vx, vy);
    for (let dy = 0; dy < SCALE; dy++) {
      const py = vy * SCALE + dy;
      for (let dx = 0; dx < SCALE; dx++) {
        const px = vx * SCALE + dx;
        const idx = (py * finalPng.width + px) * 4;
        finalPng.data[idx] = col[0]; finalPng.data[idx + 1] = col[1]; finalPng.data[idx + 2] = col[2]; finalPng.data[idx + 3] = 255;
      }
    }
  }
}

fs.writeFileSync(OUT_PATH, PNG.sync.write(finalPng));
console.log('Built v0.4 relaxed+typing seated mannequin:', OUT_PATH);
