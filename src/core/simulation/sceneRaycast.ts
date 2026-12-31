/**
 * CircuitLoft — Phase 14 Pure-Math 3D Ultrasonic Scene Raycaster
 *
 * Computes exact physical distance (2..400 cm) from any HC-SR04 ultrasonic sensor
 * to the nearest PlacedSceneObject (cube, cuboid, sphere, cylinder, wall) in its
 * forward +Z acoustic beam — returning `null` (Out of Range / بدون مانع) when NO
 * physical scene object intersects the sensor beam!
 *
 * Pure TypeScript math (ZERO Three.js runtime dependency so `sim-engine` stays fast & Node-testable).
 */

import { DEFAULT_BREADBOARD_CONFIG, getBreadboardConfig, getHoleWorldPosition } from '../breadboardGeometry';
import type { BenchModule, PlacedComponent, PlacedSceneObject } from '../types';

export const HCSR04_MIN_RANGE_CM = 2.0;
export const HCSR04_MAX_RANGE_CM = 400.0;

export interface UltrasonicRaycastHit {
  objectId: string;
  label: string;
  distanceCm: number;
  distanceM: number;
  hitPoint: [number, number, number];
}

export interface UltrasonicSensorPose {
  /** World origin of the HC-SR04 transducer front face (meters) */
  origin: [number, number, number];
  /** Normalized horizontal forward beam unit vector [dx, dy, dz] */
  dir: [number, number, number];
  /** Normalized right unit vector perpendicular to dir on XZ plane */
  right: [number, number, number];
}

/**
 * Compute world origin & forward +Z beam vector of an HC-SR04 sensor placed
 * either on a breadboard (4 pins VCC/TRIG/ECHO/GND) or free-standing on the ESD mat.
 */
export function resolveHcsr04WorldPose(
  comp: PlacedComponent,
  modules: BenchModule[]
): UltrasonicSensorPose {
  // Compute sensor center on XZ plane from its breadboard pins or benchPos
  let cx = 0;
  let cy = 0.024; // breadboard top (9.5mm) + transducer acoustic axis (~14.5mm)
  let cz = 0.05;
  let totalYawRad = -(comp.rotationDeg * Math.PI) / 180;

  if (comp.benchPos) {
    cx = comp.benchPos[0];
    cz = comp.benchPos[1];
    cy = 0.016;
  } else if (comp.pins.length > 0) {
    const mod = modules.find((m) => m.id === comp.pins[0].boardId);
    if (mod) {
      let sumX = 0;
      let sumZ = 0;
      let count = 0;
      for (const p of comp.pins) {
        const wp = getHoleWorldPosition(mod, p.holeId);
        if (wp) {
          sumX += wp[0];
          sumZ += wp[2];
          count++;
        }
      }
      if (count > 0) {
        cx = sumX / count;
        cz = sumZ / count;
      } else {
        cx = mod.x;
        cz = mod.z;
      }
      totalYawRad = mod.rotationY - (comp.rotationDeg * Math.PI) / 180;
    }
  }

  // Forward +Z rotated around Y by totalYawRad: (sin(yaw), 0, cos(yaw))
  const dx = Math.sin(totalYawRad);
  const dz = Math.cos(totalYawRad);
  // Right +X rotated around Y by totalYawRad: (cos(yaw), 0, -sin(yaw))
  const rx = Math.cos(totalYawRad);
  const rz = -Math.sin(totalYawRad);

  // Offset origin 10mm forward to the front face of the twin ultrasonic barrels
  const barrelFrontOffsetM = 0.01;
  return {
    origin: [cx + dx * barrelFrontOffsetM, cy, cz + dz * barrelFrontOffsetM],
    dir: [dx, 0, dz],
    right: [rx, 0, rz],
  };
}

/** Ray-OBB (oriented bounding box) intersection in object local space -> returns hit distance t >= 0 or null */
function intersectRayOBB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  hx: number,
  hy: number,
  hz: number
): number | null {
  let tMin = -Infinity;
  let tMax = 1e9;

  const slabs: Array<[number, number, number]> = [
    [ox, dx, hx],
    [oy, dy, hy],
    [oz, dz, hz],
  ];
  for (const [o, d, h] of slabs) {
    if (Math.abs(d) < 1e-9) {
      if (o < -h || o > h) return null;
    } else {
      let t1 = (-h - o) / d;
      let t2 = (h - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return null;
    }
  }
  // If ray starts inside the OBB (tMin <= 0 && tMax >= 0), report hit at t = 0 (occluded!)
  if (tMax < 0) return null;
  return tMin >= 0 ? tMin : 0;
}

/** Ray-Sphere intersection centered at local origin with radius R */
function intersectRaySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  radius: number
): number | null {
  const b = ox * dx + oy * dy + oz * dz;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  if (t1 >= 0) return t1;
  const t2 = -b + sqrtD;
  return t2 >= 0 ? t2 : null;
}

