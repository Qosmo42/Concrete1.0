/**
 * CircuitLoft — Power Electronics Thermal Cooling Pads, Miniature BLDC Cooling Fans
 * & Aerodynamic Candle Wind-Extinguishing Physics
 *
 * Pure, deterministic, 0-Three.js-dependency physics shared by:
 *  - `mnaEngine.ts` (fan electrical startup/RPM, forced-convection R_th cooling & LDR candle wind flicker)
 *  - `workbenchCollision.ts` (fan-on-cooling-pad mounting clearance & heatsink proximity)
 *  - `ComponentRig.ts` & `phase14Visuals.ts` (3D mounted fan elevation, blade RPM & airflow streaks)
 *  - `SceneObjectController.ts` (live candle flame wind-bending, sputtering, blowout & rising smoke)
 */

import { getHoleWorldPosition } from './breadboardGeometry';
import type { BenchModule, PlacedComponent, PlacedSceneObject } from './types';
import type { MotorVisualState } from './contracts';

export const COOLING_PAD_IDS = ['cool-pad-to220', 'cool-pad-board'] as const;
export type CoolingPadCatalogId = (typeof COOLING_PAD_IDS)[number];

export const COOLING_FAN_IDS = [
  'fan-mini-2010-5v',
  'fan-mini-3010-5v',
  'motor-bldc-fan-12v',
] as const;
export type CoolingFanCatalogId = (typeof COOLING_FAN_IDS)[number];

/** Top silicone thermal deck elevation of `cool-pad-board` (12.0 mm above ESD mat) */
export const COOL_PAD_BOARD_TOP_Y = 0.012;

/** Wind-ratio threshold at which a lit candle flame begins sputtering out & extinguishes */
export const CANDLE_BLOWOUT_WIND_THRESHOLD = 0.85;

export interface CoolingPadSpec {
  catalogId: CoolingPadCatalogId;
  sizeClass: 'transistor' | 'board';
  /** Effective thermal resistance multiplier (passive natural convection, e.g. 0.44 = -56% R_th) */
  passiveRthFactor: number;
  /** Minimum effective thermal resistance multiplier under full fan forced convection */
  activeFanRthFactor: number;
  /** Extra thermal mass multiplier from aluminum heatsink body */
  cThMultiplier: number;
  /** Horizontal thermal coupling reach on bench/breadboard (meters) */
  coolingRadiusM: number;
  /** Half-extents on ESD mat (meters) for fan docking check */
  halfWidthM: number;
  halfDepthM: number;
  /** Top deck elevation if fans can mount directly on top (meters) */
  topMountY: number;
  /** Recommended companion fan catalog ID for 1-click Attach Fan */
  defaultCompanionFanId: CoolingFanCatalogId;
}

export interface CoolingFanSpec {
  catalogId: CoolingFanCatalogId;
  sizeMm: number;
  ratedVoltageV: number;
  startupVoltageV: number;
  runResistanceOhm: number;
  idleRpm: number;
  ratedRpm: number;
  maxRpm: number;
  /** Dimensionless peak airflow jet strength at rated RPM (higher = stronger wind & farther candle blowout) */
  airflowStrength: number;
  /** Effective axial jet range (meters) where wind decays to zero */
  jetRangeM: number;
  /** Half-cone spread angle of the exhaust jet (degrees) */
  jetHalfAngleDeg: number;
  /** Center height of fan impeller above its base (meters) */
  hubCenterY: number;
  /** Impeller blade tip radius (meters) */
  impellerRadiusM: number;
}

export const COOLING_PAD_SPECS: Record<CoolingPadCatalogId, CoolingPadSpec> = {
  'cool-pad-to220': {
    catalogId: 'cool-pad-to220',
    sizeClass: 'transistor',
    passiveRthFactor: 0.44,
    activeFanRthFactor: 0.22,
    cThMultiplier: 2.8,
    coolingRadiusM: 0.044,
    halfWidthM: 0.0105,
    halfDepthM: 0.0085,
    topMountY: 0,
    defaultCompanionFanId: 'fan-mini-2010-5v',
  },
  'cool-pad-board': {
    catalogId: 'cool-pad-board',
    sizeClass: 'board',
    passiveRthFactor: 0.36,
    activeFanRthFactor: 0.16,
    cThMultiplier: 4.5,
    coolingRadiusM: 0.095,
    halfWidthM: 0.0402,
    halfDepthM: 0.0275,
    topMountY: COOL_PAD_BOARD_TOP_Y,
    defaultCompanionFanId: 'fan-mini-3010-5v',
  },
};

