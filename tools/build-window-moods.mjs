/**
 * Generates pixel-exact Sunset & Starry Night window sprites directly from wall_window_day.png.
 * Keeps 100% of wooden frame, sill, and mullion pixels crisp and untouched — zero polygon misalignment!
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PROPS_DIR = path.join(ROOT, 'themes', 'kairosoft-retro', 'props');
const DAY_PATH = path.join(PROPS_DIR, 'wall_window_day.png');
const SUNSET_PATH = path.join(PROPS_DIR, 'wall_window_sunset.png');
const NIGHT_PATH = path.join(PROPS_DIR, 'wall_window_night.png');

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));
const lerp = (a, b, t) => a + (b - a) * t;

function lerpRgb(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

async function main() {
  const srcBuf = await fs.readFile(DAY_PATH);
  const src = PNG.sync.read(srcBuf);
  const { width: w, height: h, data } = src;

  // Step 1: Identify exact glass pane pixels (sky blue & white clouds — completely disjoint from warm brown wood!)
  const glassMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 128) continue;
      // Glass pixels are cool sky blues or white/pale-blue clouds (b >= r - 6 and brighter than dark wood outline)
      if ((b >= r - 5 && b > 100) || (b > r + 8 && b > 72)) {
        glassMask[y * w + x] = 1;
      }
    }
  }

  // Step 1b: Catch 1px pale cyan/grey anti-aliased fringe pixels directly bordering glass panes (wood has r - b > 45!)
  const expandedMask = new Uint8Array(glassMask);
  for (let pass = 0; pass < 2; pass++) {
    const prev = new Uint8Array(expandedMask);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (prev[idx]) continue;
        const i = idx * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        if (a < 128) continue;
        const hasGlassNeighbor = prev[idx - 1] || prev[idx + 1] || prev[idx - w] || prev[idx + w];
        const luma = (r + g + b) / 3;
        if (hasGlassNeighbor && (r - b) < 34 && b > 90 && luma > 112) {
          expandedMask[idx] = 1;
        }
      }
    }
  }

  // Step 2: Compute isometric horizon coordinates (y_iso = y - x * 0.5) across all glass pixels
  let minIsoY = Infinity;
  let maxIsoY = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!expandedMask[y * w + x]) continue;
      const isoY = y - x * 0.5;
      if (isoY < minIsoY) minIsoY = isoY;
      if (isoY > maxIsoY) maxIsoY = isoY;
    }
  }
  const isoSpan = Math.max(1, maxIsoY - minIsoY);

  // Distance from non-glass (so stars & moon never touch a wood mullion!)
  const isDeepGlass = (x, y, pad = 2) => {
    for (let dy = -pad; dy <= pad; dy++) {
      for (let dx = -pad; dx <= pad; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !expandedMask[ny * w + nx]) return false;
      }
    }
    return true;
  };

  const sunsetPng = new PNG({ width: w, height: h });
  const nightPng = new PNG({ width: w, height: h });

  // Deterministic pixel stars & subtle distant warm skyline lights
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const i = idx * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (a < 128) {
        sunsetPng.data[i + 3] = 0;
        nightPng.data[i + 3] = 0;
        continue;
      }

      if (expandedMask[idx]) {
        const t = Math.max(0, Math.min(1, ((y - x * 0.5) - minIsoY) / isoSpan));
        // Cloudiness in original day window: bright sky is ~r=130..160, clouds are r=200..248
        const cloud = Math.max(0, Math.min(1, (r - 168) / 70));

        // --- SUNSET PALETTE ---
        // Rich Kairosoft sunset: twilight plum -> coral rose -> warm golden apricot
        const sunSky = t < 0.45
          ? lerpRgb([86, 68, 134], [228, 112, 98], t / 0.45)
          : lerpRgb([228, 112, 98], [254, 196, 102], (t - 0.45) / 0.55);
        const sunCloud = lerpRgb([248, 174, 150], [255, 232, 176], t);
        const sr = lerp(sunSky[0], sunCloud[0], cloud * 0.85);
        const sg = lerp(sunSky[1], sunCloud[1], cloud * 0.85);
        const sb = lerp(sunSky[2], sunCloud[2], cloud * 0.85);

        sunsetPng.data[i] = clamp(sr);
        sunsetPng.data[i + 1] = clamp(sg);
        sunsetPng.data[i + 2] = clamp(sb);
        sunsetPng.data[i + 3] = a;

        // --- NIGHT PALETTE ---
        // Deep starry indigo -> calm midnight navy -> faint horizon blue
        const nightSky = t < 0.6
          ? lerpRgb([14, 22, 54], [24, 38, 82], t / 0.6)
          : lerpRgb([24, 38, 82], [44, 64, 114], (t - 0.6) / 0.4);
        const nightCloud = [58, 76, 122];
        let nr = lerp(nightSky[0], nightCloud[0], cloud * 0.35);
        let ng = lerp(nightSky[1], nightCloud[1], cloud * 0.35);
        let nb = lerp(nightSky[2], nightCloud[2], cloud * 0.35);

        // Subtle warm distant horizon silhouette glow at very bottom of glass
        if (t > 0.84) {
          const hGlow = (t - 0.84) / 0.16;
          nr = lerp(nr, 56, hGlow * 0.35);
          ng = lerp(ng, 74, hGlow * 0.35);
          nb = lerp(nb, 122, hGlow * 0.35);
        }

        nightPng.data[i] = clamp(nr);
        nightPng.data[i + 1] = clamp(ng);
        nightPng.data[i + 2] = clamp(nb);
        nightPng.data[i + 3] = a;
      } else {
        // WOOD FRAME & MULLIONS: 100% crisp pixel preservation with subtle ambient lighting!
        sunsetPng.data[i] = clamp(r * 1.04 + 4);
        sunsetPng.data[i + 1] = clamp(g * 0.96);
        sunsetPng.data[i + 2] = clamp(b * 0.88);
        sunsetPng.data[i + 3] = a;

        nightPng.data[i] = clamp(r * 0.80);
        nightPng.data[i + 1] = clamp(g * 0.83);
        nightPng.data[i + 2] = clamp(b * 0.94 + 4);
        nightPng.data[i + 3] = a;
      }
    }
  }

  // Step 3: Stamp crisp 1px/2px pixel stars & a cute crescent moon strictly inside verified deep-glass pixels!
  const setNightPx = (x, y, col) => {
    if (x < 0 || y < 0 || x >= w || y >= h || !expandedMask[y * w + x]) return;
    const i = (y * w + x) * 4;
    nightPng.data[i] = col[0];
    nightPng.data[i + 1] = col[1];
    nightPng.data[i + 2] = col[2];
    nightPng.data[i + 3] = 255;
  };

  // Find clean candidate star positions evenly spread across the 3 glass panes (upper 65% of glass)
  const starCandidates = [
    [18, 19, [254, 240, 138], 1],
    [22, 33, [186, 230, 253], 1],
    [17, 42, [254, 249, 195], 1],
    [39, 28, [254, 240, 138], 1],
    [47, 36, [254, 249, 195], 1],
    [43, 44, [186, 230, 253], 1],
    [38, 49, [254, 240, 138], 1],
    [66, 56, [186, 230, 253], 1],
    [59, 61, [254, 249, 195], 1],
  ];
  for (const [sx, sy, col, sz] of starCandidates) {
    if (isDeepGlass(sx, sy, 2)) {
      setNightPx(sx, sy, col);
      if (sz === 2) {
        setNightPx(sx + 1, sy, [254, 249, 195]);
        setNightPx(sx, sy + 1, [254, 249, 195]);
      }
    }
  }

  // Tiny crisp pixel crescent moon in the upper-right glass pane (search nearest deep glass around x=62, y=46)
  let moonCx = -1;
  let moonCy = -1;
  for (let y = 40; y < 56 && moonCx < 0; y++) {
    for (let x = 58; x < 68; x++) {
      if (isDeepGlass(x, y, 4)) {
        moonCx = x;
        moonCy = y;
        break;
      }
    }
  }
  if (moonCx > 0) {
    const moonOffsets = [
      [0, -2], [-1, -2], [-2, -1], [-2, 0], [-2, 1], [-1, 2], [0, 2],
      [-1, -1], [-1, 0], [-1, 1],
    ];
    for (const [dx, dy] of moonOffsets) {
      setNightPx(moonCx + dx, moonCy + dy, [254, 243, 199]);
    }
  }

  await fs.writeFile(SUNSET_PATH, PNG.sync.write(sunsetPng));
  await fs.writeFile(NIGHT_PATH, PNG.sync.write(nightPng));

  let glassCount = 0;
  for (let i = 0; i < expandedMask.length; i++) if (expandedMask[i]) glassCount++;
  console.log(`Built sunset & night window sprites (${w}x${h}, glassPx=${glassCount}, moon=${moonCx},${moonCy})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
