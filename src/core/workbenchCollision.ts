/**
 * CircuitLoft — Canonical Global 3D Workbench Collision Engine (Phase 19)
 *
 * Pure-math, zero-DOM/WebGL 3D world-space bounding-box authority covering ALL 5
 * workbench entity classes:
 *   1. Breadboard modules (`bb-830`, `bb-core-630`, `bb-power-rail`)
 *   2. Free-standing bench components (Arduino Uno, ESP32, LCD, OLED, RFID, Relay, Servo, Motor, 9V Battery, Sensors)
 *   3. Breadboard-mounted components (2-pin stretch, rigid multi-pin ICs, LEDs, caps, Black-Box DIP ICs)
 *   4. Bench instruments (RIGOL DS1054Z, MATRIX PSU, APS-500X AC Source, ROLLS MU118 DMM)
 *   5. Interactive 3D scene objects (Cube, Cuboid, Sphere, Cylinder, Reflector Wall)
 *
 * All dimensions are calibrated 1:1 against `public/models/asset-manifest.json` (SI meters, Y-up).
 */

import {
  DEFAULT_BREADBOARD_CONFIG,
  MIN_COMPONENT_LEAD_CLEARANCE_M,
  getBreadboardConfig,
  getComponentFootprintBox,
  getHoleWorldPosition,
  getModuleDimensions,
  getModuleHoles,
  getTwoPinLeadSegmentXZ,
  makeHoleKey,
  segmentIntersectsBox2D,
  segmentToSegmentDist2D,
  type BreadboardHole,
} from './breadboardGeometry';
import { getBlackBoxDefinition, isBlackBoxCatalogId } from './blackbox/blackboxRegistry';
import { getCatalogDevice } from './catalog';
import {
  isCoolingFanCatalogId,
  isCoolingPadCatalogId,
  isPointOverBoardCoolingPad,
} from './thermalCoolingPhysics';
import {
  COMP_ENDPOINT_BOARD_ID,
  type BenchModule,
  type BenchModuleKind,
  type JumperWire,
  type PinConnection,
  type PlacedComponent,
  type PlacedInstrument,
  type PlacedSceneObject,
  type SceneObjectShape,
  type WireEndpoint,
  type WireStyle,
} from './types';

export interface WorkbenchBox3 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export type WorkbenchEntityKind =
  | 'module'
  | 'bench-component'
  | 'board-component'
  | 'instrument'
  | 'scene-object';

export interface CollisionHit {
  id: string;
  kind: WorkbenchEntityKind;
  label: string;
  box: WorkbenchBox3;
}

export interface WorkbenchCollisionResult {
  blocked: boolean;
  outOfBounds: boolean;
  candidateBox: WorkbenchBox3;
  hits: CollisionHit[];
  reasonFa: string;
  reasonEn: string;
}

export interface WorkbenchCollisionScene {
  modules: ReadonlyArray<BenchModule>;
  components: ReadonlyArray<PlacedComponent>;
  instruments: ReadonlyArray<PlacedInstrument>;
  sceneObjects: ReadonlyArray<PlacedSceneObject>;
}

export type WorkbenchCollisionCandidate =
  | {
      kind: 'module';
      moduleKind: BenchModuleKind;
      x: number;
      z: number;
      rotationY: number;
      excludeId?: string;
      snappedToModuleId?: string | null;
    }
  | {
      kind: 'bench-component';
      catalogId: string;
      x: number;
      z: number;
      rotationDeg: 0 | 90 | 180 | 270;
      excludeId?: string;
    }
  | {
      kind: 'instrument';
      catalogId: string;
      x: number;
      z: number;
      rotationY: number;
      excludeId?: string;
    }
  | {
      kind: 'scene-object';
      x: number;
      y?: number;
      z: number;
      dimensionsM: [number, number, number];
      shape?: SceneObjectShape;
      rotationY: number;
      excludeId?: string;
    };

export interface BoardComponentCollisionInput {
  catalogId: string;
  pins: ReadonlyArray<Pick<PinConnection, 'boardId' | 'holeId'>>;
  rotationDeg?: 0 | 90 | 180 | 270;
  excludeId?: string;
  scene: WorkbenchCollisionScene;
}

export const ESD_MAT_ANCHOR_BOUNDS = {
  minX: -0.65,
  maxX: 0.65,
  minZ: -0.38,
  maxZ: 0.3,
} as const;

/** Scene objects (e.g. HC-SR04 reflector walls, candles) stay within the enlarged ESD mat & front apron up to Z = +0.56 m */
export const SCENE_OBJECT_ANCHOR_BOUNDS = {
  minX: -0.65,
  maxX: 0.65,
  minZ: -0.38,
  maxZ: 0.56,
} as const;

/** Bench instruments may sit anywhere on the central ESD mat OR outside it on the expanded 2.28 m × 1.32 m lab desk */
export const INSTRUMENT_MAT_ANCHOR_BOUNDS = {
  minX: -0.98,
  maxX: 0.98,
  minZ: -0.52,
  maxZ: 0.48,
} as const;