export const COOLING_FAN_SPECS: Record<CoolingFanCatalogId, CoolingFanSpec> = {
  'fan-mini-2010-5v': {
    catalogId: 'fan-mini-2010-5v',
    sizeMm: 20,
    ratedVoltageV: 5.0,
    startupVoltageV: 2.2,
    runResistanceOhm: 42,
    idleRpm: 2400,
    ratedRpm: 9500,
    maxRpm: 12500,
    airflowStrength: 0.96,
    jetRangeM: 0.20,
    jetHalfAngleDeg: 28,
    hubCenterY: 0.010,
    impellerRadiusM: 0.0084,
  },
  'fan-mini-3010-5v': {
    catalogId: 'fan-mini-3010-5v',
    sizeMm: 30,
    ratedVoltageV: 5.0,
    startupVoltageV: 2.0,
    runResistanceOhm: 30,
    idleRpm: 2000,
    ratedRpm: 7500,
    maxRpm: 10000,
    airflowStrength: 1.32,
    jetRangeM: 0.28,
    jetHalfAngleDeg: 30,
    hubCenterY: 0.015,
    impellerRadiusM: 0.0132,
  },
  'motor-bldc-fan-12v': {
    catalogId: 'motor-bldc-fan-12v',
    sizeMm: 40,
    ratedVoltageV: 12.0,
    startupVoltageV: 4.5,
    runResistanceOhm: 60,
    idleRpm: 1800,
    ratedRpm: 6000,
    maxRpm: 7500,
    airflowStrength: 1.75,
    jetRangeM: 0.40,
    jetHalfAngleDeg: 32,
    hubCenterY: 0.020,
    impellerRadiusM: 0.0178,
  },
};

export function isCoolingPadCatalogId(id: string): id is CoolingPadCatalogId {
  return id === 'cool-pad-to220' || id === 'cool-pad-board';
}

export function isCoolingFanCatalogId(id: string): id is CoolingFanCatalogId {
  return (
    id === 'fan-mini-2010-5v' ||
    id === 'fan-mini-3010-5v' ||
    id === 'motor-bldc-fan-12v'
  );
}

/** Compute BLDC cooling fan RPM from applied average DC voltage (reverse-polarity protected!) */
export function computeCoolingFanRpm(
  catalogId: CoolingFanCatalogId,
  voltageV: number,
  burnedOut = false
): { rpm: number; running: boolean; stalled: boolean; flowRatio: number } {
  const spec = COOLING_FAN_SPECS[catalogId];
  if (burnedOut || !Number.isFinite(voltageV) || voltageV <= 0.05) {
    return { rpm: 0, running: false, stalled: false, flowRatio: 0 };
  }
  if (voltageV < spec.startupVoltageV) {
    return { rpm: 0, running: false, stalled: voltageV > 0.2, flowRatio: 0 };
  }
  const span = Math.max(0.5, spec.ratedVoltageV - spec.startupVoltageV);
  const t = (voltageV - spec.startupVoltageV) / span;
  const rawRpm = spec.idleRpm + t * (spec.ratedRpm - spec.idleRpm);
  const rpm = Math.max(0, Math.min(spec.maxRpm, Math.round(rawRpm)));
  const flowRatio = Math.max(0, Math.min(1.45, rpm / spec.ratedRpm));
  return { rpm, running: rpm > 10, stalled: false, flowRatio };
}

/** Check whether bench coordinates `(x, z)` lie over a board-sized cooling pad's mounting deck */
export function isPointOverBoardCoolingPad(
  x: number,
  z: number,
  padComp: Pick<PlacedComponent, 'catalogId' | 'benchPos' | 'rotationDeg'>,
  marginM = 0.004
): boolean {
  if (padComp.catalogId !== 'cool-pad-board' || !padComp.benchPos) return false;
  const spec = COOLING_PAD_SPECS['cool-pad-board'];
  const [px, pz] = padComp.benchPos;
  const rotRad = ((padComp.rotationDeg ?? 0) * Math.PI) / 180;
  // Inverse rotation around +Y matching ComponentRig: local = R(-rot) * (world - pad)
  const dx = x - px;
  const dz = z - pz;
  const cos = Math.cos(rotRad);
  const sin = Math.sin(rotRad);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return (
    Math.abs(lx) <= spec.halfWidthM - marginM &&
    Math.abs(lz) <= spec.halfDepthM - marginM
  );
}