/** Ray-Vertical-Cylinder intersection centered at local origin (radius R, half-height hy along Y) */
function intersectRayCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  radius: number,
  hy: number
): number | null {
  let bestT: number | null = null;

  // Curved side surface: (ox + t*dx)^2 + (oz + t*dz)^2 = R^2
  const a = dx * dx + dz * dz;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - radius * radius;
  if (a > 1e-9) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      for (const t of [(-b - sqrtD) / (2 * a), (-b + sqrtD) / (2 * a)]) {
        if (t >= 0) {
          const yHit = oy + t * dy;
          if (yHit >= -hy && yHit <= hy) {
            if (bestT === null || t < bestT) bestT = t;
          }
        }
      }
    }
  }

  // Top and bottom flat caps (y = ±hy)
  if (Math.abs(dy) > 1e-9) {
    for (const capY of [-hy, hy]) {
      const t = (capY - oy) / dy;
      if (t >= 0) {
        const xHit = ox + t * dx;
        const zHit = oz + t * dz;
        if (xHit * xHit + zHit * zHit <= radius * radius) {
          if (bestT === null || t < bestT) bestT = t;
        }
      }
    }
  }

  return bestT;
}

/** Intersect a single world-space ray with a single PlacedSceneObject */
function intersectRayWithSceneObject(
  origin: [number, number, number],
  dir: [number, number, number],
  obj: PlacedSceneObject
): number | null {
  const [w, h, d] = obj.dimensionsM;
  const hx = Math.max(0.001, w * 0.5);
  const hy = Math.max(0.001, h * 0.5);
  const hz = Math.max(0.001, d * 0.5);

  // Object center in world space (obj.y is bottom face resting on ESD mat)
  const objCx = obj.x;
  const objCy = obj.y + hy;
  const objCz = obj.z;

  // Transform ray origin & direction into object's local Y-rotated frame
  const rx = origin[0] - objCx;
  const ry = origin[1] - objCy;
  const rz = origin[2] - objCz;

  const cosY = Math.cos(-obj.rotationY);
  const sinY = Math.sin(-obj.rotationY);

  const lox = rx * cosY + rz * sinY;
  const loy = ry;
  const loz = -rx * sinY + rz * cosY;

  const ldx = dir[0] * cosY + dir[2] * sinY;
  const ldy = dir[1];
  const ldz = -dir[0] * sinY + dir[2] * cosY;

  if (obj.shape === 'sphere') {
    const r = Math.max(hx, hy, hz);
    return intersectRaySphere(lox, loy, loz, ldx, ldy, ldz, r);
  }
  if (obj.shape === 'cylinder') {
    const r = Math.max(hx, hz);
    return intersectRayCylinder(lox, loy, loz, ldx, ldy, ldz, r, hy);
  }
  // 'cube' | 'cuboid' | 'wall' -> exact OBB intersection
  return intersectRayOBB(lox, loy, loz, ldx, ldy, ldz, hx, hy, hz);
}

/**
 * Cast a realistic 15° HC-SR04 ultrasonic beam fan (central axis + twin-transducer offsets & ±7.5°/±14° cone rays)
 * against all PlacedSceneObjects.
 *
 * Returns exact closest physical hit in [2.0 .. 400.0] cm, or `null` when NO object is in front!
 */
export function raycastUltrasonicToSceneObjects(
  comp: PlacedComponent,
  modules: BenchModule[],
  sceneObjects: PlacedSceneObject[]
): UltrasonicRaycastHit | null {
  if (!sceneObjects || sceneObjects.length === 0) return null;

  const pose = resolveHcsr04WorldPose(comp, modules);
  const [ox, oy, oz] = pose.origin;
  const [dx, , dz] = pose.dir;
  const [rx, , rz] = pose.right;

  // Sample realistic ultrasonic beam cone: center ray + slight horizontal/angle spread (±12mm barrels, ±12° cone)
  const lateralOffsets = [0, -0.012, 0.012];
  const yawSpreadDegs = [0, -6, 6, -12, 12];
  const pitchSpreadDegs = [0, -5, 5];

  let bestHit: UltrasonicRaycastHit | null = null;
  let bestDistM = HCSR04_MAX_RANGE_CM / 100;

  for (const obj of sceneObjects) {
    // Floating cursor flashlight hovers above the breadboard and should not interrupt horizontal sonar
    if (obj.shape === 'light-cursor') continue;
    for (const lat of lateralOffsets) {
      const rayOrigin: [number, number, number] = [ox + rx * lat, oy, oz + rz * lat];
      for (const yawDeg of yawSpreadDegs) {
        const yawRad = (yawDeg * Math.PI) / 180;
        const cY = Math.cos(yawRad);
        const sY = Math.sin(yawRad);
        const hdx = dx * cY + rx * sY;
        const hdz = dz * cY + rz * sY;

        for (const pitchDeg of pitchSpreadDegs) {
          const pitchRad = (pitchDeg * Math.PI) / 180;
          const cP = Math.cos(pitchRad);
          const sP = Math.sin(pitchRad);
          const rayDir: [number, number, number] = [hdx * cP, sP, hdz * cP];

          const t = intersectRayWithSceneObject(rayOrigin, rayDir, obj);
          if (t !== null && t >= HCSR04_MIN_RANGE_CM / 100 && t <= bestDistM) {
            bestDistM = t;
            bestHit = {
              objectId: obj.id,
              label: obj.label,
              distanceM: t,
              distanceCm: Number((t * 100).toFixed(1)),
              hitPoint: [
                rayOrigin[0] + rayDir[0] * t,
                rayOrigin[1] + rayDir[1] * t,
                rayOrigin[2] + rayDir[2] * t,
              ],
            };
          }
        }
      }
    }
  }

  return bestHit;
}