interface LocalBox3Spec {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Exact local 3D bounds (meters) from `public/models/asset-manifest.json` for free-standing bench components */
const BENCH_COMPONENT_LOCAL_BOUNDS: Record<string, LocalBox3Spec> = {
  'arduino-uno-r3': { minX: -0.0369, maxX: 0.0343, minY: 0, maxY: 0.0138, minZ: -0.0267, maxZ: 0.0267 },
  'esp32-devkit-v1': { minX: -0.0268, maxX: 0.0253, minY: -0.0034, maxY: 0.0074, minZ: -0.0128, maxZ: 0.0128 },
  'lcd-16x4-green': { minX: -0.0321, maxX: 0.0549, minY: -0.0034, maxY: 0.0124, minZ: -0.0033, maxZ: 0.0567 },
  'oled-096-i2c': { minX: -0.0137, maxX: 0.0137, minY: -0.0034, maxY: 0.006, minZ: -0.0022, maxZ: 0.0256 },
  'rfid-rc522': { minX: -0.0558, maxX: 0.0042, minY: -0.0034, maxY: 0.0072, minZ: -0.02, maxZ: 0.02 },
  'actuator-servo-sg90': { minX: -0.0161, maxX: 0.0161, minY: -0.0034, maxY: 0.0312, minZ: -0.0175, maxZ: 0.0012 },
  'module-relay-1ch': { minX: -0.0024, maxX: 0.0406, minY: -0.0034, maxY: 0.0196, minZ: -0.0088, maxZ: 0.0088 },
  'actuator-buzzer-5v': { minX: -0.0092, maxX: 0.0092, minY: -0.0034, maxY: 0.0138, minZ: -0.0131, maxZ: 0.0019 },
  'motor-dc-fa130': { minX: -0.0101, maxX: 0.0101, minY: 0, maxY: 0.0154, minZ: -0.0169, maxZ: 0.0226 },
  'motor-dc-tt-gearbox': { minX: -0.0285, maxX: 0.0343, minY: 0, maxY: 0.022, minZ: -0.0178, maxZ: 0.0178 },
  'motor-stepper-28byj48': { minX: -0.0211, maxX: 0.0211, minY: 0, maxY: 0.029, minZ: -0.0205, maxZ: 0.0174 },
  'motor-bldc-fan-12v': { minX: -0.02, maxX: 0.0245, minY: 0, maxY: 0.04, minZ: -0.0061, maxZ: 0.0061 },
  'fan-mini-2010-5v': { minX: -0.01, maxX: 0.014, minY: 0, maxY: 0.0203, minZ: -0.0051, maxZ: 0.0051 },
  'fan-mini-3010-5v': { minX: -0.015, maxX: 0.019, minY: 0, maxY: 0.0303, minZ: -0.0051, maxZ: 0.0051 },
  'cool-pad-to220': { minX: -0.0105, maxX: 0.0105, minY: 0, maxY: 0.024, minZ: -0.0073, maxZ: 0.009 },
  'cool-pad-board': { minX: -0.0403, maxX: 0.0403, minY: 0, maxY: 0.0123, minZ: -0.0275, maxZ: 0.0275 },
  'battery-9v-6f22': { minX: -0.0132, maxX: 0.0132, minY: 0, maxY: 0.0485, minZ: -0.0088, maxZ: 0.0088 },
  'battery-box-dc': { minX: -0.024, maxX: 0.024, minY: 0, maxY: 0.0175, minZ: -0.015, maxZ: 0.0153 },
  'sensor-dht22': { minX: -0.008, maxX: 0.008, minY: -0.0034, maxY: 0.028, minZ: -0.0072, maxZ: 0.0048 },
  'sensor-pir-hcsr501': { minX: -0.016, maxX: 0.016, minY: -0.0034, maxY: 0.0174, minZ: -0.0185, maxZ: 0.0055 },
  'sensor-soil-moisture': { minX: -0.01, maxX: 0.01, minY: -0.0034, maxY: 0.0105, minZ: -0.0028, maxZ: 0.0492 },
  'sensor-hcsr04': { minX: -0.0225, maxX: 0.0225, minY: -0.0034, maxY: 0.0226, minZ: -0.0024, maxZ: 0.0126 },
};

const FALLBACK_BENCH_COMP_LOCAL_BOUNDS: LocalBox3Spec = {
  minX: -0.03,
  maxX: 0.03,
  minY: 0,
  maxY: 0.02,
  minZ: -0.0225,
  maxZ: 0.0225,
};

/** Exact local 3D chassis bounds (meters) matching `asset-manifest.json` & `BenchInstrumentsController.ts` */
const INSTRUMENT_LOCAL_BOUNDS: Record<string, LocalBox3Spec> = {
  'inst-rigol-ds1054z': { minX: -0.157, maxX: 0.157, minY: 0, maxY: 0.197, minZ: -0.122, maxZ: 0.018 },
  'inst-matrix-psu': { minX: -0.13, maxX: 0.13, minY: 0, maxY: 0.181, minZ: -0.255, maxZ: 0.017 },
  'inst-aps-500x': { minX: -0.12, maxX: 0.12, minY: 0, maxY: 0.209, minZ: -0.232, maxZ: 0.017 },
  'inst-rolls-mu118': { minX: -0.031, maxX: 0.031, minY: 0, maxY: 0.13, minZ: -0.031, maxZ: 0.009 },
  'inst-rigol-dg1022z': { minX: -0.132, maxX: 0.132, minY: 0, maxY: 0.141, minZ: -0.168, maxZ: 0.016 },
  'inst-rigol-dsa815': { minX: -0.156, maxX: 0.156, minY: 0, maxY: 0.239, minZ: -0.135, maxZ: 0.018 },
  'inst-rf-field-meter': { minX: -0.04, maxX: 0.04, minY: 0, maxY: 0.186, minZ: -0.034, maxZ: 0.004 },
};

const FALLBACK_INSTRUMENT_LOCAL_BOUNDS: LocalBox3Spec = {
  minX: -0.12,
  maxX: 0.12,
  minY: 0,
  maxY: 0.16,
  minZ: -0.18,
  maxZ: 0.02,
};

/** Rotate a local XZ rectangle around Y (matching Three.js +Y rotation) into a tight world AABB */
function rotateLocalBoxXZToWorld(
  local: LocalBox3Spec,
  x: number,
  yOffset: number,
  z: number,
  rotationY: number
): WorkbenchBox3 {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const corners: ReadonlyArray<readonly [number, number]> = [
    [local.minX, local.minZ],
    [local.minX, local.maxZ],
    [local.maxX, local.minZ],
    [local.maxX, local.maxZ],
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [lx, lz] of corners) {
    // Matches Three.js +Y rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }
  return {
    minX,
    maxX,
    minY: local.minY + yOffset,
    maxY: local.maxY + yOffset,
    minZ,
    maxZ,
  };
}

/** Physical seated height above breadboard top surface (meters) calibrated to `asset-manifest.json` */
function getBoardComponentHeightM(catalogId: string): number {
  if (catalogId.startsWith('bbx-')) return 0.0062;
  if (catalogId === 'display-7seg-5161as' || catalogId === 'display-7seg-bcd4') return 0.009;
  if (catalogId === 'esp32-devkit-v1') return 0.011;
  if (catalogId === 'sensor-hcsr04') return 0.023;
  if (catalogId === 'oled-096-i2c') return 0.0095;
  if (catalogId === 'sensor-dht22') return 0.028;
  if (catalogId === 'sensor-pir-hcsr501') return 0.018;
  if (catalogId === 'actuator-buzzer-5v') return 0.014;
  if (catalogId === 'sensor-soil-moisture') return 0.011;
  if (
    catalogId.startsWith('reg-') ||
    catalogId === 'scr-bt151' ||
    catalogId === 'triac-bta16' ||
    catalogId === 'igbt-irg4bc20u' ||
    catalogId === 'bjt-tip31c' ||
    catalogId === 'bjt-tip120' ||
    catalogId === 'bjt-bd139' ||
    (catalogId.startsWith('mosfet-') && catalogId !== 'mosfet-bs170' && catalogId !== 'mosfet-2n7000')
  ) {
    return 0.022;
  }
  if (
    catalogId.startsWith('bjt-') ||
    catalogId === 'mosfet-bs170' ||
    catalogId === 'mosfet-2n7000' ||
    catalogId === 'diode-tl431'
  ) {
    return 0.013;
  }
  if (catalogId === 'xtal-16mhz') return 0.0135;
  if (catalogId === 'res-array-sip8-10k') return 0.0055;
  if (catalogId.startsWith('pot-')) return 0.0195;
  if (catalogId.startsWith('xfmr-')) return 0.013;
  if (catalogId.startsWith('cap-elec-') || catalogId.startsWith('cap-family-electrolytic')) return 0.0205;
  if (catalogId.startsWith('cap-film-') || catalogId.startsWith('cap-family-film')) return 0.015;
  if (catalogId.startsWith('cap-')) return 0.0135;
  if (catalogId === 'ind-toroid' || catalogId.includes('toroid')) return 0.0205;
  if (catalogId.includes('drum')) return 0.015;
  if (catalogId.startsWith('ind-')) return 0.008;
  if (catalogId.startsWith('led-')) return 0.0125;
  if (catalogId === 'sensor-ldr-gl5528') return 0.007;
  if (catalogId === 'sensor-ntc-mf52') return 0.01;
  if (catalogId === 'sw-dip-4') return 0.008;
  if (catalogId === 'sw-slide-spdt') return 0.01;
  if (catalogId === 'sw-tactile') return 0.0065;
  if (catalogId.startsWith('ic-') || catalogId === 'opamp-ideal') return 0.0052;
  if (catalogId === 'res-family-cement-5w') return 0.0132;
  if (catalogId === 'res-family-oxide-2w' || catalogId === 'res-family-shunt-kelvin') return 0.0072;
  if (catalogId === 'ant-dipole-mini') return 0.0135;
  if (catalogId === 'ant-ferrite-loopstick') return 0.0125;
  if (catalogId === 'ant-patch-24g') return 0.0062;
  if (catalogId === 'ant-rubber-duck-sma') return 0.0565;
  if (catalogId === 'ant-whip-telescopic') return 0.0575;
  if (catalogId === 'ant-helical-433') return 0.0226;
  if (catalogId === 'ind-family-common-mode') return 0.0135;
  if (catalogId === 'ind-family-shielded-power') return 0.0092;
  if (catalogId === 'cap-family-low-esr-smps') return 0.019;
  if (catalogId === 'cap-family-supercap-5v5') return 0.016;
  if (catalogId.startsWith('res-') || catalogId.startsWith('diode-') || catalogId.startsWith('fuse-')) {
    return 0.0045;
  }
  return 0.01;
}

// ==================== EXACT WORLD 3D BOUNDING BOX BUILDERS ====================

/** Exact rotated world 3D bounding box for a breadboard module (`bb-830`, `bb-core-630`, `bb-power-rail`) */
export function computeBreadboardWorldBox(
  kind: BenchModuleKind,
  x: number,
  z: number,
  rotationY: number
): WorkbenchBox3 {
  const dims = getModuleDimensions(kind);
  const hx = dims.widthM * 0.5;
  const hz = dims.depthM * 0.5;
  return rotateLocalBoxXZToWorld(
    { minX: -hx, maxX: hx, minY: 0, maxY: 0.0098, minZ: -hz, maxZ: hz },
    x,
    0,
    z,
    rotationY
  );
}

/** Resolve exact local 3D bounding box for any bench component (including dynamic saved 3D PCB boards!) */
export function getBenchComponentLocalBounds(catalogId: string): WorkbenchBox3 {
  if (isBlackBoxCatalogId(catalogId)) {
    const def = getBlackBoxDefinition(catalogId);
    const spec = def?.pcbModuleSpec;
    if (spec && spec.renderMode === 'board-3d') {
      const hx = Math.max(0.015, spec.widthMm * 0.0005);
      const hz = Math.max(0.015, spec.heightMm * 0.0005);
      const hasTallPart = (spec.footprints ?? []).some((fp) =>
        /cap_electrolytic|relay|motor|transformer|potentiometer|terminal|kf301|display_7seg/i.test(
          `${fp.catalogId} ${fp.glbPath}`
        )
      );
      const maxY = hasTallPart ? 0.018 : 0.012;
      return { minX: -hx, maxX: hx, minY: 0, maxY, minZ: -hz, maxZ: hz };
    }
  }
  return BENCH_COMPONENT_LOCAL_BOUNDS[catalogId] ?? FALLBACK_BENCH_COMP_LOCAL_BOUNDS;
}

/** Exact rotated world 3D bounding box for a free-standing bench component seated on the ESD mat */
export function computeBenchComponentWorldBox(
  catalogId: string,
  x: number,
  z: number,
  rotationDeg: number
): WorkbenchBox3 {
  const spec = getBenchComponentLocalBounds(catalogId);
  const seatY = Math.max(0, -spec.minY);
  const rotRad = (rotationDeg * Math.PI) / 180;
  return rotateLocalBoxXZToWorld(spec, x, seatY, z, rotRad);
}

/** Exact rotated world 3D bounding box for a bench instrument (RIGOL, MATRIX PSU, APS-500X, ROLLS MU118) */
export function computeInstrumentWorldBox(
  catalogId: string,
  x: number,
  z: number,
  rotationY: number
): WorkbenchBox3 {
  const spec = INSTRUMENT_LOCAL_BOUNDS[catalogId] ?? FALLBACK_INSTRUMENT_LOCAL_BOUNDS;
  return rotateLocalBoxXZToWorld(spec, x, 0, z, rotationY);
}

/** Exact rotated world 3D bounding box for a placed 3D scene object (`obj-cube..obj-wall`) */
export function computeSceneObjectWorldBox(
  x: number,
  y: number,
  z: number,
  dimensionsM: [number, number, number],
  rotationY: number,
  shape?: SceneObjectShape
): WorkbenchBox3 {
  const rawW = Math.max(0.004, dimensionsM[0]);
  const rawH = Math.max(0.004, dimensionsM[1]);
  const rawD = Math.max(0.004, dimensionsM[2]);

  if (shape === 'sphere') {
    const diam = Math.max(rawW, rawH, rawD);
    const r = diam * 0.5;
    return {
      minX: x - r,
      maxX: x + r,
      minY: y,
      maxY: y + diam,
      minZ: z - r,
      maxZ: z + r,
    };
  }
  if (shape === 'cylinder' || shape === 'light-candle') {
    const diam = Math.max(rawW, rawD);
    const r = diam * 0.5;
    return {
      minX: x - r,
      maxX: x + r,
      minY: y,
      maxY: y + rawH,
      minZ: z - r,
      maxZ: z + r,
    };
  }
  const hx = rawW * 0.5;
  const hz = rawD * 0.5;
  return rotateLocalBoxXZToWorld(
    { minX: -hx, maxX: hx, minY: 0, maxY: rawH, minZ: -hz, maxZ: hz },
    x,
    y,
    z,
    rotationY
  );
}

/** Exact world 3D bounding box for a breadboard-mounted component (2-pin stretch, rigid IC, Black Box, etc.) */
export function computeBoardComponentWorldBox(
  catalogId: string,
  pins: ReadonlyArray<Pick<PinConnection, 'boardId' | 'holeId'>>,
  modules: ReadonlyArray<BenchModule>,
  rotationDeg: 0 | 90 | 180 | 270 = 0
): WorkbenchBox3 | null {
  const fp = getComponentFootprintBox(pins, catalogId, modules, rotationDeg);
  if (!fp) return null;
  const topY = getBreadboardConfig().topSurfaceY || DEFAULT_BREADBOARD_CONFIG.topSurfaceY;
  const heightM = getBoardComponentHeightM(catalogId);
  return {
    minX: fp.minX,
    maxX: fp.maxX,
    minY: topY,
    maxY: topY + heightM,
    minZ: fp.minZ,
    maxZ: fp.maxZ,
  };
}

// ==================== PAIRWISE COLLISION HELPERS ====================

export function boxesOverlap3D(
  a: WorkbenchBox3,
  b: WorkbenchBox3,
  clearanceXZ = 0,
  clearanceY = 0
): boolean {
  return (
    a.minX - clearanceXZ < b.maxX &&
    a.maxX + clearanceXZ > b.minX &&
    a.minZ - clearanceXZ < b.maxZ &&
    a.maxZ + clearanceXZ > b.minZ &&
    a.minY - clearanceY < b.maxY &&
    a.maxY + clearanceY > b.minY
  );
}

function getEntityDisplayLabel(catalogId: string, fallback: string): string {
  const dev = getCatalogDevice(catalogId);
  return dev ? `${fallback} (${dev.partNumber})` : fallback;
}

function formatCollisionReasons(
  outOfBounds: boolean,
  hits: CollisionHit[],
  candidateKind?: WorkbenchCollisionCandidate['kind']
): { reasonFa: string; reasonEn: string } {
  if (hits.length > 0) {
    const first = hits[0].label;
    const suffix = hits.length > 1 ? ` (+${hits.length - 1})` : '';
    return {
      reasonFa: `تداخل فیزیکی: امکان قرارگیری روی ${first}${suffix} وجود ندارد`,
      reasonEn: `Collision blocked: overlaps ${first}${suffix}`,
    };
  }
  if (outOfBounds) {
    if (candidateKind === 'instrument') {
      return {
        reasonFa: 'خارج از محدوده میز کار — دستگاه را روی سطح میز قرار دهید',
        reasonEn: 'Out of workbench desk bounds',
      };
    }
    return {
      reasonFa: 'خارج از محدوده میز کار ESD — جسم را داخل تشک قرار دهید',
      reasonEn: 'Out of ESD workbench mat bounds',
    };
  }
  return { reasonFa: '', reasonEn: '' };
}

/**
 * Check a candidate workbench entity (`module`, `bench-component`, `instrument`, or `scene-object`)
 * against ALL existing entities on the ESD mat + mat boundaries.
 *
 * Rules:
 * - Clean edge-to-edge dovetail snapping between breadboard modules (<= 1.2 mm penetration along ONE axis)
 *   is ALLOWED; any true interior overlap (> 1.2 mm on BOTH X and Z) is STRICTLY BLOCKED.
 * - All cross-class & non-dovetail same-class pairs require positive air clearance:
 *   >= 4 mm around instruments, >= 2 mm between breadboards, bench components, and scene objects.
 */
export function checkWorkbenchEntityCollision(
  candidate: WorkbenchCollisionCandidate,
  scene: WorkbenchCollisionScene
): WorkbenchCollisionResult {
  let candidateBox: WorkbenchBox3;
  let outOfBounds = false;

  if (candidate.kind === 'module') {
    candidateBox = computeBreadboardWorldBox(
      candidate.moduleKind,
      candidate.x,
      candidate.z,
      candidate.rotationY
    );
    outOfBounds =
      candidate.x < ESD_MAT_ANCHOR_BOUNDS.minX ||
      candidate.x > ESD_MAT_ANCHOR_BOUNDS.maxX ||
      candidate.z < ESD_MAT_ANCHOR_BOUNDS.minZ ||
      candidate.z > ESD_MAT_ANCHOR_BOUNDS.maxZ;
  } else if (candidate.kind === 'bench-component') {
    candidateBox = computeBenchComponentWorldBox(
      candidate.catalogId,
      candidate.x,
      candidate.z,
      candidate.rotationDeg
    );
    outOfBounds =
      candidate.x < ESD_MAT_ANCHOR_BOUNDS.minX ||
      candidate.x > ESD_MAT_ANCHOR_BOUNDS.maxX ||
      candidate.z < ESD_MAT_ANCHOR_BOUNDS.minZ ||
      candidate.z > ESD_MAT_ANCHOR_BOUNDS.maxZ;
  } else if (candidate.kind === 'instrument') {
    candidateBox = computeInstrumentWorldBox(
      candidate.catalogId,
      candidate.x,
      candidate.z,
      candidate.rotationY
    );
    outOfBounds =
      candidate.x < INSTRUMENT_MAT_ANCHOR_BOUNDS.minX ||
      candidate.x > INSTRUMENT_MAT_ANCHOR_BOUNDS.maxX ||
      candidate.z < INSTRUMENT_MAT_ANCHOR_BOUNDS.minZ ||
      candidate.z > INSTRUMENT_MAT_ANCHOR_BOUNDS.maxZ;
  } else {
    candidateBox = computeSceneObjectWorldBox(
      candidate.x,
      candidate.y ?? 0,
      candidate.z,
      candidate.dimensionsM,
      candidate.rotationY,
      candidate.shape
    );
    outOfBounds =
      candidate.x < SCENE_OBJECT_ANCHOR_BOUNDS.minX ||
      candidate.x > SCENE_OBJECT_ANCHOR_BOUNDS.maxX ||
      candidate.z < SCENE_OBJECT_ANCHOR_BOUNDS.minZ ||
      candidate.z > SCENE_OBJECT_ANCHOR_BOUNDS.maxZ;
  }

  const hits: CollisionHit[] = [];
  const excludeId = candidate.excludeId;
  const isCandidateInst = candidate.kind === 'instrument';

  // Phase 54: Floating cursor-following optical flashlight (`light-cursor`) hovers cleanly above
  // the breadboard without colliding with underlying boards, parts, or instruments — only bounds-checked!
  if (candidate.kind === 'scene-object' && candidate.shape === 'light-cursor') {
    const { reasonFa, reasonEn } = formatCollisionReasons(outOfBounds, []);
    return {
      blocked: outOfBounds,
      outOfBounds,
      candidateBox,
      hits: [],
      reasonFa,
      reasonEn,
    };
  }

  // 1. Check against all existing breadboard modules
  for (const mod of scene.modules) {
    if (excludeId && mod.id === excludeId) continue;
    const modBox = computeBreadboardWorldBox(mod.kind, mod.x, mod.z, mod.rotationY);

    if (candidate.kind === 'module') {
      // Dovetail Snapping Rule: touching cleanly edge-to-edge (<= 1.2 mm penetration along ONE axis)
      // is ALLOWED; any true interior overlap (> 1.2 mm on BOTH X & Z) is STRICTLY BLOCKED!
      const penX = Math.min(candidateBox.maxX, modBox.maxX) - Math.max(candidateBox.minX, modBox.minX);
      const penZ = Math.min(candidateBox.maxZ, modBox.maxZ) - Math.max(candidateBox.minZ, modBox.minZ);
      const DOVETAIL_TOL_M = 0.0012;
      if (penX > DOVETAIL_TOL_M && penZ > DOVETAIL_TOL_M) {
        hits.push({
          id: mod.id,
          kind: 'module',
          label: mod.label || mod.kind,
          box: modBox,
        });
      }
    } else {
      const isCoolingPadCand =
        candidate.kind === 'bench-component' && isCoolingPadCatalogId(candidate.catalogId);
      const clearance = isCandidateInst ? 0.004 : isCoolingPadCand ? 0.0005 : 0.002;
      if (boxesOverlap3D(candidateBox, modBox, clearance)) {
        hits.push({
          id: mod.id,
          kind: 'module',
          label: mod.label || mod.kind,
          box: modBox,
        });
      }
    }
  }

  // 2. Check against all existing free-standing bench components
  for (const comp of scene.components) {
    if (excludeId && comp.id === excludeId) continue;
    if (!comp.benchPos) continue;
    // Allow cooling fans to dock directly ON TOP of a board-sized cooling pad (`cool-pad-board`)!
    if (
      candidate.kind === 'bench-component' &&
      isCoolingFanCatalogId(candidate.catalogId) &&
      comp.catalogId === 'cool-pad-board' &&
      isPointOverBoardCoolingPad(candidate.x, candidate.z, comp, -0.002)
    ) {
      continue;
    }
    if (
      candidate.kind === 'bench-component' &&
      candidate.catalogId === 'cool-pad-board' &&
      isCoolingFanCatalogId(comp.catalogId) &&
      isPointOverBoardCoolingPad(
        comp.benchPos[0],
        comp.benchPos[1],
        {
          catalogId: 'cool-pad-board',
          benchPos: [candidate.x, candidate.z],
          rotationDeg: candidate.rotationDeg,
        },
        -0.002
      )
    ) {
      continue;
    }
    const compBox = computeBenchComponentWorldBox(
      comp.catalogId,
      comp.benchPos[0],
      comp.benchPos[1],
      comp.rotationDeg ?? 0
    );
    // Allow flush 0.2mm thermal docking between a fan and a TO-220 heatsink!
    const isFanToHeatsinkDock =
      candidate.kind === 'bench-component' &&
      ((isCoolingFanCatalogId(candidate.catalogId) && comp.catalogId === 'cool-pad-to220') ||
        (candidate.catalogId === 'cool-pad-to220' && isCoolingFanCatalogId(comp.catalogId)));
    const clearance = isCandidateInst ? 0.004 : isFanToHeatsinkDock ? 0.0002 : 0.002;
    if (boxesOverlap3D(candidateBox, compBox, clearance)) {
      hits.push({
        id: comp.id,
        kind: 'bench-component',
        label: getEntityDisplayLabel(comp.catalogId, comp.designator),
        box: compBox,
      });
    }
  }

  // 3. Check against all existing bench instruments
  for (const inst of scene.instruments) {
    if (excludeId && inst.id === excludeId) continue;
    const instBox = computeInstrumentWorldBox(inst.catalogId, inst.x, inst.z, inst.rotationY);
    const clearance = 0.004;
    if (boxesOverlap3D(candidateBox, instBox, clearance)) {
      hits.push({
        id: inst.id,
        kind: 'instrument',
        label: getEntityDisplayLabel(inst.catalogId, inst.label),
        box: instBox,
      });
    }
  }

  // 4. Check against all existing interactive 3D scene objects (skip hovering cursor light!)
  for (const obj of scene.sceneObjects) {
    if (excludeId && obj.id === excludeId) continue;
    if (obj.shape === 'light-cursor') continue;
    const objBox = computeSceneObjectWorldBox(
      obj.x,
      obj.y,
      obj.z,
      obj.dimensionsM,
      obj.rotationY,
      obj.shape
    );
    const clearance = isCandidateInst ? 0.004 : 0.002;
    if (boxesOverlap3D(candidateBox, objBox, clearance)) {
      hits.push({
        id: obj.id,
        kind: 'scene-object',
        label: obj.label || obj.shape,
        box: objBox,
      });
    }
  }

  const blocked = outOfBounds || hits.length > 0;
  const { reasonFa, reasonEn } = formatCollisionReasons(outOfBounds, hits, candidate.kind);

  return {
    blocked,
    outOfBounds,
    candidateBox,
    hits,
    reasonFa,
    reasonEn,
  };
}

/**
 * Check a breadboard-mounted component (2-pin stretch or multi-pin rigid, including Black Boxes)
 * against:
 *  1. Every other breadboard-mounted component (pin-hole collisions + exact body XZ footprints),
 *     returning exact world `WorkbenchBox3` for BOTH the candidate AND every hit target!
 *  2. Overhang collision against nearby bench components, instruments, and 3D scene objects.
 */
export function checkBoardComponentWorldCollision(
  input: BoardComponentCollisionInput
): WorkbenchCollisionResult {
  const { catalogId, pins, rotationDeg = 0, excludeId, scene } = input;
  const topY = getBreadboardConfig().topSurfaceY || DEFAULT_BREADBOARD_CONFIG.topSurfaceY;
  const heightM = getBoardComponentHeightM(catalogId);

  let candidateBox = computeBoardComponentWorldBox(catalogId, pins, scene.modules, rotationDeg);
  if (!candidateBox) {
    // Fallback tight box around first resolvable pin hole
    const modMap = new Map(scene.modules.map((m) => [m.id, m]));
    let px = 0;
    let pz = 0;
    for (const p of pins) {
      const m = modMap.get(p.boardId);
      const pos = m ? getHoleWorldPosition(m, p.holeId) : null;
      if (pos) {
        px = pos[0];
        pz = pos[2];
        break;
      }
    }
    candidateBox = {
      minX: px - 0.002,
      maxX: px + 0.002,
      minY: topY,
      maxY: topY + heightM,
      minZ: pz - 0.002,
      maxZ: pz + 0.002,
    };
  }

  const candHoleKeys = new Set<string>();
  for (const p of pins) {
    if (p.boardId === '__comp__') continue;
    candHoleKeys.add(makeHoleKey(p.boardId, p.holeId));
  }

  const hits: CollisionHit[] = [];
  const CONTACT_EPS_M = 0.00055;
  const modMap = new Map<string, BenchModule>(scene.modules.map((m) => [m.id, m]));
  const candLeadSeg = getTwoPinLeadSegmentXZ(pins, modMap);
  let hasLeadHit = false;
  let hasNonLeadHit = false;

  // 1. All other breadboard-mounted components (direct pin collision, body footprint overlap, OR 2-pin lead crossing/piercing)
  for (const other of scene.components) {
    if (excludeId && other.id === excludeId) continue;
    if (other.benchPos) continue;

    let pinCollides = false;
    for (const op of other.pins) {
      if (op.boardId === '__comp__') continue;
      if (candHoleKeys.has(makeHoleKey(op.boardId, op.holeId))) {
        pinCollides = true;
        break;
      }
    }

    const otherBox = computeBoardComponentWorldBox(
      other.catalogId,
      other.pins,
      scene.modules,
      other.rotationDeg
    );

    let bodyOverlaps = false;
    if (otherBox) {
      const overlapX = Math.min(candidateBox.maxX, otherBox.maxX) - Math.max(candidateBox.minX, otherBox.minX);
      const overlapZ = Math.min(candidateBox.maxZ, otherBox.maxZ) - Math.max(candidateBox.minZ, otherBox.minZ);
      if (overlapX > CONTACT_EPS_M && overlapZ > CONTACT_EPS_M) {
        bodyOverlaps = true;
      }
    }

    let leadCollides = false;
    if (!pinCollides && !bodyOverlaps) {
      const otherLeadSeg = getTwoPinLeadSegmentXZ(other.pins, modMap);
      if (candLeadSeg && otherLeadSeg) {
        const leadDist = segmentToSegmentDist2D(
          candLeadSeg[0],
          candLeadSeg[1],
          candLeadSeg[2],
          candLeadSeg[3],
          otherLeadSeg[0],
          otherLeadSeg[1],
          otherLeadSeg[2],
          otherLeadSeg[3]
        );
        if (leadDist < MIN_COMPONENT_LEAD_CLEARANCE_M) {
          leadCollides = true;
        }
      }
      if (
        !leadCollides &&
        candLeadSeg &&
        otherBox &&
        segmentIntersectsBox2D(
          candLeadSeg[0],
          candLeadSeg[1],
          candLeadSeg[2],
          candLeadSeg[3],
          otherBox.minX + CONTACT_EPS_M,
          otherBox.minZ + CONTACT_EPS_M,
          otherBox.maxX - CONTACT_EPS_M,
          otherBox.maxZ - CONTACT_EPS_M
        )
      ) {
        leadCollides = true;
      }
      if (
        !leadCollides &&
        otherLeadSeg &&
        segmentIntersectsBox2D(
          otherLeadSeg[0],
          otherLeadSeg[1],
          otherLeadSeg[2],
          otherLeadSeg[3],
          candidateBox.minX + CONTACT_EPS_M,
          candidateBox.minZ + CONTACT_EPS_M,
          candidateBox.maxX - CONTACT_EPS_M,
          candidateBox.maxZ - CONTACT_EPS_M
        )
      ) {
        leadCollides = true;
      }
    }

    if (pinCollides || bodyOverlaps || leadCollides) {
      if (pinCollides || bodyOverlaps) hasNonLeadHit = true;
      else hasLeadHit = true;
      hits.push({
        id: other.id,
        kind: 'board-component',
        label: getEntityDisplayLabel(other.catalogId, other.designator),
        box: otherBox ?? candidateBox,
      });
    }
  }

  // 2. Overhang collision against free-standing bench components
  for (const comp of scene.components) {
    if (excludeId && comp.id === excludeId) continue;
    if (!comp.benchPos) continue;
    const compBox = computeBenchComponentWorldBox(
      comp.catalogId,
      comp.benchPos[0],
      comp.benchPos[1],
      comp.rotationDeg ?? 0
    );
    if (boxesOverlap3D(candidateBox, compBox, 0.002)) {
      hits.push({
        id: comp.id,
        kind: 'bench-component',
        label: getEntityDisplayLabel(comp.catalogId, comp.designator),
        box: compBox,
      });
    }
  }

  // 3. Overhang collision against bench instruments
  for (const inst of scene.instruments) {
    const instBox = computeInstrumentWorldBox(inst.catalogId, inst.x, inst.z, inst.rotationY);
    if (boxesOverlap3D(candidateBox, instBox, 0.004)) {
      hits.push({
        id: inst.id,
        kind: 'instrument',
        label: getEntityDisplayLabel(inst.catalogId, inst.label),
        box: instBox,
      });
    }
  }

  // 4. Overhang collision against 3D scene objects (skip hovering cursor light!)
  for (const obj of scene.sceneObjects) {
    if (obj.shape === 'light-cursor') continue;
    const objBox = computeSceneObjectWorldBox(
      obj.x,
      obj.y,
      obj.z,
      obj.dimensionsM,
      obj.rotationY,
      obj.shape
    );
    if (boxesOverlap3D(candidateBox, objBox, 0.002)) {
      hits.push({
        id: obj.id,
        kind: 'scene-object',
        label: obj.label || obj.shape,
        box: objBox,
      });
    }
  }

  const blocked = hits.length > 0;
  let { reasonFa, reasonEn } = formatCollisionReasons(false, hits);
  if (blocked && hasLeadHit && !hasNonLeadHit && hits.every((h) => h.kind === 'board-component')) {
    const first = hits[0].label;
    const suffix = hits.length > 1 ? ` (+${hits.length - 1})` : '';
    reasonFa = `تداخل فیزیکی: پایه‌های فلزی این قطعه با پایه‌ها یا بدنه ${first}${suffix} برخورد دارند`;
    reasonEn = `Collision blocked: component leads cross or pierce ${first}${suffix}`;
  }
  return {
    blocked,
    outOfBounds: false,
    candidateBox,
    hits,
    reasonFa,
    reasonEn,
  };
}

// ==================== CLEAR AUTO-PLACEMENT BAY ALLOCATOR ====================

const INSTRUMENT_AUTO_BAYS: Record<string, ReadonlyArray<{ x: number; z: number; rotationY: number }>> = {
  'inst-rigol-ds1054z': [
    { x: 0, z: -0.2, rotationY: 0 },
    { x: 0.35, z: -0.2, rotationY: -0.08 },
    { x: -0.36, z: -0.2, rotationY: 0.08 },
    { x: 0.78, z: -0.2, rotationY: -0.18 },
    { x: -0.78, z: -0.2, rotationY: 0.18 },
    { x: 0.35, z: -0.04, rotationY: -0.12 },
    { x: -0.36, z: -0.04, rotationY: 0.12 },
  ],
  'inst-matrix-psu': [
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: -0.78, z: -0.18, rotationY: 0.18 },
    { x: -0.36, z: 0.12, rotationY: 0.15 },
    { x: 0.35, z: -0.19, rotationY: -0.1 },
    { x: -0.78, z: 0.12, rotationY: 0.22 },
  ],
  'inst-aps-500x': [
    { x: 0.35, z: -0.19, rotationY: -0.1 },
    { x: 0.78, z: -0.18, rotationY: -0.18 },
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: 0.35, z: 0.14, rotationY: -0.15 },
    { x: 0.78, z: 0.12, rotationY: -0.22 },
  ],
  'inst-rolls-mu118': [
    { x: 0.36, z: 0.14, rotationY: -0.22 },
    { x: -0.36, z: 0.14, rotationY: 0.22 },
    { x: 0.74, z: 0.14, rotationY: -0.26 },
    { x: -0.74, z: 0.14, rotationY: 0.26 },
    { x: 0.28, z: 0.04, rotationY: -0.2 },
    { x: -0.28, z: 0.04, rotationY: 0.2 },
  ],
  'inst-rigol-dg1022z': [
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: -0.78, z: -0.19, rotationY: 0.18 },
    { x: 0.36, z: -0.19, rotationY: -0.1 },
    { x: 0.78, z: -0.19, rotationY: -0.18 },
    { x: -0.78, z: 0.1, rotationY: 0.22 },
    { x: -0.37, z: 0.08, rotationY: 0.16 },
  ],
  'inst-rigol-dsa815': [
    { x: 0.36, z: -0.19, rotationY: -0.1 },
    { x: 0.78, z: -0.19, rotationY: -0.18 },
    { x: -0.36, z: -0.19, rotationY: 0.1 },
    { x: -0.78, z: -0.19, rotationY: 0.18 },
    { x: 0, z: -0.2, rotationY: 0 },
    { x: 0.78, z: 0.1, rotationY: -0.22 },
  ],
  'inst-rf-field-meter': [
    { x: 0.26, z: 0.11, rotationY: -0.24 },
    { x: -0.26, z: 0.11, rotationY: 0.24 },
    { x: 0.74, z: 0.06, rotationY: -0.24 },
    { x: -0.74, z: 0.06, rotationY: 0.24 },
    { x: 0.36, z: 0.15, rotationY: -0.22 },
    { x: -0.36, z: 0.15, rotationY: 0.22 },
  ],
};

