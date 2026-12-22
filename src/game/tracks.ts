import { TOKENS, TRACK_SWATCHES } from '../theme/tokens';
import type { BoostPad, SceneryProp, SplineSample, Track, TrackId, TrackPalette, Vec2 } from './types';

export const SAMPLE_SPACING = 3.0;

/**
 * Single source of truth for projecting 3D ground (x, z) onto 2D SVG minimap coords.
 * With car heading 0 facing +Z and LEFT being +X:
 *   svgX = -x (LEFT maps to left on screen)
 *   svgZ = -z (forward +Z maps to UP on screen)
 */
export function toMinimapPoint(x: number, z: number): { x: number; y: number } {
  return { x: -x, y: -z };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    z:
      0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * t +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
}

interface TrackBlueprint {
  id: TrackId;
  name: string;
  region: string;
  difficulty: 'FAST' | 'TECHNICAL' | 'BALANCED';
  laps: number;
  seed: number;
  roadHalfWidth: number;
  barrierHalfWidth: number;
  waterLevel: number | null;
  waterMinZ?: number;
  controlPoints: Vec2[];
  boostPadSpecs: Array<{ tStart: number; tEnd: number; offsetRatio: number; width: number }>;
  palette: TrackPalette;
}

const BLUEPRINTS: TrackBlueprint[] = [
  {
    id: 'sunburst',
    name: 'SUNBURST CIRCUIT',
    region: 'COASTAL PARK',
    difficulty: 'FAST',
    laps: 3,
    seed: 104729,
    roadHalfWidth: 10.6,
    barrierHalfWidth: 16.0,
    waterLevel: -0.95,
    waterMinZ: 102,
    // Clockwise coastal loop: start straight runs along x = -132 toward +Z (toward bay)
    controlPoints: [
      { x: -132, z: -48 },
      { x: -132, z: 24 },
      { x: -116, z: 72 },
      { x: -58, z: 78 },
      { x: -12, z: 50 },
      { x: 46, z: 74 },
      { x: 112, z: 62 },
      { x: 132, z: 6 },
      { x: 108, z: -64 },
      { x: 44, z: -92 },
      { x: -14, z: -56 },
      { x: -64, z: -96 },
      { x: -118, z: -86 },
    ],
    boostPadSpecs: [
      { tStart: 0.045, tEnd: 0.068, offsetRatio: 0.0, width: 5.2 },
      { tStart: 0.31, tEnd: 0.335, offsetRatio: 0.22, width: 5.0 },
      { tStart: 0.56, tEnd: 0.585, offsetRatio: -0.18, width: 5.2 },
      { tStart: 0.80, tEnd: 0.825, offsetRatio: 0.0, width: 5.0 },
    ],
    palette: {
      sky: TRACK_SWATCHES.sunburst.skyTop,
      horizon: TRACK_SWATCHES.sunburst.skyHorizon,
      fog: TRACK_SWATCHES.sunburst.fog,
      terrain: TRACK_SWATCHES.sunburst.terrain,
      terrainAlt: TRACK_SWATCHES.sunburst.terrainAlt,
      water: TRACK_SWATCHES.sunburst.water,
      road: TRACK_SWATCHES.sunburst.road,
      roadLine: TRACK_SWATCHES.sunburst.roadLine,
      kerbA: TRACK_SWATCHES.sunburst.kerbA,
      kerbB: TRACK_SWATCHES.sunburst.kerbB,
      gravel: TRACK_SWATCHES.sunburst.gravel,
      barrierA: TRACK_SWATCHES.sunburst.barrierA,
      barrierB: TRACK_SWATCHES.sunburst.barrierB,
      accent: TRACK_SWATCHES.sunburst.accent,
      minimapBg: TRACK_SWATCHES.sunburst.minimapBg,
      minimapRoad: TRACK_SWATCHES.sunburst.minimapRoad,
    },
  },
  {
    id: 'tangerine',
    name: 'TANGERINE HAIRPINS',
    region: 'DESERT CANYON',
    difficulty: 'TECHNICAL',
    laps: 3,
    seed: 229937,
    roadHalfWidth: 9.8,
    barrierHalfWidth: 15.2,
    waterLevel: null,
    // Technical canyon loop with wide drift hairpins and generous clearances
    controlPoints: [
      { x: -150, z: -42 },
      { x: -150, z: 38 },
      { x: -124, z: 98 },
      { x: -56, z: 108 },
      { x: -14, z: 54 },
      { x: 38, z: 42 },
      { x: 64, z: 104 },
      { x: 132, z: 108 },
      { x: 164, z: 48 },
      { x: 146, z: -20 },
      { x: 96, z: -50 },
      { x: 122, z: -116 },
      { x: 48, z: -136 },
      { x: -24, z: -86 },
      { x: -94, z: -120 },
      { x: -142, z: -96 },
    ],
    boostPadSpecs: [
      { tStart: 0.04, tEnd: 0.064, offsetRatio: 0.0, width: 5.0 },
      { tStart: 0.25, tEnd: 0.272, offsetRatio: -0.22, width: 4.8 },
      { tStart: 0.50, tEnd: 0.524, offsetRatio: 0.20, width: 5.0 },
      { tStart: 0.74, tEnd: 0.764, offsetRatio: 0.0, width: 5.0 },
    ],
    palette: {
      sky: TRACK_SWATCHES.tangerine.skyTop,
      horizon: TRACK_SWATCHES.tangerine.skyHorizon,
      fog: TRACK_SWATCHES.tangerine.fog,
      terrain: TRACK_SWATCHES.tangerine.terrain,
      terrainAlt: TRACK_SWATCHES.tangerine.terrainAlt,
      road: TRACK_SWATCHES.tangerine.road,
      roadLine: TRACK_SWATCHES.tangerine.roadLine,
      kerbA: TRACK_SWATCHES.tangerine.kerbA,
      kerbB: TRACK_SWATCHES.tangerine.kerbB,
      gravel: TRACK_SWATCHES.tangerine.gravel,
      barrierA: TRACK_SWATCHES.tangerine.barrierA,
      barrierB: TRACK_SWATCHES.tangerine.barrierB,
      accent: TRACK_SWATCHES.tangerine.accent,
      minimapBg: TRACK_SWATCHES.tangerine.minimapBg,
      minimapRoad: TRACK_SWATCHES.tangerine.minimapRoad,
    },
  },
  {
    id: 'alpine',
    name: 'ALPINE SWITCHBACK',
    region: 'MOUNTAIN PASS',
    difficulty: 'BALANCED',
    laps: 3,
    seed: 882113,
    roadHalfWidth: 10.2,
    barrierHalfWidth: 15.6,
    waterLevel: null,
    controlPoints: [
      { x: -140, z: -42 },
      { x: -140, z: 38 },
      { x: -106, z: 92 },
      { x: -38, z: 94 },
      { x: 18, z: 54 },
      { x: 84, z: 88 },
      { x: 138, z: 56 },
      { x: 136, z: -12 },
      { x: 82, z: -32 },
      { x: 64, z: -86 },
      { x: 8, z: -106 },
      { x: -46, z: -64 },
      { x: -100, z: -102 },
      { x: -136, z: -82 },
    ],
    boostPadSpecs: [
      { tStart: 0.045, tEnd: 0.068, offsetRatio: 0.0, width: 5.0 },
      { tStart: 0.28, tEnd: 0.304, offsetRatio: 0.16, width: 4.8 },
      { tStart: 0.56, tEnd: 0.584, offsetRatio: -0.16, width: 5.0 },
      { tStart: 0.83, tEnd: 0.854, offsetRatio: 0.0, width: 4.8 },
    ],
    palette: {
      sky: TRACK_SWATCHES.alpine.skyTop,
      horizon: TRACK_SWATCHES.alpine.skyHorizon,
      fog: TRACK_SWATCHES.alpine.fog,
      terrain: TRACK_SWATCHES.alpine.terrain,
      terrainAlt: TRACK_SWATCHES.alpine.terrainAlt,
      road: TRACK_SWATCHES.alpine.road,
      roadLine: TRACK_SWATCHES.alpine.roadLine,
      kerbA: TRACK_SWATCHES.alpine.kerbA,
      kerbB: TRACK_SWATCHES.alpine.kerbB,
      gravel: TRACK_SWATCHES.alpine.gravel,
      barrierA: TRACK_SWATCHES.alpine.barrierA,
      barrierB: TRACK_SWATCHES.alpine.barrierB,
      accent: TRACK_SWATCHES.alpine.accent,
      minimapBg: TRACK_SWATCHES.alpine.minimapBg,
      minimapRoad: TRACK_SWATCHES.alpine.minimapRoad,
    },
  },
];

