/**
 * CircuitLoft — Dual-Mode 3D Wire Router & RIGOL BNC Coaxial Probe Cables
 *
 * Supports:
 * 1. Arched 3D DuPont / Jumper Wires: glossy PVC insulation in 10 standard colors,
 *    chamfered black DuPont connector boots & tinned tips plunging cleanly into breadboard holes.
 * 2. CRUMB Routed Solid-Core Wires: tidy horizontal routing slightly above board surface
 *    with rounded corner fillets, Right-Click corner placement, and draggable 3D corner handles!
 * 3. Strip X-Ray emissive glow on all wires belonging to the hovered electrical net.
 * 4. RIGOL DS1054Z BNC Coaxial Probe Cables with CH1-CH4 color collars curving from
 *    physical 3D BNC jacks to any breadboard hole or the front 1 kHz CAL lug!
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getBreadboardConfig, getHoleWorldPosition } from '../core/breadboardGeometry';
import type { RigolChannelId } from '../core/contracts';
import {
  WIRE_COLOR_HEX,
  parseComponentPinEndpoint,
  type AcSourceState,
  type BenchModule,
  type JumperWire,
  type LeadConnectTarget,
  type MultimeterState,
  type PsuState,
  type RigolState,
  type WireColorId,
  type WireDraftState,
  type WireEndpoint,
  type WireStyle,
  type WireWaypoint,
} from '../core/types';
import { useStudioStore } from '../store/useStudioStore';
import { checkWireEndpointCollision } from '../core/workbenchCollision';
import type { AudioFoley } from './AudioFoley';
import type { BenchLeadAnchorPoint, BenchLeadAnchors } from './BenchInstrumentsController';
import {
  appendFlatWireSegments,
  clipSegmentToRectXZ,
  measureSceneWireClearances,
  resolveCableAndWireCollisions,
  routeFlatBreadboardWire,
  type Aabb3,
  type ClearanceCurveSample,
  type FlatSeg2D,
  type ObstacleCollisionRecord,
  type Point3,
  type SceneCableCurveInput,
  type SceneClearanceReport,
} from './wireCollisionSolver';

const PIN_PLUNGE_DEPTH = 0.0035;
const DUPONT_BOOT_HEIGHT = 0.0112;
// Phase 21 Authentic sleek DuPont 2.54 mm connector boot (1.88 mm square, r = 0.94 mm) -> clean visible daylight beside ESP32 A/J, 5161AS & modules!
const DUPONT_BOOT_WIDTH = 0.00188;
const DUPONT_BOOT_RADIUS = DUPONT_BOOT_WIDTH * 0.5; // 0.94 mm physical DuPont boot half-width
const ARCHED_WIRE_RADIUS = 0.00056;
// Phase 20 Bold 20/22 AWG solid-core hookup wire: unmistakable 1.08 mm OD vivid PVC jacket resting 1.68 mm flush above breadboard plastic
const ROUTED_WIRE_RADIUS = 0.00054;
const RIGOL_COAX_RADIUS = 0.00112;
const BENCH_LEAD_RADIUS = 0.00102;
const ARCHED_TUBULAR_SEGS = 32;
const ARCHED_RADIAL_SEGS = 8;
const CABLE_TUBULAR_SEGS = 48;
const CABLE_RADIAL_SEGS = 8;
const ROUTED_CLEARANCE_Y = 0.00168;
const ROUTED_FILLET_MAX = 0.00095;
const ROUTED_PIN_STRIP_Y = 0.00052;
const ROUTED_RADIAL_SEGMENTS = 6;
const WIRE_PICK_TOLERANCE_M = 0.00115;

const RIGOL_CH_HEX: Record<RigolChannelId, number> = {
  1: 0xfacc15, // Yellow
  2: 0x22d3ee, // Cyan
  3: 0xe879f9, // Magenta
  4: 0x3b82f6, // Blue
};

export interface RigolProbeAnchors {
  getBncWorldPosition: (ch: RigolChannelId) => THREE.Vector3 | null;
  getBncForwardDir: () => THREE.Vector3;
  getCalLugWorldPosition: () => THREE.Vector3 | null;
}

interface ManagedWire {
  id: string;
  root: THREE.Group;
  tubeMesh: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  signature: string;
  style: WireStyle;
  color: WireColorId;
  seatAnim: number;
  baseHex: number;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  startEp: WireEndpoint;
  endEp: WireEndpoint;
  startCompId?: string;
  endCompId?: string;
  customArchHeight?: number;
  polyline: THREE.Vector3[];
  rawRoutedPts?: Point3[];
  initialCurvePts?: Point3[];
  solvedCurvePts?: Point3[];
  worldBox: THREE.Box3;
}

interface ManagedRigolProbe {
  id: string;
  ch: RigolChannelId;
  kind: 'hole' | 'cal-lug';
  cableMesh: THREE.Mesh;
  initialPts: Point3[];
  solvedPts: Point3[];
  radius: number;
  tubularSegments: number;
  radialSegments: number;
  minY: number;
  probeObstacles: Aabb3[];
}

interface ManagedBenchLead {
  id: string;
  kind: 'psu-lead' | 'ac-lead' | 'dmm-lead';
  cableMesh: THREE.Mesh;
  initialPts: Point3[];
  solvedPts: Point3[];
  radius: number;
  tubularSegments: number;
  radialSegments: number;
  minY: number;
  probeObstacles: Aabb3[];
}

/**
 * Two-tier exact physical collision envelope for a vertical precision needle probe:
 * - Lower tier (+1.5 mm .. +17.5 mm, r = 1.60 mm): covers needle shaft, ferrule & tapered lower cone
 *   without falsely colliding with an adjacent hole's DuPont boot 2.54 mm away!
 * - Upper tier (+17.5 mm .. +41.5 mm, r = 3.10 mm): covers full ergonomic insulated barrel & collar band
 *   with crisp visual daylight so NO jumper wire or lead ever slices through the probe cone/barrel!
 */
function buildProbeHandleObstacles(idPrefix: string, holePos: THREE.Vector3): Aabb3[] {
  const rLower = 0.00155;
  const rUpper = 0.0024;
  return [
    {
      id: `${idPrefix}_lower`,
      kind: 'probe',
      minX: holePos.x - rLower,
      maxX: holePos.x + rLower,
      minY: holePos.y + 0.0015,
      maxY: holePos.y + 0.0175,
      minZ: holePos.z - rLower,
      maxZ: holePos.z + rLower,
    },
    {
      id: `${idPrefix}_upper`,
      kind: 'probe',
      minX: holePos.x - rUpper,
      maxX: holePos.x + rUpper,
      minY: holePos.y + 0.0175,
      maxY: holePos.y + 0.0375,
      minZ: holePos.z - rUpper,
      maxZ: holePos.z + rUpper,
    },
  ];
}

function computeObstacleSignature(obstacles: readonly Aabb3[]): string {
  if (obstacles.length === 0) return '';
  const parts: string[] = new Array(obstacles.length);
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    parts[i] = `${o.id ?? i}:${Math.round(o.minX * 1000)},${Math.round(o.minY * 1000)},${Math.round(o.minZ * 1000)},${Math.round(o.maxX * 1000)},${Math.round(o.maxY * 1000)},${Math.round(o.maxZ * 1000)}`;
  }
  return parts.join('|');
}

function sampleCurveToPoints3(curve: THREE.Curve<THREE.Vector3>, divisions: number): Point3[] {
  const vecs = curve.getPoints(divisions);
  const out: Point3[] = new Array(vecs.length);
  for (let i = 0; i < vecs.length; i++) {
    out[i] = { x: vecs[i].x, y: vecs[i].y, z: vecs[i].z };
  }
  return out;
}

function buildTubeFromSolvedPoints(
  points: readonly Point3[],
  radius: number,
  tubularSegments: number,
  radialSegments: number
): { geometry: THREE.BufferGeometry; sampledPts: Point3[] } {
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  // Centripetal Catmull-Rom guarantees zero cusps, zero self-intersections, and silk-smooth oscilloscope coax drapes!
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal');
  return {
    geometry: new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false),
    sampledPts: sampleCurveToPoints3(curve, Math.min(tubularSegments, 30)),
  };
}

/** Build a smooth, zero-kink gravity-draped cable curve from a horizontal instrument jack to a vertical probe top */
function buildSmoothInstrumentCableCurve(
  cableStart: THREE.Vector3,
  jackForward: THREE.Vector3,
  probeTop: THREE.Vector3,
  isCoax: boolean
): THREE.CatmullRomCurve3 {
  const fwd = jackForward.clone().normalize();
  const dx = cableStart.x - probeTop.x;
  const dz = cableStart.z - probeTop.z;
  const horizDist = Math.hypot(dx, dz);
  const towardJackX = horizDist > 1e-4 ? dx / horizDist : 0;
  const towardJackZ = horizDist > 1e-4 ? dz / horizDist : -1;

  // Exit straight along jack strain-relief boot before gently sweeping toward the breadboard
  const outDist = Math.min(isCoax ? 0.048 : 0.042, Math.max(0.022, horizDist * 0.2));
  const c1 = cableStart
    .clone()
    .addScaledVector(fwd, outDist)
    .add(new THREE.Vector3(0, -0.003, 0));

  // Smooth elevated catenary mid-arch (no downward plunge/S-kink behind probe handles!)
  const mid = new THREE.Vector3().addVectors(c1, probeTop).multiplyScalar(0.5);
  mid.y = Math.max(
    0.036,
    Math.max(cableStart.y, probeTop.y) * 0.86 + (isCoax ? 0.012 : 0.008)
  );

  // Rise smoothly straight up out of the vertical probe tail boot and curve cleanly TOWARD the instrument jack!
  const pullBack = Math.min(isCoax ? 0.030 : 0.026, Math.max(0.014, horizDist * 0.16));
  const c2 = new THREE.Vector3(
    probeTop.x + towardJackX * pullBack,
    probeTop.y + (isCoax ? 0.028 : 0.024),
    probeTop.z + towardJackZ * pullBack
  );

  // Gentle vertical neck guide 10 mm straight above the vertical tail boot ensures zero kink at probe entry
  const neck = new THREE.Vector3(
    probeTop.x + towardJackX * 0.003,
    probeTop.y + 0.011,
    probeTop.z + towardJackZ * 0.003
  );

  return new THREE.CatmullRomCurve3([cableStart, c1, mid, c2, neck, probeTop], false, 'centripetal');
}

interface HandleRecord {
  wireId: string;
  index: number;
  mesh: THREE.Mesh;
}

/**
 * Build smooth 3D arched DuPont wire curve rising cleanly out of Boot A, bowing gracefully to the side
 * of crossed 7-segment display faces / tall capacitors / sensors / ICs, and arching cleanly into Boot B.
 */