/**
 * Find the first guaranteed collision-free workbench pose for auto-placing a bench instrument
 * (used by 2D->3D sync, Quick-Add, and Lab Auto-Build when no explicit cursor pose is given).
 * Checks ALL existing instruments, breadboards, bench components, and 3D scene objects,
 * seamlessly fanning overflow instruments onto the expanded outer lab desk!
 */
export function findClearInstrumentPose(
  catalogId: string,
  scene: WorkbenchCollisionScene,
  excludeId?: string
): { x: number; z: number; rotationY: number } {
  const bays = INSTRUMENT_AUTO_BAYS[catalogId] ?? [
    { x: 0.35, z: -0.18, rotationY: -0.1 },
    { x: -0.36, z: -0.18, rotationY: 0.1 },
    { x: 0.78, z: -0.18, rotationY: -0.18 },
    { x: -0.78, z: -0.18, rotationY: 0.18 },
    { x: 0.35, z: 0.14, rotationY: -0.15 },
  ];

  for (const bay of bays) {
    const res = checkWorkbenchEntityCollision(
      {
        kind: 'instrument',
        catalogId,
        x: bay.x,
        z: bay.z,
        rotationY: bay.rotationY,
        excludeId,
      },
      scene
    );
    if (!res.blocked) return bay;
  }

  // Deterministic grid scan across the central ESD mat + expanded outer lab desk wings & rear shelf
  const zCandidates = [-0.22, -0.42, -0.06, 0.1, 0.24, 0.36];
  const xCandidates = [-0.88, -0.76, -0.58, -0.38, -0.2, 0.0, 0.2, 0.38, 0.58, 0.76, 0.88];
  for (const tz of zCandidates) {
    for (const tx of xCandidates) {
      const rotY = tx < -0.5 ? 0.18 : tx < -0.12 ? 0.1 : tx > 0.5 ? -0.18 : tx > 0.12 ? -0.1 : 0;
      const res = checkWorkbenchEntityCollision(
        { kind: 'instrument', catalogId, x: tx, z: tz, rotationY: rotY, excludeId },
        scene
      );
      if (!res.blocked) return { x: tx, z: tz, rotationY: rotY };
    }
  }

  // Fallback to primary bay only if the entire lab desk is completely saturated
  return bays[0];
}

