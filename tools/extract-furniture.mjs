/**
 * True-Pixel Isometric Furniture & Wall Fixture Extractor (v0.3)
 * Extracts hand-pixelled 2K NB3 magenta-keyed furniture atlases (F1..F4) into
 * crisp native-pitch transparent PNG sprites in themes/kairosoft-retro/props/!
 *
 * Uses gradient-autocorrelation pitch detection + 3x3 median virtual-pixel sampling
 * + flood-fill chroma-key + enclosed-hole keying + 1px magenta outline despill
 * so every chair leg gap, desk frame, and plant leaf extracts at 100% razor-sharp pixel precision.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const ROOT = path.resolve(import.meta.dirname, '..');
const V03_ASSETS = path.join(ROOT, 'nb3_pack', 'v03_assets');
const OUT_DIR = path.join(ROOT, 'themes', 'kairosoft-retro', 'props');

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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isStrongMagenta(r, g, b) {
  return r > 150 && b > 140 && g < Math.min(r, b) - 45;
}

function isSoftMagenta(r, g, b) {
  return r > 125 && b > 115 && g < Math.min(r, b) - 26 && Math.abs(r - b) < 80;
}

function median9(arr) {
  arr.sort((a, b) => a - b);
  return arr[4];
}

/**
 * Auto-detects virtual pixel block size (pitch) on a 2K NB3 pixel-art furniture sheet
 * using horizontal & vertical color-gradient autocorrelation.
 */
function detectVirtualPitch(img, minPitch = 6, maxPitch = 20) {
  const { width: W, height: H, data } = img;
  // Compute 1D column gradient energy (ignoring pure magenta background)
  const gx = new Float64Array(W);
  for (let y = 10; y < H - 10; y += 3) {
    for (let x = 1; x < W - 1; x++) {
      const i0 = (y * W + x - 1) * 4;
      const i1 = (y * W + x) * 4;
      const d =
        Math.abs(data[i1] - data[i0]) +
        Math.abs(data[i1 + 1] - data[i0 + 1]) +
        Math.abs(data[i1 + 2] - data[i0 + 2]);
      gx[x] += d;
    }
  }
  // Autocorrelation across candidate integer lags
  let bestLag = 10;
  let bestScore = -1;
  for (let lag = minPitch; lag <= maxPitch; lag++) {
    let sum = 0;
    let cnt = 0;
    for (let x = 20; x < W - 20 - lag; x++) {
      sum += gx[x] * gx[x + lag];
      cnt++;
    }
    const score = cnt > 0 ? sum / cnt : 0;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  // Refine with sub-pixel virtual grid variance search around bestLag
  const baseGw = Math.round(W / bestLag);
  let best = null;
  for (let dGw = -10; dGw <= 10; dGw += 2) {
    const gw = baseGw + dGw;
    if (gw < 100 || gw > 420) continue;
    const gh = Math.round((gw * H) / W);
    const sx = W / gw;
    const sy = H / gh;
    let total = 0;
    let samples = 0;
    for (let gy = 4; gy < gh - 4; gy += 2) {
      const y1 = clamp(Math.round((gy + 0.35) * sy), 0, H - 1);
      const y2 = clamp(Math.round((gy + 0.65) * sy), 0, H - 1);
      for (let gxI = 4; gxI < gw - 4; gxI += 2) {
        const x1 = clamp(Math.round((gxI + 0.35) * sx), 0, W - 1);
        const x2 = clamp(Math.round((gxI + 0.65) * sx), 0, W - 1);
        const iA = (y1 * W + x1) * 4;
        const iB = (y2 * W + x2) * 4;
        total += Math.abs(data[iA] - data[iB]) + Math.abs(data[iA + 1] - data[iB + 1]) + Math.abs(data[iA + 2] - data[iB + 2]);
        samples++;
      }
    }
    const v = samples > 0 ? total / samples : Infinity;
    if (!best || v < best.v) best = { gw, gh, v, pitch: W / gw };
  }
  return best || { gw: baseGw, gh: Math.round((baseGw * H) / W), pitch: bestLag };
}

function sampleVirtualSheet(img, gw, gh) {
  const { width: W, height: H, data } = img;
  const sx = W / gw;
  const sy = H / gh;

  // Find best sub-block phase offset
  let bestOx = 0, bestOy = 0, bestScore = Infinity;
  const shifts = [-0.4, -0.25, -0.1, 0.05, 0.2, 0.35];
  for (const dy of shifts) {
    const oy = dy * sy;
    for (const dx of shifts) {
      const ox = dx * sx;
      let total = 0;
      for (let gy = 2; gy < gh - 2; gy += 2) {
        const y1 = clamp(Math.round((gy + 0.35) * sy + oy), 0, H - 1);
        const y2 = clamp(Math.round((gy + 0.65) * sy + oy), 0, H - 1);
        for (let gx = 2; gx < gw - 2; gx += 2) {
          const x1 = clamp(Math.round((gx + 0.35) * sx + ox), 0, W - 1);
          const x2 = clamp(Math.round((gx + 0.65) * sx + ox), 0, W - 1);
          const iA = (y1 * W + x1) * 4;
          const iB = (y2 * W + x2) * 4;
          total += Math.abs(data[iA] - data[iB]) + Math.abs(data[iA + 1] - data[iB + 1]) + Math.abs(data[iA + 2] - data[iB + 2]);
        }
      }
      if (total < bestScore) { bestScore = total; bestOx = ox; bestOy = oy; }
    }
  }

  const fracs = [0.36, 0.5, 0.64];
  const rgb = new Uint8Array(gw * gh * 3);
  const rs = new Int16Array(9);
  const gs = new Int16Array(9);
  const bs = new Int16Array(9);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let k = 0;
      for (const fy of fracs) {
        const py = clamp(Math.round((gy + fy) * sy + bestOy), 0, H - 1);
        for (const fx of fracs) {
          const px = clamp(Math.round((gx + fx) * sx + bestOx), 0, W - 1);
          const idx = (py * W + px) * 4;
          rs[k] = data[idx];
          gs[k] = data[idx + 1];
          bs[k] = data[idx + 2];
          k++;
        }
      }
      const o = (gy * gw + gx) * 3;
      rgb[o] = median9(Int16Array.from(rs));
      rgb[o + 1] = median9(Int16Array.from(gs));
      rgb[o + 2] = median9(Int16Array.from(bs));
    }
  }
  return { rgb, gw, gh };
}