function buildTrack(bp: TrackBlueprint): Track {
  const pts = bp.controlPoints;
  const n = pts.length;

  // Dense oversampling for accurate arc-length parameterization
  const stepsPerSeg = 64;
  const dense: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < stepsPerSeg; j++) {
      dense.push(catmullRom(p0, p1, p2, p3, j / stepsPerSeg));
    }
  }

  // Cumulative arc length along dense polyline
  const cumLen: number[] = [0];
  let totalLength = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i % dense.length];
    totalLength += Math.hypot(b.x - a.x, b.z - a.z);
    cumLen.push(totalLength);
  }

  // Uniform arc-length resampling
  const sampleCount = Math.max(120, Math.round(totalLength / SAMPLE_SPACING));
  const actualSpacing = totalLength / sampleCount;
  const rawSamples: Vec2[] = [];
  let cursor = 0;
  for (let i = 0; i < sampleCount; i++) {
    const targetS = i * actualSpacing;
    while (cursor < dense.length - 1 && cumLen[cursor + 1] < targetS) {
      cursor++;
    }
    const segStart = cumLen[cursor];
    const segEnd = cumLen[cursor + 1];
    const frac = segEnd > segStart ? (targetS - segStart) / (segEnd - segStart) : 0;
    const a = dense[cursor];
    const b = dense[(cursor + 1) % dense.length];
    rawSamples.push({
      x: a.x + (b.x - a.x) * frac,
      z: a.z + (b.z - a.z) * frac,
    });
  }

  // Compute tangents, right normals (forward x up = (-tz, tx)), and curvature
  const samples: SplineSample[] = [];
  const rawCurv: number[] = new Array(sampleCount).fill(0);

  for (let i = 0; i < sampleCount; i++) {
    const prev = rawSamples[(i - 1 + sampleCount) % sampleCount];
    const curr = rawSamples[i];
    const next = rawSamples[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Right normal: (-tz, tx)
    const rx = -tz;
    const rz = tx;
    samples.push({
      x: curr.x,
      z: curr.z,
      tx,
      tz,
      rx,
      rz,
      s: i * actualSpacing,
      curvature: 0,
      roadHalfWidth: bp.roadHalfWidth,
      barrierHalfWidth: bp.barrierHalfWidth,
      kerbSide: 0,
      gravelSide: 0,
    });
  }

  // Signed curvature: positive = turning RIGHT, negative = turning LEFT
  const kWin = 4;
  for (let i = 0; i < sampleCount; i++) {
    const a = samples[(i - kWin + sampleCount) % sampleCount];
    const b = samples[(i + kWin) % sampleCount];
    const dtx = b.tx - a.tx;
    const dtz = b.tz - a.tz;
    const ds = 2 * kWin * actualSpacing;
    const cur = samples[i];
    rawCurv[i] = (dtx * cur.rx + dtz * cur.rz) / ds;
  }

  // Smooth curvature & assign apex curbs / gravel shoulders
  for (let i = 0; i < sampleCount; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) {
      sum += rawCurv[(i + k + sampleCount) % sampleCount];
    }
    const c = sum / 5;
    samples[i].curvature = c;
    const absC = Math.abs(c);
    if (absC > 0.0115) {
      // Apex curb on inside of corner, gravel shoulder on outside
      samples[i].kerbSide = c > 0 ? 1 : -1;
      samples[i].gravelSide = c > 0 ? -1 : 1;
    }
  }
  // Double kerbs around start/finish straight for crisp visual framing
  for (let i = 0; i < 6; i++) {
    samples[i].kerbSide = 2;
    samples[sampleCount - 1 - i].kerbSide = 2;
  }

  // Bounds
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.x > maxX) maxX = s.x;
    if (s.z > maxZ) maxZ = s.z;
  }
  const margin = bp.barrierHalfWidth + 14;
  minX -= margin;
  minZ -= margin;
  maxX += margin;
  maxZ += margin;

  // Boost pads
  const boostPads: BoostPad[] = bp.boostPadSpecs.map((spec) => ({
    sStart: spec.tStart * totalLength,
    sEnd: spec.tEnd * totalLength,
    offset: spec.offsetRatio * bp.roadHalfWidth,
    width: spec.width,
  }));

  // Helper to check distance to closest spline sample
  const minDistanceToTrack = (px: number, pz: number): number => {
    let bestSq = Infinity;
    for (let i = 0; i < sampleCount; i += 2) {
      const s = samples[i];
      const dx = px - s.x;
      const dz = pz - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  };

  // Biome-specific scenery props strictly outside road + barrier margins
  const rand = mulberry32(bp.seed);
  const props: SceneryProp[] = [];
  const safeExtra = 7.5;
  const minClear = bp.barrierHalfWidth + safeExtra;

  // Tire stacks outside sharp corner apexes
  for (let i = 0; i < sampleCount; i += 7) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.021) {
      const outSide = s.curvature > 0 ? -1 : 1;
      const dist = s.barrierHalfWidth + 1.5;
      const tx = s.x + s.rx * outSide * dist;
      const tz = s.z + s.rz * outSide * dist;
      props.push({
        kind: 'tirestack',
        x: tx,
        z: tz,
        yOffset: 0,
        scale: 1.0,
        rotation: Math.atan2(s.tx, s.tz),
        color: bp.palette.kerbA,
        accent: bp.palette.kerbB,
      });
    }
  }

  // Scatter biome props in surrounding ring
  const spreadMinX = minX - 115;
  const spreadMaxX = maxX + 115;
  const spreadMinZ = minZ - 115;
  const spreadMaxZ = maxZ + 115;

  const tryPlace = (
    kind: SceneryProp['kind'],
    px: number,
    pz: number,
    scale: number,
    extraClear: number,
    color: string,
    accent?: string,
    yOffset = 0
  ): boolean => {
    if (bp.waterMinZ !== undefined && kind !== 'sailboat' && pz > bp.waterMinZ - 8) return false;
    if (minDistanceToTrack(px, pz) < bp.barrierHalfWidth + extraClear) return false;
    // Also avoid stacking too close to existing same-tier props
    for (let k = props.length - 1; k >= Math.max(0, props.length - 40); k--) {
      const other = props[k];
      if (other.kind === 'tirestack') continue;
      const d = Math.hypot(px - other.x, pz - other.z);
      const minSep = kind === 'peak' || kind === 'mesa' ? 28 : 7.5;
      if (d < minSep) return false;
    }
    props.push({
      kind,
      x: px,
      z: pz,
      yOffset,
      scale,
      rotation: rand() * Math.PI * 2,
      color,
      accent,
    });
    return true;
  };

  if (bp.id === 'sunburst') {
    const stoneGreens = ['#4E8052', '#5C915F', '#3F6F45'];
    const umbrellaColors = [TOKENS.vermilion, TOKENS.gold, TOKENS.cobalt, TOKENS.ivory];
    // Stone pines & palms around circuit
    for (let a = 0; a < 420; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      const isPalm = pz > 55 && rand() < 0.72;
      if (isPalm) {
        tryPlace('palm', px, pz, 0.85 + rand() * 0.45, safeExtra + 2.5, '#3E8B5A');
      } else {
        const col = stoneGreens[Math.floor(rand() * stoneGreens.length)];
        tryPlace('stonepine', px, pz, 0.85 + rand() * 0.45, safeExtra + 3.0, col);
      }
    }
    // Striped red/cream grandstand awnings flanking start/finish straight
    for (let idx = 2; idx <= 20; idx += 9) {
      const sp = samples[idx];
      const dist = sp.barrierHalfWidth + 8.5;
      const ax = sp.x + sp.rx * -1 * dist;
      const az = sp.z + sp.rz * -1 * dist;
      if (minDistanceToTrack(ax, az) >= bp.barrierHalfWidth + 6.0) {
        props.push({
          kind: 'awning',
          x: ax,
          z: az,
          yOffset: 0,
          scale: 1.0,
          rotation: Math.atan2(sp.tx, sp.tz) + Math.PI / 2,
          color: TOKENS.vermilion,
          accent: TOKENS.ivory,
        });
      }
    }
    // Terracotta bollards & fluttering triangular pennants outside barriers along start zone
    for (let idx = 0; idx < 32; idx += 5) {
      const sp = samples[idx];
      for (const side of [-1, 1] as const) {
        const bx = sp.x + sp.rx * side * (sp.barrierHalfWidth + 2.2);
        const bz = sp.z + sp.rz * side * (sp.barrierHalfWidth + 2.2);
        props.push({
          kind: 'bollard',
          x: bx,
          z: bz,
          yOffset: 0,
          scale: 1.0,
          rotation: 0,
          color: '#C75E3C',
        });
        if (idx % 10 === 0) {
          props.push({
            kind: 'pennant',
            x: sp.x + sp.rx * side * (sp.barrierHalfWidth + 3.6),
            z: sp.z + sp.rz * side * (sp.barrierHalfWidth + 3.6),
            yOffset: 0,
            scale: 1.0,
            rotation: Math.atan2(sp.tx, sp.tz),
            color: side === 1 ? TOKENS.vermilion : TOKENS.cobalt,
            accent: TOKENS.gold,
          });
        }
      }
    }
    // Beach umbrellas along sandy shoreline edge
    for (let x = minX - 40; x <= maxX + 40; x += 22) {
      const px = x + (rand() - 0.5) * 10;
      const pz = (bp.waterMinZ ?? 102) - 10 + (rand() - 0.5) * 4;
      if (minDistanceToTrack(px, pz) >= bp.barrierHalfWidth + 6.5) {
        props.push({
          kind: 'umbrella',
          x: px,
          z: pz,
          yOffset: -0.1,
          scale: 0.9 + rand() * 0.25,
          rotation: rand() * Math.PI * 2,
          color: umbrellaColors[Math.floor(rand() * umbrellaColors.length)],
          accent: TOKENS.ivory,
        });
      }
    }
    // Offshore sailboats strictly over the bay
    for (let i = 0; i < 8; i++) {
      const px = -190 + i * 54 + (rand() - 0.5) * 20;
      const pz = (bp.waterMinZ ?? 102) + 28 + rand() * 68;
      props.push({
        kind: 'sailboat',
        x: px,
        z: pz,
        yOffset: (bp.waterLevel ?? -0.95) + 0.05,
        scale: 0.9 + rand() * 0.5,
        rotation: -0.4 + rand() * 0.8,
        color: TOKENS.ivory,
        accent: i % 2 === 0 ? TOKENS.vermilion : TOKENS.cobalt,
      });
    }
    // Sun-bleached limestone boulders
    for (let a = 0; a < 90; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      tryPlace('boulder', px, pz, 0.7 + rand() * 0.9, safeExtra + 1.5, '#EFE6D5');
    }
  } else if (bp.id === 'tangerine') {
    const mesaColors = ['#DE7A4A', '#CF6E40', '#C45F36'];
    // Outer canyon mesas framing horizon
    for (let a = 0; a < 65; a++) {
      const ang = (a / 65) * Math.PI * 2 + (rand() - 0.5) * 0.1;
      const rad = 185 + rand() * 110;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad * 0.82;
      if (minDistanceToTrack(px, pz) > bp.barrierHalfWidth + 32) {
        tryPlace(
          'mesa',
          px,
          pz,
          0.9 + rand() * 1.15,
          30,
          mesaColors[Math.floor(rand() * mesaColors.length)],
          '#F0C08B',
          -0.4
        );
      }
    }
    // Timber route markers outside corners
    for (let idx = 4; idx < sampleCount; idx += 18) {
      const sp = samples[idx];
      for (const side of [-1, 1] as const) {
        const mx = sp.x + sp.rx * side * (sp.barrierHalfWidth + 2.4);
        const mz = sp.z + sp.rz * side * (sp.barrierHalfWidth + 2.4);
        if (minDistanceToTrack(mx, mz) >= bp.barrierHalfWidth + 1.8) {
          props.push({
            kind: 'marker',
            x: mx,
            z: mz,
            yOffset: 0,
            scale: 1.0,
            rotation: Math.atan2(sp.tx, sp.tz),
            color: '#7A4F30',
            accent: TOKENS.gold,
          });
        }
      }
    }
    // Desert cacti & agave clusters
    for (let a = 0; a < 210; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      tryPlace(rand() < 0.52 ? 'cactus' : 'agave', px, pz, 0.85 + rand() * 0.45, safeExtra + 1.5, '#4A7F58');
    }
    // Scrub bushes
    for (let a = 0; a < 180; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      tryPlace('scrub', px, pz, 0.75 + rand() * 0.55, safeExtra + 0.5, '#92964B');
    }
    // Sandstone boulders
    for (let a = 0; a < 110; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      tryPlace('boulder', px, pz, 0.8 + rand() * 1.1, safeExtra + 2.5, '#C7693B');
    }
  } else {
    // Alpine Switchback (Glacier Pass): crisp pine teal evergreens, snow-capped pale granite peaks, chalets
    const pineColors = ['#2C5A52', '#356B61', '#224943'];
    for (let a = 0; a < 42; a++) {
      const ang = (a / 42) * Math.PI * 2 + (rand() - 0.5) * 0.12;
      const rad = 200 + rand() * 95;
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad * 0.85;
      if (minDistanceToTrack(px, pz) > bp.barrierHalfWidth + 42) {
        tryPlace('peak', px, pz, 1.0 + rand() * 1.05, 42, '#CBD2DA', '#F8FAFC', -0.8);
      }
    }
    for (let a = 0; a < 480; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      const col = pineColors[Math.floor(rand() * pineColors.length)];
      tryPlace('pine', px, pz, 0.82 + rand() * 0.55, safeExtra + 2.0, col);
    }
    for (let a = 0; a < 60; a++) {
      const px = minX + 10 + rand() * (maxX - minX - 20);
      const pz = minZ + 10 + rand() * (maxZ - minZ - 20);
      tryPlace('chalet', px, pz, 0.95 + rand() * 0.25, safeExtra + 10, '#8A5635', '#F8FAFC');
    }
    for (let a = 0; a < 90; a++) {
      const px = spreadMinX + rand() * (spreadMaxX - spreadMinX);
      const pz = spreadMinZ + rand() * (spreadMaxZ - spreadMinZ);
      tryPlace('boulder', px, pz, 0.75 + rand() * 1.0, safeExtra + 2.0, '#CBD2DA');
    }
  }

  // Ensure every non-tirestack/non-sailboat prop honors safe barrier clearance
  const safeProps = props.filter((p) => {
    if (p.kind === 'tirestack' || p.kind === 'sailboat') return true;
    return minDistanceToTrack(p.x, p.z) >= bp.barrierHalfWidth + 1.0;
  });

  // Build SVG minimap path using exact single-source-of-truth projection
  let svgMinX = Infinity;
  let svgMinY = Infinity;
  let svgMaxX = -Infinity;
  let svgMaxY = -Infinity;
  const svgParts: string[] = [];
  for (let i = 0; i < sampleCount; i += 2) {
    const mp = toMinimapPoint(samples[i].x, samples[i].z);
    if (mp.x < svgMinX) svgMinX = mp.x;
    if (mp.y < svgMinY) svgMinY = mp.y;
    if (mp.x > svgMaxX) svgMaxX = mp.x;
    if (mp.y > svgMaxY) svgMaxY = mp.y;
    svgParts.push(`${i === 0 ? 'M' : 'L'}${mp.x.toFixed(1)},${mp.y.toFixed(1)}`);
  }
  svgParts.push('Z');
  const pad = 26;
  const svgViewBox = `${(svgMinX - pad).toFixed(1)} ${(svgMinY - pad).toFixed(1)} ${(svgMaxX - svgMinX + pad * 2).toFixed(1)} ${(svgMaxY - svgMinY + pad * 2).toFixed(1)}`;

  return {
    id: bp.id,
    name: bp.name,
    region: bp.region,
    difficulty: bp.difficulty,
    laps: bp.laps,
    totalLength,
    samples,
    sampleSpacing: actualSpacing,
    boostPads,
    props: safeProps,
    waterLevel: bp.waterLevel,
    waterMinZ: bp.waterMinZ,
    palette: bp.palette,
    bounds: {
      minX,
      minZ,
      maxX,
      maxZ,
      width: maxX - minX,
      depth: maxZ - minZ,
      centerX: (minX + maxX) * 0.5,
      centerZ: (minZ + maxZ) * 0.5,
    },
    sectorCount: 4,
    svgPath: svgParts.join(' '),
    svgViewBox,
  };
}

export const TRACKS: Track[] = BLUEPRINTS.map(buildTrack);

export const TRACK_MAP: Record<TrackId, Track> = {
  sunburst: TRACKS[0],
  tangerine: TRACKS[1],
  alpine: TRACKS[2],
};

export function getTrack(id: TrackId): Track {
  return TRACK_MAP[id] ?? TRACKS[0];
}

export function findNearestSampleIndex(
  track: Track,
  x: number,
  z: number,
  hintIndex?: number
): number {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const window = 24;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    if (bestDistSq < 34 * 34) {
      return bestIdx;
    }
  }

  // Global fallback
  bestDistSq = Infinity;
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function isOnBoostPad(track: Track, sPos: number, signedOffset: number): boolean {
  for (const pad of track.boostPads) {
    if (sPos >= pad.sStart && sPos <= pad.sEnd) {
      if (Math.abs(signedOffset - pad.offset) <= pad.width * 0.5 + 1.1) {
        return true;
      }
    }
  }
  return false;
}