/**
 * Find the first guaranteed collision-free ESD mat pose for auto-placing a new breadboard module
 * (used when clicking "Add Breadboard" button without a cursor drop coordinate).
 */
export function findClearBreadboardPose(
  kind: BenchModuleKind,
  scene: WorkbenchCollisionScene,
  preferredX = 0,
  preferredZ = 0,
  rotationY = 0
): { x: number; z: number; rotationY: number } {
  const tryPose = (x: number, z: number) =>
    !checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: kind, x, z, rotationY },
      scene
    ).blocked;

  if (tryPose(preferredX, preferredZ)) {
    return { x: preferredX, z: preferredZ, rotationY };
  }

  const dims = getModuleDimensions(kind);
  const stepZ = dims.depthM; // Clean edge-to-edge dovetail stack!
  const stepX = dims.widthM; // Clean side-by-side dovetail snap!

  const candidates: Array<[number, number]> = [
    [preferredX, preferredZ + stepZ],
    [preferredX, preferredZ - stepZ],
    [preferredX, preferredZ + 2 * stepZ],
    [preferredX, preferredZ - 2 * stepZ],
    [preferredX + stepX, preferredZ],
    [preferredX - stepX, preferredZ],
    [preferredX + stepX, preferredZ + stepZ],
    [preferredX - stepX, preferredZ + stepZ],
    [preferredX + stepX, preferredZ - stepZ],
    [preferredX - stepX, preferredZ - stepZ],
  ];

  for (const [cx, cz] of candidates) {
    if (tryPose(cx, cz)) {
      return { x: Number(cx.toFixed(4)), z: Number(cz.toFixed(4)), rotationY };
    }
  }

  // Broad fallback scan across ESD mat
  for (let z = -0.2; z <= 0.24; z += 0.03) {
    for (let x = -0.36; x <= 0.36; x += 0.06) {
      if (tryPose(x, z)) {
        return { x: Number(x.toFixed(4)), z: Number(z.toFixed(4)), rotationY };
      }
    }
  }

  return { x: preferredX, z: preferredZ, rotationY };
}