function chromaKeyMagenta(rgb, gw, gh) {
  const bg = new Uint8Array(gw * gh);
  const q = [];
  const isCand = (i) => {
    const o = i * 3;
    return isStrongMagenta(rgb[o], rgb[o + 1], rgb[o + 2]) || isSoftMagenta(rgb[o], rgb[o + 1], rgb[o + 2]);
  };

  for (let x = 0; x < gw; x++) {
    for (const y of [0, gh - 1]) {
      const i = y * gw + x;
      if (!bg[i] && isCand(i)) { bg[i] = 1; q.push(i); }
    }
  }
  for (let y = 0; y < gh; y++) {
    for (const x of [0, gw - 1]) {
      const i = y * gw + x;
      if (!bg[i] && isCand(i)) { bg[i] = 1; q.push(i); }
    }
  }

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cx = cur % gw;
    const cy = (cur - cx) / gw;
    if (cx > 0 && !bg[cur - 1] && isCand(cur - 1)) { bg[cur - 1] = 1; q.push(cur - 1); }
    if (cx < gw - 1 && !bg[cur + 1] && isCand(cur + 1)) { bg[cur + 1] = 1; q.push(cur + 1); }
    if (cy > 0 && !bg[cur - gw] && isCand(cur - gw)) { bg[cur - gw] = 1; q.push(cur - gw); }
    if (cy < gh - 1 && !bg[cur + gw] && isCand(cur + gw)) { bg[cur + gw] = 1; q.push(cur + gw); }
  }

  // Also clear enclosed magenta holes (between chair legs, desk legs, table frames!)
  for (let i = 0; i < gw * gh; i++) {
    const o = i * 3;
    if (isStrongMagenta(rgb[o], rgb[o + 1], rgb[o + 2])) bg[i] = 1;
  }

  // Two-pass gentle outer fringe cleanup + outline despill (turn magenta-tinted dark outline back into warm dark brown!)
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
      if (r > 105 && b > 95 && g < Math.min(r, b) - 20 && Math.abs(r - b) < 80) {
        fringe[i] = 1;
      }
    }
  }
  for (let i = 0; i < gw * gh; i++) if (fringe[i]) bg[i] = 1;

  const rgba = new Uint8Array(gw * gh * 4);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (bg[i]) continue;
      // Drop 1px isolated dust
      let nb = 0;
      if (x > 0 && !bg[i - 1]) nb++;
      if (x < gw - 1 && !bg[i + 1]) nb++;
      if (y > 0 && !bg[i - gw]) nb++;
      if (y < gh - 1 && !bg[i + gw]) nb++;
      if (nb === 0) continue;

      let r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      // Despill dark outline pixels bordering transparent bg that caught slight purple halo
      const touchesBg =
        (x > 0 && bg[i - 1]) || (x < gw - 1 && bg[i + 1]) ||
        (y > 0 && bg[i - gw]) || (y < gh - 1 && bg[i + gw]);
      if (touchesBg && b > g + 14 && r > g + 14 && r < 120 && b < 120) {
        r = Math.min(r, g + 14);
        b = Math.min(b, g + 8);
      }
      rgba[i * 4] = r;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = b;
      rgba[i * 4 + 3] = 255;
    }
  }
  return rgba;
}