// ==================== PHASE 54: 3D OPTICAL LIGHT SOURCE -> LDR COUPLING & SHADOW OCCLUSION ====================

export const OPTICAL_LDR_REF_DISTANCE_M = 0.04;
export const OPTICAL_SHADOW_OCCLUSION_FACTOR = 0.08;
export const OPTICAL_DEFAULT_BENCH_AMBIENT_LUX = 10;

export interface OpticalShadowCheckResult {
  occluded: boolean;
  factor: number;
  blockerId: string | null;
}

export interface OpticalLdrIrradianceResult {
  effectiveLux: number;
  ambientLux: number;
  lightContributionLux: number;
  occludedByIds: string[];
  activeLightCount: number;
}

/** Resolve exact 3D world position (meters) of a GL5528 LDR photoresistor's light-sensitive face */
export function resolveLdrWorldPosition(
  comp: PlacedComponent,
  modules: ReadonlyArray<BenchModule>
): [number, number, number] {
  if (comp.benchPos) {
    return [comp.benchPos[0], 0.009, comp.benchPos[1]];
  }
  const topY = getBreadboardConfig().topSurfaceY || DEFAULT_BREADBOARD_CONFIG.topSurfaceY;
  const ldrFaceY = topY + 0.007;

  if (comp.pins.length > 0 && modules.length > 0) {
    let sumX = 0;
    let sumZ = 0;
    let count = 0;
    for (const p of comp.pins) {
      const mod = modules.find((m) => m.id === p.boardId);
      if (!mod) continue;
      const wp = getHoleWorldPosition(mod, p.holeId);
      if (wp) {
        sumX += wp[0];
        sumZ += wp[2];
        count++;
      }
    }
    if (count > 0) {
      return [sumX / count, ldrFaceY, sumZ / count];
    }
    const fallbackMod = modules.find((m) => m.id === comp.pins[0].boardId);
    if (fallbackMod) {
      return [fallbackMod.x, ldrFaceY, fallbackMod.z];
    }
  }
  return [0, ldrFaceY, 0];
}

/** Resolve exact 3D world emission center (meters) of a candle flame or cursor flashlight LED lens */
export function resolveLightSourceEmissionPoint(
  obj: PlacedSceneObject
): [number, number, number] {
  if (obj.shape === 'light-candle') {
    const h = Math.max(0.012, obj.dimensionsM[1]);
    return [obj.x, obj.y + h * 0.86, obj.z];
  }
  // Cursor flashlight: LED lens sits right at (obj.x, obj.y, obj.z) aiming downward onto the bench
  return [obj.x, Math.max(0.014, obj.y), obj.z];
}

/**
 * Pure-math segment occlusion check from a 3D light emission point to an LDR face against all
 * solid physical scene objects (`cube`, `cuboid`, `sphere`, `cylinder`, `wall`).
 * When any solid object intersects the light-to-LDR segment, returns `factor = 0.08` (real shadow!).
 */
export function computeOpticalShadowOcclusion(
  from: [number, number, number],
  to: [number, number, number],
  sceneObjects: ReadonlyArray<PlacedSceneObject>,
  ignoreObjectId?: string
): OpticalShadowCheckResult {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const segLen = Math.hypot(dx, dy, dz);
  if (segLen < 1e-4) {
    return { occluded: false, factor: 1.0, blockerId: null };
  }
  const dir: [number, number, number] = [dx / segLen, dy / segLen, dz / segLen];

  for (const obj of sceneObjects) {
    if (obj.id === ignoreObjectId) continue;
    if (obj.shape === 'light-candle' || obj.shape === 'light-cursor') continue;

    const t = intersectRayWithSceneObject(from, dir, obj);
    // Treat t === 0 (ray origin inside opaque blocker OBB) as occluded too!
    if (t !== null && t >= 0 && t < segLen - 0.0015) {
      return {
        occluded: true,
        factor: OPTICAL_SHADOW_OCCLUSION_FACTOR,
        blockerId: obj.id,
      };
    }
  }
  return { occluded: false, factor: 1.0, blockerId: null };
}