/**
 * Find the first guaranteed collision-free ESD mat pose for auto-placing a 3D scene object
 * (used when clicking a scene object quick-add button without explicit drop coordinates).
 */
export function findClearSceneObjectPose(
  dimensionsM: [number, number, number],
  shape: SceneObjectShape,
  scene: WorkbenchCollisionScene,
  preferredX = 0,
  preferredZ = 0.08,
  rotationY = 0
): { x: number; z: number } {
  const tryPose = (x: number, z: number) =>
    !checkWorkbenchEntityCollision(
      { kind: 'scene-object', x, y: 0, z, dimensionsM, shape, rotationY },
      scene
    ).blocked;

  if (tryPose(preferredX, preferredZ)) return { x: preferredX, z: preferredZ };

  const offsets: Array<[number, number]> = [
    [0, 0.08],
    [0, -0.08],
    [0.14, 0.08],
    [-0.14, 0.08],
    [0.24, 0.04],
    [-0.24, 0.04],
    [0.0, 0.16],
    [0.18, 0.16],
    [-0.18, 0.16],
    [0.28, 0.16],
    [-0.28, 0.16],
  ];
  for (const [ox, oz] of offsets) {
    const cx = Number((preferredX + ox).toFixed(4));
    const cz = Number((preferredZ + oz).toFixed(4));
    if (tryPose(cx, cz)) return { x: cx, z: cz };
  }

  for (let z = 0.22; z >= -0.22; z -= 0.04) {
    for (let x = -0.44; x <= 0.44; x += 0.05) {
      if (tryPose(x, z)) return { x: Number(x.toFixed(4)), z: Number(z.toFixed(4)) };
    }
  }
  return { x: preferredX, z: preferredZ };
}