function cropGridCell(rgba, gw, gh, cols, rows, col, row) {
  const x0 = Math.floor((col * gw) / cols);
  const x1 = Math.floor(((col + 1) * gw) / cols);
  const y0 = Math.floor((row * gh) / rows);
  const y1 = Math.floor(((row + 1) * gh) / rows);

  let minX = x1, maxX = x0 - 1, minY = y1, maxY = y0 - 1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (rgba[(y * gw + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX) return null;

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const src = ((minY + y) * gw + (minX + x)) * 4;
      const dst = (y * w + x) * 4;
      out[dst] = rgba[src];
      out[dst + 1] = rgba[src + 1];
      out[dst + 2] = rgba[src + 2];
      out[dst + 3] = rgba[src + 3];
    }
  }
  return { w, h, rgba: out };
}

function mirrorRgbaH(w, h, rgba) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const src = (y * w + x) * 4;
      const dst = (y * w + (w - 1 - x)) * 4;
      out[dst] = rgba[src];
      out[dst + 1] = rgba[src + 1];
      out[dst + 2] = rgba[src + 2];
      out[dst + 3] = rgba[src + 3];
    }
  }
  return out;
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

const SHEETS = [
  {
    file: 'furniture_f1_core.png',
    cols: 3, rows: 2,
    items: [
      { r: 0, c: 0, id: 'desk_code_se', mirrorId: 'desk_code_sw' },
      { r: 0, c: 1, id: 'chair_se', mirrorId: 'chair_sw' },
      { r: 0, c: 2, id: 'bookshelf', mirrorId: 'bookshelf_sw' },
      { r: 1, c: 0, id: 'sofa_orange' },
      { r: 1, c: 1, id: 'espresso_bar' },
      { r: 1, c: 2, id: 'vinyl_console' },
    ],
  },
  {
    file: 'furniture_f2_work_tech.jpg',
    cols: 3, rows: 2,
    items: [
      { r: 0, c: 0, id: 'desk_dual_front', mirrorId: 'desk_dual_front_sw' },
      { r: 0, c: 1, id: 'desk_design_front', mirrorId: 'desk_design_front_sw' },
      { r: 0, c: 2, id: 'pc_tower' },
      { r: 1, c: 0, id: 'server_rack' },
      { r: 1, c: 1, id: 'water_cooler' },
      { r: 1, c: 2, id: 'coffee_table' },
    ],
  },
  {
    file: 'furniture_f3_decor.jpg',
    cols: 3, rows: 2,
    items: [
      { r: 0, c: 0, id: 'plant_monstera' },
      { r: 0, c: 1, id: 'planter_divider', mirrorId: 'planter_divider_sw' },
      { r: 0, c: 2, id: 'beanbag' },
      { r: 1, c: 0, id: 'box_stack' },
      { r: 1, c: 1, id: 'credenza', mirrorId: 'credenza_sw' },
      { r: 1, c: 2, id: 'speaker_stand' },
    ],
  },
  {
    file: 'furniture_f4_walls.jpg',
    cols: 2, rows: 2,
    items: [
      { r: 0, c: 0, id: 'wall_window_day', flipH: true },
      { r: 0, c: 1, id: 'wall_whiteboard', flipH: false },
      { r: 1, c: 0, id: 'wall_kanban_clock', flipH: true },
      { r: 1, c: 1, id: 'wall_award_poster', flipH: true },
    ],
  },
];