export function buildArchedWireCurve(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  customArchHeight?: number,
  obstacles: readonly Aabb3[] = []
): THREE.Curve<THREE.Vector3> {
  const bootTop1 = new THREE.Vector3(p1.x, p1.y + DUPONT_BOOT_HEIGHT - 0.0004, p1.z);
  const bootTop2 = new THREE.Vector3(p2.x, p2.y + DUPONT_BOOT_HEIGHT - 0.0004, p2.z);

  const horizDist = Math.hypot(p2.x - p1.x, p2.z - p1.z);
  // Smoothly boost arch clearance on medium/long spans (>30 mm) so jumper wires arch gracefully
  // OVER tall breadboard modules (ESP32, HC-SR04 transducers, OLED screens) instead of clipping!
  const longSpanBoost = THREE.MathUtils.clamp((horizDist - 0.03) * 0.24, 0, 0.018);
  const archH =
    customArchHeight ??
    THREE.MathUtils.clamp(0.014 + horizDist * 0.34 + longSpanBoost, 0.016, 0.068);

  let topY = Math.max(bootTop1.y, bootTop2.y) + archH;

  // Phase 19/21/29 Smart High-Clearance Initial Arch Apex + Lateral Side-Bow Deflection:
  // Inspect every solid obstacle intersecting the straight-line XZ corridor between p1 and p2
  // (plus any adjacent/owning tall module or 5161AS display within 5.5 mm) so the jumper exits
  // vertically straight UP out of the DuPont boot collar, bows cleanly to the open side of crossed
  // 7-segment display faces / tall capacitors / sensors / ICs, and clears `maxObstacleY + 14..18 mm`!
  let startRecessed = false;
  let endRecessed = false;
  let startPushX = 0;
  let startPushZ = 0;
  let endPushX = 0;
  let endPushZ = 0;
  const crossedTallObs: Aabb3[] = [];
  if (obstacles.length > 0 && horizDist > 0.001) {
    const pad = ARCHED_WIRE_RADIUS + 0.0032;
    const collarT = Math.min(0.22, 0.0015 / Math.max(horizDist, 0.002));
    let maxCorridorY = 0;
    const accumulateWallPush = (
      pt: THREE.Vector3,
      ob: Aabb3
    ): [number, number] => {
      if (ob.kind !== 'component' || ob.maxY <= bootTop1.y - 0.001) return [0, 0];
      const cx = Math.max(ob.minX, Math.min(pt.x, ob.maxX));
      const cz = Math.max(ob.minZ, Math.min(pt.z, ob.maxZ));
      const vx = pt.x - cx;
      const vz = pt.z - cz;
      const d = Math.hypot(vx, vz);
      const wantClear = ARCHED_WIRE_RADIUS + 0.0026;
      if (d > 1e-5 && d < wantClear) {
        const push = (wantClear - d) * 1.15;
        return [(vx / d) * push, (vz / d) * push];
      }
      return [0, 0];
    };
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (ob.kind === 'probe' || ob.kind === 'instrument' || ob.maxY > 0.115) continue;
      const proxPad = ob.maxY >= 0.016 ? 0.0055 : 0.004;
      const tallThreshY = ob.maxY >= 0.016 ? 0.016 : bootTop1.y - 0.002;
      if (
        p1.x >= ob.minX - proxPad &&
        p1.x <= ob.maxX + proxPad &&
        p1.z >= ob.minZ - proxPad &&
        p1.z <= ob.maxZ + proxPad &&
        ob.maxY > tallThreshY
      ) {
        startRecessed = true;
        if (ob.maxY > maxCorridorY) maxCorridorY = ob.maxY;
        const [px, pz] = accumulateWallPush(p1, ob);
        startPushX += px;
        startPushZ += pz;
      }
      if (
        p2.x >= ob.minX - proxPad &&
        p2.x <= ob.maxX + proxPad &&
        p2.z >= ob.minZ - proxPad &&
        p2.z <= ob.maxZ + proxPad &&
        ob.maxY > (ob.maxY >= 0.016 ? 0.016 : bootTop2.y - 0.002)
      ) {
        endRecessed = true;
        if (ob.maxY > maxCorridorY) maxCorridorY = ob.maxY;
        const [px, pz] = accumulateWallPush(p2, ob);
        endPushX += px;
        endPushZ += pz;
      }
      const clipped = clipSegmentToRectXZ(
        p1.x,
        p1.z,
        p2.x,
        p2.z,
        ob.minX - pad,
        ob.minZ - pad,
        ob.maxX + pad,
        ob.maxZ + pad
      );
      if (!clipped) continue;
      const t0 = Math.max(clipped[0], collarT);
      const t1 = Math.min(clipped[1], 1 - collarT);
      if (t1 > t0 + 0.01) {
        if (ob.maxY > maxCorridorY) maxCorridorY = ob.maxY;
        if (t0 < 0.28 && ob.maxY > bootTop1.y - 0.003) startRecessed = true;
        if (t1 > 0.72 && ob.maxY > bootTop2.y - 0.003) endRecessed = true;
        if (ob.kind === 'component' && ob.maxY >= 0.0145 && t1 > t0 + 0.04) {
          const p1Inside =
            p1.x >= ob.minX - 0.001 && p1.x <= ob.maxX + 0.001 && p1.z >= ob.minZ - 0.001 && p1.z <= ob.maxZ + 0.001;
          const p2Inside =
            p2.x >= ob.minX - 0.001 && p2.x <= ob.maxX + 0.001 && p2.z >= ob.minZ - 0.001 && p2.z <= ob.maxZ + 0.001;
          if (!(p1Inside && p2Inside)) {
            crossedTallObs.push(ob);
          }
        }
      }
    }
    if (maxCorridorY > 0) {
      topY = Math.max(topY, maxCorridorY + (startRecessed || endRecessed ? 0.022 : 0.015));
    }
  }

  // Gentle rearward (-Z) bow when a long jumper spans rear/top breadboard rails so bus wires
  // clear ultrasonic barrels & display screens cleanly.
  const rearBowZ =
    horizDist > 0.03 && p1.z < -0.002 && p2.z < -0.002
      ? -THREE.MathUtils.clamp((horizDist - 0.03) * 0.18, 0, 0.016)
      : 0;

  // Control points pull straight UP out of the DuPont strain-relief collar before arching gracefully
  // (0.012 ultra-vertical pull beside tall modules/TO-220/5161AS guarantees zero bezel/face grazing!)
  const startPull = startRecessed ? 0.012 : 0.06;
  const endPull = endRecessed ? 0.988 : 0.94;
  let bowX = 0;
  let bowZ = startRecessed || endRecessed ? 0 : rearBowZ;

  // Phase 29 Lateral Side-Bow Deflection: when a jumper chord cuts directly across a 7-segment display face,
  // tall electrolytic capacitor, TO-220, sensor, or IC, gracefully bow the Bezier mid-arch laterally around its cleanest side!
  if (crossedTallObs.length > 0 && horizDist > 0.0045) {
    const ux = (p2.x - p1.x) / horizDist;
    const uz = (p2.z - p1.z) / horizDist;
    const perpX = -uz;
    const perpZ = ux;

    let minLat = Infinity;
    let maxLat = -Infinity;
    for (let i = 0; i < crossedTallObs.length; i++) {
      const ob = crossedTallObs[i];
      const cornersX = [ob.minX, ob.maxX];
      const cornersZ = [ob.minZ, ob.maxZ];
      for (let xi = 0; xi < 2; xi++) {
        for (let zi = 0; zi < 2; zi++) {
          const lat = (cornersX[xi] - p1.x) * perpX + (cornersZ[zi] - p1.z) * perpZ;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }

    const maxBow = THREE.MathUtils.clamp(horizDist * 0.72, 0.012, 0.034);
    const candBows = [
      0,
      THREE.MathUtils.clamp((maxLat + 0.0038) / 0.75, 0.006, maxBow),
      -THREE.MathUtils.clamp((-minLat + 0.0038) / 0.75, 0.006, maxBow),
    ];

    const scoreBow = (bMag: number): { hits: number; score: number } => {
      const bx = perpX * bMag;
      const bz = perpZ * bMag + (bMag === 0 ? bowZ : 0);
      const c1x = THREE.MathUtils.lerp(bootTop1.x, bootTop2.x, startPull) + bx;
      const c1z = THREE.MathUtils.lerp(bootTop1.z, bootTop2.z, startPull) + bz;
      const c2x = THREE.MathUtils.lerp(bootTop1.x, bootTop2.x, endPull) + bx;
      const c2z = THREE.MathUtils.lerp(bootTop1.z, bootTop2.z, endPull) + bz;
      let hits = 0;
      for (let si = 1; si <= 7; si++) {
        const t = 0.14 + (si - 1) * 0.12;
        const omt = 1 - t;
        const w0 = omt * omt * omt;
        const w1 = 3 * omt * omt * t;
        const w2 = 3 * omt * t * t;
        const w3 = t * t * t;
        const sx = w0 * bootTop1.x + w1 * c1x + w2 * c2x + w3 * bootTop2.x;
        const sz = w0 * bootTop1.z + w1 * c1z + w2 * c2z + w3 * bootTop2.z;
        for (let oi = 0; oi < obstacles.length; oi++) {
          const ob = obstacles[oi];
          if (ob.kind !== 'component' || ob.maxY < 0.0145) continue;
          if (sx > ob.minX + 0.0005 && sx < ob.maxX - 0.0005 && sz > ob.minZ + 0.0005 && sz < ob.maxZ - 0.0005) {
            if (Math.hypot(sx - p1.x, sz - p1.z) > 0.004 && Math.hypot(sx - p2.x, sz - p2.z) > 0.004) {
              hits++;
              break;
            }
          }
        }
      }
      // Prefer 0 tall/display XZ crossings, then shortest natural side-bow, gently favoring rearward (-Z) bow on ties
      const score = hits * 100 + Math.abs(bMag) * 1000 + (bz > 0 ? 1.5 : 0);
      return { hits, score };
    };

    const baseEval = scoreBow(0);
    let bestBow = 0;
    let bestHits = baseEval.hits;
    let bestScore = baseEval.score;
    for (let ci = 1; ci < candBows.length; ci++) {
      const ev = scoreBow(candBows[ci]);
      if (ev.hits < bestHits || (ev.hits === bestHits && ev.hits < baseEval.hits && ev.score < bestScore)) {
        bestBow = candBows[ci];
        bestHits = ev.hits;
        bestScore = ev.score;
      }
    }
    if (bestBow !== 0) {
      bowX = perpX * bestBow;
      bowZ = perpZ * bestBow;
    }
  }

  const c1 = new THREE.Vector3(
    THREE.MathUtils.lerp(bootTop1.x, bootTop2.x, startPull) + bowX + THREE.MathUtils.clamp(startPushX, -0.0038, 0.0038),
    topY,
    THREE.MathUtils.lerp(bootTop1.z, bootTop2.z, startPull) + bowZ + THREE.MathUtils.clamp(startPushZ, -0.0038, 0.0038)
  );
  const c2 = new THREE.Vector3(
    THREE.MathUtils.lerp(bootTop1.x, bootTop2.x, endPull) + bowX + THREE.MathUtils.clamp(endPushX, -0.0038, 0.0038),
    topY,
    THREE.MathUtils.lerp(bootTop1.z, bootTop2.z, endPull) + bowZ + THREE.MathUtils.clamp(endPushZ, -0.0038, 0.0038)
  );

  return new THREE.CubicBezierCurve3(bootTop1, c1, c2, bootTop2);
}

/**
 * Convert an orthogonal + micro-hopped flat wire polyline into crisp Ben Eater 22 AWG geometry vertices:
 * - Applies a tight 3-step quadratic Bezier fillet (max 0.95 mm) ONLY at sharp bends (90° Manhattan corners
 *   & vertical plunge elbows, where dot < 0.45) while preserving every `+1.5 mm` arched micro-hop bridge
 *   at its exact full clearance height!
 */
function filletRoutedPolyline(rawPoints: readonly Point3[]): THREE.Vector3[] {
  if (rawPoints.length === 0) return [];
  const dedup: THREE.Vector3[] = [new THREE.Vector3(rawPoints[0].x, rawPoints[0].y, rawPoints[0].z)];
  for (let i = 1; i < rawPoints.length; i++) {
    const pt = new THREE.Vector3(rawPoints[i].x, rawPoints[i].y, rawPoints[i].z);
    if (pt.distanceTo(dedup[dedup.length - 1]) > 0.0001) {
      dedup.push(pt);
    }
  }
  if (dedup.length <= 2) return dedup;

  // Drop redundant strictly collinear interior vertices so straight channels stay 1 clean segment
  const clean: THREE.Vector3[] = [dedup[0]];
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  for (let i = 1; i < dedup.length - 1; i++) {
    tmpA.subVectors(dedup[i], clean[clean.length - 1]).normalize();
    tmpB.subVectors(dedup[i + 1], dedup[i]).normalize();
    if (tmpA.dot(tmpB) < 0.9994) {
      clean.push(dedup[i]);
    }
  }
  clean.push(dedup[dedup.length - 1]);
  if (clean.length <= 2) return clean;

  const sampled: THREE.Vector3[] = [clean[0].clone()];
  const vIn = new THREE.Vector3();
  const vOut = new THREE.Vector3();
  const pBefore = new THREE.Vector3();
  const pAfter = new THREE.Vector3();

  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1];
    const curr = clean[i];
    const next = clean[i + 1];

    vIn.subVectors(curr, prev);
    vOut.subVectors(next, curr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    if (lenIn < 1e-5 || lenOut < 1e-5) continue;

    const uInX = vIn.x / lenIn;
    const uInY = vIn.y / lenIn;
    const uInZ = vIn.z / lenIn;
    const uOutX = vOut.x / lenOut;
    const uOutY = vOut.y / lenOut;
    const uOutZ = vOut.z / lenOut;
    const cosAngle = uInX * uOutX + uInY * uOutY + uInZ * uOutZ;

    // Gentle slope transitions (micro-hop arches, angle < ~63°) keep their exact arch peak unflattened!
    if (cosAngle >= 0.45) {
      if (sampled[sampled.length - 1].distanceTo(curr) > 0.00004) {
        sampled.push(curr.clone());
      }
      continue;
    }

    const filletR = Math.min(ROUTED_FILLET_MAX, lenIn * 0.42, lenOut * 0.42);
    pBefore.set(curr.x - uInX * filletR, curr.y - uInY * filletR, curr.z - uInZ * filletR);
    pAfter.set(curr.x + uOutX * filletR, curr.y + uOutY * filletR, curr.z + uOutZ * filletR);

    if (sampled[sampled.length - 1].distanceTo(pBefore) > 0.00005) {
      sampled.push(pBefore.clone());
    }
    // 3-step quadratic Bezier corner arc: exact crisp 90° bend regardless of total wire length!
    for (let s = 1; s <= 3; s++) {
      const t = s / 3;
      const omt = 1 - t;
      const bx = omt * omt * pBefore.x + 2 * omt * t * curr.x + t * t * pAfter.x;
      const by = omt * omt * pBefore.y + 2 * omt * t * curr.y + t * t * pAfter.y;
      const bz = omt * omt * pBefore.z + 2 * omt * t * curr.z + t * t * pAfter.z;
      const pt = new THREE.Vector3(bx, by, bz);
      if (sampled[sampled.length - 1].distanceTo(pt) > 0.00004) {
        sampled.push(pt);
      }
    }
  }

  const last = clean[clean.length - 1];
  if (sampled[sampled.length - 1].distanceTo(last) > 0.00004) {
    sampled.push(last.clone());
  }
  return sampled;
}

/**
 * Route a Ben Eater 22 AWG flat solid-core breadboard wire via `routeFlatBreadboardWire`:
 * - Automatically finds an obstacle-free orthogonal Manhattan path around component AABBs when waypoints are empty
 * - Injects crisp `+1.5 mm` arched micro-hop bridges (`±2.2 mm` span) over every perpendicular crossing
 * - Applies crisp 0.95 mm 90° fillets on Manhattan corners while preserving full micro-hop clearance!
 */
function buildRoutedWirePolylineWithAutoHops(
  wireId: string,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  waypoints: WireWaypoint[],
  obstacles: readonly Aabb3[],
  existingFlatSegments: readonly FlatSeg2D[],
  includePlungeEnds = true,
  reservedTerminals?: ReadonlyArray<{ x: number; z: number }>
): { polyline: THREE.Vector3[]; rawPoints: Point3[] } {
  const routed = routeFlatBreadboardWire({
    wireId,
    start: { x: p1.x, y: p1.y, z: p1.z },
    end: { x: p2.x, y: p2.y, z: p2.z },
    manualWaypoints: waypoints.length > 0 ? waypoints : undefined,
    obstacles,
    existingFlatSegments,
    reservedTerminals,
    baseClearanceY: ROUTED_CLEARANCE_Y,
    pinStripTopY: ROUTED_PIN_STRIP_Y,
    wireRadius: ROUTED_WIRE_RADIUS,
    hopHeightM: 0.00175,
    hopHalfSpanM: 0.0022,
    lanePitchM: 0.00155,
    includePlungeEnds,
  });
  return {
    polyline: filletRoutedPolyline(routed.points),
    rawPoints: routed.points,
  };
}

/**
 * Ultra-fast, zero-twist Rotation-Minimizing Frame (Bishop frame) swept tube geometry for flat solid-core wires:
 * - 6 radial sides + compact rings strictly at bend vertices (~180 tris/wire vs ~1,150 for TubeGeometry!)
 * - Closed-form radial normals + crisp insulation end caps where the PVC jacket meets bare tinned copper pins!
 */