// ==================== PHASE 20: COVERED-HOLE WIRE / PROBE COLLISION GUARD ====================

function isCylindricalBoardComponent(catalogId: string): boolean {
  return (
    catalogId.startsWith('cap-elec-') ||
    catalogId.startsWith('cap-family-electrolytic') ||
    catalogId === 'cap-family-low-esr-smps' ||
    (catalogId.startsWith('pot-') && catalogId !== 'pot-trimpot-3296') ||
    (catalogId.startsWith('led-') && catalogId !== 'led-rgb-5mm') ||
    catalogId.includes('drum')
  );
}

function isHorizontalAxialComponent(catalogId: string): boolean {
  if (
    catalogId === 'res-family-shunt-kelvin' ||
    catalogId === 'res-family-smd-thinfilm' ||
    catalogId === 'res-rf-50ohm-term' ||
    catalogId === 'res-array-sip8-10k' ||
    catalogId === 'diode-bridge-db107' ||
    catalogId === 'diode-tl431' ||
    catalogId === 'ind-family-shielded-power' ||
    catalogId === 'ind-family-common-mode' ||
    catalogId === 'ind-custom-blank'
  ) {
    return false;
  }
  return (
    catalogId.startsWith('res-') ||
    catalogId.startsWith('diode-') ||
    catalogId.startsWith('fuse-') ||
    (catalogId.startsWith('ind-') && !catalogId.includes('drum') && !catalogId.includes('toroid'))
  );
}