/**
 * Compute automatic vertical elevation (`Y` meters) for a cooling fan placed at `(x, z)`.
 * Fans placed directly over a `cool-pad-board` dock flush on top of its 12 mm blue silicone pad!
 */
export function computeFanMountElevationY(
  catalogId: string,
  x: number,
  z: number,
  components: ReadonlyArray<Pick<PlacedComponent, 'id' | 'catalogId' | 'benchPos' | 'rotationDeg'>>,
  excludeId?: string
): number {
  if (!isCoolingFanCatalogId(catalogId)) return 0;
  for (const c of components) {
    if (excludeId && c.id === excludeId) continue;
    if (isPointOverBoardCoolingPad(x, z, c, 0.002)) {
      return COOL_PAD_BOARD_TOP_Y;
    }
  }
  return 0;
}

/** Compute clean companion docking pose when user clicks "Attach Cooling Fan" on a cooling pad */
export function computeCompanionFanPose(
  padComp: Pick<PlacedComponent, 'catalogId' | 'benchPos' | 'rotationDeg'>,
  fanCatalogId?: CoolingFanCatalogId
): { catalogId: CoolingFanCatalogId; x: number; z: number; rotationDeg: 0 | 90 | 180 | 270 } | null {
  if (!isCoolingPadCatalogId(padComp.catalogId) || !padComp.benchPos) return null;
  const padSpec = COOLING_PAD_SPECS[padComp.catalogId];
  const chosenFan = fanCatalogId ?? padSpec.defaultCompanionFanId;
  const [px, pz] = padComp.benchPos;
  const rotDeg = ((((padComp.rotationDeg ?? 0) % 360) + 360) % 360) as 0 | 90 | 180 | 270;

  if (padComp.catalogId === 'cool-pad-board') {
    // Mount fan centered cleanly right on top of the 80×55mm thermal pad deck!
    return { catalogId: chosenFan, x: px, z: pz, rotationDeg: rotDeg };
  }

  // Transistor-sized TO-220 heatsink: dock compact fan right behind/facing the cooling fins!
  const rotRad = (rotDeg * Math.PI) / 180;
  // Heatsink front (+Z local) faces transistor; rear fins are at -Z local.
  // Place fan at local -Z (behind fins, offset 17mm) facing +Z (blowing straight through fins!)
  const offsetBack = -0.017;
  const fx = px + offsetBack * Math.sin(rotRad);
  const fz = pz + offsetBack * Math.cos(rotRad);
  return { catalogId: chosenFan, x: fx, z: fz, rotationDeg: rotDeg };
}

/** Forward exhaust unit vector `(dx, dz)` for a cooling fan oriented by `rotationDeg` (Three.js +Y rotation) */
export function getFanExhaustDirXZ(rotationDeg: number): [number, number] {
  const rad = (rotationDeg * Math.PI) / 180;
  // Matches ComponentRig: local (0, 0, +1) -> world (sin(rad), 0, cos(rad))
  return [Math.sin(rad), Math.cos(rad)];
}

/** Resolve world XZ coordinates of any placed component (bench-placed or breadboard-plugged) */
export function resolveComponentWorldXZ(
  comp: PlacedComponent,
  modules: ReadonlyArray<BenchModule>
): [number, number] | null {
  if (comp.benchPos) {
    return [comp.benchPos[0], comp.benchPos[1]];
  }
  if (!comp.pins || comp.pins.length === 0) return null;
  let sumX = 0;
  let sumZ = 0;
  let count = 0;
  for (const pin of comp.pins) {
    if (pin.boardId === '__comp__') continue;
    const mod = modules.find((m) => m.id === pin.boardId);
    if (!mod) continue;
    const pos = getHoleWorldPosition(mod, pin.holeId);
    if (!pos) continue;
    sumX += pos[0];
    sumZ += pos[2];
    count += 1;
  }
  if (count === 0) return null;
  return [sumX / count, sumZ / count];
}

