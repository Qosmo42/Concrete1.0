/**
 * Lossless Virtual-Grid Pixel Extractor & 4-Dir Isometric Auto-Mirror Assembler
 * Ported cleanly to pure Node.js from nb3-pixel-character-craft's cozy_48 spec:
 * - Single 1:1 ref1 / pose -> 48x48 transparent PNG (foot_y = 40, or centered for cat)
 * - 4:3 2x4 walk sheets (SE + NE) -> 384x192 transparent PNG (8 frames x 4 rows: SE, SW, NE, NW)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const ROOT = path.resolve(import.meta.dirname, '..');
const REFS = path.join(ROOT, 'nb3_pack', 'refs');
const DROP = path.join(ROOT, 'nb3_pack', 'output_drop_here');
const V03_ASSETS = path.join(ROOT, 'nb3_pack', 'v03_assets');
const V04_ASSETS = path.join(ROOT, 'nb3_pack', 'v04_assets');
const V05_ASSETS = path.join(ROOT, 'nb3_pack', 'v05_assets');
const OUT_DIR = path.join(ROOT, 'themes', 'kairosoft-retro', 'sprites');

const COZY_1X4 = {
  cell: 48,
  footY: 40,
  gw: 128,
  gh: 72,
  xBounds: [0, 32, 64, 96, 128],
};

const COZY_2X4 = {
  cell: 48,
  footY: 40,
  gw: 140,
  gh: 105,
  xBounds: [0, 35, 70, 105, 140],
  yBounds: [0, 52, 105],
};

async function decodeImage(filePath) {
  const buf = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png' || (buf[0] === 0x89 && buf[1] === 0x50)) {
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: png.data };
  }
  const jpg = jpeg.decode(buf, { useTArray: true });
  return { width: jpg.width, height: jpg.height, data: jpg.data };
}

async function encodePng(width, height, rgba, outPath) {
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  await fs.writeFile(outPath, PNG.sync.write(png));
}

function isStrongMagenta(r, g, b) {
  return r > 155 && b > 145 && g < Math.min(r, b) - 48;
}

function isSoftMagenta(r, g, b) {
  return r > 135 && b > 125 && g < Math.min(r, b) - 30 && Math.abs(r - b) < 75;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function findBestGridOffset(img, gw, gh) {
  const { width: W, height: H, data } = img;
  const sx = W / gw;
  const sy = H / gh;
  const shifts = [-0.45, -0.35, -0.25, -0.15, -0.05, 0.05, 0.15, 0.25, 0.35, 0.45];
  let bestScore = Infinity;
  let bestOff = [0, 0];

  for (const dy of shifts) {
    const oy = dy * sy;
    for (const dx of shifts) {
      const ox = dx * sx;
      let total = 0;
      for (let gy = 0; gy < gh; gy++) {
        const y1 = clamp(Math.round((gy + 0.35) * sy + oy), 0, H - 1);
        const y2 = clamp(Math.round((gy + 0.65) * sy + oy), 0, H - 1);
        for (let gx = 0; gx < gw; gx++) {
          const x1 = clamp(Math.round((gx + 0.35) * sx + ox), 0, W - 1);
          const x2 = clamp(Math.round((gx + 0.65) * sx + ox), 0, W - 1);
          const iA = (y1 * W + x1) * 4;
          const iB = (y2 * W + x2) * 4;
          const iC = (y1 * W + x2) * 4;
          const iD = (y2 * W + x1) * 4;
          total +=
            Math.abs(data[iA] - data[iB]) + Math.abs(data[iA + 1] - data[iB + 1]) + Math.abs(data[iA + 2] - data[iB + 2]) +
            Math.abs(data[iC] - data[iD]) + Math.abs(data[iC + 1] - data[iD + 1]) + Math.abs(data[iC + 2] - data[iD + 2]);
        }
      }
      const score = total / (gw * gh * 3);
      if (score < bestScore) {
        bestScore = score;
        bestOff = [ox, oy];
      }
    }
  }
  return { ox: bestOff[0], oy: bestOff[1], varScore: bestScore };
}

function median9(arr) {
  arr.sort((a, b) => a - b);
  return arr[4];
}

function sampleVirtualGrid(img, gw, gh) {
  const { width: W, height: H, data } = img;
  const sx = W / gw;
  const sy = H / gh;
  const { ox, oy, varScore } = findBestGridOffset(img, gw, gh);
  const fracs = [0.36, 0.5, 0.64];
  const rgb = new Uint8Array(gw * gh * 3);
  let fgCount = 0;
  let leakCount = 0;

  const rs = new Int16Array(9);
  const gs = new Int16Array(9);
  const bs = new Int16Array(9);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let k = 0;
      for (const fy of fracs) {
        const py = clamp(Math.round((gy + fy) * sy + oy), 0, H - 1);
        for (const fx of fracs) {
          const px = clamp(Math.round((gx + fx) * sx + ox), 0, W - 1);
          const idx = (py * W + px) * 4;
          rs[k] = data[idx];
          gs[k] = data[idx + 1];
          bs[k] = data[idx + 2];
          k++;
        }
      }
      const r = median9(Int16Array.from(rs));
      const g = median9(Int16Array.from(gs));
      const b = median9(Int16Array.from(bs));
      const o = (gy * gw + gx) * 3;
      rgb[o] = r;
      rgb[o + 1] = g;
      rgb[o + 2] = b;

      if (!isStrongMagenta(r, g, b)) {
        fgCount++;
        let mad = 0;
        for (let i = 0; i < 9; i++) {
          mad += (Math.abs(rs[i] - r) + Math.abs(gs[i] - g) + Math.abs(bs[i] - b)) / 3;
        }
        if (mad / 9 > 18) leakCount++;
      }
    }
  }
  const leakPct = fgCount > 0 ? (leakCount / fgCount) * 100 : 0;
  return { rgb, gw, gh, leakPct, varScore };
}

function removeMagentaAndDefringe(rgb, gw, gh) {
  const bg = new Uint8Array(gw * gh);
  const queue = [];

  const isBgCand = (idx) => {
    const o = idx * 3;
    return isStrongMagenta(rgb[o], rgb[o + 1], rgb[o + 2]) || isSoftMagenta(rgb[o], rgb[o + 1], rgb[o + 2]);
  };

  for (let x = 0; x < gw; x++) {
    for (const y of [0, gh - 1]) {
      const idx = y * gw + x;
      if (!bg[idx] && isBgCand(idx)) { bg[idx] = 1; queue.push(idx); }
    }
  }
  for (let y = 0; y < gh; y++) {
    for (const x of [0, gw - 1]) {
      const idx = y * gw + x;
      if (!bg[idx] && isBgCand(idx)) { bg[idx] = 1; queue.push(idx); }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % gw;
    const cy = (cur - cx) / gw;
    const nbs = [];
    if (cx > 0) nbs.push(cur - 1);
    if (cx < gw - 1) nbs.push(cur + 1);
    if (cy > 0) nbs.push(cur - gw);
    if (cy < gh - 1) nbs.push(cur + gw);
    for (const n of nbs) {
      if (!bg[n] && isBgCand(n)) { bg[n] = 1; queue.push(n); }
    }
  }

  // Enclosed strong magenta holes (e.g. gap between legs/arms)
  for (let i = 0; i < gw * gh; i++) {
    const o = i * 3;
    if (isStrongMagenta(rgb[o], rgb[o + 1], rgb[o + 2])) bg[i] = 1;
  }

  // 1px outer magenta fringe cleanup
  const fringe = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (bg[i]) continue;
      const touchesBg =
        (x > 0 && bg[i - 1]) || (x < gw - 1 && bg[i + 1]) ||
        (y > 0 && bg[i - gw]) || (y < gh - 1 && bg[i + gw]);
      if (!touchesBg) continue;
      const o = i * 3;
      const r = rgb[o], g = rgb[o + 1], b = rgb[o + 2];
      if (r > 95 && b > 85 && g < Math.min(r, b) - 18 && Math.abs(r - b) < 80) {
        fringe[i] = 1;
      }
    }
  }
  for (let i = 0; i < gw * gh; i++) if (fringe[i]) bg[i] = 1;

  // Drop isolated 1px dust specks
  const rgba = new Uint8Array(gw * gh * 4);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (bg[i]) continue;
      let nb = 0;
      if (x > 0 && !bg[i - 1]) nb++;
      if (x < gw - 1 && !bg[i + 1]) nb++;
      if (y > 0 && !bg[i - gw]) nb++;
      if (y < gh - 1 && !bg[i + gw]) nb++;
      if (nb === 0) continue;
      rgba[i * 4] = rgb[i * 3];
      rgba[i * 4 + 1] = rgb[i * 3 + 1];
      rgba[i * 4 + 2] = rgb[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  }
  return rgba;
}

function sliceSlotAndAnchor(rgba, gw, gh, x0, x1, y0, y1, cell, footY) {
  const sw = x1 - x0;
  const sh = y1 - y0;
  const slot = new Uint8Array(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const src = ((y0 + y) * gw + (x0 + x)) * 4;
      const dst = (y * sw + x) * 4;
      slot[dst] = rgba[src];
      slot[dst + 1] = rgba[src + 1];
      slot[dst + 2] = rgba[src + 2];
      slot[dst + 3] = rgba[src + 3];
    }
  }

  // Prune tiny disconnected slivers touching left/right cut edges
  const visited = new Uint8Array(sw * sh);
  const comps = [];
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x;
      if (slot[idx * 4 + 3] === 0 || visited[idx]) continue;
      const q = [idx];
      visited[idx] = 1;
      let touchesEdge = false;
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi];
        const cx = cur % sw;
        const cy = (cur - cx) / sw;
        if (cx === 0 || cx === sw - 1) touchesEdge = true;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx >= 0 && nx < sw && ny >= 0 && ny < sh) {
              const ni = ny * sw + nx;
              if (!visited[ni] && slot[ni * 4 + 3] > 0) {
                visited[ni] = 1;
                q.push(ni);
              }
            }
          }
        }
      }
      comps.push({ pts: q, touchesEdge });
    }
  }
  if (comps.length > 1) {
    const maxArea = Math.max(...comps.map((c) => c.pts.length));
    for (const c of comps) {
      if (c.touchesEdge && c.pts.length < Math.max(30, Math.floor(maxArea * 0.12))) {
        for (const p of c.pts) slot[p * 4 + 3] = 0;
      }
    }
  }

  let minX = sw, maxX = -1, minY = sh, maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (slot[(y * sw + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const out = new Uint8Array(cell * cell * 4);
  if (maxX < minX) return { cellRgba: out, h: 0, w: 0 };

  const fw = maxX - minX + 1;
  const fh = maxY - minY + 1;
  const pasteX = Math.floor((cell - fw) / 2);
  const pasteY = clamp(footY - fh + 1, 0, Math.max(0, cell - fh));

  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const dx = pasteX + x;
      const dy = pasteY + y;
      if (dx < 0 || dx >= cell || dy < 0 || dy >= cell) continue;
      const src = ((minY + y) * sw + (minX + x)) * 4;
      const dst = (dy * cell + dx) * 4;
      out[dst] = slot[src];
      out[dst + 1] = slot[src + 1];
      out[dst + 2] = slot[src + 2];
      out[dst + 3] = slot[src + 3];
    }
  }
  return { cellRgba: out, h: fh, w: fw };
}

function mirrorCellH(cellRgba, cell) {
  const out = new Uint8Array(cell * cell * 4);
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const src = (y * cell + x) * 4;
      const dst = (y * cell + (cell - 1 - x)) * 4;
      out[dst] = cellRgba[src];
      out[dst + 1] = cellRgba[src + 1];
      out[dst + 2] = cellRgba[src + 2];
      out[dst + 3] = cellRgba[src + 3];
    }
  }
  return out;
}

async function extractSingle48(inPath, outPath, footY = 40) {
  const img = await decodeImage(inPath);
  let best = null;
  for (let g = 44; g <= 54; g++) {
    const res = sampleVirtualGrid(img, g, g);
    if (!best || res.varScore < best.varScore) {
      best = { ...res, g };
    }
  }
  const { rgb, gw, gh, leakPct, varScore } = best;
  const rgba = removeMagentaAndDefringe(rgb, gw, gh);
  const { cellRgba, h, w } = sliceSlotAndAnchor(rgba, gw, gh, 0, gw, 0, gh, 48, footY);
  await encodePng(48, 48, cellRgba, outPath);
  return { grid: gw, w, h, leakPct: Number(leakPct.toFixed(2)), varScore: Number(varScore.toFixed(2)) };
}

async function extractWalk2x4Frames(inPath) {
  const img = await decodeImage(inPath);
  const { gw, gh, xBounds, yBounds, cell, footY } = COZY_2X4;
  const { rgb, leakPct, varScore } = sampleVirtualGrid(img, gw, gh);
  const rgba = removeMagentaAndDefringe(rgb, gw, gh);
  const frames = [];
  const heights = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const res = sliceSlotAndAnchor(
        rgba, gw, gh,
        xBounds[col], xBounds[col + 1],
        yBounds[row], yBounds[row + 1],
        cell, footY
      );
      frames.push(res.cellRgba);
      heights.push(res.h);
    }
  }
  return { frames, heights, leakPct: Number(leakPct.toFixed(2)), varScore: Number(varScore.toFixed(2)) };
}

async function assembleWalk4Dir(sePath, nePath, outPath) {
  const se = await extractWalk2x4Frames(sePath);
  const ne = await extractWalk2x4Frames(nePath);
  const cell = 48;
  const W = cell * 8;
  const H = cell * 4; // rows: 0=SE, 1=SW(mirror SE), 2=NE, 3=NW(mirror NE)
  const sheet = new Uint8Array(W * H * 4);

  const rows = [
    se.frames,
    se.frames.map((f) => mirrorCellH(f, cell)),
    ne.frames,
    ne.frames.map((f) => mirrorCellH(f, cell)),
  ];

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 8; c++) {
      const frame = rows[r][c];
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const src = (y * cell + x) * 4;
          const dst = ((r * cell + y) * W + (c * cell + x)) * 4;
          sheet[dst] = frame[src];
          sheet[dst + 1] = frame[src + 1];
          sheet[dst + 2] = frame[src + 2];
          sheet[dst + 3] = frame[src + 3];
        }
      }
    }
  }
  await encodePng(W, H, sheet, outPath);
  return {
    se: { heights: se.heights, leakPct: se.leakPct, varScore: se.varScore },
    ne: { heights: ne.heights, leakPct: ne.leakPct, varScore: ne.varScore },
  };
}

async function extractStrip1x4Frames(inPath) {
  const img = await decodeImage(inPath);
  const { gw, gh, xBounds, cell, footY } = COZY_1X4;
  const { rgb, leakPct, varScore } = sampleVirtualGrid(img, gw, gh);
  const rgba = removeMagentaAndDefringe(rgb, gw, gh);
  const frames = [];
  const heights = [];
  for (let col = 0; col < 4; col++) {
    const res = sliceSlotAndAnchor(rgba, gw, gh, xBounds[col], xBounds[col + 1], 0, gh, cell, footY);
    frames.push(res.cellRgba);
    heights.push(res.h);
  }
  return { frames, heights, leakPct: Number(leakPct.toFixed(2)), varScore: Number(varScore.toFixed(2)) };
}

async function write2DirStrip4(frames4, outPath) {
  const cell = 48;
  const W = cell * 4;
  const H = cell * 2;
  const sheet = new Uint8Array(W * H * 4);
  const rows = [frames4, frames4.map((f) => mirrorCellH(f, cell))];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      const frame = rows[r][c];
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const src = (y * cell + x) * 4;
          const dst = ((r * cell + y) * W + (c * cell + x)) * 4;
          sheet[dst] = frame[src];
          sheet[dst + 1] = frame[src + 1];
          sheet[dst + 2] = frame[src + 2];
          sheet[dst + 3] = frame[src + 3];
        }
      }
    }
  }
  await encodePng(W, H, sheet, outPath);
}

async function assembleStandAndSit(inPath, standOutPath, sitOutPath) {
  const res = await extractWalk2x4Frames(inPath);
  await write2DirStrip4(res.frames.slice(0, 4), standOutPath);
  await write2DirStrip4(res.frames.slice(4, 8), sitOutPath);
  return {
    standHeights: res.heights.slice(0, 4),
    sitHeights: res.heights.slice(4, 8),
    leakPct: res.leakPct,
    varScore: res.varScore,
  };
}

async function assembleV04Seated(inPath, sitOutPath, sofaOutPath) {
  let res = await extractWalk2x4Frames(inPath);
  // Auto-pitch search if an image-generator JPEG rendered on a slightly different virtual grid (e.g. ~112x84)!
  if (res.leakPct > 2.0 || Math.max(...res.heights) > 37) {
    const img = await decodeImage(inPath);
    let best = null;
    for (let gw = 100; gw <= 148; gw += 4) {
      const gh = Math.round((gw * 3) / 4);
      const sample = sampleVirtualGrid(img, gw, gh);
      const rgba = removeMagentaAndDefringe(sample.rgb, gw, gh);
      const frames = [];
      const heights = [];
      const xBounds = [0, Math.round(gw / 4), Math.round(gw / 2), Math.round((gw * 3) / 4), gw];
      const yBounds = [0, Math.round(gh / 2), gh];
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const r = sliceSlotAndAnchor(rgba, gw, gh, xBounds[col], xBounds[col + 1], yBounds[row], yBounds[row + 1], 48, 40);
          frames.push(r.cellRgba);
          heights.push(r.h);
        }
      }
      const avgH = heights.reduce((a, b) => a + b, 0) / heights.length;
      const maxH = Math.max(...heights);
      // Strongly prefer exact cozy_48 seated height band (33..36px) so no character looks oversized!
      const heightPenalty = maxH > 37 ? (maxH - 36) * 4 : Math.abs(avgH - 34.5) * 0.8;
      const score = sample.varScore + heightPenalty;
      if (!best || score < best.score) {
        best = { frames, heights, leakPct: Number(sample.leakPct.toFixed(2)), varScore: Number(sample.varScore.toFixed(2)), score, gw, gh };
      }
    }
    if (best) {
      res = { frames: best.frames, heights: best.heights, leakPct: best.leakPct, varScore: best.varScore };
    }
  }
  await write2DirStrip4(res.frames.slice(0, 4), sitOutPath);
  await write2DirStrip4(res.frames.slice(4, 8), sofaOutPath);
  return {
    sitHeights: res.heights.slice(0, 4),
    sofaHeights: res.heights.slice(4, 8),
    leakPct: res.leakPct,
    varScore: res.varScore,
  };
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

const SINGLE_JOBS = [
  { id: 'tech_lead', src: path.join(REFS, '01_ref1_tech_lead.jpg'), out: 'tech_lead_idle.png', footY: 40 },
  { id: 'pair_executor', src: path.join(DROP, '01_pair_executor_ref1.png'), out: 'pair_executor_idle.png', footY: 40 },
  { id: 'pm_monitor', src: path.join(DROP, '02_pm_monitor_ref1.png'), out: 'pm_monitor_idle.png', footY: 40 },
  { id: 'designer', src: path.join(REFS, '04_ref1_designer.jpg'), out: 'designer_idle.png', footY: 40 },
  { id: 'designer_music', src: path.join(DROP, '05_designer_headphones_idle.png'), out: 'designer_headphones.png', footY: 40 },
  { id: 'researcher', src: path.join(REFS, '05_ref1_researcher.jpg'), out: 'researcher_idle.png', footY: 40 },
  { id: 'qa_tester', src: path.join(REFS, '06_ref1_qa_tester.jpg'), out: 'qa_tester_idle.png', footY: 40 },
  { id: 'dev_worker', src: path.join(REFS, '07_ref1_dev_worker.jpg'), out: 'dev_worker_idle.png', footY: 40 },
  { id: 'mascot_bear', src: path.join(REFS, '08_ref1_mascot_bear.jpg'), out: 'mascot_bear_idle.png', footY: 40 },
  { id: 'office_cat', src: path.join(REFS, '09_ref1_office_cat.jpg'), out: 'office_cat_sit.png', footY: 38 },
  { id: 'office_cat_sleep', src: path.join(DROP, '06_office_cat_sleep.png'), out: 'office_cat_sleep.png', footY: 38 },
];

const WALK_JOBS = [
  { id: 'tech_lead', se: '03_tech_lead_SE_2x4.png', ne: '04_tech_lead_NE_2x4.png' },
  { id: 'pair_executor', se: '07_pair_executor_SE_2x4.png', ne: '08_pair_executor_NE_2x4.png' },
  { id: 'pm_monitor', se: '09_pm_monitor_SE_2x4.png', ne: '10_pm_monitor_NE_2x4.png' },
  { id: 'designer', se: '11_designer_SE_2x4.png', ne: '12_designer_NE_2x4.png' },
  { id: 'researcher', se: '13_researcher_SE_2x4.png', ne: '14_researcher_NE_2x4.png' },
  { id: 'qa_tester', se: '15_qa_tester_SE_2x4.png', ne: '16_qa_tester_NE_2x4.png' },
  { id: 'dev_worker', se: '17_dev_worker_SE_2x4.png', ne: '18_dev_worker_NE_2x4.png' },
  { id: 'mascot_bear', se: '19_mascot_bear_SE_2x4.png', ne: '20_mascot_bear_NE_2x4.png' },
];

const STAND_SIT_JOBS = [
  { id: 'tech_lead', file: 'stand_sit_tech_lead_2x4.png' },
  { id: 'pair_executor', file: 'stand_sit_pair_executor_2x4.png' },
  { id: 'pm_monitor', file: 'stand_sit_pm_monitor_2x4.png' },
  { id: 'designer', file: 'stand_sit_designer_2x4.png' },
  { id: 'researcher', file: 'stand_sit_researcher_2x4.png' },
  { id: 'qa_tester', file: 'stand_sit_qa_tester_2x4.png' },
  { id: 'dev_worker', file: 'stand_sit_dev_worker_2x4.png' },
];

const manifest = { cell: 48, footY: 40, walkRows: ['SE', 'SW', 'NE', 'NW'], walkFrames: 8, poseRows: ['SE', 'SW'], poseFrames: 4, singles: {}, walks: {}, poses: {} };

for (const job of SINGLE_JOBS) {
  if (!(await exists(job.src))) continue;
  const outPath = path.join(OUT_DIR, job.out);
  const qc = await extractSingle48(job.src, outPath, job.footY);
  manifest.singles[job.id] = { file: job.out, ...qc };
  console.log(`[SINGLE] ${job.id.padEnd(18)} -> ${job.out} (${qc.w}x${qc.h}, leak=${qc.leakPct}%, var=${qc.varScore})`);
}

for (const job of WALK_JOBS) {
  const sePath = path.join(DROP, job.se);
  const nePath = path.join(DROP, job.ne);
  if (!(await exists(sePath)) || !(await exists(nePath))) continue;
  const outFile = `${job.id}_walk4.png`;
  const outPath = path.join(OUT_DIR, outFile);
  const qc = await assembleWalk4Dir(sePath, nePath, outPath);
  manifest.walks[job.id] = { file: outFile, ...qc };
  console.log(`[WALK4 ] ${job.id.padEnd(18)} -> ${outFile} (SE leak=${qc.se.leakPct}%, NE leak=${qc.ne.leakPct}%)`);
}

for (const job of STAND_SIT_JOBS) {
  const srcPath = path.join(V03_ASSETS, job.file);
  if (!(await exists(srcPath))) continue;
  const standFile = `${job.id}_stand.png`;
  const sitFile = `${job.id}_sit.png`;
  const qc = await assembleStandAndSit(srcPath, path.join(OUT_DIR, standFile), path.join(OUT_DIR, sitFile));
  manifest.poses[job.id] = { stand: standFile, sit: sitFile, ...qc };
  console.log(`[POSES ] ${job.id.padEnd(18)} -> ${standFile} + ${sitFile} (leak=${qc.leakPct}%, standH=${qc.standHeights}, sitH=${qc.sitHeights})`);
}

// v0.4 Upgraded Standing Strips (two-feet-planted Designer headphones + Mascot Bear!)
const V04_STAND_STRIPS = [
  { id: 'designer_headphones_stand', src: 'designer_headphones_stand_1x4.jpg', out: 'designer_headphones_stand.png' },
  { id: 'mascot_bear_stand', src: 'mascot_bear_stand_1x4.jpg', out: 'mascot_bear_stand.png' },
];
for (const job of V04_STAND_STRIPS) {
  const srcPath = path.join(V04_ASSETS, job.src);
  if (!(await exists(srcPath))) continue;
  const res = await extractStrip1x4Frames(srcPath);
  await write2DirStrip4(res.frames, path.join(OUT_DIR, job.out));
  manifest.poses[job.id] = { file: job.out, heights: res.heights, leakPct: res.leakPct, varScore: res.varScore };
  console.log(`[V04ST ] ${job.id.padEnd(26)} -> ${job.out} (leak=${res.leakPct}%, h=${res.heights})`);
}

// v0.4 Refined dev_worker-standard Seated Typing + Relaxed Sofa Sheets (overrides sit & adds sofa!)
for (const role of ['tech_lead', 'pair_executor', 'pm_monitor', 'designer', 'researcher', 'qa_tester', 'dev_worker']) {
  const pngCand = path.join(V04_ASSETS, `v04_sit_${role}_2x4.png`);
  const jpgCand = path.join(V04_ASSETS, `v04_sit_${role}_2x4.jpg`);
  const srcPath = (await exists(pngCand)) ? pngCand : (await exists(jpgCand)) ? jpgCand : null;
  if (!srcPath) continue;
  const sitFile = `${role}_sit.png`;
  const sofaFile = `${role}_sofa.png`;
  const qc = await assembleV04Seated(srcPath, path.join(OUT_DIR, sitFile), path.join(OUT_DIR, sofaFile));
  manifest.poses[role] = { ...(manifest.poses[role] || {}), sit: sitFile, sofa: sofaFile, v04Seated: qc };
  console.log(`[V04SIT] ${role.padEnd(18)} -> ${sitFile} + ${sofaFile} (leak=${qc.leakPct}%, sitH=${qc.sitHeights}, sofaH=${qc.sofaHeights})`);
}

// v0.5 Real Slacking Action Strips (drinking coffee, reading open book, petting cat -> auto-mirrored SE/SW 192x96!)
const V05_SLACK_STRIPS = [
  { id: 'tech_lead_coffee',  src: 'v05_tech_lead_coffee_1x4.png',  out: 'tech_lead_coffee.png' },
  { id: 'dev_worker_coffee', src: 'v05_dev_worker_coffee_1x4.png', out: 'dev_worker_coffee.png' },
  { id: 'researcher_read',   src: 'v05_researcher_read_1x4.png',   out: 'researcher_read.png' },
  { id: 'qa_tester_pet',     src: 'v05_qa_tester_pet_1x4.png',     out: 'qa_tester_pet.png' },
];
for (const job of V05_SLACK_STRIPS) {
  const srcPath = path.join(V05_ASSETS, job.src);
  if (!(await exists(srcPath))) continue;
  const res = await extractStrip1x4Frames(srcPath);
  await write2DirStrip4(res.frames, path.join(OUT_DIR, job.out));
  manifest.poses[job.id] = { file: job.out, heights: res.heights, leakPct: res.leakPct, varScore: res.varScore };
  console.log(`[V05ACT] ${job.id.padEnd(20)} -> ${job.out} (leak=${res.leakPct}%, h=${res.heights})`);
}

await fs.writeFile(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\nManifest written to ${path.join(OUT_DIR, 'manifest.json')}`);