function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-12) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

/**
 * Checks whether a breadboard hole endpoint for a jumper wire or instrument probe is physically
 * covered by any breadboard-mounted component's solid body (aligned to `asset-manifest.json`
 * real GLB bounding boxes + `@engine3d` DuPont boot half-width `0.94 mm` arched / `0.54 mm` routed)
 * or horizontal bent axial leads, or already occupied by a component lead pin.
 *
 * Standard DIP-8..24 ICs leave rows D & G open; ESP32 DevKit V1 (±12.8 mm) keeps rows A & J
 * cleanly open (+0.23 mm); 5161AS (±9.53 mm) blocks C..H and leaves outer rows A/J (+3.50 mm) open.
 */
export function checkWireEndpointCollision(
  endpoint: WireEndpoint,
  components: ReadonlyArray<PlacedComponent>,
  modules: ReadonlyArray<BenchModule>,
  wireStyle: WireStyle = 'arched'
): WorkbenchCollisionResult {
  const emptyBox: WorkbenchBox3 = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  if (!endpoint || endpoint.boardId === COMP_ENDPOINT_BOARD_ID) {
    return {
      blocked: false,
      outOfBounds: false,
      candidateBox: emptyBox,
      hits: [],
      reasonFa: '',
      reasonEn: '',
    };
  }

  const mod = modules.find((m) => m.id === endpoint.boardId);
  const pos = mod ? getHoleWorldPosition(mod, endpoint.holeId) : null;
  if (!mod || !pos) {
    return {
      blocked: false,
      outOfBounds: false,
      candidateBox: emptyBox,
      hits: [],
      reasonFa: '',
      reasonEn: '',
    };
  }

  const hx = pos[0];
  const topY = pos[1];
  const hz = pos[2];
  // Phase 21: Aligned 1:1 with WireRouter3D DUPONT_BOOT_WIDTH = 1.88 mm (half-width 0.94 mm) & ROUTED_WIRE_RADIUS = 0.54 mm
  const bootR = wireStyle === 'routed' ? 0.00054 : 0.00094;
  const bootH = wireStyle === 'routed' ? 0.004 : 0.0112;
  const candidateBox: WorkbenchBox3 = {
    minX: hx - bootR,
    maxX: hx + bootR,
    minY: topY,
    maxY: topY + bootH,
    minZ: hz - bootR,
    maxZ: hz + bootR,
  };

  const hits: CollisionHit[] = [];
  const TOUCH_EPS = 0.0001;
  const modMap = new Map<string, BenchModule>(modules.map((m) => [m.id, m]));

  for (const comp of components) {
    if (comp.benchPos) continue;
    const compBox = computeBoardComponentWorldBox(
      comp.catalogId,
      comp.pins,
      modules,
      comp.rotationDeg
    );
    if (!compBox) continue;

    // 1. Direct pin-hole occupation (hole already has a component lead plugged into it)
    const pinOccupied = comp.pins.some(
      (p) => p.boardId === endpoint.boardId && p.holeId === endpoint.holeId
    );

    // 2. Physical solid body coverage (cylindrical vs rectangular footprint + exact boot half-width)
    let bodyCovered = false;
    if (!pinOccupied) {
      if (isCylindricalBoardComponent(comp.catalogId)) {
        const cx = (compBox.minX + compBox.maxX) * 0.5;
        const cz = (compBox.minZ + compBox.maxZ) * 0.5;
        const rBody = Math.max(compBox.maxX - compBox.minX, compBox.maxZ - compBox.minZ) * 0.5;
        const dist = Math.hypot(hx - cx, hz - cz);
        bodyCovered = dist < rBody + bootR - TOUCH_EPS;
      } else {
        bodyCovered =
          hx > compBox.minX - bootR + TOUCH_EPS &&
          hx < compBox.maxX + bootR - TOUCH_EPS &&
          hz > compBox.minZ - bootR + TOUCH_EPS &&
          hz < compBox.maxZ + bootR - TOUCH_EPS;
      }
    }

    // 3. Stretched 2-pin lead wire occlusion (both axial resistors/diodes/fuses AND radial LEDs/NTC/LDR/caps/inductors)
    //    Prevents stabbing a DuPont wire boot or flat jumper pin straight through any 2-pin component's stretched metal legs!
    if (
      !pinOccupied &&
      !bodyCovered &&
      comp.pins.length === 2 &&
      (isHorizontalAxialComponent(comp.catalogId) ||
        (comp.pins[0].boardId !== COMP_ENDPOINT_BOARD_ID && comp.pins[1].boardId !== COMP_ENDPOINT_BOARD_ID))
    ) {
      const m1 = modMap.get(comp.pins[0].boardId);
      const m2 = modMap.get(comp.pins[1].boardId);
      const p1 = m1 ? getHoleWorldPosition(m1, comp.pins[0].holeId) : null;
      const p2 = m2 ? getHoleWorldPosition(m2, comp.pins[1].holeId) : null;
      if (p1 && p2) {
        const leadDist = pointToSegmentDist2D(hx, hz, p1[0], p1[2], p2[0], p2[2]);
        if (leadDist < 0.00045 + bootR - TOUCH_EPS) {
          bodyCovered = true;
        }
      }
    }

    if (pinOccupied || bodyCovered) {
      hits.push({
        id: comp.id,
        kind: 'board-component',
        label: getEntityDisplayLabel(comp.catalogId, comp.designator),
        box: compBox,
      });
    }
  }

  if (hits.length === 0) {
    return {
      blocked: false,
      outOfBounds: false,
      candidateBox,
      hits: [],
      reasonFa: '',
      reasonEn: '',
    };
  }

  const first = hits[0].label;
  const suffix = hits.length > 1 ? ` (+${hits.length - 1})` : '';
  return {
    blocked: true,
    outOfBounds: false,
    candidateBox,
    hits,
    reasonFa: `تداخل فیزیکی: این سوراخ زیر بدنه ${first}${suffix} قرار دارد`,
    reasonEn: `Collision blocked: hole is covered by ${first}${suffix} body`,
  };
}

const MAIN_AE_OUTER_PRIORITY: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
const MAIN_FJ_OUTER_PRIORITY: Record<string, number> = { J: 0, I: 1, H: 2, G: 3, F: 4 };

