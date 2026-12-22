/**
 * Builds 3 clean-room cozy_48 1x4 (128x72 @ 15x = 1920x1080) SE slacking pose mannequins:
 *   1. mannequin_slack_coffee_1x4.png — Standing two-feet-planted, lifting & sipping a coffee mug!
 *   2. mannequin_slack_read_1x4.png   — Standing two-feet-planted, holding an open hardcover book & turning a page!
 *   3. mannequin_slack_pet_1x4.png    — Standing two-feet-planted, reaching forward gently stroking/petting a cat!
 * Writes strictly inside this project's nb3_pack/refs/ directory.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const REFS_DIR = path.join(ROOT, 'nb3_pack', 'refs');

const VW = 128;
const VH = 72;
const SCALE = 15; // 1920 x 1080 (exact 16:9 for COZY_1X4!)

const MAGENTA = [255, 0, 255, 255];
const OUTLINE = [18, 18, 22, 255];
const C_LEFT  = [94, 98, 107, 255];
const C_MID   = [156, 160, 166, 255];
const C_RIGHT = [216, 220, 227, 255];
const C_PROP  = [242, 244, 248, 255]; // bright crisp prop silhouette (mug / open book pages)
const C_PROP2 = [122, 126, 136, 255]; // prop accent (book spine / mug shadow)

const PID_TO_COL = {
  1: C_MID,
  2: C_RIGHT,
  3: C_MID,
  4: C_RIGHT,
  5: C_LEFT,
  6: C_RIGHT,
  7: C_LEFT,
  8: C_PROP,
  10: C_PROP2,
  9: OUTLINE,
};

function drawFillDisc(buf, w, h, cx, cy, rx, ry, pid) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) buf[y * w + x] = pid;
    }
  }
}

function drawRect(buf, w, h, x0, y0, rw, rh, pid) {
  for (let y = Math.round(y0); y < Math.round(y0 + rh); y++) {
    for (let x = Math.round(x0); x < Math.round(x0 + rw); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      buf[y * w + x] = pid;
    }
  }
}

function drawCapsule(buf, w, h, x0, y0, x1, y1, r, pid) {
  const vx = x1 - x0;
  const vy = y1 - y0;
  const len2 = vx * vx + vy * vy || 1;
  for (let y = Math.floor(Math.min(y0, y1) - r - 1); y <= Math.ceil(Math.max(y0, y1) + r + 1); y++) {
    for (let x = Math.floor(Math.min(x0, x1) - r - 1); x <= Math.ceil(Math.max(x0, x1) + r + 1); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
      if (Math.hypot(x - (x0 + t * vx), y - (y0 + t * vy)) <= r) buf[y * w + x] = pid;
    }
  }
}

function writeMannequin(outPath, renderFrameFn) {
  const grid = new Uint8Array(VW * VH * 4);
  for (let i = 0; i < VW * VH; i++) {
    grid[i * 4] = MAGENTA[0];
    grid[i * 4 + 1] = MAGENTA[1];
    grid[i * 4 + 2] = MAGENTA[2];
    grid[i * 4 + 3] = 255;
  }

  const slotCenters = [16, 48, 80, 112];
  for (let fi = 0; fi < 4; fi++) {
    const sw = 32;
    const sh = 56;
    const buf = new Uint8Array(sw * sh);
    const { headX, headY, eyeDy = 1 } = renderFrameFn(buf, sw, sh, fi);

    // 1px outer outline + clean prop outlines
    const out = new Uint8Array(buf);
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        if (buf[y * sw + x] !== 0) continue;
        if (buf[(y - 1) * sw + x] || buf[(y + 1) * sw + x] || buf[y * sw + (x - 1)] || buf[y * sw + (x + 1)]) {
          out[y * sw + x] = 9;
        }
      }
    }
    // Subtle dark seam between near & far legs + between prop and body
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const p = buf[y * sw + x];
        if (p === 6 && buf[y * sw + (x + 1)] === 7) out[y * sw + x] = 9;
      }
    }

    // Exact cozy_48 1x2 SE dot eyes
    const e1x = Math.round(headX + 1);
    const e2x = Math.round(headX + 4);
    const ey = Math.round(headY + eyeDy);
    out[ey * sw + e1x] = 9;
    out[(ey + 1) * sw + e1x] = 9;
    out[(ey - 1) * sw + e2x] = 9;
    out[ey * sw + e2x] = 9;

    const slotLeft = slotCenters[fi] - 16;
    const slotTop = 10;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const pid = out[y * sw + x];
        if (!pid) continue;
        const gx = slotLeft + x;
        const gy = slotTop + y;
        if (gx < 0 || gy < 0 || gx >= VW || gy >= VH) continue;
        const col = PID_TO_COL[pid];
        const gi = (gy * VW + gx) * 4;
        grid[gi] = col[0];
        grid[gi + 1] = col[1];
        grid[gi + 2] = col[2];
        grid[gi + 3] = 255;
      }
    }
  }

  const finalPng = new PNG({ width: VW * SCALE, height: VH * SCALE });
  for (let vy = 0; vy < VH; vy++) {
    for (let vx = 0; vx < VW; vx++) {
      const gi = (vy * VW + vx) * 4;
      const r = grid[gi], g = grid[gi + 1], b = grid[gi + 2];
      for (let dy = 0; dy < SCALE; dy++) {
        const py = vy * SCALE + dy;
        for (let dx = 0; dx < SCALE; dx++) {
          const px = vx * SCALE + dx;
          const idx = (py * finalPng.width + px) * 4;
          finalPng.data[idx] = r;
          finalPng.data[idx + 1] = g;
          finalPng.data[idx + 2] = b;
          finalPng.data[idx + 3] = 255;
        }
      }
    }
  }
  fs.writeFileSync(outPath, PNG.sync.write(finalPng));
  console.log('Built mannequin:', path.basename(outPath));
}

function drawPlantedLegsAndTorso(buf, sw, sh, cx, footY, headDy) {
  const hipY = footY - 11;
  // Far LEFT leg planted firmly
  drawCapsule(buf, sw, sh, cx + 2.2, hipY, cx + 2.8, footY - 1.2, 1.9, 7);
  drawFillDisc(buf, sw, sh, cx + 3.6, footY - 0.8, 2.2, 1.3, 7);
  // Near RIGHT leg planted firmly
  drawCapsule(buf, sw, sh, cx - 1.8, hipY + 0.4, cx - 1.6, footY - 0.5, 2.0, 6);
  drawFillDisc(buf, sw, sh, cx - 0.6, footY, 2.3, 1.35, 6);
  // Compact Torso & Waist
  drawFillDisc(buf, sw, sh, cx + 0.2, hipY - 5.2 + headDy * 0.4, 4.7, 4.6, 2);
  drawFillDisc(buf, sw, sh, cx + 0.3, hipY - 0.8 + headDy * 0.2, 4.3, 2.2, 3);
}

// 1. COFFEE SIPPING (F1 hold at chest -> F2 raise halfway -> F3 sip at lips -> F4 lower back)
writeMannequin(path.join(REFS_DIR, 'mannequin_slack_coffee_1x4.png'), (buf, sw, sh, fi) => {
  const cx = 14;
  const footY = 47;
  const specs = [
    { headDy: 0, mugX: cx + 6.4, mugY: 30.5, rElbX: cx - 1.5, rElbY: 32.5, eyeDy: 1 },
    { headDy: 0, mugX: cx + 5.8, mugY: 26.8, rElbX: cx - 0.6, rElbY: 30.2, eyeDy: 0.5 },
    { headDy: -0.8, mugX: cx + 4.8, mugY: 23.6, rElbX: cx + 0.2, rElbY: 28.4, eyeDy: 0 },
    { headDy: 0.4, mugX: cx + 6.1, mugY: 28.2, rElbX: cx - 1.0, rElbY: 31.2, eyeDy: 1 },
  ][fi];

  // Far left arm relaxed at side
  drawCapsule(buf, sw, sh, cx + 3.2, 29.0, cx + 4.6, 35.5, 1.6, 5);
  drawPlantedLegsAndTorso(buf, sw, sh, cx, footY, specs.headDy);

  // Head
  const headX = cx + 0.5;
  const headY = 20.0 + specs.headDy;
  drawFillDisc(buf, sw, sh, headX, headY, 6.6, 6.2, 1);

  // Near right arm lifting the coffee mug
  drawCapsule(buf, sw, sh, cx - 3.6, 29.2, specs.rElbX, specs.rElbY, 1.8, 4);
  drawCapsule(buf, sw, sh, specs.rElbX, specs.rElbY, specs.mugX - 1.2, specs.mugY + 1.2, 1.6, 4);

  // Distinct ceramic coffee mug silhouette (body + darker rim + handle)
  drawRect(buf, sw, sh, specs.mugX - 1.5, specs.mugY - 2.0, 4.2, 4.8, 8);
  drawRect(buf, sw, sh, specs.mugX - 1.5, specs.mugY - 2.0, 4.2, 1.1, 10);
  drawFillDisc(buf, sw, sh, specs.mugX - 1.5, specs.mugY + 0.8, 1.5, 1.4, 4); // gripping hand
  return { headX, headY, eyeDy: specs.eyeDy };
});

// 2. READING AN OPEN BOOK (F1 read -> F2 gentle nod -> F3 right hand turns page -> F4 settle reading)
writeMannequin(path.join(REFS_DIR, 'mannequin_slack_read_1x4.png'), (buf, sw, sh, fi) => {
  const cx = 13.5;
  const footY = 47;
  const specs = [
    { headDy: 0.5, bookY: 31.0, pageLift: 0 },
    { headDy: 1.2, bookY: 31.4, pageLift: 0 },
    { headDy: 0.6, bookY: 30.8, pageLift: 1 },
    { headDy: 0.2, bookY: 31.0, pageLift: 0 },
  ][fi];

  // Far left arm holding far side of open book
  drawCapsule(buf, sw, sh, cx + 3.0, 29.0, cx + 6.5, specs.bookY + 1.0, 1.6, 5);
  drawPlantedLegsAndTorso(buf, sw, sh, cx, footY, specs.headDy);

  // Head tilted slightly downward reading
  const headX = cx + 0.8;
  const headY = 20.2 + specs.headDy;
  drawFillDisc(buf, sw, sh, headX, headY, 6.6, 6.2, 1);

  // Open hardcover book held in front of chest (dark cover/spine + bright angled open pages!)
  const bx = cx + 4.0;
  const by = specs.bookY;
  drawCapsule(buf, sw, sh, bx - 1.8, by + 2.2, bx + 4.8, by + 1.4, 1.3, 10); // dark cover bottom
  drawCapsule(buf, sw, sh, bx - 1.2, by - 1.2, bx + 1.6, by + 1.0, 1.9, 8);  // left open page
  drawCapsule(buf, sw, sh, bx + 2.2, by + 0.6, bx + 5.2, by - 1.6, 1.9, 8);  // right open page
  if (specs.pageLift) {
    // Turning page fluttering upward!
    drawCapsule(buf, sw, sh, bx + 1.8, by, bx + 3.2, by - 3.6, 1.1, 8);
  }

  // Near right arm holding near side (or lifting to flip page on F3!)
  const rHandX = specs.pageLift ? bx + 2.6 : bx - 0.6;
  const rHandY = specs.pageLift ? by - 2.2 : by + 1.6;
  drawCapsule(buf, sw, sh, cx - 3.5, 29.2, cx - 0.8, 33.2, 1.8, 4);
  drawCapsule(buf, sw, sh, cx - 0.8, 33.2, rHandX, rHandY, 1.55, 4);
  drawFillDisc(buf, sw, sh, rHandX, rHandY, 1.45, 1.4, 4);
  return { headX, headY, eyeDy: 1.5 };
});

// 3. PETTING THE CAT (Standing gently leaning SE, near arm reaching forward-upward stroking cat back!)
writeMannequin(path.join(REFS_DIR, 'mannequin_slack_pet_1x4.png'), (buf, sw, sh, fi) => {
  const cx = 12.5;
  const footY = 47;
  const specs = [
    { headDy: 0.2, handX: cx + 9.2, handY: 28.4, elbX: cx + 2.8, elbY: 31.2 },
    { headDy: 0.8, handX: cx + 11.2, handY: 29.8, elbX: cx + 4.2, elbY: 31.6 },
    { headDy: 0.2, handX: cx + 8.6, handY: 27.6, elbX: cx + 2.4, elbY: 30.8 },
    { headDy: 0.7, handX: cx + 10.8, handY: 29.4, elbX: cx + 3.8, elbY: 31.4 },
  ][fi];

  // Far left arm tucked warmly near waist
  drawCapsule(buf, sw, sh, cx + 2.8, 29.2, cx + 4.2, 35.0, 1.55, 5);
  drawPlantedLegsAndTorso(buf, sw, sh, cx, footY, specs.headDy);

  // Head leaning warmly toward cat
  const headX = cx + 1.0;
  const headY = 20.0 + specs.headDy;
  drawFillDisc(buf, sw, sh, headX, headY, 6.6, 6.2, 1);

  // Near right arm gracefully extended petting forward-upward (reaches right onto office_cat on PC tower!)
  drawCapsule(buf, sw, sh, cx - 3.2, 29.0, specs.elbX, specs.elbY, 1.75, 4);
  drawCapsule(buf, sw, sh, specs.elbX, specs.elbY, specs.handX, specs.handY, 1.55, 4);
  drawFillDisc(buf, sw, sh, specs.handX + 0.6, specs.handY + 0.3, 1.7, 1.35, 4);
  return { headX, headY, eyeDy: 1.0 };
});