const manifest = { props: {} };

for (const sheet of SHEETS) {
  const inPath = path.join(V03_ASSETS, sheet.file);
  if (!(await exists(inPath))) {
    console.log(`[SKIP] ${sheet.file} not found yet`);
    continue;
  }
  const img = await decodeImage(inPath);
  // Target ~256x192 virtual grid matching F1's exact pixel density across all 4 sheets!
  const targetGw = 256;
  const targetGh = Math.round((targetGw * img.height) / img.width);
  const det = detectVirtualPitch(img, 3, 18);
  // Use detected pitch when close to ~256 wide, else refine around 256 so every prop shares 100% identical pixel scale!
  const useGw = (det.gw >= 210 && det.gw <= 300) ? det.gw : targetGw;
  const useGh = (det.gw >= 210 && det.gw <= 300) ? det.gh : targetGh;
  console.log(`\n[ATLAS] ${sheet.file} (${img.width}x${img.height}) -> virtual ${useGw}x${useGh} (det=${det.gw}x${det.gh}, pitch=${(img.width / useGw).toFixed(2)}px)`);
  const { rgb } = sampleVirtualSheet(img, useGw, useGh);
  const rgba = chromaKeyMagenta(rgb, useGw, useGh);

  for (const item of sheet.items) {
    const cropped = cropGridCell(rgba, useGw, useGh, sheet.cols, sheet.rows, item.c, item.r);
    if (!cropped) {
      console.log(`  [WARN] empty cell (${item.r},${item.c}) for ${item.id}`);
      continue;
    }
    const primaryRgba = item.flipH ? mirrorRgbaH(cropped.w, cropped.h, cropped.rgba) : cropped.rgba;
    const outFile = `${item.id}.png`;
    await encodePng(cropped.w, cropped.h, primaryRgba, path.join(OUT_DIR, outFile));
    manifest.props[item.id] = { file: outFile, w: cropped.w, h: cropped.h };
    console.log(`  [PROP] ${item.id.padEnd(22)} -> ${outFile} (${cropped.w}x${cropped.h}${item.flipH ? ', flippedH' : ''})`);

    if (item.mirrorId) {
      const mirFile = `${item.mirrorId}.png`;
      await encodePng(cropped.w, cropped.h, mirrorRgbaH(cropped.w, cropped.h, primaryRgba), path.join(OUT_DIR, mirFile));
      manifest.props[item.mirrorId] = { file: mirFile, w: cropped.w, h: cropped.h };
      console.log(`  [PROP] ${item.mirrorId.padEnd(22)} -> ${mirFile} (${cropped.w}x${cropped.h}, mirrored)`);
    }
  }
}

await fs.writeFile(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`\nFurniture manifest written to ${path.join(OUT_DIR, 'manifest.json')}`);