/**
 * Compute live physical illuminance (`effectiveLux` in [1..1000]) falling on a GL5528 LDR from
 * all enabled 3D workbench light sources (`obj-light-candle`, `obj-light-cursor`) using:
 *   E_LDR = E_ambient + sum_k (I_k * (d_ref^2 / (d_k^2 + d_ref^2)) * dirFactor_k * occlusion_k)
 *
 * Returns `null` when NO 3D light source object exists on the bench so all legacy LDR circuits
 * and tests continue using manual datasheet/iotConfig `lightLux` untouched.
 */
export function computeOpticalLdrEffectiveLux(
  comp: PlacedComponent,
  modules: ReadonlyArray<BenchModule>,
  sceneObjects: ReadonlyArray<PlacedSceneObject>,
  candleLightScaleById?: Readonly<Record<string, number>>
): OpticalLdrIrradianceResult | null {
  if (!sceneObjects || sceneObjects.length === 0) return null;

  let hasAnyLightObj = false;
  for (let i = 0; i < sceneObjects.length; i++) {
    const sh = sceneObjects[i].shape;
    if (sh === 'light-candle' || sh === 'light-cursor') {
      hasAnyLightObj = true;
      break;
    }
  }
  if (!hasAnyLightObj) return null;

  // Use the EXACT SAME ambient baseline as computeLdrResistanceOhms (iotConfig.lightLux ?? params15.lightLux ?? 100)
  // so adding a lit candle NEVER drops lux below baseline and turning it off cleanly returns to baseline!
  const rawAmbient =
    typeof comp.iotConfig?.lightLux === 'number' && Number.isFinite(comp.iotConfig.lightLux)
      ? comp.iotConfig.lightLux
      : typeof comp.params15?.lightLux === 'number' && Number.isFinite(comp.params15.lightLux)
        ? comp.params15.lightLux
        : 100;
  const manualAmbient = Math.max(1, Math.min(1000, rawAmbient));

  const ldrPos = resolveLdrWorldPosition(comp, modules);
  const dRefSq = OPTICAL_LDR_REF_DISTANCE_M * OPTICAL_LDR_REF_DISTANCE_M;

  let lightContributionLux = 0;
  let activeLightCount = 0;
  const occludedByIds: string[] = [];

  for (let i = 0; i < sceneObjects.length; i++) {
    const obj = sceneObjects[i];
    if (obj.shape !== 'light-candle' && obj.shape !== 'light-cursor') continue;
    if (obj.lightEnabled === false) continue;

    activeLightCount++;
    const defaultI = obj.shape === 'light-cursor' ? 900 : 350;
    const rawI =
      typeof obj.lightIntensityLux === 'number' && Number.isFinite(obj.lightIntensityLux)
        ? obj.lightIntensityLux
        : defaultI;
    const intensityLux = Math.max(50, Math.min(1000, rawI));

    const emitPos = resolveLightSourceEmissionPoint(obj);
    const dx = ldrPos[0] - emitPos[0];
    const dy = ldrPos[1] - emitPos[1];
    const dz = ldrPos[2] - emitPos[2];
    const distSq = dx * dx + dy * dy + dz * dz;
    const dist = Math.sqrt(distSq);

    const distFactor = dRefSq / (distSq + dRefSq);

    let dirFactor = 1.0;
    if (obj.shape === 'light-cursor') {
      // Directional downward spotlight cone from penlight lens: peak directly underneath, natural radial falloff
      if (dist > 1e-4) {
        const cosTheta = (emitPos[1] - ldrPos[1]) / dist;
        dirFactor = cosTheta <= 0 ? 0.05 : Math.pow(Math.min(1, cosTheta), 3.2);
      }
    }

    const shadow = computeOpticalShadowOcclusion(emitPos, ldrPos, sceneObjects, obj.id);
    if (shadow.occluded && shadow.blockerId) {
      occludedByIds.push(shadow.blockerId);
    }

    const windScale =
      obj.shape === 'light-candle' && candleLightScaleById && candleLightScaleById[obj.id] !== undefined
        ? Math.max(0, Math.min(1, candleLightScaleById[obj.id]))
        : 1.0;

    lightContributionLux += intensityLux * distFactor * dirFactor * shadow.factor * windScale;
  }

  const effectiveLux = Math.max(1, Math.min(1000, manualAmbient + lightContributionLux));
  return {
    effectiveLux,
    ambientLux: manualAmbient,
    lightContributionLux,
    occludedByIds,
    activeLightCount,
  };
}