function buildCrispRoutedTubeGeometry(
  points: THREE.Vector3[],
  radius: number,
  radialSegments = ROUTED_RADIAL_SEGMENTS
): THREE.BufferGeometry {
  const n = points.length;
  if (n < 2) {
    return new THREE.BufferGeometry();
  }

  // Compute smoothed unit tangent per polyline vertex
  const tangents: THREE.Vector3[] = new Array(n);
  const segPrev = new THREE.Vector3();
  const segNext = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      tangents[i] = new THREE.Vector3().subVectors(points[1], points[0]).normalize();
    } else if (i === n - 1) {
      tangents[i] = new THREE.Vector3().subVectors(points[n - 1], points[n - 2]).normalize();
    } else {
      segPrev.subVectors(points[i], points[i - 1]).normalize();
      segNext.subVectors(points[i + 1], points[i]).normalize();
      const sum = new THREE.Vector3().addVectors(segPrev, segNext);
      tangents[i] = sum.lengthSq() > 1e-8 ? sum.normalize() : segNext.clone();
    }
  }

  // Propagate twist-free Bishop frame along tangents
  const normals: THREE.Vector3[] = new Array(n);
  const binormals: THREE.Vector3[] = new Array(n);
  const ref = Math.abs(tangents[0].x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  normals[0] = new THREE.Vector3().crossVectors(tangents[0], ref).normalize();
  binormals[0] = new THREE.Vector3().crossVectors(tangents[0], normals[0]).normalize();

  const stepQuat = new THREE.Quaternion();
  for (let i = 1; i < n; i++) {
    stepQuat.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const nextN = normals[i - 1].clone().applyQuaternion(stepQuat);
    // Re-orthogonalize against tangent to prevent numerical drift on multi-corner routes
    nextN.addScaledVector(tangents[i], -nextN.dot(tangents[i]));
    if (nextN.lengthSq() < 1e-8) {
      const alt = Math.abs(tangents[i].x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      nextN.crossVectors(tangents[i], alt);
    }
    nextN.normalize();
    normals[i] = nextN;
    binormals[i] = new THREE.Vector3().crossVectors(tangents[i], nextN).normalize();
  }

  const ringStride = radialSegments;
  // Tube rings + 2 flat insulation end-cap center vertices (start & end)
  const capStartCenterIdx = n * ringStride;
  const capEndCenterIdx = capStartCenterIdx + 1;
  const vertCount = n * ringStride + 2;
  const positions = new Float32Array(vertCount * 3);
  const vNormals = new Float32Array(vertCount * 3);

  const cosTable = new Float32Array(radialSegments);
  const sinTable = new Float32Array(radialSegments);
  for (let j = 0; j < radialSegments; j++) {
    const a = (j / radialSegments) * Math.PI * 2;
    cosTable[j] = Math.cos(a);
    sinTable[j] = Math.sin(a);
  }

  for (let i = 0; i < n; i++) {
    const p = points[i];
    const N = normals[i];
    const B = binormals[i];
    const base = i * ringStride;
    for (let j = 0; j < radialSegments; j++) {
      const c = cosTable[j];
      const s = sinTable[j];
      const nx = c * N.x + s * B.x;
      const ny = c * N.y + s * B.y;
      const nz = c * N.z + s * B.z;
      const idx = (base + j) * 3;
      positions[idx] = p.x + nx * radius;
      positions[idx + 1] = p.y + ny * radius;
      positions[idx + 2] = p.z + nz * radius;
      vNormals[idx] = nx;
      vNormals[idx + 1] = ny;
      vNormals[idx + 2] = nz;
    }
  }

  // Start & end insulation cap centers
  positions[capStartCenterIdx * 3] = points[0].x;
  positions[capStartCenterIdx * 3 + 1] = points[0].y;
  positions[capStartCenterIdx * 3 + 2] = points[0].z;
  vNormals[capStartCenterIdx * 3] = -tangents[0].x;
  vNormals[capStartCenterIdx * 3 + 1] = -tangents[0].y;
  vNormals[capStartCenterIdx * 3 + 2] = -tangents[0].z;

  positions[capEndCenterIdx * 3] = points[n - 1].x;
  positions[capEndCenterIdx * 3 + 1] = points[n - 1].y;
  positions[capEndCenterIdx * 3 + 2] = points[n - 1].z;
  vNormals[capEndCenterIdx * 3] = tangents[n - 1].x;
  vNormals[capEndCenterIdx * 3 + 1] = tangents[n - 1].y;
  vNormals[capEndCenterIdx * 3 + 2] = tangents[n - 1].z;

  const sideTris = (n - 1) * radialSegments * 2;
  const capTris = radialSegments * 2;
  const indices = new Uint16Array((sideTris + capTris) * 3);
  let ptr = 0;

  for (let i = 0; i < n - 1; i++) {
    const r0 = i * ringStride;
    const r1 = (i + 1) * ringStride;
    for (let j = 0; j < radialSegments; j++) {
      const jNext = (j + 1) % radialSegments;
      const a = r0 + j;
      const b = r1 + j;
      const c = r1 + jNext;
      const d = r0 + jNext;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
    }
  }

  // Start cap (faces -T[0]) & end cap (faces +T[n-1])
  const lastRing = (n - 1) * ringStride;
  for (let j = 0; j < radialSegments; j++) {
    const jNext = (j + 1) % radialSegments;
    indices[ptr++] = capStartCenterIdx;
    indices[ptr++] = jNext;
    indices[ptr++] = j;
    indices[ptr++] = capEndCenterIdx;
    indices[ptr++] = lastRing + j;
    indices[ptr++] = lastRing + jNext;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(vNormals, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export class WireRouter3D {
  readonly group = new THREE.Group();

  private readonly wiresGroup = new THREE.Group();
  private readonly routedBatchesGroup = new THREE.Group();
  private readonly handlesGroup = new THREE.Group();
  private readonly draftGroup = new THREE.Group();
  private readonly probesGroup = new THREE.Group();
  private readonly probePreviewGroup = new THREE.Group();
  private readonly benchLeadsGroup = new THREE.Group();
  private readonly benchLeadPreviewGroup = new THREE.Group();

  private readonly managed = new Map<string, ManagedWire>();
  private readonly wireRaycastTargets: THREE.Object3D[] = [];
  private readonly handles: HandleRecord[] = [];
  private readonly handleRaycastTargets: THREE.Object3D[] = [];
  private routedPinsInstanced: THREE.InstancedMesh | null = null;
  private routedPinsCapacity = 0;
  private routedBatchMeshes: THREE.Mesh[] = [];
  private archedBootsInstanced: THREE.InstancedMesh | null = null;
  private archedCollarsInstanced: THREE.InstancedMesh | null = null;
  private archedPinsInstanced: THREE.InstancedMesh | null = null;
  private archedHwCapacity = 0;
  private archedBootInstanceWireIds: string[] = [];
  private readonly pinMatrixScratch = new THREE.Matrix4();
  private readonly rayClosestSegPt = new THREE.Vector3();
  private readonly rayClosestRayPt = new THREE.Vector3();

  // Shared reusable geometries & materials (zero redundant allocations!)
  private readonly dupontBootGeo: THREE.BoxGeometry;
  private readonly dupontCollarGeo: THREE.CylinderGeometry;
  private readonly pinTipGeo: THREE.CylinderGeometry;
  private readonly handleGeo: THREE.SphereGeometry;

  private readonly wirePaletteMats = new Map<WireColorId, THREE.MeshStandardMaterial>();
  private readonly wirePowerShortMat: THREE.MeshStandardMaterial;
  private readonly wireXrayMat: THREE.MeshStandardMaterial;
  private readonly wireXrayShortMat: THREE.MeshStandardMaterial;
  private readonly wireSelectedMat: THREE.MeshStandardMaterial;

  private readonly dupontBootMat: THREE.MeshStandardMaterial;
  private readonly tinnedPinMat: THREE.MeshStandardMaterial;
  private readonly handleMat: THREE.MeshStandardMaterial;
  private readonly handleHoverMat: THREE.MeshStandardMaterial;
  private readonly coaxMat: THREE.MeshStandardMaterial;
  private readonly probeChromeMat: THREE.MeshStandardMaterial;
  private readonly probeBodyMat: THREE.MeshStandardMaterial;

  // Dragging, X-Ray & Live MNA Power-Short highlight state
  private highlightedWireIds = new Set<string>();
  private powerShortedWireIds = new Set<string>();
  private powerShortedLeadMats: THREE.MeshStandardMaterial[] = [];
  private highlightIsShort = false;
  private lastHighlightSig = '';
  private lastPowerShortSig = '';
  private selectedWireId: string | null = null;
  private hoveredHandle: { wireId: string; index: number } | null = null;
  private draggingHandle: { wireId: string; index: number; currentWp: WireWaypoint } | null = null;
  private pulseTime = 0;

  // Cached probe & bench-lead signatures to avoid unnecessary mesh rebuilds
  private lastProbeSignature = '';
  private lastBenchLeadsSig = '';
  private activeRigolProbes: ManagedRigolProbe[] = [];
  private activeBenchLeads: ManagedBenchLead[] = [];
  private globalCablesDirty = false;
  private lastGlobalObstacleSig = '';
  private obstacleProvider: (() => Aabb3[]) | null = null;
  private resolveComponentPinPos:
    | ((componentId: string, pinId: string) => [number, number, number] | null)
    | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly audio: AudioFoley
  ) {
    this.group.name = 'WireRouter3D';
    this.wiresGroup.name = 'PlacedWires';
    this.routedBatchesGroup.name = 'RoutedWireColorBatches';
    this.wiresGroup.add(this.routedBatchesGroup);
    this.handlesGroup.name = 'RoutedWireHandles';
    this.draftGroup.name = 'WireDraftPreview';
    this.probesGroup.name = 'RigolBncProbes';
    this.probePreviewGroup.name = 'RigolProbePreview';
    this.benchLeadsGroup.name = 'BenchInstrumentLeads';
    this.benchLeadPreviewGroup.name = 'BenchLeadPreview';
    this.group.add(
      this.wiresGroup,
      this.handlesGroup,
      this.draftGroup,
      this.probesGroup,
      this.probePreviewGroup,
      this.benchLeadsGroup,
      this.benchLeadPreviewGroup
    );

    // Shared DuPont boot & tinned tip geometries
    this.dupontBootGeo = new THREE.BoxGeometry(
      DUPONT_BOOT_WIDTH,
      DUPONT_BOOT_HEIGHT,
      DUPONT_BOOT_WIDTH
    );
    this.dupontBootGeo.translate(0, DUPONT_BOOT_HEIGHT * 0.5, 0);

    this.dupontCollarGeo = new THREE.CylinderGeometry(0.00084, 0.00092, 0.0018, 12);
    this.dupontCollarGeo.translate(0, DUPONT_BOOT_HEIGHT + 0.0008, 0);

    this.pinTipGeo = new THREE.CylinderGeometry(0.00032, 0.00028, PIN_PLUNGE_DEPTH + 0.0012, 8);
    this.pinTipGeo.translate(0, -(PIN_PLUNGE_DEPTH - 0.0012) * 0.5, 0);

    this.handleGeo = new THREE.SphereGeometry(0.00125, 14, 10);

    this.dupontBootMat = new THREE.MeshStandardMaterial({
      name: 'Mat_DuPont_Boot_ABS',
      color: 0x17191f,
      roughness: 0.48,
      metalness: 0.06,
    });
    this.wirePowerShortMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Wire_PowerShort',
      color: 0xef4444,
      emissive: new THREE.Color(0xff2036),
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.wirePowerShortMat.userData.sharedMaterial = true;
    this.wireXrayMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Wire_XRayHighlight',
      color: 0x38bdf8,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.wireXrayMat.userData.sharedMaterial = true;
    this.wireXrayShortMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Wire_XRayShort',
      color: 0xef4444,
      emissive: new THREE.Color(0xff2e43),
      emissiveIntensity: 0.72,
      roughness: 0.25,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.wireXrayShortMat.userData.sharedMaterial = true;
    this.wireSelectedMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Wire_Selected',
      color: 0x60a5fa,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.78,
      roughness: 0.25,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.wireSelectedMat.userData.sharedMaterial = true;
    this.tinnedPinMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Wire_TinnedPin',
      color: 0xe2e6ec,
      metalness: 0.94,
      roughness: 0.24,
    });
    this.handleMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.handleHoverMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.2,
    });
    this.coaxMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Coax_Cable',
      color: 0x1b1f27,
      roughness: 0.54,
      metalness: 0.08,
    });
    this.probeChromeMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Probe_Chrome',
      color: 0xe4e9f0,
      metalness: 0.96,
      roughness: 0.16,
    });
    this.probeBodyMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Probe_Barrel',
      color: 0x1e2430,
      roughness: 0.4,
      metalness: 0.12,
    });

    scene.add(this.group);
  }

  /** Return 1 of 10 shared palette MeshStandardMaterials across all non-highlighted wires */
  private getWirePaletteMaterial(color: WireColorId): THREE.MeshStandardMaterial {
    let mat = this.wirePaletteMats.get(color);
    if (!mat) {
      const hexStr = WIRE_COLOR_HEX[color] ?? '#dc2626';
      mat = new THREE.MeshStandardMaterial({
        name: `Mat_Wire_Palette_${color}`,
        color: new THREE.Color(hexStr).getHex(),
        roughness: 0.25,
        metalness: 0.05,
      });
      mat.userData.sharedMaterial = true;
      this.wirePaletteMats.set(color, mat);
    }
    return mat;
  }

  /** Plug in ComponentRig's direct socket/pin resolver so wires & probes terminate on bench IoT modules */
  setComponentPinResolver(
    resolver: ((componentId: string, pinId: string) => [number, number, number] | null) | null
  ): void {
    this.resolveComponentPinPos = resolver;
  }

  /** Plug in scene 3D AABB obstacle provider (components + breadboards + RIGOL + bench instruments + scene objects) for zero-intersection routing! */
  setObstacleProvider(provider: (() => Aabb3[]) | null): void {
    this.obstacleProvider = provider;
    this.globalCablesDirty = true;
  }

  private getRoutedWireObstacles(): Aabb3[] {
    const out: Aabb3[] = [...(this.obstacleProvider?.() ?? [])];
    for (const p of this.activeRigolProbes) {
      for (const ob of p.probeObstacles) out.push(ob);
    }
    for (const l of this.activeBenchLeads) {
      for (const ob of l.probeObstacles) out.push(ob);
    }
    return out;
  }

  /**
   * Fast O(N_wires) conservative XZ bounding-box overlap test against ALL managed jumper wires,
   * RIGOL probes, and bench leads. Used to skip expensive global cable collision re-solves &
   * TubeGeometry reallocations when a moved scene object sits completely clear of every wire/cable!
   */
  doesAnyBoxOverlapWiresOrCables(boxes: readonly Aabb3[], marginM = 0.012): boolean {
    if (boxes.length === 0) return false;

    const overlapsXz = (
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number
    ): boolean => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (
          b.maxX + marginM >= minX &&
          b.minX - marginM <= maxX &&
          b.maxZ + marginM >= minZ &&
          b.minZ - marginM <= maxZ
        ) {
          return true;
        }
      }
      return false;
    };

    for (const entry of this.managed.values()) {
      if (entry.worldBox.isEmpty()) continue;
      if (
        overlapsXz(
          entry.worldBox.min.x,
          entry.worldBox.max.x,
          entry.worldBox.min.z,
          entry.worldBox.max.z
        )
      ) {
        return true;
      }
    }

    const overlapsPointSets = (a: readonly Point3[], b: readonly Point3[]): boolean => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < a.length; i++) {
        const p = a[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      for (let i = 0; i < b.length; i++) {
        const p = b[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      return Number.isFinite(minX) && overlapsXz(minX, maxX, minZ, maxZ);
    };

    for (const probe of this.activeRigolProbes) {
      if (overlapsPointSets(probe.initialPts, probe.solvedPts)) return true;
    }
    for (const lead of this.activeBenchLeads) {
      if (overlapsPointSets(lead.initialPts, lead.solvedPts)) return true;
    }

    return false;
  }

  /**
   * Force-invalidate and immediately re-route BOTH flat `'routed'` wires AND `'arched'` jumpers/cables
   * whenever ANY component, breadboard, instrument, or scene object is added, moved, or rotated!
   */
  invalidateFlatRoutesAndCables(
    wires?: JumperWire[],
    modules?: BenchModule[]
  ): void {
    this.lastGlobalObstacleSig = '';
    this.globalCablesDirty = true;
    for (const entry of this.managed.values()) {
      if (entry.style === 'routed') {
        entry.signature = '';
      }
    }
    const state = useStudioStore.getState();
    this.syncWiresFromStore(wires ?? state.wires, modules ?? state.modules, false);
    this.resolveGlobalCableCollisions(true);
  }

  private collectPlacedFlatWireSegments(excludeWireId?: string): FlatSeg2D[] {
    const out: FlatSeg2D[] = [];
    for (const entry of this.managed.values()) {
      if (entry.style !== 'routed' || entry.id === excludeWireId) continue;
      const pts = entry.rawRoutedPts ?? entry.polyline;
      if (pts.length >= 2) {
        appendFlatWireSegments(pts, ROUTED_WIRE_RADIUS, out);
      }
    }
    return out;
  }

  private resolveEndpointWorldPos(
    ep: WireEndpoint | null | undefined,
    modById: Map<string, BenchModule>
  ): [number, number, number] | null {
    if (!ep) return null;
    const compPin = parseComponentPinEndpoint(ep);
    if (compPin) {
      return this.resolveComponentPinPos?.(compPin.componentId, compPin.pinId) ?? null;
    }
    const mod = modById.get(ep.boardId);
    return mod ? getHoleWorldPosition(mod, ep.holeId) : null;
  }

  getWireRaycastTargets(): THREE.Object3D[] {
    return this.wireRaycastTargets;
  }

  /**
   * High-speed Box3-broadphase wire picker for dense 5-board clocks (~200+ flat 22 AWG wires):
   * 1. Skips ~98% of wires in O(1) via expanded AABB rejection
   * 2. Prefers exact 3D mesh intersection first
   * 3. Falls back to tight 1.15 mm (< half 2.54 mm pitch) ray-to-polyline snapping so thin
   *    0.88 mm flat wires are effortless to select & cut even from wide overhead camera views!
   */
  raycastWireId(raycaster: THREE.Raycaster): string | null {
    if (this.managed.size === 0) return null;

    const ray = raycaster.ray;
    const hitEntries: ManagedWire[] = [];
    const meshCandidates: THREE.Object3D[] = [];
    let hasArchedCandidate = false;

    for (const entry of this.managed.values()) {
      if (!ray.intersectsBox(entry.worldBox)) continue;
      hitEntries.push(entry);
      meshCandidates.push(entry.tubeMesh);
      if (entry.style === 'arched') {
        hasArchedCandidate = true;
      }
    }

    if (hitEntries.length === 0) return null;

    if (
      hasArchedCandidate &&
      this.archedBootsInstanced &&
      this.archedBootsInstanced.visible &&
      this.archedBootsInstanced.count > 0
    ) {
      meshCandidates.push(this.archedBootsInstanced);
    }

    const exactHits = raycaster.intersectObjects(meshCandidates, false);
    if (exactHits.length > 0) {
      const hit = exactHits[0];
      if (hit.object === this.archedBootsInstanced && hit.instanceId !== undefined) {
        const bootWireId = this.archedBootInstanceWireIds[hit.instanceId];
        if (bootWireId) return bootWireId;
      }
      const id = hit.object.userData.entityId as string | undefined;
      if (id) return id;
    }

    // Tight proximity fallback strictly for thin routed 22 AWG solid-core wires
    let bestId: string | null = null;
    let bestDistSq = WIRE_PICK_TOLERANCE_M * WIRE_PICK_TOLERANCE_M;
    for (const entry of hitEntries) {
      if (entry.style !== 'routed' || entry.polyline.length < 2) continue;
      const pts = entry.polyline;
      for (let i = 0; i < pts.length - 1; i++) {
        const dSq = ray.distanceSqToSegment(
          pts[i],
          pts[i + 1],
          this.rayClosestRayPt,
          this.rayClosestSegPt
        );
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestId = entry.id;
        }
      }
    }
    return bestId;
  }

  getHandleRaycastTargets(): THREE.Object3D[] {
    return this.handleRaycastTargets;
  }

  getWireWorldCenter(wireId: string): THREE.Vector3 | null {
    const entry = this.managed.get(wireId);
    if (!entry) return null;
    return entry.worldBox.getCenter(new THREE.Vector3());
  }

  /** Sync all placed jumper wires against Zustand store state */
  syncWiresFromStore(
    wires: JumperWire[],
    modules: BenchModule[],
    playPlugSound = true
  ): void {
    const modById = new Map(modules.map((m) => [m.id, m]));
    const incomingIds = new Set(wires.map((w) => w.id));

    let removedAny = false;
    let topologyChanged = false;
    for (const [id, entry] of this.managed.entries()) {
      if (!incomingIds.has(id)) {
        this.wiresGroup.remove(entry.root);
        this.disposeManagedWire(entry);
        this.managed.delete(id);
        removedAny = true;
        topologyChanged = true;
        if (entry.style === 'arched') {
          this.globalCablesDirty = true;
        }
      }
    }
    if (removedAny && playPlugSound) {
      this.audio.playUnplug();
    }

    const compObstacles = this.getRoutedWireObstacles();
    const flatObsSig = computeObstacleSignature(compObstacles);
    const refreshCrossingsAfterDelete = removedAny && wires.length <= 64;
    const accumulatedFlatSegments: FlatSeg2D[] = [];

    // Pre-collect all routed wire terminal holes so passing flat buses hop cleanly over occupied holes!
    const reservedTerminals: Array<{ x: number; z: number }> = [];
    const resolvedEnds = new Map<string, { p1: [number, number, number]; p2: [number, number, number] }>();
    for (const wire of wires) {
      const p1Arr = this.resolveEndpointWorldPos(wire.start, modById);
      const p2Arr = this.resolveEndpointWorldPos(wire.end, modById);
      if (!p1Arr || !p2Arr) continue;
      resolvedEnds.set(wire.id, { p1: p1Arr, p2: p2Arr });
      if (wire.style === 'routed') {
        reservedTerminals.push({ x: p1Arr[0], z: p1Arr[2] }, { x: p2Arr[0], z: p2Arr[2] });
      }
    }

    // Phase 21 Clean Deterministic Bus Ordering for Flat Routed Wires:
    // 1. Cached unchanged flat wires keep their existing segments first (incremental stability).
    // 2. Manual-waypoint flat wires next.
    // 3. Auto-routed short local taps (<= 15.5 mm) before longer multi-wire buses.
    // 4. Multi-wire parallel buses grouped by (srcZBand, dstZBand) and sorted monotonically
    //    (innermost/shortest span first, then leftX/leftZ) so adjacent bus wires fan out cleanly
    //    SIDE-BY-SIDE at 1.55 mm pitch without twisting!
    const wireSigMap = new Map<string, string>();
    const isCachedMap = new Map<string, boolean>();
    for (const wire of wires) {
      const ends = resolvedEnds.get(wire.id);
      if (!ends) continue;
      const obsKey = wire.style === 'routed' ? `|obs:${flatObsSig}` : '';
      const sig = `${ends.p1.join(',')}|${ends.p2.join(',')}|${wire.style}|${wire.color}|${wire.waypoints
        .map((w) => `${w.x.toFixed(5)},${w.z.toFixed(5)},${w.yOffset ?? 0}`)
        .join(';')}${obsKey}`;
      wireSigMap.set(wire.id, sig);
      const existing = this.managed.get(wire.id);
      isCachedMap.set(
        wire.id,
        Boolean(
          existing &&
            existing.signature === sig &&
            !(refreshCrossingsAfterDelete && wire.style === 'routed')
        )
      );
    }

    const orderedWires = [...wires].sort((wa, wb) => {
      const aRouted = wa.style === 'routed';
      const bRouted = wb.style === 'routed';
      if (!aRouted && !bRouted) return 0;
      if (aRouted !== bRouted) return aRouted ? -1 : 1;

      const aCached = isCachedMap.get(wa.id) ? 0 : 1;
      const bCached = isCachedMap.get(wb.id) ? 0 : 1;
      if (aCached !== bCached) return aCached - bCached;

      const aManual = wa.waypoints.length > 0 ? 0 : 1;
      const bManual = wb.waypoints.length > 0 ? 0 : 1;
      if (aManual !== bManual) return aManual - bManual;

      const ea = resolvedEnds.get(wa.id);
      const eb = resolvedEnds.get(wb.id);
      if (!ea || !eb) return 0;

      // Normalize left-to-right endpoints for deterministic non-twisting bus fanning
      const aLeftFirst = ea.p1[0] < ea.p2[0] || (Math.abs(ea.p1[0] - ea.p2[0]) < 1e-4 && ea.p1[2] <= ea.p2[2]);
      const a0 = aLeftFirst ? ea.p1 : ea.p2;
      const a1 = aLeftFirst ? ea.p2 : ea.p1;
      const bLeftFirst = eb.p1[0] < eb.p2[0] || (Math.abs(eb.p1[0] - eb.p2[0]) < 1e-4 && eb.p1[2] <= eb.p2[2]);
      const b0 = bLeftFirst ? eb.p1 : eb.p2;
      const b1 = bLeftFirst ? eb.p2 : eb.p1;

      const distA = Math.hypot(a1[0] - a0[0], a1[2] - a0[2]);
      const distB = Math.hypot(b1[0] - b0[0], b1[2] - b0[2]);
      const aShort = distA <= 0.0155 ? 0 : 1;
      const bShort = distB <= 0.0155 ? 0 : 1;
      if (aShort !== bShort) return aShort - bShort;

      if (aShort === 0) {
        if (Math.abs(a0[0] - b0[0]) > 1e-4) return a0[0] - b0[0];
        if (Math.abs(a0[2] - b0[2]) > 1e-4) return a0[2] - b0[2];
        return distA - distB;
      }

      // Group multi-wire parallel buses by coarse (srcBandZ, dstBandZ) then inner-to-outer span
      const aSrcBand = Math.round(a0[2] / 0.008);
      const bSrcBand = Math.round(b0[2] / 0.008);
      if (aSrcBand !== bSrcBand) return aSrcBand - bSrcBand;
      const aDstBand = Math.round(a1[2] / 0.008);
      const bDstBand = Math.round(b1[2] / 0.008);
      if (aDstBand !== bDstBand) return aDstBand - bDstBand;
      if (Math.abs(distA - distB) > 0.0005) return distA - distB;
      if (Math.abs(a0[0] - b0[0]) > 1e-4) return a0[0] - b0[0];
      return a0[2] - b0[2];
    });

    let addedAny = false;
    for (const wire of orderedWires) {
      const ends = resolvedEnds.get(wire.id);
      if (!ends) continue;
      const p1Arr = ends.p1;
      const p2Arr = ends.p2;
      const sig = wireSigMap.get(wire.id)!;

      const existing = this.managed.get(wire.id);
      if (isCachedMap.get(wire.id) && existing) {
        if (existing.style === 'routed') {
          const pts = existing.rawRoutedPts ?? existing.polyline;
          if (pts.length >= 2) {
            appendFlatWireSegments(pts, ROUTED_WIRE_RADIUS, accumulatedFlatSegments);
          }
        }
        continue;
      }

      if (existing) {
        if (existing.style === 'arched') {
          this.globalCablesDirty = true;
        }
        this.wiresGroup.remove(existing.root);
        this.disposeManagedWire(existing);
        this.managed.delete(wire.id);
      } else {
        addedAny = true;
      }
      topologyChanged = true;
      if (wire.style === 'arched') {
        this.globalCablesDirty = true;
      }

      const built = this.buildWireMesh(
        wire,
        new THREE.Vector3(...p1Arr),
        new THREE.Vector3(...p2Arr),
        sig,
        playPlugSound && !existing,
        compObstacles,
        accumulatedFlatSegments,
        reservedTerminals
      );
      this.managed.set(wire.id, built);
      this.wiresGroup.add(built.root);
      built.root.updateMatrixWorld(true);
      if (built.style === 'routed') {
        const pts = built.rawRoutedPts ?? built.polyline;
        if (pts.length >= 2) {
          appendFlatWireSegments(pts, ROUTED_WIRE_RADIUS, accumulatedFlatSegments);
        }
      }
    }

    if (addedAny && playPlugSound) {
      this.audio.playWirePlug();
    }

    if (topologyChanged) {
      this.rebuildRoutedPinInstances();
      this.rebuildRoutedColorBatches();
      this.rebuildArchedHardwareInstances();
      this.rebuildWireRaycastList();
    }
    this.rebuildSelectedHandles();
    this.refreshWireHighlights();
  }

  private buildWireMesh(
    wire: JumperWire,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    signature: string,
    animateSeat: boolean,
    compObstacles: readonly Aabb3[],
    existingFlatSegments: readonly FlatSeg2D[],
    reservedTerminals: ReadonlyArray<{ x: number; z: number }>
  ): ManagedWire {
    const root = new THREE.Group();
    root.name = `JumperWire_${wire.id}`;
    root.userData = { entityKind: 'wire', entityId: wire.id };

    const hexStr = WIRE_COLOR_HEX[wire.color] ?? '#dc2626';
    const baseHex = new THREE.Color(hexStr).getHex();
    const baseMat = this.getWirePaletteMaterial(wire.color);

    let tubeGeo: THREE.BufferGeometry;
    let polyline: THREE.Vector3[] = [];
    let rawRoutedPts: Point3[] | undefined;
    let initialCurvePts: Point3[] | undefined;

    if (wire.style === 'arched') {
      const curve = buildArchedWireCurve(p1, p2, wire.archHeightM, compObstacles);
      // 18 evenly-spaced interior samples (20 total incl. pinned boots) for kink-free PBD arches!
      initialCurvePts = sampleCurveToPoints3(curve, 19);
      tubeGeo = new THREE.TubeGeometry(
        curve,
        ARCHED_TUBULAR_SEGS,
        ARCHED_WIRE_RADIUS,
        ARCHED_RADIAL_SEGS,
        false
      );
      // DuPont black ABS boots, strain collars & tinned tips are batched into 3 shared InstancedMeshes!
    } else {
      // Ben Eater precision 22 AWG solid-core flat breadboard wire:
      // Smart obstacle-avoiding Manhattan routing + automatic +1.5 mm arched micro-hop bridges over crossings!
      const routed = buildRoutedWirePolylineWithAutoHops(
        wire.id,
        p1,
        p2,
        wire.waypoints,
        compObstacles,
        existingFlatSegments,
        true,
        reservedTerminals
      );
      polyline = routed.polyline;
      rawRoutedPts = routed.rawPoints;
      tubeGeo = buildCrispRoutedTubeGeometry(polyline, ROUTED_WIRE_RADIUS, ROUTED_RADIAL_SEGMENTS);
    }

    const tubeMesh = new THREE.Mesh(tubeGeo, baseMat);
    // Flush flat 'routed' wires rest 1.68 mm on the board — skip shadow casting to save 40-100+ shadow draw calls!
    tubeMesh.castShadow = wire.style === 'arched';
    tubeMesh.receiveShadow = true;
    tubeMesh.userData = { entityKind: 'wire', entityId: wire.id };
    root.add(tubeMesh);

    if (animateSeat) {
      root.position.y = 0.0055;
    }

    const worldBox = new THREE.Box3();
    if (tubeGeo.boundingBox) {
      worldBox.copy(tubeGeo.boundingBox);
    } else {
      worldBox.setFromObject(root);
    }
    worldBox.expandByPoint(p1);
    worldBox.expandByPoint(p2);
    worldBox.expandByScalar(0.0016);

    return {
      id: wire.id,
      root,
      tubeMesh,
      baseMat,
      signature,
      style: wire.style,
      color: wire.color,
      seatAnim: animateSeat ? 0 : 1,
      baseHex,
      p1: p1.clone(),
      p2: p2.clone(),
      startEp: wire.start,
      endEp: wire.end,
      startCompId: parseComponentPinEndpoint(wire.start)?.componentId,
      endCompId: parseComponentPinEndpoint(wire.end)?.componentId,
      customArchHeight: wire.archHeightM,
      polyline,
      rawRoutedPts,
      initialCurvePts,
      solvedCurvePts: initialCurvePts,
      worldBox,
    };
  }

  /** Batch ALL routed bare-metal vertical pin legs into ONE single InstancedMesh draw call (~440 -> 1 draw call!) */
  private rebuildRoutedPinInstances(): void {
    let routedCount = 0;
    for (const entry of this.managed.values()) {
      if (entry.style === 'routed') routedCount++;
    }
    const pinCount = routedCount * 2;

    if (pinCount === 0) {
      if (this.routedPinsInstanced) {
        this.routedPinsInstanced.visible = false;
        this.routedPinsInstanced.count = 0;
      }
      return;
    }

    if (!this.routedPinsInstanced || pinCount > this.routedPinsCapacity) {
      if (this.routedPinsInstanced) {
        this.wiresGroup.remove(this.routedPinsInstanced);
        this.routedPinsInstanced.dispose();
      }
      const nextCap = Math.max(pinCount, Math.ceil(pinCount * 1.25), 64);
      const inst = new THREE.InstancedMesh(this.pinTipGeo, this.tinnedPinMat, nextCap);
      inst.name = 'RoutedWireTinnedPins_Instanced';
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = false;
      inst.userData = { sharedGeometry: true };
      this.wiresGroup.add(inst);
      this.routedPinsInstanced = inst;
      this.routedPinsCapacity = nextCap;
    }

    const inst = this.routedPinsInstanced;
    let idx = 0;
    for (const entry of this.managed.values()) {
      if (entry.style !== 'routed') continue;
      const yLift = entry.root.position.y;
      this.pinMatrixScratch.makeTranslation(entry.p1.x, entry.p1.y + yLift, entry.p1.z);
      inst.setMatrixAt(idx++, this.pinMatrixScratch);
      this.pinMatrixScratch.makeTranslation(entry.p2.x, entry.p2.y + yLift, entry.p2.z);
      inst.setMatrixAt(idx++, this.pinMatrixScratch);
    }
    inst.count = idx;
    inst.visible = true;
    inst.instanceMatrix.needsUpdate = true;
  }

  /**
   * Merge ALL settled flat 'routed' wire tubes grouped by WireColorId into <= 10 static batch meshes
   * (cuts ~240 flat wire draw calls on Lab #40 down to <= 10 draw calls with 100% identical visuals!).
   * Individual settled routed tubeMeshes stay hidden (`visible = false`) and un-hide in O(1) ONLY for
   * animation, hover/X-Ray, selection, power-short, or active corner-handle drag!
   */
  private clearRoutedColorBatches(): void {
    for (const mesh of this.routedBatchMeshes) {
      this.routedBatchesGroup.remove(mesh);
      mesh.geometry.dispose();
    }
    this.routedBatchMeshes.length = 0;
  }

  private rebuildRoutedColorBatches(): void {
    this.clearRoutedColorBatches();

    const byColor = new Map<WireColorId, THREE.BufferGeometry[]>();
    const draggingId = this.draggingHandle?.wireId ?? null;

    for (const entry of this.managed.values()) {
      if (entry.style !== 'routed' || entry.seatAnim < 1 || entry.id === draggingId) {
        continue;
      }
      const geo = entry.tubeMesh.geometry;
      const posAttr = geo.getAttribute('position');
      if (!posAttr || posAttr.count === 0) continue;

      let list = byColor.get(entry.color);
      if (!list) {
        list = [];
        byColor.set(entry.color, list);
      }
      list.push(geo);
    }

    for (const [color, geos] of byColor.entries()) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, this.getWirePaletteMaterial(color));
      mesh.name = `RoutedWireBatch_${color}`;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.routedBatchesGroup.add(mesh);
      this.routedBatchMeshes.push(mesh);
    }
  }

  /** Batch ALL arched wire DuPont boots, strain collars & tinned tips into 3 shared InstancedMeshes (6N -> 3 draw calls!) */
  private rebuildArchedHardwareInstances(): void {
    let archedCount = 0;
    for (const entry of this.managed.values()) {
      if (entry.style === 'arched') archedCount++;
    }
    const endCount = archedCount * 2;
    this.archedBootInstanceWireIds.length = endCount;

    if (endCount === 0) {
      if (this.archedBootsInstanced) {
        this.archedBootsInstanced.visible = false;
        this.archedBootsInstanced.count = 0;
      }
      if (this.archedCollarsInstanced) {
        this.archedCollarsInstanced.visible = false;
        this.archedCollarsInstanced.count = 0;
      }
      if (this.archedPinsInstanced) {
        this.archedPinsInstanced.visible = false;
        this.archedPinsInstanced.count = 0;
      }
      return;
    }

    if (!this.archedBootsInstanced || endCount > this.archedHwCapacity) {
      if (this.archedBootsInstanced) {
        this.wiresGroup.remove(this.archedBootsInstanced);
        this.archedBootsInstanced.dispose();
      }
      if (this.archedCollarsInstanced) {
        this.wiresGroup.remove(this.archedCollarsInstanced);
        this.archedCollarsInstanced.dispose();
      }
      if (this.archedPinsInstanced) {
        this.wiresGroup.remove(this.archedPinsInstanced);
        this.archedPinsInstanced.dispose();
      }

      const nextCap = Math.max(endCount, Math.ceil(endCount * 1.25), 64);

      const boots = new THREE.InstancedMesh(this.dupontBootGeo, this.dupontBootMat, nextCap);
      boots.name = 'ArchedWireDuPontBoots_Instanced';
      boots.castShadow = true;
      boots.receiveShadow = true;
      boots.frustumCulled = false;
      boots.userData = { entityKind: 'wire', sharedGeometry: true };

      const collars = new THREE.InstancedMesh(this.dupontCollarGeo, this.dupontBootMat, nextCap);
      collars.name = 'ArchedWireDuPontCollars_Instanced';
      collars.castShadow = false;
      collars.receiveShadow = false;
      collars.frustumCulled = false;
      collars.userData = { sharedGeometry: true };

      const pins = new THREE.InstancedMesh(this.pinTipGeo, this.tinnedPinMat, nextCap);
      pins.name = 'ArchedWireTinnedPins_Instanced';
      pins.castShadow = false;
      pins.receiveShadow = false;
      pins.frustumCulled = false;
      pins.userData = { sharedGeometry: true };

      this.wiresGroup.add(boots, collars, pins);
      this.archedBootsInstanced = boots;
      this.archedCollarsInstanced = collars;
      this.archedPinsInstanced = pins;
      this.archedHwCapacity = nextCap;
    }

    const boots = this.archedBootsInstanced!;
    const collars = this.archedCollarsInstanced!;
    const pins = this.archedPinsInstanced!;
    let idx = 0;
    for (const entry of this.managed.values()) {
      if (entry.style !== 'arched') continue;
      const yLift = entry.root.position.y;
      this.pinMatrixScratch.makeTranslation(entry.p1.x, entry.p1.y + yLift, entry.p1.z);
      boots.setMatrixAt(idx, this.pinMatrixScratch);
      collars.setMatrixAt(idx, this.pinMatrixScratch);
      pins.setMatrixAt(idx, this.pinMatrixScratch);
      this.archedBootInstanceWireIds[idx] = entry.id;
      idx++;

      this.pinMatrixScratch.makeTranslation(entry.p2.x, entry.p2.y + yLift, entry.p2.z);
      boots.setMatrixAt(idx, this.pinMatrixScratch);
      collars.setMatrixAt(idx, this.pinMatrixScratch);
      pins.setMatrixAt(idx, this.pinMatrixScratch);
      this.archedBootInstanceWireIds[idx] = entry.id;
      idx++;
    }

    boots.count = idx;
    boots.visible = true;
    boots.instanceMatrix.needsUpdate = true;
    boots.computeBoundingBox();
    boots.computeBoundingSphere();

    collars.count = idx;
    collars.visible = true;
    collars.instanceMatrix.needsUpdate = true;

    pins.count = idx;
    pins.visible = true;
    pins.instanceMatrix.needsUpdate = true;
  }

  private disposeManagedWire(entry: ManagedWire): void {
    entry.tubeMesh.geometry.dispose();
  }

  private rebuildWireRaycastList(): void {
    this.wireRaycastTargets.length = 0;
    for (const entry of this.managed.values()) {
      this.wireRaycastTargets.push(entry.tubeMesh);
    }
    if (this.archedBootsInstanced && this.archedBootsInstanced.visible && this.archedBootsInstanced.count > 0) {
      this.wireRaycastTargets.push(this.archedBootsInstanced);
    }
  }

  /** Rebuild draggable 3D corner handles for the currently selected CRUMB routed wire */
  rebuildSelectedHandles(): void {
    while (this.handlesGroup.children.length > 0) {
      this.handlesGroup.remove(this.handlesGroup.children[0]);
    }
    this.handles.length = 0;
    this.handleRaycastTargets.length = 0;

    const state = useStudioStore.getState();
    const nextSelId = state.selection?.kind === 'wire' ? state.selection.id : null;
    const selChanged = nextSelId !== this.selectedWireId;
    this.selectedWireId = nextSelId;
    if (selChanged) {
      this.refreshWireHighlights();
    }
    if (!this.selectedWireId) return;

    const wire = state.wires.find((w) => w.id === this.selectedWireId);
    if (!wire || wire.style !== 'routed' || wire.waypoints.length === 0) return;

    const cfg = getBreadboardConfig();
    const baseY = cfg.topSurfaceY + ROUTED_CLEARANCE_Y;

    wire.waypoints.forEach((wp, index) => {
      const mesh = new THREE.Mesh(this.handleGeo, this.handleMat);
      mesh.position.set(wp.x, baseY + (wp.yOffset ?? 0), wp.z);
      mesh.renderOrder = 18;
      mesh.userData = {
        entityKind: 'wire-handle',
        wireId: wire.id,
        waypointIndex: index,
      };
      this.handlesGroup.add(mesh);
      this.handles.push({ wireId: wire.id, index, mesh });
      this.handleRaycastTargets.push(mesh);
    });
  }

  setHoveredHandle(hit: { wireId: string; index: number } | null): void {
    this.hoveredHandle = hit;
    for (const h of this.handles) {
      const active =
        (this.draggingHandle &&
          this.draggingHandle.wireId === h.wireId &&
          this.draggingHandle.index === h.index) ||
        (hit !== null && hit.wireId === h.wireId && hit.index === h.index);
      h.mesh.material = active ? this.handleHoverMat : this.handleMat;
      h.mesh.scale.setScalar(active ? 1.28 : 1.0);
    }
  }

  beginHandleDrag(wireId: string, index: number): boolean {
    const wire = useStudioStore.getState().wires.find((w) => w.id === wireId);
    if (!wire || !wire.waypoints[index]) return false;
    this.draggingHandle = {
      wireId,
      index,
      currentWp: { ...wire.waypoints[index] },
    };
    this.rebuildRoutedColorBatches();
    this.refreshWireHighlights();
    this.setHoveredHandle({ wireId, index });
    return true;
  }

  /** Live 60fps corner drag update (rebuilds only that single wire tube, zero store spam!) */
  updateHandleDrag(worldX: number, worldZ: number): void {
    if (!this.draggingHandle) return;
    const state = useStudioStore.getState();
    const wire = state.wires.find((w) => w.id === this.draggingHandle!.wireId);
    const entry = this.managed.get(this.draggingHandle.wireId);
    if (!wire || !entry) return;

    // Gentle half-pitch grid snapping (1.27 mm) so corners look super crisp & orthogonal
    const halfPitch = getBreadboardConfig().pitchM * 0.5;
    const snappedX = Math.round(worldX / halfPitch) * halfPitch;
    const snappedZ = Math.round(worldZ / halfPitch) * halfPitch;

    this.draggingHandle.currentWp = {
      x: snappedX,
      z: snappedZ,
      yOffset: wire.waypoints[this.draggingHandle.index]?.yOffset,
    };

    const nextWaypoints = wire.waypoints.map((w, idx) =>
      idx === this.draggingHandle!.index ? this.draggingHandle!.currentWp : w
    );

    const modById = new Map(state.modules.map((m) => [m.id, m]));
    const p1 = this.resolveEndpointWorldPos(wire.start, modById);
    const p2 = this.resolveEndpointWorldPos(wire.end, modById);
    if (!p1 || !p2) return;

    const p1Vec = new THREE.Vector3(...p1);
    const p2Vec = new THREE.Vector3(...p2);
    const routed = buildRoutedWirePolylineWithAutoHops(
      wire.id,
      p1Vec,
      p2Vec,
      nextWaypoints,
      this.getRoutedWireObstacles(),
      this.collectPlacedFlatWireSegments(wire.id),
      true
    );
    const nextGeo = buildCrispRoutedTubeGeometry(
      routed.polyline,
      ROUTED_WIRE_RADIUS,
      ROUTED_RADIAL_SEGMENTS
    );
    entry.tubeMesh.geometry.dispose();
    entry.tubeMesh.geometry = nextGeo;
    entry.polyline = routed.polyline;
    entry.rawRoutedPts = routed.rawPoints;
    if (nextGeo.boundingBox) {
      entry.worldBox.copy(nextGeo.boundingBox).expandByScalar(0.0016);
    }

    // Move handle sphere live
    const handleRec = this.handles.find(
      (h) => h.wireId === this.draggingHandle!.wireId && h.index === this.draggingHandle!.index
    );
    if (handleRec) {
      handleRec.mesh.position.x = snappedX;
      handleRec.mesh.position.z = snappedZ;
    }
  }

  commitHandleDrag(): void {
    if (!this.draggingHandle) return;
    const { wireId, index, currentWp } = this.draggingHandle;
    this.draggingHandle = null;
    useStudioStore.getState().updateWireWaypoint(wireId, index, currentWp);
    this.rebuildRoutedColorBatches();
    this.refreshWireHighlights();
    this.audio.playDetentTick();
  }

  isDraggingHandle(): boolean {
    return this.draggingHandle !== null;
  }

  /** Dirty-guarded Strip X-Ray wire glow highlights */
  setHighlightedWires(wireIds: string[], isShort = false): void {
    const sig = `${isShort ? '1' : '0'}:${wireIds.join(',')}`;
    if (sig === this.lastHighlightSig) return;
    this.lastHighlightSig = sig;
    this.highlightedWireIds = new Set(wireIds);
    this.highlightIsShort = isShort;
    this.refreshWireHighlights();
  }

  /** Dirty-guarded live MNA power-short wire pulse highlights (crimson alarm along shorted path) */
  setPowerShortedWires(wireIds: string[]): void {
    const sig = wireIds.join(',');
    if (sig === this.lastPowerShortSig) return;
    this.lastPowerShortSig = sig;
    this.powerShortedWireIds = new Set(wireIds);
    this.refreshWireHighlights();
  }

  private refreshWireHighlights(): void {
    const draggingId = this.draggingHandle?.wireId ?? null;
    for (const [id, entry] of this.managed.entries()) {
      const isPowerShort = this.powerShortedWireIds.has(id);
      const isXRay = this.highlightedWireIds.has(id);
      const isSel = id === this.selectedWireId;

      if (isPowerShort) {
        entry.tubeMesh.material = this.wirePowerShortMat;
      } else if (isXRay) {
        entry.tubeMesh.material = this.highlightIsShort ? this.wireXrayShortMat : this.wireXrayMat;
      } else if (isSel) {
        entry.tubeMesh.material = this.wireSelectedMat;
      } else {
        entry.tubeMesh.material = entry.baseMat;
      }

      if (entry.style === 'routed') {
        const isBatched = entry.seatAnim >= 1 && id !== draggingId;
        entry.tubeMesh.visible = !isBatched || isPowerShort || isXRay || isSel;
      } else {
        entry.tubeMesh.visible = true;
      }
    }
  }

  /** Live cursor preview while drawing either an Arched DuPont wire or CRUMB Routed corner wire */
  updateWireDraftPreview(
    draft: WireDraftState | null,
    style: WireStyle,
    color: WireColorId,
    cursorWorldPt: THREE.Vector3 | null,
    blocked = false
  ): void {
    this.clearDraftPreview();
    if (!draft?.start) return;

    const modules = useStudioStore.getState().modules;
    const modById = new Map(modules.map((m) => [m.id, m]));
    const pStartArr = this.resolveEndpointWorldPos(draft.start, modById);
    if (!pStartArr) return;
    const pStart = new THREE.Vector3(...pStartArr);

    let pEnd: THREE.Vector3 | null = null;
    if (draft.hoverHole) {
      const pEndArr = this.resolveEndpointWorldPos(draft.hoverHole, modById);
      if (pEndArr) pEnd = new THREE.Vector3(...pEndArr);
    }
    if (!pEnd && cursorWorldPt) {
      pEnd = new THREE.Vector3(cursorWorldPt.x, pStart.y, cursorWorldPt.z);
    }
    if (!pEnd || pStart.distanceTo(pEnd) < 0.0005) return;

    const colorHex = blocked ? 0xff2e43 : new THREE.Color(WIRE_COLOR_HEX[color] ?? '#dc2626').getHex();
    const previewMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: blocked ? 0.65 : 0.28,
      roughness: 0.24,
      transparent: true,
      opacity: blocked ? 0.85 : 0.78,
      depthWrite: false,
    });

    if (style === 'arched') {
      const curve = buildArchedWireCurve(pStart, pEnd, undefined, this.getRoutedWireObstacles());
      const geo = new THREE.TubeGeometry(
        curve,
        ARCHED_TUBULAR_SEGS,
        ARCHED_WIRE_RADIUS,
        ARCHED_RADIAL_SEGS,
        false
      );
      const mesh = new THREE.Mesh(geo, previewMat);
      this.draftGroup.add(mesh);

      const bootStart = new THREE.Mesh(this.dupontBootGeo, this.dupontBootMat);
      bootStart.position.copy(pStart);
      const bootEnd = new THREE.Mesh(this.dupontBootGeo, this.dupontBootMat);
      bootEnd.position.copy(pEnd);
      this.draftGroup.add(bootStart, bootEnd);
    } else {
      const routed = buildRoutedWirePolylineWithAutoHops(
        'draft_preview',
        pStart,
        pEnd,
        draft.waypoints,
        this.getRoutedWireObstacles(),
        this.collectPlacedFlatWireSegments(),
        true
      );
      const geo = buildCrispRoutedTubeGeometry(
        routed.polyline,
        ROUTED_WIRE_RADIUS,
        ROUTED_RADIAL_SEGMENTS
      );
      const mesh = new THREE.Mesh(geo, previewMat);
      this.draftGroup.add(mesh);

      // Show crisp corner waypoint markers placed with Right-Click!
      const baseY = pStart.y + ROUTED_CLEARANCE_Y;
      for (const wp of draft.waypoints) {
        const dot = new THREE.Mesh(this.handleGeo, this.handleHoverMat);
        dot.scale.setScalar(0.85);
        dot.position.set(wp.x, baseY + (wp.yOffset ?? 0), wp.z);
        this.draftGroup.add(dot);
      }
    }
  }

  clearDraftPreview(): void {
    while (this.draftGroup.children.length > 0) {
      const child = this.draftGroup.children[0];
      this.draftGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        if (child.geometry !== this.dupontBootGeo && child.geometry !== this.handleGeo) {
          child.geometry.dispose();
        }
        const m = child.material as THREE.Material;
        if (m !== this.dupontBootMat && m !== this.handleHoverMat) {
          m.dispose();
        }
      }
    }
  }

  /** Sync realistic RIGOL CH1-CH4 coaxial BNC probe cables to breadboard holes or front 1 kHz CAL lug */
  syncRigolProbes(
    rigol: RigolState,
    modules: BenchModule[],
    anchors: RigolProbeAnchors | null
  ): void {
    if (!anchors) {
      if (this.probesGroup.children.length > 0 || this.activeRigolProbes.length > 0) {
        this.clearGroupMeshes(this.probesGroup);
        this.activeRigolProbes = [];
        this.lastProbeSignature = '';
        this.globalCablesDirty = true;
      }
      return;
    }

    const modById = new Map(modules.map((m) => [m.id, m]));
    const sigParts: string[] = [];

    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const bnc = anchors.getBncWorldPosition(ch);
      const target = rigol.channels[ch]?.probeTarget;
      if (!bnc || !target || target.kind === 'disconnected') {
        sigParts.push(`${ch}:off`);
        continue;
      }
      if (target.kind === 'cal-lug') {
        const cal = anchors.getCalLugWorldPosition();
        sigParts.push(
          `${ch}:cal:${bnc.toArray().map((n) => n.toFixed(4)).join(',')}:${cal?.toArray().map((n) => n.toFixed(4)).join(',') ?? ''}`
        );
      } else {
        const hPos = this.resolveEndpointWorldPos(
          { boardId: target.boardId, holeId: target.holeId },
          modById
        );
        sigParts.push(
          `${ch}:hole:${bnc.toArray().map((n) => n.toFixed(4)).join(',')}:${hPos?.map((n) => n.toFixed(4)).join(',') ?? ''}`
        );
      }
    }

    const nextSig = sigParts.join('|');
    if (nextSig === this.lastProbeSignature) return;
    this.lastProbeSignature = nextSig;

    this.clearGroupMeshes(this.probesGroup);
    this.activeRigolProbes = [];
    this.globalCablesDirty = true;
    const forwardDir = anchors.getBncForwardDir();

    for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
      const target = rigol.channels[ch]?.probeTarget;
      if (!target || target.kind === 'disconnected') continue;

      const bncPos = anchors.getBncWorldPosition(ch);
      if (!bncPos) continue;

      if (target.kind === 'cal-lug') {
        const calPos = anchors.getCalLugWorldPosition();
        if (!calPos) continue;
        const rec = this.addBncProbeCable(
          this.probesGroup,
          ch,
          bncPos,
          forwardDir,
          calPos,
          'cal-lug',
          false
        );
        if (rec) this.activeRigolProbes.push(rec);
      } else if (target.kind === 'hole') {
        const hPos = this.resolveEndpointWorldPos(
          { boardId: target.boardId, holeId: target.holeId },
          modById
        );
        if (!hPos) continue;
        const rec = this.addBncProbeCable(
          this.probesGroup,
          ch,
          bncPos,
          forwardDir,
          new THREE.Vector3(...hPos),
          'hole',
          false
        );
        if (rec) this.activeRigolProbes.push(rec);
      }
    }
  }

  /** Live translucent probe preview while in Probe tool mode */
  updateProbePreview(
    channel: RigolChannelId | null,
    targetWorldPos: THREE.Vector3 | null,
    mode: 'hole' | 'cal-lug',
    anchors: RigolProbeAnchors | null
  ): void {
    this.clearGroupMeshes(this.probePreviewGroup);
    if (!channel || !targetWorldPos || !anchors) return;
    const bncPos = anchors.getBncWorldPosition(channel);
    if (!bncPos) return;
    this.addBncProbeCable(
      this.probePreviewGroup,
      channel,
      bncPos,
      anchors.getBncForwardDir(),
      targetWorldPos,
      mode,
      true
    );
  }

  private addBncProbeCable(
    parent: THREE.Group,
    ch: RigolChannelId,
    bncTipPos: THREE.Vector3,
    bncForward: THREE.Vector3,
    targetPos: THREE.Vector3,
    kind: 'hole' | 'cal-lug',
    isPreview: boolean
  ): ManagedRigolProbe | null {
    const chHex = RIGOL_CH_HEX[ch];
    const colorRingMat = new THREE.MeshStandardMaterial({
      color: chHex,
      emissive: new THREE.Color(chHex),
      emissiveIntensity: isPreview ? 0.55 : 0.25,
      roughness: 0.32,
      metalness: 0.08,
      transparent: isPreview,
      opacity: isPreview ? 0.72 : 1,
    });

    const cableMat = isPreview
      ? new THREE.MeshStandardMaterial({
          color: chHex,
          emissive: new THREE.Color(chHex),
          emissiveIntensity: 0.3,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      : this.coaxMat;

    // 1. Metallic BNC connector plug + CH1-CH4 colored strain-relief boot on the RIGOL jack
    const bncPlugGroup = new THREE.Group();
    bncPlugGroup.position.copy(bncTipPos);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      bncForward.clone().normalize()
    );
    bncPlugGroup.quaternion.copy(quat);

    const metalCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0052, 0.0052, 0.011, 16),
      this.probeChromeMat
    );
    metalCollar.position.y = 0.002;

    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0034, 0.0048, 0.014, 14),
      this.probeBodyMat
    );
    boot.position.y = 0.014;

    const chBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0044, 0.0044, 0.0036, 16),
      colorRingMat
    );
    chBand.position.y = 0.011;

    bncPlugGroup.add(metalCollar, boot, chBand);
    parent.add(bncPlugGroup);

    // Cable start at tip of BNC strain-relief boot
    const cableStart = bncTipPos.clone().addScaledVector(bncForward, 0.021);

    if (kind === 'cal-lug') {
      // Compact front-panel calibration loop from BNC jack right over to the 1 kHz CAL lug!
      const dist = cableStart.distanceTo(targetPos);
      const outOffset = Math.max(0.036, dist * 0.42);
      const c1 = cableStart
        .clone()
        .addScaledVector(bncForward, outOffset)
        .add(new THREE.Vector3(0, -0.014, 0));
      const c2 = targetPos
        .clone()
        .addScaledVector(bncForward, outOffset * 0.88)
        .add(new THREE.Vector3(0, -0.01, 0));
      const hookBack = targetPos.clone().addScaledVector(bncForward, 0.014);

      const curve = new THREE.CubicBezierCurve3(cableStart, c1, c2, hookBack);
      const radius = RIGOL_COAX_RADIUS;
      const cableGeo = new THREE.TubeGeometry(curve, ARCHED_TUBULAR_SEGS, radius, CABLE_RADIAL_SEGS, false);
      const cableMesh = new THREE.Mesh(cableGeo, cableMat);
      cableMesh.castShadow = !isPreview;
      parent.add(cableMesh);

      // Spring grabber probe tip gripping the 1 kHz CAL lug!
      const tipGroup = new THREE.Group();
      tipGroup.position.copy(targetPos);
      tipGroup.quaternion.copy(quat);

      const grabberTip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0012, 0.002, 0.014, 12),
        this.probeBodyMat
      );
      grabberTip.position.y = 0.007;

      const tipBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0023, 0.0023, 0.003, 12),
        colorRingMat
      );
      tipBand.position.y = 0.011;

      const metalHook = new THREE.Mesh(
        new THREE.CylinderGeometry(0.00045, 0.00045, 0.005, 8),
        this.probeChromeMat
      );
      metalHook.position.y = 0.001;

      tipGroup.add(grabberTip, tipBand, metalHook);
      parent.add(tipGroup);

      if (isPreview) return null;
      const initialPts = sampleCurveToPoints3(curve, 21);
      return {
        id: `rigol:ch${ch}`,
        ch,
        kind: 'cal-lug',
        cableMesh,
        initialPts,
        solvedPts: initialPts,
        radius,
        tubularSegments: ARCHED_TUBULAR_SEGS,
        radialSegments: CABLE_RADIAL_SEGS,
        minY: Math.max(0.01, Math.min(cableStart.y, hookBack.y) - 0.02),
        probeObstacles: [],
      };
    } else {
      // Precision vertical needle-point probe plunging straight into ONE single breadboard hole
      // (9.2 mm exposed 0.64 mm stainless-steel needle keeps all adjacent 2.54 mm holes 100% visible!)
      const probeTop = this.addPrecisionNeedleProbeTip(
        parent,
        targetPos,
        this.probeBodyMat,
        colorRingMat,
        isPreview,
        0x22d3ee
      );

      // Smooth high-resolution centripetal coax drape (28 interior PBD samples, 84x12 mesh — ZERO kinks!)
      const curve = buildSmoothInstrumentCableCurve(cableStart, bncForward, probeTop, true);
      const radius = RIGOL_COAX_RADIUS;
      const cableGeo = new THREE.TubeGeometry(
        curve,
        CABLE_TUBULAR_SEGS,
        radius,
        CABLE_RADIAL_SEGS,
        false
      );
      const cableMesh = new THREE.Mesh(cableGeo, cableMat);
      cableMesh.castShadow = !isPreview;
      parent.add(cableMesh);

      if (isPreview) return null;
      const initialPts = sampleCurveToPoints3(curve, 29);
      return {
        id: `rigol:ch${ch}`,
        ch,
        kind: 'hole',
        cableMesh,
        initialPts,
        solvedPts: initialPts,
        radius,
        tubularSegments: CABLE_TUBULAR_SEGS,
        radialSegments: CABLE_RADIAL_SEGS,
        minY: Math.max(0.014, Math.min(0.022, Math.min(cableStart.y, probeTop.y) - 0.004)),
        probeObstacles: buildProbeHandleObstacles(`probe_rigol_ch${ch}`, targetPos),
      };
    }
  }

  /**
   * Build a precision micro-probe termination for ONE exact breadboard hole:
   * - Sharp stainless-steel needle (r = 0.32 mm) plunging vertically to y = topSurfaceY - 3.4 mm
   * - 9.2 mm exposed metallic shaft above the board before widening into a slim tapered insulated barrel
   * - Crisp pinpoint single-hole reticle ring during active probe/lead hover aiming!
   */
  private addPrecisionNeedleProbeTip(
    parent: THREE.Group,
    holePos: THREE.Vector3,
    barrelMat: THREE.Material,
    ringMat: THREE.Material,
    isPreview: boolean,
    reticleHex: number
  ): THREE.Vector3 {
    const tipGroup = new THREE.Group();
    tipGroup.position.copy(holePos);

    // 1. Sharp tapered cone point seated cleanly inside the single breadboard socket (-3.4 mm .. -1.4 mm)
    const needlePoint = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00032, 0.00009, 0.002, 10),
      this.probeChromeMat
    );
    needlePoint.position.y = -0.0024;

    // 2. Exposed slim stainless-steel needle shaft (-1.4 mm .. +9.2 mm above breadboard top!)
    const needleShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00032, 0.00032, 0.0106, 10),
      this.probeChromeMat
    );
    needleShaft.position.y = 0.0039;
    needleShaft.castShadow = !isPreview;

    // 3. Stepped metallic ferrule collar where needle meets insulated nose (+9.2 mm .. +10.4 mm)
    const ferrule = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00092, 0.0005, 0.0012, 12),
      this.probeChromeMat
    );
    ferrule.position.y = 0.0098;

    // 4. Slim tapered insulated nose (+10.4 mm .. +17.4 mm, r: 1.05 mm -> 1.55 mm)
    const nose = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00155, 0.00105, 0.007, 14),
      barrelMat
    );
    nose.position.y = 0.0139;
    nose.castShadow = !isPreview;

    // 5. Slim ergonomic insulated barrel (+17.4 mm .. +35.4 mm, r: 1.55 mm -> 2.35 mm)
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00235, 0.00155, 0.018, 14),
      barrelMat
    );
    barrel.position.y = 0.0264;
    barrel.castShadow = !isPreview;

    // 6. Crisp color-coded identification ring / collar band
    const collarBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00244, 0.00234, 0.0036, 14),
      ringMat
    );
    collarBand.position.y = 0.0306;

    // 7. Slim dark strain-relief tail boot (+35.4 mm .. +40.4 mm)
    const tailBoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0013, 0.0019, 0.005, 12),
      this.probeBodyMat
    );
    tailBoot.position.y = 0.0379;

    tipGroup.add(needlePoint, needleShaft, ferrule, nose, barrel, collarBand, tailBoot);

    // 8. Pinpoint single-hole emerald/cyan aiming reticle during live probe hover!
    if (isPreview) {
      const reticleMat = new THREE.MeshBasicMaterial({
        color: reticleHex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.00066, 0.00108, 24), reticleMat);
      innerRing.rotation.x = -Math.PI / 2;
      innerRing.position.y = 0.00048;
      innerRing.renderOrder = 22;

      const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.00136, 0.00156, 24), reticleMat);
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.y = 0.00046;
      outerRing.renderOrder = 22;

      tipGroup.add(innerRing, outerRing);

      // 4 crisp cardinal hairline aiming ticks framing ONLY the single target hole
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.00072, 0.0002), reticleMat);
        tick.rotation.x = -Math.PI / 2;
        tick.rotation.z = ang;
        tick.position.set(Math.cos(ang) * 0.00178, 0.0005, -Math.sin(ang) * 0.00178);
        tick.renderOrder = 22;
        tipGroup.add(tick);
      }
    }

    parent.add(tipGroup);
    return new THREE.Vector3(holePos.x, holePos.y + 0.0402, holePos.z);
  }

  /** Sync 3D banana cables & test leads for ALL bench instruments (PSU, AC, DMM, DG1022Z, DSA815-TG) */
  syncBenchLeads(
    psu: PsuState,
    ac: AcSourceState,
    dmm: MultimeterState,
    modules: BenchModule[],
    anchors: BenchLeadAnchors | null,
    funcGen?: import('../core/types').FuncGenState,
    spectrum?: import('../core/types').SpectrumAnalyzerState
  ): void {
    if (!anchors) {
      if (this.benchLeadsGroup.children.length > 0 || this.activeBenchLeads.length > 0) {
        this.clearGroupMeshes(this.benchLeadsGroup);
        this.activeBenchLeads = [];
        this.powerShortedLeadMats = [];
        this.lastBenchLeadsSig = '';
        this.globalCablesDirty = true;
      }
      return;
    }

    const modById = new Map(modules.map((m) => [m.id, m]));
    const resolveHole = (ep: WireEndpoint | null): THREE.Vector3 | null => {
      const pos = this.resolveEndpointWorldPos(ep, modById);
      return pos ? new THREE.Vector3(...pos) : null;
    };

    interface LeadSpec {
      key: string;
      cableKind: 'psu-lead' | 'ac-lead' | 'dmm-lead';
      anchor: BenchLeadAnchorPoint | null;
      hole: THREE.Vector3 | null;
      colorHex: number;
      style: 'banana' | 'dmm-probe';
      shorted: boolean;
    }

    const specs: LeadSpec[] = [
      {
        key: 'psu1+',
        cableKind: 'psu-lead',
        anchor: anchors.getPsuTerminal(1, 'pos'),
        hole: resolveHole(psu.posTarget),
        colorHex: 0xdc2626,
        style: 'banana',
        shorted: psu.ch1Mode === 'SHORT',
      },
      {
        key: 'psu1-',
        cableKind: 'psu-lead',
        anchor: anchors.getPsuTerminal(1, 'neg'),
        hole: resolveHole(psu.negTarget),
        colorHex: 0x18181b,
        style: 'banana',
        shorted: psu.ch1Mode === 'SHORT',
      },
      {
        key: 'psu2+',
        cableKind: 'psu-lead',
        anchor: anchors.getPsuTerminal(2, 'pos'),
        hole: resolveHole(psu.ch2PosTarget),
        colorHex: 0xea580c,
        style: 'banana',
        shorted: psu.ch2Mode === 'SHORT',
      },
      {
        key: 'psu2-',
        cableKind: 'psu-lead',
        anchor: anchors.getPsuTerminal(2, 'neg'),
        hole: resolveHole(psu.ch2NegTarget),
        colorHex: 0x27272a,
        style: 'banana',
        shorted: psu.ch2Mode === 'SHORT',
      },
      {
        key: 'acL',
        cableKind: 'ac-lead',
        anchor: anchors.getAcTerminal('hot'),
        hole: resolveHole(ac.hotTarget),
        colorHex: 0xef4444,
        style: 'banana',
        shorted: ac.ocpShort,
      },
      {
        key: 'acN',
        cableKind: 'ac-lead',
        anchor: anchors.getAcTerminal('neutral'),
        hole: resolveHole(ac.neutralTarget),
        colorHex: 0x2563eb,
        style: 'banana',
        shorted: ac.ocpShort,
      },
      {
        key: 'dmmR',
        cableKind: 'dmm-lead',
        anchor: anchors.getDmmTerminal('red'),
        hole: resolveHole(dmm.redTarget),
        colorHex: 0xdc2626,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'dmmB',
        cableKind: 'dmm-lead',
        anchor: anchors.getDmmTerminal('black'),
        hole: resolveHole(dmm.blackTarget),
        colorHex: 0x18181b,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'fgCh1',
        cableKind: 'ac-lead',
        anchor: anchors.getFuncGenTerminal(1),
        hole: resolveHole(funcGen?.ch1.target ?? null),
        colorHex: 0xfacc15,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'fgCh1Gnd',
        cableKind: 'ac-lead',
        anchor: anchors.getFuncGenTerminal(1),
        hole: resolveHole(funcGen?.ch1.gndTarget ?? null),
        colorHex: 0x18181b,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'fgCh2',
        cableKind: 'ac-lead',
        anchor: anchors.getFuncGenTerminal(2),
        hole: resolveHole(funcGen?.ch2.target ?? null),
        colorHex: 0x22d3ee,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'fgCh2Gnd',
        cableKind: 'ac-lead',
        anchor: anchors.getFuncGenTerminal(2),
        hole: resolveHole(funcGen?.ch2.gndTarget ?? null),
        colorHex: 0x18181b,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'saRfIn',
        cableKind: 'dmm-lead',
        anchor: anchors.getSpectrumTerminal('rfin'),
        hole: resolveHole(spectrum?.rfInTarget ?? null),
        colorHex: 0xa855f7,
        style: 'dmm-probe',
        shorted: false,
      },
      {
        key: 'saTgOut',
        cableKind: 'dmm-lead',
        anchor: anchors.getSpectrumTerminal('tgout'),
        hole: resolveHole(spectrum?.tgOutTarget ?? null),
        colorHex: 0x06b6d4,
        style: 'dmm-probe',
        shorted: false,
      },
    ];

    const sig = specs
      .map((s) =>
        s.anchor && s.hole
          ? `${s.key}:${s.anchor.pos.toArray().map((n) => n.toFixed(4)).join(',')}:${s.hole
              .toArray()
              .map((n) => n.toFixed(4))
              .join(',')}:${s.shorted ? 1 : 0}`
          : `${s.key}:off`
      )
      .join('|');

    if (sig === this.lastBenchLeadsSig) return;
    this.lastBenchLeadsSig = sig;

    this.clearGroupMeshes(this.benchLeadsGroup);
    this.activeBenchLeads = [];
    this.powerShortedLeadMats = [];
    this.globalCablesDirty = true;

    for (const s of specs) {
      if (!s.anchor || !s.hole) continue;
      const built = this.addBenchLeadCable(
        this.benchLeadsGroup,
        s.key,
        s.cableKind,
        s.anchor.pos,
        s.anchor.forward,
        s.hole,
        s.colorHex,
        s.style,
        false,
        s.shorted
      );
      if (built.managedLead) {
        this.activeBenchLeads.push(built.managedLead);
      }
      if (s.shorted && built.cableMat) {
        this.powerShortedLeadMats.push(built.cableMat);
      }
    }
  }

  /** Live translucent banana cable / DMM probe preview when connecting PSU, AC, or DMM leads */
  updateBenchLeadPreview(
    target: LeadConnectTarget | null,
    holeWorldPos: THREE.Vector3 | null,
    anchors: BenchLeadAnchors | null
  ): void {
    this.clearGroupMeshes(this.benchLeadPreviewGroup);
    if (!target || target.instrument === 'rigol' || !holeWorldPos || !anchors) return;

    let anchor: BenchLeadAnchorPoint | null = null;
    let colorHex = 0xdc2626;
    let style: 'banana' | 'dmm-probe' = 'banana';

    if (target.instrument === 'psu') {
      anchor = anchors.getPsuTerminal(target.channel, target.polarity);
      colorHex =
        target.polarity === 'pos'
          ? target.channel === 1
            ? 0xdc2626
            : 0xea580c
          : 0x18181b;
    } else if (target.instrument === 'ac') {
      anchor = anchors.getAcTerminal(target.terminal);
      colorHex = target.terminal === 'hot' ? 0xef4444 : 0x2563eb;
    } else if (target.instrument === 'dmm') {
      anchor = anchors.getDmmTerminal(target.terminal);
      colorHex = target.terminal === 'red' ? 0xdc2626 : 0x18181b;
      style = 'dmm-probe';
    } else if (target.instrument === 'funcgen') {
      anchor = anchors.getFuncGenTerminal(target.channel);
      colorHex = target.polarity === 'gnd' ? 0x18181b : target.channel === 1 ? 0xfacc15 : 0x22d3ee;
      style = 'dmm-probe';
    } else if (target.instrument === 'spectrum') {
      anchor = anchors.getSpectrumTerminal(target.port);
      colorHex = target.port === 'rfin' ? 0xa855f7 : 0x06b6d4;
      style = 'dmm-probe';
    }

    if (!anchor) return;
    const previewKind: 'psu-lead' | 'ac-lead' | 'dmm-lead' =
      target.instrument === 'psu'
        ? 'psu-lead'
        : target.instrument === 'ac'
          ? 'ac-lead'
          : 'dmm-lead';
    this.addBenchLeadCable(
      this.benchLeadPreviewGroup,
      'preview',
      previewKind,
      anchor.pos,
      anchor.forward,
      holeWorldPos,
      colorHex,
      style,
      true,
      false
    );
  }

  private addBenchLeadCable(
    parent: THREE.Group,
    leadKey: string,
    cableKind: 'psu-lead' | 'ac-lead' | 'dmm-lead',
    postPos: THREE.Vector3,
    postForward: THREE.Vector3,
    holePos: THREE.Vector3,
    colorHex: number,
    style: 'banana' | 'dmm-probe',
    isPreview: boolean,
    isShorted: boolean
  ): { cableMat: THREE.MeshStandardMaterial; managedLead: ManagedBenchLead | null } {
    const cableMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: new THREE.Color(isShorted ? 0xff2036 : isPreview ? colorHex : 0x000000),
      emissiveIntensity: isShorted ? 0.85 : isPreview ? 0.35 : 0,
      roughness: 0.44,
      metalness: 0.06,
      transparent: isPreview,
      opacity: isPreview ? 0.62 : 1.0,
      depthWrite: !isPreview,
    });

    // 1. Shrouded 4mm banana plug seated in the instrument binding post / jack
    const plugGroup = new THREE.Group();
    plugGroup.position.copy(postPos);
    plugGroup.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      postForward.clone().normalize()
    );

    const shroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0042, 0.0046, 0.015, 12),
      cableMat
    );
    shroud.position.y = 0.0065;
    shroud.castShadow = !isPreview;

    const strainBoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0036, 0.011, 10),
      this.probeBodyMat
    );
    strainBoot.position.y = 0.0185;
    plugGroup.add(shroud, strainBoot);
    parent.add(plugGroup);

    const cableStart = postPos.clone().addScaledVector(postForward, 0.023);

    // 2. Precision needle-point breadboard termination for ALL bench leads (DC PSU, AC Source, DMM!)
    //    Slim 0.64 mm stainless-steel needle plunges vertically straight into ONE single hole
    //    with 9.2 mm exposed shaft so adjacent holes are NEVER covered!
    const isDarkLead = colorHex < 0x383840;
    const collarMat = isDarkLead ? this.probeChromeMat : this.probeBodyMat;
    const reticleHex = style === 'dmm-probe' ? 0x22d3ee : 0x10b981;
    const cableEnd = this.addPrecisionNeedleProbeTip(
      parent,
      holePos,
      cableMat,
      collarMat,
      isPreview,
      reticleHex
    );

    // 3. Smooth high-resolution silicone test lead drape (28 interior PBD samples, 84x12 mesh — ZERO kinks!)
    const curve = buildSmoothInstrumentCableCurve(cableStart, postForward, cableEnd, false);
    const radius = BENCH_LEAD_RADIUS;
    const cableGeo = new THREE.TubeGeometry(
      curve,
      CABLE_TUBULAR_SEGS,
      radius,
      CABLE_RADIAL_SEGS,
      false
    );
    const cableMesh = new THREE.Mesh(cableGeo, cableMat);
    cableMesh.castShadow = !isPreview;
    parent.add(cableMesh);

    if (isPreview) {
      return { cableMat, managedLead: null };
    }
    const initialPts = sampleCurveToPoints3(curve, 29);
    return {
      cableMat,
      managedLead: {
        id: `bench:${leadKey}`,
        kind: cableKind,
        cableMesh,
        initialPts,
        solvedPts: initialPts,
        radius,
        tubularSegments: CABLE_TUBULAR_SEGS,
        radialSegments: CABLE_RADIAL_SEGS,
        minY: Math.max(0.014, Math.min(0.022, Math.min(cableStart.y, cableEnd.y) - 0.004)),
        probeObstacles: buildProbeHandleObstacles(`probe_bench_${leadKey}`, holePos),
      },
    };
  }

  /**
   * Phase 16 Global Zero-Intersection Cable & Arched-Wire Solver:
   * Solves ALL arched jumper wires, PSU/AC/DMM silicone leads, and RIGOL CH1..4 BNC coax cables TOGETHER
   * against EACH OTHER (`minDist >= r_i + r_j + 1.2 mm`) and against EVERY component body, instrument
   * chassis, and two-tier vertical probe barrel 3D AABB!
   *
   * Guarded by topology & obstacle signatures -> runs ONLY when wires/leads/components/instruments change
   * (0 per-frame overhead during orbit/idle/simulation ticks -> locked 60 FPS!).
   */
  resolveGlobalCableCollisions(force = false): void {
    const sceneObstacles = this.obstacleProvider?.() ?? [];
    const obsSig = computeObstacleSignature(sceneObstacles);
    if (!force && !this.globalCablesDirty && obsSig === this.lastGlobalObstacleSig) {
      return;
    }
    this.globalCablesDirty = false;
    this.lastGlobalObstacleSig = obsSig;

    const curves: SceneCableCurveInput[] = [];
    const allObstacles: Aabb3[] = [...sceneObstacles];
    const archedEntries = new Map<string, ManagedWire>();
    const probeEntries = new Map<string, ManagedRigolProbe>();
    const leadEntries = new Map<string, ManagedBenchLead>();

    for (const entry of this.managed.values()) {
      if (entry.style !== 'arched') continue;
      // Re-evaluate high-clearance initial arch apex against the latest scene obstacles so newly
      // placed/moved tall components or scene objects immediately lift existing arches cleanly overhead!
      const freshCurve = buildArchedWireCurve(
        entry.p1,
        entry.p2,
        entry.customArchHeight,
        sceneObstacles
      );
      entry.initialCurvePts = sampleCurveToPoints3(freshCurve, 19);
      if (entry.initialCurvePts.length < 2) continue;

      const curveId = `wire:${entry.id}`;
      archedEntries.set(curveId, entry);
      curves.push({
        id: curveId,
        kind: 'arched-wire',
        points: entry.initialCurvePts,
        radius: ARCHED_WIRE_RADIUS,
        pinStartCount: 1,
        pinEndCount: 1,
        minY: Math.max(entry.p1.y, entry.p2.y) + DUPONT_BOOT_HEIGHT + 0.0018,
      });
    }

    for (const probe of this.activeRigolProbes) {
      for (const ob of probe.probeObstacles) allObstacles.push(ob);
      probeEntries.set(probe.id, probe);
      curves.push({
        id: probe.id,
        kind: 'rigol-probe',
        points: probe.initialPts,
        radius: probe.radius,
        pinStartCount: 1,
        pinEndCount: 1,
        minY: probe.minY,
        ignoreObstacleIds: probe.probeObstacles.map((o) => o.id!).filter(Boolean),
      });
    }

    for (const lead of this.activeBenchLeads) {
      for (const ob of lead.probeObstacles) allObstacles.push(ob);
      leadEntries.set(lead.id, lead);
      curves.push({
        id: lead.id,
        kind: lead.kind,
        points: lead.initialPts,
        radius: lead.radius,
        pinStartCount: 1,
        pinEndCount: 1,
        minY: lead.minY,
        ignoreObstacleIds: lead.probeObstacles.map((o) => o.id!).filter(Boolean),
      });
    }

    if (curves.length === 0) return;

    let solved = resolveCableAndWireCollisions({
      curves,
      obstacles: allObstacles,
      minAirGapM: 0.0018,
      obstacleGapM: 0.0022,
      maxIterations: 48,
    });

    // Verify centripetal Catmull-Rom sampled curves; if any dense crossing or tall sensor edge has a tiny
    // chord graze, run up to 3 smooth-preserving hard-projection polish passes (skipFinalSmooth: true) at full 30-seg density!
    for (let polish = 0; polish < 3; polish++) {
      const splineCheck = measureSceneWireClearances({
        curves: solved.curves.map((rc) => {
          const vecs = rc.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
          const c = new THREE.CatmullRomCurve3(vecs, false, 'centripetal');
          return {
            id: rc.id,
            kind: rc.kind,
            points: sampleCurveToPoints3(c, 30),
            radius: rc.radius,
            ignoreObstacleIds: curves.find((k) => k.id === rc.id)?.ignoreObstacleIds,
          };
        }),
        obstacles: allObstacles,
      });
      if (splineCheck.passedZeroIntersection) break;
      const denseCurves: SceneCableCurveInput[] = solved.curves.map((rc) => {
        const orig = curves.find((c) => c.id === rc.id)!;
        const vecs = rc.points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
        const c = new THREE.CatmullRomCurve3(vecs, false, 'centripetal');
        return {
          ...orig,
          points: sampleCurveToPoints3(c, Math.max(30, rc.points.length)),
        };
      });
      solved = resolveCableAndWireCollisions({
        curves: denseCurves,
        obstacles: allObstacles,
        minAirGapM: 0.002,
        obstacleGapM: 0.0022,
        maxIterations: 48,
        skipFinalSmooth: true,
      });
    }

    for (const res of solved.curves) {
      const arched = archedEntries.get(res.id);
      if (arched) {
        const built = buildTubeFromSolvedPoints(
          res.points,
          ARCHED_WIRE_RADIUS,
          ARCHED_TUBULAR_SEGS,
          ARCHED_RADIAL_SEGS
        );
        arched.solvedCurvePts = built.sampledPts;
        built.geometry.computeBoundingBox();
        arched.tubeMesh.geometry.dispose();
        arched.tubeMesh.geometry = built.geometry;
        if (built.geometry.boundingBox) {
          arched.worldBox
            .copy(built.geometry.boundingBox)
            .expandByPoint(arched.p1)
            .expandByPoint(arched.p2)
            .expandByScalar(0.0016);
        }
        continue;
      }

      const probe = probeEntries.get(res.id);
      if (probe) {
        const built = buildTubeFromSolvedPoints(
          res.points,
          probe.radius,
          probe.tubularSegments,
          probe.radialSegments
        );
        probe.solvedPts = built.sampledPts;
        probe.cableMesh.geometry.dispose();
        probe.cableMesh.geometry = built.geometry;
        continue;
      }

      const lead = leadEntries.get(res.id);
      if (lead) {
        const built = buildTubeFromSolvedPoints(
          res.points,
          lead.radius,
          lead.tubularSegments,
          lead.radialSegments
        );
        lead.solvedPts = built.sampledPts;
        lead.cableMesh.geometry.dispose();
        lead.cableMesh.geometry = built.geometry;
      }
    }
  }

  /**
   * Exact DuPont boot cylinder clearance audit (`h = 11.2 mm`, `r = 1.075 mm`) against ALL breadboard
   * components via the canonical manifest-calibrated `checkWireEndpointCollision` engine!
   */
  auditDupontBootClearances(): ObstacleCollisionRecord[] {
    const state = useStudioStore.getState();
    const hits: ObstacleCollisionRecord[] = [];
    if (state.components.length === 0) return hits;

    for (const entry of this.managed.values()) {
      if (entry.style !== 'arched') continue;
      const endpoints: Array<{ ep: WireEndpoint; pt: THREE.Vector3; tag: string }> = [
        { ep: entry.startEp, pt: entry.p1, tag: 'start' },
        { ep: entry.endEp, pt: entry.p2, tag: 'end' },
      ];
      for (const item of endpoints) {
        const col = checkWireEndpointCollision(item.ep, state.components, state.modules, 'arched');
        if (!col.blocked) continue;
        for (const h of col.hits) {
          hits.push({
            curveId: `wire:${entry.id}:boot-${item.tag}`,
            obstacleId: h.id,
            minSurfaceGapM: -DUPONT_BOOT_RADIUS,
            point: {
              x: item.pt.x,
              y: item.pt.y + DUPONT_BOOT_HEIGHT * 0.5,
              z: item.pt.z,
            },
          });
        }
      }
    }
    return hits;
  }

  /** Pure mathematical Zero-Intersection clearance audit across ALL active scene wires, leads, probes & DuPont boots */
  auditSceneWireClearances(): SceneClearanceReport {
    const curves: ClearanceCurveSample[] = [];
    const obstacles: Aabb3[] = [...(this.obstacleProvider?.() ?? [])];

    for (const entry of this.managed.values()) {
      if (entry.style === 'routed') {
        const pts = entry.rawRoutedPts ?? entry.polyline;
        if (pts.length >= 2) {
          curves.push({
            id: `wire:${entry.id}`,
            kind: 'flat-wire',
            points: pts,
            radius: ROUTED_WIRE_RADIUS,
          });
        }
      } else {
        const pts = entry.solvedCurvePts ?? entry.initialCurvePts;
        if (pts && pts.length >= 2) {
          curves.push({
            id: `wire:${entry.id}`,
            kind: 'arched-wire',
            points: pts,
            radius: ARCHED_WIRE_RADIUS,
          });
        }
      }
    }

    for (const probe of this.activeRigolProbes) {
      for (const ob of probe.probeObstacles) obstacles.push(ob);
      curves.push({
        id: probe.id,
        kind: 'rigol-probe',
        points: probe.solvedPts,
        radius: probe.radius,
        ignoreObstacleIds: probe.probeObstacles.map((o) => o.id!).filter(Boolean),
      });
    }

    for (const lead of this.activeBenchLeads) {
      for (const ob of lead.probeObstacles) obstacles.push(ob);
      curves.push({
        id: lead.id,
        kind: lead.kind,
        points: lead.solvedPts,
        radius: lead.radius,
        ignoreObstacleIds: lead.probeObstacles.map((o) => o.id!).filter(Boolean),
      });
    }

    const report = measureSceneWireClearances({ curves, obstacles });
    const bootHits = this.auditDupontBootClearances();
    if (bootHits.length > 0) {
      let minObsGap = report.minObstacleSurfaceGapM;
      for (const h of bootHits) {
        if (h.minSurfaceGapM < minObsGap) minObsGap = h.minSurfaceGapM;
      }
      return {
        ...report,
        minObstacleSurfaceGapM: minObsGap,
        obstacleIntersections: [...report.obstacleIntersections, ...bootHits],
        passedZeroIntersection: false,
      };
    }
    return report;
  }

  private clearGroupMeshes(group: THREE.Group): void {
    const sharedMats = new Set<THREE.Material>([
      this.coaxMat,
      this.probeChromeMat,
      this.probeBodyMat,
      this.dupontBootMat,
      this.tinnedPinMat,
      this.handleMat,
      this.handleHoverMat,
    ]);
    const disposedMats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !sharedMats.has(m) && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  /** Advance 60fps wire seat spring & subtle X-Ray glow pulse; returns true if shadow-casting wires moved */
  update(dt: number): boolean {
    this.pulseTime += dt;
    let moved = false;
    let routedSeatMoved = false;
    let routedSettled = false;
    let archedSeatMoved = false;

    for (const entry of this.managed.values()) {
      if (entry.seatAnim < 1) {
        moved = true;
        entry.seatAnim = Math.min(1, entry.seatAnim + dt * 5.4);
        const u = entry.seatAnim;
        const damped = Math.exp(-u * 6.2) * Math.cos(u * Math.PI * 1.8);
        entry.root.position.y = u >= 1 ? 0 : 0.0055 * damped;
        if (entry.style === 'routed') {
          routedSeatMoved = true;
          if (u >= 1) {
            entry.root.updateMatrixWorld(true);
            routedSettled = true;
          }
        } else {
          archedSeatMoved = true;
        }
      }
    }

    if (this.powerShortedWireIds.size > 0) {
      this.wirePowerShortMat.emissiveIntensity = 0.55 + 0.55 * Math.sin(this.pulseTime * 9.5);
    }
    if (this.highlightedWireIds.size > 0) {
      const xrayPulse = 0.52 + 0.32 * Math.sin(this.pulseTime * 5.8);
      if (this.highlightIsShort) {
        this.wireXrayShortMat.emissiveIntensity = xrayPulse;
      } else {
        this.wireXrayMat.emissiveIntensity = xrayPulse;
      }
    }

    if (routedSeatMoved) {
      this.rebuildRoutedPinInstances();
    }
    if (routedSettled) {
      this.rebuildRoutedColorBatches();
      this.refreshWireHighlights();
    }
    if (archedSeatMoved) {
      this.rebuildArchedHardwareInstances();
    }

    if (this.powerShortedLeadMats.length > 0) {
      const pulse = 0.52 + 0.58 * Math.sin(this.pulseTime * 9.5);
      for (const m of this.powerShortedLeadMats) {
        m.emissiveIntensity = pulse;
      }
    }

    return moved;
  }

  hasActivePulse(): boolean {
    return (
      this.powerShortedWireIds.size > 0 ||
      this.powerShortedLeadMats.length > 0 ||
      this.highlightedWireIds.size > 0
    );
  }

  dispose(): void {
    for (const entry of this.managed.values()) {
      this.disposeManagedWire(entry);
    }
    this.managed.clear();
    this.clearRoutedColorBatches();
    if (this.routedPinsInstanced) {
      this.wiresGroup.remove(this.routedPinsInstanced);
      this.routedPinsInstanced.dispose();
      this.routedPinsInstanced = null;
      this.routedPinsCapacity = 0;
    }
    if (this.archedBootsInstanced) {
      this.wiresGroup.remove(this.archedBootsInstanced);
      this.archedBootsInstanced.dispose();
      this.archedBootsInstanced = null;
    }
    if (this.archedCollarsInstanced) {
      this.wiresGroup.remove(this.archedCollarsInstanced);
      this.archedCollarsInstanced.dispose();
      this.archedCollarsInstanced = null;
    }
    if (this.archedPinsInstanced) {
      this.wiresGroup.remove(this.archedPinsInstanced);
      this.archedPinsInstanced.dispose();
      this.archedPinsInstanced = null;
    }
    this.archedHwCapacity = 0;
    this.archedBootInstanceWireIds.length = 0;
    for (const mat of this.wirePaletteMats.values()) {
      mat.dispose();
    }
    this.wirePaletteMats.clear();
    this.wirePowerShortMat.dispose();
    this.wireXrayMat.dispose();
    this.wireXrayShortMat.dispose();
    this.wireSelectedMat.dispose();
    this.clearDraftPreview();
    this.clearGroupMeshes(this.probesGroup);
    this.clearGroupMeshes(this.probePreviewGroup);
    this.clearGroupMeshes(this.benchLeadsGroup);
    this.clearGroupMeshes(this.benchLeadPreviewGroup);
    this.activeRigolProbes = [];
    this.activeBenchLeads = [];
    this.obstacleProvider = null;
    this.powerShortedLeadMats = [];
    this.dupontBootGeo.dispose();
    this.dupontCollarGeo.dispose();
    this.pinTipGeo.dispose();
    this.handleGeo.dispose();
    this.dupontBootMat.dispose();
    this.tinnedPinMat.dispose();
    this.handleMat.dispose();
    this.handleHoverMat.dispose();
    this.coaxMat.dispose();
    this.probeChromeMat.dispose();
    this.probeBodyMat.dispose();
    this.group.parent?.remove(this.group);
  }
}