/** Segment-vs-2D-AABB intersection test for obstacle wind-shielding (walls/blocks stop fan wind!) */
function segmentIntersectsBoxXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0.02;
  let tMax = 0.98;

  if (Math.abs(dx) < 1e-9) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let t1 = (minX - ax) / dx;
    let t2 = (maxX - ax) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-9) {
    if (az < minZ || az > maxZ) return false;
  } else {
    let t1 = (minZ - az) / dz;
    let t2 = (maxZ - az) / dz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

/** Evaluate directional airflow intensity (`0..2+`) from a single spinning fan at target world point `(tx, tz)` */
export function evaluateFanJetAtPoint(
  fanComp: PlacedComponent,
  fanRpm: number,
  tx: number,
  tz: number,
  sceneObjects: ReadonlyArray<PlacedSceneObject> = []
): { windRatio: number; dirX: number; dirZ: number; axialDistM: number } {
  if (!isCoolingFanCatalogId(fanComp.catalogId) || !fanComp.benchPos || fanRpm <= 40) {
    return { windRatio: 0, dirX: 0, dirZ: 0, axialDistM: Infinity };
  }
  const spec = COOLING_FAN_SPECS[fanComp.catalogId];
  const [fx, fz] = fanComp.benchPos;
  const [dirX, dirZ] = getFanExhaustDirXZ(fanComp.rotationDeg ?? 0);

  const rx = tx - fx;
  const rz = tz - fz;
  const axial = rx * dirX + rz * dirZ;
  if (axial <= 0.005 || axial >= spec.jetRangeM) {
    return { windRatio: 0, dirX, dirZ, axialDistM: axial };
  }

  const perp = Math.abs(rx * -dirZ + rz * dirX);
  const coneRadius =
    spec.impellerRadiusM * 1.15 + axial * Math.tan((spec.jetHalfAngleDeg * Math.PI) / 180);
  if (perp > coneRadius * 1.65) {
    return { windRatio: 0, dirX, dirZ, axialDistM: axial };
  }

  // Solid obstacle wind shielding (e.g. placing a wall/block between fan and candle blocks the gust!)
  let shieldFactor = 1.0;
  for (const obj of sceneObjects) {
    if (obj.shape === 'light-candle' || obj.shape === 'light-cursor') continue;
    const [w, h, d] = obj.dimensionsM;
    if (h < 0.014) continue;
    const cos = Math.abs(Math.cos(obj.rotationY));
    const sin = Math.abs(Math.sin(obj.rotationY));
    const halfX = (w * cos + d * sin) * 0.5;
    const halfZ = (w * sin + d * cos) * 0.5;
    if (
      segmentIntersectsBoxXZ(
        fx,
        fz,
        tx,
        tz,
        obj.x - halfX,
        obj.x + halfX,
        obj.z - halfZ,
        obj.z + halfZ
      )
    ) {
      shieldFactor = Math.min(shieldFactor, 0.08);
    }
  }

  const rpmRatio = Math.max(0, Math.min(1.45, fanRpm / spec.ratedRpm));
  const speedTerm = Math.pow(rpmRatio, 1.15);
  const distFrac = Math.max(0, 1 - axial / spec.jetRangeM);
  const axialTerm = Math.pow(distFrac, 1.25);
  const radialTerm = Math.exp(-2.1 * Math.pow(perp / Math.max(0.008, coneRadius), 2));

  const windRatio = spec.airflowStrength * speedTerm * axialTerm * radialTerm * shieldFactor;
  return { windRatio, dirX, dirZ, axialDistM: axial };
}

export interface ComponentThermalCoolingResult {
  /** Multiplier applied to component's `thermalResistanceCPerW` (`0.16..1.0`; lower = much cooler!) */
  rThMultiplier: number;
  /** Multiplier applied to component's `thermalCapacitanceJPerC` (`1.0..4.5`) */
  cThMultiplier: number;
  /** Normalized forced-convection airflow hitting component / its heatsink (`0..1.5`) */
  activeAirflowRatio: number;
  /** ID of nearest coupled cooling pad, if any */
  coupledPadId: string | null;
}

/**
 * Compute real passive + active forced-convection thermal cooling multipliers for ANY placed component
 * from nearby Cooling Pads (`cool-pad-to220`, `cool-pad-board`) and spinning BLDC Cooling Fans.
 */
export function computeComponentThermalCooling(
  comp: PlacedComponent,
  modules: ReadonlyArray<BenchModule>,
  allComponents: ReadonlyArray<PlacedComponent>,
  motorStates: Record<string, MotorVisualState> | undefined,
  sceneObjects: ReadonlyArray<PlacedSceneObject> = []
): ComponentThermalCoolingResult {
  if (isCoolingPadCatalogId(comp.catalogId) || isCoolingFanCatalogId(comp.catalogId)) {
    return { rThMultiplier: 1, cThMultiplier: 1, activeAirflowRatio: 0, coupledPadId: null };
  }

  const pos = resolveComponentWorldXZ(comp, modules);
  if (!pos) {
    return { rThMultiplier: 1, cThMultiplier: 1, activeAirflowRatio: 0, coupledPadId: null };
  }
  const [cx, cz] = pos;

  let bestRthMult = 1.0;
  let bestCthMult = 1.0;
  let bestAirflow = 0;
  let coupledPadId: string | null = null;

  // 1. Check nearby cooling pads (transistor TO-220 heatsinks + board-sized cooling pads)
  for (const pad of allComponents) {
    if (!isCoolingPadCatalogId(pad.catalogId) || !pad.benchPos) continue;
    const spec = COOLING_PAD_SPECS[pad.catalogId];
    const [px, pz] = pad.benchPos;
    const dist = Math.hypot(cx - px, cz - pz);
    if (dist > spec.coolingRadiusM) continue;

    // Proximity coupling strength (1.0 when within 55% of radius, smooth falloff to outer edge)
    const innerR = spec.coolingRadiusM * 0.55;
    const prox =
      dist <= innerR ? 1.0 : Math.max(0, 1 - (dist - innerR) / (spec.coolingRadiusM - innerR));

    // Check if any spinning fan is mounted onto or blowing onto this cooling pad!
    let padFanFlow = 0;
    for (const fan of allComponents) {
      if (!isCoolingFanCatalogId(fan.catalogId) || !fan.benchPos || fan.burnedOut) continue;
      const rpm = Math.abs(motorStates?.[fan.id]?.rpm ?? 0);
      if (rpm <= 40) continue;
      const fSpec = COOLING_FAN_SPECS[fan.catalogId];
      const flowNorm = Math.min(1.25, rpm / fSpec.ratedRpm);

      if (pad.catalogId === 'cool-pad-board' && isPointOverBoardCoolingPad(fan.benchPos[0], fan.benchPos[1], pad, -0.008)) {
        // Fan docked directly on top of the board cooling pad -> maximum forced convection!
        padFanFlow = Math.max(padFanFlow, flowNorm * 1.15);
      } else {
        const dFanPad = Math.hypot(fan.benchPos[0] - px, fan.benchPos[1] - pz);
        if (dFanPad <= spec.halfWidthM + 0.035) {
          padFanFlow = Math.max(padFanFlow, flowNorm * 0.95);
        } else {
          const jet = evaluateFanJetAtPoint(fan, rpm, px, pz, sceneObjects);
          padFanFlow = Math.max(padFanFlow, Math.min(1.2, jet.windRatio * 0.85));
        }
      }
    }

    const fanBlend = Math.min(1, padFanFlow);
    const padTargetRth =
      spec.passiveRthFactor + (spec.activeFanRthFactor - spec.passiveRthFactor) * fanBlend;
    const effRth = 1.0 - (1.0 - padTargetRth) * prox;
    const effCth = 1.0 + (spec.cThMultiplier - 1.0) * prox;

    if (effRth < bestRthMult) {
      bestRthMult = effRth;
      bestCthMult = Math.max(bestCthMult, effCth);
      bestAirflow = Math.max(bestAirflow, padFanFlow * prox);
      coupledPadId = pad.id;
    }
  }

  // 2. Direct forced-convection airflow from any spinning cooling fan pointed straight at the component
  let directWind = 0;
  for (const fan of allComponents) {
    if (!isCoolingFanCatalogId(fan.catalogId) || !fan.benchPos || fan.burnedOut) continue;
    const rpm = Math.abs(motorStates?.[fan.id]?.rpm ?? 0);
    if (rpm <= 40) continue;
    const jet = evaluateFanJetAtPoint(fan, rpm, cx, cz, sceneObjects);
    directWind += jet.windRatio;
  }
  if (directWind > 0.05) {
    const directRth = Math.max(0.46, 1.0 - Math.min(1.0, directWind * 0.55) * 0.54);
    bestRthMult = Math.min(bestRthMult, directRth);
    bestAirflow = Math.max(bestAirflow, directWind);
  }

  return {
    rThMultiplier: Number(Math.max(0.15, Math.min(1.0, bestRthMult)).toFixed(3)),
    cThMultiplier: Number(Math.max(1.0, bestCthMult).toFixed(2)),
    activeAirflowRatio: Number(bestAirflow.toFixed(3)),
    coupledPadId,
  };
}

export interface CandleWindState {
  /** Combined aerodynamic wind strength ratio at the candle flame (`>= 0.85` blows candle out!) */
  windRatio: number;
  /** Unit horizontal downwind direction `(dx, dz)` that the flame tilts toward */
  windDirX: number;
  windDirZ: number;
  /** Dominant blowing fan component ID, if any */
  dominantFanId: string | null;
  /** Flame downwind tilt angle in radians (`0 .. ~1.08 rad`) */
  flameBendRad: number;
  /** Dynamic light-output retention factor (`0.38 .. 1.0`) while wind bends/shrinks the flame */
  effectiveLightScale: number;
  /** True when wind exceeds the proportional blowout threshold (`windRatio >= 0.85`) */
  willExtinguish: boolean;
  /** Blowout progress accumulation rate (1/sec); reaches 1.0 to extinguish the candle */
  extinguishRatePerSec: number;
}

/**
 * Compute real-time wind strength, flame bend angle, light dimming, and proportional blowout rate
 * on a placed wax candle (`obj-light-candle`) from ALL active spinning cooling fans on the bench.
 */
export function computeCandleWindState(
  candle: Pick<PlacedSceneObject, 'x' | 'z' | 'lightEnabled'>,
  allComponents: ReadonlyArray<PlacedComponent>,
  motorStates: Record<string, MotorVisualState> | undefined,
  sceneObjects: ReadonlyArray<PlacedSceneObject> = []
): CandleWindState {
  if (candle.lightEnabled === false) {
    return {
      windRatio: 0,
      windDirX: 0,
      windDirZ: 0,
      dominantFanId: null,
      flameBendRad: 0,
      effectiveLightScale: 0,
      willExtinguish: false,
      extinguishRatePerSec: 0,
    };
  }

  let totalWind = 0;
  let vecX = 0;
  let vecZ = 0;
  let dominantFanId: string | null = null;
  let maxSingleWind = 0;

  for (const comp of allComponents) {
    if (!isCoolingFanCatalogId(comp.catalogId) || !comp.benchPos || comp.burnedOut) continue;
    const rpm = Math.abs(motorStates?.[comp.id]?.rpm ?? 0);
    if (rpm <= 40) continue;
    const jet = evaluateFanJetAtPoint(comp, rpm, candle.x, candle.z, sceneObjects);
    if (jet.windRatio <= 0.005) continue;
    totalWind += jet.windRatio;
    vecX += jet.dirX * jet.windRatio;
    vecZ += jet.dirZ * jet.windRatio;
    if (jet.windRatio > maxSingleWind) {
      maxSingleWind = jet.windRatio;
      dominantFanId = comp.id;
    }
  }

  const vecLen = Math.hypot(vecX, vecZ);
  const windDirX = vecLen > 1e-6 ? vecX / vecLen : 0;
  const windDirZ = vecLen > 1e-6 ? vecZ / vecLen : 0;

  // Smooth downwind flame tilt up to ~62° (`1.08 rad`)
  const bendNorm = Math.min(1, totalWind / 1.05);
  const flameBendRad = Math.pow(bendNorm, 0.85) * 1.08;

  // Light intensity dips proportionally under strong wind shear before blowing out
  const effectiveLightScale = Math.max(0.38, 1.0 - Math.min(1, totalWind / 1.15) * 0.56);

  const willExtinguish = totalWind >= CANDLE_BLOWOUT_WIND_THRESHOLD;
  const extinguishRatePerSec = willExtinguish
    ? 0.95 + (totalWind - CANDLE_BLOWOUT_WIND_THRESHOLD) * 4.4
    : 0;

  return {
    windRatio: Number(totalWind.toFixed(3)),
    windDirX,
    windDirZ,
    dominantFanId,
    flameBendRad: Number(flameBendRad.toFixed(3)),
    effectiveLightScale: Number(effectiveLightScale.toFixed(3)),
    willExtinguish,
    extinguishRatePerSec: Number(extinguishRatePerSec.toFixed(3)),
  };
}