function sortStripCandidatesOuterFirst(
  stripHoles: ReadonlyArray<BreadboardHole>,
  origHole: BreadboardHole
): BreadboardHole[] {
  const cands = [...stripHoles];
  if (origHole.section === 'main-ae') {
    cands.sort(
      (a, b) => (MAIN_AE_OUTER_PRIORITY[a.rowLabel] ?? 99) - (MAIN_AE_OUTER_PRIORITY[b.rowLabel] ?? 99)
    );
  } else if (origHole.section === 'main-fj') {
    cands.sort(
      (a, b) => (MAIN_FJ_OUTER_PRIORITY[a.rowLabel] ?? 99) - (MAIN_FJ_OUTER_PRIORITY[b.rowLabel] ?? 99)
    );
  } else {
    cands.sort(
      (a, b) =>
        Math.abs(a.colIndex - origHole.colIndex) - Math.abs(b.colIndex - origHole.colIndex) ||
        a.colIndex - b.colIndex
    );
  }
  return cands;
}

/**
 * Phase 21: Electrically-lossless migration & healing for legacy/autosaved wire endpoints.
 *
 * Moves any wire endpoint that is:
 *  1. Blocked by `checkWireEndpointCollision` (underneath a 5161AS/module/IC/passive body, pin, or axial lead), OR
 *  2. Duplicated in the exact same breadboard hole as another wire, OR
 *  3. Hugging row B/I on a `display-7seg-5161as` column while the outermost A/J hole in that same strip is open
 * onto the outermost available unblocked hole in the **EXACT SAME electrical strip (`stripId`)**,
 * preserving 100% electrical connectivity while clearing stale waypoints on relocated wires.
 */
export function relocateBlockedWireEndpoints(
  wires: ReadonlyArray<JumperWire>,
  components: ReadonlyArray<PlacedComponent>,
  modules: ReadonlyArray<BenchModule>
): { wires: JumperWire[]; relocatedCount: number } {
  if (wires.length === 0 || modules.length === 0) {
    return { wires: wires.map((w) => ({ ...w })), relocatedCount: 0 };
  }

  // Index holes by moduleId -> holeId and moduleId -> stripId -> BreadboardHole[]
  const holeMapByMod = new Map<string, Map<string, BreadboardHole>>();
  const stripMapByMod = new Map<string, Map<string, BreadboardHole[]>>();
  for (const mod of modules) {
    const holes = getModuleHoles(mod.kind);
    const byId = new Map<string, BreadboardHole>();
    const byStrip = new Map<string, BreadboardHole[]>();
    for (const h of holes) {
      byId.set(h.holeId, h);
      let list = byStrip.get(h.stripId);
      if (!list) {
        list = [];
        byStrip.set(h.stripId, list);
      }
      list.push(h);
    }
    holeMapByMod.set(mod.id, byId);
    stripMapByMod.set(mod.id, byStrip);
  }

  // Identify every breadboard electrical strip connected to a 5161AS 7-segment display
  const fiveOneSixOneStripKeys = new Set<string>();
  for (const comp of components) {
    if (comp.catalogId !== 'display-7seg-5161as' || comp.benchPos) continue;
    for (const pin of comp.pins) {
      if (pin.boardId === COMP_ENDPOINT_BOARD_ID) continue;
      const h = holeMapByMod.get(pin.boardId)?.get(pin.holeId);
      if (h) fiveOneSixOneStripKeys.add(`${pin.boardId}:${h.stripId}`);
    }
  }

  type EndSlot = 'start' | 'end';
  interface EndpointMeta {
    wireIdx: number;
    slot: EndSlot;
    ep: WireEndpoint;
    style: WireStyle;
    origHole: BreadboardHole | null;
    blocked: boolean;
    hugging5161: boolean;
    kept: boolean;
  }

  const metas: EndpointMeta[] = [];
  for (let i = 0; i < wires.length; i++) {
    const w = wires[i];
    for (const slot of ['start', 'end'] as const) {
      const ep = w[slot];
      if (!ep || ep.boardId === COMP_ENDPOINT_BOARD_ID) {
        metas.push({
          wireIdx: i,
          slot,
          ep,
          style: w.style,
          origHole: null,
          blocked: false,
          hugging5161: false,
          kept: true,
        });
        continue;
      }
      const origHole = holeMapByMod.get(ep.boardId)?.get(ep.holeId) ?? null;
      const blocked = checkWireEndpointCollision(ep, components, modules, w.style).blocked;
      const hugging5161 = Boolean(
        origHole &&
          fiveOneSixOneStripKeys.has(`${ep.boardId}:${origHole.stripId}`) &&
          (origHole.rowLabel === 'B' || origHole.rowLabel === 'I')
      );
      metas.push({
        wireIdx: i,
        slot,
        ep,
        style: w.style,
        origHole,
        blocked,
        hugging5161,
        kept: false,
      });
    }
  }

  const usedHoles = new Set<string>();

  // Pass 1A: Reserve already-valid, non-hugging, non-duplicate endpoints in-place so clean A/J wires stay put
  for (const m of metas) {
    if (m.kept || m.blocked || m.hugging5161) continue;
    const key = makeHoleKey(m.ep.boardId, m.ep.holeId);
    if (!usedHoles.has(key)) {
      usedHoles.add(key);
      m.kept = true;
    }
  }

  // Pass 1B: Reserve valid 5161AS B/I endpoints ONLY when their outermost A/J hole is already taken or blocked
  for (const m of metas) {
    if (m.kept || m.blocked || !m.hugging5161 || !m.origHole) continue;
    const outerRow = m.origHole.rowLabel === 'B' ? 'A' : 'J';
    const stripHoles = stripMapByMod.get(m.ep.boardId)?.get(m.origHole.stripId) ?? [];
    const outerHole = stripHoles.find((h) => h.rowLabel === outerRow);
    const outerAvailable = Boolean(
      outerHole &&
        !usedHoles.has(makeHoleKey(m.ep.boardId, outerHole.holeId)) &&
        !checkWireEndpointCollision(
          { boardId: m.ep.boardId, holeId: outerHole.holeId },
          components,
          modules,
          m.style
        ).blocked
    );
    if (!outerAvailable) {
      const key = makeHoleKey(m.ep.boardId, m.ep.holeId);
      if (!usedHoles.has(key)) {
        usedHoles.add(key);
        m.kept = true;
      }
    }
  }

  // Pass 2: Relocate every blocked, duplicate, or upgradable 5161AS B/I endpoint within its exact electrical strip
  const nextWires: JumperWire[] = wires.map((w) => ({
    ...w,
    start: { ...w.start },
    end: { ...w.end },
  }));
  let relocatedCount = 0;

  for (const m of metas) {
    if (m.kept) continue;
    const origKey = makeHoleKey(m.ep.boardId, m.ep.holeId);
    const origHole = m.origHole;
    const stripHoles = origHole
      ? stripMapByMod.get(m.ep.boardId)?.get(origHole.stripId)
      : undefined;

    if (!origHole || !stripHoles || stripHoles.length === 0) {
      usedHoles.add(origKey);
      continue;
    }

    const candidates = sortStripCandidatesOuterFirst(stripHoles, origHole);
    let chosen: BreadboardHole | null = null;
    for (const cand of candidates) {
      const candKey = makeHoleKey(m.ep.boardId, cand.holeId);
      if (usedHoles.has(candKey)) continue;
      if (
        checkWireEndpointCollision(
          { boardId: m.ep.boardId, holeId: cand.holeId },
          components,
          modules,
          m.style
        ).blocked
      ) {
        continue;
      }
      chosen = cand;
      break;
    }

    if (chosen) {
      const finalKey = makeHoleKey(m.ep.boardId, chosen.holeId);
      usedHoles.add(finalKey);
      if (chosen.holeId !== m.ep.holeId) {
        const targetWire = nextWires[m.wireIdx];
        targetWire[m.slot] = { boardId: m.ep.boardId, holeId: chosen.holeId };
        targetWire.waypoints = [];
        relocatedCount += 1;
      }
    } else {
      // Preserve connectivity if every hole on the strip is physically exhausted
      usedHoles.add(origKey);
    }
  }

  return { wires: nextWires, relocatedCount };
}
