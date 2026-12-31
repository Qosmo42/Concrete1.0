/**
 * CircuitLoft — Live MNA Circuit Physics Engine (Phase 2)
 *
 * Implements:
 * - ISimulationEngine (DC Operating Point, AC Small-Signal, Time-Domain Transient)
 * - Dense Gaussian elimination with partial pivoting (Float64Array)
 * - Damped Newton-Raphson with SPICE pnjlim + markLimited() (never declares convergence on a clamped step)
 * - Op-Amp iteration-0 linear seed + rail-limited tanh saturation
 * - 3-Level Fidelity ('ideal' | 'semi-ideal' | 'realistic'):
 *     * Deterministic per-instance manufacturing tolerance (seeded PRNG)
 *     * Series Rs/ESR, leakage R_leak, tempCoeffPpm drift, stray C / lead L parasitics
 *     * First-principles Johnson-Nyquist, Shot & 1/f noise
 * - Real Electrical Short-Circuit Physics (DC PSU CV->CC/SHORT voltage collapse, AC OCP/SHORT)
 * - Thermal ODE + Permanent Burnout -> TRUE open-circuit (1e9 Ohm, 0 A)
 * - Live createSimulationSignalProvider() feeding TRUE simulated waveforms into RIGOL DS1054Z
 */

import {
  DUAL_OPAMP_CATALOG_IDS,
  getCatalogDevice,
  getDefaultParams15,
  isAntennaCatalogId,
  isOpAmpCatalogId,
  QUAD_OPAMP_CATALOG_IDS,
} from '../catalog';
import { formatEngineeringValue, formatResistance } from '../colorCodes';
import { makeHoleKey } from '../breadboardGeometry';
import {
  resolveSevenSegColor,
  type ACSolution,
  type AntennaRfTelemetry,
  type BarGraphVisualState,
  type BurnReason,
  type CanonicalNetlist,
  type ComponentParameters15,
  type ComponentSimTelemetry,
  type CoSimHooks,
  type DCSolution,
  type FidelityMode,
  type IcLogicVisualState,
  type ISimulationEngine,
  type LiveSimulationResult,
  type MotorVisualState,
  type NetTransientWaveform,
  type PeltierVisualState,
  type PowerShortAlert,
  type ProbeTarget,
  type RelayVisualState,
  type RgbLedVisualState,
  type RigolChannelId,
  type RigolMeasurementId,
  type SevenSegVisualState,
  type SignalSourceProvider,
  type SimulationDomain,
  type SimulationOptions,
  type SpeakerVisualState,
  type TransientSolution,
  type WaveformSampleFrame,
} from '../contracts';
import type { CompiledNetlistResult } from '../netlist';
import { isDigitalLogicCatalogId } from '../phase14Catalog';
import {
  evaluateBlackBoxICs,
  hasDynamicActiveBlackBox,
} from '../blackbox/blackboxEngine';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
} from '../blackbox/blackboxRegistry';
import type {
  BlackBoxDefinition,
  BlackBoxRuntimeSnapshot,
  SavedPcbInternalSubcircuit,
  SavedPcbLiveVisuals,
  SavedPcbSevenSegVisual,
} from '../blackbox/types';
import type {
  AcSourceState,
  AcWaveformType,
  BenchModule,
  IotConfigMap,
  MultimeterState,
  PlacedComponent,
  PlacedSceneObject,
  PsuRegulationMode,
  PsuState,
} from '../types';
import { AMBIENT_TEMP_C, stepComponentThermalAndBurnout } from './thermal';
import {
  evaluateWorkbenchIotModules,
  isIotCatalogId,
  type IotMnaPinDrive,
  type IotMnaRelayContact,
} from './iotLogicModels';
import { decodeSevenSegPattern, evaluateDigitalLogicICs } from './digitalLogicEngine';
import { computeOpticalLdrEffectiveLux } from './sceneRaycast';
import {
  COOLING_FAN_SPECS,
  computeCandleWindState,
  computeComponentThermalCooling,
  computeCoolingFanRpm,
  isCoolingFanCatalogId,
  isCoolingPadCatalogId,
} from '../thermalCoolingPhysics';
import {
  computeEffectiveAntennaResonantHz,
  computeEncoderGrayBits,
  computePeltierThermalState,
  computeSolarCellOutput,
  computeWorkbenchRfAntennas,
} from './phase53Physics';
import { computeWorkbenchEmField } from './emFieldPhysics';

const G_MIN = 1e-9;
const R_OPEN_BURNED = 1e9;
const VT_25C = 0.02585; // kT/q at 300 K
const K_BOLTZMANN = 1.380649e-23;
const Q_ELECTRON = 1.602176634e-19;

// ==================== DETERMINISTIC PRNG FOR REALISTIC TOLERANCE ====================

function hashString32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Deterministic smooth pseudo-Gaussian in (-1, +1) seeded strictly by component ID */
export function deterministicToleranceOffset(componentId: string): number {
  const h1 = hashString32(componentId + ':tol1');
  const h2 = hashString32(componentId + ':tol2');
  const u1 = Math.max(1e-6, (h1 & 0xffffff) / 0x1000000);
  const u2 = (h2 & 0xffffff) / 0x1000000;
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.tanh(z * 0.55);
}

// ==================== SPICE PNJLIM & DENSE LINEAR SOLVER ====================

function pnjlim(
  vNew: number,
  vOld: number,
  vt: number,
  vCrit: number,
  markLimited: () => void
): number {
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * vt) {
    markLimited();
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / vt;
      if (arg > 0) {
        return vOld + vt * Math.log(arg);
      }
      return vCrit;
    }
    return vt * Math.log(Math.max(vNew / vt, 1e-12));
  }
  if (vNew < -120) {
    markLimited();
    return -120;
  }
  return vNew;
}

// ==================== PHASE 43: CACHED CATALOG METADATA & NETLIST CONNECTIVITY ====================

interface CachedCatalogMeta {
  isIdeal: boolean;
  defaults: ComponentParameters15;
}

const catalogMetaCache = new Map<string, CachedCatalogMeta>();

function getCachedCatalogMeta(catalogId: string): CachedCatalogMeta {
  if (catalogId.startsWith('bbx-')) {
    const dev = getCatalogDevice(catalogId);
    return {
      isIdeal: dev?.datasheetKind === 'ideal',
      defaults: getDefaultParams15(catalogId),
    };
  }
  let entry = catalogMetaCache.get(catalogId);
  if (!entry) {
    const dev = getCatalogDevice(catalogId);
    entry = {
      isIdeal: dev?.datasheetKind === 'ideal',
      defaults: getDefaultParams15(catalogId),
    };
    catalogMetaCache.set(catalogId, entry);
  }
  return entry;
}

const baseConnectedNetsCache = new WeakMap<CompiledNetlistResult, Set<string>>();

function getBaseConnectedNets(netlist: CompiledNetlistResult): Set<string> {
  let cached = baseConnectedNetsCache.get(netlist);
  if (!cached) {
    const set = new Set<string>();
    const members = netlist.netMembers;
    for (const netId in members) {
      const mem = members[netId];
      if (mem.wireIds.length > 0 || mem.pinRefs.length > 1) {
        set.add(netId);
      }
    }
    baseConnectedNetsCache.set(netlist, set);
    cached = set;
  }
  return cached;
}

function isPassiveValueCatalogId(catalogId: string): boolean {
  return (
    catalogId.startsWith('res-') ||
    catalogId.startsWith('cap-') ||
    catalogId.startsWith('ind-') ||
    catalogId.startsWith('pot-') ||
    catalogId === 'xtal-16mhz'
  );
}

function resolveComponentParams15(
  catalogId: string,
  defaults: ComponentParameters15,
  compParams: ComponentParameters15 | undefined,
  numericValue: number | undefined
): ComponentParameters15 {
  const overrideNominal = numericValue !== undefined && isPassiveValueCatalogId(catalogId);
  if (!compParams) {
    if (!overrideNominal || defaults.nominalValue === numericValue) {
      return defaults;
    }
    return { ...defaults, nominalValue: numericValue! };
  }
  // Fast zero-alloc path when component already carries a full ComponentParameters15 record
  if (
    typeof compParams.nominalValue === 'number' &&
    typeof compParams.seriesResistanceRs === 'number' &&
    typeof compParams.parallelLeakageR === 'number' &&
    typeof compParams.ratedPowerW === 'number' &&
    typeof compParams.thermalResistanceCPerW === 'number' &&
    typeof compParams.maxTempC === 'number'
  ) {
    if (!overrideNominal || compParams.nominalValue === numericValue) {
      return compParams;
    }
    return { ...compParams, nominalValue: numericValue! };
  }
  const merged: ComponentParameters15 = { ...defaults, ...compParams };
  if (overrideNominal) merged.nominalValue = numericValue!;
  return merged;
}

// Reusable scratch buffers for flat Float64Array MNA linear solver & NR iterations (zero per-solve GC!)
let sharedNzCols = new Int32Array(256);
let sharedNzRows = new Int32Array(256);
let sharedNzVals = new Float64Array(256);
let scratchA = new Float64Array(256 * 256);
let scratchB = new Float64Array(256);
let scratchX = new Float64Array(256);
let scratchXNext = new Float64Array(256);
let scratchPrevJuncV = new Float64Array(256);
let scratchPrevJuncInit = new Uint8Array(256);
let scratchSrcPos = new Int32Array(256);
let scratchSrcNeg = new Int32Array(256);
let scratchRelayCom = new Int32Array(64);
let scratchRelayNo = new Int32Array(64);
let scratchRelayNc = new Int32Array(64);

function ensureSolverScratch(dim: number, juncSlots: number, srcCount: number, relayCount: number): void {
  const matLen = dim * dim;
  if (scratchA.length < matLen) {
    scratchA = new Float64Array(Math.max(matLen, scratchA.length * 2));
  }
  if (scratchB.length < dim) {
    const cap = Math.max(dim, scratchB.length * 2);
    scratchB = new Float64Array(cap);
    scratchX = new Float64Array(cap);
    scratchXNext = new Float64Array(cap);
  }
  if (sharedNzCols.length < dim) {
    const cap = Math.max(dim, sharedNzCols.length * 2);
    sharedNzCols = new Int32Array(cap);
    sharedNzRows = new Int32Array(cap);
    sharedNzVals = new Float64Array(cap);
  }
  if (scratchPrevJuncV.length < juncSlots) {
    const cap = Math.max(juncSlots, scratchPrevJuncV.length * 2);
    scratchPrevJuncV = new Float64Array(cap);
    scratchPrevJuncInit = new Uint8Array(cap);
  }
  if (scratchSrcPos.length < srcCount) {
    const cap = Math.max(srcCount, scratchSrcPos.length * 2);
    scratchSrcPos = new Int32Array(cap);
    scratchSrcNeg = new Int32Array(cap);
  }
  if (scratchRelayCom.length < relayCount) {
    const cap = Math.max(relayCount, scratchRelayCom.length * 2);
    scratchRelayCom = new Int32Array(cap);
    scratchRelayNo = new Int32Array(cap);
    scratchRelayNc = new Int32Array(cap);
  }
}

/** In-place dense Gaussian elimination with partial pivoting (mutates A & b, writes solution into xOut, zero allocs) */
function solveLinearSystemInPlace(
  A: Float64Array,
  b: Float64Array,
  n: number,
  xOut?: Float64Array
): Float64Array | null {
  if (n === 0) return xOut ?? new Float64Array(0);
  if (sharedNzCols.length < n) {
    const cap = Math.max(n, sharedNzCols.length * 2);
    sharedNzCols = new Int32Array(cap);
    sharedNzRows = new Int32Array(cap);
    sharedNzVals = new Float64Array(cap);
  }
  const nzCols = sharedNzCols;
  const nzRows = sharedNzRows;
  const nzVals = sharedNzVals;

  let colOff = 0;
  for (let col = 0; col < n; col++, colOff += n) {
    let pivotRow = col;
    const origDiag = A[colOff + col];
    let maxAbs = origDiag < 0 ? -origDiag : origDiag;
    let nzRowLen = 0;
    let scanOff = colOff + n;
    for (let row = col + 1; row < n; row++, scanOff += n) {
      const aVal = A[scanOff + col];
      if (aVal !== 0) {
        nzRows[nzRowLen++] = row;
        const absVal = aVal < 0 ? -aVal : aVal;
        if (absVal > maxAbs) {
          maxAbs = absVal;
          pivotRow = row;
        }
      }
    }

    if (maxAbs < 1e-15) {
      // Tiny diagonal regularization prevents NaN on disconnected sub-blocks
      A[colOff + col] = 1e-12;
      if (nzRowLen === 0) continue;
    } else if (pivotRow !== col) {
      const pivOff = pivotRow * n;
      for (let k = col; k < n; k++) {
        const tmp = A[colOff + k];
        A[colOff + k] = A[pivOff + k];
        A[pivOff + k] = tmp;
      }
      const tmpB = b[col];
      b[col] = b[pivotRow];
      b[pivotRow] = tmpB;
      // If there was only 1 non-zero below the diagonal and origDiag was 0, swapping made sub-diagonal all zero!
      if (nzRowLen === 1 && origDiag === 0) continue;
    } else if (nzRowLen === 0) {
      // Column is already upper-triangular — zero elimination work needed!
      continue;
    }

    const pivot = A[colOff + col];
    const invPivot = 1 / pivot;
    const bCol = b[col];
    // Collect sparse non-zero column indices & values in the pivot row (L1-contiguous!)
    let nzLen = 0;
    for (let k = col + 1; k < n; k++) {
      const v = A[colOff + k];
      if (v !== 0) {
        nzCols[nzLen] = k;
        nzVals[nzLen] = v;
        nzLen++;
      }
    }
    for (let r = 0; r < nzRowLen; r++) {
      const row = nzRows[r];
      const rowOff = row * n;
      const aRowCol = A[rowOff + col];
      if (aRowCol === 0) continue;
      const factor = aRowCol * invPivot;
      if (factor > -1e-18 && factor < 1e-18) continue;
      A[rowOff + col] = 0;
      for (let m = 0; m < nzLen; m++) {
        A[rowOff + nzCols[m]] -= factor * nzVals[m];
      }
      b[row] -= factor * bCol;
    }
  }

  const x = xOut ?? new Float64Array(n);
  let rowOff = (n - 1) * n;
  for (let row = n - 1; row >= 0; row--, rowOff -= n) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) {
      const aRowK = A[rowOff + k];
      if (aRowK !== 0) {
        sum -= aRowK * x[k];
      }
    }
    const diag = A[rowOff + row];
    const val = diag > 1e-15 || diag < -1e-15 ? sum / diag : 0;
    x[row] = Number.isFinite(val) ? val : 0;
  }
  return x;
}

/** Dense Gaussian elimination with partial pivoting on an n x n row-major Float64Array (non-mutating) */
export function solveLinearSystem(
  mat: Float64Array,
  rhs: Float64Array,
  n: number
): Float64Array | null {
  if (n === 0) return new Float64Array(0);
  return solveLinearSystemInPlace(new Float64Array(mat), new Float64Array(rhs), n, new Float64Array(n));
}

// ==================== INTERNAL CIRCUIT MODEL ====================

export interface InternalVoltageSource {
  id: string;
  posNet: string;
  negNet: string;
  voltageV: number;
  seriesR: number;
  currentLimitA?: number;
  inCurrentLimit?: boolean;
}

export interface InternalComponent {
  id: string;
  catalogId: string;
  designator: string;
  isIdeal: boolean;
  pins: Record<string, string>; // pinId -> netId
  params15: ComponentParameters15;
  fidelity: FidelityMode;
  tempC: number;
  burnedOut: boolean;
  burnReason: BurnReason | null;
  numericValue?: number;
  iotConfig?: IotConfigMap;
  /** Phase 16: Set on reg-lm7805 when fed by an unsmoothed AC rectifier (insufficient filter cap) */
  acBrownout?: boolean;
  /** Phase 16: Set on ic-ne555 when VCC/GND or RESET is disconnected/shorted */
  ne555Halted?: boolean;
  /** True when ic-ne555 is wired in a valid astable oscillator configuration */
  ne555IsAstable?: boolean;
  /** Phase 54: Live 3D optical illuminance (lux) on optical sensors & solar cells without mutating factory params15 */
  effectiveLightLux?: number;
  /** Phase 53: Persisted resettable PTC polyfuse tripped flag from prior step */
  prevPtcTripped?: boolean;
  /** Phase 53: Persisted SPDT relay coil hysteresis state from prior step */
  prevRelayEnergized?: boolean;
}

/** Phase 16: Hex/BCD 7-segment patterns for integrated 4-pin BCD4-7SEG display (0..9, A..F) */
const BCD4_HEX_PATTERNS: readonly [number, number, number, number, number, number, number][] = [
  [1, 1, 1, 1, 1, 1, 0], // 0
  [0, 1, 1, 0, 0, 0, 0], // 1
  [1, 1, 0, 1, 1, 0, 1], // 2
  [1, 1, 1, 1, 0, 0, 1], // 3
  [0, 1, 1, 0, 0, 1, 1], // 4
  [1, 0, 1, 1, 0, 1, 1], // 5
  [1, 0, 1, 1, 1, 1, 1], // 6
  [1, 1, 1, 0, 0, 0, 0], // 7
  [1, 1, 1, 1, 1, 1, 1], // 8
  [1, 1, 1, 1, 0, 1, 1], // 9
  [1, 1, 1, 0, 1, 1, 1], // A
  [0, 0, 1, 1, 1, 1, 1], // b
  [1, 0, 0, 1, 1, 1, 0], // C
  [0, 1, 1, 1, 1, 0, 1], // d
  [1, 0, 0, 1, 1, 1, 1], // E
  [1, 0, 0, 0, 1, 1, 1], // F
];
const BCD4_HEX_CHARS = '0123456789AbCdEF';

/** Phase 16 / 51: Permanent-magnet DC motor steady running back-EMF ratios & 28BYJ-48 stepper phase map */
const MOTOR_FA130_BACK_EMF_FRAC = 0.52;
const MOTOR_TT_BACK_EMF_FRAC = 0.48;
const BLDC_FAN_STARTUP_V = 4.5;
const STEPPER_HALF_STEP_DEG = 5.625;
/** 8-slot magnetic vector table for 4-phase unipolar stepper (Wave, Full-Step & Half-Step sequences) */
const STEPPER_MASK_TO_SLOT: Record<number, number> = {
  0b0001: 0, // IN1
  0b0011: 1, // IN1 + IN2
  0b0010: 2, // IN2
  0b0110: 3, // IN2 + IN3
  0b0100: 4, // IN3
  0b1100: 5, // IN3 + IN4
  0b1000: 6, // IN4
  0b1001: 7, // IN4 + IN1
};

function isMotorActiveCatalogId(cid: string): boolean {
  return (
    cid === 'motor-dc-fa130' ||
    cid === 'motor-dc-tt-gearbox' ||
    cid === 'motor-stepper-28byj48' ||
    isCoolingFanCatalogId(cid)
  );
}

interface AcRectifierDetection {
  rectPosNet: string;
  rectGndNet: string;
  isBridge: boolean;
  vRectPeak: number;
  rippleFreqHz: number;
  cFilterF: number;
  deltaVpp: number;
  vValley: number;
  vAvgDc: number;
}

/**
 * Detect whether an active APS-500X AC source (directly or through one or more transformers)
 * feeds a full-wave bridge (4× discrete diodes or integrated DB107), 2-diode center-tapped
 * full-wave rectifier, or half-wave rectifier stage, and compute filter capacitance, ripple & DC voltage.
 */
function detectAcRectifierStage(
  acHotNet: string | null,
  acNeutNet: string | null,
  acSource: AcSourceState,
  internalComps: InternalComponent[]
): AcRectifierDetection | null {
  if (!acSource.power || !acSource.outputEnabled || !acHotNet || !acNeutNet || acHotNet === acNeutNet) {
    return null;
  }

  const isValidNet = (n: string | undefined): n is string => Boolean(n && !n.startsWith('FLOAT_'));

  // 1. Collect all effective AC source pairs: direct AC source + transformer secondary windings
  interface EffectiveAcPair {
    netA: string;
    netB: string;
    vPeak: number;
  }
  interface EffectiveCtTriple {
    sec1: string;
    sec2: string;
    ct: string;
    vHalfPeak: number;
  }

  const baseVPeak = acSource.vrms * getAcCrestFactor(acSource.waveform);
  const acPairs: EffectiveAcPair[] = [{ netA: acHotNet, netB: acNeutNet, vPeak: baseVPeak }];
  const ctTriples: EffectiveCtTriple[] = [];
  const pairSeen = new Set<string>([
    acHotNet < acNeutNet ? `${acHotNet}|${acNeutNet}` : `${acNeutNet}|${acHotNet}`,
  ]);

  const addAcPair = (a: string, b: string, vPeak: number): boolean => {
    if (!isValidNet(a) || !isValidNet(b) || a === b || vPeak <= 1e-3) return false;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (pairSeen.has(key)) return false;
    pairSeen.add(key);
    acPairs.push({ netA: a, netB: b, vPeak });
    return true;
  };

  // Propagate AC voltage across transformers (up to 3 cascaded stages)
  const xfmrs = internalComps.filter((c) => !c.burnedOut && c.catalogId.startsWith('xfmr-'));
  for (let hop = 0; hop < 3 && xfmrs.length > 0; hop++) {
    let addedAny = false;
    const snapshotLen = acPairs.length;
    for (const xf of xfmrs) {
      const p1 = xf.pins['PRI1'];
      const p2 = xf.pins['PRI2'];
      if (!isValidNet(p1) || !isValidNet(p2) || p1 === p2) continue;
      let matchedPair: EffectiveAcPair | null = null;
      for (let pi = 0; pi < snapshotLen; pi++) {
        const pair = acPairs[pi];
        if ((pair.netA === p1 && pair.netB === p2) || (pair.netA === p2 && pair.netB === p1)) {
          matchedPair = pair;
          break;
        }
      }
      if (!matchedPair) continue;

      const ratio = Math.max(0.005, xf.params15.turnsRatio ?? xf.params15.nominalValue ?? 1.0);
      const vSecFullPeak = matchedPair.vPeak / ratio;
      const s1 = xf.pins['SEC1'];
      const s2 = xf.pins['SEC2'];
      const ct = xf.pins['CT'];

      if (isValidNet(s1) && isValidNet(s2) && s1 !== s2) {
        if (addAcPair(s1, s2, vSecFullPeak)) addedAny = true;
      }
      if (isValidNet(ct)) {
        const vHalfPeak = vSecFullPeak * 0.5;
        if (isValidNet(s1) && s1 !== ct && addAcPair(s1, ct, vHalfPeak)) addedAny = true;
        if (isValidNet(s2) && s2 !== ct && addAcPair(s2, ct, vHalfPeak)) addedAny = true;
        if (
          isValidNet(s1) &&
          isValidNet(s2) &&
          s1 !== s2 &&
          s1 !== ct &&
          s2 !== ct &&
          !ctTriples.some((t) => t.sec1 === s1 && t.sec2 === s2 && t.ct === ct)
        ) {
          ctTriples.push({ sec1: s1, sec2: s2, ct, vHalfPeak });
        }
      }
    }
    if (!addedAny) break;
  }

  const bridgeComps = internalComps.filter(
    (c) =>
      !c.burnedOut &&
      c.catalogId === 'diode-bridge-db107' &&
      isValidNet(c.pins['AC1']) &&
      isValidNet(c.pins['AC2']) &&
      isValidNet(c.pins['PLUS']) &&
      isValidNet(c.pins['MINUS'])
  );

  const rectDiodes = internalComps.filter(
    (c) =>
      !c.burnedOut &&
      c.catalogId.startsWith('diode-') &&
      c.catalogId !== 'diode-bridge-db107' &&
      !c.catalogId.includes('zener') &&
      isValidNet(c.pins['A']) &&
      isValidNet(c.pins['K'])
  );

  if (bridgeComps.length === 0 && rectDiodes.length === 0) return null;

  const vfOf = (d: InternalComponent): number =>
    d.catalogId === 'diode-ideal'
      ? 0.02
      : (d.params15.forwardVoltageV ??
        (d.catalogId === 'diode-1n5819' || d.catalogId === 'diode-1n5822'
          ? 0.35
          : d.catalogId === 'diode-bridge-db107'
            ? 0.72
            : 0.7));

  let rectPosNet: string | null = null;
  let rectGndNet: string | null = null;
  let isBridge = false;
  let diodeDropV = 1.4;
  let vPeakAc = baseVPeak;

  // Prefer downstream (transformer secondary) pairs first, then direct AC source
  const orderedPairs = [...acPairs].reverse();

  // 2A. Integrated full-wave bridge IC (`diode-bridge-db107`) on ANY effective AC pair
  outerDb107: for (const pair of orderedPairs) {
    for (const br of bridgeComps) {
      const ac1 = br.pins['AC1'];
      const ac2 = br.pins['AC2'];
      const pos = br.pins['PLUS'];
      const neg = br.pins['MINUS'];
      if (pos === neg) continue;
      if ((ac1 === pair.netA && ac2 === pair.netB) || (ac1 === pair.netB && ac2 === pair.netA)) {
        rectPosNet = pos;
        rectGndNet = neg;
        isBridge = true;
        diodeDropV = 2 * vfOf(br);
        vPeakAc = pair.vPeak;
        break outerDb107;
      }
    }
  }

  // 2B. Discrete full-wave 4-diode bridge on ANY effective AC pair
  if (!rectPosNet) {
    outerBridge: for (const pair of orderedPairs) {
      const posFromA = rectDiodes.filter((d) => d.pins['A'] === pair.netA);
      const posFromB = rectDiodes.filter((d) => d.pins['A'] === pair.netB);
      const gndToA = rectDiodes.filter((d) => d.pins['K'] === pair.netA);
      const gndToB = rectDiodes.filter((d) => d.pins['K'] === pair.netB);

      for (const d1 of posFromA) {
        const candPos = d1.pins['K'];
        if (candPos === pair.netA || candPos === pair.netB) continue;
        const d2 = posFromB.find((d) => d.pins['K'] === candPos);
        if (!d2) continue;
        for (const d3 of gndToA) {
          const candGnd = d3.pins['A'];
          if (candGnd === candPos || candGnd === pair.netA || candGnd === pair.netB) continue;
          const d4 = gndToB.find((d) => d.pins['A'] === candGnd);
          if (d4) {
            rectPosNet = candPos;
            rectGndNet = candGnd;
            isBridge = true;
            diodeDropV = vfOf(d1) + vfOf(d4);
            vPeakAc = pair.vPeak;
            break outerBridge;
          }
        }
      }
    }
  }

  // 2C. 2-diode center-tapped full-wave rectifier: D1(SEC1 -> POS), D2(SEC2 -> POS), return = CT
  if (!rectPosNet) {
    outerCt: for (const tr of ctTriples) {
      const fromS1 = rectDiodes.filter((d) => d.pins['A'] === tr.sec1);
      const fromS2 = rectDiodes.filter((d) => d.pins['A'] === tr.sec2);
      for (const d1 of fromS1) {
        const candPos = d1.pins['K'];
        if (candPos === tr.sec1 || candPos === tr.sec2 || candPos === tr.ct) continue;
        const d2 = fromS2.find((d) => d.pins['K'] === candPos);
        if (d2) {
          rectPosNet = candPos;
          rectGndNet = tr.ct;
          isBridge = true;
          diodeDropV = 0.5 * (vfOf(d1) + vfOf(d2));
          vPeakAc = tr.vHalfPeak;
          break outerCt;
        }
      }
    }
  }

  // 2D. Fallback: half-wave rectifier (partial bridge or single series diode) on ANY effective AC pair
  if (!rectPosNet) {
    for (const pair of orderedPairs) {
      const posFromA = rectDiodes.filter((d) => d.pins['A'] === pair.netA);
      const gndToB = rectDiodes.filter((d) => d.pins['K'] === pair.netB);
      for (const d1 of posFromA) {
        const candPos = d1.pins['K'];
        if (candPos === pair.netA || candPos === pair.netB) continue;
        const dRet = gndToB.find(
          (d) => d.pins['A'] !== candPos && d.pins['A'] !== pair.netA && d.pins['A'] !== pair.netB
        );
        if (dRet) {
          rectPosNet = candPos;
          rectGndNet = dRet.pins['A'];
          isBridge = false;
          diodeDropV = vfOf(d1) + vfOf(dRet);
          vPeakAc = pair.vPeak;
          break;
        }
      }
      if (rectPosNet) break;
    }
  }
  if (!rectPosNet) {
    for (const pair of orderedPairs) {
      const dHalf = rectDiodes.find(
        (d) => d.pins['A'] === pair.netA && d.pins['K'] !== pair.netA && d.pins['K'] !== pair.netB
      );
      if (dHalf) {
        rectPosNet = dHalf.pins['K'];
        rectGndNet = pair.netB;
        isBridge = false;
        diodeDropV = vfOf(dHalf);
        vPeakAc = pair.vPeak;
        break;
      }
    }
  }

  if (!rectPosNet || !rectGndNet || rectPosNet === rectGndNet) return null;

  // Measure total intact filter capacitance connected between rectPosNet and rectGndNet
  let cFilterF = 0;
  for (const c of internalComps) {
    if (c.burnedOut || !c.catalogId.startsWith('cap-')) continue;
    const p1 = c.pins['1'];
    const p2 = c.pins['2'];
    if (
      (p1 === rectPosNet && p2 === rectGndNet) ||
      (p2 === rectPosNet && p1 === rectGndNet)
    ) {
      const capVal = Math.max(0, c.numericValue ?? c.params15.nominalValue ?? 0);
      cFilterF += capVal;
    }
  }

  // Estimate DC load current drawn from rectPosNet -> rectGndNet (LM78xx/LM317 + downstream + parallel resistors)
  const vRectPeak = Math.max(0, vPeakAc - diodeDropV);
  let iLoadEst = 0;
  for (const c of internalComps) {
    if (c.burnedOut) continue;
    if (
      (c.catalogId === 'reg-lm7805' || c.catalogId === 'reg-lm7812') &&
      c.pins['IN'] === rectPosNet &&
      c.pins['GND'] === rectGndNet
    ) {
      const vRegNom = c.catalogId === 'reg-lm7812' ? 12.0 : 5.0;
      const outNet = c.pins['OUT'];
      let regLoadI = 0;
      if (isValidNet(outNet)) {
        for (const rComp of internalComps) {
          if (rComp.burnedOut || !rComp.catalogId.startsWith('res-')) continue;
          const rp1 = rComp.pins['1'];
          const rp2 = rComp.pins['2'];
          if ((rp1 === outNet && rp2 === rectGndNet) || (rp2 === outNet && rp1 === rectGndNet)) {
            const r = Math.max(5, rComp.numericValue ?? rComp.params15.nominalValue ?? 1000);
            regLoadI += vRegNom / r;
          }
        }
      }
      iLoadEst += regLoadI > 0 ? regLoadI + 0.006 : 0.12;
    } else if (c.catalogId === 'reg-lm317t' && c.pins['IN'] === rectPosNet) {
      iLoadEst += 0.12;
    } else if (c.catalogId.startsWith('res-')) {
      const p1 = c.pins['1'];
      const p2 = c.pins['2'];
      if ((p1 === rectPosNet && p2 === rectGndNet) || (p2 === rectPosNet && p1 === rectGndNet)) {
        const r = Math.max(10, c.numericValue ?? c.params15.nominalValue ?? 1000);
        iLoadEst += vRectPeak / r;
      }
    }
  }
  iLoadEst = Math.max(0.0005, Math.min(1.5, iLoadEst));

  const rippleFreqHz = Math.max(1, acSource.freqHz * (isBridge ? 2 : 1));

  let deltaVpp: number;
  let vValley: number;
  let vAvgDc: number;
  if (cFilterF <= 1e-9) {
    deltaVpp = vRectPeak;
    vValley = 0;
    if (acSource.waveform === 'square') {
      vAvgDc = isBridge ? vRectPeak : 0.5 * vRectPeak;
    } else if (acSource.waveform === 'triangle') {
      vAvgDc = isBridge ? 0.5 * vRectPeak : 0.25 * vRectPeak;
    } else {
      vAvgDc = isBridge ? (2 / Math.PI) * vRectPeak : (1 / Math.PI) * vRectPeak;
    }
  } else {
    deltaVpp = Math.min(vRectPeak, iLoadEst / Math.max(1e-9, rippleFreqHz * cFilterF));
    vValley = Math.max(0, vRectPeak - deltaVpp);
    vAvgDc = Math.max(0, vRectPeak - 0.5 * deltaVpp);
  }

  return {
    rectPosNet,
    rectGndNet,
    isBridge,
    vRectPeak,
    rippleFreqHz,
    cFilterF,
    deltaVpp,
    vValley,
    vAvgDc,
  };
}

/** Exact GL5528 CdS LDR resistance R(lux) = 10k * (10 / lux)^0.7 */
export function computeLdrResistanceOhms(comp: {
  iotConfig?: IotConfigMap;
  params15?: ComponentParameters15;
  effectiveLightLux?: number;
}): number {
  const raw =
    typeof comp.effectiveLightLux === 'number' && Number.isFinite(comp.effectiveLightLux)
      ? comp.effectiveLightLux
      : typeof comp.iotConfig?.lightLux === 'number'
        ? comp.iotConfig.lightLux
        : (comp.params15?.lightLux ?? 100);
  const lux = Math.max(1, Math.min(1000, Number.isFinite(raw) ? raw : 100));
  return 10_000 * Math.pow(10 / lux, 0.7);
}

/** Exact MF52-103 10k NTC Thermistor Steinhart-Hart Beta equation (B = 3950 K, R25 = 10k) */
export function computeNtcResistanceOhms(comp: {
  iotConfig?: IotConfigMap;
  params15?: ComponentParameters15;
}): number {
  const raw =
    typeof comp.iotConfig?.ambientTempC === 'number'
      ? comp.iotConfig.ambientTempC
      : (comp.params15?.ambientTempC ?? 25);
  const tC = Math.max(-10, Math.min(100, Number.isFinite(raw) ? raw : 25));
  return 10_000 * Math.exp(3950 * (1 / (tC + 273.15) - 1 / 298.15));
}

function readDip4States(cfg: IotConfigMap | undefined): [boolean, boolean, boolean, boolean] {
  const arr = cfg?.dipStates;
  if (Array.isArray(arr) && arr.length >= 4) {
    return [Boolean(arr[0]), Boolean(arr[1]), Boolean(arr[2]), Boolean(arr[3])];
  }
  return [
    Boolean(cfg?.dip1),
    Boolean(cfg?.dip2),
    Boolean(cfg?.dip3),
    Boolean(cfg?.dip4),
  ];
}

/** Compute exact analytical NE555 astable period & duty when R_A, R_B, C, VCC, GND, THR=TRG, DIS & RST are all wired */
function computeNe555AstableTiming(
  ne555: InternalComponent,
  allComps: InternalComponent[],
  connectedNetSet?: ReadonlySet<string>
): { periodS: number; duty: number } | null {
  const netGnd = ne555.pins['1'];
  const netTrg = ne555.pins['2'];
  const netRst = ne555.pins['4'];
  const netThr = ne555.pins['6'];
  const netDis = ne555.pins['7'];
  const netVcc = ne555.pins['8'];
  const isWired = (net: string | undefined): boolean =>
    Boolean(net && !net.startsWith('FLOAT_') && (!connectedNetSet || connectedNetSet.has(net)));

  if (
    !isWired(netGnd) ||
    !isWired(netTrg) ||
    !isWired(netRst) ||
    !isWired(netThr) ||
    !isWired(netDis) ||
    !isWired(netVcc)
  ) {
    return null;
  }
  // Authentic astable requires THR (pin 6) tied to TRG (pin 2) and RST != GND
  if (netThr !== netTrg || netRst === netGnd || netVcc === netGnd) return null;
  const rcNode = netThr;

  const connectsRes = (c: InternalComponent, a: string, b: string): boolean => {
    const p1 = c.pins['1'];
    const p2 = c.pins['2'];
    return (p1 === a && p2 === b) || (p1 === b && p2 === a);
  };
  const connectsPotLeg = (c: InternalComponent, a: string, b: string): number | null => {
    const p1 = c.pins['1'];
    const pW = c.pins['W'];
    const p3 = c.pins['3'];
    const rTot = c.numericValue ?? c.params15.nominalValue ?? 10_000;
    const wiper = Math.max(0.05, Math.min(0.95, c.params15.wiperPosition ?? 0.5));
    if ((p1 === a && pW === b) || (p1 === b && pW === a)) return rTot * wiper;
    if ((pW === a && p3 === b) || (pW === b && p3 === a)) return rTot * (1 - wiper);
    if ((p1 === a && p3 === b) || (p1 === b && p3 === a)) return rTot;
    return null;
  };

  let rA = 0;
  let rB = 0;
  let capF = 0;

  for (const c of allComps) {
    if (c.burnedOut) continue;
    if (c.catalogId.startsWith('res-')) {
      const rVal = c.numericValue ?? c.params15.nominalValue ?? 1000;
      if (connectsRes(c, netVcc, netDis)) {
        rA = rA > 0 ? (rA * rVal) / (rA + rVal) : rVal;
      } else if (connectsRes(c, netDis, rcNode)) {
        rB = rB > 0 ? (rB * rVal) / (rB + rVal) : rVal;
      }
    } else if (c.catalogId.startsWith('pot-')) {
      const rLegA = connectsPotLeg(c, netVcc, netDis);
      if (rLegA !== null) {
        rA = rA > 0 ? (rA * rLegA) / (rA + rLegA) : rLegA;
      }
      const rLegB = connectsPotLeg(c, netDis, rcNode);
      if (rLegB !== null) {
        rB = rB > 0 ? (rB * rLegB) / (rB + rLegB) : rLegB;
      }
    } else if (c.catalogId.startsWith('cap-')) {
      if (connectsRes(c, rcNode, netGnd)) {
        capF += c.numericValue ?? c.params15.nominalValue ?? 0;
      }
    }
  }

  if (rA <= 0 || rB <= 0 || capF <= 0) return null;
  const periodS = Math.LN2 * (rA + 2 * rB) * capF;
  const duty = Math.max(0.1, Math.min(0.95, (rA + rB) / (rA + 2 * rB)));
  if (!Number.isFinite(periodS) || periodS <= 1e-7) return null;
  return { periodS, duty };
}

/** Phase 52: Exact hyperabrupt varactor diode voltage-dependent junction capacitance C_j(V_R) = C_j0 / (1 + V_R/V_j)^M */
export function computeVaractorCapF(
  vReverseV: number,
  params15: Partial<ComponentParameters15> | undefined
): number {
  const c0 = Math.max(1e-13, params15?.parasiticCapF || params15?.nominalValue || 42e-12);
  const vj = Math.max(0.25, params15?.varactorVjV ?? 0.75);
  const m = Math.max(0.2, Math.min(2.0, params15?.varactorGradingM ?? 0.55));
  const vr = Math.max(0, vReverseV);
  return c0 / Math.pow(1 + vr / vj, m);
}

/** Phase 52: Live mechanical trimmer capacitor value C(wiper) = C_min + wiper * (C_max - C_min) */
export function computeTrimmerCapF(params15: Partial<ComponentParameters15> | undefined): number {
  const cMin = Math.max(0.5e-12, params15?.trimmerMinCapF ?? 5e-12);
  const cMax = Math.max(cMin + 1e-12, params15?.trimmerMaxCapF ?? 50e-12);
  const w = Math.max(0, Math.min(1, params15?.wiperPosition ?? 0.5));
  return cMin + w * (cMax - cMin);
}

/** Phase 52: Exact Butterworth-Van Dyke (BVD) quartz crystal equivalent circuit parameters for any resonant frequency */
export function computeCrystalBvdParams(
  freqHz: number,
  params15?: Partial<ComponentParameters15>
): { fsHz: number; fpHz: number; rmOhms: number; lmH: number; cmF: number; c0F: number; qFactor: number } {
  const fs = Math.max(1000, freqHz || params15?.nominalValue || 16_000_000);
  const isWatch = fs < 200_000;
  const isMidMHz = !isWatch && fs < 6_000_000;
  // Scale unedited 16 MHz factory defaults (35 Ω / 5 pF / 12 fF) appropriately when frequency band changes
  const rawC0 = params15?.crystalShuntC0F;
  const c0Default = isWatch ? 1.5e-12 : isMidMHz ? 3.5e-12 : 5e-12;
  const c0 = Math.max(
    0.5e-12,
    rawC0 === undefined || ((isWatch || isMidMHz) && Math.abs(rawC0 - 5e-12) < 1e-15) ? c0Default : rawC0
  );
  const rawCm = params15?.crystalMotionalCF;
  const cmDefault = isWatch ? 2.5e-15 : isMidMHz ? 8e-15 : 12e-15;
  const cm = Math.max(
    1e-16,
    rawCm === undefined || ((isWatch || isMidMHz) && Math.abs(rawCm - 12e-15) < 1e-18) ? cmDefault : rawCm
  );
  const omegaS = 2 * Math.PI * fs;
  const lm = 1 / (omegaS * omegaS * cm);
  const rawRm = params15?.crystalEsrOhms;
  const rmDefault = isWatch ? 35_000 : isMidMHz ? 80 : 35;
  const rm = Math.max(
    1,
    rawRm === undefined || ((isWatch || isMidMHz) && Math.abs(rawRm - 35) < 1e-6) ? rmDefault : rawRm
  );
  const fp = fs * Math.sqrt(1 + cm / c0);
  const qFactor = (omegaS * lm) / rm;
  return { fsHz: fs, fpHz: fp, rmOhms: rm, lmH: lm, cmF: cm, c0F: c0, qFactor };
}

export interface ReactiveHistory {
  capPrevV: Map<string, number>;
  indPrevI: Map<string, number>;
  /** L-stable 2nd-order BDF2 prior-step capacitor voltages V^{n-2} */
  capPrevV2?: Map<string, number>;
  /** L-stable 2nd-order BDF2 prior-step inductor currents I^{n-2} */
  indPrevI2?: Map<string, number>;
  /** Previous substep duration dt_{n-1} (s) for variable-step BDF2 */
  prevDtS?: number;
  /** Persisted per-channel Op-Amp output voltages (V) for transient slew-rate limiting */
  prevOpAmpOutV?: Map<string, number>;
  /** When true, force 1st-order Backward Euler for this step (discontinuity / startup guard) */
  useBackwardEuler?: boolean;
  timer555High: Map<string, boolean>;
  /** Phase 25: Keep astable NE555 latch locked to wall-clock phase during live DC reactive substeps */
  lockTimer555Latch?: boolean;
  /** Phase 52: Persisted SCR/TRIAC latch state (0 = OFF, 1 = latched +, -1 = TRIAC latched -) */
  thyristorLatched?: Map<string, -1 | 0 | 1>;
  /** Phase 53: Current transient simulation time in seconds (used by acoustic / time-varying sources) */
  simTimeS?: number;
}

export interface MnaSolveFrameOutput {
  converged: boolean;
  iterations: number;
  nodeVoltagesV: Record<string, number>;
  sourceCurrentsA: Record<string, number>;
  componentMetrics: Record<
    string,
    {
      voltageV: number;
      currentA: number;
      powerW: number;
      ledBrightness: number;
      pinCurrentsA?: Record<string, number>;
    }
  >;
  /** Raw MNA solution vector for optional warm-starting subsequent Newton-Raphson solves */
  rawX?: Float64Array;
}

/** Exact waveform crest factor (V_peak / V_rms): Square = 1.0, Sine = √2, Triangle = √3 */
export function getAcCrestFactor(waveform: AcWaveformType): number {
  if (waveform === 'square') return 1.0;
  if (waveform === 'triangle') return Math.sqrt(3);
  return Math.SQRT2;
}

export function sampleAcWaveform(
  waveform: AcWaveformType,
  vrms: number,
  freqHz: number,
  timeS: number
): number {
  let phase = ((timeS * freqHz) % 1 + 1) % 1;
  if (phase > 1 - 1e-12) phase = 0;
  if (waveform === 'square') {
    // RMS of ±Vpk square wave = Vpk
    return phase < 0.5 ? vrms : -vrms;
  }
  if (waveform === 'triangle') {
    // RMS of ±Vpk triangle wave = Vpk / sqrt(3)
    const vpk = vrms * Math.sqrt(3);
    if (phase < 0.25) return vpk * (phase * 4);
    if (phase < 0.75) return vpk * (2 - phase * 4);
    return vpk * (phase * 4 - 4);
  }
  // Sine wave: Vpk = Vrms * sqrt(2)
  return vrms * Math.SQRT2 * Math.sin(2 * Math.PI * phase);
}

/** Resolve effective nominal value applying fidelity rules (tolerance + temperature drift) */
export function effectivePassiveValue(comp: InternalComponent, baseVal: number): number {
  let val = baseVal;
  if (comp.fidelity === 'realistic') {
    const tolFrac = (comp.params15.tolerancePercent / 100) * deterministicToleranceOffset(comp.id);
    const tcDrift = comp.params15.tempCoeffPpm * 1e-6 * (comp.tempC - AMBIENT_TEMP_C);
    val = val * (1 + tolFrac) * Math.max(0.2, 1 + tcDrift);
  }
  return Math.max(1e-12, val);
}

// Zero-allocation scratch outputs for internal hot-loop diode evaluations
let _diodeI = 0;
let _diodeG = 0;

/**
 * Exact Diode / LED / Zener terminal I(V) and conductance dI/dV with series resistance Rs.
 * Writes directly into `_diodeI` and `_diodeG` (zero heap allocation inside NR loops!).
 */
function evalDiodeExactInto(
  vTerm: number,
  vf: number,
  vt: number,
  iRef: number,
  rs: number,
  zenerV?: number
): void {
  const safeRs = rs > 1e-3 ? rs : 1e-3;
  const hasZener = Boolean(zenerV && zenerV > 0 && vTerm < -zenerV * 0.5);
  const expNegVf = Math.exp(-Math.min(vf / vt, 60));

  // Fast reverse-biased branch when Zener breakdown is inactive
  if (vTerm <= -5 * vt && !hasZener) {
    _diodeI = -iRef * expNegVf;
    _diodeG = 1e-12;
    return;
  }

  let iFwd = 0;
  let gFwd = 0;
  if (vTerm > -5 * vt) {
    const uRaw = (vTerm - vf) / vt;
    if (uRaw <= -14) {
      // Deep sub-threshold: Rs * I_d < 1e-6 V, analytical evaluation matches Newton root to < 1e-11!
      const e = Math.exp(uRaw < -60 ? -60 : uRaw);
      iFwd = iRef * (e - expNegVf);
      const gj = (iRef / vt) * e;
      gFwd = gj / (1 + safeRs * gj);
    } else {
      let vj =
        vTerm > vf
          ? vf + vt * Math.log(Math.max(1e-6, (vTerm - vf) / (safeRs * iRef) + 1))
          : vTerm;
      const vjCap = vf + 25 * vt;
      if (vj > vjCap) vj = vjCap;

      let eFin = 0;
      let localConv = false;
      for (let k = 0; k < 8; k++) {
        let u = (vj - vf) / vt;
        if (u < -60) u = -60;
        else if (u > 28) u = 28;
        const e = Math.exp(u);
        const id = iRef * (e - expNegVf);
        const gd = (iRef / vt) * e;
        const f = vj + safeRs * id - vTerm;
        const df = 1 + safeRs * gd;
        const step = f / df;
        vj -= step;
        if (step > -1e-10 && step < 1e-10) {
          eFin = e;
          localConv = true;
          break;
        }
      }

      if (!localConv) {
        let uFin = (vj - vf) / vt;
        if (uFin < -60) uFin = -60;
        else if (uFin > 28) uFin = 28;
        eFin = Math.exp(uFin);
      }
      iFwd = iRef * (eFin - expNegVf);
      const gj = (iRef / vt) * eFin;
      gFwd = gj / (1 + safeRs * gj);
    }
  } else {
    iFwd = -iRef * expNegVf;
    gFwd = 1e-12;
  }

  if (!hasZener) {
    _diodeI = iFwd;
    _diodeG = gFwd;
    return;
  }

  // Optional Zener reverse avalanche branch (conducts when vTerm < -zenerV)
  const zV = zenerV!;
  const vtZ = 0.04;
  const iRefZ = 0.02;
  const vRev = -vTerm;
  let vz =
    vRev > zV
      ? zV + vtZ * Math.log(Math.max(1e-6, (vRev - zV) / (safeRs * iRefZ) + 1))
      : vRev;
  const vzCap = zV + 25 * vtZ;
  if (vz > vzCap) vz = vzCap;

  let eZ = 0;
  let zConv = false;
  for (let k = 0; k < 8; k++) {
    let u = (vz - zV) / vtZ;
    if (u < -60) u = -60;
    else if (u > 28) u = 28;
    const e = Math.exp(u);
    const iz = iRefZ * e;
    const gz = (iRefZ / vtZ) * e;
    const f = vz + safeRs * iz - vRev;
    const df = 1 + safeRs * gz;
    const step = f / df;
    vz -= step;
    if (step > -1e-10 && step < 1e-10) {
      eZ = e;
      zConv = true;
      break;
    }
  }
  if (!zConv) {
    let uZ = (vz - zV) / vtZ;
    if (uZ < -60) uZ = -60;
    else if (uZ > 28) uZ = 28;
    eZ = Math.exp(uZ);
  }
  const iRev = -iRefZ * eZ;
  const gjZ = (iRefZ / vtZ) * eZ;
  const gRev = gjZ / (1 + safeRs * gjZ);

  _diodeI = iFwd + iRev;
  _diodeG = gFwd + gRev;
}

/**
 * Exact Diode / LED / Zener terminal I(V) and conductance dI/dV with series resistance Rs.
 * Uses shift-stabilized exponential `iRef * exp((v_j - v_f) / v_t)` so high-Vf LEDs (3.2V)
 * never overflow or underflow, and solves `v_j + Rs * I(v_j) = v_term` to 1e-12 accuracy.
 */
export function evalDiodeExact(
  vTerm: number,
  vf: number,
  vt: number,
  iRef: number,
  rs: number,
  zenerV?: number
): { currentA: number; conductanceS: number } {
  evalDiodeExactInto(vTerm, vf, vt, iRef, rs, zenerV);
  return { currentA: _diodeI, conductanceS: _diodeG };
}

// Zero-allocation scratch outputs for internal hot-loop MOSFET evaluations (shared by MNA stamp + telemetry + AC!)
let _mosId = 0;
let _mosGm = 0;
let _mosGds = 1e-8;

function evalMosfetChannelRaw(
  vgs: number,
  vds: number,
  vth: number,
  kn: number,
  lambda: number
): { id: number; gm: number; gds: number } {
  if (vds >= 0) {
    const vov = vgs - vth;
    if (vov > 0) {
      if (vds < vov) {
        const mod = 1 + lambda * vds;
        const base = kn * (vov * vds - 0.5 * vds * vds);
        return {
          id: base * mod,
          gm: kn * vds * mod,
          gds: kn * (vov - vds) * mod + base * lambda,
        };
      }
      const mod = 1 + lambda * vds;
      const base = 0.5 * kn * vov * vov;
      return {
        id: base * mod,
        gm: kn * vov * mod,
        gds: base * lambda + 1e-6,
      };
    }
    return { id: 0, gm: 0, gds: 1e-8 };
  }

  const vsd = -vds;
  const vgd = vgs + vsd;
  const vovR = vgd - vth;
  if (vovR > 0) {
    if (vsd < vovR) {
      const mod = 1 + lambda * vsd;
      const base = kn * (vovR * vsd - 0.5 * vsd * vsd);
      const iRev = base * mod;
      const dIRevDvgd = kn * vsd * mod;
      const dIRevDvsd = kn * (vovR - vsd) * mod + base * lambda;
      return {
        id: -iRev,
        gm: -dIRevDvgd,
        gds: dIRevDvgd + dIRevDvsd,
      };
    }
    const mod = 1 + lambda * vsd;
    const base = 0.5 * kn * vovR * vovR;
    const iRev = base * mod;
    const dIRevDvgd = kn * vovR * mod;
    const dIRevDvsd = base * lambda + 1e-6;
    return {
      id: -iRev,
      gm: -dIRevDvgd,
      gds: dIRevDvgd + dIRevDvsd,
    };
  }
  return { id: 0, gm: 0, gds: 1e-8 };
}

/**
 * Exact unified MOSFET drain current & small-signal Jacobian (gm, gds):
 * - Forward triode & saturation with channel-length modulation `(1 + lambda * vds)`
 * - Reverse channel conduction (`vds < 0`)
 * - Physical series channel/on-resistance `rdsOnOhms` solved via Newton root (`v_i + R_on * I_ch(vgs, v_i) = vds`)
 *   with exact implicit-function derivatives `gm / (1 + R_on * gds_i)` and `gds_i / (1 + R_on * gds_i)`
 * - Parasitic body diode (`vds < -0.65 V`)
 */
function evalMosfetCurrentInto(
  vgs: number,
  vds: number,
  vth: number,
  kn: number,
  rdsOnOhms: number,
  lambda = 0.015
): void {
  let id: number;
  let gm: number;
  let gds: number;

  if (rdsOnOhms > 1e-6) {
    // Solve v_i + rdsOnOhms * I_ch(vgs, v_i) = vds via fast scalar Newton iterations (same sign as vds)
    let vi = vds;
    // Smart initial guess in deep ohmic region so Newton converges in 2-4 steps
    const raw0 = evalMosfetChannelRaw(vgs, vds, vth, kn, lambda);
    if (Math.abs(raw0.id * rdsOnOhms) > 1e-9) {
      const denom0 = 1 + rdsOnOhms * Math.max(0, raw0.gds);
      vi = vds / denom0;
    }
    let ch = evalMosfetChannelRaw(vgs, vi, vth, kn, lambda);
    for (let k = 0; k < 8; k++) {
      const f = vi + rdsOnOhms * ch.id - vds;
      const df = 1 + rdsOnOhms * Math.max(0, ch.gds);
      const step = f / df;
      vi -= step;
      // Keep internal drain-source voltage between 0 and vds (monotonic passive series resistor)
      if (vds >= 0) {
        if (vi < 0) vi = 0;
        else if (vi > vds) vi = vds;
      } else {
        if (vi > 0) vi = 0;
        else if (vi < vds) vi = vds;
      }
      ch = evalMosfetChannelRaw(vgs, vi, vth, kn, lambda);
      if (Math.abs(step) < 1e-10) break;
    }
    const denom = 1 + rdsOnOhms * Math.max(0, ch.gds);
    id = ch.id;
    gm = ch.gm / denom;
    gds = Math.max(1e-8, ch.gds / denom);
  } else {
    const ch = evalMosfetChannelRaw(vgs, vds, vth, kn, lambda);
    id = ch.id;
    gm = ch.gm;
    gds = Math.max(1e-8, ch.gds);
  }

  // Body diode conducts when V_DS < -0.65 V (NMOS) / V_SD < -0.65 V (PMOS)
  if (vds < -0.65) {
    const gBody = 2.0;
    gds += gBody;
    id += gBody * (vds + 0.65);
  }

  _mosId = id;
  _mosGm = gm;
  _mosGds = gds;
}

/** Exported unified MOSFET current/Jacobian helper (shared by MNA engine, telemetry & PSpice AC!) */
export function evalMosfetCurrent(
  vgs: number,
  vds: number,
  vth: number,
  kn: number,
  rdsOnOhms = 0,
  lambda = 0.015
): { id: number; gm: number; gds: number } {
  evalMosfetCurrentInto(vgs, vds, vth, kn, rdsOnOhms, lambda);
  return { id: _mosId, gm: _mosGm, gds: _mosGds };
}

// ==================== PHASE 43: PRE-COMPILED MNA TOPOLOGY PLAN & MINIMUM-DEGREE ORDERING ====================

const enum CompKind {
  BURNED = 0,
  RES = 1,
  FUSE = 2,
  POT = 3,
  LDR = 4,
  NTC = 5,
  SPDT = 6,
  DIP4 = 7,
  MOTOR = 8,
  LM78XX = 9,
  LM317 = 10,
  RGB_LED = 11,
  SEG7 = 12,
  BCD4 = 13,
  TACTILE = 14,
  CAP = 15,
  IND = 16,
  DIODE_LED = 17,
  BJT = 18,
  MOSFET = 19,
  XFMR = 20,
  OPAMP = 21,
  LM393 = 22,
  INA128 = 23,
  NE555 = 24,
  QUIESCENT_2PIN = 25,
  OTHER = 26,
  SHUNT_KELVIN = 27,
  DIODE_BRIDGE = 28,
  CMC_4P = 29,
  STEPPER_4P = 30,
  BLDC_FAN = 31,
  RES_ARRAY_SIP9 = 32,
  VARACTOR = 33,
  XTAL = 34,
  TL431 = 35,
  IGBT = 36,
  SCR = 37,
  TRIAC = 38,
  HBRIDGE_L293D = 39,
  RF_MIXER = 40,
  OPTOCOUPLER = 41,
  OPTO_TRIAC = 42,
  DIAC = 43,
  PHOTODIODE = 44,
  PHOTOTRANSISTOR = 45,
  JFET_N = 46,
  LM79XX = 47,
  BUCK_LM2596 = 48,
  MOV = 49,
  PTC_FUSE = 50,
  LM3914 = 51,
  LED_BARGRAPH_10 = 52,
  SPEAKER = 53,
  PIEZO_DISC = 54,
  ELECTRET_MIC = 55,
  REED_SWITCH = 56,
  ROTARY_ENCODER = 57,
  SSR_RELAY = 58,
  RF_SMA_PORT = 59,
  LM35_TEMP = 60,
  HALL_A3144 = 61,
  PELTIER_TEC = 62,
  RELAY_SPDT = 63,
  TERMINAL_2P = 64,
  ANTENNA_RF = 65,
  ANTENNA_LOOPSTICK = 66,
}

const BARGRAPH_VFS = [2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.05, 2.05, 1.92, 1.92] as const;

const SEG7_PIN_NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'] as const;
const RGB_VFS = [2.0, 3.1, 3.2] as const;

interface PreparedComponent {
  comp: InternalComponent;
  kind: CompKind;
  n0: number;
  n1: number;
  n2: number;
  n3: number;
  n4: number;
  n5: number;
  n6: number;
  n7: number;
  pinIdxArr?: Int32Array;
  dipStates?: [boolean, boolean, boolean, boolean];
  effVal: number;
  pA: number; // Auxiliary precomputed param (e.g. rMetric / gLeak / vt / beta / sign / inaGain)
  pB: number; // Auxiliary precomputed param (e.g. rs / esr / vf / vth / rTop / marginTop)
  pC: number; // Auxiliary precomputed param (e.g. iRef / kn / rBot / marginBot / vfBc)
  pD: number; // Auxiliary precomputed param (e.g. zenerV / vCritBe / gain / rOut / rSecHalf)
  pE: number; // Auxiliary precomputed param (e.g. vCritBc / rIn / defaultPos / invHalfRatio)
  pF: number; // Auxiliary precomputed param (e.g. vtBe / defaultNeg / minTurnOnV / gMag)
  jSlot: number;
  opAmpSlot: number;
  flagA: boolean;
  flagB: boolean;
  flagC: boolean;
  isFloatingBase: boolean;
  strayN0: number;
  strayN1: number;
  strayC: number;
  strayKey: string;
  /** Op-Amp time-domain slew rate limit (V/s; 0 = unlimited / ideal) */
  slewRateVPerS: number;
  /** Transformer primary copper resistance (Ohms) */
  xfmrRPri: number;
  /** Transformer primary magnetizing inductance L_m (Henries) */
  xfmrLmH: number;
}

export interface MnaTopologyPlan {
  groundNet: string;
  orderedNets: string[];
  nodeIndex: Map<string, number>;
  nodeCount: number;
  auxCount: number;
  dim: number;
  preparedComps: PreparedComponent[];
  juncSlotCount: number;
  opAmpCount: number;
  hasTimer555: boolean;
  hasMultiStepIc: boolean;
}

export interface MnaSolveOptions {
  skipMetrics?: boolean;
  skipPinCurrents?: boolean;
  skipNodeObj?: boolean;
}

export function buildMnaTopologyPlan(
  allNetIds: string[],
  groundNet: string,
  components: InternalComponent[],
  sources: InternalVoltageSource[],
  iotRelayContacts?: IotMnaRelayContact[]
): MnaTopologyPlan {
  // 1. Compute component-only pin degree (for deterministic Minimum-Degree Ordering!)
  //    AND total electrical degree (incl. sources & relays, for exact isPinWired / isFloatingTwoPin!)
  const compPinDegree = new Map<string, number>();
  const netDegree = new Map<string, number>();
  const incTotal = (net: string | undefined) => {
    if (!net) return;
    netDegree.set(net, (netDegree.get(net) ?? 0) + 1);
  };
  const incComp = (net: string | undefined) => {
    if (!net) return;
    compPinDegree.set(net, (compPinDegree.get(net) ?? 0) + 1);
    netDegree.set(net, (netDegree.get(net) ?? 0) + 1);
  };

  for (let i = 0; i < sources.length; i++) {
    incTotal(sources[i].posNet);
    incTotal(sources[i].negNet);
  }
  if (iotRelayContacts) {
    for (let i = 0; i < iotRelayContacts.length; i++) {
      incTotal(iotRelayContacts[i].comNet);
      incTotal(iotRelayContacts[i].noNet);
      incTotal(iotRelayContacts[i].ncNet);
    }
  }
  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    if (c.burnedOut) continue;
    const pins = c.pins;
    for (const pk in pins) {
      incComp(pins[pk]);
    }
  }

  // 2. Collect unique non-ground nets and apply Minimum-Degree Ordering (low-degree leaf pins first,
  //    high-degree power/clock hubs LAST -> cuts Gaussian elimination fill-in by 10-30x!)
  const seenNets = new Set<string>();
  seenNets.add(groundNet);
  const orderedNets: string[] = [];
  const registerNet = (net: string | undefined) => {
    if (net && !seenNets.has(net)) {
      seenNets.add(net);
      orderedNets.push(net);
    }
  };
  for (let i = 0; i < allNetIds.length; i++) {
    registerNet(allNetIds[i]);
  }
  // Guarantee every source terminal & relay contact gets its own matrix row (NEVER silently collapses to -1/GND!)
  for (let i = 0; i < sources.length; i++) {
    registerNet(sources[i].posNet);
    registerNet(sources[i].negNet);
  }
  if (iotRelayContacts) {
    for (let i = 0; i < iotRelayContacts.length; i++) {
      registerNet(iotRelayContacts[i].comNet);
      registerNet(iotRelayContacts[i].noNet);
      registerNet(iotRelayContacts[i].ncNet);
    }
  }
  if (orderedNets.length > 8) {
    orderedNets.sort((a, b) => (compPinDegree.get(a) ?? 0) - (compPinDegree.get(b) ?? 0));
  }

  const nodeIndex = new Map<string, number>();
  nodeIndex.set(groundNet, -1);
  const nodeCount = orderedNets.length;
  for (let i = 0; i < nodeCount; i++) {
    nodeIndex.set(orderedNets[i], i);
  }

  const idxOf = (net: string | undefined): number => {
    if (!net) return -1;
    const idx = nodeIndex.get(net);
    return idx === undefined ? -1 : idx;
  };
  const isPinWired = (net: string | undefined): boolean =>
    Boolean(net && !net.startsWith('FLOAT_') && (netDegree.get(net) ?? 0) >= 2);

  // 3. Pre-compile every component into an integer-indexed PreparedComponent record
  let auxCount = 0;
  let juncSlotCount = 0;
  let opAmpCount = 0;
  let hasTimer555 = false;
  let hasMultiStepIc = false;
  const preparedComps: PreparedComponent[] = new Array(components.length);

  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    const cid = comp.catalogId;
    const fid = comp.fidelity;
    const p15 = comp.params15;
    const pins = comp.pins;

    let strayN0 = -1;
    let strayN1 = -1;
    let strayC = 0;
    let strayKey = '';
    if (!comp.burnedOut && fid === 'realistic' && p15.parasiticCapF > 0) {
      let s0: string | undefined;
      let s1: string | undefined;
      for (const pk in pins) {
        if (s0 === undefined) s0 = pins[pk];
        else if (s1 === undefined) {
          s1 = pins[pk];
          break;
        }
      }
      if (s0 !== undefined && s1 !== undefined) {
        strayN0 = idxOf(s0);
        strayN1 = idxOf(s1);
        strayC = p15.parasiticCapF + 2e-12 * p15.hfCouplingFactor;
        strayKey = `${comp.id}:stray`;
      }
    }

    const base: PreparedComponent = {
      comp,
      kind: CompKind.OTHER,
      n0: -1,
      n1: -1,
      n2: -1,
      n3: -1,
      n4: -1,
      n5: -1,
      n6: -1,
      n7: -1,
      effVal: 0,
      pA: 0,
      pB: 0,
      pC: 0,
      pD: 0,
      pE: 0,
      pF: 0,
      jSlot: -1,
      opAmpSlot: -1,
      flagA: false,
      flagB: false,
      flagC: false,
      isFloatingBase: false,
      strayN0,
      strayN1,
      strayC,
      strayKey,
      slewRateVPerS: 0,
      xfmrRPri: 1.0,
      xfmrLmH: 2.5,
    };

    if (comp.burnedOut) {
      base.kind = CompKind.BURNED;
      const pVals = Object.values(pins);
      const arr = new Int32Array(pVals.length);
      for (let k = 0; k < pVals.length; k++) arr[k] = idxOf(pVals[k]);
      base.pinIdxArr = arr;
      preparedComps[i] = base;
      continue;
    }

    const checkFloat2 = (pa: string | undefined, pb: string | undefined): boolean =>
      !pa || !pb || (netDegree.get(pa) ?? 0) <= 1 || (netDegree.get(pb) ?? 0) <= 1;

    if (cid === 'res-array-sip8-10k') {
      base.kind = CompKind.RES_ARRAY_SIP9;
      const pinOrFloat = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      base.n0 = pinOrFloat(pins['COM']);
      const arr = new Int32Array(8);
      for (let k = 0; k < 8; k++) {
        arr[k] = pinOrFloat(pins[`R${k + 1}`]);
      }
      base.pinIdxArr = arr;
      const rElem = Math.max(10, effectivePassiveValue(comp, comp.numericValue ?? p15.nominalValue ?? 10_000));
      base.pA = rElem;
      base.effVal = 1 / rElem;
    } else if (cid === 'res-family-shunt-kelvin') {
      base.kind = CompKind.SHUNT_KELVIN;
      base.n0 = idxOf(pins['F+']);
      base.n1 = idxOf(pins['S+']);
      base.n2 = idxOf(pins['S-']);
      base.n3 = idxOf(pins['F-']);
      const baseR = comp.numericValue ?? p15.nominalValue ?? 0.1;
      const rShunt = Math.max(effectivePassiveValue(comp, baseR), 1e-4);
      const rTrace = Math.max(1e-4, p15.seriesResistanceRs > 0 ? p15.seriesResistanceRs : 1e-4);
      base.pA = rShunt;
      base.effVal = 1 / rShunt;
      base.pB = 1 / rTrace;
      base.isFloatingBase = checkFloat2(pins['F+'], pins['F-']) && checkFloat2(pins['S+'], pins['S-']);
    } else if (cid.startsWith('res-')) {
      base.kind = CompKind.RES;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const baseR = comp.numericValue ?? p15.nominalValue;
      let rEff = effectivePassiveValue(comp, baseR);
      if (fid !== 'ideal') rEff += p15.seriesResistanceRs;
      const rSafe = Math.max(rEff, 1e-4);
      let g = 1 / rSafe;
      if (fid === 'realistic' && p15.parallelLeakageR > 0) {
        g += 1 / p15.parallelLeakageR;
      }
      base.effVal = g;
      base.pA = rSafe;
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid.startsWith('fuse-')) {
      base.kind = CompKind.FUSE;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const rFuse = fid === 'ideal' ? 0.01 : Math.max(0.02, p15.seriesResistanceRs);
      base.effVal = 1 / rFuse;
      base.pA = rFuse;
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid.startsWith('pot-')) {
      base.kind = CompKind.POT;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['W']);
      base.n2 = idxOf(pins['3']);
      const rTotal = effectivePassiveValue(comp, comp.numericValue ?? p15.nominalValue);
      const wiper = Math.max(0.005, Math.min(0.995, p15.wiperPosition ?? 0.5));
      const rTop = Math.max(0.5, rTotal * wiper);
      const rBot = Math.max(0.5, rTotal * (1 - wiper));
      base.pA = 1 / rTop;
      base.pB = rTop;
      base.pC = rBot;
      base.effVal = 1 / rBot;
    } else if (cid === 'sensor-ldr-gl5528') {
      base.kind = CompKind.LDR;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const rLdr = Math.max(10, computeLdrResistanceOhms(comp));
      base.pA = rLdr;
      base.effVal = 1 / rLdr;
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'sensor-ntc-mf52') {
      base.kind = CompKind.NTC;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const rNtc = Math.max(10, computeNtcResistanceOhms(comp));
      base.pA = rNtc;
      base.effVal = 1 / rNtc;
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'sw-slide-spdt' || cid === 'sw-toggle-spdt') {
      base.kind = CompKind.SPDT;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['COM']);
      base.n2 = idxOf(pins['2']);
      base.flagA = Boolean(p15.switchClosed);
    } else if (cid === 'sw-dip-4') {
      base.kind = CompKind.DIP4;
      base.dipStates = readDip4States(comp.iotConfig);
      base.pinIdxArr = new Int32Array([
        idxOf(pins['1A']), idxOf(pins['1B']),
        idxOf(pins['2A']), idxOf(pins['2B']),
        idxOf(pins['3A']), idxOf(pins['3B']),
        idxOf(pins['4A']), idxOf(pins['4B']),
      ]);
    } else if (cid === 'motor-dc-fa130' || cid === 'motor-dc-tt-gearbox') {
      base.kind = CompKind.MOTOR;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
      const isTt = cid === 'motor-dc-tt-gearbox';
      const rArm = Math.max(2, p15.seriesResistanceRs || (isTt ? 15 : 12));
      const backEmfFrac = isTt ? MOTOR_TT_BACK_EMF_FRAC : MOTOR_FA130_BACK_EMF_FRAC;
      const rEff = rArm / (1 - backEmfFrac);
      base.pA = rArm;
      base.pB = rEff;
      base.pC = isTt ? 0.6 : 0.4;
      base.effVal = 1 / rEff;
    } else if (cid === 'motor-stepper-28byj48') {
      base.kind = CompKind.STEPPER_4P;
      const pinIdx = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      base.n0 = pinIdx(pins['COM']);
      base.n1 = pinIdx(pins['IN1']);
      base.n2 = pinIdx(pins['IN2']);
      base.n3 = pinIdx(pins['IN3']);
      base.n4 = pinIdx(pins['IN4']);
      const rCoil = Math.max(10, p15.seriesResistanceRs || 50);
      base.pA = rCoil;
      base.effVal = 1 / rCoil;
    } else if (isCoolingFanCatalogId(cid)) {
      const fanSpec = COOLING_FAN_SPECS[cid];
      base.kind = CompKind.BLDC_FAN;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
      const rRun = Math.max(15, p15.seriesResistanceRs || fanSpec.runResistanceOhm);
      base.pA = rRun;
      base.pB = fanSpec.startupVoltageV;
      base.effVal = 1 / rRun;
    } else if (cid === 'reg-lm7805' || cid === 'reg-lm7812' || cid === 'reg-ams1117-3v3') {
      base.kind = CompKind.LM78XX;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['IN']);
      base.n1 = idxOf(pins['GND']);
      base.n2 = idxOf(pins['OUT']);
      base.pA = cid === 'reg-lm7812' ? 12.0 : cid === 'reg-ams1117-3v3' ? 3.3 : 5.0;
      base.pB = cid === 'reg-ams1117-3v3' ? 1.1 : 1.8;
    } else if (cid === 'reg-lm7912') {
      base.kind = CompKind.LM79XX;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['GND']);
      base.n1 = idxOf(pins['IN']);
      base.n2 = idxOf(pins['OUT']);
      base.pA = 12.0;
      base.pB = 2.0;
    } else if (cid === 'reg-lm2596-adj') {
      base.kind = CompKind.BUCK_LM2596;
      hasMultiStepIc = true;
      const pinOrFloat = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      base.n0 = idxOf(pins['VIN']);
      base.n1 = idxOf(pins['OUT']);
      base.n2 = idxOf(pins['GND']);
      base.n3 = pinOrFloat(pins['FB']);
      base.n4 = pinOrFloat(pins['ON_OFF']);
      base.pA = p15.vRefV ?? 1.23;
      base.pB = Math.max(0.08, p15.seriesResistanceRs || 0.12);
    } else if (cid === 'opto-pc817') {
      base.kind = CompKind.OPTOCOUPLER;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.n2 = idxOf(pins['4']); // Collector
      base.n3 = idxOf(pins['3']); // Emitter
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.8;
      base.pB = p15.forwardVoltageV ?? 1.2;
      base.pC = Math.max(5, p15.seriesResistanceRs || 15);
      base.pD = Math.max(0.2, (p15.ctrPercent ?? 100) / 100);
      base.jSlot = juncSlotCount++;
    } else if (cid === 'opto-moc3021') {
      base.kind = CompKind.OPTO_TRIAC;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.n2 = idxOf(pins['4']); // MT1
      base.n3 = idxOf(pins['6']); // MT2
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.8;
      base.pB = p15.forwardVoltageV ?? 1.15;
      base.pC = Math.max(5, p15.seriesResistanceRs || 18);
      base.pD = Math.max(0.002, p15.gateTriggerCurrentA ?? 0.015);
      base.jSlot = juncSlotCount++;
    } else if (cid === 'diode-diac-db3') {
      base.kind = CompKind.DIAC;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['MT1']);
      base.n1 = idxOf(pins['MT2']);
      base.pA = Math.max(8, p15.breakdownVoltageV ?? 32);
      base.pB = Math.max(2, p15.seriesResistanceRs || 12);
      base.pC = Math.max(0.0001, p15.holdingCurrentA ?? 0.0005);
      base.jSlot = juncSlotCount++;
      base.isFloatingBase = checkFloat2(pins['MT1'], pins['MT2']);
    } else if (cid === 'sensor-photodiode-bpw34') {
      base.kind = CompKind.PHOTODIODE;
      base.n0 = idxOf(pins['A']);
      base.n1 = idxOf(pins['K']);
      const lux = Math.max(0, comp.effectiveLightLux ?? p15.lightLux ?? 250);
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.4;
      base.pB = p15.forwardVoltageV ?? 0.65;
      base.pC = Math.max(2, p15.seriesResistanceRs || 18);
      base.pD = 50e-6 * (lux / 1000); // Photocurrent K -> A (50 µA @ 1000 lx)
      base.jSlot = juncSlotCount++;
      base.isFloatingBase = checkFloat2(pins['A'], pins['K']);
    } else if (cid === 'sensor-phototransistor-5mm') {
      base.kind = CompKind.PHOTOTRANSISTOR;
      base.n0 = idxOf(pins['C']);
      base.n1 = idxOf(pins['E']);
      const lux = Math.max(0, comp.effectiveLightLux ?? p15.lightLux ?? 250);
      const gainScale = Math.max(0.1, (p15.beta ?? 150) / 150);
      base.pA = 0.012 * gainScale * (lux / 1000); // Up to ~12 mA @ 1000 lx
      base.isFloatingBase = checkFloat2(pins['C'], pins['E']);
    } else if (cid === 'jfet-2n5457') {
      base.kind = CompKind.JFET_N;
      base.n0 = idxOf(pins['D']);
      base.n1 = idxOf(pins['S']);
      base.n2 = idxOf(pins['G']);
      base.pA = Math.max(0.0003, p15.jfetIdssA ?? 0.003); // I_DSS
      base.pB = Math.min(-0.4, p15.jfetVpV ?? -2.5); // V_P (< 0)
      base.pC = Math.max(1, p15.seriesResistanceRs || 10);
    } else if (cid === 'prot-mov-14d471k') {
      base.kind = CompKind.MOV;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.pA = Math.max(10, p15.breakdownVoltageV ?? 470);
      base.pB = Math.max(0.2, p15.seriesResistanceRs || 1.5);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'fuse-ptc-rxef050') {
      base.kind = CompKind.PTC_FUSE;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.pA = Math.max(0.05, p15.fuseCurrentA ?? 0.5); // I_hold
      base.pB = Math.max(0.05, p15.seriesResistanceRs || 0.65); // R_cold
      base.flagA = Boolean(comp.prevPtcTripped);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'ic-lm3914') {
      base.kind = CompKind.LM3914;
      hasMultiStepIc = true;
      const pinOrFloat = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      const arr = new Int32Array(18);
      for (let k = 0; k < 18; k++) arr[k] = pinOrFloat(pins[String(k + 1)]);
      base.pinIdxArr = arr;
      base.pA = p15.vRefV ?? 1.25;
    } else if (cid === 'display-led-bargraph-10') {
      base.kind = CompKind.LED_BARGRAPH_10;
      const pinOrFloat = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      const arr = new Int32Array(20);
      for (let s = 0; s < 10; s++) {
        arr[s] = pinOrFloat(pins[`A${s}`]);
        arr[10 + s] = pinOrFloat(pins[`K${s}`]);
      }
      base.pinIdxArr = arr;
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.95;
      base.pB = Math.max(10, p15.seriesResistanceRs || 18);
      base.jSlot = juncSlotCount;
      juncSlotCount += 10;
    } else if (cid === 'audio-speaker-8ohm') {
      base.kind = CompKind.SPEAKER;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
      base.pA = Math.max(2, p15.seriesResistanceRs || 7.6);
      base.effVal = Math.max(1e-6, p15.leadInductanceH || 0.00025);
      base.isFloatingBase = checkFloat2(pins['+'], pins['-']);
    } else if (cid === 'audio-piezo-disc') {
      base.kind = CompKind.PIEZO_DISC;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.effVal = Math.max(1e-12, p15.parasiticCapF || p15.nominalValue || 25e-9);
      base.pA = 1 / Math.max(p15.parallelLeakageR || 2e7, 1e6);
      base.pB = Math.max(50, p15.seriesResistanceRs || 350);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'sensor-mic-electret') {
      base.kind = CompKind.ELECTRET_MIC;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
      base.pA = Math.max(500, p15.seriesResistanceRs || 2200);
      base.pB = Math.max(0, p15.micSignalMv ?? 15) * 1e-3;
      base.isFloatingBase = checkFloat2(pins['+'], pins['-']);
    } else if (cid === 'sw-reed-glass') {
      base.kind = CompKind.REED_SWITCH;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.flagA = Boolean(p15.switchClosed || p15.magneticFieldActive);
      base.pA = Math.max(0.05, p15.seriesResistanceRs || 0.15);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'sw-rotary-ec11') {
      base.kind = CompKind.ROTARY_ENCODER;
      base.n0 = idxOf(pins['A']);
      base.n1 = idxOf(pins['C']);
      base.n2 = idxOf(pins['B']);
      base.n3 = idxOf(pins['SW1']);
      base.n4 = idxOf(pins['SW2']);
      const gray = computeEncoderGrayBits(p15.wiperPosition);
      base.flagA = gray.phaseAClosed;
      base.flagB = gray.phaseBClosed;
      base.flagC = Boolean(p15.switchClosed);
      base.pA = Math.max(0.05, p15.seriesResistanceRs || 0.25);
    } else if (cid === 'relay-ssr-dip4') {
      base.kind = CompKind.SSR_RELAY;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['IN+']);
      base.n1 = idxOf(pins['IN-']);
      base.n2 = idxOf(pins['LOAD1']);
      base.n3 = idxOf(pins['LOAD2']);
      base.pA = VT_25C * 1.8;
      base.pB = p15.forwardVoltageV ?? 1.25;
      base.pC = Math.max(0.05, p15.seriesResistanceRs || 0.25);
      base.jSlot = juncSlotCount++;
    } else if (cid === 'conn-sma-rf') {
      base.kind = CompKind.RF_SMA_PORT;
      base.n0 = idxOf(pins['GND1']);
      base.n1 = idxOf(pins['RF']);
      base.n2 = idxOf(pins['GND2']);
    } else if (cid === 'sensor-lm35-dz') {
      base.kind = CompKind.LM35_TEMP;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['VCC']);
      base.n1 = idxOf(pins['VOUT']);
      base.n2 = idxOf(pins['GND']);
      base.pA = Math.max(0, Math.min(150, p15.ambientTempC ?? 25));
      base.pB = Math.max(0.5, p15.seriesResistanceRs || 5);
    } else if (cid === 'sensor-hall-a3144') {
      base.kind = CompKind.HALL_A3144;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['VCC']);
      base.n1 = idxOf(pins['GND']);
      base.n2 = idxOf(pins['OUT']);
      base.flagA = Boolean(p15.magneticFieldActive || p15.switchClosed);
      base.pA = Math.max(2, p15.seriesResistanceRs || 12);
    } else if (cid === 'thermal-peltier-tec1') {
      base.kind = CompKind.PELTIER_TEC;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
      const rTec = Math.max(0.4, p15.seriesResistanceRs || 2.2);
      base.pA = rTec;
      base.effVal = 1 / rTec;
      base.isFloatingBase = checkFloat2(pins['+'], pins['-']);
    } else if (cid === 'relay-spdt-5v') {
      base.kind = CompKind.RELAY_SPDT;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['COIL1']);
      base.n1 = idxOf(pins['COIL2']);
      base.n2 = idxOf(pins['COM']);
      base.n3 = idxOf(pins['NO']);
      base.n4 = idxOf(pins['NC']);
      base.pA = Math.max(20, p15.seriesResistanceRs || 70);
      base.flagA = Boolean(comp.prevRelayEnergized);
    } else if (cid === 'conn-terminal-kf301' || cid === 'energy-solar-cell-5v') {
      base.kind = CompKind.TERMINAL_2P;
      const k0 = cid === 'energy-solar-cell-5v' ? '+' : '1';
      const k1 = cid === 'energy-solar-cell-5v' ? '-' : '2';
      base.n0 = idxOf(pins[k0]);
      base.n1 = idxOf(pins[k1]);
      base.flagA = cid === 'energy-solar-cell-5v';
    } else if (cid === 'ant-ferrite-loopstick') {
      base.kind = CompKind.ANTENNA_LOOPSTICK;
      base.n0 = idxOf(pins['A']);
      base.n1 = idxOf(pins['TAP']);
      base.n2 = idxOf(pins['B']);
      base.effVal = Math.max(1e-6, p15.nominalValue || 240e-6);
      base.pA = Math.max(0.5, p15.seriesResistanceRs || 3.5);
    } else if (isAntennaCatalogId(cid)) {
      base.kind = CompKind.ANTENNA_RF;
      const p0Key = cid === 'ant-dipole-mini' ? 'FEED_A' : 'SIG';
      const p1Key = cid === 'ant-dipole-mini' ? 'FEED_B' : 'GND';
      base.n0 = idxOf(pins[p0Key]);
      base.n1 = idxOf(pins[p1Key]);
      base.pA = Math.max(5, p15.radiationResistanceOhm ?? (cid === 'ant-dipole-mini' ? 73 : 50));
      base.pB = computeEffectiveAntennaResonantHz(cid, p15);
      base.isFloatingBase = checkFloat2(pins[p0Key], pins[p1Key]);
    } else if (cid === 'reg-lm317t') {
      base.kind = CompKind.LM317;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['ADJ']);
      base.n1 = idxOf(pins['OUT']);
      base.n2 = idxOf(pins['IN']);
    } else if (cid === 'led-rgb-5mm') {
      base.kind = CompKind.RGB_LED;
      base.n0 = idxOf(pins['GND']);
      base.n1 = idxOf(pins['R']);
      base.n2 = idxOf(pins['G']);
      base.n3 = idxOf(pins['B']);
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 2.0;
      base.pB = Math.max(10, p15.seriesResistanceRs || 18);
      base.jSlot = juncSlotCount;
      juncSlotCount += 3;
    } else if (cid === 'display-7seg-5161as') {
      base.kind = CompKind.SEG7;
      const pCom1 = pins['COM1'];
      const pCom2 = pins['COM2'];
      const pCathode = pCom1 && !pCom1.startsWith('FLOAT_') ? pCom1 : pCom2;
      base.n0 = idxOf(pCom1);
      base.n1 = idxOf(pCom2);
      base.n2 = idxOf(pCathode);
      const arr = new Int32Array(8);
      for (let s = 0; s < 8; s++) {
        const pNet = pins[SEG7_PIN_NAMES[s]];
        arr[s] = !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      }
      base.pinIdxArr = arr;
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 2.0;
      base.pB = Math.max(15, p15.seriesResistanceRs || 22);
      base.jSlot = juncSlotCount;
      juncSlotCount += 8;
    } else if (cid === 'display-7seg-bcd4') {
      base.kind = CompKind.BCD4;
      base.pinIdxArr = new Int32Array([
        idxOf(pins['A']), idxOf(pins['B']), idxOf(pins['C']), idxOf(pins['D']),
      ]);
    } else if (cid === 'sw-tactile') {
      base.kind = CompKind.TACTILE;
      base.n0 = idxOf(pins['1A']);
      base.n1 = idxOf(pins['1B']);
      base.n2 = idxOf(pins['2A']);
      base.n3 = idxOf(pins['2B']);
      base.flagA = Boolean(p15.switchClosed);
      base.pA = fid === 'ideal' ? 0.01 : Math.max(0.02, p15.seriesResistanceRs);
    } else if (cid.startsWith('cap-')) {
      base.kind = CompKind.CAP;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const capNom =
        cid === 'cap-trimmer-rf'
          ? computeTrimmerCapF(p15)
          : effectivePassiveValue(comp, comp.numericValue ?? p15.nominalValue);
      base.effVal = capNom;
      base.pA = fid === 'realistic' && p15.parallelLeakageR > 0 ? 1 / p15.parallelLeakageR : 1e-11;
      base.pB = fid === 'ideal' ? 0 : Math.max(0, p15.seriesResistanceRs);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'xtal-16mhz') {
      base.kind = CompKind.XTAL;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      const bvd = computeCrystalBvdParams(comp.numericValue ?? p15.nominalValue ?? 16_000_000, p15);
      base.effVal = bvd.c0F;
      base.pA = bvd.rmOhms;
      base.pB = bvd.lmH;
      base.pC = bvd.cmF;
      base.pD = 1 / Math.max(p15.parallelLeakageR, 1e9);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'ind-family-common-mode') {
      base.kind = CompKind.CMC_4P;
      base.n0 = idxOf(pins['L1_IN']);
      base.n1 = idxOf(pins['L1_OUT']);
      base.n2 = idxOf(pins['L2_IN']);
      base.n3 = idxOf(pins['L2_OUT']);
      base.n5 = nodeCount + auxCount; // aux1 (aux2 = n5 + 1)
      auxCount += 2;
      base.effVal = Math.max(1e-9, effectivePassiveValue(comp, comp.numericValue ?? p15.nominalValue));
      base.pA = fid === 'ideal' ? 0.01 : Math.max(0.02, p15.seriesResistanceRs || 0.35);
      base.pB = Math.max(0, Math.min(0.995, p15.hfCouplingFactor || 0.98)); // k coupling
      base.isFloatingBase = checkFloat2(pins['L1_IN'], pins['L1_OUT']) && checkFloat2(pins['L2_IN'], pins['L2_OUT']);
    } else if (cid.startsWith('ind-')) {
      base.kind = CompKind.IND;
      base.n0 = idxOf(pins['1']);
      base.n1 = idxOf(pins['2']);
      base.effVal = effectivePassiveValue(comp, comp.numericValue ?? p15.nominalValue);
      base.pA = fid === 'ideal' ? 0.005 : Math.max(0.02, p15.seriesResistanceRs);
      base.isFloatingBase = checkFloat2(pins['1'], pins['2']);
    } else if (cid === 'diode-varactor-bb139') {
      base.kind = CompKind.VARACTOR;
      base.n0 = idxOf(pins['A']);
      base.n1 = idxOf(pins['K']);
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.65;
      base.pB = p15.forwardVoltageV ?? 0.72;
      base.pC = Math.max(0.2, p15.seriesResistanceRs || 0.65);
      base.pD = p15.breakdownVoltageV || 30;
      base.pE = 1 / Math.max(p15.parallelLeakageR, 1e7);
      base.jSlot = juncSlotCount++;
      base.isFloatingBase = checkFloat2(pins['A'], pins['K']);
    } else if (cid === 'diode-tl431') {
      base.kind = CompKind.TL431;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['REF']);
      base.n1 = idxOf(pins['A']);
      base.n2 = idxOf(pins['K']);
      base.pA = p15.vRefV ?? 2.495;
      base.pB = Math.max(0.08, p15.seriesResistanceRs || 0.22);
    } else if (cid === 'igbt-irg4bc20u') {
      base.kind = CompKind.IGBT;
      base.n0 = idxOf(pins['G']);
      base.n1 = idxOf(pins['C']);
      base.n2 = idxOf(pins['E']);
      base.pA = Math.max(1.5, p15.vthV ?? 4.5);
      base.pB = Math.max(0.05, p15.rdsOnOhms ?? p15.seriesResistanceRs ?? 0.12);
      base.pC = Math.max(0.7, p15.forwardVoltageV ?? 1.45);
    } else if (cid === 'scr-bt151') {
      base.kind = CompKind.SCR;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['K']);
      base.n1 = idxOf(pins['A']);
      base.n2 = idxOf(pins['G']);
      base.pA = Math.max(0.0005, p15.gateTriggerCurrentA ?? 0.005);
      base.pB = Math.max(0.001, p15.holdingCurrentA ?? 0.01);
      base.pC = p15.forwardVoltageV ?? 1.0;
      base.pD = Math.max(0.05, p15.seriesResistanceRs || 0.14);
      base.jSlot = juncSlotCount++;
    } else if (cid === 'triac-bta16') {
      base.kind = CompKind.TRIAC;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['MT1']);
      base.n1 = idxOf(pins['MT2']);
      base.n2 = idxOf(pins['G']);
      base.pA = Math.max(0.001, p15.gateTriggerCurrentA ?? 0.015);
      base.pB = Math.max(0.002, p15.holdingCurrentA ?? 0.025);
      base.pC = p15.forwardVoltageV ?? 1.15;
      base.pD = Math.max(0.05, p15.seriesResistanceRs || 0.12);
      base.jSlot = juncSlotCount++;
    } else if (cid === 'ic-l293d') {
      base.kind = CompKind.HBRIDGE_L293D;
      hasMultiStepIc = true;
      const pinOrFloat = (pNet: string | undefined) =>
        !pNet || pNet.startsWith('FLOAT_') ? -2 : idxOf(pNet);
      const l293Order = [
        'EN12', 'IN1', 'OUT1', 'GND1', 'GND2', 'OUT2', 'IN2', 'VCC2',
        'EN34', 'IN3', 'OUT3', 'GND3', 'GND4', 'OUT4', 'IN4', 'VCC1',
      ] as const;
      const arr = new Int32Array(16);
      for (let k = 0; k < 16; k++) arr[k] = pinOrFloat(pins[l293Order[k]]);
      base.pinIdxArr = arr;
      base.pA = Math.max(0.5, p15.seriesResistanceRs || 1.8);
      base.pB = p15.vSatMarginV ?? 1.2;
    } else if (cid === 'ic-sa612') {
      base.kind = CompKind.RF_MIXER;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['IN_A']);
      base.n1 = idxOf(pins['IN_B']);
      base.n2 = idxOf(pins['GND']);
      base.n3 = idxOf(pins['OUT_A']);
      base.n4 = idxOf(pins['OUT_B']);
      base.n5 = idxOf(pins['OSC_B']);
      base.n6 = idxOf(pins['OSC_E']);
      base.n7 = idxOf(pins['VCC']);
      base.pA = Math.max(1.0, p15.opampGain ?? 5.0);
      base.pB = Math.max(200, p15.seriesResistanceRs || 1500);
    } else if (cid === 'diode-bridge-db107') {
      base.kind = CompKind.DIODE_BRIDGE;
      base.n0 = idxOf(pins['AC1']);
      base.n1 = idxOf(pins['AC2']);
      base.n2 = idxOf(pins['PLUS']);
      base.n3 = idxOf(pins['MINUS']);
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * 1.75;
      base.pB = p15.forwardVoltageV ?? 0.72;
      base.pC = 0.05;
      base.pD = fid === 'ideal' ? 0.02 : Math.max(0.08, p15.seriesResistanceRs || 0.14);
      base.pE = fid === 'realistic' ? 1 / Math.max(p15.parallelLeakageR, 1e5) : 1e-10;
      base.jSlot = juncSlotCount;
      juncSlotCount += 4;
      base.isFloatingBase = checkFloat2(pins['AC1'], pins['AC2']) && checkFloat2(pins['PLUS'], pins['MINUS']);
    } else if (cid.startsWith('diode-') || cid.startsWith('led-')) {
      base.kind = CompKind.DIODE_LED;
      const isLed = cid.startsWith('led-');
      const isIdealDiode = cid === 'diode-ideal';
      const isTvs = cid === 'diode-tvs-smbj';
      const pAnode = isLed ? pins['1'] : pins['A'];
      const pCathode = isLed ? pins['2'] : pins['K'];
      base.n0 = idxOf(pAnode);
      base.n1 = idxOf(pCathode);
      const vBr = p15.zenerVoltageV || p15.breakdownVoltageV || 0;
      const vfRaw = isIdealDiode ? 0.01 : (p15.forwardVoltageV ?? (isLed ? 2.0 : 0.7));
      const vf = p15.tvsBidirectional && vBr > 0 ? vBr : vfRaw;
      const nIdeality = isIdealDiode
        ? 0.45
        : isLed
          ? 2.0
          : isTvs
            ? 1.25
            : cid === 'diode-1n5819' || cid === 'diode-1n5822'
              ? 1.15
              : 1.75;
      base.pA = VT_25C * (1 + (comp.tempC - 25) / 300) * nIdeality;
      base.pB = vf;
      base.pC = isLed ? 0.02 : 0.05;
      base.pD = isIdealDiode || fid === 'ideal' ? 0.02 : Math.max(isTvs ? 0.05 : 0.1, p15.seriesResistanceRs);
      base.pE = fid === 'realistic' ? 1 / Math.max(p15.parallelLeakageR, 1e5) : 1e-10;
      base.pF = vBr;
      base.flagA = isLed;
      base.jSlot = juncSlotCount++;
      base.isFloatingBase = checkFloat2(pAnode, pCathode);
    } else if (cid.startsWith('bjt-')) {
      base.kind = CompKind.BJT;
      const isPnp =
        p15.bjtPolarity === 'pnp' ||
        cid === 'bjt-2n3906' ||
        cid === 'bjt-bc557b' ||
        cid === 'bjt-bd140';
      base.n0 = idxOf(pins['C']);
      base.n1 = idxOf(pins['B']);
      base.n2 = idxOf(pins['E']);
      const beta = Math.max(10, p15.beta ?? 150);
      const vt = VT_25C * (1 + (comp.tempC - 25) / 300);
      const vfBjt = p15.forwardVoltageV ?? 0.7;
      const isDarlington = vfBjt > 1.05;
      const vtBe = isDarlington ? vt * 2.0 : vt;
      const vfBc = isDarlington ? 0.7 : vfBjt;
      const iRefBjt = 0.01;
      const iSatBe = iRefBjt * Math.exp(-vfBjt / vtBe);
      const iSatBc = iRefBjt * Math.exp(-vfBc / vt);
      base.effVal = isPnp ? -1 : 1;
      base.pA = beta;
      base.pB = vt;
      base.pC = vfBjt;
      base.pD = vtBe * Math.log(vtBe / (Math.SQRT2 * Math.max(iSatBe, 1e-30)));
      base.pE = vt * Math.log(vt / (Math.SQRT2 * Math.max(iSatBc, 1e-30)));
      base.pF = fid === 'ideal' ? 0.05 : Math.max(0.2, p15.seriesResistanceRs);
      base.flagA = isDarlington;
      base.jSlot = juncSlotCount;
      juncSlotCount += 2;
    } else if (cid.startsWith('mosfet-')) {
      base.kind = CompKind.MOSFET;
      const isPmos =
        p15.mosfetChannel === 'pch' ||
        cid === 'mosfet-irf9540' ||
        cid === 'mosfet-irf9540n' ||
        cid === 'mosfet-bs250';
      base.n0 = idxOf(pins['G']);
      base.n1 = idxOf(pins['D']);
      base.n2 = idxOf(pins['S']);
      base.effVal = isPmos ? -1 : 1;
      base.pA = Math.abs(p15.vthV ?? 2.8);
      base.pB = Math.max(0.05, p15.kn ?? 4.0);
      base.pC = p15.rdsOnOhms && p15.rdsOnOhms > 0 ? p15.rdsOnOhms : 0;
      base.jSlot = juncSlotCount++;
    } else if (cid.startsWith('xfmr-')) {
      base.kind = CompKind.XFMR;
      const hasCt = Boolean(pins['CT']);
      base.flagA = hasCt;
      base.n0 = idxOf(pins['PRI1']);
      base.n1 = idxOf(pins['PRI2']);
      base.n2 = idxOf(pins['SEC1']);
      base.n3 = hasCt ? idxOf(pins['CT']) : -1;
      base.n4 = idxOf(pins['SEC2']);
      base.n5 = nodeCount + auxCount; // aux1 (and aux2 = n5 + 1 if hasCt)
      base.n6 = nodeCount + auxCount + (hasCt ? 2 : 1); // internal primary core node nP_int (between R_pri and L_m || core)
      auxCount += hasCt ? 3 : 2;
      const ratio = Math.max(0.005, p15.turnsRatio ?? p15.nominalValue ?? 1.0);
      base.pD = fid === 'ideal' ? 0.01 : Math.max(0.05, p15.seriesResistanceRs * (hasCt ? 0.25 : 0.5));
      base.pE = hasCt ? 1 / (2 * ratio) : 1 / ratio;
      base.pF = fid === 'ideal' ? 1e-5 : 2e-4;
      base.xfmrRPri = fid === 'ideal' ? 0.05 : Math.max(0.5, p15.seriesResistanceRs || 1.0);
      base.xfmrLmH =
        fid === 'ideal'
          ? 100
          : cid === 'xfmr-220-12ct'
            ? 12.0
            : cid === 'xfmr-12-12'
              ? 2.5
              : cid === 'xfmr-audio-10k'
                ? 10.0
                : Math.max(0.2, Math.min(10.0, (p15.seriesResistanceRs || 2.0) * 0.5));
    } else if (isOpAmpCatalogId(cid)) {
      base.kind = CompKind.OPAMP;
      hasMultiStepIc = true;
      const isQuad = QUAD_OPAMP_CATALOG_IDS.has(cid);
      const isDual = DUAL_OPAMP_CATALOG_IDS.has(cid);
      const pVPos = isQuad ? pins['4'] : isDual ? pins['8'] : pins['7'];
      const pVNeg = isQuad ? pins['11'] : pins['4'];
      const pVPosWired = isPinWired(pVPos);
      const pVNegWired = isPinWired(pVNeg);
      const anyRailWired = pVPosWired || pVNegWired;
      const bothRailsWired = pVPosWired && pVNegWired;
      const useImplicitIdealRails = cid === 'opamp-ideal' || (fid === 'ideal' && !anyRailWired);
      const chPins = isQuad
        ? ['3', '2', '1', '5', '6', '7', '10', '9', '8', '12', '13', '14']
        : isDual
          ? ['3', '2', '1', '5', '6', '7']
          : ['3', '2', '6'];
      const arr = new Int32Array(chPins.length);
      for (let k = 0; k < chPins.length; k++) arr[k] = idxOf(pins[chPins[k]]);
      base.pinIdxArr = arr;
      base.n0 = idxOf(pVPos);
      base.n1 = idxOf(pVNeg);
      base.n2 = isQuad || isDual ? idxOf(pins['1']) : idxOf(pins['6']);
      base.flagA = useImplicitIdealRails;
      base.flagB = bothRailsWired;
      base.flagC = pVNegWired;
      const marginTop = fid === 'ideal' ? 0.01 : p15.vSatMarginV ?? 1.5;
      const marginBot =
        fid === 'ideal' ? 0.01 : cid === 'ic-lm358' || cid === 'ic-lm324' ? 0.05 : marginTop;
      base.pA = cid === 'ic-tl081' || cid === 'opamp-ideal' ? 1e12 : Math.max(1e5, p15.parallelLeakageR || 2e6);
      base.pB = marginTop;
      base.pC = marginBot;
      base.pD = p15.opampGain ?? 1e5;
      base.pE = fid === 'ideal' ? 0.1 : Math.max(10, p15.seriesResistanceRs || 75);
      base.pF = fid === 'ideal' ? 0.05 : cid === 'ic-mcp6002' ? 1.6 : 1.9;
      base.effVal = cid === 'ic-mcp6002' ? 5 : 15; // defaultPos
      base.n3 = cid === 'ic-mcp6002' || cid === 'ic-lm358' || cid === 'ic-lm324' ? 0 : -15; // defaultNeg
      base.opAmpSlot = opAmpCount++;
      base.jSlot = juncSlotCount;
      juncSlotCount += arr.length / 3;
      const defaultSrVUs =
        cid === 'ic-ad8051'
          ? 145
          : cid === 'ic-opa2134'
            ? 20
            : cid === 'ic-tl072' || cid === 'ic-tl081'
              ? 13
              : cid === 'ic-ne5532'
                ? 9
                : cid === 'ic-mcp6002'
                  ? 0.6
                  : cid === 'ic-lm358' || cid === 'ic-op07'
                    ? 0.3
                    : 0.5;
      const srVUs = cid === 'opamp-ideal' || fid === 'ideal' ? 0 : (p15.slewRateVUs ?? defaultSrVUs);
      base.slewRateVPerS = srVUs > 0 ? srVUs * 1e6 : 0;
    } else if (cid === 'ic-lm393') {
      base.kind = CompKind.LM393;
      hasMultiStepIc = true;
      const pVPos = pins['8'];
      const pVNeg = pins['4'];
      const pVPosWired = isPinWired(pVPos);
      const pVNegWired = isPinWired(pVNeg);
      base.n0 = idxOf(pVPos);
      base.n1 = idxOf(pVNeg);
      base.n2 = idxOf(pins['1']);
      base.pinIdxArr = new Int32Array([
        idxOf(pins['3']), idxOf(pins['2']), idxOf(pins['1']),
        idxOf(pins['5']), idxOf(pins['6']), idxOf(pins['7']),
      ]);
      base.flagA = fid === 'ideal' && !pVPosWired && !pVNegWired;
      base.flagB = pVPosWired && pVNegWired;
      base.pA = Math.max(12, p15.seriesResistanceRs || 22);
    } else if (cid === 'ic-ina128') {
      base.kind = CompKind.INA128;
      hasMultiStepIc = true;
      const netRG1 = pins['1'];
      const netRG2 = pins['8'];
      const netVPos = pins['7'];
      const netVNeg = pins['4'];
      const pVPosWired = isPinWired(netVPos);
      const pVNegWired = isPinWired(netVNeg);
      base.n0 = idxOf(netRG1);
      base.n1 = idxOf(netRG2);
      base.n2 = idxOf(pins['3']); // InP
      base.n3 = idxOf(pins['2']); // InM
      base.n4 = idxOf(pins['5']); // Ref
      base.n5 = idxOf(pins['6']); // Out
      base.n6 = idxOf(netVPos);
      base.n7 = idxOf(netVNeg);
      base.flagA = fid === 'ideal' && !pVPosWired && !pVNegWired;
      base.flagB = pVPosWired && pVNegWired;
      base.flagC = pVNegWired;

      let gainIna = 1.0;
      if (netRG1 && netRG2 && !netRG1.startsWith('FLOAT_') && !netRG2.startsWith('FLOAT_')) {
        if (netRG1 === netRG2) {
          gainIna = 10_000;
        } else {
          let gExt = 0;
          for (let j = 0; j < components.length; j++) {
            const other = components[j];
            if (other.burnedOut || other.id === comp.id || !other.catalogId.startsWith('res-')) continue;
            const a = other.pins['1'];
            const bNet = other.pins['2'];
            if ((a === netRG1 && bNet === netRG2) || (a === netRG2 && bNet === netRG1)) {
              const rVal = Math.max(
                1,
                effectivePassiveValue(other, other.numericValue ?? other.params15.nominalValue)
              );
              gExt += 1 / rVal;
            }
          }
          if (gExt > 0) gainIna = Math.min(10_000, 1 + 50_000 * gExt);
        }
      }
      base.pA = gainIna;
      base.pB = fid === 'ideal' ? 0.01 : p15.vSatMarginV ?? 1.0;
      base.pD = fid === 'ideal' ? 0.1 : Math.max(10, p15.seriesResistanceRs || 25);
      base.pF = fid === 'ideal' ? 0.05 : 2.0;
    } else if (cid === 'ic-ne555') {
      base.kind = CompKind.NE555;
      hasTimer555 = true;
      hasMultiStepIc = true;
      base.n0 = idxOf(pins['1']); // GND
      base.n1 = idxOf(pins['3']); // OUT
      base.n2 = idxOf(pins['4']); // RST
      base.n3 = idxOf(pins['5']); // CTRL
      base.n4 = idxOf(pins['7']); // DISCH
      base.n5 = idxOf(pins['8']); // VCC
      base.n6 = idxOf(pins['2']); // TRIG
      base.n7 = idxOf(pins['6']); // THRES
      base.flagA = Boolean(pins['4']);
      base.flagB = Boolean(pins['5']);
      base.flagC = isPinWired(pins['2']); // TRIG wired guard
      base.jSlot = juncSlotCount++;
    } else if (
      isDigitalLogicCatalogId(cid) ||
      isBlackBoxCatalogId(cid) ||
      cid === 'sensor-dht22' ||
      cid === 'sensor-hcsr04' ||
      cid === 'sensor-pir-hcsr501' ||
      cid === 'sensor-soil-moisture' ||
      cid === 'actuator-servo-sg90' ||
      cid === 'module-relay-1ch' ||
      cid === 'actuator-buzzer-5v' ||
      cid === 'oled-096-i2c'
    ) {
      base.kind = CompKind.QUIESCENT_2PIN;
      base.n0 = idxOf(pins['VCC']);
      base.n1 = idxOf(pins['GND']);
    } else if (cid === 'rfid-rc522') {
      base.kind = CompKind.QUIESCENT_2PIN;
      base.n0 = idxOf(pins['3V3']);
      base.n1 = idxOf(pins['GND']);
    } else if (cid === 'lcd-16x4-green') {
      base.kind = CompKind.QUIESCENT_2PIN;
      base.n0 = idxOf(pins['VDD']);
      base.n1 = idxOf(pins['VSS']);
    } else if (cid === 'battery-9v-6f22' || cid === 'battery-box-dc') {
      base.kind = CompKind.OTHER;
      base.n0 = idxOf(pins['+']);
      base.n1 = idxOf(pins['-']);
    }

    preparedComps[i] = base;
  }

  return {
    groundNet,
    orderedNets,
    nodeIndex,
    nodeCount,
    auxCount,
    dim: nodeCount + auxCount,
    preparedComps,
    juncSlotCount,
    opAmpCount,
    hasTimer555,
    hasMultiStepIc,
  };
}

let scratchOpAmpSeeded = new Uint8Array(32);

export function solveSingleMnaPoint(
  allNetIds: string[],
  groundNet: string,
  components: InternalComponent[],
  sources: InternalVoltageSource[],
  dtTransientS: number | null,
  history: ReactiveHistory,
  maxIterations = 50,
  iotRelayContacts?: IotMnaRelayContact[],
  warmStart?: Float64Array | Record<string, number>,
  existingPlan?: MnaTopologyPlan,
  opts?: MnaSolveOptions
): MnaSolveFrameOutput {
  const plan =
    existingPlan ??
    buildMnaTopologyPlan(allNetIds, groundNet, components, sources, iotRelayContacts);

  const dim = plan.dim;
  const nodeCount = plan.nodeCount;
  if (dim === 0) {
    return {
      converged: true,
      iterations: 1,
      nodeVoltagesV: { [groundNet]: 0 },
      sourceCurrentsA: {},
      componentMetrics: {},
    };
  }

  const relayCount = iotRelayContacts ? iotRelayContacts.length : 0;
  ensureSolverScratch(dim, plan.juncSlotCount, sources.length, relayCount);
  if (scratchOpAmpSeeded.length < plan.opAmpCount) {
    scratchOpAmpSeeded = new Uint8Array(Math.max(plan.opAmpCount, scratchOpAmpSeeded.length * 2));
  }

  const nodeIndex = plan.nodeIndex;
  const srcPos = scratchSrcPos;
  const srcNeg = scratchSrcNeg;
  for (let i = 0; i < sources.length; i++) {
    const p = nodeIndex.get(sources[i].posNet);
    const n = nodeIndex.get(sources[i].negNet);
    srcPos[i] = p === undefined ? -1 : p;
    srcNeg[i] = n === undefined ? -1 : n;
  }

  const rCom = scratchRelayCom;
  const rNo = scratchRelayNo;
  const rNc = scratchRelayNc;
  if (iotRelayContacts) {
    for (let i = 0; i < relayCount; i++) {
      const rc = iotRelayContacts[i];
      const cIdx = nodeIndex.get(rc.comNet);
      const noIdx = nodeIndex.get(rc.noNet);
      const ncIdx = nodeIndex.get(rc.ncNet);
      rCom[i] = cIdx === undefined ? -1 : cIdx;
      rNo[i] = noIdx === undefined ? -1 : noIdx;
      rNc[i] = ncIdx === undefined ? -1 : ncIdx;
    }
  }

  let x = scratchX;
  let xNext = scratchXNext;
  let hasWarmStart = false;
  if (warmStart instanceof Float64Array && warmStart.length === dim) {
    x.set(warmStart, 0);
    hasWarmStart = true;
  } else {
    x.fill(0, 0, dim);
    if (warmStart && !(warmStart instanceof Float64Array)) {
      let seeded = 0;
      const ordered = plan.orderedNets;
      for (let i = 0; i < nodeCount; i++) {
        const v = warmStart[ordered[i]];
        if (v !== undefined && Number.isFinite(v)) {
          x[i] = v;
          seeded++;
        }
      }
      hasWarmStart = seeded > 0;
    }
  }

  const A = scratchA;
  const b = scratchB;
  const prevJuncV = scratchPrevJuncV;
  const prevJuncInit = scratchPrevJuncInit;
  if (plan.juncSlotCount > 0) prevJuncInit.fill(0, 0, plan.juncSlotCount);
  if (plan.opAmpCount > 0) scratchOpAmpSeeded.fill(0, 0, plan.opAmpCount);

  const prepared = plan.preparedComps;
  const compCount = prepared.length;
  const matLen = dim * dim;

  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    iterations = iter + 1;
    A.fill(0, 0, matLen);
    b.fill(0, 0, dim);

    let limited = false;
    const markLimited = () => {
      limited = true;
    };

    const stampG = (n1: number, n2: number, g: number) => {
      if (!Number.isFinite(g) || g === 0) return;
      if (n1 >= 0) A[n1 * dim + n1] += g;
      if (n2 >= 0) A[n2 * dim + n2] += g;
      if (n1 >= 0 && n2 >= 0) {
        A[n1 * dim + n2] -= g;
        A[n2 * dim + n1] -= g;
      }
    };

    const stampI = (nFrom: number, nTo: number, currentA: number) => {
      if (!Number.isFinite(currentA) || currentA === 0) return;
      if (nFrom >= 0) b[nFrom] -= currentA;
      if (nTo >= 0) b[nTo] += currentA;
    };

    // Baseline gmin to ground for numerical stability on floating islands
    for (let i = 0; i < nodeCount; i++) {
      A[i * dim + i] += G_MIN;
    }

    // 1. Stamp voltage / current-limited Norton bench sources (+ IoT Thevenin pin drivers)
    for (let i = 0; i < sources.length; i++) {
      const p = srcPos[i];
      const n = srcNeg[i];
      if (p === n) continue;
      const src = sources[i];
      if (src.inCurrentLimit && src.currentLimitA !== undefined) {
        stampG(p, n, 1e-5);
        stampI(n, p, src.currentLimitA);
      } else {
        const gSrc = 1 / (src.seriesR > 1e-4 ? src.seriesR : 1e-4);
        stampG(p, n, gSrc);
        stampI(n, p, src.voltageV * gSrc);
      }
    }

    // 1b. Stamp live Phase 5 IoT SPDT Relay contacts (COM<->NO & COM<->NC)
    if (iotRelayContacts && relayCount > 0) {
      for (let i = 0; i < relayCount; i++) {
        const rc = iotRelayContacts[i];
        stampG(rCom[i], rNo[i], 1 / (rc.rComNo > 0.01 ? rc.rComNo : 0.01));
        stampG(rCom[i], rNc[i], 1 / (rc.rComNc > 0.01 ? rc.rComNc : 0.01));
      }
    }

    // 2. Stamp pre-compiled components (zero string hashing / zero heap allocations inside NR loop!)
    for (let ci = 0; ci < compCount; ci++) {
      const pc = prepared[ci];

      // Breadboard stray pin capacitance in Realistic Transient mode
      if (pc.strayC > 0 && dtTransientS) {
        const gStray = pc.strayC / dtTransientS;
        const vPrev =
          history.capPrevV.get(pc.strayKey) ??
          ((pc.strayN0 >= 0 ? x[pc.strayN0] : 0) - (pc.strayN1 >= 0 ? x[pc.strayN1] : 0));
        stampG(pc.strayN0, pc.strayN1, gStray);
        stampI(pc.strayN1, pc.strayN0, gStray * vPrev);
      }

      switch (pc.kind) {
        case CompKind.BURNED: {
          const arr = pc.pinIdxArr!;
          const p0 = arr[0];
          for (let k = 1; k < arr.length; k++) {
            stampG(p0, arr[k], 1 / R_OPEN_BURNED);
          }
          break;
        }

        case CompKind.RES:
        case CompKind.FUSE:
        case CompKind.LDR:
        case CompKind.NTC:
        case CompKind.MOTOR:
          stampG(pc.n0, pc.n1, pc.effVal);
          break;

        case CompKind.STEPPER_4P:
          // 4 unipolar stator phase windings between COM (n0) and IN1..IN4 (n1..n4); -2 = floating
          if (pc.n0 !== -2) {
            if (pc.n1 !== -2) stampG(pc.n0, pc.n1, pc.effVal);
            if (pc.n2 !== -2) stampG(pc.n0, pc.n2, pc.effVal);
            if (pc.n3 !== -2) stampG(pc.n0, pc.n3, pc.effVal);
            if (pc.n4 !== -2) stampG(pc.n0, pc.n4, pc.effVal);
          }
          break;

        case CompKind.BLDC_FAN: {
          // Reverse-polarity-protected BLDC cooling fan with C-infinity smooth tanh transition around startup threshold (~4.5V)
          // so Newton-Raphson converges quadratically even with arbitrary series resistance!
          const vPrev =
            iter === 0 && !hasWarmStart
              ? 6.0
              : (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          if (vPrev <= 0) {
            stampG(pc.n0, pc.n1, 1e-6);
          } else {
            const gStandby = 1 / 1200;
            const gRun = pc.effVal;
            const u = Math.max(-30, Math.min(30, (vPrev - pc.pB) / 0.28));
            const th = Math.tanh(u);
            const s = 0.5 * (1 + th);
            const dsdv = (0.5 / 0.28) * (1 - th * th);
            const iStandby = vPrev * gStandby;
            const vRunEff = Math.max(0, vPrev - 0.6);
            const iRun = vRunEff * gRun;
            const iTot = (1 - s) * iStandby + s * iRun;
            const gEff = Math.max(
              1e-6,
              (1 - s) * gStandby + s * (vPrev > 0.6 ? gRun : 0) + dsdv * (iRun - iStandby)
            );
            stampG(pc.n0, pc.n1, gEff);
            stampI(pc.n0, pc.n1, iTot - gEff * vPrev);
          }
          break;
        }

        case CompKind.RES_ARRAY_SIP9: {
          if (pc.n0 !== -2 && pc.pinIdxArr) {
            const arr = pc.pinIdxArr;
            for (let k = 0; k < 8; k++) {
              if (arr[k] !== -2) stampG(pc.n0, arr[k], pc.effVal);
            }
          }
          break;
        }

        case CompKind.XTAL: {
          // HC-49S Quartz Crystal: open insulator in DC, BVD shunt C0 + motional RLC companion in Transient
          stampG(pc.n0, pc.n1, pc.pD);
          if (dtTransientS && dtTransientS > 0) {
            const vPrev = history.capPrevV.get(pc.comp.id) ?? 0;
            const gC0 = pc.effVal / dtTransientS;
            stampG(pc.n0, pc.n1, gC0);
            stampI(pc.n1, pc.n0, gC0 * vPrev);
            // Series motional branch companion (R_m + L_m/dt + dt/C_m)
            const rMot = pc.pA + pc.pB / dtTransientS + dtTransientS / Math.max(pc.pC, 1e-18);
            const gMot = 1 / Math.max(rMot, 1);
            const iMotPrev = history.indPrevI.get(pc.comp.id) ?? 0;
            const vCmPrev = history.capPrevV.get(`${pc.comp.id}:cm`) ?? 0;
            const vEq = vCmPrev - (pc.pB / dtTransientS) * iMotPrev;
            stampG(pc.n0, pc.n1, gMot);
            stampI(pc.n1, pc.n0, gMot * vEq);
          }
          break;
        }

        case CompKind.VARACTOR: {
          // BB139 Hyperabrupt Varactor: forward PN diode + voltage-controlled reverse junction capacitance C_j(V_R)
          const nA = pc.n0;
          const nK = pc.n1;
          const vRaw = (nA >= 0 ? x[nA] : 0) - (nK >= 0 ? x[nK] : 0);
          const slot = pc.jSlot;
          const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? (hasWarmStart ? vRaw : -2.0) : vRaw);
          let vd = iter === 0 ? vOld : vRaw;
          if (iter > 0 && Math.abs(vRaw - vOld) > 2.5) {
            vd = pnjlim(vRaw, vOld, pc.pA * 4, pc.pB + pc.pA * 2, markLimited);
          }
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.02, pc.pC, pc.pD);
          const gTot = _diodeG + pc.pE;
          const iTot = _diodeI + pc.pE * vd;
          prevJuncV[slot] = vd;
          prevJuncInit[slot] = 1;
          stampG(nA, nK, gTot);
          stampI(nA, nK, iTot - gTot * vd);
          if (dtTransientS && dtTransientS > 0) {
            const cVar = computeVaractorCapF(Math.max(0, -vd), pc.comp.params15);
            const vPrev = history.capPrevV.get(pc.comp.id) ?? vd;
            const gCap = 1 / Math.max(dtTransientS / cVar + pc.pC, 1e-4);
            stampG(nA, nK, gCap);
            stampI(nK, nA, gCap * vPrev);
          }
          break;
        }

        case CompKind.TL431: {
          // Programmable Shunt Voltage Reference (REF=n0, A=n1, K=n2; V_ref = 2.495 V)
          const nRef = pc.n0;
          const nA = pc.n1;
          const nK = pc.n2;
          const vRef = nRef >= 0 ? x[nRef] : 0;
          const vA = nA >= 0 ? x[nA] : 0;
          const vK = nK >= 0 ? x[nK] : 0;
          const vRefA = vRef - vA;
          const vKA = vK - vA;
          // High-impedance REF sense input (~2 µA bias) + off-state cathode leakage
          stampG(nRef, nA, 1e-7);
          stampG(nK, nA, 1e-7);
          // Smooth reverse substrate diode (A -> K) so reverse bias conducts cleanly without discontinuous traps
          const revD = evalDiodeExact(vA - vK, 0.68, VT_25C * 1.5, 0.05, 0.4);
          stampG(nA, nK, revD.conductanceS);
          stampI(nA, nK, revD.currentA - revD.conductanceS * (vA - vK));
          // Smooth strictly monotonic forward shunt regulator I_KA(vRefA, vKA) flowing K -> A
          const vTarget = pc.pA;
          const ks = 0.004;
          const gmMax = 1 / Math.max(0.06, pc.pB * 0.45);
          const u = (vRefA - vTarget) / ks;
          const sig = u > 35 ? 1 : u < -35 ? 0 : 1 / (1 + Math.exp(-u));
          const softp = u > 20 ? u : u < -35 ? 0 : Math.log1p(Math.exp(u));
          const kaScale = vKA > 0 ? vKA / (vKA + 0.35) : 0;
          const dKaScale = vKA > 0 ? 0.35 / ((vKA + 0.35) * (vKA + 0.35)) : 0;
          const iBase = gmMax * ks * softp;
          const iKa = iBase * kaScale;
          const gm = gmMax * sig * kaScale;
          const gKa = iBase * dKaScale + 1e-6;
          if (nK >= 0) {
            A[nK * dim + nK] += gKa;
            if (nA >= 0) A[nK * dim + nA] -= gKa + gm;
            if (nRef >= 0) A[nK * dim + nRef] += gm;
          }
          if (nA >= 0) {
            if (nK >= 0) A[nA * dim + nK] -= gKa;
            A[nA * dim + nA] += gKa + gm;
            if (nRef >= 0) A[nA * dim + nRef] -= gm;
          }
          const iEq = iKa - gKa * vKA - gm * vRefA;
          stampI(nK, nA, iEq);
          break;
        }

        case CompKind.IGBT: {
          // High-voltage IGBT (G=n0, C=n1, E=n2): insulated gate + MOSFET threshold + BJT V_CE(sat) knee
          const nG = pc.n0;
          const nC = pc.n1;
          const nE = pc.n2;
          const vGE = (nG >= 0 ? x[nG] : 0) - (nE >= 0 ? x[nE] : 0);
          const vCE = (nC >= 0 ? x[nC] : 0) - (nE >= 0 ? x[nE] : 0);
          // Insulated oxide gate (~1 GΩ DC input impedance)
          stampG(nG, nE, 1e-9);
          stampG(nC, nE, 1e-8);
          if (vCE < -0.65) {
            // Co-pack freewheeling body diode (E -> C)
            const gBody = 2.5;
            stampG(nC, nE, gBody);
            stampI(nC, nE, gBody * (vCE + 0.65) - gBody * vCE);
          } else {
            const vTh = pc.pA;
            const gMax = 1 / pc.pB;
            const vKnee = Math.max(0.8, pc.pC - 0.35);
            const uG = Math.max(-30, Math.min(30, (vGE - vTh) / 0.35));
            const sG = 1 / (1 + Math.exp(-uG));
            const dsG = (sG * (1 - sG)) / 0.35;
            const gCh = gMax * sG;
            const uC = Math.max(-30, Math.min(30, (vCE - vKnee) / 0.12));
            const sC = 1 / (1 + Math.exp(-uC));
            const softC = (uC > 20 ? uC : Math.log1p(Math.exp(uC))) * 0.12;
            const iCe = gCh * softC;
            const gCe = Math.max(1e-8, gCh * sC);
            const gM = gMax * dsG * softC;
            if (nC >= 0) {
              A[nC * dim + nC] += gCe;
              if (nE >= 0) A[nC * dim + nE] -= gCe + gM;
              if (nG >= 0) A[nC * dim + nG] += gM;
            }
            if (nE >= 0) {
              if (nC >= 0) A[nE * dim + nC] -= gCe;
              A[nE * dim + nE] += gCe + gM;
              if (nG >= 0) A[nE * dim + nG] -= gM;
            }
            stampI(nC, nE, iCe - gCe * vCE - gM * vGE);
          }
          break;
        }

        case CompKind.SCR: {
          // Latching Silicon Controlled Rectifier (K=n0, A=n1, G=n2)
          const nK = pc.n0;
          const nA = pc.n1;
          const nG = pc.n2;
          const vK = nK >= 0 ? x[nK] : 0;
          const vA = nA >= 0 ? x[nA] : 0;
          const vG = nG >= 0 ? x[nG] : 0;
          const vGK = vG - vK;
          const vAK = vA - vK;
          // Gate-Cathode PN diode junction (Vf ~0.70V, Rg ~32Ω)
          evalDiodeExactInto(vGK, 0.7, VT_25C * 1.6, 0.01, 32);
          const gGate = _diodeG + 1e-7;
          const iGate = _diodeI + 1e-7 * vGK;
          stampG(nG, nK, gGate);
          stampI(nG, nK, iGate - gGate * vGK);

          const prevLatched = (history.thyristorLatched?.get(pc.comp.id) ?? 0) === 1;
          const slotLatched = prevJuncInit[pc.jSlot] && prevJuncV[pc.jSlot] > 0.5;
          // Strictly trigger from datasheet gate trigger current I_GT (pc.pA), never a hardcoded voltage shortcut!
          const triggered = iGate >= pc.pA && vAK > 0.75;
          const conducting = (prevLatched || slotLatched || triggered) && vAK > 0.55;
          if (conducting) {
            prevJuncV[pc.jSlot] = 1;
            prevJuncInit[pc.jSlot] = 1;
            evalDiodeExactInto(vAK, pc.pC, VT_25C * 1.8, 0.05, pc.pD);
            const gOn = _diodeG + 1e-6;
            const iOn = _diodeI + 1e-6 * vAK;
            stampG(nA, nK, gOn);
            stampI(nA, nK, iOn - gOn * vAK);
          } else {
            stampG(nA, nK, 1e-8);
          }
          break;
        }

        case CompKind.TRIAC: {
          // Bidirectional 4-Quadrant AC Power TRIAC (MT1=n0, MT2=n1, G=n2)
          const n1 = pc.n0;
          const n2 = pc.n1;
          const nG = pc.n2;
          const v1 = n1 >= 0 ? x[n1] : 0;
          const v2 = n2 >= 0 ? x[n2] : 0;
          const vG = nG >= 0 ? x[nG] : 0;
          const vG1 = vG - v1;
          const v21 = v2 - v1;
          // Bidirectional gate junction G <-> MT1
          const absVg = Math.abs(vG1);
          const signVg = vG1 >= 0 ? 1 : -1;
          evalDiodeExactInto(absVg, 0.72, VT_25C * 1.7, 0.015, 28);
          const gGate = _diodeG + 1e-7;
          const iGateSigned = signVg * _diodeI + 1e-7 * vG1;
          stampG(nG, n1, gGate);
          stampI(nG, n1, iGateSigned - gGate * vG1);

          const prevDir = history.thyristorLatched?.get(pc.comp.id) ?? 0;
          const slotDir = prevJuncInit[pc.jSlot] ? Math.round(prevJuncV[pc.jSlot]) : 0;
          // Strictly trigger from datasheet gate trigger current I_GT (pc.pA) in all 4 quadrants!
          const gateFiring = Math.abs(iGateSigned) >= pc.pA;
          let activeDir = 0;
          if ((prevDir === 1 || slotDir === 1 || gateFiring) && v21 > 0.65) {
            activeDir = 1;
          } else if ((prevDir === -1 || slotDir === -1 || gateFiring) && v21 < -0.65) {
            activeDir = -1;
          }
          if (activeDir !== 0) {
            prevJuncV[pc.jSlot] = activeDir;
            prevJuncInit[pc.jSlot] = 1;
            evalDiodeExactInto(activeDir * v21, pc.pC, VT_25C * 1.9, 0.05, pc.pD);
            const gOn = _diodeG + 1e-6;
            const iSigned = activeDir * _diodeI + 1e-6 * v21;
            stampG(n2, n1, gOn);
            stampI(n2, n1, iSigned - gOn * v21);
          } else {
            stampG(n2, n1, 1e-8);
          }
          break;
        }

        case CompKind.HBRIDGE_L293D: {
          // L293D Dual Full H-Bridge Motor Driver (VCC1 logic + VCC2 motor supply + High-Z disable)
          const arr = pc.pinIdxArr!;
          // Tie all wired GND pins (indices 3, 4, 11, 12) together cleanly
          const gndIndices = [3, 4, 11, 12];
          let nGnd = -2;
          for (const gi of gndIndices) {
            if (arr[gi] !== -2) {
              if (nGnd === -2) nGnd = arr[gi];
              else if (arr[gi] !== nGnd) stampG(nGnd, arr[gi], 20);
            }
          }
          const nVcc1 = arr[15];
          const nVcc2 = arr[7];
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vVcc1 = nVcc1 !== -2 ? (nVcc1 >= 0 ? x[nVcc1] : 0) : vGnd;
          const vVcc2 = nVcc2 !== -2 ? (nVcc2 >= 0 ? x[nVcc2] : 0) : vGnd;
          const logicPowered = nGnd !== -2 && nVcc1 !== -2 && vVcc1 - vGnd >= 3.0;
          const motorPowered = nGnd !== -2 && nVcc2 !== -2 && vVcc2 - vGnd >= 2.0;
          if (logicPowered) stampG(nVcc1, nGnd, 1 / 420); // ~12 mA logic quiescent draw (~0.06 W @ 5 V)
          if (motorPowered) stampG(nVcc2, nGnd, 1 / 12000); // ~2 mA motor supply quiescent draw (~0.048 W @ 24 V)
          if (logicPowered && motorPowered) {
            const gDrv = 1 / pc.pA;
            const vHiDrop = pc.pB;
            const vLoDrop = Math.min(0.95, pc.pB * 0.75);
            const channels: ReadonlyArray<[number, number, number]> = [
              [0, 1, 2],   // EN12, IN1, OUT1
              [0, 6, 5],   // EN12, IN2, OUT2
              [8, 9, 10],  // EN34, IN3, OUT3
              [8, 14, 13], // EN34, IN4, OUT4
            ];
            for (const [iEn, iIn, iOut] of channels) {
              const nEn = arr[iEn];
              const nIn = arr[iIn];
              const nOut = arr[iOut];
              if (nOut === -2) continue;
              const enHigh = nEn !== -2 && (nEn >= 0 ? x[nEn] : 0) - vGnd >= 2.0;
              if (!enHigh) {
                stampG(nOut, nGnd, 1e-7); // High-Z coast when EN is LOW
                continue;
              }
              const inHigh = nIn !== -2 && (nIn >= 0 ? x[nIn] : 0) - vGnd >= 2.0;
              if (inHigh) {
                // High-side Darlington driver pulling OUT toward VCC2 - vHiDrop
                stampG(nVcc2, nOut, gDrv);
                stampI(nOut, nVcc2, gDrv * vHiDrop);
              } else {
                // Low-side Darlington sink pulling OUT toward GND + vLoDrop
                stampG(nOut, nGnd, gDrv);
                stampI(nGnd, nOut, gDrv * vLoDrop);
              }
            }
          }
          break;
        }

        case CompKind.RF_MIXER: {
          // SA612A / NE612 Active Gilbert-Cell Double-Balanced RF Mixer (OUT_A/B = V_Q ± 0.5*G*vRF*tanh(vLO/0.25))
          const nInA = pc.n0;
          const nInB = pc.n1;
          const nGnd = pc.n2;
          const nOutA = pc.n3;
          const nOutB = pc.n4;
          const nOscB = pc.n5;
          const nOscE = pc.n6;
          const nVcc = pc.n7;
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vVcc = nVcc >= 0 ? x[nVcc] : 0;
          const vSup = vVcc - vGnd;
          const rPort = pc.pB; // 1.5 kΩ input & output differential impedance
          stampG(nInA, nInB, 1 / rPort);
          stampG(nOscB, nOscE, 1 / rPort);
          stampG(nInA, nGnd, 1e-5);
          stampG(nInB, nGnd, 1e-5);
          stampG(nOscB, nGnd, 1e-5);
          stampG(nOscE, nGnd, 1e-5);
          if (vSup >= 4.0) {
            stampG(nVcc, nGnd, 1 / 2000); // ~2.8 mA quiescent supply current
            const vRf = (nInA >= 0 ? x[nInA] : 0) - (nInB >= 0 ? x[nInB] : 0);
            const vLo = (nOscB >= 0 ? x[nOscB] : 0) - (nOscE >= 0 ? x[nOscE] : 0);
            const vMixDiff = Math.max(
              -0.45 * vSup,
              Math.min(0.45 * vSup, pc.pA * vRf * Math.tanh(vLo / 0.25))
            );
            const vQ = vGnd + Math.max(1.2, vSup - 1.4);
            const gOut = 1 / rPort;
            const vOutATarget = vQ + 0.5 * vMixDiff;
            const vOutBTarget = vQ - 0.5 * vMixDiff;
            stampG(nOutA, nGnd, gOut);
            stampI(nGnd, nOutA, gOut * (vOutATarget - vGnd));
            stampG(nOutB, nGnd, gOut);
            stampI(nGnd, nOutB, gOut * (vOutBTarget - vGnd));
          } else {
            stampG(nOutA, nGnd, 1e-6);
            stampG(nOutB, nGnd, 1e-6);
          }
          break;
        }

        case CompKind.SHUNT_KELVIN:
          // F+ <-> S+ (negligible lead), S+ <-> S- (exact shunt), S- <-> F- (negligible lead)
          stampG(pc.n0, pc.n1, pc.pB);
          stampG(pc.n1, pc.n2, pc.effVal);
          stampG(pc.n2, pc.n3, pc.pB);
          break;

        case CompKind.CMC_4P: {
          // 4-pin coupled common-mode choke: L1 (n0->n1), L2 (n2->n3), mutual M = k * L
          const n1a = pc.n0;
          const n1b = pc.n1;
          const n2a = pc.n2;
          const n2b = pc.n3;
          const aux1 = pc.n5;
          const aux2 = aux1 + 1;
          const rW = pc.pA;
          const lSelf = dtTransientS && dtTransientS > 0 ? pc.effVal / dtTransientS : 0;
          const mMut = lSelf * pc.pB;
          const i1Prev = dtTransientS && dtTransientS > 0 ? (history.indPrevI.get(`${pc.comp.id}:1`) ?? 0) : 0;
          const i2Prev = dtTransientS && dtTransientS > 0 ? (history.indPrevI.get(`${pc.comp.id}:2`) ?? 0) : 0;

          if (n1a >= 0) { A[n1a * dim + aux1] += 1; A[aux1 * dim + n1a] += 1; }
          if (n1b >= 0) { A[n1b * dim + aux1] -= 1; A[aux1 * dim + n1b] -= 1; }
          if (n2a >= 0) { A[n2a * dim + aux2] += 1; A[aux2 * dim + n2a] += 1; }
          if (n2b >= 0) { A[n2b * dim + aux2] -= 1; A[aux2 * dim + n2b] -= 1; }

          // Branch equations: V1 - (R + L/dt)*I1 - (M/dt)*I2 = -(L/dt)*I1_prev - (M/dt)*I2_prev
          A[aux1 * dim + aux1] -= rW + lSelf;
          A[aux1 * dim + aux2] -= mMut;
          A[aux2 * dim + aux1] -= mMut;
          A[aux2 * dim + aux2] -= rW + lSelf;
          b[aux1] -= lSelf * i1Prev + mMut * i2Prev;
          b[aux2] -= mMut * i1Prev + lSelf * i2Prev;
          break;
        }

        case CompKind.DIODE_BRIDGE: {
          // DB107 4-diode Graetz bridge: D1(AC1->+), D2(AC2->+), D3(−->AC1), D4(−->AC2)
          const nAc1 = pc.n0;
          const nAc2 = pc.n1;
          const nPos = pc.n2;
          const nNeg = pc.n3;
          const vt = pc.pA;
          const vf = pc.pB;
          const pairs: ReadonlyArray<[number, number]> = [
            [nAc1, nPos],
            [nAc2, nPos],
            [nNeg, nAc1],
            [nNeg, nAc2],
          ];
          for (let d = 0; d < 4; d++) {
            const [nA, nK] = pairs[d];
            const vRaw = (nA >= 0 ? x[nA] : 0) - (nK >= 0 ? x[nK] : 0);
            const slot = pc.jSlot + d;
            const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? (hasWarmStart ? vRaw : vf * 0.6) : vRaw);
            let vd = iter === 0 ? vOld : vRaw;
            if (iter > 0 && Math.abs(vRaw - vOld) > 2.5) {
              vd = pnjlim(vRaw, vOld, vt * 4, vf + vt * 2, markLimited);
            }
            evalDiodeExactInto(vd, vf, vt, pc.pC, pc.pD);
            const gTot = _diodeG + pc.pE;
            const iTot = _diodeI + pc.pE * vd;
            prevJuncV[slot] = vd;
            prevJuncInit[slot] = 1;
            stampG(nA, nK, gTot);
            stampI(nA, nK, iTot - gTot * vd);
          }
          break;
        }

        case CompKind.POT:
          stampG(pc.n0, pc.n1, pc.pA);
          stampG(pc.n1, pc.n2, pc.effVal);
          break;

        case CompKind.SPDT:
          if (pc.flagA) {
            stampG(pc.n1, pc.n2, 1 / 0.03);
            stampG(pc.n1, pc.n0, 1 / R_OPEN_BURNED);
          } else {
            stampG(pc.n1, pc.n0, 1 / 0.03);
            stampG(pc.n1, pc.n2, 1 / R_OPEN_BURNED);
          }
          break;

        case CompKind.DIP4: {
          const arr = pc.pinIdxArr!;
          const states = pc.dipStates!;
          for (let ch = 0; ch < 4; ch++) {
            stampG(arr[ch * 2], arr[ch * 2 + 1], states[ch] ? 1 / 0.05 : 1 / R_OPEN_BURNED);
          }
          break;
        }

        case CompKind.LM78XX: {
          const nIn = pc.n0;
          const nGnd = pc.n1;
          const nOut = pc.n2;
          const vIn = nIn >= 0 ? x[nIn] : 0;
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vDrop = vIn - vGnd;
          const vNom = pc.pA;
          const vDropout = pc.pB > 0 ? pc.pB : 1.8;

          // Subtle baseline leakage so floating pins remain well-conditioned
          stampG(nIn, nGnd, 1e-5);
          if (pc.comp.acBrownout) {
            const vRegBrownout = vDrop >= 2.0 ? Math.min(1.1, Math.max(0, (vDrop - vDropout) * 0.14)) : 0;
            const gOut = 1 / 25;
            if (nOut >= 0) {
              A[nOut * dim + nOut] += gOut;
              if (nGnd >= 0) A[nOut * dim + nGnd] -= gOut;
              b[nOut] += gOut * vRegBrownout;
            }
            if (vDrop >= 2.0) stampI(nIn, nGnd, 0.005);
          } else if (vDrop >= 2.0) {
            // Real LM78xx quiescent bias current (~5.5 mA from IN to GND, independent of load!)
            stampI(nIn, nGnd, 0.0055);
            const inDropout = vDrop < vNom + vDropout;
            const vReg = inDropout ? Math.max(0, vDrop - vDropout) : vNom;
            const gOut = 1 / 0.08;
            if (nOut >= 0) {
              if (inDropout) {
                // Dropout tracking: V(nOut) - V(nIn) = -vDropout
                A[nOut * dim + nOut] += gOut;
                if (nIn >= 0) A[nOut * dim + nIn] -= gOut;
                b[nOut] -= gOut * vDropout;
              } else {
                // Regulated differential reference: V(nOut) - V(nGnd) = vNom (exact even when GND is elevated!)
                A[nOut * dim + nOut] += gOut;
                if (nGnd >= 0) A[nOut * dim + nGnd] -= gOut;
                b[nOut] += gOut * vNom;
              }
            }
            const vOutPrev = nOut >= 0 ? x[nOut] : 0;
            if (nIn >= 0 && (iter >= 2 || (hasWarmStart && vOutPrev - vGnd >= 0.5 * vReg))) {
              const vTarget = vGnd + vReg;
              const iLoad = Math.max(0, Math.min(1.5, (vTarget - vOutPrev) * gOut));
              if (iLoad > 1e-5) {
                // Load current is drawn from nIn -> passes to nOut (NOT dumped into nGnd!)
                b[nIn] -= iLoad;
              }
            }
          } else {
            stampG(nOut, nGnd, 1e-6);
          }
          break;
        }

        case CompKind.LM79XX: {
          // Negative Linear Regulator LM7912 (GND=n0, IN=n1 [-Vin], OUT=n2 [-12V])
          const nGnd = pc.n0;
          const nIn = pc.n1;
          const nOut = pc.n2;
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vIn = nIn >= 0 ? x[nIn] : 0;
          const vDropNeg = vGnd - vIn; // positive when IN is negative relative to GND
          const vNom = pc.pA;
          const vDropout = pc.pB > 0 ? pc.pB : 2.0;
          stampG(nGnd, nIn, 1e-5);
          if (vDropNeg >= 2.0) {
            stampI(nGnd, nIn, 0.0055); // quiescent current GND -> IN
            const inDropout = vDropNeg < vNom + vDropout;
            const vRegMag = inDropout ? Math.max(0, vDropNeg - vDropout) : vNom;
            const gOut = 1 / 0.08;
            if (nOut >= 0) {
              if (inDropout) {
                A[nOut * dim + nOut] += gOut;
                if (nIn >= 0) A[nOut * dim + nIn] -= gOut;
                b[nOut] += gOut * vDropout;
              } else {
                A[nOut * dim + nOut] += gOut;
                if (nGnd >= 0) A[nOut * dim + nGnd] -= gOut;
                b[nOut] -= gOut * vNom;
              }
            }
            const vOutPrev = nOut >= 0 ? x[nOut] : 0;
            if (nIn >= 0 && (iter >= 2 || (hasWarmStart && vGnd - vOutPrev >= 0.5 * vRegMag))) {
              const vTarget = vGnd - vRegMag;
              const iLoad = Math.max(0, Math.min(1.5, (vOutPrev - vTarget) * gOut));
              if (iLoad > 1e-5) b[nIn] += iLoad;
            }
          } else {
            stampG(nOut, nGnd, 1e-6);
          }
          break;
        }

        case CompKind.BUCK_LM2596: {
          // 5-Pin Step-Down Buck Regulator LM2596-ADJ (VIN=n0, OUT=n1, GND=n2, FB=n3, ON_OFF=n4)
          const nIn = pc.n0;
          const nOut = pc.n1;
          const nGnd = pc.n2;
          const nFb = pc.n3;
          const nEn = pc.n4;
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vIn = (nIn >= 0 ? x[nIn] : 0) - vGnd;
          const vEn = nEn === -2 ? 0 : (nEn >= 0 ? x[nEn] : 0) - vGnd;
          const enabled = vEn < 1.3 && vIn >= 4.2;
          stampG(nIn, nGnd, 1e-5);
          if (nFb !== -2) stampG(nFb, nGnd, 1e-8);
          if (nEn !== -2) stampG(nEn, nGnd, 1e-7);
          if (enabled) {
            const vRef = pc.pA; // 1.23 V
            const vMaxOut = Math.max(vRef, vIn - 1.1);
            const vOutPrev = (nOut >= 0 ? x[nOut] : 0) - vGnd;
            const vFbPrev = nFb !== -2 ? (nFb >= 0 ? x[nFb] : 0) - vGnd : -1;
            let vTarget = Math.min(vMaxOut, 5.0);
            if (nFb !== -2 && nFb === nOut) {
              vTarget = Math.min(vMaxOut, vRef);
            } else if (nFb !== -2 && vOutPrev > 0.3 && vFbPrev > 0.05) {
              const ratio = Math.max(0.05, Math.min(1, vFbPrev / vOutPrev));
              vTarget = Math.min(vMaxOut, Math.max(vRef, vRef / ratio));
            } else if (nFb !== -2 && iter <= 1) {
              vTarget = Math.min(vMaxOut, Math.max(vRef * 2, 3.3));
              markLimited();
            }
            const gOut = 1 / pc.pB;
            if (nOut >= 0) {
              A[nOut * dim + nOut] += gOut;
              if (nGnd >= 0) A[nOut * dim + nGnd] -= gOut;
              b[nOut] += gOut * vTarget;
            }
            // Buck efficiency (~85%): I_in = (V_out * I_out) / (0.85 * V_in) + 5 mA quiescent
            const iOutEst = Math.max(0, Math.min(3.0, (vTarget - vOutPrev) * gOut));
            const iInBuck = 0.005 + (vTarget * iOutEst) / Math.max(1.0, 0.85 * vIn);
            stampI(nIn, nGnd, Math.min(3.5, iInBuck));
          } else {
            stampG(nOut, nGnd, 1e-6);
          }
          break;
        }

        case CompKind.OPTOCOUPLER: {
          // Sharp PC817 Galvanically Isolated Optocoupler (LED: n0->n1, Transistor: n2[C]->n3[E])
          const vLedRaw = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vOld = prevJuncInit[pc.jSlot] ? prevJuncV[pc.jSlot] : (iter === 0 ? (hasWarmStart ? vLedRaw : 0.8) : vLedRaw);
          let vd = iter === 0 ? vOld : vLedRaw;
          if (iter > 0 && Math.abs(vLedRaw - vOld) > 2.5) {
            vd = pnjlim(vLedRaw, vOld, pc.pA * 4, pc.pB + pc.pA * 2, markLimited);
          }
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.015, pc.pC);
          const iLed = Math.max(0, _diodeI);
          const gLed = _diodeG + 1e-10;
          prevJuncV[pc.jSlot] = vd;
          prevJuncInit[pc.jSlot] = 1;
          stampG(pc.n0, pc.n1, gLed);
          stampI(pc.n0, pc.n1, _diodeI - _diodeG * vd);

          // Isolated phototransistor collector-emitter channel (unconditionally stable secant conductance -> 0 overshoot!)
          const vCE = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n3 >= 0 ? x[pc.n3] : 0);
          stampG(pc.n2, pc.n3, 1e-8);
          if (iLed > 5e-5) {
            const iTarget = Math.min(0.05, iLed * pc.pD);
            const vPos = Math.max(0, vCE);
            const gSec = iTarget / (vPos + 0.18);
            stampG(pc.n2, pc.n3, Math.max(1e-8, gSec));
          }
          break;
        }

        case CompKind.OPTO_TRIAC: {
          // MOC3021 Opto-TRIAC (LED: n0->n1, Isolated bidirectional photo-TRIAC: n2[MT1]<->n3[MT2])
          const vLedRaw = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vOld = prevJuncInit[pc.jSlot] ? prevJuncV[pc.jSlot] : (iter === 0 ? (hasWarmStart ? vLedRaw : 0.8) : vLedRaw);
          let vd = iter === 0 ? vOld : vLedRaw;
          if (iter > 0 && Math.abs(vLedRaw - vOld) > 2.5) {
            vd = pnjlim(vLedRaw, vOld, pc.pA * 4, pc.pB + pc.pA * 2, markLimited);
          }
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.015, pc.pC);
          const iLed = Math.max(0, _diodeI);
          prevJuncV[pc.jSlot] = vd;
          prevJuncInit[pc.jSlot] = 1;
          stampG(pc.n0, pc.n1, _diodeG + 1e-10);
          stampI(pc.n0, pc.n1, _diodeI - _diodeG * vd);

          const fired = iLed >= pc.pD * 0.65;
          stampG(pc.n2, pc.n3, fired ? 1 / 2.2 : 1 / 5e7);
          break;
        }

        case CompKind.DIAC: {
          // DB3 Bidirectional Breakover DIAC (MT1=n0, MT2=n1, V_BO=pA, R_on=pB)
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const prevDir = history.thyristorLatched?.get(pc.comp.id) ?? 0;
          const vBo = pc.pA;
          const vSnap = Math.max(4, vBo - 5);
          let dir: -1 | 0 | 1 = prevDir;
          if (dir === 0) {
            if (v12 >= vBo) dir = 1;
            else if (v12 <= -vBo) dir = -1;
          } else if (dir * v12 < vSnap * 0.5) {
            dir = 0;
          }
          prevJuncV[pc.jSlot] = dir;
          prevJuncInit[pc.jSlot] = 1;
          if (dir !== 0) {
            const gOn = 1 / pc.pB;
            stampG(pc.n0, pc.n1, gOn);
            stampI(pc.n0, pc.n1, -dir * gOn * vSnap * 0.35);
          } else {
            stampG(pc.n0, pc.n1, 1 / 1e7);
          }
          break;
        }

        case CompKind.PHOTODIODE: {
          // BPW34 PIN Photodiode (A=n0, K=n1): Si diode A->K PLUS reverse photocurrent K->A (pD)
          const vRaw = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vOld = prevJuncInit[pc.jSlot] ? prevJuncV[pc.jSlot] : (iter === 0 ? 0.2 : vRaw);
          const vd = iter > 0 && Math.abs(vRaw - vOld) > 2.5
            ? pnjlim(vRaw, vOld, pc.pA * 4, pc.pB + pc.pA * 2, markLimited)
            : vRaw;
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.01, pc.pC);
          prevJuncV[pc.jSlot] = vd;
          prevJuncInit[pc.jSlot] = 1;
          stampG(pc.n0, pc.n1, _diodeG + 1e-10);
          stampI(pc.n0, pc.n1, _diodeI - _diodeG * vd);
          // Reverse optical photocurrent flows K (n1) -> A (n0)
          if (pc.pD > 1e-9) stampI(pc.n1, pc.n0, pc.pD);
          break;
        }

        case CompKind.PHOTOTRANSISTOR: {
          // 5mm IR Phototransistor (C=n0, E=n1): optical collector current C->E (unconditionally stable secant)
          const vCE = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          stampG(pc.n0, pc.n1, 1e-8);
          if (pc.pA > 1e-7) {
            const vPos = Math.max(0, vCE);
            const gSec = pc.pA / (vPos + 0.2);
            stampG(pc.n0, pc.n1, Math.max(1e-8, gSec));
          }
          break;
        }

        case CompKind.JFET_N: {
          // 2N5457 N-Channel Depletion JFET (D=n0, S=n1, G=n2; I_DSS=pA, V_P=pB < 0)
          const nD = pc.n0;
          const nS = pc.n1;
          const nG = pc.n2;
          const vD = nD >= 0 ? x[nD] : 0;
          const vS = nS >= 0 ? x[nS] : 0;
          const vG = nG >= 0 ? x[nG] : 0;
          const vGS = vG - vS;
          const vDS = vD - vS;
          const iDss = pc.pA;
          const vP = pc.pB; // negative, e.g. -2.5 V
          const vPabs = Math.abs(vP);
          // High-Z reverse-biased gate junction + forward clamp if V_GS > 0.65V
          stampG(nG, nS, 1e-9);
          stampG(nG, nD, 1e-9);
          if (vGS > 0.55) {
            const dGate = evalDiodeExact(vGS, 0.68, VT_25C * 1.4, 0.01, 25);
            stampG(nG, nS, dGate.conductanceS);
            stampI(nG, nS, dGate.currentA - dGate.conductanceS * vGS);
          }
          // Shichman-Hodges N-JFET model (conducts when vGS > vP!)
          const vOv = vGS - vP; // > 0 when channel open
          let iD = 0;
          let gm = 0;
          let gds = 1e-8;
          if (vOv > 0.005) {
            const k = iDss / (vPabs * vPabs);
            const vDsEff = Math.max(0, vDS);
            if (vDsEff < vOv) {
              // Triode / Ohmic (Voltage-Controlled Resistor) region
              iD = k * (2 * vOv * vDsEff - vDsEff * vDsEff);
              gm = 2 * k * vDsEff;
              gds = Math.max(1e-7, 2 * k * (vOv - vDsEff));
            } else {
              // Saturation region with subtle Early lambda = 0.015 V^-1
              const lam = 0.015;
              const iSat = k * vOv * vOv;
              iD = iSat * (1 + lam * (vDsEff - vOv));
              gm = 2 * k * vOv * (1 + lam * (vDsEff - vOv));
              gds = Math.max(1e-7, iSat * lam);
            }
          } else if (vDS < 0 && vGS - vDS > vP) {
            // Reverse conduction symmetrically
            const gRev = Math.max(1e-6, (2 * iDss) / vPabs);
            iD = gRev * vDS;
            gds = gRev;
          }
          if (nD >= 0) {
            A[nD * dim + nD] += gds;
            if (nS >= 0) A[nD * dim + nS] -= gds + gm;
            if (nG >= 0) A[nD * dim + nG] += gm;
          }
          if (nS >= 0) {
            if (nD >= 0) A[nS * dim + nD] -= gds;
            A[nS * dim + nS] += gds + gm;
            if (nG >= 0) A[nS * dim + nG] -= gm;
          }
          stampI(nD, nS, iD - gds * vDS - gm * vGS);
          break;
        }

        case CompKind.MOV: {
          // Metal-Oxide Varistor 14D471K (bidirectional steep power-law clamp at ±pA)
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const absV = Math.abs(v12);
          const vClamp = pc.pA;
          const rDyn = pc.pB;
          if (absV > vClamp * 0.92) {
            const sign = v12 >= 0 ? 1 : -1;
            const excess = Math.max(0, absV - vClamp);
            const gOn = 1 / rDyn;
            const iMov = sign * (0.001 * Math.pow(absV / vClamp, 10) + excess * gOn);
            const gMov = Math.min(1 / Math.max(0.1, rDyn), 0.01 * Math.pow(absV / vClamp, 9) / vClamp + (excess > 0 ? gOn : 0));
            stampG(pc.n0, pc.n1, Math.max(1e-8, gMov));
            stampI(pc.n0, pc.n1, iMov - gMov * v12);
          } else {
            stampG(pc.n0, pc.n1, 1e-8);
          }
          break;
        }

        case CompKind.PTC_FUSE: {
          // Resettable PTC Polyfuse (I_hold=pA, R_cold=pB, R_tripped=850Ω)
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iColdEst = Math.abs(v12) / Math.max(0.05, pc.pB);
          const tripped = pc.flagA
            ? Math.abs(v12) > pc.pA * 1.4
            : iColdEst >= pc.pA * 2.0;
          const rPtc = tripped ? 850 : pc.pB;
          stampG(pc.n0, pc.n1, 1 / rPtc);
          break;
        }

        case CompKind.LM3914: {
          // LM3914N 10-LED Linear Bar/Dot Display Driver (DIP-18)
          // arr[0]=Pin1(L1), [1]=V-, [2]=V+, [3]=RLO, [4]=SIG, [5]=RHI, [6]=REFOUT, [7]=REFADJ, [8]=MODE, [9..17]=L10..L2
          const arr = pc.pinIdxArr!;
          const nVNeg = arr[1];
          const nVPos = arr[2];
          const nRLo = arr[3];
          const nSig = arr[4];
          const nRHi = arr[5];
          const nRefOut = arr[6];
          const nRefAdj = arr[7];
          const nMode = arr[8];
          const vNeg = nVNeg >= 0 ? x[nVNeg] : 0;
          const vPos = nVPos >= 0 ? x[nVPos] : 0;
          const vSup = vPos - vNeg;
          if (nVPos >= 0 && nVNeg !== -2) stampG(nVPos, nVNeg, 1 / 1200);
          if (vSup >= 2.8) {
            // Internal 1.25V reference: V(REFOUT) = V(REFADJ) + 1.25V
            const vAdj = nRefAdj >= 0 ? x[nRefAdj] : vNeg;
            if (nRefOut >= 0) {
              const gRef = 1 / 5;
              A[nRefOut * dim + nRefOut] += gRef;
              if (nRefAdj >= 0) A[nRefOut * dim + nRefAdj] -= gRef;
              else if (nVNeg >= 0) A[nRefOut * dim + nVNeg] -= gRef;
              b[nRefOut] += gRef * pc.pA;
            }
            // Internal 10k divider ladder between RHI & RLO
            if (nRHi !== -2 && nRLo !== -2) stampG(nRHi, nRLo, 1 / 10000);
            if (nSig !== -2) stampG(nSig, nVNeg, 1e-7);

            const vLo = nRLo === -2 ? vNeg : (nRLo >= 0 ? x[nRLo] : 0);
            const vHi = nRHi === -2 ? (vAdj + pc.pA) : (nRHi >= 0 ? x[nRHi] : vNeg + pc.pA);
            const vSig = nSig === -2 ? vLo : (nSig >= 0 ? x[nSig] : 0);
            const span = Math.max(0.1, vHi - vLo);
            const frac = (vSig - vLo) / span;
            const activeStep = Math.max(0, Math.min(10, Math.floor(frac * 10 + 1e-4)));
            // MODE (Pin 9) wired near V+ -> Bar Mode; floating or low -> Dot Mode
            const isBarMode = nMode !== -2 && ((nMode >= 0 ? x[nMode] : 0) >= vPos - 0.8);

            // Output pin map: step 1 -> Pin 1 (arr[0]), step 2 -> Pin 18 (arr[17]) ... step 10 -> Pin 10 (arr[9])
            const ledPinSlots = [0, 17, 16, 15, 14, 13, 12, 11, 10, 9];
            for (let s = 0; s < 10; s++) {
              const nLed = arr[ledPinSlots[s]];
              if (nLed === -2) continue;
              const stepNum = s + 1;
              const on = isBarMode ? (stepNum <= activeStep) : (stepNum === activeStep);
              if (on) {
                const vLed = Math.max(0, (nLed >= 0 ? x[nLed] : 0) - vNeg);
                // Regulated ~10mA open-collector current sink into V- (secant form -> zero overshoot!)
                const gSink = 0.01 / (vLed + 0.35);
                stampG(nLed, nVNeg, Math.max(1e-6, gSink));
              } else {
                stampG(nLed, nVNeg, 1e-8);
              }
            }
          }
          break;
        }

        case CompKind.LED_BARGRAPH_10: {
          // 10 independent LED bars (A0..A9 in arr[0..9], K0..K9 in arr[10..19])
          const arr = pc.pinIdxArr!;
          const vt = pc.pA;
          const rs = pc.pB;
          const baseSlot = pc.jSlot;
          for (let s = 0; s < 10; s++) {
            const nA = arr[s];
            const nK = arr[10 + s];
            if (nA === -2 || nK === -2) continue;
            const vf = BARGRAPH_VFS[s];
            const vRaw = (nA >= 0 ? x[nA] : 0) - (nK >= 0 ? x[nK] : 0);
            const slot = baseSlot + s;
            const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? 0.4 : vRaw);
            const vd = iter > 0 && Math.abs(vRaw - vOld) > 2.5
              ? pnjlim(vRaw, vOld, vt * 4, vf + vt * 2, markLimited)
              : vRaw;
            evalDiodeExactInto(vd, vf, vt, 0.015, rs);
            const gTot = _diodeG + 1e-10;
            const iTot = _diodeI + 1e-10 * vd;
            prevJuncV[slot] = vd;
            prevJuncInit[slot] = 1;
            stampG(nA, nK, gTot);
            stampI(nA, nK, iTot - gTot * vd);
          }
          break;
        }

        case CompKind.SPEAKER: {
          // 8Ω Dynamic Speaker (R_dc=pA, L_vc=effVal)
          if (dtTransientS && dtTransientS > 0 && pc.effVal > 0) {
            const iPrev = history.indPrevI.get(pc.comp.id) ?? 0;
            const rEq = pc.pA + pc.effVal / dtTransientS;
            const gEq = 1 / Math.max(0.5, rEq);
            stampG(pc.n0, pc.n1, gEq);
            stampI(pc.n0, pc.n1, (pc.effVal / dtTransientS) * iPrev * gEq);
          } else {
            stampG(pc.n0, pc.n1, 1 / pc.pA);
          }
          break;
        }

        case CompKind.PIEZO_DISC: {
          // Capacitive Brass Piezo Disc (C0=effVal, ESR=pB, G_leak=pA)
          if (dtTransientS && dtTransientS > 0) {
            const vPrev = history.capPrevV.get(pc.comp.id) ?? 0;
            const rC = pc.pB + dtTransientS / Math.max(pc.effVal, 1e-12);
            const gC = 1 / Math.max(1, rC);
            stampG(pc.n0, pc.n1, gC + pc.pA);
            stampI(pc.n0, pc.n1, -gC * vPrev);
          } else {
            stampG(pc.n0, pc.n1, pc.pA);
          }
          break;
        }

        case CompKind.ELECTRET_MIC: {
          // CZN-15E Electret Condenser Mic Capsule (2.2kΩ JFET + 0.4mA bias + 1kHz live acoustic signal!)
          const vBias = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          stampG(pc.n0, pc.n1, 1 / pc.pA);
          if (vBias > 0.6) {
            const iDc = 0.0004 * Math.min(1, vBias / 1.5);
            const vAc = dtTransientS && dtTransientS > 0
              ? pc.pB * Math.sin(2 * Math.PI * 1000 * (history.simTimeS ?? 0))
              : 0;
            stampI(pc.n0, pc.n1, iDc - vAc / pc.pA);
          }
          break;
        }

        case CompKind.REED_SWITCH:
          stampG(pc.n0, pc.n1, pc.flagA ? 1 / pc.pA : 1 / R_OPEN_BURNED);
          break;

        case CompKind.ROTARY_ENCODER:
          // Gray-code Phase A<->C, Phase B<->C, and Push Switch SW1<->SW2
          stampG(pc.n0, pc.n1, pc.flagA ? 1 / pc.pA : 1 / R_OPEN_BURNED);
          stampG(pc.n2, pc.n1, pc.flagB ? 1 / pc.pA : 1 / R_OPEN_BURNED);
          stampG(pc.n3, pc.n4, pc.flagC ? 1 / pc.pA : 1 / R_OPEN_BURNED);
          break;

        case CompKind.SSR_RELAY: {
          // Solid-State Relay SSR (Input LED + 240Ω: n0->n1, Isolated Load Switch: n2<->n3)
          const vLedRaw = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vOld = prevJuncInit[pc.jSlot] ? prevJuncV[pc.jSlot] : (iter === 0 ? 0.6 : vLedRaw);
          const vd = iter > 0 && Math.abs(vLedRaw - vOld) > 2.5
            ? pnjlim(vLedRaw, vOld, pc.pA * 4, pc.pB + pc.pA * 2, markLimited)
            : vLedRaw;
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.012, 240);
          const iIn = Math.max(0, _diodeI);
          prevJuncV[pc.jSlot] = vd;
          prevJuncInit[pc.jSlot] = 1;
          stampG(pc.n0, pc.n1, _diodeG + 1e-9);
          stampI(pc.n0, pc.n1, _diodeI - _diodeG * vd);
          stampG(pc.n2, pc.n3, iIn >= 0.0025 ? 1 / pc.pC : 1 / 2e7);
          break;
        }

        case CompKind.RF_SMA_PORT:
          // Coaxial SMA: tie dual shield grounds GND1<->GND2 (0.02Ω) + subtle shunt conditioning on RF center
          stampG(pc.n0, pc.n2, 1 / 0.02);
          stampG(pc.n1, pc.n0, 1e-8);
          break;

        case CompKind.LM35_TEMP: {
          // LM35DZ Centigrade Sensor (VCC=n0, VOUT=n1, GND=n2): VOUT = GND + 0.010 * T(°C) when powered
          const vSup = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          stampG(pc.n0, pc.n2, 1 / 80000); // ~60µA quiescent
          if (vSup >= 3.8) {
            const vTemp = Math.min(vSup - 0.5, 0.01 * pc.pA);
            const gOut = 1 / pc.pB;
            if (pc.n1 >= 0) {
              A[pc.n1 * dim + pc.n1] += gOut;
              if (pc.n2 >= 0) A[pc.n1 * dim + pc.n2] -= gOut;
              b[pc.n1] += gOut * vTemp;
            }
          } else {
            stampG(pc.n1, pc.n2, 1e-6);
          }
          break;
        }

        case CompKind.HALL_A3144: {
          // A3144 Unipolar Open-Collector Hall Sensor (VCC=n0, GND=n1, OUT=n2)
          const vSup = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          stampG(pc.n0, pc.n1, 1 / 1200);
          const pullLow = vSup >= 4.0 && pc.flagA;
          stampG(pc.n2, pc.n1, pullLow ? 1 / pc.pA : 1e-8);
          break;
        }

        case CompKind.PELTIER_TEC:
          stampG(pc.n0, pc.n1, pc.effVal);
          break;

        case CompKind.RELAY_SPDT: {
          // 5-Pin SPDT Relay SRD-05VDC (COIL1=n0, COIL2=n1, COM=n2, NO=n3, NC=n4)
          stampG(pc.n0, pc.n1, 1 / pc.pA);
          const vCoil = Math.abs((pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0));
          const energized = pc.flagA ? vCoil > 1.2 : vCoil >= 3.65;
          if (energized) {
            stampG(pc.n2, pc.n3, 1 / 0.08);
            stampG(pc.n2, pc.n4, 1 / R_OPEN_BURNED);
          } else {
            stampG(pc.n2, pc.n4, 1 / 0.08);
            stampG(pc.n2, pc.n3, 1 / R_OPEN_BURNED);
          }
          break;
        }

        case CompKind.TERMINAL_2P:
          stampG(pc.n0, pc.n1, 1e-9);
          break;

        case CompKind.ANTENNA_RF: {
          // Resonant RF Antenna (50Ω / 73Ω radiation resistance coupled cleanly for AC/RF, open-circuit at DC)
          if (dtTransientS && dtTransientS > 0) {
            // In time-domain transient, present matched AC radiation impedance R_rad so RF/AC transmitters load properly
            stampG(pc.n0, pc.n1, 1 / pc.pA);
          } else {
            // At DC, monopole/dipole/patch antennas are open-circuit capacitive (10 MΩ conditioning)
            stampG(pc.n0, pc.n1, 1e-7);
          }
          break;
        }

        case CompKind.ANTENNA_LOOPSTICK: {
          // 3-Pin Center-Tapped AM Ferrite Loopstick (A=n0, TAP=n1, B=n2; 35%/65% tapped 240µH coil)
          const r1 = pc.pA * 0.35;
          const r2 = pc.pA * 0.65;
          if (dtTransientS && dtTransientS > 0) {
            const l1 = pc.effVal * 0.16;
            const l2 = pc.effVal * 0.56;
            const i1Prev = history.indPrevI.get(`${pc.comp.id}:1`) ?? 0;
            const i2Prev = history.indPrevI.get(`${pc.comp.id}:2`) ?? 0;
            const g1 = 1 / Math.max(0.2, r1 + l1 / dtTransientS);
            const g2 = 1 / Math.max(0.2, r2 + l2 / dtTransientS);
            stampG(pc.n0, pc.n1, g1);
            stampI(pc.n0, pc.n1, (l1 / dtTransientS) * i1Prev * g1);
            stampG(pc.n1, pc.n2, g2);
            stampI(pc.n1, pc.n2, (l2 / dtTransientS) * i2Prev * g2);
          } else {
            stampG(pc.n0, pc.n1, 1 / Math.max(0.2, r1));
            stampG(pc.n1, pc.n2, 1 / Math.max(0.2, r2));
          }
          break;
        }

        case CompKind.LM317: {
          const nAdj = pc.n0;
          const nOut = pc.n1;
          const nIn = pc.n2;
          const vIn = nIn >= 0 ? x[nIn] : 0;
          const vOutPrev = nOut >= 0 ? x[nOut] : 0;
          const vAdj = nAdj >= 0 ? x[nAdj] : 0;
          const vRef = 1.25;
          const vDropout = 1.8;

          stampG(nIn, nOut, 1 / 3000);
          stampG(nAdj, nOut, 1e-9);

          if (vIn >= 2.0) {
            const gOut = 1 / 0.08;
            const vMaxOut = Math.max(0, vIn - vDropout);
            if (iter === 1 && vOutPrev < 0.1) {
              if (nOut >= 0) {
                A[nOut * dim + nOut] += gOut;
                b[nOut] += gOut * Math.min(vMaxOut, vRef);
              }
            } else {
              const dividerGain = vOutPrev > 0.25 ? Math.max(0, Math.min(1, vAdj / vOutPrev)) : 0;
              const predictedOut = dividerGain >= 0.995 ? Infinity : vRef / Math.max(1e-4, 1 - dividerGain);
              const inDropout = vAdj + vRef > vMaxOut + 0.02 || predictedOut > vMaxOut + 0.02;

              if (nOut >= 0) {
                if (inDropout) {
                  A[nOut * dim + nOut] += gOut;
                  if (nIn >= 0) A[nOut * dim + nIn] -= gOut;
                  b[nOut] -= gOut * vDropout;
                } else {
                  A[nOut * dim + nOut] += gOut;
                  if (nAdj >= 0) A[nOut * dim + nAdj] -= gOut;
                  b[nOut] += gOut * vRef;
                  if (nAdj >= 0) b[nAdj] += 50e-6;
                }
              }
              if ((iter >= 2 || (hasWarmStart && vOutPrev >= 0.5)) && nIn >= 0) {
                const vTarget = inDropout ? vMaxOut : vAdj + vRef;
                const iLoad = Math.max(0, Math.min(1.5, (vTarget - vOutPrev) * gOut));
                if (iLoad > 1e-5) {
                  b[nIn] -= iLoad;
                }
              }
            }
          } else {
            stampG(nOut, nAdj, 1e-6);
            stampG(nIn, nOut, 1e-6);
          }
          break;
        }

        case CompKind.RGB_LED: {
          const nK = pc.n0;
          const vK = nK >= 0 ? x[nK] : 0;
          const vt = pc.pA;
          const rs = pc.pB;
          const baseSlot = pc.jSlot;
          for (let ch = 0; ch < 3; ch++) {
            const nA = ch === 0 ? pc.n1 : ch === 1 ? pc.n2 : pc.n3;
            const vf = RGB_VFS[ch];
            const vRaw = (nA >= 0 ? x[nA] : 0) - vK;
            const slot = baseSlot + ch;
            const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? (hasWarmStart ? vRaw : vf * 0.65) : vRaw);
            let vd = iter === 0 ? vOld : vRaw;
            if (iter > 0 && Math.abs(vRaw - vOld) > 2.5) {
              vd = pnjlim(vRaw, vOld, vt * 4, vf + vt * 2, markLimited);
            }
            evalDiodeExactInto(vd, vf, vt, 0.02, rs);
            const gTot = _diodeG + 1e-10;
            const iTot = _diodeI + 1e-10 * vd;
            prevJuncV[slot] = vd;
            prevJuncInit[slot] = 1;
            stampG(nA, nK, gTot);
            stampI(nA, nK, iTot - gTot * vd);
          }
          break;
        }

        case CompKind.SEG7: {
          if (pc.n0 >= 0 && pc.n1 >= 0 && pc.n0 !== pc.n1) {
            stampG(pc.n0, pc.n1, 1 / 0.05);
          }
          const nK = pc.n2;
          const vK = nK >= 0 ? x[nK] : 0;
          const arr = pc.pinIdxArr!;
          const vt = pc.pA;
          const rs = pc.pB;
          const baseSlot = pc.jSlot;
          for (let s = 0; s < 8; s++) {
            const nA = arr[s];
            if (nA === -2) continue;
            const vRaw = (nA >= 0 ? x[nA] : 0) - vK;
            const slot = baseSlot + s;
            const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? (hasWarmStart ? vRaw : 0.4) : vRaw);
            let vd = iter === 0 ? vOld : vRaw;
            if (iter > 0 && Math.abs(vRaw - vOld) > 2.5) {
              vd = pnjlim(vRaw, vOld, vt * 4, 2.0 + vt * 2, markLimited);
            }
            evalDiodeExactInto(vd, 2.0, vt, 0.015, rs);
            const gTot = _diodeG + 1e-10;
            const iTot = _diodeI + 1e-10 * vd;
            prevJuncV[slot] = vd;
            prevJuncInit[slot] = 1;
            stampG(nA, nK, gTot);
            stampI(nA, nK, iTot - gTot * vd);
          }
          break;
        }

        case CompKind.BCD4: {
          const arr = pc.pinIdxArr!;
          for (let k = 0; k < 4; k++) {
            const np = arr[k];
            if (np >= 0) A[np * dim + np] += 1e-6;
          }
          break;
        }

        case CompKind.TACTILE:
          stampG(pc.n0, pc.n1, 1 / 0.02);
          stampG(pc.n2, pc.n3, 1 / 0.02);
          stampG(pc.n0, pc.n2, pc.flagA ? 1 / pc.pA : 1 / R_OPEN_BURNED);
          break;

        case CompKind.CAP:
          if (dtTransientS && dtTransientS > 0) {
            const cVal = pc.effVal > 1e-14 ? pc.effVal : 1e-14;
            const vPrev = history.capPrevV.get(pc.comp.id) ?? 0;
            const prevDt = history.prevDtS ?? 0;
            const rStep = prevDt > 0 ? dtTransientS / prevDt : 0;
            const useBdf2 = Boolean(
              !history.useBackwardEuler &&
                rStep >= 0.4 &&
                rStep <= 2.2 &&
                history.capPrevV2 &&
                history.capPrevV2.has(pc.comp.id)
            );
            if (useBdf2) {
              // L-stable 2nd-order Variable-Step BDF2 (Gear-2): zero ringing on stiff decoupling caps + <0.05% error!
              const alpha0 = (1 + 2 * rStep) / (1 + rStep);
              const alpha1 = 1 + rStep;
              const alpha2 = -(rStep * rStep) / (1 + rStep);
              const vPrev2 = history.capPrevV2!.get(pc.comp.id) ?? vPrev;
              const vHist = (alpha1 * vPrev + alpha2 * vPrev2) / alpha0;
              const rCapEq = dtTransientS / (alpha0 * cVal) + pc.pB;
              const gEq = 1 / (rCapEq > 1e-4 ? rCapEq : 1e-4);
              stampG(pc.n0, pc.n1, gEq + pc.pA);
              stampI(pc.n1, pc.n0, gEq * vHist);
            } else {
              const rCapEq = dtTransientS / cVal + pc.pB;
              const gEq = 1 / (rCapEq > 1e-4 ? rCapEq : 1e-4);
              stampG(pc.n0, pc.n1, gEq + pc.pA);
              stampI(pc.n1, pc.n0, gEq * vPrev);
            }
          } else {
            stampG(pc.n0, pc.n1, pc.pA);
          }
          break;

        case CompKind.IND:
          if (dtTransientS && dtTransientS > 0) {
            const iPrev = history.indPrevI.get(pc.comp.id) ?? 0;
            const prevDt = history.prevDtS ?? 0;
            const rStep = prevDt > 0 ? dtTransientS / prevDt : 0;
            const useBdf2 = Boolean(
              !history.useBackwardEuler &&
                rStep >= 0.4 &&
                rStep <= 2.2 &&
                history.indPrevI2 &&
                history.indPrevI2.has(pc.comp.id)
            );
            if (useBdf2) {
              // L-stable 2nd-order Variable-Step BDF2 (Gear-2) for inductors!
              const alpha0 = (1 + 2 * rStep) / (1 + rStep);
              const alpha1 = 1 + rStep;
              const alpha2 = -(rStep * rStep) / (1 + rStep);
              const iPrev2 = history.indPrevI2!.get(pc.comp.id) ?? iPrev;
              const iHist = (alpha1 * iPrev + alpha2 * iPrev2) / alpha0;
              const lEff = (alpha0 * pc.effVal) / dtTransientS;
              const rEq = pc.pA + lEff;
              const gEq = 1 / (rEq > 1e-4 ? rEq : 1e-4);
              const iEq = (lEff * iHist) / (rEq > 1e-4 ? rEq : 1e-4);
              stampG(pc.n0, pc.n1, gEq);
              stampI(pc.n0, pc.n1, iEq);
            } else {
              const lOverDt = pc.effVal / dtTransientS;
              const rEq = pc.pA + lOverDt;
              const gEq = 1 / (rEq > 1e-4 ? rEq : 1e-4);
              const iEq = (lOverDt * iPrev) / (rEq > 1e-4 ? rEq : 1e-4);
              stampG(pc.n0, pc.n1, gEq);
              stampI(pc.n0, pc.n1, iEq);
            }
          } else {
            stampG(pc.n0, pc.n1, 1 / pc.pA);
          }
          break;

        case CompKind.DIODE_LED: {
          const nA = pc.n0;
          const nK = pc.n1;
          const vt = pc.pA;
          const vf = pc.pB;
          const vRaw = (nA >= 0 ? x[nA] : 0) - (nK >= 0 ? x[nK] : 0);
          const slot = pc.jSlot;
          const vOld = prevJuncInit[slot] ? prevJuncV[slot] : (iter === 0 ? (hasWarmStart ? vRaw : vf * 0.7) : vRaw);
          let vd = iter === 0 ? vOld : vRaw;
          if (iter > 0 && Math.abs(vRaw - vOld) > 2.5) {
            vd = pnjlim(vRaw, vOld, vt * 4, vf + vt * 2, markLimited);
          }
          evalDiodeExactInto(vd, vf, vt, pc.pC, pc.pD, pc.pF > 0 ? pc.pF : undefined);
          const gTot = _diodeG + pc.pE;
          const iTot = _diodeI + pc.pE * vd;
          prevJuncV[slot] = vd;
          prevJuncInit[slot] = 1;
          stampG(nA, nK, gTot);
          stampI(nA, nK, iTot - gTot * vd);
          break;
        }

        case CompKind.BJT: {
          const nC = pc.n0;
          const nB = pc.n1;
          const nE = pc.n2;
          const sign = pc.effVal;
          const beta = pc.pA;
          const vt = pc.pB;
          const vfBjt = pc.pC;
          const vtBe = pc.flagA ? vt * 2.0 : vt;
          const vfBc = pc.flagA ? 0.7 : vfBjt;
          const vB = nB >= 0 ? x[nB] : 0;
          const vbeRaw = sign * (vB - (nE >= 0 ? x[nE] : 0));
          const vbcRaw = sign * (vB - (nC >= 0 ? x[nC] : 0));
          const slotBe = pc.jSlot;
          const slotBc = pc.jSlot + 1;
          const vbeOld = prevJuncInit[slotBe]
            ? prevJuncV[slotBe]
            : hasWarmStart
              ? vbeRaw
              : pc.flagA
                ? 1.15
                : 0.55;
          const vbcOld = prevJuncInit[slotBc]
            ? prevJuncV[slotBc]
            : hasWarmStart
              ? vbcRaw
              : -1.0;

          const vbe = iter === 0 ? vbeOld : pnjlim(vbeRaw, vbeOld, vtBe, pc.pD, markLimited);
          const vbc = iter === 0 ? vbcOld : pnjlim(vbcRaw, vbcOld, vt, pc.pE, markLimited);
          prevJuncV[slotBe] = vbe;
          prevJuncInit[slotBe] = 1;
          prevJuncV[slotBc] = vbc;
          prevJuncInit[slotBc] = 1;

          evalDiodeExactInto(vbe, vfBjt, vtBe, 0.01, pc.pF);
          const iFe = _diodeI;
          const gFe = _diodeG;
          evalDiodeExactInto(vbc, vfBc, vt, 0.01, pc.pF);
          const iRe = _diodeI;
          const gRe = _diodeG;

          const betaF = beta;
          const betaR = pc.flagA ? 8 : Math.min(6, Math.max(1.5, beta * 0.025));
          const invBetaF = 1 / betaF;
          const invBetaR = 1 / betaR;
          const gPi = gFe * invBetaF + 1e-9;
          const gMu = gRe * invBetaR + 1e-9;
          const gm = gFe;
          const gmr = gRe;

          const iB = iFe * invBetaF + iRe * invBetaR;
          const iC = iFe - iRe * (1 + invBetaR);

          stampG(nB, nE, gPi);
          stampG(nB, nC, gMu);
          if (nC >= 0 && nB >= 0) A[nC * dim + nB] += gm - gmr;
          if (nC >= 0 && nE >= 0) A[nC * dim + nE] -= gm;
          if (nC >= 0) A[nC * dim + nC] += gmr;
          if (nE >= 0 && nB >= 0) A[nE * dim + nB] -= gm - gmr;
          if (nE >= 0) A[nE * dim + nE] += gm;
          if (nE >= 0 && nC >= 0) A[nE * dim + nC] -= gmr;

          const iBeq = sign * (iB - gPi * vbe - gMu * vbc);
          const iCeq = sign * (iC - gm * vbe + (gMu + gmr) * vbc);
          const iEeq = -(iBeq + iCeq);
          if (nB >= 0) b[nB] -= iBeq;
          if (nC >= 0) b[nC] -= iCeq;
          if (nE >= 0) b[nE] -= iEeq;
          break;
        }

        case CompKind.MOSFET: {
          const nG = pc.n0;
          const nD = pc.n1;
          const nS = pc.n2;
          const sign = pc.effVal;
          const vth = pc.pA;
          const kn = pc.pB;
          const lambda = 0.015;
          const vS = nS >= 0 ? x[nS] : 0;
          const vgs = sign * ((nG >= 0 ? x[nG] : 0) - vS);
          const vdsRaw = sign * ((nD >= 0 ? x[nD] : 0) - vS);

          const slot = pc.jSlot;
          let vds = vdsRaw;
          if (iter > 0 && prevJuncInit[slot]) {
            const prevVds = prevJuncV[slot];
            const maxStep = Math.max(2.0, Math.abs(prevVds) * 0.65);
            const delta = vdsRaw - prevVds;
            if (Math.abs(delta) > maxStep) {
              vds = prevVds + Math.sign(delta) * maxStep;
              markLimited();
            }
          }
          prevJuncV[slot] = vds;
          prevJuncInit[slot] = 1;

          evalMosfetCurrentInto(vgs, vds, vth, kn, pc.pC, lambda);
          const id = _mosId;
          const gm = _mosGm;
          const gds = _mosGds;

          stampG(nG, nS, 1e-10);
          stampG(nD, nS, gds);
          if (nD >= 0 && nG >= 0) A[nD * dim + nG] += gm;
          if (nD >= 0 && nS >= 0) A[nD * dim + nS] -= gm;
          if (nS >= 0 && nG >= 0) A[nS * dim + nG] -= gm;
          if (nS >= 0 && nS >= 0) A[nS * dim + nS] += gm;
          stampI(nD, nS, sign * (id - gm * vgs - gds * vds));
          break;
        }

        case CompKind.XFMR: {
          const nP1 = pc.n0;
          const nP2 = pc.n1;
          const nS1 = pc.n2;
          const nCT = pc.n3;
          const nS2 = pc.n4;
          const aux1 = pc.n5;
          const nPInt = pc.n6;
          const rSecHalf = pc.pD;
          const invRatio = pc.pE;

          // Primary copper resistance R_pri between PRI1 and internal core node nPInt
          A[nPInt * dim + nPInt] += G_MIN;
          stampG(nP1, nPInt, 1 / pc.xfmrRPri);

          if (!dtTransientS || dtTransientS <= 0) {
            // Faraday's Law at pure DC (omega = 0): magnetizing inductance L_m is a DC short -> 0 V induced in secondary!
            stampG(nPInt, nP2, 1e4);
            if (pc.flagA) {
              const aux2 = aux1 + 1;
              if (nS1 >= 0) { A[aux1 * dim + nS1] += 1; A[nS1 * dim + aux1] += 1; }
              if (nCT >= 0) { A[aux1 * dim + nCT] -= 1; A[nCT * dim + aux1] -= 1; }
              A[aux1 * dim + aux1] -= rSecHalf;

              if (nCT >= 0) { A[aux2 * dim + nCT] += 1; A[nCT * dim + aux2] += 1; }
              if (nS2 >= 0) { A[aux2 * dim + nS2] -= 1; A[nS2 * dim + aux2] -= 1; }
              A[aux2 * dim + aux2] -= rSecHalf;

              if (nCT >= 0) A[nCT * dim + nCT] += 1e-7;
            } else {
              if (nS1 >= 0) { A[aux1 * dim + nS1] += 1; A[nS1 * dim + aux1] += 1; }
              if (nS2 >= 0) { A[aux1 * dim + nS2] -= 1; A[nS2 * dim + aux1] -= 1; }
              A[aux1 * dim + aux1] -= rSecHalf;
              if (nS2 >= 0) A[nS2 * dim + nS2] += 1e-7;
            }
          } else {
            // Transient (dt > 0): magnetizing inductance L_m + core loss conductance across (nPInt, nP2),
            // coupled to secondary via exact turns ratio invRatio!
            const magKey = `${pc.comp.id}:mag`;
            const iMagPrev = history.indPrevI.get(magKey) ?? 0;
            const prevDt = history.prevDtS ?? 0;
            const rStep = prevDt > 0 ? dtTransientS / prevDt : 0;
            const useBdf2Mag = Boolean(
              !history.useBackwardEuler &&
                rStep >= 0.4 &&
                rStep <= 2.2 &&
                history.indPrevI2 &&
                history.indPrevI2.has(magKey)
            );
            if (useBdf2Mag) {
              const alpha0 = (1 + 2 * rStep) / (1 + rStep);
              const alpha1 = 1 + rStep;
              const alpha2 = -(rStep * rStep) / (1 + rStep);
              const iMagPrev2 = history.indPrevI2!.get(magKey) ?? iMagPrev;
              const iMagHist = (alpha1 * iMagPrev + alpha2 * iMagPrev2) / alpha0;
              const rMag = (alpha0 * pc.xfmrLmH) / dtTransientS;
              const gMag = 1 / Math.max(rMag, 1e-4);
              stampG(nPInt, nP2, gMag + pc.pF);
              stampI(nPInt, nP2, iMagHist);
            } else {
              const rMag = pc.xfmrLmH / dtTransientS;
              const gMag = 1 / Math.max(rMag, 1e-4);
              stampG(nPInt, nP2, gMag + pc.pF);
              stampI(nPInt, nP2, iMagPrev);
            }

            if (pc.flagA) {
              // 5-pin center-tapped transformer (2 secondary half-branches coupled to V(nPInt) - V(nP2))
              const aux2 = aux1 + 1;
              if (nS1 >= 0) { A[aux1 * dim + nS1] += 1; A[nS1 * dim + aux1] += 1; }
              if (nCT >= 0) { A[aux1 * dim + nCT] -= 1; A[nCT * dim + aux1] -= 1; }
              A[aux1 * dim + nPInt] -= invRatio; A[nPInt * dim + aux1] -= invRatio;
              if (nP2 >= 0) { A[aux1 * dim + nP2] += invRatio; A[nP2 * dim + aux1] += invRatio; }
              A[aux1 * dim + aux1] -= rSecHalf;

              if (nCT >= 0) { A[aux2 * dim + nCT] += 1; A[nCT * dim + aux2] += 1; }
              if (nS2 >= 0) { A[aux2 * dim + nS2] -= 1; A[nS2 * dim + aux2] -= 1; }
              A[aux2 * dim + nPInt] -= invRatio; A[nPInt * dim + aux2] -= invRatio;
              if (nP2 >= 0) { A[aux2 * dim + nP2] += invRatio; A[nP2 * dim + aux2] += invRatio; }
              A[aux2 * dim + aux2] -= rSecHalf;

              if (nCT >= 0) A[nCT * dim + nCT] += 1e-7;
            } else {
              // 4-pin isolated transformer: V_S1 - V_S2 = (1/n)*(V_PInt - V_P2)
              if (nS1 >= 0) { A[aux1 * dim + nS1] += 1; A[nS1 * dim + aux1] += 1; }
              if (nS2 >= 0) { A[aux1 * dim + nS2] -= 1; A[nS2 * dim + aux1] -= 1; }
              A[aux1 * dim + nPInt] -= invRatio; A[nPInt * dim + aux1] -= invRatio;
              if (nP2 >= 0) { A[aux1 * dim + nP2] += invRatio; A[nP2 * dim + aux1] += invRatio; }
              A[aux1 * dim + aux1] -= rSecHalf;
              if (nS2 >= 0) A[nS2 * dim + nS2] += 1e-7;
            }
          }
          break;
        }

        case CompKind.OPAMP: {
          const arr = pc.pinIdxArr!;
          const nVPos = pc.n0;
          const nVNeg = pc.n1;
          const useImplicitIdealRails = pc.flagA;
          const bothRailsWired = pc.flagB;
          const gIn = 1 / pc.pA;

          const vRailPosRaw = nVPos >= 0 ? x[nVPos] : 0;
          const vRailNegRaw = nVNeg >= 0 ? x[nVNeg] : 0;

          // Only run iter-0 passive rail-probe pass when we have NO warm-start rails yet!
          if (!useImplicitIdealRails && bothRailsWired && iter === 0 && (!hasWarmStart || vRailPosRaw - vRailNegRaw < pc.pF)) {
            for (let k = 0; k < arr.length; k += 3) {
              stampG(arr[k], arr[k + 1], gIn);
              stampG(arr[k + 2], nVNeg, 1e-5);
            }
            markLimited();
            break;
          }

          const isPowered = useImplicitIdealRails || (bothRailsWired && vRailPosRaw - vRailNegRaw >= pc.pF);
          if (!isPowered) {
            for (let k = 0; k < arr.length; k += 3) {
              stampG(arr[k], arr[k + 1], gIn);
              const nOut = arr[k + 2];
              if (pc.flagC && nVNeg >= 0) stampG(nOut, nVNeg, 1e-6);
              else if (nOut >= 0) A[nOut * dim + nOut] += 1e-6;
            }
            break;
          }

          const vPos = useImplicitIdealRails ? pc.effVal : vRailPosRaw;
          const vNeg = useImplicitIdealRails ? pc.n3 : vRailNegRaw;
          const vHigh = Math.max(vNeg, Math.min(vPos, vPos - pc.pB));
          const vLow = Math.max(vNeg, Math.min(vHigh, vNeg + pc.pC));
          const gain = pc.pD;
          const gOut = 1 / pc.pE;
          const isLinearSeedIter = scratchOpAmpSeeded[pc.opAmpSlot] === 0;
          if (isLinearSeedIter) scratchOpAmpSeeded[pc.opAmpSlot] = 1;
          const hasSlewLimit = Boolean(
            dtTransientS && dtTransientS > 0 && pc.slewRateVPerS > 0 && history.prevOpAmpOutV
          );
          const maxSlewV = hasSlewLimit ? pc.slewRateVPerS * dtTransientS! : 0;

          for (let k = 0; k < arr.length; k += 3) {
            const ch = k / 3;
            const nInP = arr[k];
            const nInM = arr[k + 1];
            const nOut = arr[k + 2];
            stampG(nInP, nInM, gIn);

            let vLoEff = vLow;
            let vHiEff = vHigh;
            if (hasSlewLimit) {
              const vPrevOut = history.prevOpAmpOutV!.get(`${pc.comp.id}:${ch}`);
              if (vPrevOut !== undefined && Number.isFinite(vPrevOut)) {
                vLoEff = Math.max(vLow, Math.min(vHigh, vPrevOut - maxSlewV));
                vHiEff = Math.min(vHigh, Math.max(vLow, vPrevOut + maxSlewV));
              }
            }
            const vMid = 0.5 * (vHiEff + vLoEff);
            const vSwing = Math.max(1e-6, 0.5 * (vHiEff - vLoEff));

            const vDiffRaw = (nInP >= 0 ? x[nInP] : 0) - (nInM >= 0 ? x[nInM] : 0);
            const slot = pc.jSlot + ch;
            let vDiff = vDiffRaw;

            let vTarget: number;
            let dvTargetDvDiff: number;
            if (isLinearSeedIter && vSwing > 1e-4) {
              vTarget = vMid + gain * vDiff;
              dvTargetDvDiff = gain;
              prevJuncV[slot] = vDiff;
              prevJuncInit[slot] = 1;
            } else {
              // Feedback sign-reversal guard: if vDiff jumped across 0 from saturation into opposite saturation,
              // pull the linearization point back into the active linear zone so NR locks on immediately!
              if (prevJuncInit[slot]) {
                const vDiffPrev = prevJuncV[slot];
                if (vDiffPrev * vDiffRaw < 0 && Math.abs((gain * vDiffRaw) / vSwing) > 2.5) {
                  const linHalf = 0.5 * (vSwing / Math.max(1, gain));
                  vDiff = Math.max(-linHalf, Math.min(linHalf, 0.5 * (vDiffPrev + vDiffRaw)));
                  markLimited();
                }
              }
              const arg = Math.max(-20, Math.min(20, (gain * vDiff) / vSwing));
              const th = Math.tanh(arg);
              vTarget = vMid + vSwing * th;
              dvTargetDvDiff = Math.max(1e-3, gain * (1 - th * th));
              prevJuncV[slot] = vDiff;
              prevJuncInit[slot] = 1;
            }
            const gmOut = gOut * dvTargetDvDiff;
            if (nOut >= 0) {
              A[nOut * dim + nOut] += gOut;
              if (nInP >= 0) A[nOut * dim + nInP] -= gmOut;
              if (nInM >= 0) A[nOut * dim + nInM] += gmOut;
              b[nOut] += gOut * (vTarget - dvTargetDvDiff * vDiff);
            }
          }
          break;
        }

        case CompKind.LM393: {
          const arr = pc.pinIdxArr!;
          const nVPos = pc.n0;
          const nVNeg = pc.n1;
          const useImplicitIdeal = pc.flagA;
          const bothWired = pc.flagB;
          if (!useImplicitIdeal && bothWired && iter === 0) {
            for (let k = 0; k < 6; k += 3) {
              stampG(arr[k], arr[k + 1], 1e-7);
              stampG(arr[k + 2], nVNeg, 1e-9);
            }
            markLimited();
            break;
          }
          const vSup = (nVPos >= 0 ? x[nVPos] : 0) - (nVNeg >= 0 ? x[nVNeg] : 0);
          const powered = useImplicitIdeal || (bothWired && vSup >= 1.8);
          const invRSat = 1 / pc.pA;
          for (let k = 0; k < 6; k += 3) {
            const nInP = arr[k];
            const nInM = arr[k + 1];
            const nOut = arr[k + 2];
            stampG(nInP, nInM, 1e-7);
            if (powered) {
              const vDiff = (nInP >= 0 ? x[nInP] : 0) - (nInM >= 0 ? x[nInM] : 0);
              const pullFrac = 0.5 * (1 - Math.tanh(vDiff / 0.004));
              stampG(nOut, nVNeg, 1e-9 + pullFrac * invRSat);
            } else {
              stampG(nOut, nVNeg, 1e-9);
            }
          }
          break;
        }

        case CompKind.INA128: {
          const nRG1 = pc.n0;
          const nRG2 = pc.n1;
          const nInP = pc.n2;
          const nInM = pc.n3;
          const nRef = pc.n4;
          const nOut = pc.n5;
          const nVPos = pc.n6;
          const nVNeg = pc.n7;
          stampG(nInP, nInM, 1e-10);
          stampG(nRG1, nRG2, 1e-8);
          stampG(nRef, nVNeg, 1e-9);

          if (!pc.flagA && pc.flagB && iter === 0) {
            stampG(nOut, nVNeg, 1e-5);
            markLimited();
            break;
          }
          const vRailPosRaw = nVPos >= 0 ? x[nVPos] : 0;
          const vRailNegRaw = nVNeg >= 0 ? x[nVNeg] : 0;
          const isPowered = pc.flagA || (pc.flagB && vRailPosRaw - vRailNegRaw >= pc.pF);
          if (!isPowered) {
            if (pc.flagC && nVNeg >= 0) stampG(nOut, nVNeg, 1e-6);
            else if (nOut >= 0) A[nOut * dim + nOut] += 1e-6;
            break;
          }
          const vPos = pc.flagA ? 15 : vRailPosRaw;
          const vNeg = pc.flagA ? -15 : vRailNegRaw;
          const vHigh = Math.max(vNeg, Math.min(vPos, vPos - pc.pB));
          const vLow = Math.max(vNeg, Math.min(vHigh, vNeg + pc.pB));
          const gainIna = pc.pA;
          const vDiff = (nInP >= 0 ? x[nInP] : 0) - (nInM >= 0 ? x[nInM] : 0);
          const vRef = nRef >= 0 ? x[nRef] : 0;
          const vDes = vRef + gainIna * vDiff;
          const gOut = 1 / pc.pD;
          let vTarget: number;
          let slope: number;
          if (vDes > vHigh) { vTarget = vHigh; slope = 1e-4; }
          else if (vDes < vLow) { vTarget = vLow; slope = 1e-4; }
          else { vTarget = vDes; slope = 1.0; }
          if (nOut >= 0) {
            A[nOut * dim + nOut] += gOut;
            const gmDiff = gOut * slope * gainIna;
            const gmRef = gOut * slope;
            if (nInP >= 0) A[nOut * dim + nInP] -= gmDiff;
            if (nInM >= 0) A[nOut * dim + nInM] += gmDiff;
            if (nRef >= 0) A[nOut * dim + nRef] -= gmRef;
            b[nOut] += gOut * (vTarget - slope * vDes);
          }
          break;
        }

        case CompKind.NE555: {
          const nGnd = pc.n0;
          const nOut = pc.n1;
          const nRst = pc.n2;
          const nCtrl = pc.n3;
          const nDisch = pc.n4;
          const nVcc = pc.n5;
          stampG(nVcc, nCtrl, 1 / 5000);
          stampG(nCtrl, nGnd, 1 / 10000);
          if (nRst >= 0) stampG(nRst, nGnd, 1 / 100_000);

          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vVcc = nVcc >= 0 ? x[nVcc] : 0;
          const vRst = pc.flagA ? (nRst >= 0 ? x[nRst] : 0) : vGnd;
          const vSup = vVcc - vGnd;
          const useLiveComparators = !dtTransientS && !(history.lockTimer555Latch && pc.comp.ne555IsAstable);
          if (useLiveComparators && iter === 0) {
            // Let iter 0 establish supply, TRIG & THRES node voltages before evaluating internal SR comparators!
            markLimited();
          }
          if (vSup > 2.0) {
            const resetAsserted = vRst - vGnd < 0.7 || Boolean(pc.comp.ne555Halted);
            let high: boolean;
            if (resetAsserted) {
              high = false;
            } else if (useLiveComparators && iter >= 1) {
              const vCtrl = pc.flagB && nCtrl >= 0 ? x[nCtrl] : vGnd + (2 / 3) * vSup;
              const vHigh = vCtrl > vGnd + 0.1 ? vCtrl : vGnd + (2 / 3) * vSup;
              const vLow = vGnd + 0.5 * (vHigh - vGnd);
              const vTrig = pc.n6 >= 0 ? x[pc.n6] : vGnd;
              const vThres = pc.n7 >= 0 ? x[pc.n7] : vGnd;
              high = prevJuncInit[pc.jSlot]
                ? prevJuncV[pc.jSlot] > 0.5
                : (history.timer555High.get(pc.comp.id) ?? false);
              if (pc.flagC && vTrig < vLow) high = true;
              else if (vThres > vHigh) high = false;
              const nextBit = high ? 1 : 0;
              if (!prevJuncInit[pc.jSlot] || prevJuncV[pc.jSlot] !== nextBit) {
                prevJuncV[pc.jSlot] = nextBit;
                prevJuncInit[pc.jSlot] = 1;
                markLimited();
              }
            } else {
              high = history.timer555High.get(pc.comp.id) ?? (pc.comp.ne555IsAstable ? true : false);
            }
            const vOutTarget = high ? vVcc - 1.2 : vGnd + 0.1;
            const gOut = 1 / 18;
            if (nOut >= 0) {
              A[nOut * dim + nOut] += gOut;
              b[nOut] += gOut * vOutTarget;
            }
            stampG(nDisch, nGnd, !high ? 1 / 15 : 1e-8);
          }
          break;
        }

        case CompKind.QUIESCENT_2PIN:
          if (pc.n0 >= 0 || pc.n1 >= 0) {
            stampG(pc.n0, pc.n1, 1 / 5000);
          }
          break;

        default:
          break;
      }
    }

    const solved = solveLinearSystemInPlace(A, b, dim, xNext);
    if (!solved) break;

    let maxDelta = 0;
    for (let i = 0; i < nodeCount; i++) {
      const d = Math.abs(xNext[i] - x[i]);
      if (d > maxDelta) maxDelta = d;
    }

    if (maxDelta > 45 && iter > 0) {
      markLimited();
      for (let i = 0; i < dim; i++) {
        x[i] = x[i] + 0.5 * (xNext[i] - x[i]);
      }
    } else {
      // Zero-copy pointer swap between scratchX and scratchXNext!
      const tmp = x;
      x = xNext;
      xNext = tmp;
    }

    // NEVER declare convergence on a clamped/limited iteration!
    if (
      !limited &&
      ((maxDelta < 1e-5 && iter >= 1) ||
        (hasWarmStart && !plan.hasMultiStepIc && maxDelta < 1e-6 && iter === 0))
    ) {
      converged = true;
      break;
    }
  }

  // Copy compact rawX once at end of solve (isolated from module scratch buffers!)
  const rawX = x.slice(0, dim);

  // Extract node voltages (skipped during transient loop when caller reads rawX directly!)
  const nodeVoltagesV: Record<string, number> = {};
  if (!opts?.skipNodeObj) {
    nodeVoltagesV[groundNet] = 0;
    const ordered = plan.orderedNets;
    for (let i = 0; i < nodeCount; i++) {
      nodeVoltagesV[ordered[i]] = x[i];
    }
  }

  // Extract source currents (positive = delivered out of posNet)
  const sourceCurrentsA: Record<string, number> = {};
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    const p = srcPos[i];
    const n = srcNeg[i];
    const vp = p >= 0 ? x[p] : 0;
    const vn = n >= 0 ? x[n] : 0;
    if (src.posNet === src.negNet) {
      sourceCurrentsA[src.id] = src.currentLimitA ?? src.voltageV / Math.max(src.seriesR, 1e-3);
    } else if (src.inCurrentLimit && src.currentLimitA !== undefined) {
      sourceCurrentsA[src.id] = src.currentLimitA;
    } else {
      sourceCurrentsA[src.id] = (src.voltageV - (vp - vn)) / Math.max(src.seriesR, 1e-4);
    }
  }

  // Compute component electrical telemetry (skipped during first-cycle transient warmup!)
  const componentMetrics: MnaSolveFrameOutput['componentMetrics'] = {};
  if (!opts?.skipMetrics) {
    const skipPinCur = Boolean(opts?.skipPinCurrents);
    for (let ci = 0; ci < compCount; ci++) {
      const pc = prepared[ci];
      const comp = pc.comp;
      if (
        comp.burnedOut ||
        (pc.isFloatingBase &&
          (pc.kind !== CompKind.CAP || Math.abs(history.capPrevV.get(comp.id) ?? 0) <= 1e-4))
      ) {
        componentMetrics[comp.id] = { voltageV: 0, currentA: 0, powerW: 0, ledBrightness: 0 };
        continue;
      }

      switch (pc.kind) {
        case CompKind.RES:
        case CompKind.FUSE:
        case CompKind.LDR:
        case CompKind.NTC: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const cur = v / pc.pA;
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: Math.abs(v * cur), ledBrightness: 0 };
          break;
        }

        case CompKind.SHUNT_KELVIN: {
          const vSense = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          const cur = vSense / pc.pA;
          componentMetrics[comp.id] = {
            voltageV: vSense,
            currentA: cur,
            powerW: Math.abs(vSense * cur),
            ledBrightness: 0,
            pinCurrentsA: skipPinCur ? undefined : { 'F+': cur, 'S+': 0, 'S-': 0, 'F-': -cur },
          };
          break;
        }

        case CompKind.CMC_4P: {
          const i1 = x[pc.n5];
          const i2 = x[pc.n5 + 1];
          const v1 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const v2 = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n3 >= 0 ? x[pc.n3] : 0);
          componentMetrics[comp.id] = {
            voltageV: Math.abs(v1) >= Math.abs(v2) ? v1 : v2,
            currentA: Math.max(Math.abs(i1), Math.abs(i2)),
            powerW: (i1 * i1 + i2 * i2) * pc.pA,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.DIODE_BRIDGE: {
          const vAc1 = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vAc2 = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vPos = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vNeg = pc.n3 >= 0 ? x[pc.n3] : 0;
          const pairs: ReadonlyArray<[number, number]> = [
            [vAc1, vPos],
            [vAc2, vPos],
            [vNeg, vAc1],
            [vNeg, vAc2],
          ];
          let iPosOut = 0;
          let pTot = 0;
          for (let d = 0; d < 4; d++) {
            const vd = pairs[d][0] - pairs[d][1];
            evalDiodeExactInto(vd, pc.pB, pc.pA, pc.pC, pc.pD);
            const cur = _diodeI;
            if (d < 2 && cur > 0) iPosOut += cur;
            pTot += Math.abs(vd * cur);
          }
          componentMetrics[comp.id] = {
            voltageV: vPos - vNeg,
            currentA: iPosOut,
            powerW: pTot,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.POT: {
          const v1 = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vW = pc.n1 >= 0 ? x[pc.n1] : 0;
          const v3 = pc.n2 >= 0 ? x[pc.n2] : 0;
          const v1W = v1 - vW;
          const vW3 = vW - v3;
          const i1 = v1W / pc.pB;
          const i2 = vW3 / pc.pC;
          componentMetrics[comp.id] = {
            voltageV: v1 - v3,
            currentA: Math.max(Math.abs(i1), Math.abs(i2)),
            powerW: Math.abs(v1W * i1) + Math.abs(vW3 * i2),
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.TACTILE: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          const cur = pc.flagA ? v / Math.max(0.01, comp.params15.seriesResistanceRs) : 0;
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: Math.abs(v * cur), ledBrightness: 0 };
          break;
        }

        case CompKind.CAP: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          let cur = 0;
          if (dtTransientS && dtTransientS > 0) {
            const cVal = Math.max(pc.effVal, 1e-14);
            const vPrev = history.capPrevV.get(comp.id) ?? 0;
            const prevDt = history.prevDtS ?? 0;
            const rStep = prevDt > 0 ? dtTransientS / prevDt : 0;
            const useBdf2 = Boolean(
              !history.useBackwardEuler &&
                rStep >= 0.4 &&
                rStep <= 2.2 &&
                history.capPrevV2 &&
                history.capPrevV2.has(comp.id)
            );
            if (useBdf2) {
              const alpha0 = (1 + 2 * rStep) / (1 + rStep);
              const alpha1 = 1 + rStep;
              const alpha2 = -(rStep * rStep) / (1 + rStep);
              const vPrev2 = history.capPrevV2!.get(comp.id) ?? vPrev;
              const vHist = (alpha1 * vPrev + alpha2 * vPrev2) / alpha0;
              cur = (v - vHist) / Math.max(dtTransientS / (alpha0 * cVal) + pc.pB, 1e-4);
            } else {
              cur = (v - vPrev) / Math.max(dtTransientS / cVal + pc.pB, 1e-4);
            }
          } else if (comp.fidelity === 'realistic') {
            cur = v / Math.max(comp.params15.parallelLeakageR, 1e4);
          }
          const pEsr = cur * cur * Math.max(0.01, comp.params15.seriesResistanceRs);
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: pEsr, ledBrightness: 0 };
          break;
        }

        case CompKind.IND: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const rs = pc.pA;
          let cur = v / rs;
          if (dtTransientS && dtTransientS > 0) {
            const iPrev = history.indPrevI.get(comp.id) ?? 0;
            const prevDt = history.prevDtS ?? 0;
            const rStep = prevDt > 0 ? dtTransientS / prevDt : 0;
            const useBdf2 = Boolean(
              !history.useBackwardEuler &&
                rStep >= 0.4 &&
                rStep <= 2.2 &&
                history.indPrevI2 &&
                history.indPrevI2.has(comp.id)
            );
            if (useBdf2) {
              const alpha0 = (1 + 2 * rStep) / (1 + rStep);
              const alpha1 = 1 + rStep;
              const alpha2 = -(rStep * rStep) / (1 + rStep);
              const iPrev2 = history.indPrevI2!.get(comp.id) ?? iPrev;
              const iHist = (alpha1 * iPrev + alpha2 * iPrev2) / alpha0;
              const lEff = (alpha0 * pc.effVal) / dtTransientS;
              cur = (v + lEff * iHist) / Math.max(rs + lEff, 1e-4);
            } else {
              const lOverDt = pc.effVal / dtTransientS;
              cur = (v + lOverDt * iPrev) / Math.max(rs + lOverDt, 1e-4);
            }
          }
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: cur * cur * rs, ledBrightness: 0 };
          break;
        }

        case CompKind.SPDT: {
          const vCom = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vAct = pc.flagA ? (pc.n2 >= 0 ? x[pc.n2] : 0) : (pc.n0 >= 0 ? x[pc.n0] : 0);
          const v = vCom - vAct;
          const cur = v / 0.03;
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: Math.abs(v * cur), ledBrightness: 0 };
          break;
        }

        case CompKind.DIP4: {
          const arr = pc.pinIdxArr!;
          const states = pc.dipStates!;
          let maxI = 0;
          let maxV = 0;
          for (let ch = 0; ch < 4; ch++) {
            const dv = (arr[ch * 2] >= 0 ? x[arr[ch * 2]] : 0) - (arr[ch * 2 + 1] >= 0 ? x[arr[ch * 2 + 1]] : 0);
            if (Math.abs(dv) > Math.abs(maxV)) maxV = dv;
            if (states[ch]) maxI = Math.max(maxI, Math.abs(dv / 0.05));
          }
          componentMetrics[comp.id] = { voltageV: maxV, currentA: maxI, powerW: Math.abs(maxV * maxI), ledBrightness: 0 };
          break;
        }

        case CompKind.MOTOR: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const cur = v / pc.pB;
          const pThermalLoss = cur * cur * pc.pA + 0.15 * Math.abs(v * cur);
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: pThermalLoss, ledBrightness: 0 };
          break;
        }

        case CompKind.STEPPER_4P: {
          if (pc.n0 === -2) {
            componentMetrics[comp.id] = { voltageV: 0, currentA: 0, powerW: 0, ledBrightness: 0 };
            break;
          }
          const vCom = pc.n0 >= 0 ? x[pc.n0] : 0;
          const d1 = pc.n1 === -2 ? 0 : vCom - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const d2 = pc.n2 === -2 ? 0 : vCom - (pc.n2 >= 0 ? x[pc.n2] : 0);
          const d3 = pc.n3 === -2 ? 0 : vCom - (pc.n3 >= 0 ? x[pc.n3] : 0);
          const d4 = pc.n4 === -2 ? 0 : vCom - (pc.n4 >= 0 ? x[pc.n4] : 0);
          const i1 = d1 / pc.pA;
          const i2 = d2 / pc.pA;
          const i3 = d3 / pc.pA;
          const i4 = d4 / pc.pA;
          const iTot = Math.abs(i1) + Math.abs(i2) + Math.abs(i3) + Math.abs(i4);
          const maxV = Math.max(Math.abs(d1), Math.abs(d2), Math.abs(d3), Math.abs(d4));
          const pTot = (i1 * i1 + i2 * i2 + i3 * i3 + i4 * i4) * pc.pA;
          componentMetrics[comp.id] = {
            voltageV: maxV,
            currentA: iTot,
            powerW: pTot,
            ledBrightness: 0,
            pinCurrentsA: skipPinCur
              ? undefined
              : { COM: -(i1 + i2 + i3 + i4), IN1: i1, IN2: i2, IN3: i3, IN4: i4 },
          };
          break;
        }

        case CompKind.BLDC_FAN: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          let cur = 0;
          if (v <= 0) {
            cur = v * 1e-6;
          } else {
            const u = Math.max(-30, Math.min(30, (v - pc.pB) / 0.28));
            const s = 0.5 * (1 + Math.tanh(u));
            cur = (1 - s) * (v / 1200) + s * (Math.max(0, v - 0.6) * pc.effVal);
          }
          const pElec = Math.max(0, v * cur);
          // Brushless fan dissipates ~35% of electrical power as stator/driver heat (rest moves airflow)
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: pElec * 0.35, ledBrightness: 0 };
          break;
        }

        case CompKind.RES_ARRAY_SIP9: {
          if (pc.n0 === -2 || !pc.pinIdxArr) {
            componentMetrics[comp.id] = { voltageV: 0, currentA: 0, powerW: 0, ledBrightness: 0 };
            break;
          }
          const vCom = pc.n0 >= 0 ? x[pc.n0] : 0;
          const arr = pc.pinIdxArr;
          let iAbsTot = 0;
          let iSignedSum = 0;
          let pTot = 0;
          let maxV = 0;
          const pinCur: Record<string, number> | undefined = skipPinCur ? undefined : {};
          for (let k = 0; k < 8; k++) {
            const nk = arr[k];
            const dv = nk === -2 ? 0 : vCom - (nk >= 0 ? x[nk] : 0);
            const ik = dv / pc.pA;
            if (Math.abs(dv) > Math.abs(maxV)) maxV = dv;
            iAbsTot += Math.abs(ik);
            iSignedSum += ik;
            pTot += Math.abs(dv * ik);
            if (pinCur) pinCur[`R${k + 1}`] = ik;
          }
          if (pinCur) pinCur.COM = -iSignedSum;
          componentMetrics[comp.id] = { voltageV: maxV, currentA: iAbsTot, powerW: pTot, ledBrightness: 0, pinCurrentsA: pinCur };
          break;
        }

        case CompKind.XTAL: {
          const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          let cur = v * pc.pD;
          if (dtTransientS && dtTransientS > 0) {
            const vPrev = history.capPrevV.get(pc.comp.id) ?? 0;
            cur += ((v - vPrev) * pc.effVal) / dtTransientS;
          }
          componentMetrics[comp.id] = { voltageV: v, currentA: cur, powerW: Math.abs(v * cur), ledBrightness: 0 };
          break;
        }

        case CompKind.VARACTOR: {
          const vd = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          evalDiodeExactInto(vd, pc.pB, pc.pA, 0.02, pc.pC, pc.pD);
          const cur = _diodeI + pc.pE * vd;
          componentMetrics[comp.id] = { voltageV: vd, currentA: cur, powerW: Math.abs(vd * cur), ledBrightness: 0 };
          break;
        }

        case CompKind.TL431: {
          const vRef = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vA = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vK = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vRefA = vRef - vA;
          const vKA = vK - vA;
          const ks = 0.004;
          const gmMax = 1 / Math.max(0.06, pc.pB * 0.45);
          const u = (vRefA - pc.pA) / ks;
          const softp = u > 20 ? u : u < -35 ? 0 : Math.log1p(Math.exp(u));
          const kaScale = vKA > 0 ? vKA / (vKA + 0.35) : 0;
          const revD = evalDiodeExact(vA - vK, 0.68, VT_25C * 1.5, 0.05, 0.4);
          const iKa = gmMax * ks * softp * kaScale - revD.currentA;
          componentMetrics[comp.id] = {
            voltageV: vKA,
            currentA: iKa,
            powerW: Math.abs(vKA * iKa),
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.IGBT: {
          const vGE = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          const vCE = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          let iCe = 0;
          if (vCE < -0.65) {
            iCe = (vCE + 0.65) * 2.5;
          } else {
            const gMax = 1 / pc.pB;
            const vKnee = Math.max(0.8, pc.pC - 0.35);
            const uG = Math.max(-30, Math.min(30, (vGE - pc.pA) / 0.35));
            const sG = 1 / (1 + Math.exp(-uG));
            const uC = Math.max(-30, Math.min(30, (vCE - vKnee) / 0.12));
            const softC = (uC > 20 ? uC : Math.log1p(Math.exp(uC))) * 0.12;
            iCe = gMax * sG * softC;
          }
          componentMetrics[comp.id] = {
            voltageV: vCE,
            currentA: iCe,
            powerW: Math.abs(vCE * iCe),
            ledBrightness: 0,
            pinCurrentsA: skipPinCur ? undefined : { G: vGE * 1e-9, C: iCe, E: -iCe },
          };
          break;
        }

        case CompKind.SCR: {
          const vK = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vA = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vG = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vAK = vA - vK;
          const vGK = vG - vK;
          evalDiodeExactInto(vGK, 0.7, VT_25C * 1.6, 0.01, 32);
          const iGate = _diodeI;
          const wasOn = Boolean(prevJuncInit[pc.jSlot] && prevJuncV[pc.jSlot] > 0.5 && vAK > 0.55);
          let iA = vAK * 1e-8;
          if (wasOn) {
            evalDiodeExactInto(vAK, pc.pC, VT_25C * 1.8, 0.05, pc.pD);
            iA = _diodeI;
          }
          componentMetrics[comp.id] = {
            voltageV: vAK,
            currentA: iA,
            powerW: Math.abs(vAK * iA) + Math.abs(vGK * iGate),
            ledBrightness: 0,
            pinCurrentsA: skipPinCur ? undefined : { A: iA, G: iGate, K: -(iA + iGate) },
          };
          break;
        }

        case CompKind.TRIAC: {
          const v1 = pc.n0 >= 0 ? x[pc.n0] : 0;
          const v2 = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vG = pc.n2 >= 0 ? x[pc.n2] : 0;
          const v21 = v2 - v1;
          const vG1 = vG - v1;
          evalDiodeExactInto(Math.abs(vG1), 0.72, VT_25C * 1.7, 0.015, 28);
          const iGate = (vG1 >= 0 ? 1 : -1) * _diodeI;
          const dir = prevJuncInit[pc.jSlot] ? Math.round(prevJuncV[pc.jSlot]) : 0;
          let iMt = v21 * 1e-8;
          if (dir !== 0 && dir * v21 > 0.6) {
            evalDiodeExactInto(dir * v21, pc.pC, VT_25C * 1.9, 0.05, pc.pD);
            iMt = dir * _diodeI;
          }
          componentMetrics[comp.id] = {
            voltageV: v21,
            currentA: iMt,
            powerW: Math.abs(v21 * iMt) + Math.abs(vG1 * iGate),
            ledBrightness: 0,
            pinCurrentsA: skipPinCur ? undefined : { MT2: iMt, G: iGate, MT1: -(iMt + iGate) },
          };
          break;
        }

        case CompKind.HBRIDGE_L293D: {
          const arr = pc.pinIdxArr!;
          const gndIndices = [3, 4, 11, 12];
          let nGnd = -2;
          for (const gi of gndIndices) {
            if (arr[gi] !== -2) { nGnd = arr[gi]; break; }
          }
          const nVcc1 = arr[15];
          const nVcc2 = arr[7];
          const vGnd = nGnd >= 0 ? x[nGnd] : 0;
          const vVcc1 = nVcc1 !== -2 ? (nVcc1 >= 0 ? x[nVcc1] : 0) : vGnd;
          const vVcc2 = nVcc2 !== -2 ? (nVcc2 >= 0 ? x[nVcc2] : 0) : vGnd;
          const vOut1 = arr[2] !== -2 ? (arr[2] >= 0 ? x[arr[2]] : 0) : vGnd;
          const vOut2 = arr[5] !== -2 ? (arr[5] >= 0 ? x[arr[5]] : 0) : vGnd;
          const vDiff = vOut1 - vOut2;
          const vLogic = Math.max(0, vVcc1 - vGnd);
          const vMotor = Math.max(0, vVcc2 - vGnd);
          const logicPowered = nGnd !== -2 && nVcc1 !== -2 && vLogic >= 3.0;
          const motorPowered = nGnd !== -2 && nVcc2 !== -2 && vMotor >= 2.0;

          // Exact quiescent draw from stamped conductances (EN=LOW -> <0.11 W even at VCC2=24V!)
          const iLogicQ = logicPowered ? vLogic / 420 : 0;
          const iMotorQ = motorPowered ? vMotor / 12000 : 0;
          let iOutTot = 0;
          let pOutTot = 0;

          if (logicPowered && motorPowered) {
            const vHiDrop = pc.pB;
            const vLoDrop = Math.min(0.95, pc.pB * 0.75);
            const channels: ReadonlyArray<[number, number, number]> = [
              [0, 1, 2],   // EN12, IN1, OUT1
              [0, 6, 5],   // EN12, IN2, OUT2
              [8, 9, 10],  // EN34, IN3, OUT3
              [8, 14, 13], // EN34, IN4, OUT4
            ];
            for (const [iEn, iIn, iOut] of channels) {
              const nEn = arr[iEn];
              const nIn = arr[iIn];
              const nOut = arr[iOut];
              if (nOut === -2) continue;
              const enHigh = nEn !== -2 && (nEn >= 0 ? x[nEn] : 0) - vGnd >= 2.0;
              if (!enHigh) continue;
              const vOut = nOut >= 0 ? x[nOut] : 0;
              const inHigh = nIn !== -2 && (nIn >= 0 ? x[nIn] : 0) - vGnd >= 2.0;
              if (inHigh) {
                const iCh = Math.abs((vVcc2 - vHiDrop - vOut) / pc.pA);
                iOutTot += iCh;
                pOutTot += Math.abs((vVcc2 - vOut) * iCh);
              } else {
                const iCh = Math.abs((vOut - (vGnd + vLoDrop)) / pc.pA);
                iOutTot += iCh;
                pOutTot += Math.abs((vOut - vGnd) * iCh);
              }
            }
          }

          const iTotal = iLogicQ + iMotorQ + iOutTot;
          const pTotal = vLogic * iLogicQ + vMotor * iMotorQ + pOutTot;
          componentMetrics[comp.id] = {
            voltageV: vDiff,
            currentA: iTotal,
            powerW: pTotal,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.RF_MIXER: {
          const vGnd = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vVcc = pc.n7 >= 0 ? x[pc.n7] : 0;
          const vSup = Math.max(0, vVcc - vGnd);
          const vOutA = pc.n3 >= 0 ? x[pc.n3] : 0;
          const vOutB = pc.n4 >= 0 ? x[pc.n4] : 0;
          const iQ = vSup >= 4.0 ? vSup / 2000 : 0;
          componentMetrics[comp.id] = {
            voltageV: vOutA - vOutB,
            currentA: iQ,
            powerW: vSup * iQ,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.LM78XX: {
          const vGnd = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vIn = (pc.n0 >= 0 ? x[pc.n0] : 0) - vGnd;
          const vOut = (pc.n2 >= 0 ? x[pc.n2] : 0) - vGnd;
          const vDropLim = pc.pB > 0 ? pc.pB : 1.8;
          const iEst = comp.acBrownout
            ? 0.005
            : vIn >= 2.0
              ? Math.max(0.005, Math.min(1.5, Math.abs((Math.min(pc.pA, vIn - vDropLim) - vOut) / 0.08)))
              : 0;
          componentMetrics[comp.id] = { voltageV: vOut, currentA: iEst, powerW: Math.max(0, (vIn - vOut) * iEst), ledBrightness: 0 };
          break;
        }

        case CompKind.LM79XX: {
          const vGnd = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vIn = (pc.n1 >= 0 ? x[pc.n1] : 0) - vGnd;
          const vOut = (pc.n2 >= 0 ? x[pc.n2] : 0) - vGnd;
          const vDropNeg = -vIn;
          const iEst = vDropNeg >= 2.0
            ? Math.max(0.005, Math.min(1.5, Math.abs((-Math.min(pc.pA, vDropNeg - 2.0) - vOut) / 0.08)))
            : 0;
          componentMetrics[comp.id] = { voltageV: vOut, currentA: iEst, powerW: Math.max(0, (Math.abs(vIn) - Math.abs(vOut)) * iEst), ledBrightness: 0 };
          break;
        }

        case CompKind.BUCK_LM2596: {
          const vGnd = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vIn = (pc.n0 >= 0 ? x[pc.n0] : 0) - vGnd;
          const vOut = (pc.n1 >= 0 ? x[pc.n1] : 0) - vGnd;
          const iEst = vIn >= 4.2 ? Math.max(0.005, Math.min(3.0, Math.abs(vOut) / 10)) : 0;
          componentMetrics[comp.id] = { voltageV: vOut, currentA: iEst, powerW: Math.max(0, vOut * iEst * 0.18), ledBrightness: 0 };
          break;
        }

        case CompKind.OPTOCOUPLER: {
          const vLed = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vCE = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n3 >= 0 ? x[pc.n3] : 0);
          evalDiodeExactInto(vLed, pc.pB, pc.pA, 0.015, pc.pC);
          const iLed = Math.max(0, _diodeI);
          const iC = iLed > 5e-5 && vCE > 0 ? Math.min(0.05, iLed * pc.pD) * (vCE / (vCE + 0.18)) : 0;
          componentMetrics[comp.id] = {
            voltageV: vCE,
            currentA: Math.max(iLed, iC),
            powerW: Math.abs(vLed * iLed) + Math.abs(vCE * iC),
            ledBrightness: iLed > 0.001 ? Math.min(1, iLed / 0.015) : 0,
          };
          break;
        }

        case CompKind.OPTO_TRIAC: {
          const vLed = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vMt = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n3 >= 0 ? x[pc.n3] : 0);
          evalDiodeExactInto(vLed, pc.pB, pc.pA, 0.015, pc.pC);
          const iLed = Math.max(0, _diodeI);
          const fired = iLed >= pc.pD * 0.65;
          const iOut = fired ? Math.abs(vMt) / 2.2 : 0;
          componentMetrics[comp.id] = {
            voltageV: vMt,
            currentA: Math.max(iLed, iOut),
            powerW: Math.abs(vLed * iLed) + Math.abs(vMt * iOut),
            ledBrightness: fired ? 1 : 0,
          };
          break;
        }

        case CompKind.DIAC: {
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const dir = prevJuncInit[pc.jSlot] ? Math.round(prevJuncV[pc.jSlot]) : 0;
          const iDiac = dir !== 0 ? Math.abs(v12) / pc.pB : Math.abs(v12) / 1e7;
          componentMetrics[comp.id] = { voltageV: v12, currentA: iDiac, powerW: Math.abs(v12 * iDiac), ledBrightness: 0 };
          break;
        }

        case CompKind.PHOTODIODE: {
          const vAK = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          evalDiodeExactInto(vAK, pc.pB, pc.pA, 0.01, pc.pC);
          const iNet = _diodeI - pc.pD;
          componentMetrics[comp.id] = { voltageV: vAK, currentA: Math.abs(iNet), powerW: Math.abs(vAK * iNet), ledBrightness: 0 };
          break;
        }

        case CompKind.PHOTOTRANSISTOR: {
          const vCE = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iC = vCE > 0 ? pc.pA * (vCE / (vCE + 0.2)) : 0;
          componentMetrics[comp.id] = { voltageV: vCE, currentA: iC, powerW: Math.abs(vCE * iC), ledBrightness: 0 };
          break;
        }

        case CompKind.JFET_N: {
          const vD = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vS = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vG = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vGS = vG - vS;
          const vDS = vD - vS;
          const vOv = vGS - pc.pB;
          let iD = 0;
          if (vOv > 0.005 && vDS > 0) {
            const k = pc.pA / (pc.pB * pc.pB);
            iD = vDS < vOv ? k * (2 * vOv * vDS - vDS * vDS) : k * vOv * vOv * (1 + 0.015 * (vDS - vOv));
          }
          componentMetrics[comp.id] = { voltageV: vDS, currentA: Math.abs(iD), powerW: Math.abs(vDS * iD), ledBrightness: 0 };
          break;
        }

        case CompKind.MOV: {
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const absV = Math.abs(v12);
          const iMov = absV > pc.pA * 0.92
            ? 0.001 * Math.pow(absV / pc.pA, 10) + Math.max(0, absV - pc.pA) / pc.pB
            : absV * 1e-8;
          componentMetrics[comp.id] = { voltageV: v12, currentA: iMov, powerW: absV * iMov, ledBrightness: 0 };
          break;
        }

        case CompKind.PTC_FUSE: {
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iColdEst = Math.abs(v12) / Math.max(0.05, pc.pB);
          const tripped = pc.flagA ? Math.abs(v12) > pc.pA * 1.4 : iColdEst >= pc.pA * 2.0;
          const rPtc = tripped ? 850 : pc.pB;
          const iPtc = Math.abs(v12) / rPtc;
          componentMetrics[comp.id] = { voltageV: v12, currentA: iPtc, powerW: Math.abs(v12) * iPtc, ledBrightness: tripped ? 1 : 0 };
          break;
        }

        case CompKind.LM3914: {
          const arr = pc.pinIdxArr!;
          const vNeg = arr[1] >= 0 ? x[arr[1]] : 0;
          const vPos = arr[2] >= 0 ? x[arr[2]] : 0;
          const vSup = Math.max(0, vPos - vNeg);
          const iSup = vSup >= 2.8 ? 0.008 : 0;
          componentMetrics[comp.id] = { voltageV: vSup, currentA: iSup, powerW: vSup * iSup, ledBrightness: 0 };
          break;
        }

        case CompKind.LED_BARGRAPH_10: {
          const arr = pc.pinIdxArr!;
          const pinCurrentsA: Record<string, number> | undefined = skipPinCur ? undefined : {};
          let iTot = 0;
          let pTot = 0;
          let maxSegI = 0;
          let maxV = 0;
          for (let s = 0; s < 10; s++) {
            const nA = arr[s];
            const nK = arr[10 + s];
            if (nA === -2 || nK === -2) {
              if (pinCurrentsA) pinCurrentsA[`A${s}`] = 0;
              continue;
            }
            const vd = (nA >= 0 ? x[nA] : 0) - (nK >= 0 ? x[nK] : 0);
            evalDiodeExactInto(vd, BARGRAPH_VFS[s], pc.pA, 0.015, pc.pB);
            const iSeg = _diodeI > 0 ? _diodeI : 0;
            if (pinCurrentsA) pinCurrentsA[`A${s}`] = iSeg;
            iTot += iSeg;
            pTot += Math.abs(vd * iSeg);
            if (iSeg > maxSegI) maxSegI = iSeg;
            if (vd > maxV) maxV = vd;
          }
          const bright = maxSegI > 0.0003 ? Math.min(1, Math.pow(Math.max(0, (maxSegI - 0.0003) / 0.01), 0.65)) : 0;
          componentMetrics[comp.id] = {
            voltageV: maxV,
            currentA: iTot,
            powerW: pTot,
            ledBrightness: Number(bright.toFixed(3)),
            pinCurrentsA,
          };
          break;
        }

        case CompKind.SPEAKER: {
          const vSpk = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iSpk = vSpk / pc.pA;
          componentMetrics[comp.id] = { voltageV: vSpk, currentA: Math.abs(iSpk), powerW: Math.abs(vSpk * iSpk), ledBrightness: 0 };
          break;
        }

        case CompKind.PIEZO_DISC: {
          const vPz = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iPz = dtTransientS && dtTransientS > 0
            ? Math.abs(vPz - (history.capPrevV.get(pc.comp.id) ?? 0)) / Math.max(1, pc.pB + dtTransientS / Math.max(pc.effVal, 1e-12))
            : Math.abs(vPz) * pc.pA;
          componentMetrics[comp.id] = { voltageV: vPz, currentA: iPz, powerW: Math.abs(vPz) * iPz, ledBrightness: 0 };
          break;
        }

        case CompKind.ELECTRET_MIC: {
          const vMic = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iMic = vMic > 0.6 ? 0.0004 * Math.min(1, vMic / 1.5) + vMic / pc.pA : Math.abs(vMic) / pc.pA;
          componentMetrics[comp.id] = { voltageV: vMic, currentA: Math.abs(iMic), powerW: Math.abs(vMic * iMic), ledBrightness: 0 };
          break;
        }

        case CompKind.REED_SWITCH: {
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iSw = pc.flagA ? Math.abs(v12) / pc.pA : 0;
          componentMetrics[comp.id] = { voltageV: v12, currentA: iSw, powerW: Math.abs(v12) * iSw, ledBrightness: 0 };
          break;
        }

        case CompKind.ROTARY_ENCODER: {
          const vA = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vB = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iEnc = (pc.flagA ? Math.abs(vA) / pc.pA : 0) + (pc.flagB ? Math.abs(vB) / pc.pA : 0);
          componentMetrics[comp.id] = { voltageV: Math.max(Math.abs(vA), Math.abs(vB)), currentA: iEnc, powerW: 0, ledBrightness: 0 };
          break;
        }

        case CompKind.SSR_RELAY: {
          const vIn = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vLoad = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n3 >= 0 ? x[pc.n3] : 0);
          evalDiodeExactInto(vIn, pc.pB, pc.pA, 0.012, 240);
          const iIn = Math.max(0, _diodeI);
          const closed = iIn >= 0.0025;
          const iLoad = closed ? Math.abs(vLoad) / pc.pC : 0;
          componentMetrics[comp.id] = {
            voltageV: vIn,
            currentA: Math.max(iIn, iLoad),
            powerW: Math.abs(vIn * iIn) + Math.abs(vLoad * iLoad),
            ledBrightness: closed ? 1 : 0,
          };
          break;
        }

        case CompKind.RF_SMA_PORT: {
          const vRf = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n0 >= 0 ? x[pc.n0] : 0);
          componentMetrics[comp.id] = { voltageV: vRf, currentA: 0, powerW: 0, ledBrightness: 0 };
          break;
        }

        case CompKind.LM35_TEMP: {
          const vSup = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          const vOut = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
          componentMetrics[comp.id] = { voltageV: vOut, currentA: vSup >= 3.8 ? 0.00006 : 0, powerW: Math.max(0, vSup * 0.00006), ledBrightness: 0 };
          break;
        }

        case CompKind.HALL_A3144: {
          const vSup = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vOut = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const active = vSup >= 4.0 && pc.flagA;
          componentMetrics[comp.id] = { voltageV: vOut, currentA: vSup >= 4.0 ? 0.004 : 0, powerW: Math.max(0, vSup * 0.004), ledBrightness: active ? 1 : 0 };
          break;
        }

        case CompKind.PELTIER_TEC: {
          const vTec = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iTec = vTec * pc.effVal;
          componentMetrics[comp.id] = { voltageV: vTec, currentA: iTec, powerW: Math.abs(vTec * iTec), ledBrightness: 0 };
          break;
        }

        case CompKind.RELAY_SPDT: {
          const vCoil = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iCoil = Math.abs(vCoil) / pc.pA;
          const energized = pc.flagA ? Math.abs(vCoil) > 1.2 : Math.abs(vCoil) >= 3.65;
          componentMetrics[comp.id] = { voltageV: vCoil, currentA: iCoil, powerW: Math.abs(vCoil) * iCoil, ledBrightness: energized ? 1 : 0 };
          break;
        }

        case CompKind.TERMINAL_2P: {
          const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          componentMetrics[comp.id] = { voltageV: v12, currentA: 0, powerW: 0, ledBrightness: 0 };
          break;
        }

        case CompKind.ANTENNA_RF: {
          const vAnt = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const iAnt = dtTransientS && dtTransientS > 0 ? Math.abs(vAnt) / pc.pA : Math.abs(vAnt) * 1e-7;
          componentMetrics[comp.id] = { voltageV: vAnt, currentA: iAnt, powerW: Math.abs(vAnt) * iAnt, ledBrightness: 0 };
          break;
        }

        case CompKind.ANTENNA_LOOPSTICK: {
          const v0 = pc.n0 >= 0 ? x[pc.n0] : 0;
          const v1 = pc.n1 >= 0 ? x[pc.n1] : 0;
          const v2 = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vAB = v0 - v2;
          const r1 = Math.max(0.2, pc.pA * 0.35);
          const r2 = Math.max(0.2, pc.pA * 0.65);
          let iLoop = 0;
          let pOhmic = 0;
          if (dtTransientS && dtTransientS > 0) {
            const l1 = pc.effVal * 0.16;
            const l2 = pc.effVal * 0.56;
            const i1Prev = history.indPrevI.get(`${pc.comp.id}:1`) ?? 0;
            const i2Prev = history.indPrevI.get(`${pc.comp.id}:2`) ?? 0;
            const i1 = ((v0 - v1) + (l1 / dtTransientS) * i1Prev) / Math.max(0.2, r1 + l1 / dtTransientS);
            const i2 = ((v1 - v2) + (l2 / dtTransientS) * i2Prev) / Math.max(0.2, r2 + l2 / dtTransientS);
            iLoop = Math.max(Math.abs(i1), Math.abs(i2));
            pOhmic = i1 * i1 * r1 + i2 * i2 * r2;
          } else {
            iLoop = Math.abs(vAB) / Math.max(0.5, pc.pA);
            pOhmic = iLoop * iLoop * Math.max(0.5, pc.pA);
          }
          componentMetrics[comp.id] = { voltageV: vAB, currentA: iLoop, powerW: pOhmic, ledBrightness: 0 };
          break;
        }

        case CompKind.LM317: {
          const vAdj = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vOut = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vIn = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vTarget = Math.min(Math.max(0, vIn - 1.8), vAdj + 1.25);
          const iEst = vIn >= 2.0 ? Math.max(0.005, Math.min(1.5, Math.abs((vTarget - vOut) / 0.08))) : 0;
          componentMetrics[comp.id] = { voltageV: vOut, currentA: iEst, powerW: Math.max(0, (vIn - vOut) * iEst), ledBrightness: 0 };
          break;
        }

        case CompKind.RGB_LED: {
          const vK = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vR = (pc.n1 >= 0 ? x[pc.n1] : 0) - vK;
          const vG = (pc.n2 >= 0 ? x[pc.n2] : 0) - vK;
          const vB = (pc.n3 >= 0 ? x[pc.n3] : 0) - vK;
          evalDiodeExactInto(vR, 2.0, pc.pA, 0.02, pc.pB);
          const iR = _diodeI > 0 ? _diodeI : 0;
          evalDiodeExactInto(vG, 3.1, pc.pA, 0.02, pc.pB);
          const iG = _diodeI > 0 ? _diodeI : 0;
          evalDiodeExactInto(vB, 3.2, pc.pA, 0.02, pc.pB);
          const iB = _diodeI > 0 ? _diodeI : 0;
          const iTot = iR + iG + iB;
          const maxChI = Math.max(iR, iG, iB);
          const bright = maxChI > 0.0003 ? Math.min(1, Math.pow(Math.max(0, (maxChI - 0.0003) / 0.015), 0.65)) : 0;
          const pTot = Math.abs(vR * iR) + Math.abs(vG * iG) + Math.abs(vB * iB);
          componentMetrics[comp.id] = {
            voltageV: Math.max(vR, vG, vB),
            currentA: iTot,
            powerW: pTot,
            ledBrightness: Number(bright.toFixed(3)),
            pinCurrentsA: skipPinCur ? undefined : { R: iR, G: iG, B: iB, GND: -iTot },
          };
          break;
        }

        case CompKind.SEG7: {
          const vK = pc.n2 >= 0 ? x[pc.n2] : 0;
          const arr = pc.pinIdxArr!;
          const pinCurrentsA: Record<string, number> | undefined = skipPinCur ? undefined : {};
          let iTot = 0;
          let pTot = 0;
          let maxSegI = 0;
          for (let s = 0; s < 8; s++) {
            const nA = arr[s];
            const vd = (nA >= 0 ? x[nA] : 0) - vK;
            evalDiodeExactInto(vd, 2.0, pc.pA, 0.015, pc.pB);
            const iSeg = _diodeI > 0 ? _diodeI : 0;
            if (pinCurrentsA) pinCurrentsA[SEG7_PIN_NAMES[s]] = iSeg;
            iTot += iSeg;
            pTot += Math.abs(vd * iSeg);
            if (iSeg > maxSegI) maxSegI = iSeg;
          }
          const vA = arr[0] >= 0 ? x[arr[0]] : 0;
          const bright = maxSegI > 0.0003 ? Math.min(1, Math.pow(Math.max(0, (maxSegI - 0.0003) / 0.01), 0.65)) : 0;
          componentMetrics[comp.id] = {
            voltageV: Math.max(0, vA - vK),
            currentA: iTot,
            powerW: pTot,
            ledBrightness: Number(bright.toFixed(3)),
            pinCurrentsA,
          };
          break;
        }

        case CompKind.BCD4: {
          const arr = pc.pinIdxArr!;
          const vMax = Math.max(
            arr[0] >= 0 ? x[arr[0]] : 0,
            arr[1] >= 0 ? x[arr[1]] : 0,
            arr[2] >= 0 ? x[arr[2]] : 0,
            arr[3] >= 0 ? x[arr[3]] : 0
          );
          componentMetrics[comp.id] = {
            voltageV: vMax,
            currentA: vMax >= 2.0 ? 0.012 : 0.001,
            powerW: vMax >= 2.0 ? 0.06 : 0.005,
            ledBrightness: vMax >= 2.0 ? 1 : 0,
          };
          break;
        }

        case CompKind.DIODE_LED: {
          const vd = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          evalDiodeExactInto(vd, pc.pB, pc.pA, pc.pC, pc.pD, pc.pF > 0 ? pc.pF : undefined);
          const cur = _diodeI;
          const brightness =
            pc.flagA && cur > 0.0003
              ? Math.min(1, Math.pow(Math.max(0, (cur - 0.0003) / 0.018), 0.65))
              : 0;
          componentMetrics[comp.id] = {
            voltageV: vd,
            currentA: cur,
            powerW: Math.abs(vd * cur),
            ledBrightness: Number(brightness.toFixed(3)),
          };
          break;
        }

        case CompKind.BJT: {
          const sign = pc.effVal;
          const vC = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vB = pc.n1 >= 0 ? x[pc.n1] : 0;
          const vE = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vbe = sign * (vB - vE);
          const vbc = sign * (vB - vC);
          const vce = sign * (vC - vE);
          const vt = pc.pB;
          const vtBe = pc.flagA ? vt * 2.0 : vt;
          const vfBc = pc.flagA ? 0.7 : pc.pC;
          evalDiodeExactInto(vbe, pc.pC, vtBe, 0.01, pc.pF);
          const iFe = _diodeI;
          evalDiodeExactInto(vbc, vfBc, vt, 0.01, pc.pF);
          const iRe = _diodeI;
          const betaF = pc.pA;
          const betaR = pc.flagA ? 8 : Math.min(6, Math.max(1.5, betaF * 0.025));
          const iB = iFe / betaF + iRe / betaR;
          const iC = iFe - iRe * (1 + 1 / betaR);
          componentMetrics[comp.id] = {
            voltageV: vce,
            currentA: iC,
            powerW: Math.abs(vce * iC) + Math.abs(vbe * iB),
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.MOSFET: {
          const sign = pc.effVal;
          const vS = pc.n2 >= 0 ? x[pc.n2] : 0;
          const vgs = sign * ((pc.n0 >= 0 ? x[pc.n0] : 0) - vS);
          const vds = sign * ((pc.n1 >= 0 ? x[pc.n1] : 0) - vS);
          evalMosfetCurrentInto(vgs, vds, pc.pA, pc.pB, pc.pC, 0.015);
          const iD = _mosId;
          componentMetrics[comp.id] = { voltageV: vds, currentA: iD, powerW: Math.abs(vds * iD), ledBrightness: 0 };
          break;
        }

        case CompKind.XFMR: {
          const iS1 = x[pc.n5];
          const iS2 = pc.flagA ? x[pc.n5 + 1] : 0;
          const vPri = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
          const vSec = (pc.n2 >= 0 ? x[pc.n2] : 0) - (pc.n4 >= 0 ? x[pc.n4] : 0);
          const rW = Math.max(0.1, comp.params15.seriesResistanceRs * (pc.flagA ? 0.25 : 0.5));
          componentMetrics[comp.id] = {
            voltageV: Math.abs(vPri) > Math.abs(vSec) ? vPri : vSec,
            currentA: Math.max(Math.abs(iS1), Math.abs(iS2)),
            powerW: (iS1 * iS1 + iS2 * iS2) * rW,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.OPAMP:
        case CompKind.LM393:
        case CompKind.INA128: {
          const isIna = pc.kind === CompKind.INA128;
          const vOut = isIna ? (pc.n5 >= 0 ? x[pc.n5] : 0) : (pc.n2 >= 0 ? x[pc.n2] : 0);
          const nVP = isIna ? pc.n6 : pc.n0;
          const nVN = isIna ? pc.n7 : pc.n1;
          const vSup = Math.max(0, (nVP >= 0 ? x[nVP] : 0) - (nVN >= 0 ? x[nVN] : 0));
          const minPwrV = comp.catalogId === 'ic-mcp6002' ? 1.6 : comp.catalogId === 'ic-lm393' ? 1.8 : 1.9;
          const powered = comp.catalogId === 'opamp-ideal' || vSup >= minPwrV;
          componentMetrics[comp.id] = {
            voltageV: vOut,
            currentA: powered ? 0.002 : 0,
            powerW: powered ? 0.002 * vSup : 0,
            ledBrightness: 0,
          };
          break;
        }

        case CompKind.NE555: {
          const vGnd = pc.n0 >= 0 ? x[pc.n0] : 0;
          const vSup = Math.max(0, (pc.n5 >= 0 ? x[pc.n5] : 0) - vGnd);
          const vOut = (pc.n1 >= 0 ? x[pc.n1] : 0) - vGnd;
          componentMetrics[comp.id] = {
            voltageV: vOut,
            currentA: vSup > 2 ? 0.005 : 0,
            powerW: vSup > 2 ? 0.005 * vSup : 0,
            ledBrightness: 0,
          };
          break;
        }

        default: {
          if (comp.catalogId === 'battery-9v-6f22' || comp.catalogId === 'battery-box-dc') {
            const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
            const iOut = Math.abs(sourceCurrentsA[`bat:${comp.id}`] ?? 0);
            const defaultRs = comp.catalogId === 'battery-box-dc' ? 0.25 : 1.5;
            componentMetrics[comp.id] = {
              voltageV: v,
              currentA: iOut,
              powerW: iOut * iOut * (comp.params15.seriesResistanceRs || defaultRs),
              ledBrightness: 0,
            };
          } else {
            componentMetrics[comp.id] = { voltageV: 0, currentA: 0, powerW: 0, ledBrightness: 0 };
          }
          break;
        }
      }
    }
  }

  // Update reactive history (L-stable BDF2 state shift), Op-Amp slew memory, Transformer flux & NE555 latch
  const prevDtStep = history.prevDtS ?? 0;
  const rStepUpd = dtTransientS && dtTransientS > 0 && prevDtStep > 0 ? dtTransientS / prevDtStep : 0;
  const bdf2ValidUpd = Boolean(!history.useBackwardEuler && rStepUpd >= 0.4 && rStepUpd <= 2.2);
  const alpha0Upd = bdf2ValidUpd ? (1 + 2 * rStepUpd) / (1 + rStepUpd) : 1;
  const alpha1Upd = bdf2ValidUpd ? 1 + rStepUpd : 1;
  const alpha2Upd = bdf2ValidUpd ? -(rStepUpd * rStepUpd) / (1 + rStepUpd) : 0;

  for (let ci = 0; ci < compCount; ci++) {
    const pc = prepared[ci];
    if (pc.kind === CompKind.CAP) {
      const vTerm = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      if (dtTransientS && dtTransientS > 0) {
        const cVal = Math.max(pc.effVal, 1e-14);
        const vPrev = history.capPrevV.get(pc.comp.id) ?? 0;
        let vNext: number;
        if (bdf2ValidUpd && history.capPrevV2 && history.capPrevV2.has(pc.comp.id)) {
          const vPrev2 = history.capPrevV2.get(pc.comp.id) ?? vPrev;
          const vHist = (alpha1Upd * vPrev + alpha2Upd * vPrev2) / alpha0Upd;
          const rCap = dtTransientS / (alpha0Upd * cVal);
          const cur = (vTerm - vHist) / Math.max(rCap + pc.pB, 1e-4);
          vNext = vHist + rCap * cur;
        } else {
          const rCap = dtTransientS / cVal;
          const cur = (vTerm - vPrev) / Math.max(rCap + pc.pB, 1e-4);
          vNext = vPrev + rCap * cur;
        }
        if (history.capPrevV2) history.capPrevV2.set(pc.comp.id, vPrev);
        history.capPrevV.set(pc.comp.id, vNext);
      } else if (!plan.hasTimer555) {
        if (history.capPrevV2) history.capPrevV2.set(pc.comp.id, vTerm);
        history.capPrevV.set(pc.comp.id, vTerm);
      }
    } else if (pc.kind === CompKind.CMC_4P) {
      if ((dtTransientS && dtTransientS > 0) || !plan.hasTimer555) {
        history.indPrevI.set(`${pc.comp.id}:1`, x[pc.n5]);
        history.indPrevI.set(`${pc.comp.id}:2`, x[pc.n5 + 1]);
      }
    } else if (pc.kind === CompKind.XFMR) {
      const magKey = `${pc.comp.id}:mag`;
      const vMag = x[pc.n6] - (pc.n1 >= 0 ? x[pc.n1] : 0);
      if (dtTransientS && dtTransientS > 0) {
        const iMagPrev = history.indPrevI.get(magKey) ?? 0;
        let iMag: number;
        if (bdf2ValidUpd && history.indPrevI2 && history.indPrevI2.has(magKey)) {
          const iMagPrev2 = history.indPrevI2.get(magKey) ?? iMagPrev;
          const iMagHist = (alpha1Upd * iMagPrev + alpha2Upd * iMagPrev2) / alpha0Upd;
          const rMag = (alpha0Upd * pc.xfmrLmH) / dtTransientS;
          iMag = iMagHist + vMag / Math.max(rMag, 1e-4);
        } else {
          const rMag = pc.xfmrLmH / dtTransientS;
          iMag = iMagPrev + vMag / Math.max(rMag, 1e-4);
        }
        if (history.indPrevI2) history.indPrevI2.set(magKey, iMagPrev);
        history.indPrevI.set(magKey, iMag);
      } else {
        const vPri = (pc.n0 >= 0 ? x[pc.n0] : 0) - x[pc.n6];
        const iDc = vPri / Math.max(pc.xfmrRPri, 1e-4);
        if (history.indPrevI2) history.indPrevI2.set(magKey, iDc);
        history.indPrevI.set(magKey, iDc);
      }
    } else if (pc.kind === CompKind.IND) {
      if ((dtTransientS && dtTransientS > 0) || !plan.hasTimer555) {
        const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
        const iPrev = history.indPrevI.get(pc.comp.id) ?? 0;
        let cur: number;
        if (dtTransientS && dtTransientS > 0) {
          if (bdf2ValidUpd && history.indPrevI2 && history.indPrevI2.has(pc.comp.id)) {
            const iPrev2 = history.indPrevI2.get(pc.comp.id) ?? iPrev;
            const iHist = (alpha1Upd * iPrev + alpha2Upd * iPrev2) / alpha0Upd;
            const lEff = (alpha0Upd * pc.effVal) / dtTransientS;
            cur = (v + lEff * iHist) / Math.max(pc.pA + lEff, 1e-4);
          } else {
            const lOverDt = pc.effVal / dtTransientS;
            cur = (v + lOverDt * iPrev) / Math.max(pc.pA + lOverDt, 1e-4);
          }
          if (history.indPrevI2) history.indPrevI2.set(pc.comp.id, iPrev);
          history.indPrevI.set(pc.comp.id, cur);
        } else {
          cur = opts?.skipMetrics ? v / pc.pA : (componentMetrics[pc.comp.id]?.currentA ?? v / pc.pA);
          if (history.indPrevI2) history.indPrevI2.set(pc.comp.id, cur);
          history.indPrevI.set(pc.comp.id, cur);
        }
      }
    } else if (pc.kind === CompKind.OPAMP && history.prevOpAmpOutV) {
      const arr = pc.pinIdxArr!;
      for (let k = 0; k < arr.length; k += 3) {
        const nOut = arr[k + 2];
        history.prevOpAmpOutV.set(`${pc.comp.id}:${k / 3}`, nOut >= 0 ? x[nOut] : 0);
      }
    } else if (pc.kind === CompKind.NE555 && !(history.lockTimer555Latch && pc.comp.ne555IsAstable)) {
      const vGnd = pc.n0 >= 0 ? x[pc.n0] : 0;
      const vTrig = pc.n6 >= 0 ? x[pc.n6] : vGnd;
      const vRst = pc.flagA ? (pc.n2 >= 0 ? x[pc.n2] : 0) : vGnd;
      const vCtrl = pc.flagB && pc.n3 >= 0 ? x[pc.n3] : undefined;
      const vThres = pc.n7 >= 0 ? x[pc.n7] : vGnd;
      const vVcc = pc.n5 >= 0 ? x[pc.n5] : 0;
      const vSup = vVcc - vGnd;
      if (vSup > 2.0) {
        const vHigh = vCtrl !== undefined && vCtrl > vGnd + 0.1 ? vCtrl : vGnd + (2 / 3) * vSup;
        const vLow = vGnd + 0.5 * (vHigh - vGnd);
        let high = history.timer555High.get(pc.comp.id) ?? (pc.comp.ne555IsAstable ? true : false);
        if (vRst - vGnd < 0.7 || pc.comp.ne555Halted) high = false;
        else if (pc.flagC && vTrig < vLow) high = true;
        else if (vThres > vHigh) high = false;
        history.timer555High.set(pc.comp.id, high);
      } else {
        history.timer555High.set(pc.comp.id, false);
      }
    } else if (pc.kind === CompKind.VARACTOR && dtTransientS && dtTransientS > 0) {
      const vd = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      history.capPrevV.set(pc.comp.id, vd);
    } else if (pc.kind === CompKind.XTAL && dtTransientS && dtTransientS > 0) {
      const v = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      history.capPrevV.set(pc.comp.id, v);
      const rMot = pc.pA + pc.pB / dtTransientS + dtTransientS / Math.max(pc.pC, 1e-18);
      const iPrev = history.indPrevI.get(pc.comp.id) ?? 0;
      const vCmPrev = history.capPrevV.get(`${pc.comp.id}:cm`) ?? 0;
      const iNext = (v - vCmPrev + (pc.pB / dtTransientS) * iPrev) / Math.max(rMot, 1);
      history.indPrevI.set(pc.comp.id, iNext);
      history.capPrevV.set(`${pc.comp.id}:cm`, vCmPrev + (iNext * dtTransientS) / Math.max(pc.pC, 1e-18));
    } else if (pc.kind === CompKind.SCR) {
      if (!history.thyristorLatched) history.thyristorLatched = new Map();
      const vAK = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n0 >= 0 ? x[pc.n0] : 0);
      const wasOn = Boolean(prevJuncInit[pc.jSlot] && prevJuncV[pc.jSlot] > 0.5 && vAK > 0.55);
      let iA = 0;
      if (wasOn) {
        evalDiodeExactInto(vAK, pc.pC, VT_25C * 1.8, 0.05, pc.pD);
        iA = _diodeI;
      }
      history.thyristorLatched.set(pc.comp.id, wasOn && iA >= pc.pB ? 1 : 0);
    } else if (pc.kind === CompKind.TRIAC) {
      if (!history.thyristorLatched) history.thyristorLatched = new Map();
      const v21 = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n0 >= 0 ? x[pc.n0] : 0);
      const dir = prevJuncInit[pc.jSlot] ? (Math.round(prevJuncV[pc.jSlot]) as -1 | 0 | 1) : 0;
      let iAbs = 0;
      if (dir !== 0 && dir * v21 > 0.6) {
        evalDiodeExactInto(dir * v21, pc.pC, VT_25C * 1.9, 0.05, pc.pD);
        iAbs = _diodeI;
      }
      history.thyristorLatched.set(pc.comp.id, dir !== 0 && iAbs >= pc.pB ? dir : 0);
    } else if (pc.kind === CompKind.DIAC) {
      if (!history.thyristorLatched) history.thyristorLatched = new Map();
      const v12 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      const dir = prevJuncInit[pc.jSlot] ? (Math.round(prevJuncV[pc.jSlot]) as -1 | 0 | 1) : 0;
      const iAbs = dir !== 0 ? Math.abs(v12) / pc.pB : 0;
      history.thyristorLatched.set(pc.comp.id, dir !== 0 && iAbs >= pc.pC ? dir : 0);
    } else if (pc.kind === CompKind.SPEAKER && dtTransientS && dtTransientS > 0 && pc.effVal > 0) {
      const vSpk = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      const iPrev = history.indPrevI.get(pc.comp.id) ?? 0;
      const iNext = (vSpk + (pc.effVal / dtTransientS) * iPrev) / Math.max(0.5, pc.pA + pc.effVal / dtTransientS);
      history.indPrevI.set(pc.comp.id, iNext);
    } else if (pc.kind === CompKind.PIEZO_DISC && dtTransientS && dtTransientS > 0) {
      const vPz = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      history.capPrevV.set(pc.comp.id, vPz);
    } else if (pc.kind === CompKind.ANTENNA_LOOPSTICK && dtTransientS && dtTransientS > 0) {
      const v1 = (pc.n0 >= 0 ? x[pc.n0] : 0) - (pc.n1 >= 0 ? x[pc.n1] : 0);
      const v2 = (pc.n1 >= 0 ? x[pc.n1] : 0) - (pc.n2 >= 0 ? x[pc.n2] : 0);
      const l1 = pc.effVal * 0.16;
      const l2 = pc.effVal * 0.56;
      const i1Prev = history.indPrevI.get(`${pc.comp.id}:1`) ?? 0;
      const i2Prev = history.indPrevI.get(`${pc.comp.id}:2`) ?? 0;
      history.indPrevI.set(`${pc.comp.id}:1`, (v1 + (l1 / dtTransientS) * i1Prev) / Math.max(0.2, pc.pA * 0.35 + l1 / dtTransientS));
      history.indPrevI.set(`${pc.comp.id}:2`, (v2 + (l2 / dtTransientS) * i2Prev) / Math.max(0.2, pc.pA * 0.65 + l2 / dtTransientS));
    }
  }
  if (dtTransientS && dtTransientS > 0) {
    history.prevDtS = dtTransientS;
  } else {
    history.prevDtS = undefined;
  }

  return {
    converged,
    iterations,
    nodeVoltagesV,
    sourceCurrentsA,
    componentMetrics,
    rawX,
  };
}

// ==================== ISimulationEngine IMPLEMENTATION ====================

export class MnaSimulationEngine implements ISimulationEngine {
  readonly engineId = 'ts-mna' as const;
  readonly supportedDomains: SimulationDomain[] = ['dc', 'ac', 'transient'];
  readonly supportedFidelities: FidelityMode[] = ['ideal', 'semi-ideal', 'realistic'];

  async solveDC(netlist: CanonicalNetlist, options: SimulationOptions): Promise<DCSolution> {
    const allNets = new Set<string>();
    const sources: InternalVoltageSource[] = (options.voltageSources ?? []).map((s) => {
      allNets.add(s.posNet);
      allNets.add(s.negNet);
      return {
        id: s.id,
        posNet: s.posNet,
        negNet: s.negNet,
        voltageV: s.dcV ?? 0,
        seriesR: s.seriesResistanceOhms ?? 0.02,
        currentLimitA: s.currentLimitA,
      };
    });

    const components: InternalComponent[] = netlist.components.map((c) => {
      for (const net of Object.values(c.pinNets)) allNets.add(net);
      const dev = getCatalogDevice(c.catalogId);
      const isIdeal = dev?.datasheetKind === 'ideal';
      const defaults = getDefaultParams15(c.catalogId);
      return {
        id: c.instanceId,
        catalogId: c.catalogId,
        designator: c.designator,
        isIdeal,
        pins: c.pinNets,
        params15: { ...defaults, ...(c.params15 ?? {}) },
        fidelity: isIdeal ? 'ideal' : (c.fidelityOverride ?? options.fidelity),
        tempC: options.temperatureC ?? AMBIENT_TEMP_C,
        burnedOut: isIdeal ? false : Boolean(c.burnedOut),
        burnReason: null,
        numericValue: c.numericValue,
      };
    });

    const groundNet = sources[0]?.negNet ?? Array.from(allNets)[0] ?? 'GND';
    const history: ReactiveHistory = {
      capPrevV: new Map(),
      indPrevI: new Map(),
      timer555High: new Map(),
    };

    let frame = solveSingleMnaPoint(
      Array.from(allNets),
      groundNet,
      components,
      sources,
      null,
      history,
      options.maxIterations ?? 50
    );

    // Check DC source current limiting (CC collapse)
    let needsClampResolve = false;
    for (const src of sources) {
      if (src.currentLimitA !== undefined && (frame.sourceCurrentsA[src.id] ?? 0) > src.currentLimitA) {
        src.inCurrentLimit = true;
        needsClampResolve = true;
      }
    }
    if (needsClampResolve) {
      frame = solveSingleMnaPoint(
        Array.from(allNets),
        groundNet,
        components,
        sources,
        null,
        history,
        options.maxIterations ?? 50
      );
    }

    const branchCurrentsA: Record<string, number> = { ...frame.sourceCurrentsA };
    const componentPowerW: Record<string, number> = {};
    for (const [id, m] of Object.entries(frame.componentMetrics)) {
      branchCurrentsA[id] = m.currentA;
      componentPowerW[id] = m.powerW;
    }

    return {
      converged: frame.converged,
      iterations: frame.iterations,
      nodeVoltagesV: frame.nodeVoltagesV,
      branchCurrentsA,
      componentPowerW,
    };
  }

  async solveAC(netlist: CanonicalNetlist, options: SimulationOptions): Promise<ACSolution> {
    const fStart = options.fStartHz ?? 10;
    const fStop = options.fStopHz ?? 100_000;
    const ppd = Math.max(2, options.pointsPerDecade ?? 5);
    const decades = Math.max(1, Math.log10(fStop / Math.max(fStart, 1e-3)));
    const totalPts = Math.min(80, Math.ceil(decades * ppd) + 1);

    const frequenciesHz: number[] = [];
    const nodeResponses: ACSolution['nodeResponses'] = {};

    for (let i = 0; i < totalPts; i++) {
      const f = fStart * Math.pow(fStop / Math.max(fStart, 1e-3), i / Math.max(1, totalPts - 1));
      frequenciesHz.push(f);
      // Lightweight AC magnitude probe via 1-cycle transient peak estimation
      const period = 1 / f;
      const tr = await this.solveTransient(netlist, {
        ...options,
        tStartS: 0,
        tStopS: period * 2,
        dtS: period / 24,
        voltageSources: (options.voltageSources ?? []).map((s) => ({
          ...s,
          freqHz: f,
          acVrms: s.acVrms ?? 1.0,
        })),
      });
      for (const [net, vals] of Object.entries(tr.nodeVoltagesV)) {
        if (!nodeResponses[net]) nodeResponses[net] = { magnitude: [], phaseDeg: [] };
        let vmin = Infinity;
        let vmax = -Infinity;
        const startHalf = Math.floor(vals.length / 2);
        for (let k = startHalf; k < vals.length; k++) {
          if (vals[k] < vmin) vmin = vals[k];
          if (vals[k] > vmax) vmax = vals[k];
        }
        nodeResponses[net].magnitude.push((vmax - vmin) / (2 * Math.SQRT2));
        nodeResponses[net].phaseDeg.push(0);
      }
    }

    return { frequenciesHz, nodeResponses };
  }

  async solveTransient(
    netlist: CanonicalNetlist,
    options: SimulationOptions,
    hooks?: CoSimHooks
  ): Promise<TransientSolution> {
    const tStart = options.tStartS ?? 0;
    const tStop = options.tStopS ?? 0.02;
    const dt = Math.max(1e-11, options.dtS ?? (tStop - tStart) / 64);
    const steps = Math.min(400, Math.max(2, Math.ceil((tStop - tStart) / dt)));

    const allNets = new Set<string>();
    const rawSources = options.voltageSources ?? [];
    for (const s of rawSources) {
      allNets.add(s.posNet);
      allNets.add(s.negNet);
    }

    const components: InternalComponent[] = netlist.components.map((c) => {
      for (const net of Object.values(c.pinNets)) allNets.add(net);
      const { isIdeal, defaults } = getCachedCatalogMeta(c.catalogId);
      return {
        id: c.instanceId,
        catalogId: c.catalogId,
        designator: c.designator,
        isIdeal,
        pins: c.pinNets,
        params15: resolveComponentParams15(c.catalogId, defaults, c.params15, c.numericValue),
        fidelity: isIdeal ? 'ideal' : (c.fidelityOverride ?? options.fidelity),
        tempC: options.temperatureC ?? AMBIENT_TEMP_C,
        burnedOut: isIdeal ? false : Boolean(c.burnedOut),
        burnReason: null,
        numericValue: c.numericValue,
      };
    });

    const netListArr = Array.from(allNets);
    const groundNet = rawSources[0]?.negNet ?? netListArr[0] ?? 'GND';
    const history: ReactiveHistory = {
      capPrevV: new Map(),
      indPrevI: new Map(),
      timer555High: new Map(),
    };

    const timesS: number[] = [];
    const nodeVoltagesV: Record<string, number[]> = {};
    const branchCurrentsA: Record<string, number[]> = {};
    for (const net of netListArr) nodeVoltagesV[net] = [];

    const initialSources: InternalVoltageSource[] = rawSources.map((src) => ({
      id: src.id,
      posNet: src.posNet,
      negNet: src.negNet,
      voltageV: src.dcV ?? 0,
      seriesR: src.seriesResistanceOhms ?? 0.02,
      currentLimitA: src.currentLimitA,
    }));
    const trPlan = buildMnaTopologyPlan(netListArr, groundNet, components, initialSources);
    const netIdxArr = new Int32Array(netListArr.length);
    for (let i = 0; i < netListArr.length; i++) {
      netIdxArr[i] = trPlan.nodeIndex.get(netListArr[i]) ?? -1;
    }
    let prevX: Float64Array | undefined;

    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const t = tStart + sIdx * dt;
      timesS.push(t);

      const sources: InternalVoltageSource[] = rawSources.map((src) => {
        const dc = src.dcV ?? 0;
        const ac =
          src.acVrms && src.freqHz
            ? sampleAcWaveform(src.waveform ?? 'sine', src.acVrms, src.freqHz, t)
            : 0;
        return {
          id: src.id,
          posNet: src.posNet,
          negNet: src.negNet,
          voltageV: dc + ac,
          seriesR: src.seriesResistanceOhms ?? 0.02,
          currentLimitA: src.currentLimitA,
        };
      });

      if (hooks?.beforeStep) {
        await hooks.beforeStep(t, dt, { timeS: t, nodeVoltagesV: {}, branchCurrentsA: {} });
      }

      const snapCapV = new Map(history.capPrevV);
      const snapIndI = new Map(history.indPrevI);
      const snapCapV2 = history.capPrevV2 ? new Map(history.capPrevV2) : undefined;
      const snapIndI2 = history.indPrevI2 ? new Map(history.indPrevI2) : undefined;
      const snapOpAmp = history.prevOpAmpOutV ? new Map(history.prevOpAmpOutV) : undefined;
      const snapPrevDt = history.prevDtS;

      let frame = solveSingleMnaPoint(
        netListArr,
        groundNet,
        components,
        sources,
        sIdx === 0 ? null : dt,
        history,
        35,
        undefined,
        prevX,
        trPlan,
        { skipPinCurrents: true, skipNodeObj: !hooks?.afterStep }
      );

      let anyClamped = false;
      for (const src of sources) {
        if (src.currentLimitA !== undefined) {
          const iOut = frame.sourceCurrentsA[src.id] ?? 0;
          if (Math.abs(iOut) > Math.abs(src.currentLimitA) + 1e-4) {
            src.inCurrentLimit = true;
            src.currentLimitA = Math.sign(iOut || 1) * Math.abs(src.currentLimitA);
            anyClamped = true;
          }
        }
      }
      if (anyClamped) {
        history.capPrevV = snapCapV;
        history.indPrevI = snapIndI;
        history.capPrevV2 = snapCapV2;
        history.indPrevI2 = snapIndI2;
        history.prevOpAmpOutV = snapOpAmp;
        history.prevDtS = snapPrevDt;
        frame = solveSingleMnaPoint(
          netListArr,
          groundNet,
          components,
          sources,
          sIdx === 0 ? null : dt,
          history,
          35,
          undefined,
          frame.rawX,
          trPlan,
          { skipPinCurrents: true, skipNodeObj: !hooks?.afterStep }
        );
      }
      prevX = frame.rawX;
      const rawX = frame.rawX;

      for (let i = 0; i < netListArr.length; i++) {
        const ni = netIdxArr[i];
        nodeVoltagesV[netListArr[i]].push(rawX && ni >= 0 ? rawX[ni] : 0);
      }
      for (const [id, m] of Object.entries(frame.componentMetrics)) {
        if (!branchCurrentsA[id]) branchCurrentsA[id] = [];
        branchCurrentsA[id].push(m.currentA);
      }

      if (hooks?.afterStep) {
        await hooks.afterStep(t, dt, {
          timeS: t,
          nodeVoltagesV: frame.nodeVoltagesV,
          branchCurrentsA: frame.sourceCurrentsA,
        });
      }
    }

    return { timesS, nodeVoltagesV, branchCurrentsA };
  }
}

export const defaultMnaEngine = new MnaSimulationEngine();

// ==================== PHASE 10: TRANSIENT CACHE & DYNAMIC CIRCUIT DETECTOR ====================

interface CachedTransientSolve {
  transientWaveforms: Record<string, NetTransientWaveform>;
  acActualVrms: number;
  acActualIrms: number;
  acOcpShort: boolean;
  acShortAlert: PowerShortAlert | null;
  compRmsV2: Record<string, number>;
  compAvgV: Record<string, number>;
  compRmsI2: Record<string, number>;
  compAvgP: Record<string, number>;
  compMaxAbsV: Record<string, number>;
  compMaxAbsI: Record<string, number>;
  compAvgLed: Record<string, number>;
  transientSamples: number;
}

const TRANSIENT_CACHE_MAX_ENTRIES = 6;
const transientSolveCache = new Map<string, CachedTransientSolve>();
let transientCacheHits = 0;
let transientCacheMisses = 0;

// Phase 15: Exact wire-cut-safe DC operating-point LRU cache so large 5-board / 139-node circuits
// (like Ben Eater Lab #30) reuse identical steady-state MNA DC frames in O(1) between 1 Hz clock edges!
const DC_CACHE_MAX_ENTRIES = 16;
const dcSolveCache = new Map<string, MnaSolveFrameOutput>();

/** Clear the MNA transient & DC caches (useful in tests or hard resets) */
export function clearMnaTransientCache(): void {
  transientSolveCache.clear();
  dcSolveCache.clear();
  transientCacheHits = 0;
  transientCacheMisses = 0;
}

function buildDcFrameSignature(
  allNets: string[],
  groundNet: string,
  internalComps: InternalComponent[],
  sources: InternalVoltageSource[],
  timer555High: Map<string, boolean>,
  relayContacts: IotMnaRelayContact[]
): string {
  const parts: string[] = [`G:${groundNet}|N:${allNets.length}`];
  for (const s of sources) {
    parts.push(
      `S:${s.id}:${s.posNet}>${s.negNet}:${Math.round(s.voltageV * 1000)}:${Math.round(s.seriesR * 1000)}:${s.currentLimitA ?? ''}:${s.inCurrentLimit ? 1 : 0}`
    );
  }
  for (const c of internalComps) {
    const p = c.params15;
    const isTempActive =
      c.fidelity === 'realistic' &&
      (c.catalogId.startsWith('diode-') ||
        (c.catalogId.startsWith('led-') && c.catalogId !== 'led-rgb-5mm') ||
        c.catalogId.startsWith('bjt-') ||
        Math.abs(p.tempCoeffPpm) >= 500 ||
        Math.abs(c.tempC - AMBIENT_TEMP_C) >= 12);
    const tBkt = isTempActive ? Math.floor((c.tempC - AMBIENT_TEMP_C) / 10) : 0;
    let pinStr = '';
    for (const k in c.pins) {
      pinStr += pinStr.length > 0 ? `,${k}=${c.pins[k]}` : `${k}=${c.pins[k]}`;
    }
    const extraSig =
      c.catalogId === 'sensor-ldr-gl5528'
        ? `lux=${Math.round(computeLdrResistanceOhms(c))}`
        : c.catalogId === 'sensor-ntc-mf52'
          ? `ntc=${Math.round(computeNtcResistanceOhms(c))}`
          : c.catalogId === 'sw-dip-4'
            ? `dip=${readDip4States(c.iotConfig).map((v) => (v ? 1 : 0)).join('')}`
            : c.catalogId === 'reg-lm7805' || c.catalogId === 'reg-lm7812'
              ? `bo=${c.acBrownout ? 1 : 0}`
              : c.catalogId === 'ic-ne555'
                ? `h5=${c.ne555Halted ? 1 : 0}`
                : '';
    parts.push(
      `C:${c.id}:${c.catalogId}:${c.fidelity}:${c.burnedOut ? 1 : 0}:${c.numericValue ?? p.nominalValue}:${p.seriesResistanceRs}:${p.parallelLeakageR}:${p.parasiticCapF}:${p.leadInductanceH}:${p.wiperPosition ?? ''}:${p.switchClosed ? 1 : 0}:${p.forwardVoltageV ?? ''}:${p.saturationCurrentA ?? ''}:${p.zenerVoltageV ?? ''}:${p.breakdownVoltageV ?? ''}:${p.tvsBidirectional ? 1 : 0}:${p.beta ?? ''}:${p.bjtPolarity ?? ''}:${p.vthV ?? ''}:${p.kn ?? ''}:${p.mosfetChannel ?? ''}:${p.rdsOnOhms ?? ''}:${p.turnsRatio ?? ''}:${p.opampGain ?? ''}:${p.vSatMarginV ?? ''}:${p.inputOffsetMv ?? ''}:${p.vRefV ?? ''}:${p.trimmerMinCapF ?? ''}:${p.trimmerMaxCapF ?? ''}:${p.varactorVjV ?? ''}:${p.varactorGradingM ?? ''}:${p.crystalEsrOhms ?? ''}:${p.crystalShuntC0F ?? ''}:${p.crystalMotionalCF ?? ''}:${p.gateTriggerCurrentA ?? ''}:${p.holdingCurrentA ?? ''}:${p.fuseCurrentA ?? ''}:${p.hfCouplingFactor ?? ''}:${p.ambientTempC ?? ''}:${p.lightLux ?? ''}:${c.effectiveLightLux ?? ''}:${p.magneticFieldActive ? 1 : 0}:${p.ctrPercent ?? ''}:${p.jfetIdssA ?? ''}:${p.jfetVpV ?? ''}:${p.resonantFreqHz ?? ''}:${p.radiationResistanceOhm ?? ''}:${p.antennaGainDbi ?? ''}:${p.antennaQ ?? ''}:${p.micSignalMv ?? ''}:${c.prevPtcTripped ? 1 : 0}:${c.prevRelayEnergized ? 1 : 0}:${extraSig}:${tBkt}:[${pinStr}]`
    );
  }
  for (const [id, hi] of timer555High.entries()) {
    parts.push(`T5:${id}=${hi ? 1 : 0}`);
  }
  for (const rc of relayContacts) {
    parts.push(`R:${rc.comNet}:${rc.noNet}:${rc.ncNet}:${rc.rComNo}:${rc.rComNc}`);
  }
  return parts.join(';');
}

function solveDcPointCached(
  allNets: string[],
  groundNet: string,
  internalComps: InternalComponent[],
  sources: InternalVoltageSource[],
  dcHistory: ReactiveHistory,
  maxIterations: number,
  relayContacts: IotMnaRelayContact[],
  warmStart?: Float64Array | Record<string, number>
): MnaSolveFrameOutput {
  const hasLatchingThyristor = internalComps.some(
    (c) => !c.burnedOut && (c.catalogId === 'scr-bt151' || c.catalogId === 'triac-bta16')
  );
  if (hasLatchingThyristor) {
    return solveSingleMnaPoint(
      allNets,
      groundNet,
      internalComps,
      sources,
      null,
      dcHistory,
      maxIterations,
      relayContacts,
      warmStart
    );
  }
  const sig = buildDcFrameSignature(
    allNets,
    groundNet,
    internalComps,
    sources,
    dcHistory.timer555High,
    relayContacts
  );
  const hit = dcSolveCache.get(sig);
  if (hit) return hit;

  const res = solveSingleMnaPoint(
    allNets,
    groundNet,
    internalComps,
    sources,
    null,
    dcHistory,
    maxIterations,
    relayContacts,
    warmStart
  );
  if (dcSolveCache.size >= DC_CACHE_MAX_ENTRIES) {
    const oldest = dcSolveCache.keys().next().value;
    if (oldest !== undefined) dcSolveCache.delete(oldest);
  }
  dcSolveCache.set(sig, res);
  return res;
}

/** Inspect MNA transient cache hit/miss counters for diagnostics & tests */
export function getMnaTransientCacheStats(): { hits: number; misses: number; size: number } {
  return {
    hits: transientCacheHits,
    misses: transientCacheMisses,
    size: transientSolveCache.size,
  };
}

function buildTransientSolveSignature(
  allNets: string[],
  groundNet: string,
  internalComps: InternalComponent[],
  dcSources: InternalVoltageSource[],
  hasAcConnected: boolean,
  acHotNet: string | null,
  acNeutNet: string | null,
  acSource: AcSourceState,
  iotPinDrives: IotMnaPinDrive[],
  relayContacts: IotMnaRelayContact[],
  digitalPinDrives: IotMnaPinDrive[] = [],
  blackboxPinDrives: IotMnaPinDrive[] = [],
  extraPinDrives: IotMnaPinDrive[] = [],
  hasAcRectifierStage = false
): string {
  const parts: string[] = [];
  parts.push(`G:${groundNet}|N:${allNets.length}`);
  if (hasAcConnected) {
    parts.push(
      `AC:${acHotNet}>${acNeutNet}:${acSource.vrms}:${acSource.freqHz}:${acSource.waveform}:${acSource.currentLimitA}`
    );
  }
  for (const s of dcSources) {
    parts.push(
      `DC:${s.id}:${s.posNet}>${s.negNet}:${s.voltageV}:${s.seriesR}:${s.currentLimitA ?? ''}:${s.inCurrentLimit ? 1 : 0}`
    );
  }
  const compCatById = new Map<string, string>();
  for (const c of internalComps) {
    compCatById.set(c.id, c.catalogId);
    const p = c.params15;
    // Only bucket temperature for analog semiconductors / high-TC parts (coarse 15°C bucket)
    // so gentle operating warm-up on digital ICs, 5161AS displays, NE555 & colon LEDs/resistors
    // never invalidates transientSolveCache during live simulation!
    const isTempSensitiveAnalog =
      c.fidelity === 'realistic' &&
      (c.catalogId.startsWith('diode-') ||
        (c.catalogId.startsWith('led-') && c.catalogId !== 'led-rgb-5mm') ||
        c.catalogId.startsWith('bjt-') ||
        Math.abs(p.tempCoeffPpm) >= 500);
    const tempBucket = isTempSensitiveAnalog
      ? Math.floor((c.tempC - AMBIENT_TEMP_C) / 15)
      : 0;
    let pinStr = '';
    for (const k in c.pins) {
      pinStr += pinStr.length > 0 ? `,${k}=${c.pins[k]}` : `${k}=${c.pins[k]}`;
    }
    const extraSig =
      c.catalogId === 'sensor-ldr-gl5528'
        ? `lux=${Math.round(computeLdrResistanceOhms(c))}`
        : c.catalogId === 'sensor-ntc-mf52'
          ? `ntc=${Math.round(computeNtcResistanceOhms(c))}`
          : c.catalogId === 'sw-dip-4'
            ? `dip=${readDip4States(c.iotConfig).map((v) => (v ? 1 : 0)).join('')}`
            : c.catalogId === 'reg-lm7805' || c.catalogId === 'reg-lm7812'
              ? `bo=${c.acBrownout ? 1 : 0}`
              : c.catalogId === 'ic-ne555'
                ? `h5=${c.ne555Halted ? 1 : 0}`
                : '';
    parts.push(
      `C:${c.id}:${c.catalogId}:${c.fidelity}:${c.burnedOut ? 1 : 0}:${c.numericValue ?? p.nominalValue}:${p.seriesResistanceRs}:${p.parallelLeakageR}:${p.parasiticCapF}:${p.leadInductanceH}:${p.wiperPosition ?? ''}:${p.switchClosed ? 1 : 0}:${p.forwardVoltageV ?? ''}:${p.saturationCurrentA ?? ''}:${p.zenerVoltageV ?? ''}:${p.breakdownVoltageV ?? ''}:${p.tvsBidirectional ? 1 : 0}:${p.beta ?? ''}:${p.bjtPolarity ?? ''}:${p.vthV ?? ''}:${p.kn ?? ''}:${p.mosfetChannel ?? ''}:${p.rdsOnOhms ?? ''}:${p.turnsRatio ?? ''}:${p.opampGain ?? ''}:${p.vSatMarginV ?? ''}:${p.inputOffsetMv ?? ''}:${p.slewRateVUs ?? ''}:${p.gbwHz ?? ''}:${p.vRefV ?? ''}:${p.trimmerMinCapF ?? ''}:${p.trimmerMaxCapF ?? ''}:${p.varactorVjV ?? ''}:${p.varactorGradingM ?? ''}:${p.crystalEsrOhms ?? ''}:${p.crystalShuntC0F ?? ''}:${p.crystalMotionalCF ?? ''}:${p.gateTriggerCurrentA ?? ''}:${p.holdingCurrentA ?? ''}:${p.fuseCurrentA ?? ''}:${p.hfCouplingFactor ?? ''}:${p.ambientTempC ?? ''}:${p.lightLux ?? ''}:${c.effectiveLightLux ?? ''}:${p.magneticFieldActive ? 1 : 0}:${p.ctrPercent ?? ''}:${p.jfetIdssA ?? ''}:${p.jfetVpV ?? ''}:${p.resonantFreqHz ?? ''}:${p.radiationResistanceOhm ?? ''}:${p.antennaGainDbi ?? ''}:${p.antennaQ ?? ''}:${p.micSignalMv ?? ''}:${c.prevPtcTripped ? 1 : 0}:${c.prevRelayEnergized ? 1 : 0}:${extraSig}:${tempBucket}:[${pinStr}]`
    );
  }
  // Include ALL IoT, digital, blackbox, and extra pin drives (including resistor-coupled drives)
  for (const d of iotPinDrives) {
    const isPwm = d.pwmFreqHz !== undefined && d.pwmFreqHz > 0 && d.pwmDuty !== undefined;
    if (isPwm) {
      parts.push(
        `IP:${d.componentId}:${d.pinId}:${d.netId}:${Math.round(d.impedanceOhms)}:${Math.round(d.pwmFreqHz! * 10)}:${Math.round(d.pwmDuty! * 1000)}:${Math.round((d.pwmHighV ?? 5) * 100)}`
      );
    } else {
      parts.push(
        `I:${d.componentId}:${d.pinId}:${d.netId}:${Math.round(d.driveVoltageV * 100)}:${Math.round(d.impedanceOhms)}`
      );
    }
  }
  // Sequential clock counters/display decoders behind an AC-to-DC rectifier toggle autonomously
  // at 1 Hz (e.g. Lab #30 HH:MM:SS digital clock) without changing the AC power stage waveform;
  // hash their topology only so digit increments keep 100% transient cache hit rate while
  // combinational gates (74HC04, 74HC08, etc.) and non-rectifier circuits hash exact live levels!
  for (const d of digitalPinDrives) {
    const cat = compCatById.get(d.componentId);
    const isRegulatedClockDisplay =
      hasAcRectifierStage &&
      (cat === 'ic-74hc90' || cat === 'ic-cd4511' || cat === 'ic-cd4026');
    if (isRegulatedClockDisplay) {
      parts.push(`DGT:${d.componentId}:${d.pinId}:${d.netId}`);
    } else {
      parts.push(`DG:${d.componentId}:${d.pinId}:${d.netId}:${Math.round(d.driveVoltageV * 100)}:${Math.round(d.impedanceOhms)}`);
    }
  }
  for (const d of blackboxPinDrives) {
    parts.push(`BX:${d.componentId}:${d.pinId}:${d.netId}:${Math.round(d.driveVoltageV * 100)}:${Math.round(d.impedanceOhms)}`);
  }
  for (const d of extraPinDrives) {
    parts.push(`EX:${d.componentId}:${d.pinId}:${d.netId}:${Math.round(d.driveVoltageV * 100)}:${Math.round(d.impedanceOhms)}`);
  }
  for (const rc of relayContacts) {
    parts.push(`R:${rc.comNet}:${rc.noNet}:${rc.ncNet}:${rc.rComNo}:${rc.rComNc}`);
  }
  return parts.join(';');
}

export interface WorkbenchDynamicCheckInput {
  components: PlacedComponent[];
  simResult?: LiveSimulationResult | null;
}

const DYNAMIC_MCU_PROGRAMS = new Set(['blink', 'pwm-servo', 'custom-code']);

/**
 * Returns `true` ONLY when the workbench circuit is actively evolving over wall-clock time
 * without user input:
 *  - A powered MCU is running a time-varying program (`blink`, `pwm-servo`, `custom-code`) or recent reset pulse
 *  - Any non-ideal component is actively heating or cooling (`|ΔT| > 0.15°C`) or overloaded
 *  - An electrical power short or newly burned component is active
 *
 * Allows `@engine3d` to safely throttle steady-state DC/AC/event-driven IoT circuits to 2 Hz
 * while maintaining 55–60 FPS!
 */
export function isWorkbenchCircuitDynamic(state: WorkbenchDynamicCheckInput): boolean {
  const { components, simResult } = state;
  if (!components || components.length === 0) return false;

  if (simResult) {
    if (
      simResult.activePowerShorts.length > 0 ||
      simResult.newlyBurnedIds.length > 0 ||
      simResult.reactiveState?.activeTransient
    ) {
      return true;
    }
  }

  const simTimeS = simResult?.simTimeS ?? 0;

  for (const comp of components) {
    const tel = simResult?.components[comp.id];
    const burned = Boolean(comp.burnedOut || tel?.burnedOut);

    // 1. Powered MCU running a time-varying firmware program
    if (
      !burned &&
      (comp.catalogId === 'arduino-uno-r3' || comp.catalogId === 'esp32-devkit-v1')
    ) {
      const iot = simResult?.iotTelemetry?.[comp.id];
      const powered = iot
        ? iot.powered
        : comp.iotConfig?.usbPowered !== false && comp.iotConfig?.usbConnected !== false;
      if (powered) {
        const prog = String(comp.iotConfig?.program ?? 'blink');
        if (DYNAMIC_MCU_PROGRAMS.has(prog)) {
          if (prog !== 'custom-code' || iot?.sketchRunning !== false) {
            return true;
          }
        }
        const resetAt = comp.iotConfig?.resetPulseAt;
        if (typeof resetAt === 'number' && Math.abs(simTimeS - resetAt) < 0.6) {
          return true;
        }
      }
    }

    // 1b. Active NE555 timer (only when powered!), sequential logic ICs, or spinning DC motor
    if (!burned && comp.catalogId === 'ic-ne555') {
      if (!tel || tel.currentA > 1e-6 || Math.abs(tel.voltageV) > 0.05) {
        return true;
      }
    }
    if (!burned && isMotorActiveCatalogId(comp.catalogId)) {
      const ms = simResult?.motorStates?.[comp.id];
      if (!ms || Math.abs(ms.rpm) > 1 || (ms.stepperPhaseMask ?? 0) !== 0) return true;
    }

    // 2. Non-ideal component actively changing temperature (|ΔT| > 0.15°C per 100ms) or overloaded
    if (tel) {
      const { isIdeal, defaults } = getCachedCatalogMeta(comp.catalogId);
      const effFid = isIdeal ? 'ideal' : (comp.fidelityOverride ?? simResult?.fidelity ?? 'semi-ideal');
      if (effFid !== 'ideal') {
        const rTh = Math.max(0.5, comp.params15?.thermalResistanceCPerW ?? defaults.thermalResistanceCPerW ?? 120);
        const cTh = Math.max(0.005, comp.params15?.thermalCapacitanceJPerC ?? defaults.thermalCapacitanceJPerC ?? 0.025);
        const ratedP = Math.max(0.005, comp.params15?.ratedPowerW ?? defaults.ratedPowerW ?? 0.25);
        const tSteady = tel.burnedOut
          ? AMBIENT_TEMP_C
          : AMBIENT_TEMP_C + Math.max(0, tel.powerW) * rTh;
        const tau = Math.max(0.04, rTh * cTh);
        const deltaT100ms = Math.abs(tSteady - tel.tempC) * (1 - Math.exp(-0.1 / tau));

        if (deltaT100ms > 0.15) return true;
        if (!tel.burnedOut && tel.powerW > ratedP * 1.05) return true;
      }
    }
  }

  if (hasDynamicActiveBlackBox(components, simResult?.blackboxStates)) {
    return true;
  }

  return false;
}

// ==================== LIVE INTERACTIVE WORKBENCH SIMULATION STEP ====================

export interface LiveWorkbenchSimInput {
  netlist: CompiledNetlistResult;
  components: PlacedComponent[];
  psu: PsuState;
  acSource: AcSourceState;
  multimeter: MultimeterState;
  globalFidelity: FidelityMode;
  prevResult: LiveSimulationResult | null;
  dtSec: number;
  /** Phase 14: Workbench breadboard modules & editable 3D scene objects for real HC-SR04 raycasting */
  modules?: BenchModule[];
  sceneObjects?: PlacedSceneObject[];
  /** Phase 18: Optional synthetic stimulus drives used exclusively by blackboxCharacterizer */
  extraPinDrives?: IotMnaPinDrive[];
  /** When true (e.g., 2D Schematic DC bias display), solve exact DC steady-state operating point (caps open, inductors shorted) */
  dcSteadyState?: boolean;
}

export function createEmptySimulationResult(fidelity: FidelityMode = 'semi-ideal'): LiveSimulationResult {
  return {
    simTimeS: 0,
    converged: true,
    iterations: 0,
    fidelity,
    nodeVoltagesV: {},
    components: {},
    activePowerShorts: [],
    newlyBurnedIds: [],
    transientWaveforms: {},
    reactiveState: { capVoltagesV: {}, indCurrentsA: {}, activeTransient: false },
    iotTelemetry: {},
    sevenSegStates: {},
    rgbLedStates: {},
    motorStates: {},
    icLogicStates: {},
    blackboxStates: {},
    emFieldEmitters: [],
    emCouplingLinks: [],
    psuTelemetry: {
      ch1ActualV: 0,
      ch1ActualA: 0,
      ch1Mode: 'OFF',
      ch2ActualV: 0,
      ch2ActualA: 0,
      ch2Mode: 'OFF',
      shortActive: false,
    },
    acTelemetry: {
      actualVrms: 0,
      actualIrms: 0,
      ocpShort: false,
      active: false,
    },
    dmmTelemetry: {
      value: null,
      unit: 'V',
      formatted: '---',
      overload: false,
      continuityBeep: false,
    },
  };
}

/**
 * Execute one real-time interactive workbench physics step:
 * 1. Builds active PSU + AC sources and checks direct & loaded electrical shorts
 * 2. Solves DC operating point + CC current-limiting collapse
 * 3. Runs fast 2-cycle transient solver when AC source or NE555/reactive circuit is energized
 * 4. Advances thermal ODE & evaluates permanent component burnout -> open-circuit
 * 5. Measures live ROLLS MU118 DMM readout (DCV / ACV / OHM / CONT)
 */
export function stepLiveWorkbenchSimulation(input: LiveWorkbenchSimInput): LiveSimulationResult {
  const {
    netlist,
    components,
    psu,
    acSource,
    multimeter,
    globalFidelity,
    prevResult,
    dtSec,
    modules = [],
    sceneObjects = [],
    extraPinDrives = [],
    dcSteadyState = false,
  } = input;

  const simTimeS = (prevResult?.simTimeS ?? 0) + Math.max(1e-6, dtSec);
  const allNetSet = new Set<string>();

  const netForEndpoint = (ep: { boardId: string; holeId: string } | null | undefined): string | null => {
    if (!ep) return null;
    const hKey = makeHoleKey(ep.boardId, ep.holeId);
    const netId = netlist.holeToNet[hKey];
    if (netId) allNetSet.add(netId);
    return netId ?? null;
  };

  // Resolve active instrument connections + passive GND references (preserve GND net continuity when PSU turns OFF!)
  const psuCh1Pos = psu.power && psu.outputEnabled ? netForEndpoint(psu.posTarget) : null;
  const psuCh1Neg = psu.power && psu.outputEnabled ? netForEndpoint(psu.negTarget) : null;
  const psuCh2Pos = psu.power && psu.outputEnabled ? netForEndpoint(psu.ch2PosTarget) : null;
  const psuCh2Neg = psu.power && psu.outputEnabled ? netForEndpoint(psu.ch2NegTarget) : null;
  const acHotNet = acSource.power && acSource.outputEnabled ? netForEndpoint(acSource.hotTarget) : null;
  const acNeutNet = acSource.power && acSource.outputEnabled ? netForEndpoint(acSource.neutralTarget) : null;
  const psuCh1NegRef = psu.negTarget ? netForEndpoint(psu.negTarget) : null;
  const psuCh2NegRef = psu.ch2NegTarget ? netForEndpoint(psu.ch2NegTarget) : null;
  const acNeutRef = acSource.neutralTarget ? netForEndpoint(acSource.neutralTarget) : null;
  const dmmRedNet = netForEndpoint(multimeter.redTarget);
  const dmmBlackNet = netForEndpoint(multimeter.blackTarget);

  // Register ALL active & passive instrument target nets in allNetSet BEFORE building allNets
  // so empty breadboard holes probed by DMM/PSU/AC NEVER collapse to -1 (GND)!
  for (const instNet of [
    psuCh1Pos,
    psuCh1Neg,
    psuCh2Pos,
    psuCh2Neg,
    acHotNet,
    acNeutNet,
    psuCh1NegRef,
    psuCh2NegRef,
    acNeutRef,
    dmmRedNet,
    dmmBlackNet,
  ]) {
    if (instNet) allNetSet.add(instNet);
  }

  let hasAnyIotComponent = false;
  let hasAnyDigitalLogic = false;
  let hasAnyBlackBox = false;
  const internalComps: InternalComponent[] = new Array(components.length);
  const holeToNet = netlist.holeToNet;

  // Wind-dimming light factor for any lit candle currently blown by a spinning cooling fan
  let candleWindScaleById: Record<string, number> | undefined;
  if (
    sceneObjects.length > 0 &&
    prevResult?.motorStates &&
    components.some((c) => isCoolingFanCatalogId(c.catalogId))
  ) {
    for (let si = 0; si < sceneObjects.length; si++) {
      const sobj = sceneObjects[si];
      if (sobj.shape !== 'light-candle' || sobj.lightEnabled === false) continue;
      const wind = computeCandleWindState(sobj, components, prevResult.motorStates, sceneObjects);
      if (wind.windRatio > 0.05) {
        if (!candleWindScaleById) candleWindScaleById = {};
        candleWindScaleById[sobj.id] = wind.effectiveLightScale;
      }
    }
  }

  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    const cid = c.catalogId;
    if (!hasAnyIotComponent && isIotCatalogId(cid)) hasAnyIotComponent = true;
    const pinNets: Record<string, string> = {};
    const cPins = c.pins;
    for (let pi = 0; pi < cPins.length; pi++) {
      const p = cPins[pi];
      const hKey = makeHoleKey(p.boardId, p.holeId);
      const net = holeToNet[hKey] ?? `FLOAT_${c.id}_${p.pinId}`;
      pinNets[p.pinId] = net;
      allNetSet.add(net);
    }
    const { isIdeal, defaults } = getCachedCatalogMeta(cid);
    const resolvedFidelity: FidelityMode = isIdeal
      ? 'ideal'
      : (c.fidelityOverride ?? globalFidelity ?? 'realistic');
    const isEffectivelyIdeal = isIdeal || resolvedFidelity === 'ideal';
    const prevTel = prevResult?.components[c.id];
    const resolved15 = resolveComponentParams15(cid, defaults, c.params15, c.numericValue);
    const burnedOut = isIdeal ? false : Boolean(c.burnedOut || prevTel?.burnedOut);
    if (!burnedOut) {
      if (!hasAnyDigitalLogic && isDigitalLogicCatalogId(cid)) hasAnyDigitalLogic = true;
      if (!hasAnyBlackBox && isBlackBoxCatalogId(cid)) hasAnyBlackBox = true;
    }

    const isOpticalDevice =
      cid === 'sensor-ldr-gl5528' ||
      cid === 'sensor-photodiode-bpw34' ||
      cid === 'sensor-phototransistor-5mm' ||
      cid === 'energy-solar-cell-5v';
    const opticalLdrLux =
      isOpticalDevice && sceneObjects.length > 0
        ? computeOpticalLdrEffectiveLux(c, modules, sceneObjects, candleWindScaleById)?.effectiveLux
        : undefined;

    internalComps[i] = {
      id: c.id,
      catalogId: cid,
      designator: c.designator,
      isIdeal,
      pins: pinNets,
      params15: resolved15,
      fidelity: resolvedFidelity,
      tempC: isEffectivelyIdeal ? AMBIENT_TEMP_C : (prevTel?.tempC ?? c.temperatureC ?? AMBIENT_TEMP_C),
      burnedOut,
      burnReason: isIdeal ? null : (c.burnReason ?? prevTel?.burnReason ?? null),
      numericValue: c.numericValue,
      iotConfig: c.iotConfig,
      effectiveLightLux: opticalLdrLux,
      prevPtcTripped: Boolean(prevResult?.reactiveState?.ptcTripped?.[c.id]),
      prevRelayEnergized: Boolean(prevResult?.reactiveState?.relayEnergized?.[c.id]),
    };
  }

  // SPICE-style real subcircuit expansion for saved non-MCU PCBs (`bbx-pcb-*` with `internalSubcircuit`)
  // Solves the exact internal resistor/cap/inductor/diode/LED/BJT/MOSFET/OpAmp/555/74HC/CD4511/CD4026/7-Seg circuit!
  interface ExpandedPcbSubcircuitInfo {
    parentComp: PlacedComponent;
    def: BlackBoxDefinition;
    subcircuit: SavedPcbInternalSubcircuit;
    subCompIds: Array<{ subId: string; fpId: string; catalogId: string }>;
    stitchedExternalNets: Record<string, string>;
    hasSlowOscillator: boolean;
  }
  const expandedPcbModules: ExpandedPcbSubcircuitInfo[] = [];
  const expandedPcbParentIds = new Set<string>();
  const subcircuitConnectedNets: string[] = [];
  const extraDigitalComps: PlacedComponent[] = [];
  const wireBaseParamsForPcb = getCachedCatalogMeta('res-family-carbon-025w').defaults;

  for (let i = 0; i < components.length; i++) {
    const parentComp = components[i];
    const parentInternal = internalComps[i];
    if (!parentInternal || parentInternal.burnedOut || !isBlackBoxCatalogId(parentComp.catalogId)) {
      continue;
    }
    const bbxDef = getBlackBoxDefinition(parentComp.catalogId);
    const sub = bbxDef?.pcbModuleSpec?.internalSubcircuit;
    if (!bbxDef || !sub || sub.components.length === 0) continue;

    expandedPcbParentIds.add(parentComp.id);

    // Map each internal PCB net to either its wired external workbench net (if exposed via externalPinToNet)
    // or a namespaced private internal net `PCB::${parentComp.id}::${intNet}`
    const internalToStitched = new Map<string, string>();
    const stitchedExternalNets: Record<string, string> = {};
    let copperBridgeIdx = 0;

    for (const [extPinId, intNetId] of Object.entries(sub.externalPinToNet)) {
      const extNet = parentInternal.pins[extPinId];
      if (!extNet) continue;
      stitchedExternalNets[extPinId] = extNet;
      allNetSet.add(extNet);
      const existing = internalToStitched.get(intNetId);
      if (!existing) {
        internalToStitched.set(intNetId, extNet);
      } else if (existing !== extNet) {
        // Two distinct external pins share the same internal PCB copper net -> real 0.02 Ω copper bridge!
        copperBridgeIdx++;
        internalComps.push({
          id: `__pcb_cu__:${parentComp.id}:${copperBridgeIdx}`,
          catalogId: 'res-wire-conductor',
          designator: `PCB_CU_${copperBridgeIdx}`,
          isIdeal: true,
          pins: { '1': existing, '2': extNet },
          params15: {
            ...wireBaseParamsForPcb,
            nominalValue: 0.02,
            tolerancePercent: 0,
            seriesResistanceRs: 0,
            parallelLeakageR: 1e12,
            parasiticCapF: 0,
            leadInductanceH: 0,
            maxVoltageV: 10000,
            maxCurrentA: 1000,
            ratedPowerW: 10000,
          },
          fidelity: 'ideal',
          tempC: AMBIENT_TEMP_C,
          burnedOut: false,
          burnReason: null,
          numericValue: 0.02,
        });
      }
    }

    const resolveSubNet = (intNetId: string): string => {
      const hit = internalToStitched.get(intNetId);
      if (hit) return hit;
      const scoped = `PCB::${parentComp.id}::${intNetId}`;
      internalToStitched.set(intNetId, scoped);
      allNetSet.add(scoped);
      return scoped;
    };

    // Track degree of each stitched net inside this PCB so real internal copper traces mark as connected
    // while dangling unwired external input pins remain floating!
    const internalNetRefCount = new Map<string, number>();
    const subCompIds: Array<{ subId: string; fpId: string; catalogId: string }> = [];
    let hasSlowOscillator = false;

    for (const subC of sub.components) {
      const subId = `${parentComp.id}::${subC.fpId}`;
      const subCid = subC.catalogId;
      const subDev = getCatalogDevice(subCid);
      const subPinNets: Record<string, string> = {};
      for (const [rawPid, intNet] of Object.entries(subC.pinNets)) {
        let pid = rawPid;
        if (subDev && subDev.pins.length > 0 && !subDev.pins.some((p) => p.id === pid)) {
          const upper = pid.toUpperCase();
          const aliasUpper =
            subCid === 'ic-cd4511' && upper === 'BI'
              ? 'BL'
              : upper === 'VDD'
                ? 'VCC'
                : upper === 'VSS'
                  ? 'GND'
                  : upper;
          const byIdCi = subDev.pins.find((p) => p.id.toUpperCase() === aliasUpper);
          const byNameCi =
            byIdCi ?? subDev.pins.find((p) => p.name.trim().toUpperCase() === aliasUpper);
          if (byNameCi) {
            pid = byNameCi.id;
          }
        }
        const stitched = resolveSubNet(intNet);
        subPinNets[pid] = stitched;
        allNetSet.add(stitched);
        internalNetRefCount.set(stitched, (internalNetRefCount.get(stitched) ?? 0) + 1);
      }

      const { isIdeal: subIdeal, defaults: subDefaults } = getCachedCatalogMeta(subCid);
      const subFidelity: FidelityMode = subIdeal
        ? 'ideal'
        : (parentComp.fidelityOverride ?? globalFidelity ?? 'realistic');
      const subParams15 = resolveComponentParams15(
        subCid,
        subDefaults,
        subC.params15 ? ({ ...subDefaults, ...subC.params15 } as ComponentParameters15) : undefined,
        subC.numericValue
      );

      internalComps.push({
        id: subId,
        catalogId: subCid,
        designator: `${parentComp.designator}.${subC.designator}`,
        isIdeal: subIdeal,
        pins: subPinNets,
        params15: subParams15,
        fidelity: subFidelity,
        tempC: AMBIENT_TEMP_C,
        burnedOut: false,
        burnReason: null,
        numericValue: subC.numericValue,
        prevPtcTripped: Boolean(prevResult?.reactiveState?.ptcTripped?.[subId]),
        prevRelayEnergized: Boolean(prevResult?.reactiveState?.relayEnergized?.[subId]),
      });

      subCompIds.push({ subId, fpId: subC.fpId, catalogId: subCid });
      if (subCid === 'ic-ne555') hasSlowOscillator = true;

      if (isDigitalLogicCatalogId(subCid)) {
        hasAnyDigitalLogic = true;
        extraDigitalComps.push({
          id: subId,
          catalogId: subCid,
          designator: `${parentComp.designator}.${subC.designator}`,
          value: subC.value,
          numericValue: subC.numericValue,
          rotationDeg: 0,
          pins: [],
          params15: subParams15,
        });
      }
    }

    for (const [netId, count] of internalNetRefCount.entries()) {
      if (count >= 2) {
        subcircuitConnectedNets.push(netId);
      }
    }

    expandedPcbModules.push({
      parentComp,
      def: bbxDef,
      subcircuit: sub,
      subCompIds,
      stitchedExternalNets,
      hasSlowOscillator,
    });
  }

  // Stamp real physical wire resistance R = rho * L / A for customized wires directly into MNA!
  if (netlist.resistiveWires && netlist.resistiveWires.length > 0) {
    const wireBaseParams = getCachedCatalogMeta('res-family-carbon-025w').defaults;
    for (let wi = 0; wi < netlist.resistiveWires.length; wi++) {
      const rw = netlist.resistiveWires[wi];
      if (!rw.startNetId || !rw.endNetId || rw.startNetId === rw.endNetId) continue;
      const rSafe = Math.max(1e-4, rw.resistanceOhms);
      allNetSet.add(rw.startNetId);
      allNetSet.add(rw.endNetId);
      internalComps.push({
        id: `__wire_res__:${rw.wireId}`,
        catalogId: 'res-wire-conductor',
        designator: `W_${wi + 1}`,
        isIdeal: true,
        pins: { '1': rw.startNetId, '2': rw.endNetId },
        params15: {
          ...wireBaseParams,
          nominalValue: rSafe,
          tolerancePercent: 0,
          seriesResistanceRs: 0,
          parallelLeakageR: 1e12,
          parasiticCapF: 0,
          leadInductanceH: 0,
          maxVoltageV: 10000,
          maxCurrentA: 1000,
          ratedPowerW: 10000,
        },
        fidelity: 'ideal',
        tempC: AMBIENT_TEMP_C,
        burnedOut: false,
        burnReason: null,
        numericValue: rSafe,
      });
    }
  }

  const compPinNets: Record<string, Record<string, string>> = {};
  const compPinNetsMap = new Map<string, Record<string, string>>();
  if (hasAnyIotComponent || hasAnyDigitalLogic || hasAnyBlackBox) {
    for (let i = 0; i < internalComps.length; i++) {
      const ic = internalComps[i];
      if (hasAnyIotComponent) compPinNets[ic.id] = ic.pins;
      if (hasAnyDigitalLogic || hasAnyBlackBox) compPinNetsMap.set(ic.id, ic.pins);
    }
  }

  // Phase 14: 6F22 9V Alkaline Battery cells act as live DC voltage sources + fallback ground!
  const batteryComps: InternalComponent[] = [];
  const batterySourceNets: string[] = [];
  let batteryPreferredGround: string | null = null;
  for (let i = 0; i < internalComps.length; i++) {
    const bat = internalComps[i];
    if (
      bat.burnedOut ||
      (bat.catalogId !== 'battery-9v-6f22' &&
        bat.catalogId !== 'battery-box-dc' &&
        bat.catalogId !== 'energy-solar-cell-5v')
    ) {
      continue;
    }
    batteryComps.push(bat);
    const pNet = bat.pins['+'];
    const nNet = bat.pins['-'];
    if (pNet && nNet && !pNet.startsWith('FLOAT_') && !nNet.startsWith('FLOAT_') && pNet !== nNet) {
      batterySourceNets.push(pNet, nNet);
      if (!batteryPreferredGround) batteryPreferredGround = nNet;
    }
  }

  const externalSourceNets = new Set<string>(
    [psuCh1Pos, psuCh1Neg, psuCh2Pos, psuCh2Neg, acHotNet, acNeutNet, ...batterySourceNets].filter(
      (n): n is string => Boolean(n)
    )
  );

  const burnedComponentIds = new Set<string>();
  for (let i = 0; i < internalComps.length; i++) {
    if (internalComps[i].burnedOut) burnedComponentIds.add(internalComps[i].id);
  }

  // Phase 5/7/43 Pass 1: Evaluate Embedded & IoT modules ONLY when at least one IoT module exists on the bench!
  const sonarRaycastCache = hasAnyIotComponent ? new Map<string, number | null>() : undefined;
  let iotEval = hasAnyIotComponent
    ? evaluateWorkbenchIotModules({
        components,
        compPinNets,
        nodeVoltagesV: prevResult?.nodeVoltagesV ?? {},
        simTimeS,
        dtSec,
        prevTelemetry: prevResult?.iotTelemetry,
        netMembers: netlist.netMembers,
        externalSourceNets,
        advanceSketchClock: false,
        burnedComponentIds,
        modules,
        sceneObjects,
        sonarRaycastCache,
      })
    : {
        pinDrives: [] as IotMnaPinDrive[],
        relayContacts: [] as IotMnaRelayContact[],
        telemetry: {},
        netPwmInfo: {},
        preferredGroundNet: null as string | null,
        burnouts: {} as Record<string, BurnReason>,
      };
  const accumulatedIotBurnouts: Record<string, BurnReason> = hasAnyIotComponent ? { ...iotEval.burnouts } : {};
  if (hasAnyIotComponent) {
    for (const bid in iotEval.burnouts) burnedComponentIds.add(bid);
  }
  const hasIotModules = hasAnyIotComponent && Object.keys(iotEval.telemetry).length > 0;

  // Phase 16: Detect AC rectifier stage (full-wave 4-diode bridge or half-wave) + filter-cap brown-out physics!
  const acRectInfo = detectAcRectifierStage(acHotNet, acNeutNet, acSource, internalComps);
  if (acRectInfo) {
    allNetSet.add(acRectInfo.rectPosNet);
    allNetSet.add(acRectInfo.rectGndNet);
    for (const ic of internalComps) {
      if (
        !ic.burnedOut &&
        (ic.catalogId === 'reg-lm7805' || ic.catalogId === 'reg-lm7812') &&
        ic.pins['IN'] === acRectInfo.rectPosNet &&
        ic.pins['GND'] === acRectInfo.rectGndNet
      ) {
        const minValley = ic.catalogId === 'reg-lm7812' ? 13.8 : 6.8;
        // Requires >= 100 µF filter capacitor AND valley voltage >= V_nom + 1.8 V to avoid 120 Hz dropout brown-out!
        if (acRectInfo.cFilterF < 100e-6 || acRectInfo.vValley < minValley) {
          ic.acBrownout = true;
        }
      }
    }
  }

  // Determine ground reference net cleanly (prefers active PSU/bridge/AC/Battery/MCU GND, then passive PSU/AC GND ref so discharge never flips ground!)
  const groundNet =
    psuCh1Neg ??
    (acRectInfo?.isBridge ? acRectInfo.rectGndNet : null) ??
    acNeutNet ??
    psuCh2Neg ??
    batteryPreferredGround ??
    iotEval.preferredGroundNet ??
    psuCh1NegRef ??
    acNeutRef ??
    psuCh2NegRef ??
    Array.from(allNetSet)[0] ??
    'GND';
  allNetSet.add(groundNet);

  const dcSources: InternalVoltageSource[] = [];
  const activePowerShorts: PowerShortAlert[] = [];

  // Inject equivalent steady rectified DC source for DC operating point (transient solver uses real AC + diodes + cap!)
  if (
    acRectInfo &&
    acRectInfo.vAvgDc > 0.1 &&
    (!psuCh1Pos || (psuCh1Pos !== acRectInfo.rectPosNet && psuCh1Neg !== acRectInfo.rectPosNet))
  ) {
    dcSources.push({
      id: 'ac-rect-dc',
      posNet: acRectInfo.rectPosNet,
      negNet: acRectInfo.rectGndNet,
      voltageV: acRectInfo.vAvgDc,
      seriesR: acRectInfo.cFilterF >= 100e-6 ? 1.2 : 12.0,
    });
  }

  // ---- 6F22 9V BATTERIES, ADJUSTABLE V DC & LIVE PHOTOVOLTAIC SOLAR CELLS ----
  for (const bat of batteryComps) {
    const pNet = bat.pins['+'];
    const nNet = bat.pins['-'];
    if (pNet && nNet && !pNet.startsWith('FLOAT_') && !nNet.startsWith('FLOAT_') && pNet !== nNet) {
      if (bat.catalogId === 'energy-solar-cell-5v') {
        const pv = computeSolarCellOutput(bat.params15, bat.effectiveLightLux);
        if (pv.vocV > 0.01) {
          dcSources.push({
            id: `pv:${bat.id}`,
            posNet: pNet,
            negNet: nNet,
            voltageV: pv.vocV,
            seriesR: pv.seriesR,
            currentLimitA: Math.max(0.0005, pv.iscA),
          });
        }
      } else {
        const defaultV = bat.catalogId === 'battery-box-dc' ? 10.0 : 9.0;
        const defaultRs = bat.catalogId === 'battery-box-dc' ? 0.25 : 1.5;
        dcSources.push({
          id: `bat:${bat.id}`,
          posNet: pNet,
          negNet: nNet,
          voltageV: bat.params15.nominalValue ?? defaultV,
          seriesR: Math.max(0.1, bat.params15.seriesResistanceRs || defaultRs),
        });
      }
    }
  }

  // ---- DC PSU CH1 ----
  let ch1DirectShort = false;
  if (psu.power && psu.outputEnabled) {
    if (psuCh1Pos && psuCh1Neg) {
      if (psuCh1Pos === psuCh1Neg) {
        if (psu.ch1V > 0.01) ch1DirectShort = true;
      } else {
        dcSources.push({
          id: 'psu-ch1',
          posNet: psuCh1Pos,
          negNet: psuCh1Neg,
          voltageV: psu.ch1V,
          seriesR: 0.02,
          currentLimitA: psu.ch1ILim,
        });
      }
    }
  }

  // ---- DC PSU CH2 ----
  let ch2DirectShort = false;
  if (psu.power && psu.outputEnabled && psuCh2Pos && psuCh2Neg) {
    if (psuCh2Pos === psuCh2Neg) {
      if (psu.ch2V > 0.01) ch2DirectShort = true;
    } else {
      dcSources.push({
        id: 'psu-ch2',
        posNet: psuCh2Pos,
        negNet: psuCh2Neg,
        voltageV: psu.ch2V,
        seriesR: 0.02,
        currentLimitA: psu.ch2ILim,
      });
    }
  }

  // ---- ACTIVE AC GENERATOR DC EQUIVALENT (0 V / 0.05 Ω in DC operating point so DC+AC series circuits conduct DC!) ----
  if (acSource.power && acSource.outputEnabled && acHotNet && acNeutNet && acHotNet !== acNeutNet) {
    dcSources.push({
      id: 'ac-dc-zero',
      posNet: acHotNet,
      negNet: acNeutNet,
      voltageV: 0,
      seriesR: 0.05,
    });
  }

  // ---- REAL SERIES DMM AMMETER SHUNT (0 V / 0.1 Ω stamped directly into main MNA & PSU CC/SHORT loop!) ----
  const dmmDcaShuntActive = Boolean(
    multimeter.power &&
      multimeter.mode === 'DCA' &&
      dmmRedNet &&
      dmmBlackNet &&
      dmmRedNet !== dmmBlackNet
  );
  if (dmmDcaShuntActive && dmmRedNet && dmmBlackNet) {
    dcSources.push({
      id: 'dmm-dca-shunt',
      posNet: dmmRedNet,
      negNet: dmmBlackNet,
      voltageV: 0,
      seriesR: 0.1,
    });
  }

  const allNets = Array.from(allNetSet);
  // Build electrical connectivity set using cached WeakMap per immutable CompiledNetlistResult!
  const baseConnected = getBaseConnectedNets(netlist);
  let connectedNetSet: Set<string> = baseConnected;
  if (externalSourceNets.size > 0 || subcircuitConnectedNets.length > 0) {
    let needsUnion = false;
    for (const en of externalSourceNets) {
      if (!baseConnected.has(en)) {
        needsUnion = true;
        break;
      }
    }
    if (!needsUnion) {
      for (const sn of subcircuitConnectedNets) {
        if (!baseConnected.has(sn)) {
          needsUnion = true;
          break;
        }
      }
    }
    if (needsUnion) {
      const merged = new Set<string>(baseConnected);
      for (const en of externalSourceNets) merged.add(en);
      for (const sn of subcircuitConnectedNets) merged.add(sn);
      connectedNetSet = merged;
    }
  }

  const dcHistory: ReactiveHistory = {
    capPrevV: new Map(),
    indPrevI: new Map(),
    timer555High: new Map(),
  };

  // Phase 14/15/49: Live NE555 astable phase toggling + native monostable/bistable/Schmitt support!
  let slowestNe555PeriodS: number | null = null;
  const validNe555Ids = new Set<string>();
  const isNetWired = (net: string | undefined): boolean =>
    Boolean(net && !net.startsWith('FLOAT_') && connectedNetSet.has(net));
  for (const ic of internalComps) {
    if (!ic.burnedOut && ic.catalogId === 'ic-ne555') {
      const timing = computeNe555AstableTiming(ic, internalComps, connectedNetSet);
      if (timing) {
        validNe555Ids.add(ic.id);
        ic.ne555IsAstable = true;
        ic.ne555Halted = false;
        if (slowestNe555PeriodS === null || timing.periodS > slowestNe555PeriodS) {
          slowestNe555PeriodS = timing.periodS;
        }
        const phase = ((simTimeS % timing.periodS) + timing.periodS) % timing.periodS;
        dcHistory.timer555High.set(ic.id, phase < timing.periodS * timing.duty);
      } else {
        // Non-astable (monostable / bistable / Schmitt trigger) or broken astable 555:
        // Halt when supply (VCC/GND) or RESET is unwired/shorted, OR when THR === TRG is tied into
        // a broken astable DISCH feedback loop (R_B present between DISCH and THR/TRG, missing R_A or C).
        ic.ne555IsAstable = false;
        const nGnd = ic.pins['1'];
        const nTrg = ic.pins['2'];
        const nRst = ic.pins['4'];
        const nThr = ic.pins['6'];
        const nDis = ic.pins['7'];
        const nVcc = ic.pins['8'];
        const supplyAndResetValid =
          isNetWired(nGnd) &&
          isNetWired(nVcc) &&
          nVcc !== nGnd &&
          isNetWired(nRst) &&
          nRst !== nGnd;
        let isBrokenAstableLoop = false;
        if (supplyAndResetValid && isNetWired(nThr) && nThr === nTrg && isNetWired(nDis)) {
          if (nDis === nThr) {
            isBrokenAstableLoop = true;
          } else {
            for (const other of internalComps) {
              if (other.burnedOut) continue;
              if (other.catalogId.startsWith('res-')) {
                const p1 = other.pins['1'];
                const p2 = other.pins['2'];
                if ((p1 === nDis && p2 === nThr) || (p2 === nDis && p1 === nThr)) {
                  isBrokenAstableLoop = true;
                  break;
                }
              } else if (other.catalogId.startsWith('pot-')) {
                const pSet = [other.pins['1'], other.pins['W'], other.pins['3']];
                if (pSet.includes(nDis) && pSet.includes(nThr)) {
                  isBrokenAstableLoop = true;
                  break;
                }
              }
            }
          }
        }
        ic.ne555Halted = !supplyAndResetValid || isBrokenAstableLoop;
        const prevLatch = prevResult?.reactiveState?.timer555High?.[ic.id];
        dcHistory.timer555High.set(ic.id, !ic.ne555Halted ? (prevLatch ?? false) : false);
      }
    }
  }

  const makeIotSources = (drives: IotMnaPinDrive[]): InternalVoltageSource[] =>
    drives.map((d) => ({
      id: `iot:${d.componentId}:${d.pinId}`,
      posNet: d.netId,
      negNet: groundNet,
      voltageV: d.driveVoltageV,
      seriesR: Math.max(0.02, d.impedanceOhms),
    }));

  // Phase 25/49: Real-Time Live DC RC/RL Transient Integration (L-stable 2nd-order BDF2 + O(1) Steady-State Fast Path)
  const reactiveComps = internalComps.filter(
    (c) => !c.burnedOut && (c.catalogId.startsWith('cap-') || c.catalogId.startsWith('ind-'))
  );
  const prevCapV = new Map<string, number>();
  const prevIndI = new Map<string, number>();
  const prevCapV2 = new Map<string, number>();
  const prevIndI2 = new Map<string, number>();
  const prevStepDtS = prevResult?.reactiveState?.prevStepDtS;
  for (const rc of reactiveComps) {
    if (rc.catalogId.startsWith('cap-')) {
      prevCapV.set(rc.id, prevResult?.reactiveState?.capVoltagesV[rc.id] ?? 0);
      const v2 = prevResult?.reactiveState?.capVoltagesPrev2V?.[rc.id];
      if (v2 !== undefined && Number.isFinite(v2)) prevCapV2.set(rc.id, v2);
    } else {
      prevIndI.set(rc.id, prevResult?.reactiveState?.indCurrentsA[rc.id] ?? 0);
      const i2 = prevResult?.reactiveState?.indCurrentsPrev2A?.[rc.id];
      if (i2 !== undefined && Number.isFinite(i2)) prevIndI2.set(rc.id, i2);
    }
  }

  // Phase 52: Seed SCR/TRIAC latch states from previous simulation result
  dcHistory.thyristorLatched = new Map<string, -1 | 0 | 1>();
  if (prevResult?.reactiveState?.thyristorLatched) {
    for (const [id, dir] of Object.entries(prevResult.reactiveState.thyristorLatched)) {
      dcHistory.thyristorLatched.set(id, dir);
    }
  }

  let liveReactiveActive = false;
  let lastSubstepDtS: number | null = null;
  let preFinalSubstepHistory: ReactiveHistory | null = null;
  let postSolveHistory: ReactiveHistory = {
    capPrevV: new Map(prevCapV),
    indPrevI: new Map(prevIndI),
    capPrevV2: new Map(prevCapV2),
    indPrevI2: new Map(prevIndI2),
    prevDtS: prevStepDtS,
    timer555High: new Map(dcHistory.timer555High),
    lockTimer555Latch: true,
    thyristorLatched: new Map(dcHistory.thyristorLatched),
  };

  const makeThrowawaySteadyHistory = (): ReactiveHistory => ({
    capPrevV: new Map(),
    indPrevI: new Map(),
    capPrevV2: new Map(),
    indPrevI2: new Map(),
    timer555High: new Map(dcHistory.timer555High),
    lockTimer555Latch: true,
    thyristorLatched: new Map(dcHistory.thyristorLatched),
  });

  const isReactiveAtSteadyState = (steadyFrame: MnaSolveFrameOutput): boolean => {
    for (const rc of reactiveComps) {
      if (rc.catalogId.startsWith('cap-')) {
        const vPrev = prevCapV.get(rc.id) ?? 0;
        const vDc = (steadyFrame.nodeVoltagesV[rc.pins['1']] ?? 0) - (steadyFrame.nodeVoltagesV[rc.pins['2']] ?? 0);
        if (Math.abs(vDc - vPrev) > 1e-4) return false;
      } else {
        const iPrev = prevIndI.get(rc.id) ?? 0;
        const iDc = steadyFrame.componentMetrics[rc.id]?.currentA ?? 0;
        if (Math.abs(iDc - iPrev) > 1e-5) return false;
      }
    }
    return true;
  };

  const baseSources = [...dcSources, ...makeIotSources(iotEval.pinDrives), ...makeIotSources(extraPinDrives)];

  // 1. Solve cached DC steady-state frame (O(1) lookup at steady state!)
  const steadyHist = makeThrowawaySteadyHistory();
  let steadyFrame = solveDcPointCached(
    allNets,
    groundNet,
    internalComps,
    baseSources,
    steadyHist,
    50,
    iotEval.relayContacts,
    prevResult?.nodeVoltagesV
  );

  // Enforce real DC PSU CC (Current Limit) voltage collapse on DC steady-state check
  let reSolveCC = false;
  for (const src of dcSources) {
    const iOut = steadyFrame.sourceCurrentsA[src.id] ?? 0;
    if (src.currentLimitA !== undefined && iOut > src.currentLimitA + 1e-4) {
      src.inCurrentLimit = true;
      reSolveCC = true;
    }
  }
  if (reSolveCC) {
    steadyFrame = solveSingleMnaPoint(
      allNets,
      groundNet,
      internalComps,
      [...dcSources, ...makeIotSources(iotEval.pinDrives), ...makeIotSources(extraPinDrives)],
      null,
      steadyHist,
      50,
      iotEval.relayContacts
    );
  }
  // Propagate solved non-astable NE555 & SCR/TRIAC latch states from steady-state DC solve
  for (const ic of internalComps) {
    if (!ic.burnedOut && ic.catalogId === 'ic-ne555' && !ic.ne555IsAstable) {
      const hVal = steadyHist.timer555High.get(ic.id);
      if (hVal !== undefined) {
        dcHistory.timer555High.set(ic.id, hVal);
        postSolveHistory.timer555High.set(ic.id, hVal);
      }
    }
    if (!ic.burnedOut && (ic.catalogId === 'scr-bt151' || ic.catalogId === 'triac-bta16')) {
      const tVal = steadyHist.thyristorLatched?.get(ic.id);
      if (tVal !== undefined) {
        dcHistory.thyristorLatched?.set(ic.id, tVal);
        postSolveHistory.thyristorLatched?.set(ic.id, tVal);
      }
    }
  }

  let dcFrame: MnaSolveFrameOutput = steadyFrame;

  if (!dcSteadyState && dtSec > 0 && reactiveComps.length > 0 && !isReactiveAtSteadyState(steadyFrame)) {
    // Active DC RC / RL charging or discharging: adaptive 2nd-order Trapezoidal Rule with t=0+ BE init!
    const safeDt = Math.max(1e-6, Math.min(dtSec, 2.0));

    // Estimate smallest active RC / RL time constant so sub-step size stays << tau
    let rMin = Infinity;
    let rMax = 0;
    for (const c of internalComps) {
      if (c.burnedOut || !c.catalogId.startsWith('res-')) continue;
      const r = Math.max(0.5, c.numericValue ?? c.params15.nominalValue ?? 1000);
      if (r < rMin) rMin = r;
      if (r > rMax) rMax = r;
    }
    if (!Number.isFinite(rMin)) rMin = 1000;
    if (rMax <= 0) rMax = 1000;
    let tauMin = Infinity;
    for (const rc of reactiveComps) {
      const val = Math.max(0, rc.numericValue ?? rc.params15.nominalValue ?? 0);
      if (rc.catalogId.startsWith('cap-') && val > 1e-11) {
        const tau = val * rMin;
        if (tau > 1e-7 && tau < tauMin) tauMin = tau;
      } else if (rc.catalogId.startsWith('ind-') && val > 1e-9) {
        const tau = val / Math.max(1, rMax + (rc.params15.seriesResistanceRs || 0));
        if (tau > 1e-7 && tau < tauMin) tauMin = tau;
      }
    }
    const desiredSubs =
      Number.isFinite(tauMin) && tauMin > 0
        ? Math.ceil((safeDt / tauMin) * 16)
        : 8;
    const numSubsteps =
      allNets.length > 50
        ? Math.min(4, Math.max(2, desiredSubs))
        : Math.min(24, Math.max(8, desiredSubs));
    const subMaxIter = allNets.length > 50 ? 22 : 35;

    const stepHist: ReactiveHistory = {
      capPrevV: new Map(prevCapV),
      indPrevI: new Map(prevIndI),
      capPrevV2: new Map(prevCapV2),
      indPrevI2: new Map(prevIndI2),
      prevDtS: prevStepDtS,
      timer555High: new Map(dcHistory.timer555High),
      lockTimer555Latch: true,
      thyristorLatched: new Map(dcHistory.thyristorLatched),
    };
    let prevX: Float64Array | Record<string, number> | undefined = prevResult?.nodeVoltagesV;
    let subFrame = steadyFrame;
    const finalClampedSourceIds = new Set<string>();

    const subPlan = buildMnaTopologyPlan(allNets, groundNet, internalComps, baseSources, iotEval.relayContacts);
    const subSources = baseSources.map((s) => ({ ...s, inCurrentLimit: false }));
    const dtSub = safeDt / numSubsteps;

    // On cold startup (no prior BDF2 history yet), advance the first substep using 4 mini-BE steps of dtSub/4
    // so step 1 achieves O(dtSub^2) accuracy with 100% L-stability and zero ringing on stiff decoupling caps!
    const hasColdStart =
      !stepHist.prevDtS ||
      reactiveComps.some((rc) =>
        rc.catalogId.startsWith('cap-') ? !stepHist.capPrevV2!.has(rc.id) : !stepHist.indPrevI2!.has(rc.id)
      );

    for (let sub = 0; sub < numSubsteps; sub++) {
      const snapCapV = new Map(stepHist.capPrevV);
      const snapIndI = new Map(stepHist.indPrevI);
      const snapCapV2 = new Map(stepHist.capPrevV2);
      const snapIndI2 = new Map(stepHist.indPrevI2);
      const snapPrevDt = stepHist.prevDtS;
      for (let si = 0; si < subSources.length; si++) subSources[si].inCurrentLimit = false;
      const isLastSub = sub === numSubsteps - 1;

      if (sub === 0 && hasColdStart) {
        const miniN = 4;
        const dtMini = dtSub / miniN;
        stepHist.useBackwardEuler = true;
        for (let m = 0; m < miniN; m++) {
          const isLastMini = m === miniN - 1;
          for (let si = 0; si < subSources.length; si++) subSources[si].inCurrentLimit = false;
          const mSnapCapV = new Map(stepHist.capPrevV);
          const mSnapIndI = new Map(stepHist.indPrevI);
          subFrame = solveSingleMnaPoint(
            allNets,
            groundNet,
            internalComps,
            subSources,
            dtMini,
            stepHist,
            subMaxIter,
            iotEval.relayContacts,
            prevX,
            subPlan,
            { skipMetrics: !(isLastSub && isLastMini), skipNodeObj: !(isLastSub && isLastMini) }
          );
          let mClamp = false;
          for (let si = 0; si < subSources.length; si++) {
            const s = subSources[si];
            const iOut = subFrame.sourceCurrentsA[s.id] ?? 0;
            if (s.currentLimitA !== undefined && iOut > s.currentLimitA + 1e-4) {
              s.inCurrentLimit = true;
              mClamp = true;
            }
          }
          if (mClamp) {
            stepHist.capPrevV = new Map(mSnapCapV);
            stepHist.indPrevI = new Map(mSnapIndI);
            subFrame = solveSingleMnaPoint(
              allNets,
              groundNet,
              internalComps,
              subSources,
              dtMini,
              stepHist,
              subMaxIter,
              iotEval.relayContacts,
              subFrame.rawX,
              subPlan,
              { skipMetrics: !(isLastSub && isLastMini), skipNodeObj: !(isLastSub && isLastMini) }
            );
          }
          prevX = subFrame.rawX;
        }
        // Anchor BDF2 pair (y^{n-2} = y(0), y^{n-1} = y(dtSub), prevDtS = dtSub) for uniform r=1 BDF2 on sub >= 1!
        stepHist.capPrevV2 = new Map(snapCapV);
        stepHist.indPrevI2 = new Map(snapIndI);
        stepHist.prevDtS = dtSub;
        stepHist.useBackwardEuler = false;
      } else {
        subFrame = solveSingleMnaPoint(
          allNets,
          groundNet,
          internalComps,
          subSources,
          dtSub,
          stepHist,
          subMaxIter,
          iotEval.relayContacts,
          prevX,
          subPlan,
          { skipMetrics: !isLastSub, skipNodeObj: !isLastSub }
        );

        let subClamp = false;
        for (let si = 0; si < subSources.length; si++) {
          const s = subSources[si];
          const iOut = subFrame.sourceCurrentsA[s.id] ?? 0;
          if (s.currentLimitA !== undefined && iOut > s.currentLimitA + 1e-4) {
            s.inCurrentLimit = true;
            subClamp = true;
          }
        }
        if (subClamp) {
          stepHist.capPrevV = new Map(snapCapV);
          stepHist.indPrevI = new Map(snapIndI);
          stepHist.capPrevV2 = new Map(snapCapV2);
          stepHist.indPrevI2 = new Map(snapIndI2);
          stepHist.prevDtS = snapPrevDt;
          stepHist.useBackwardEuler = true;
          subFrame = solveSingleMnaPoint(
            allNets,
            groundNet,
            internalComps,
            subSources,
            dtSub,
            stepHist,
            subMaxIter,
            iotEval.relayContacts,
            subFrame.rawX,
            subPlan,
            { skipMetrics: !isLastSub, skipNodeObj: !isLastSub }
          );
          stepHist.useBackwardEuler = false;
        }
        prevX = subFrame.rawX;
      }

      if (isLastSub) {
        for (let si = 0; si < subSources.length; si++) {
          if (subSources[si].inCurrentLimit) finalClampedSourceIds.add(subSources[si].id);
        }
        preFinalSubstepHistory = {
          capPrevV: snapCapV,
          indPrevI: snapIndI,
          capPrevV2: snapCapV2,
          indPrevI2: snapIndI2,
          prevDtS: snapPrevDt,
          timer555High: new Map(stepHist.timer555High),
          lockTimer555Latch: true,
          thyristorLatched: stepHist.thyristorLatched ? new Map(stepHist.thyristorLatched) : new Map(dcHistory.thyristorLatched),
        };
      }
    }

    for (const src of dcSources) {
      src.inCurrentLimit = finalClampedSourceIds.has(src.id);
    }

    dcFrame = subFrame;
    postSolveHistory = stepHist;
    lastSubstepDtS = dtSub;

    let maxDeltaV = 0;
    let maxDeltaI = 0;
    for (const rc of reactiveComps) {
      if (rc.catalogId.startsWith('cap-')) {
        const d = Math.abs((postSolveHistory.capPrevV.get(rc.id) ?? 0) - (prevCapV.get(rc.id) ?? 0));
        if (d > maxDeltaV) maxDeltaV = d;
      } else {
        const d = Math.abs((postSolveHistory.indPrevI.get(rc.id) ?? 0) - (prevIndI.get(rc.id) ?? 0));
        if (d > maxDeltaI) maxDeltaI = d;
      }
    }
    liveReactiveActive = maxDeltaV > 1e-4 || maxDeltaI > 1e-5;
  } else if (reactiveComps.length > 0) {
    // O(1) Steady-State Fast Path: lock exact steady-state reactive values
    for (const rc of reactiveComps) {
      if (rc.catalogId.startsWith('cap-')) {
        const vDc = (steadyFrame.nodeVoltagesV[rc.pins['1']] ?? 0) - (steadyFrame.nodeVoltagesV[rc.pins['2']] ?? 0);
        postSolveHistory.capPrevV.set(rc.id, vDc);
        postSolveHistory.capPrevV2?.set(rc.id, vDc);
      } else {
        const iDc = steadyFrame.componentMetrics[rc.id]?.currentA ?? 0;
        postSolveHistory.indPrevI.set(rc.id, iDc);
        postSolveHistory.indPrevI2?.set(rc.id, iDc);
      }
    }
    liveReactiveActive = false;
  }

  /** Helper for downstream IoT / Digital / BlackBox settling passes: preserves live reactive & thyristor latch states */
  const solveSettlingPass = (
    passSources: InternalVoltageSource[],
    maxIter: number,
    warmStart?: Float64Array | Record<string, number>
  ): MnaSolveFrameOutput => {
    if (lastSubstepDtS !== null && preFinalSubstepHistory !== null) {
      const reHist: ReactiveHistory = {
        capPrevV: new Map(preFinalSubstepHistory.capPrevV),
        indPrevI: new Map(preFinalSubstepHistory.indPrevI),
        capPrevV2: preFinalSubstepHistory.capPrevV2 ? new Map(preFinalSubstepHistory.capPrevV2) : undefined,
        indPrevI2: preFinalSubstepHistory.indPrevI2 ? new Map(preFinalSubstepHistory.indPrevI2) : undefined,
        prevDtS: preFinalSubstepHistory.prevDtS,
        timer555High: new Map(preFinalSubstepHistory.timer555High),
        lockTimer555Latch: true,
        thyristorLatched: preFinalSubstepHistory.thyristorLatched
          ? new Map(preFinalSubstepHistory.thyristorLatched)
          : new Map(postSolveHistory.thyristorLatched),
      };
      const f = solveSingleMnaPoint(
        allNets,
        groundNet,
        internalComps,
        passSources,
        lastSubstepDtS,
        reHist,
        maxIter,
        iotEval.relayContacts,
        warmStart
      );
      postSolveHistory = reHist;
      return f;
    }
    const settleHist = makeThrowawaySteadyHistory();
    if (postSolveHistory.thyristorLatched) {
      settleHist.thyristorLatched = new Map(postSolveHistory.thyristorLatched);
    }
    const f = solveDcPointCached(
      allNets,
      groundNet,
      internalComps,
      passSources,
      settleHist,
      maxIter,
      iotEval.relayContacts,
      warmStart
    );
    if (settleHist.thyristorLatched) {
      if (!postSolveHistory.thyristorLatched) postSolveHistory.thyristorLatched = new Map();
      for (const [id, dir] of settleHist.thyristorLatched.entries()) {
        postSolveHistory.thyristorLatched.set(id, dir);
      }
    }
    return f;
  };

  // Phase 5/7 Pass 2: Settle cascaded MCU -> Sensor -> MCU -> Relay/Buzzer/OLED chains on frame 1!
  // Advance Arduino C++ sketch virtual clock EXACTLY ONCE on pass === 0 with freshly solved MNA voltages.
  if (hasIotModules) {
    for (let pass = 0; pass < 2; pass++) {
      iotEval = evaluateWorkbenchIotModules({
        components,
        compPinNets,
        nodeVoltagesV: dcFrame.nodeVoltagesV,
        simTimeS,
        dtSec,
        prevTelemetry: prevResult?.iotTelemetry,
        netMembers: netlist.netMembers,
        externalSourceNets,
        advanceSketchClock: pass === 0,
        burnedComponentIds,
        modules,
        sceneObjects,
        sonarRaycastCache,
      });
      for (const [bid, reason] of Object.entries(iotEval.burnouts)) {
        accumulatedIotBurnouts[bid] = reason;
        burnedComponentIds.add(bid);
      }
      dcFrame = solveSettlingPass(
        [...dcSources, ...makeIotSources(iotEval.pinDrives), ...makeIotSources(extraPinDrives)],
        35,
        dcFrame.rawX
      );
    }
    iotEval = evaluateWorkbenchIotModules({
      components,
      compPinNets,
      nodeVoltagesV: dcFrame.nodeVoltagesV,
      simTimeS,
      dtSec,
      prevTelemetry: prevResult?.iotTelemetry,
      netMembers: netlist.netMembers,
      externalSourceNets,
      advanceSketchClock: false,
      burnedComponentIds,
      modules,
      sceneObjects,
      sonarRaycastCache,
    });
    for (const [bid, reason] of Object.entries(iotEval.burnouts)) {
      accumulatedIotBurnouts[bid] = reason;
      burnedComponentIds.add(bid);
    }
  }

  // Phase 14: Stateful CMOS Digital Logic & MSI IC Evaluation (74HCxx, 74HC74, 74HC90, CD4511, CD4026)
  // Includes real CMOS ICs mounted inside saved non-MCU PCB subcircuits!
  const allDigitalComponents =
    extraDigitalComps.length > 0 ? [...components, ...extraDigitalComps] : components;
  const hasDigitalLogic = internalComps.some((c) => !c.burnedOut && isDigitalLogicCatalogId(c.catalogId));
  let digitalPinDrives: IotMnaPinDrive[] = [];
  let icLogicStates: Record<string, IcLogicVisualState> = {};
  if (hasDigitalLogic) {
    const digitalEval = evaluateDigitalLogicICs({
      components: allDigitalComponents,
      compPinNets: compPinNetsMap,
      nodeVoltagesV: dcFrame.nodeVoltagesV,
      connectedNetSet,
      allowClockEdges: true,
    });
    digitalPinDrives = digitalEval.pinDrives;
    icLogicStates = digitalEval.icLogicStates;

    if (digitalPinDrives.length > 0) {
      dcFrame = solveSettlingPass(
        [...dcSources, ...makeIotSources(iotEval.pinDrives), ...makeIotSources(digitalPinDrives), ...makeIotSources(extraPinDrives)],
        24,
        prevResult?.nodeVoltagesV ?? dcFrame.rawX
      );
      // If IoT actuators/displays (Buzzer, Relay, OLED, LCD) are driven by digital logic gates, refresh IoT telemetry!
      if (hasIotModules) {
        iotEval = evaluateWorkbenchIotModules({
          components,
          compPinNets,
          nodeVoltagesV: dcFrame.nodeVoltagesV,
          simTimeS,
          dtSec,
          prevTelemetry: prevResult?.iotTelemetry,
          netMembers: netlist.netMembers,
          externalSourceNets,
          advanceSketchClock: false,
          burnedComponentIds,
          modules,
          sceneObjects,
          sonarRaycastCache,
        });
      }
    }
  }

  // Phase 18: Real-Wire Behavioral Black-Box DIP IC Evaluation (`bbx-*`)
  // Saved PCBs with `internalSubcircuit` are solved directly by MNA + Digital Logic above (no fake XOR/gain!)
  const legacyBlackBoxComponents =
    expandedPcbParentIds.size > 0
      ? components.filter((c) => !expandedPcbParentIds.has(c.id))
      : components;
  const hasBlackBoxes = legacyBlackBoxComponents.some(
    (c) => !c.burnedOut && isBlackBoxCatalogId(c.catalogId)
  );
  let blackboxPinDrives: IotMnaPinDrive[] = [];
  let blackboxStates: Record<string, BlackBoxRuntimeSnapshot> = {};
  if (hasBlackBoxes) {
    const bbxEval = evaluateBlackBoxICs({
      components: legacyBlackBoxComponents,
      compPinNets: compPinNetsMap,
      nodeVoltagesV: dcFrame.nodeVoltagesV,
      connectedNetSet,
      dtSec,
      simTimeS,
      allowClockEdges: true,
    });
    blackboxPinDrives = bbxEval.pinDrives;
    blackboxStates = bbxEval.blackboxStates;

    if (blackboxPinDrives.length > 0) {
      dcFrame = solveSettlingPass(
        [
          ...dcSources,
          ...makeIotSources(iotEval.pinDrives),
          ...makeIotSources(digitalPinDrives),
          ...makeIotSources(blackboxPinDrives),
          ...makeIotSources(extraPinDrives),
        ],
        24,
        prevResult?.nodeVoltagesV ?? dcFrame.rawX
      );

      // If CMOS logic gates are downstream of a custom Black Box, propagate one settling pass!
      if (hasDigitalLogic) {
        const digitalEval2 = evaluateDigitalLogicICs({
          components: allDigitalComponents,
          compPinNets: compPinNetsMap,
          nodeVoltagesV: dcFrame.nodeVoltagesV,
          connectedNetSet,
          allowClockEdges: false,
        });
        digitalPinDrives = digitalEval2.pinDrives;
        icLogicStates = digitalEval2.icLogicStates;
        if (digitalPinDrives.length > 0) {
          dcFrame = solveSettlingPass(
            [
              ...dcSources,
              ...makeIotSources(iotEval.pinDrives),
              ...makeIotSources(digitalPinDrives),
              ...makeIotSources(blackboxPinDrives),
              ...makeIotSources(extraPinDrives),
            ],
            24,
            dcFrame.rawX
          );
        }
      }
    }
  }

  // Enforce real DC PSU CC (Current Limit) AFTER IoT / Digital / BlackBox settling passes too!
  // (Prevents relays, CMOS logic, or black-box loads from bypassing PSU currentLimitA or reporting false CV!)
  {
    let postSettleCC = false;
    for (const src of dcSources) {
      if (src.id !== 'psu-ch1' && src.id !== 'psu-ch2') continue;
      const iOut = dcFrame.sourceCurrentsA[src.id] ?? 0;
      if (src.currentLimitA !== undefined && iOut > src.currentLimitA + 1e-4 && !src.inCurrentLimit) {
        src.inCurrentLimit = true;
        postSettleCC = true;
      }
    }
    if (postSettleCC) {
      dcFrame = solveSettlingPass(
        [
          ...dcSources,
          ...makeIotSources(iotEval.pinDrives),
          ...makeIotSources(digitalPinDrives),
          ...makeIotSources(blackboxPinDrives),
          ...makeIotSources(extraPinDrives),
        ],
        35,
        dcFrame.rawX
      );
    }
  }

  // Evaluate PSU telemetry & electrical short / back-feed detection (< 0.8 Ohm load or reverse current)
  let ch1ActualV = 0;
  let ch1ActualA = 0;
  let ch1Mode: PsuRegulationMode = 'OFF';

  if (psu.power && psu.outputEnabled) {
    if (ch1DirectShort) {
      ch1ActualV = 0.02;
      ch1ActualA = psu.ch1ILim;
      ch1Mode = 'SHORT';
      activePowerShorts.push({
        id: 'power-short-psu-ch1',
        sourceKind: 'psu-ch1',
        sourceLabel: 'MATRIX PSU CH1',
        currentA: ch1ActualA,
        voltageV: ch1ActualV,
        equivalentResistanceOhms: 0,
        netIds: psuCh1Pos ? [psuCh1Pos] : [],
        messageEn: `DC PSU CH1 SHORT CIRCUIT! Voltage collapsed to ${ch1ActualV.toFixed(2)} V at ${ch1ActualA.toFixed(2)} A limit.`,
        messageFa: `اتصال کوتاه در خروجی CH1 منبع تغذیه DC! ولتاژ روی ${ch1ActualV.toFixed(2)} ولت افت کرد و جریان در ${ch1ActualA.toFixed(2)} آمپر محدود شد.`,
      });
    } else if (psuCh1Pos && psuCh1Neg && psuCh1Pos !== psuCh1Neg) {
      const src1 = dcSources.find((s) => s.id === 'psu-ch1');
      const rawV = (dcFrame.nodeVoltagesV[psuCh1Pos] ?? 0) - (dcFrame.nodeVoltagesV[psuCh1Neg] ?? 0);
      const signedI = dcFrame.sourceCurrentsA['psu-ch1'] ?? 0;
      if (signedI < -0.02) {
        // Back-Feed: external higher-voltage source pushing reverse current into PSU CH1!
        ch1ActualV = rawV;
        ch1ActualA = signedI;
        ch1Mode = Math.abs(signedI) > psu.ch1ILim ? 'SHORT' : 'CC';
        activePowerShorts.push({
          id: 'power-backfeed-psu-ch1',
          sourceKind: 'psu-ch1',
          sourceLabel: 'MATRIX PSU CH1',
          currentA: signedI,
          voltageV: rawV,
          equivalentResistanceOhms: rawV / Math.max(Math.abs(signedI), 1e-6),
          netIds: [psuCh1Pos, psuCh1Neg],
          messageEn: `DC PSU CH1 REVERSE BACK-FEED (${signedI.toFixed(2)} A at ${rawV.toFixed(2)} V)! External source is driving current back into CH1.`,
          messageFa: `جریان برگشتی (Back-Feed) به کانال CH1 منبع تغذیه (${signedI.toFixed(2)} آمپر در ${rawV.toFixed(2)} ولت)! منبع خارجی در حال تزریق جریان معکوس است.`,
        });
      } else {
        const clampedV = Math.max(0, rawV);
        const rawI = Math.max(0, signedI);
        ch1ActualV = Math.min(psu.ch1V, clampedV);
        ch1ActualA = Math.min(psu.ch1ILim, rawI);
        const rEq = ch1ActualA > 0.05 ? ch1ActualV / ch1ActualA : Infinity;
        if (rEq < 0.8 && ch1ActualA > 0.05) {
          ch1Mode = 'SHORT';
          activePowerShorts.push({
            id: 'power-short-psu-ch1',
            sourceKind: 'psu-ch1',
            sourceLabel: 'MATRIX PSU CH1',
            currentA: ch1ActualA,
            voltageV: ch1ActualV,
            equivalentResistanceOhms: rEq,
            netIds: [psuCh1Pos, psuCh1Neg],
            messageEn: `DC PSU CH1 SHORT CIRCUIT (R_eq = ${rEq.toFixed(2)} Ω)! CC Collapse: ${ch1ActualV.toFixed(2)} V @ ${ch1ActualA.toFixed(2)} A.`,
            messageFa: `اتصال کوتاه الکتریکی روی CH1 منبع تغذیه (مقاومت ${rEq.toFixed(2)} اهم)! افت ولتاژ به ${ch1ActualV.toFixed(2)} ولت در جریان ${ch1ActualA.toFixed(2)} آمپر.`,
          });
        } else if (src1?.inCurrentLimit) {
          ch1Mode = 'CC';
        } else {
          ch1Mode = 'CV';
        }
      }
    } else {
      // Output enabled with open leads -> shows clean setpoint V, 0.000 A CV
      ch1ActualV = psu.ch1V;
      ch1ActualA = 0;
      ch1Mode = 'CV';
    }
  }

  let ch2ActualV = 0;
  let ch2ActualA = 0;
  let ch2Mode: PsuRegulationMode = 'OFF';
  if (psu.power && psu.outputEnabled) {
    if (ch2DirectShort) {
      ch2ActualV = 0.02;
      ch2ActualA = psu.ch2ILim;
      ch2Mode = 'SHORT';
      activePowerShorts.push({
        id: 'power-short-psu-ch2',
        sourceKind: 'psu-ch2',
        sourceLabel: 'MATRIX PSU CH2',
        currentA: ch2ActualA,
        voltageV: ch2ActualV,
        equivalentResistanceOhms: 0,
        netIds: psuCh2Pos ? [psuCh2Pos] : [],
        messageEn: `DC PSU CH2 SHORT CIRCUIT! Current pinned at ${ch2ActualA.toFixed(2)} A.`,
        messageFa: `اتصال کوتاه در خروجی CH2 منبع تغذیه DC! جریان در ${ch2ActualA.toFixed(2)} آمپر قفل شد.`,
      });
    } else if (psuCh2Pos && psuCh2Neg && psuCh2Pos !== psuCh2Neg) {
      const src2 = dcSources.find((s) => s.id === 'psu-ch2');
      const rawV = (dcFrame.nodeVoltagesV[psuCh2Pos] ?? 0) - (dcFrame.nodeVoltagesV[psuCh2Neg] ?? 0);
      const signedI = dcFrame.sourceCurrentsA['psu-ch2'] ?? 0;
      if (signedI < -0.02) {
        ch2ActualV = rawV;
        ch2ActualA = signedI;
        ch2Mode = Math.abs(signedI) > psu.ch2ILim ? 'SHORT' : 'CC';
        activePowerShorts.push({
          id: 'power-backfeed-psu-ch2',
          sourceKind: 'psu-ch2',
          sourceLabel: 'MATRIX PSU CH2',
          currentA: signedI,
          voltageV: rawV,
          equivalentResistanceOhms: rawV / Math.max(Math.abs(signedI), 1e-6),
          netIds: [psuCh2Pos, psuCh2Neg],
          messageEn: `DC PSU CH2 REVERSE BACK-FEED (${signedI.toFixed(2)} A at ${rawV.toFixed(2)} V)! External source is driving current back into CH2.`,
          messageFa: `جریان برگشتی (Back-Feed) به کانال CH2 منبع تغذیه (${signedI.toFixed(2)} آمپر در ${rawV.toFixed(2)} ولت)!`,
        });
      } else {
        const clampedV = Math.max(0, rawV);
        const rawI = Math.max(0, signedI);
        ch2ActualV = Math.min(psu.ch2V, clampedV);
        ch2ActualA = Math.min(psu.ch2ILim, rawI);
        const rEq = ch2ActualA > 0.05 ? ch2ActualV / ch2ActualA : Infinity;
        if (rEq < 0.8 && ch2ActualA > 0.05) {
          ch2Mode = 'SHORT';
          activePowerShorts.push({
            id: 'power-short-psu-ch2',
            sourceKind: 'psu-ch2',
            sourceLabel: 'MATRIX PSU CH2',
            currentA: ch2ActualA,
            voltageV: ch2ActualV,
            equivalentResistanceOhms: rEq,
            netIds: [psuCh2Pos, psuCh2Neg],
            messageEn: `DC PSU CH2 SHORT CIRCUIT (R_eq = ${rEq.toFixed(2)} Ω)!`,
            messageFa: `اتصال کوتاه الکتریکی روی CH2 منبع تغذیه (${rEq.toFixed(2)} اهم)!`,
          });
        } else if (src2?.inCurrentLimit) {
          ch2Mode = 'CC';
        } else {
          ch2Mode = 'CV';
        }
      }
    } else {
      ch2ActualV = psu.ch2V;
      ch2ActualA = 0;
      ch2Mode = 'CV';
    }
  }

  // ---- AC SOURCE & DYNAMIC TRANSIENT WINDOW (for RIGOL live waveforms + RMS power!) ----
  const hasAcConnected = Boolean(acSource.power && acSource.outputEnabled && acHotNet && acNeutNet);
  const has555 = internalComps.some((c) => {
    if (c.burnedOut || c.catalogId !== 'ic-ne555' || !validNe555Ids.has(c.id)) return false;
    const vGnd = dcFrame.nodeVoltagesV[c.pins['1']] ?? 0;
    const vVcc = dcFrame.nodeVoltagesV[c.pins['8']] ?? 0;
    const vRst = c.pins['4'] ? (dcFrame.nodeVoltagesV[c.pins['4']] ?? vGnd) : vGnd;
    return vVcc - vGnd > 2.0 && vRst - vGnd >= 0.7;
  });
  let transientWaveforms: Record<string, NetTransientWaveform> =
    prevResult && Object.keys(prevResult.transientWaveforms).length === 0
      ? prevResult.transientWaveforms
      : {};
  let transientCacheHit = false;

  let acActualVrms = acSource.power && acSource.outputEnabled ? acSource.vrms : 0;
  let acActualIrms = 0;
  let acOcpShort = false;

  // Component RMS metrics accumulated during transient when AC or 555 is active
  let compRmsV2: Record<string, number> = {};
  let compAvgV: Record<string, number> = {};
  let compRmsI2: Record<string, number> = {};
  let compAvgP: Record<string, number> = {};
  let compMaxAbsV: Record<string, number> = {};
  let compMaxAbsI: Record<string, number> = {};
  let compAvgLed: Record<string, number> = {};
  let transientSamples = 0;

  const iotPwmDrives = iotEval.pinDrives.filter(
    (d) => d.pwmFreqHz !== undefined && d.pwmFreqHz > 0 && d.pwmDuty !== undefined
  );
  const hasIotPwm = iotPwmDrives.length > 0;

  if (hasAcConnected && acHotNet === acNeutNet) {
    // Direct AC hot-to-neutral short circuit!
    acOcpShort = true;
    acActualVrms = 0.05;
    acActualIrms = acSource.currentLimitA;
    activePowerShorts.push({
      id: 'power-short-ac',
      sourceKind: 'ac-source',
      sourceLabel: 'APS-500X AC',
      currentA: acActualIrms,
      voltageV: acActualVrms,
      equivalentResistanceOhms: 0,
      netIds: acHotNet ? [acHotNet] : [],
      messageEn: `APS-500X AC OUTPUT SHORT / OCP FAULT! Limited at ${acActualIrms.toFixed(2)} Arms.`,
      messageFa: `اتصال کوتاه و خطای اضافه جریان (OCP) در منبع متناوب APS-500X!`,
    });
  } else if (hasAcConnected || (has555 && dcSources.length > 0) || hasIotPwm) {
    const trSig = buildTransientSolveSignature(
      allNets,
      groundNet,
      internalComps,
      dcSources,
      hasAcConnected,
      acHotNet,
      acNeutNet,
      acSource,
      iotEval.pinDrives,
      iotEval.relayContacts,
      digitalPinDrives,
      blackboxPinDrives,
      extraPinDrives,
      Boolean(acRectInfo)
    );
    const cachedTr = transientSolveCache.get(trSig);
    if (cachedTr) {
      transientCacheHits++;
      transientCacheHit = true;
      transientWaveforms = cachedTr.transientWaveforms;
      acActualVrms = cachedTr.acActualVrms;
      acActualIrms = cachedTr.acActualIrms;
      acOcpShort = cachedTr.acOcpShort;
      if (cachedTr.acShortAlert) {
        activePowerShorts.push(cachedTr.acShortAlert);
      }
      compRmsV2 = cachedTr.compRmsV2;
      compAvgV = cachedTr.compAvgV;
      compRmsI2 = cachedTr.compRmsI2;
      compAvgP = cachedTr.compAvgP;
      compMaxAbsV = cachedTr.compMaxAbsV;
      compMaxAbsI = cachedTr.compMaxAbsI;
      compAvgLed = cachedTr.compAvgLed;
      transientSamples = cachedTr.transientSamples;
    } else {
      transientCacheMisses++;
      transientWaveforms = {};
      const is555Only = !hasAcConnected && has555 && !hasIotPwm;
      const isIotPwmOnly = !hasAcConnected && !has555 && hasIotPwm;
      const primaryPwmFreq = iotPwmDrives[0]?.pwmFreqHz ?? 50;
      const periodS = hasAcConnected
        ? 1 / Math.max(1, acSource.freqHz)
        : isIotPwmOnly
          ? 1 / Math.max(0.5, primaryPwmFreq)
          : slowestNe555PeriodS ?? 0.0015;

      // Adaptive RLC resonant warmup cycles: compute Q when both L and C exist so Series/Parallel RLC
      // tanks settle to <0.5% steady-state error before the recording cycle!
      const acStepsPerCycle = 64;
      let acTotalCycles = acRectInfo ? 5 : 2;
      if (hasAcConnected && !acRectInfo) {
        let maxIndH = 0;
        let maxCapF = 0;
        let minSerR = Infinity;
        for (const ic of internalComps) {
          if (ic.burnedOut) continue;
          if (ic.catalogId.startsWith('ind-')) {
            const val = ic.numericValue ?? ic.params15.nominalValue ?? 0;
            if (val > maxIndH) maxIndH = val;
          } else if (ic.catalogId.startsWith('cap-')) {
            const val = ic.numericValue ?? ic.params15.nominalValue ?? 0;
            if (val > maxCapF) maxCapF = val;
          } else if (ic.catalogId.startsWith('res-')) {
            const val = Math.max(0.5, ic.numericValue ?? ic.params15.nominalValue ?? 100);
            if (val < minSerR) minSerR = val;
          }
        }
        if (maxIndH > 1e-9 && maxCapF > 1e-13) {
          const z0 = Math.sqrt(maxIndH / maxCapF);
          const rEst = Number.isFinite(minSerR) ? Math.max(1, minSerR) : 50;
          const qEst = Math.max(1.5, Math.min(12, z0 / rEst));
          acTotalCycles = Math.min(20, Math.max(10, Math.ceil(qEst * 2.5) + 2));
        }
      }
      const acLeadInSteps = hasAcConnected ? acStepsPerCycle / 4 : 0; // 0.25 cycle lead-in
      const numSteps = hasAcConnected
        ? acTotalCycles * acStepsPerCycle
        : is555Only
          ? 300
          : 64;
      const totalSpanS = hasAcConnected
        ? periodS * acTotalCycles
        : is555Only
          ? Math.min(12.0, Math.max(1e-5, periodS * 3.0))
          : periodS * 2;
      const trMaxIter = is555Only ? 10 : 28;
      const dtTr = totalSpanS / numSteps;
      const recordStartStep = hasAcConnected
        ? (acTotalCycles - 1) * acStepsPerCycle
        : is555Only
          ? Math.floor(numSteps / 3)
          : Math.floor(numSteps / 2);

      // Phase 43/57: Pre-build reusable MnaTopologyPlan & include ALL active pin drives (IoT, Digital 74HCxx, BlackBox, Extra)!
      const baseTrSources: InternalVoltageSource[] = [];
      for (let i = 0; i < dcSources.length; i++) {
        if (dcSources[i].id !== 'ac-rect-dc' && dcSources[i].id !== 'ac-dc-zero') {
          baseTrSources.push({ ...dcSources[i] });
        }
      }
      const iotSrcStart = baseTrSources.length;
      for (let i = 0; i < iotEval.pinDrives.length; i++) {
        const d = iotEval.pinDrives[i];
        baseTrSources.push({
          id: `iot:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: groundNet,
          voltageV: d.driveVoltageV,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      for (let i = 0; i < digitalPinDrives.length; i++) {
        const d = digitalPinDrives[i];
        baseTrSources.push({
          id: `dig:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: groundNet,
          voltageV: d.driveVoltageV,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      for (let i = 0; i < blackboxPinDrives.length; i++) {
        const d = blackboxPinDrives[i];
        baseTrSources.push({
          id: `bbx:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: groundNet,
          voltageV: d.driveVoltageV,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      for (let i = 0; i < extraPinDrives.length; i++) {
        const d = extraPinDrives[i];
        baseTrSources.push({
          id: `ext:${d.componentId}:${d.pinId}`,
          posNet: d.netId,
          negNet: groundNet,
          voltageV: d.driveVoltageV,
          seriesR: Math.max(0.02, d.impedanceOhms),
        });
      }
      const acCrestFactor = getAcCrestFactor(acSource.waveform);
      const acPeakLimitA = acSource.currentLimitA * acCrestFactor;
      let acSrcIdx = -1;
      if (hasAcConnected && acHotNet && acNeutNet) {
        acSrcIdx = baseTrSources.length;
        baseTrSources.push({
          id: 'ac-main',
          posNet: acHotNet,
          negNet: acNeutNet,
          voltageV: 0,
          seriesR: 0.05,
          currentLimitA: acPeakLimitA,
        });
      }
      const psuTrIndices: number[] = [];
      for (let i = 0; i < baseTrSources.length; i++) {
        if (
          (baseTrSources[i].id === 'psu-ch1' || baseTrSources[i].id === 'psu-ch2') &&
          baseTrSources[i].currentLimitA !== undefined
        ) {
          psuTrIndices.push(i);
        }
      }
      const trPlan = buildMnaTopologyPlan(
        allNets,
        groundNet,
        internalComps,
        baseTrSources,
        iotEval.relayContacts
      );
      const allNetIdx = new Int32Array(allNets.length);
      for (let i = 0; i < allNets.length; i++) {
        allNetIdx[i] = trPlan.nodeIndex.get(allNets[i]) ?? -1;
      }
      const acHotIdx = acHotNet ? (trPlan.nodeIndex.get(acHotNet) ?? -1) : -1;
      const acNeutIdx = acNeutNet ? (trPlan.nodeIndex.get(acNeutNet) ?? -1) : -1;

      const astable555Comps = is555Only
        ? trPlan.preparedComps.filter(
            (pc) => pc.kind === CompKind.NE555 && pc.comp.ne555IsAstable && !pc.comp.ne555Halted
          )
        : [];

      let timesS: number[] = [];
      let netWaves: Record<string, number[]> = {};
      let acV2Sum = 0;
      let acI2Sum = 0;
      let acIUnclamped2Sum = 0;
      let finalTrHistory: ReactiveHistory | null = null;

      const runTransientPass = (acVrmsScale: number, forceOcpFlag: boolean) => {
        const trHistory: ReactiveHistory = {
          capPrevV: new Map(),
          indPrevI: new Map(),
          capPrevV2: new Map(),
          indPrevI2: new Map(),
          prevOpAmpOutV: new Map(),
          timer555High: new Map(),
          thyristorLatched: postSolveHistory.thyristorLatched
            ? new Map(postSolveHistory.thyristorLatched)
            : new Map(),
        };
        for (const pc555 of astable555Comps) {
          trHistory.timer555High.set(pc555.comp.id, true);
        }

        timesS = [];
        netWaves = {};
        for (const net of allNets) netWaves[net] = [];
        acV2Sum = 0;
        acI2Sum = 0;
        acIUnclamped2Sum = 0;
        acOcpShort = forceOcpFlag;
        compRmsV2 = {};
        compAvgV = {};
        compRmsI2 = {};
        compAvgP = {};
        compMaxAbsV = {};
        compMaxAbsI = {};
        compAvgLed = {};
        transientSamples = 0;
        let prevTrX: Float64Array | undefined;

        const effectiveAcVrms = acSource.vrms * acVrmsScale;

        // Establish exact DC operating point at vAc = 0 before marching transient
        if (hasAcConnected && acSrcIdx >= 0) {
          baseTrSources[acSrcIdx].voltageV = 0;
          baseTrSources[acSrcIdx].inCurrentLimit = false;
          for (const pi of psuTrIndices) baseTrSources[pi].inCurrentLimit = false;
          trHistory.useBackwardEuler = true;
          const dcInitFrame = solveSingleMnaPoint(
            allNets,
            groundNet,
            internalComps,
            baseTrSources,
            null,
            trHistory,
            trMaxIter,
            iotEval.relayContacts,
            undefined,
            trPlan,
            { skipMetrics: true, skipPinCurrents: true, skipNodeObj: true }
          );
          prevTrX = dcInitFrame.rawX;
          if (acRectInfo && acRectInfo.cFilterF > 1e-9) {
            for (const pc of trPlan.preparedComps) {
              if (pc.kind !== CompKind.CAP) continue;
              const p1 = pc.comp.pins['1'];
              const p2 = pc.comp.pins['2'];
              if (p1 === acRectInfo.rectPosNet && p2 === acRectInfo.rectGndNet) {
                trHistory.capPrevV.set(pc.comp.id, acRectInfo.vAvgDc * acVrmsScale);
                trHistory.capPrevV2!.set(pc.comp.id, acRectInfo.vAvgDc * acVrmsScale);
              } else if (p2 === acRectInfo.rectPosNet && p1 === acRectInfo.rectGndNet) {
                trHistory.capPrevV.set(pc.comp.id, -acRectInfo.vAvgDc * acVrmsScale);
                trHistory.capPrevV2!.set(pc.comp.id, -acRectInfo.vAvgDc * acVrmsScale);
              }
            }
          }
        }

        const startStep = hasAcConnected ? -acLeadInSteps : 0;
        for (let s = startStep; s <= numSteps; s++) {
          const t = s * dtTr;
          trHistory.simTimeS = t;

          for (let i = 0; i < iotEval.pinDrives.length; i++) {
            const d = iotEval.pinDrives[i];
            let vInst = d.driveVoltageV;
            if (d.pwmFreqHz && d.pwmDuty !== undefined) {
              const phase = (((t * d.pwmFreqHz) % 1) + 1) % 1;
              const vHi = d.pwmHighV ?? 5.0;
              vInst = phase < d.pwmDuty ? vHi : 0.0;
            }
            baseTrSources[iotSrcStart + i].voltageV = vInst;
          }
          for (const pi of psuTrIndices) {
            baseTrSources[pi].inCurrentLimit = false;
          }
          if (acSrcIdx >= 0) {
            const acS = baseTrSources[acSrcIdx];
            acS.voltageV = sampleAcWaveform(acSource.waveform, effectiveAcVrms, acSource.freqHz, t);
            acS.inCurrentLimit = false;
            acS.currentLimitA = acPeakLimitA;
          }

          const inRecordWindow = s >= recordStartStep;
          const stepDt = !hasAcConnected && s === 0 ? null : dtTr;
          // L-stable BE on rectifier diode-switching & first startup step; 2nd-order Trapezoidal elsewhere!
          trHistory.useBackwardEuler = Boolean(acRectInfo || s === startStep);

          // Pre-step reactive snapshot for BOTH NE555 sub-step interpolation AND AC/PSU current-limit re-solve
          // (guarantees capacitors & inductors are NEVER double-integrated on clamped steps!)
          const needPreSnap =
            (astable555Comps.length > 0 && stepDt !== null && Boolean(prevTrX)) ||
            acSrcIdx >= 0 ||
            psuTrIndices.length > 0;
          let snapCapV: Map<string, number> | null = null;
          let snapCapV2: Map<string, number> | null = null;
          let snapIndI: Map<string, number> | null = null;
          let snapIndI2: Map<string, number> | null = null;
          let snapOpAmpOutV: Map<string, number> | null = null;
          let snapThyristor: Map<string, -1 | 0 | 1> | null = null;
          let snapPrevDt: number | undefined;
          let snap555High: Map<string, boolean> | null = null;
          let prev555ThrV: number[] | null = null;
          if (needPreSnap) {
            snapCapV = new Map(trHistory.capPrevV);
            snapCapV2 = new Map(trHistory.capPrevV2);
            snapIndI = new Map(trHistory.indPrevI);
            snapIndI2 = new Map(trHistory.indPrevI2);
            snapOpAmpOutV = new Map(trHistory.prevOpAmpOutV);
            snapThyristor = trHistory.thyristorLatched ? new Map(trHistory.thyristorLatched) : null;
            snapPrevDt = trHistory.prevDtS;
            if (astable555Comps.length > 0 && prevTrX) {
              snap555High = new Map(trHistory.timer555High);
              prev555ThrV = astable555Comps.map((pc555) => (pc555.n7 >= 0 ? prevTrX![pc555.n7] : 0));
            }
          }

          let trFrame = solveSingleMnaPoint(
            allNets,
            groundNet,
            internalComps,
            baseTrSources,
            stepDt,
            trHistory,
            trMaxIter,
            iotEval.relayContacts,
            prevTrX,
            trPlan,
            { skipMetrics: !inRecordWindow, skipPinCurrents: true, skipNodeObj: true }
          );

          // Exact sub-step threshold crossing interpolation for astable NE555!
          if (astable555Comps.length > 0 && stepDt !== null && snap555High && prev555ThrV && trFrame.rawX) {
            let flipPc: PreparedComponent | null = null;
            let flipAlpha = 0.5;
            let flipAfterHigh = false;
            for (let fi = 0; fi < astable555Comps.length; fi++) {
              const pc555 = astable555Comps[fi];
              const wasHigh = snap555High.get(pc555.comp.id) ?? true;
              const nowHigh = trHistory.timer555High.get(pc555.comp.id) ?? true;
              if (wasHigh !== nowHigh) {
                const vGnd = pc555.n0 >= 0 ? trFrame.rawX[pc555.n0] : 0;
                const vVcc = pc555.n5 >= 0 ? trFrame.rawX[pc555.n5] : 0;
                const vCtrl = pc555.flagB && pc555.n3 >= 0 ? trFrame.rawX[pc555.n3] : undefined;
                const vHigh = vCtrl !== undefined && vCtrl > vGnd + 0.1 ? vCtrl : vGnd + (2 / 3) * (vVcc - vGnd);
                const vLow = vGnd + 0.5 * (vHigh - vGnd);
                const vTarget = wasHigh ? vHigh : vLow;
                const v0 = prev555ThrV[fi];
                const v1 = pc555.n7 >= 0 ? trFrame.rawX[pc555.n7] : v0;
                const denom = v1 - v0;
                const rawAlpha = Math.abs(denom) > 1e-9 ? (vTarget - v0) / denom : 0.5;
                if (rawAlpha > 0.02 && rawAlpha < 0.98) {
                  flipPc = pc555;
                  flipAlpha = rawAlpha;
                  flipAfterHigh = nowHigh;
                  break;
                }
              }
            }
            if (flipPc) {
              trHistory.capPrevV = new Map(snapCapV!);
              trHistory.capPrevV2 = new Map(snapCapV2!);
              trHistory.indPrevI = new Map(snapIndI!);
              trHistory.indPrevI2 = new Map(snapIndI2!);
              trHistory.prevOpAmpOutV = new Map(snapOpAmpOutV!);
              trHistory.prevDtS = snapPrevDt;
              trHistory.timer555High = new Map(snap555High);
              trHistory.lockTimer555Latch = true;
              trHistory.useBackwardEuler = true;
              const midFrame = solveSingleMnaPoint(
                allNets,
                groundNet,
                internalComps,
                baseTrSources,
                stepDt * flipAlpha,
                trHistory,
                trMaxIter,
                iotEval.relayContacts,
                prevTrX,
                trPlan,
                { skipMetrics: true, skipPinCurrents: true, skipNodeObj: true }
              );
              trHistory.timer555High.set(flipPc.comp.id, flipAfterHigh);
              trFrame = solveSingleMnaPoint(
                allNets,
                groundNet,
                internalComps,
                baseTrSources,
                stepDt * (1 - flipAlpha),
                trHistory,
                trMaxIter,
                iotEval.relayContacts,
                midFrame.rawX,
                trPlan,
                { skipMetrics: !inRecordWindow, skipPinCurrents: true, skipNodeObj: true }
              );
              trHistory.lockTimer555Latch = false;
              trHistory.useBackwardEuler = false;
            }
          }

          // Check AC peak limit (exact waveform Crest Factor) AND DC PSU CC limit inside Transient!
          let needClampReSolve = false;
          if (acSrcIdx >= 0) {
            const acSrc = baseTrSources[acSrcIdx];
            const iInst = trFrame.sourceCurrentsA['ac-main'] ?? 0;
            if (inRecordWindow) acIUnclamped2Sum += iInst * iInst;
            if (Math.abs(iInst) > acPeakLimitA + 1e-4) {
              acSrc.inCurrentLimit = true;
              acSrc.currentLimitA = Math.sign(iInst) * acPeakLimitA;
              needClampReSolve = true;
              // Only latch OCP fault flag during steady-state recording window (never during warmup cap inrush!)
              if (inRecordWindow) acOcpShort = true;
            }
          }
          for (const pi of psuTrIndices) {
            const pSrc = baseTrSources[pi];
            const iPsu = trFrame.sourceCurrentsA[pSrc.id] ?? 0;
            if (pSrc.currentLimitA !== undefined && iPsu > pSrc.currentLimitA + 1e-4) {
              pSrc.inCurrentLimit = true;
              needClampReSolve = true;
            }
          }
          if (needClampReSolve && snapCapV) {
            // Restore exact pre-step reactive & op-amp history so capacitors/inductors are NOT double-integrated!
            trHistory.capPrevV = new Map(snapCapV);
            trHistory.capPrevV2 = new Map(snapCapV2!);
            trHistory.indPrevI = new Map(snapIndI!);
            trHistory.indPrevI2 = new Map(snapIndI2!);
            trHistory.prevOpAmpOutV = new Map(snapOpAmpOutV!);
            if (snapThyristor) trHistory.thyristorLatched = new Map(snapThyristor);
            trHistory.prevDtS = snapPrevDt;
            trFrame = solveSingleMnaPoint(
              allNets,
              groundNet,
              internalComps,
              baseTrSources,
              stepDt,
              trHistory,
              trMaxIter,
              iotEval.relayContacts,
              trFrame.rawX,
              trPlan,
              { skipMetrics: !inRecordWindow, skipPinCurrents: true, skipNodeObj: true }
            );
          }

          prevTrX = trFrame.rawX;
          const rawX = trFrame.rawX;

          if (inRecordWindow) {
            timesS.push(t);
            for (let i = 0; i < allNets.length; i++) {
              const ni = allNetIdx[i];
              netWaves[allNets[i]].push(rawX && ni >= 0 ? rawX[ni] : 0);
            }

            // Accumulate final steady-state cycle RMS metrics
            transientSamples++;
            if (acSrcIdx >= 0) {
              const vAc =
                (rawX && acHotIdx >= 0 ? rawX[acHotIdx] : 0) -
                (rawX && acNeutIdx >= 0 ? rawX[acNeutIdx] : 0);
              const iAc = trFrame.sourceCurrentsA['ac-main'] ?? 0;
              acV2Sum += vAc * vAc;
              acI2Sum += iAc * iAc;
            }
            const metrics = trFrame.componentMetrics;
            for (const cid in metrics) {
              const m = metrics[cid];
              compRmsV2[cid] = (compRmsV2[cid] ?? 0) + m.voltageV * m.voltageV;
              compAvgV[cid] = (compAvgV[cid] ?? 0) + m.voltageV;
              compRmsI2[cid] = (compRmsI2[cid] ?? 0) + m.currentA * m.currentA;
              compAvgP[cid] = (compAvgP[cid] ?? 0) + m.powerW;
              const absV = Math.abs(m.voltageV);
              const absI = Math.abs(m.currentA);
              if (absV > (compMaxAbsV[cid] ?? 0)) compMaxAbsV[cid] = absV;
              if (absI > (compMaxAbsI[cid] ?? 0)) compMaxAbsI[cid] = absI;
              compAvgLed[cid] = (compAvgLed[cid] ?? 0) + m.ledBrightness;
            }
          }
        }
        finalTrHistory = trHistory;
      };

      // Pass 1: Nominal AC amplitude (with exact waveform Crest Factor peak protection)
      runTransientPass(1.0, false);

      // True RMS Foldback CC Limiting: if steady-state RMS current exceeds currentLimitA (e.g. Sine/Triangle
      // linear load whose clipped quasi-square wave still exceeds RMS limit), fold back AC amplitude cleanly!
      if (hasAcConnected && acSrcIdx >= 0 && transientSamples > 0) {
        let rmsNow = Math.sqrt(acI2Sum / transientSamples);
        let rmsUnclamped = Math.sqrt(acIUnclamped2Sum / transientSamples);
        let vrmsScale = 1.0;
        for (let fb = 0; fb < 2 && rmsNow > acSource.currentLimitA * 1.005; fb++) {
          const denom = Math.max(rmsUnclamped, rmsNow, 1e-9);
          vrmsScale = Math.max(0.005, Math.min(vrmsScale * 0.995, (vrmsScale * acSource.currentLimitA * 0.995) / denom));
          runTransientPass(vrmsScale, true);
          rmsNow = transientSamples > 0 ? Math.sqrt(acI2Sum / transientSamples) : 0;
          rmsUnclamped = transientSamples > 0 ? Math.sqrt(acIUnclamped2Sum / transientSamples) : 0;
        }
      }

      // Propagate solved thyristor latch state from transient back into postSolveHistory
      const trThyristorMap = (finalTrHistory as ReactiveHistory | null)?.thyristorLatched;
      if (trThyristorMap && trThyristorMap.size > 0) {
        if (!postSolveHistory.thyristorLatched) postSolveHistory.thyristorLatched = new Map();
        for (const [id, dir] of trThyristorMap.entries()) {
          postSolveHistory.thyristorLatched.set(id, dir);
        }
      }

      // Store clean steady-state waveform buffers per net for RIGOL
      const t0Rec = timesS[0] ?? 0;
      const steadyTimes = timesS.map((t) => t - t0Rec);
      const sr = 1 / dtTr;
      for (const net of allNets) {
        const slice = netWaves[net];
        let detectedPeriodS: number | null = hasAcConnected || isIotPwmOnly ? periodS : null;
        if (!detectedPeriodS && slice.length >= 8) {
          // Auto-detect steady-state period for autonomous oscillators like NE555!
          let vmin = Infinity;
          let vmax = -Infinity;
          for (let k = 0; k < slice.length; k++) {
            if (slice[k] < vmin) vmin = slice[k];
            if (slice[k] > vmax) vmax = slice[k];
          }
          if (vmax - vmin > 0.5) {
            const mid = 0.5 * (vmax + vmin);
            const rises: number[] = [];
            for (let k = 1; k < slice.length; k++) {
              if (slice[k - 1] < mid && slice[k] >= mid) {
                const frac = (mid - slice[k - 1]) / Math.max(slice[k] - slice[k - 1], 1e-12);
                rises.push((k - 1 + frac) * dtTr);
              }
            }
            if (rises.length >= 2) {
              detectedPeriodS = (rises[rises.length - 1] - rises[0]) / (rises.length - 1);
            } else if (is555Only && slowestNe555PeriodS !== null) {
              detectedPeriodS = slowestNe555PeriodS;
            }
          }
        }
        transientWaveforms[net] = {
          netId: net,
          timesS: steadyTimes,
          voltagesV: slice,
          sampleRateHz: sr,
          periodS: detectedPeriodS,
        };
      }

      // Phase 16 Dual-Timescale Synthesis: when fast AC mains (e.g. 60 Hz rectifier) powers a slow
      // autonomous NE555 timer (e.g. 1 Hz Ben Eater clock), synthesize the exact NE555 steady-state
      // waveform on its OUT (pin 3) & THR/TRG (pin 6) nets so RIGOL renders BOTH 60 Hz ripple AND 1 Hz clock!
      if (hasAcConnected && has555) {
        for (const ic of internalComps) {
          if (ic.burnedOut || ic.catalogId !== 'ic-ne555' || !validNe555Ids.has(ic.id)) continue;
          const vGnd555 = dcFrame.nodeVoltagesV[ic.pins['1']] ?? 0;
          const vVcc555 = dcFrame.nodeVoltagesV[ic.pins['8']] ?? 0;
          const vRst555 = ic.pins['4'] ? (dcFrame.nodeVoltagesV[ic.pins['4']] ?? vGnd555) : vGnd555;
          const vSup = vVcc555 - vGnd555;
          if (vSup <= 2.0 || vRst555 - vGnd555 < 0.7) continue;
          const timing = computeNe555AstableTiming(ic, internalComps, connectedNetSet);
          if (!timing || totalSpanS >= timing.periodS * 1.2) continue;

          const outNet = ic.pins['3'];
          const thrNet = ic.pins['6'];
          const nPts = 64;
          const span555 = timing.periodS * 2;
          const dt555 = span555 / nPts;
          const tArr: number[] = [];
          const outV: number[] = [];
          const capV: number[] = [];
          const vHi = vGnd555 + Math.max(0.5, vSup - 0.55);
          const vLo = vGnd555 + 0.1;
          const vLowCap = vGnd555 + vSup / 3;
          const vHighCap = vGnd555 + (2 * vSup) / 3;
          for (let k = 0; k <= nPts; k++) {
            const tk = k * dt555;
            tArr.push(tk);
            const ph = (tk % timing.periodS) / timing.periodS;
            const high = ph < timing.duty;
            outV.push(high ? vHi : vLo);
            if (high) {
              const frac = ph / Math.max(0.05, timing.duty);
              capV.push(vLowCap + (vHighCap - vLowCap) * frac);
            } else {
              const frac = (ph - timing.duty) / Math.max(0.05, 1 - timing.duty);
              capV.push(vHighCap - (vHighCap - vLowCap) * frac);
            }
          }
          if (outNet && !outNet.startsWith('FLOAT_')) {
            transientWaveforms[outNet] = {
              netId: outNet,
              timesS: tArr,
              voltagesV: outV,
              sampleRateHz: 1 / dt555,
              periodS: timing.periodS,
            };
          }
          if (thrNet && !thrNet.startsWith('FLOAT_')) {
            transientWaveforms[thrNet] = {
              netId: thrNet,
              timesS: tArr,
              voltagesV: capV,
              sampleRateHz: 1 / dt555,
              periodS: timing.periodS,
            };
          }
        }
      }

      let acShortAlert: PowerShortAlert | null = null;
      if (hasAcConnected && transientSamples > 0) {
        acActualVrms = Math.sqrt(acV2Sum / transientSamples);
        acActualIrms = Math.sqrt(acI2Sum / transientSamples);
        const rEqAc = acActualIrms > 0.05 ? acActualVrms / acActualIrms : Infinity;
        if (rEqAc < 0.8 || acOcpShort) {
          acOcpShort = true;
          acShortAlert = {
            id: 'power-short-ac',
            sourceKind: 'ac-source',
            sourceLabel: 'APS-500X AC',
            currentA: acActualIrms,
            voltageV: acActualVrms,
            equivalentResistanceOhms: rEqAc,
            netIds: acHotNet && acNeutNet ? [acHotNet, acNeutNet] : [],
            messageEn: `APS-500X AC OCP/SHORT FAULT (${acActualIrms.toFixed(2)} Arms, R_eq=${Number.isFinite(rEqAc) ? rEqAc.toFixed(2) : '0'} Ω)!`,
            messageFa: `خطای اتصال کوتاه / OCP در منبع متناوب APS-500X (${acActualIrms.toFixed(2)} آمپر)!`,
          };
          activePowerShorts.push(acShortAlert);
        }
      }

      // Evict oldest entry when cache reaches capacity
      if (transientSolveCache.size >= TRANSIENT_CACHE_MAX_ENTRIES) {
        const oldestKey = transientSolveCache.keys().next().value;
        if (oldestKey !== undefined) transientSolveCache.delete(oldestKey);
      }
      transientSolveCache.set(trSig, {
        transientWaveforms,
        acActualVrms,
        acActualIrms,
        acOcpShort,
        acShortAlert,
        compRmsV2,
        compAvgV,
        compRmsI2,
        compAvgP,
        compMaxAbsV,
        compMaxAbsI,
        compAvgLed,
        transientSamples,
      });
    }
  } else {
    // Pure DC steady state -> no transient re-solve needed
    transientCacheHit = true;
  }

  // ---- THERMAL ODE & PERMANENT BURNOUT EVALUATION ----
  const compTelemetry: Record<string, ComponentSimTelemetry> = {};
  const newlyBurnedIds: string[] = [];

  // Precompute active cooling fan RPMs so cooling pads + forced convection apply on frame 0!
  const hasCoolingHardware = components.some(
    (c) => isCoolingPadCatalogId(c.catalogId) || isCoolingFanCatalogId(c.catalogId)
  );
  let liveFanPreviewStates: Record<string, MotorVisualState> | undefined;
  let placedCompById: Map<string, PlacedComponent> | undefined;
  if (hasCoolingHardware) {
    liveFanPreviewStates = {};
    placedCompById = new Map(components.map((c) => [c.id, c]));
    for (const ic of internalComps) {
      if (!isCoolingFanCatalogId(ic.catalogId) || ic.burnedOut) continue;
      const useMeanTr = transientSamples > 0 && compAvgV[ic.id] !== undefined;
      const vMot = useMeanTr
        ? (compAvgV[ic.id] ?? 0) / transientSamples
        : (dcFrame.componentMetrics[ic.id]?.voltageV ?? 0);
      const fanRes = computeCoolingFanRpm(ic.catalogId, vMot, ic.burnedOut);
      liveFanPreviewStates[ic.id] = {
        voltageV: vMot,
        currentA: 0,
        rpm: fanRes.rpm,
        nominalRpm: COOLING_FAN_SPECS[ic.catalogId].ratedRpm,
        direction: fanRes.running ? 1 : 0,
        shaftAngleRad: 0,
        motorKind: 'bldc-fan',
        stalled: fanRes.stalled,
      };
    }
  }
  const padAbsorbedPowerW: Record<string, number> = {};

  for (const comp of internalComps) {
    if (comp.id.startsWith('__wire_res__:') || comp.id.startsWith('__pcb_cu__:')) continue;
    const isPcbInternalSub = comp.id.includes('::');
    const dcM = dcFrame.componentMetrics[comp.id] ?? {
      voltageV: 0,
      currentA: 0,
      powerW: 0,
      ledBrightness: 0,
    };

    const useTr = transientSamples > 0 && compAvgP[comp.id] !== undefined;
    const avgTrV = useTr ? (compAvgV[comp.id] ?? 0) / transientSamples : 0;
    const signedRefV = Math.abs(dcM.voltageV) > 0.05 ? dcM.voltageV : avgTrV;
    const effVoltage = useTr
      ? Math.max(Math.abs(dcM.voltageV), compMaxAbsV[comp.id] ?? 0) * (signedRefV < -0.05 ? -1 : 1)
      : dcM.voltageV;
    const effCurrent = useTr
      ? Math.max(Math.abs(dcM.currentA), Math.sqrt((compRmsI2[comp.id] ?? 0) / transientSamples))
      : dcM.currentA;
    const effPower = useTr
      ? Math.max(dcM.powerW, (compAvgP[comp.id] ?? 0) / transientSamples)
      : dcM.powerW;
    const effLed = useTr
      ? Math.max(dcM.ledBrightness, (compAvgLed[comp.id] ?? 0) / transientSamples)
      : dcM.ledBrightness;

    let thermalParams = comp.params15;
    if (
      hasCoolingHardware &&
      placedCompById &&
      !isCoolingPadCatalogId(comp.catalogId) &&
      !isCoolingFanCatalogId(comp.catalogId)
    ) {
      const placed = placedCompById.get(comp.id);
      if (placed) {
        const cooling = computeComponentThermalCooling(
          placed,
          modules,
          components,
          liveFanPreviewStates,
          sceneObjects
        );
        if (cooling.rThMultiplier < 0.999 || cooling.cThMultiplier > 1.001) {
          thermalParams = {
            ...comp.params15,
            thermalResistanceCPerW: Math.max(
              0.5,
              (comp.params15.thermalResistanceCPerW || 120) * cooling.rThMultiplier
            ),
            thermalCapacitanceJPerC: Math.max(
              0.005,
              (comp.params15.thermalCapacitanceJPerC || 0.025) * cooling.cThMultiplier
            ),
          };
        }
        if (cooling.coupledPadId && effPower > 0.01) {
          padAbsorbedPowerW[cooling.coupledPadId] =
            (padAbsorbedPowerW[cooling.coupledPadId] ?? 0) + effPower * (1 - cooling.rThMultiplier);
        }
      }
    }

    const th = stepComponentThermalAndBurnout({
      catalogId: comp.catalogId,
      isIdeal: comp.isIdeal || comp.fidelity === 'ideal',
      prevTempC: comp.tempC,
      alreadyBurnedOut: comp.burnedOut,
      prevBurnReason: comp.burnReason,
      voltageV: effVoltage,
      currentA: useTr ? Math.max(Math.abs(effCurrent), compMaxAbsI[comp.id] ?? 0) : effCurrent,
      powerW: isCoolingPadCatalogId(comp.catalogId) ? 0 : effPower,
      params15: thermalParams,
      dtSec,
    });

    const iotBurn = accumulatedIotBurnouts[comp.id];
    const burnedOut = Boolean(th.burnedOut || iotBurn);
    const justBurnedOut = Boolean(th.justBurnedOut || (iotBurn && !comp.burnedOut));
    const burnReason = th.burnReason ?? iotBurn ?? null;
    const tempC = iotBurn ? Math.max(th.tempC, comp.params15.maxTempC + 25) : th.tempC;
    const thermalStress = iotBurn ? 1 : th.thermalStress;

    if (justBurnedOut && !isPcbInternalSub) {
      newlyBurnedIds.push(comp.id);
    }

    compTelemetry[comp.id] = {
      componentId: comp.id,
      voltageV: burnedOut ? 0 : Number(effVoltage.toFixed(4)),
      currentA: burnedOut ? 0 : Number(effCurrent.toFixed(6)),
      powerW: burnedOut ? 0 : Number(effPower.toFixed(5)),
      tempC,
      burnedOut,
      burnReason,
      ledBrightness: burnedOut ? 0 : Number(effLed.toFixed(3)),
      thermalStress,
      acBrownout: comp.acBrownout ? true : undefined,
      effectiveLightLux:
        comp.effectiveLightLux !== undefined ? Number(comp.effectiveLightLux.toFixed(1)) : undefined,
    };
  }

  // Passive aluminum cooling pads warm gently in FLIR thermal view when sinking heat from nearby power parts
  for (const padId in padAbsorbedPowerW) {
    const tel = compTelemetry[padId];
    if (!tel) continue;
    const absorbedW = padAbsorbedPowerW[padId] ?? 0;
    const targetPadTemp = Math.min(82, AMBIENT_TEMP_C + absorbedW * 8.5);
    const prevPadTemp = prevResult?.components[padId]?.tempC ?? AMBIENT_TEMP_C;
    const tauPad = 2.2;
    const nextPadTemp = targetPadTemp + (prevPadTemp - targetPadTemp) * Math.exp(-Math.max(0.01, dtSec) / tauPad);
    tel.tempC = Number(Math.max(AMBIENT_TEMP_C, nextPadTemp).toFixed(2));
    tel.thermalStress = Number(Math.min(0.45, Math.max(0, (tel.tempC - AMBIENT_TEMP_C) / 140)).toFixed(3));
  }

  // ---- PHASE 14/16 LIVE VISUAL TELEMETRY: 7-SEGMENT (5161AS + BCD4), RGB LED, DC MOTOR ----
  const sevenSegStates: Record<string, SevenSegVisualState> = {};
  const rgbLedStates: Record<string, RgbLedVisualState> = {};
  const motorStates: Record<string, MotorVisualState> = {};

  for (const comp of internalComps) {
    const burned = compTelemetry[comp.id]?.burnedOut ?? comp.burnedOut;
    if (comp.catalogId === 'display-7seg-5161as') {
      const pCur = dcFrame.componentMetrics[comp.id]?.pinCurrentsA ?? {};
      const normSeg = (sp: string) => {
        if (burned) return 0;
        const cur = pCur[sp] ?? 0;
        return cur > 0.0004 ? Number(Math.min(1, cur / 0.003).toFixed(3)) : 0;
      };
      const a = normSeg('a');
      const b = normSeg('b');
      const c = normSeg('c');
      const d = normSeg('d');
      const e = normSeg('e');
      const f = normSeg('f');
      const g = normSeg('g');
      const dp = normSeg('dp');
      const ledColor = resolveSevenSegColor(
        comp.iotConfig?.segmentColor,
        comp.params15.sevenSegColor ?? comp.params15.ledColor
      );
      sevenSegStates[comp.id] = {
        a,
        b,
        c,
        d,
        e,
        f,
        g,
        dp,
        digitChar: decodeSevenSegPattern(a > 0.2, b > 0.2, c > 0.2, d > 0.2, e > 0.2, f > 0.2, g > 0.2),
        ledColor,
      };
    } else if (comp.catalogId === 'display-7seg-bcd4') {
      const ledColor = resolveSevenSegColor(
        comp.iotConfig?.segmentColor,
        comp.params15.sevenSegColor ?? comp.params15.ledColor
      );
      const pinList = ['A', 'B', 'C', 'D'] as const;
      const anyConnected = pinList.some((p) => {
        const net = comp.pins[p];
        return Boolean(net && !net.startsWith('FLOAT_') && connectedNetSet.has(net));
      });
      if (burned || !anyConnected) {
        sevenSegStates[comp.id] = {
          a: 0,
          b: 0,
          c: 0,
          d: 0,
          e: 0,
          f: 0,
          g: 0,
          dp: 0,
          digitChar: ' ',
          ledColor,
        };
      } else {
        const bitVal = (p: 'A' | 'B' | 'C' | 'D') => {
          const net = comp.pins[p];
          if (!net || net.startsWith('FLOAT_') || !connectedNetSet.has(net)) return 0;
          return (dcFrame.nodeVoltagesV[net] ?? 0) >= 2.0 ? 1 : 0;
        };
        const nibble = bitVal('A') | (bitVal('B') << 1) | (bitVal('C') << 2) | (bitVal('D') << 3);
        const [a, b, c, d, e, f, g] = BCD4_HEX_PATTERNS[nibble] ?? [0, 0, 0, 0, 0, 0, 0];
        sevenSegStates[comp.id] = {
          a,
          b,
          c,
          d,
          e,
          f,
          g,
          dp: 0,
          digitChar: BCD4_HEX_CHARS[nibble] ?? ' ',
          ledColor,
        };
      }
    } else if (comp.catalogId === 'led-rgb-5mm') {
      const pCur = dcFrame.componentMetrics[comp.id]?.pinCurrentsA ?? {};
      const normCh = (ch: string) => {
        if (burned) return 0;
        const cur = pCur[ch] ?? 0;
        return cur > 0.0003 ? Number(Math.min(1, cur / 0.015).toFixed(3)) : 0;
      };
      const r = normCh('R');
      const g = normCh('G');
      const b = normCh('B');
      const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
      rgbLedStates[comp.id] = {
        r,
        g,
        b,
        hexColor: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
      };
    } else if (comp.catalogId === 'motor-dc-fa130' || comp.catalogId === 'motor-dc-tt-gearbox') {
      const isTt = comp.catalogId === 'motor-dc-tt-gearbox';
      // Mechanical inertia integrates signed AVERAGE voltage (not AC/PWM peak!) so 60Hz AC -> ~0 RPM and 10% PWM -> ~10% RPM!
      const useMeanTr = transientSamples > 0 && compAvgV[comp.id] !== undefined;
      const vMot = burned
        ? 0
        : useMeanTr
          ? (compAvgV[comp.id] ?? 0) / transientSamples
          : (dcFrame.componentMetrics[comp.id]?.voltageV ?? 0);
      const iMot = burned ? 0 : (compTelemetry[comp.id]?.currentA ?? 0);
      const breakawayV = isTt ? 0.6 : 0.4;
      const rpmPerVolt = isTt ? 200 / 6 : 2000;
      const maxRpm = isTt ? 320 : 18_000;
      const nomRpm = isTt ? 200 : 12_000;
      const rpm =
        Math.abs(vMot) < breakawayV ? 0 : Math.max(-maxRpm, Math.min(maxRpm, vMot * rpmPerVolt));
      const direction: -1 | 0 | 1 = rpm > 0.5 ? 1 : rpm < -0.5 ? -1 : 0;
      const prevAngle = prevResult?.motorStates?.[comp.id]?.shaftAngleRad ?? 0;
      const nextAngle =
        (prevAngle + (rpm / 60) * Math.PI * 2 * Math.max(0.001, dtSec)) % (Math.PI * 2000);
      motorStates[comp.id] = {
        voltageV: Number(vMot.toFixed(3)),
        currentA: Number(iMot.toFixed(4)),
        rpm: Math.round(rpm),
        nominalRpm: nomRpm,
        direction,
        shaftAngleRad: Number(nextAngle.toFixed(4)),
        motorKind: isTt ? 'dc-gearbox' : 'dc-brushed',
        stalled: !burned && Math.abs(vMot) >= 0.05 && Math.abs(vMot) < breakawayV,
      };
    } else if (isCoolingFanCatalogId(comp.catalogId)) {
      const fanSpec = COOLING_FAN_SPECS[comp.catalogId];
      // BLDC fan controller & rotor respond to signed average DC voltage (zero on symmetric AC!)
      const useMeanTr = transientSamples > 0 && compAvgV[comp.id] !== undefined;
      const vMot = burned
        ? 0
        : useMeanTr
          ? (compAvgV[comp.id] ?? 0) / transientSamples
          : (dcFrame.componentMetrics[comp.id]?.voltageV ?? 0);
      const iMot = burned ? 0 : (compTelemetry[comp.id]?.currentA ?? 0);
      const fanRes = computeCoolingFanRpm(comp.catalogId, vMot, burned);
      const direction: -1 | 0 | 1 = fanRes.running ? 1 : 0;
      const prevAngle = prevResult?.motorStates?.[comp.id]?.shaftAngleRad ?? 0;
      const nextAngle =
        (prevAngle + (fanRes.rpm / 60) * Math.PI * 2 * Math.max(0.001, dtSec)) % (Math.PI * 2000);
      motorStates[comp.id] = {
        voltageV: Number(vMot.toFixed(3)),
        currentA: Number(iMot.toFixed(4)),
        rpm: fanRes.rpm,
        nominalRpm: fanSpec.ratedRpm,
        direction,
        shaftAngleRad: Number(nextAngle.toFixed(4)),
        motorKind: 'bldc-fan',
        stalled: fanRes.stalled,
      };
    } else if (comp.catalogId === 'motor-stepper-28byj48') {
      const comNet = comp.pins['COM'];
      const vCom = comNet && !comNet.startsWith('FLOAT_') ? (dcFrame.nodeVoltagesV[comNet] ?? 0) : 0;
      const phasePins = ['IN1', 'IN2', 'IN3', 'IN4'] as const;
      let mask = 0;
      let maxCoilV = 0;
      if (!burned && comNet && !comNet.startsWith('FLOAT_')) {
        for (let k = 0; k < 4; k++) {
          const pNet = comp.pins[phasePins[k]];
          if (!pNet || pNet.startsWith('FLOAT_')) continue;
          const dv = Math.abs(vCom - (dcFrame.nodeVoltagesV[pNet] ?? vCom));
          if (dv > maxCoilV) maxCoilV = dv;
          if (dv >= 2.2) mask |= 1 << k;
        }
      }
      const prevSt = prevResult?.motorStates?.[comp.id];
      const prevSteps = prevSt?.stepperStepCount ?? 0;
      const curSlot = STEPPER_MASK_TO_SLOT[mask];
      // Permanent-magnet detent holds the rotor's mechanical magnetic slot across brief dead-times
      const rotorSlot = ((prevSteps % 8) + 8) % 8;
      let nextSteps = prevSteps;
      let deltaSlots = 0;
      if (curSlot !== undefined) {
        const rawDiff = ((curSlot - rotorSlot + 12) % 8) - 4;
        if (rawDiff !== 0 && Math.abs(rawDiff) <= 2) {
          deltaSlots = rawDiff;
          nextSteps = prevSteps + rawDiff;
        } else if (prevSteps === 0 && (prevSt?.stepperPhaseMask ?? 0) === 0 && curSlot !== 0) {
          // Initial alignment snap when energizing first coil from rest
          deltaSlots = curSlot <= 4 ? curSlot : curSlot - 8;
          nextSteps = deltaSlots;
        }
      }
      const direction: -1 | 0 | 1 =
        deltaSlots !== 0
          ? deltaSlots > 0
            ? 1
            : -1
          : mask !== 0
            ? (prevSt?.direction ?? 0)
            : 0;
      const angleDeg = nextSteps * STEPPER_HALF_STEP_DEG;
      const targetAngleRad = (angleDeg * Math.PI) / 180;
      const instRpm =
        deltaSlots !== 0
          ? Math.round(((deltaSlots * STEPPER_HALF_STEP_DEG) / 360 / Math.max(0.01, dtSec)) * 60)
          : 0;
      motorStates[comp.id] = {
        voltageV: Number(maxCoilV.toFixed(3)),
        currentA: Number((burned ? 0 : (compTelemetry[comp.id]?.currentA ?? 0)).toFixed(4)),
        rpm: instRpm,
        nominalRpm: 15,
        direction,
        shaftAngleRad: Number(targetAngleRad.toFixed(4)),
        targetAngleRad: Number(targetAngleRad.toFixed(4)),
        motorKind: 'stepper-unipolar',
        stepperPhaseMask: mask,
        stepperStepCount: nextSteps,
        stepperAngleDeg: Number(angleDeg.toFixed(3)),
      };
    }
  }

  // Synthesize exact real-physics BlackBoxRuntimeSnapshot & live 3D PCB LED / RGB / 7-Segment visuals
  // from solved internal MNA + Digital Logic subcircuits (and strip private `::` keys from top-level maps!)
  if (expandedPcbModules.length > 0) {
    for (const exp of expandedPcbModules) {
      const parentId = exp.parentComp.id;
      const vccNet = exp.stitchedExternalNets['VCC'];
      const gndNet = exp.stitchedExternalNets['GND'];
      const vPos = vccNet ? (dcFrame.nodeVoltagesV[vccNet] ?? 0) : 0;
      const vNeg = gndNet ? (dcFrame.nodeVoltagesV[gndNet] ?? 0) : 0;
      const vSup = vPos - vNeg;

      let totalPowerW = 0;
      let maxSubCurrentA = 0;
      let maxSubTempC = AMBIENT_TEMP_C;
      let maxSubVoltageV = Math.abs(vSup);

      const leds: Record<string, number> = {};
      const rgbLeds: Record<string, { r: number; g: number; b: number }> = {};
      const sevenSegs: Record<string, SavedPcbSevenSegVisual> = {};
      let hasAnyVisual = false;

      for (const subItem of exp.subCompIds) {
        const subTel = compTelemetry[subItem.subId];
        const dcSubM = dcFrame.componentMetrics[subItem.subId];
        if (subTel) {
          totalPowerW += Math.max(0, subTel.powerW);
          if (Math.abs(subTel.currentA) > maxSubCurrentA) maxSubCurrentA = Math.abs(subTel.currentA);
          if (subTel.tempC > maxSubTempC) maxSubTempC = subTel.tempC;
          if (Math.abs(subTel.voltageV) > maxSubVoltageV) maxSubVoltageV = Math.abs(subTel.voltageV);
        }

        const cid = subItem.catalogId;
        if (cid.startsWith('led-') && cid !== 'led-rgb-5mm') {
          hasAnyVisual = true;
          // For slow human-visible NE555 blinkers on a saved PCB, use live instantaneous DC brightness so LED physically blinks!
          const liveB =
            exp.hasSlowOscillator && dcSubM !== undefined
              ? dcSubM.ledBrightness
              : (subTel?.ledBrightness ?? 0);
          leds[subItem.fpId] = Number(Math.max(0, Math.min(1, liveB)).toFixed(3));
        } else if (cid === 'led-rgb-5mm') {
          hasAnyVisual = true;
          const rgb = rgbLedStates[subItem.subId];
          rgbLeds[subItem.fpId] = rgb ? { r: rgb.r, g: rgb.g, b: rgb.b } : { r: 0, g: 0, b: 0 };
        } else if (cid === 'display-7seg-5161as' || cid === 'display-7seg-bcd4') {
          hasAnyVisual = true;
          const seg = sevenSegStates[subItem.subId];
          if (seg) {
            const maxB = Math.max(seg.a, seg.b, seg.c, seg.d, seg.e, seg.f, seg.g, seg.dp);
            const parsedDigit = /^[0-9]$/.test(seg.digitChar) ? Number(seg.digitChar) : null;
            sevenSegs[subItem.fpId] = {
              a: seg.a > 0.15,
              b: seg.b > 0.15,
              c: seg.c > 0.15,
              d: seg.d > 0.15,
              e: seg.e > 0.15,
              f: seg.f > 0.15,
              g: seg.g > 0.15,
              dp: seg.dp > 0.15,
              brightness: Number(Math.max(0, Math.min(1, maxB)).toFixed(3)),
              digit: maxB > 0.15 ? parsedDigit : null,
            };
          } else {
            sevenSegs[subItem.fpId] = {
              a: false,
              b: false,
              c: false,
              d: false,
              e: false,
              f: false,
              g: false,
              dp: false,
              brightness: 0,
              digit: null,
            };
          }
        }

        // Remove internal subcircuit helper IDs from top-level workbench telemetry maps
        delete compTelemetry[subItem.subId];
        delete sevenSegStates[subItem.subId];
        delete rgbLedStates[subItem.subId];
        delete motorStates[subItem.subId];
        delete icLogicStates[subItem.subId];
      }

      const pinLevels: Record<string, 0 | 1> = {};
      for (const p of exp.def.pins) {
        const net = exp.stitchedExternalNets[p.id];
        pinLevels[p.id] = net && (dcFrame.nodeVoltagesV[net] ?? 0) >= 2.0 ? 1 : 0;
      }

      const dcRailPowered = Boolean(vccNet && gndNet && vSup >= 1.8 && Math.abs(vNeg) <= 2.5);
      const signalEnergized = !vccNet && (totalPowerW > 1e-4 || maxSubVoltageV >= 0.8);
      const powered = dcRailPowered || signalEnergized;
      const vccDisplay = Number(Math.max(0, dcRailPowered ? vSup : maxSubVoltageV).toFixed(2));

      blackboxStates[parentId] = {
        powered,
        vccV: powered ? vccDisplay : 0,
        pinLevels,
        statusTextEn: powered
          ? `${exp.def.partCode}: ACTIVE (Real MNA · ${vccDisplay.toFixed(1)}V · ${(totalPowerW * 1000).toFixed(1)} mW)`
          : `${exp.def.partCode}: UNPOWERED`,
        statusTextFa: powered
          ? `${exp.def.partCode}: فعال (شبیه‌سازی واقعی · ${vccDisplay.toFixed(1)}V · ${(totalPowerW * 1000).toFixed(1)} mW)`
          : `${exp.def.partCode}: بدون تغذیه`,
        ...(hasAnyVisual ? { pcbVisuals: { leds, rgbLeds, sevenSegs } } : {}),
      };

      // Update parent PCB aggregate telemetry so inspector & FLIR display real electrical power & temperature!
      if (compTelemetry[parentId]) {
        const aggI = Math.abs(vSup) > 0.05 ? totalPowerW / Math.abs(vSup) : maxSubCurrentA;
        compTelemetry[parentId] = {
          ...compTelemetry[parentId],
          voltageV: Number((dcRailPowered ? vSup : maxSubVoltageV).toFixed(4)),
          currentA: Number(aggI.toFixed(6)),
          powerW: Number(totalPowerW.toFixed(5)),
          tempC: Number(maxSubTempC.toFixed(2)),
          thermalStress: Number(Math.min(0.85, Math.max(0, (maxSubTempC - AMBIENT_TEMP_C) / 110)).toFixed(3)),
        };
      }
    }
  }

  // ---- ROLLS MU118 MULTIMETER LIVE MEASUREMENT (All 9 Real Modes!) ----
  const dmmTelemetry = computeDmmMeasurement(
    multimeter,
    dmmRedNet,
    dmmBlackNet,
    dcFrame.nodeVoltagesV,
    transientWaveforms,
    allNets,
    internalComps,
    groundNet,
    [
      ...dcSources,
      ...makeIotSources(iotEval.pinDrives),
      ...makeIotSources(digitalPinDrives),
      ...makeIotSources(blackboxPinDrives),
      ...makeIotSources(extraPinDrives),
    ],
    dcFrame.componentMetrics,
    iotEval.relayContacts,
    dmmDcaShuntActive ? -(dcFrame.sourceCurrentsA['dmm-dca-shunt'] ?? 0) : null
  );

  const nextCapVoltagesV: Record<string, number> = {};
  const nextIndCurrentsA: Record<string, number> = {};
  const nextCapVoltagesPrev2V: Record<string, number> = {};
  const nextIndCurrentsPrev2A: Record<string, number> = {};
  const nextTimer555High: Record<string, boolean> = {};
  const nextThyristorLatched: Record<string, -1 | 0 | 1> = {};
  const nextPtcTripped: Record<string, boolean> = {};
  const nextRelayEnergized: Record<string, boolean> = {};
  const barGraphStates: Record<string, BarGraphVisualState> = {};
  const peltierStates: Record<string, PeltierVisualState> = {};
  const speakerStates: Record<string, SpeakerVisualState> = {};
  const relayStates: Record<string, RelayVisualState> = {};
  const antDriveInputs: Record<string, { vPeak: number; vRms: number; freqHz: number }> = {};
  const paramsByIdForRf: Record<string, ComponentParameters15> = {};

  for (const ic of internalComps) {
    if (ic.burnedOut) continue;
    const met = dcFrame.componentMetrics[ic.id];
    const isPcbSub = ic.id.includes('::');
    if (isPcbSub) {
      if (ic.catalogId === 'relay-spdt-5v') {
        nextRelayEnergized[ic.id] = (met?.ledBrightness ?? 0) > 0.5;
      } else if (ic.catalogId === 'fuse-ptc-rxef050') {
        nextPtcTripped[ic.id] = (met?.ledBrightness ?? 0) > 0.5;
      }
      continue;
    }
    const tel = compTelemetry[ic.id];
    if (ic.catalogId === 'display-led-bargraph-10') {
      const pCur = met?.pinCurrentsA ?? {};
      const segs: number[] = [];
      for (let s = 0; s < 10; s++) {
        const cur = pCur[`A${s}`] ?? 0;
        segs.push(cur > 0.0003 ? Number(Math.min(1, Math.pow((cur - 0.0003) / 0.01, 0.65)).toFixed(3)) : 0);
      }
      barGraphStates[ic.id] = { segments: segs };
    } else if (ic.catalogId === 'thermal-peltier-tec1') {
      peltierStates[ic.id] = computePeltierThermalState(
        met?.voltageV ?? 0,
        met?.currentA ?? 0,
        AMBIENT_TEMP_C
      );
    } else if (ic.catalogId === 'audio-speaker-8ohm') {
      const rmsI = Math.abs(tel?.currentA ?? met?.currentA ?? 0);
      const peakI = Math.max(rmsI, Math.abs(met?.currentA ?? 0));
      speakerStates[ic.id] = {
        rmsCurrentA: Number(rmsI.toFixed(4)),
        peakCurrentA: Number(peakI.toFixed(4)),
        freqHz: acSource.power && acSource.outputEnabled ? acSource.freqHz : 440,
        excursionNorm: Number(Math.min(1, peakI / 0.25).toFixed(3)),
      };
    } else if (ic.catalogId === 'relay-spdt-5v' || ic.catalogId === 'relay-ssr-dip4') {
      const energized = (met?.ledBrightness ?? 0) > 0.5;
      relayStates[ic.id] = {
        energized,
        coilCurrentA: Number(Math.abs(met?.currentA ?? 0).toFixed(4)),
      };
      if (ic.catalogId === 'relay-spdt-5v') nextRelayEnergized[ic.id] = energized;
    } else if (ic.catalogId === 'fuse-ptc-rxef050') {
      nextPtcTripped[ic.id] = (met?.ledBrightness ?? 0) > 0.5;
    } else if (isAntennaCatalogId(ic.catalogId)) {
      paramsByIdForRf[ic.id] = ic.params15;
      const p0Key = ic.catalogId === 'ant-dipole-mini' ? 'FEED_A' : ic.catalogId === 'ant-ferrite-loopstick' ? 'A' : 'SIG';
      const p1Key = ic.catalogId === 'ant-dipole-mini' ? 'FEED_B' : ic.catalogId === 'ant-ferrite-loopstick' ? 'B' : 'GND';
      const n0 = ic.pins[p0Key];
      const n1 = ic.pins[p1Key];
      const wf0 = n0 ? transientWaveforms[n0] : undefined;
      const wf1 = n1 ? transientWaveforms[n1] : undefined;
      let vPeak = Math.abs(met?.voltageV ?? 0);
      let vRms = vPeak;
      let freqHz = 0;
      if (wf0 && wf0.voltagesV.length > 4) {
        let minV = Infinity;
        let maxV = -Infinity;
        let sumSq = 0;
        const len = wf0.voltagesV.length;
        for (let k = 0; k < len; k++) {
          const d = wf0.voltagesV[k] - (wf1?.voltagesV[k] ?? 0);
          if (d < minV) minV = d;
          if (d > maxV) maxV = d;
          sumSq += d * d;
        }
        const acHalf = (maxV - minV) * 0.5;
        if (acHalf > 0.005) {
          vPeak = acHalf;
          vRms = Math.sqrt(sumSq / len);
          freqHz = acSource.power && acSource.outputEnabled ? acSource.freqHz : 1000;
        }
      }
      antDriveInputs[ic.id] = { vPeak, vRms, freqHz };
    }
  }

  const rfAntennaEval = computeWorkbenchRfAntennas({
    components,
    modules,
    compVoltagesV: antDriveInputs,
    paramsById: paramsByIdForRf,
  });

  // Scientific EM / E / H Field Physics (antennas, coils, transformers, relays, powered ESP32 Wi-Fi & RFID NFC)
  let hasEmCapableComp = false;
  const emPinNets: Record<string, Record<string, string>> = {};
  const emDcCurrentsById: Record<string, number> = {};
  const emParamsById: Record<string, ComponentParameters15> = {};
  for (let i = 0; i < internalComps.length; i++) {
    const ic = internalComps[i];
    if (ic.burnedOut || ic.id.includes('::')) continue;
    const cid = ic.catalogId;
    if (
      isAntennaCatalogId(cid) ||
      cid.startsWith('ind-') ||
      cid.startsWith('xfmr-') ||
      cid === 'relay-spdt-5v' ||
      cid === 'module-relay-1ch' ||
      cid === 'esp32-devkit-v1' ||
      cid === 'rfid-rc522'
    ) {
      hasEmCapableComp = true;
      emPinNets[ic.id] = ic.pins;
      emDcCurrentsById[ic.id] = dcFrame.componentMetrics[ic.id]?.currentA ?? 0;
      emParamsById[ic.id] = ic.params15;
    }
  }
  const emFieldEval = hasEmCapableComp
    ? computeWorkbenchEmField({
        components,
        modules,
        compTelemetry,
        rfAntennaTelemetry: rfAntennaEval.telemetry,
        iotTelemetry: iotEval.telemetry,
        relayStates,
        transientWaveforms,
        compPinNets: emPinNets,
        dcCurrentsById: emDcCurrentsById,
        acTelemetry: {
          actualVrms: Number(acActualVrms.toFixed(2)),
          actualIrms: Number(acActualIrms.toFixed(4)),
          active: Boolean(acSource.power && acSource.outputEnabled),
        },
        acFreqHz: acSource.freqHz,
        paramsById: emParamsById,
      })
    : { emitters: [], links: [] };

  for (const rc of reactiveComps) {
    if (compTelemetry[rc.id]?.burnedOut) continue;
    if (rc.catalogId.startsWith('cap-')) {
      nextCapVoltagesV[rc.id] = Number((postSolveHistory.capPrevV.get(rc.id) ?? 0).toFixed(6));
      const v2 = postSolveHistory.capPrevV2?.get(rc.id);
      if (v2 !== undefined && Number.isFinite(v2)) nextCapVoltagesPrev2V[rc.id] = Number(v2.toFixed(6));
    } else {
      nextIndCurrentsA[rc.id] = Number((postSolveHistory.indPrevI.get(rc.id) ?? 0).toFixed(7));
      const i2 = postSolveHistory.indPrevI2?.get(rc.id);
      if (i2 !== undefined && Number.isFinite(i2)) nextIndCurrentsPrev2A[rc.id] = Number(i2.toFixed(7));
    }
  }
  for (const ic of internalComps) {
    if (!ic.burnedOut && ic.catalogId === 'ic-ne555' && !ic.ne555IsAstable) {
      const hi = postSolveHistory.timer555High.get(ic.id);
      if (hi !== undefined) nextTimer555High[ic.id] = hi;
    }
    if (
      !ic.burnedOut &&
      (ic.catalogId === 'scr-bt151' ||
        ic.catalogId === 'triac-bta16' ||
        ic.catalogId === 'diode-diac-db3')
    ) {
      const dir = postSolveHistory.thyristorLatched?.get(ic.id);
      if (dir !== undefined) nextThyristorLatched[ic.id] = dir;
    }
  }

  return {
    simTimeS,
    converged: dcFrame.converged,
    iterations: dcFrame.iterations,
    fidelity: globalFidelity,
    nodeVoltagesV: dcFrame.nodeVoltagesV,
    components: compTelemetry,
    activePowerShorts,
    newlyBurnedIds,
    transientWaveforms,
    transientCacheHit,
    reactiveState: {
      capVoltagesV: nextCapVoltagesV,
      indCurrentsA: nextIndCurrentsA,
      capVoltagesPrev2V: nextCapVoltagesPrev2V,
      indCurrentsPrev2A: nextIndCurrentsPrev2A,
      prevStepDtS: postSolveHistory.prevDtS,
      timer555High: nextTimer555High,
      thyristorLatched: nextThyristorLatched,
      ptcTripped: nextPtcTripped,
      relayEnergized: nextRelayEnergized,
      activeTransient: liveReactiveActive,
    },
    iotTelemetry: iotEval.telemetry,
    sevenSegStates,
    rgbLedStates,
    motorStates,
    icLogicStates,
    blackboxStates,
    barGraphStates,
    peltierStates,
    speakerStates,
    relayStates,
    rfAntennaTelemetry: rfAntennaEval.telemetry,
    emFieldEmitters: emFieldEval.emitters,
    emCouplingLinks: emFieldEval.links,
    psuTelemetry: {
      ch1ActualV: Number(ch1ActualV.toFixed(3)),
      ch1ActualA: Number(ch1ActualA.toFixed(4)),
      ch1Mode,
      ch2ActualV: Number(ch2ActualV.toFixed(3)),
      ch2ActualA: Number(ch2ActualA.toFixed(4)),
      ch2Mode,
      shortActive: ch1Mode === 'SHORT' || ch2Mode === 'SHORT',
    },
    acTelemetry: {
      actualVrms: Number(acActualVrms.toFixed(2)),
      actualIrms: Number(acActualIrms.toFixed(4)),
      ocpShort: acOcpShort,
      active: Boolean(acSource.power && acSource.outputEnabled),
    },
    dmmTelemetry,
  };
}

function formatFrequencyHz(freqHz: number): { value: number; unit: string; formatted: string } {
  const sign = freqHz < 0 ? '-' : '';
  const abs = Math.abs(freqHz);
  if (abs >= 1e6) {
    return { value: Number((freqHz / 1e6).toFixed(3)), unit: 'MHz', formatted: `${sign}${(abs / 1e6).toFixed(3)} MHz` };
  }
  if (abs >= 1e3) {
    return { value: Number((freqHz / 1e3).toFixed(3)), unit: 'kHz', formatted: `${sign}${(abs / 1e3).toFixed(3)} kHz` };
  }
  return { value: Number(freqHz.toFixed(2)), unit: 'Hz', formatted: `${sign}${abs.toFixed(1)} Hz` };
}

interface DmmRangeSpec {
  max: number;
  scale: number;
  decimals: number;
  unit: string;
}

const DMM_MANUAL_RANGES: Record<Exclude<MultimeterState['mode'], 'OFF'>, readonly DmmRangeSpec[]> = {
  DCV: [
    { max: 4, scale: 1, decimals: 3, unit: 'V' },
    { max: 40, scale: 1, decimals: 2, unit: 'V' },
    { max: 400, scale: 1, decimals: 1, unit: 'V' },
    { max: 600, scale: 1, decimals: 1, unit: 'V' },
  ],
  ACV: [
    { max: 4, scale: 1, decimals: 3, unit: 'Vrms' },
    { max: 40, scale: 1, decimals: 2, unit: 'Vrms' },
    { max: 400, scale: 1, decimals: 1, unit: 'Vrms' },
    { max: 600, scale: 1, decimals: 1, unit: 'Vrms' },
  ],
  mV: [
    { max: 40, scale: 1, decimals: 2, unit: 'mV' },
    { max: 400, scale: 1, decimals: 1, unit: 'mV' },
    { max: 2000, scale: 1, decimals: 1, unit: 'mV' },
    { max: 4000, scale: 1, decimals: 1, unit: 'mV' },
  ],
  DCA: [
    { max: 0.004, scale: 1000, decimals: 3, unit: 'mA' },
    { max: 0.04, scale: 1000, decimals: 2, unit: 'mA' },
    { max: 0.4, scale: 1000, decimals: 1, unit: 'mA' },
    { max: 10.0, scale: 1, decimals: 3, unit: 'A' },
  ],
  OHM: [
    { max: 400, scale: 1, decimals: 1, unit: 'Ω' },
    { max: 4000, scale: 1e-3, decimals: 3, unit: 'kΩ' },
    { max: 400_000, scale: 1e-3, decimals: 1, unit: 'kΩ' },
    { max: 40_000_000, scale: 1e-6, decimals: 2, unit: 'MΩ' },
  ],
  CONT: [
    { max: 400, scale: 1, decimals: 1, unit: 'Ω' },
    { max: 4000, scale: 1e-3, decimals: 3, unit: 'kΩ' },
    { max: 40_000, scale: 1e-3, decimals: 2, unit: 'kΩ' },
    { max: 400_000, scale: 1e-3, decimals: 1, unit: 'kΩ' },
  ],
  DIODE: [
    { max: 2.0, scale: 1, decimals: 3, unit: 'V' },
    { max: 3.3, scale: 1, decimals: 3, unit: 'V' },
    { max: 3.3, scale: 1, decimals: 3, unit: 'V' },
    { max: 3.3, scale: 1, decimals: 3, unit: 'V' },
  ],
  HZ: [
    { max: 100, scale: 1, decimals: 2, unit: 'Hz' },
    { max: 10_000, scale: 1e-3, decimals: 3, unit: 'kHz' },
    { max: 1_000_000, scale: 1e-3, decimals: 2, unit: 'kHz' },
    { max: 10_000_000, scale: 1e-6, decimals: 3, unit: 'MHz' },
  ],
};

/**
 * Canonical ROLLS MU118 value formatter (shared by live readout, MIN/MAX tracker & 3D LCD).
 * Input `siValue` is in canonical mode base unit:
 * - DCV / ACV / DIODE: Volts (`V`)
 * - mV: Millivolts (`mV`)
 * - DCA: Amperes (`A`)
 * - OHM / CONT: Ohms (`Ω`)
 * - HZ: Hertz (`Hz`)
 */
export function formatDmmValueForMode(
  mode: MultimeterState['mode'],
  siValue: number,
  autoRange = true,
  manualRangeIdx = 0
): { value: number; unit: string; formatted: string; overload: boolean } {
  if (mode === 'OFF' || !Number.isFinite(siValue)) {
    return { value: 0, unit: '', formatted: mode === 'OFF' ? 'OFF' : 'OL', overload: mode !== 'OFF' };
  }

  if (!autoRange) {
    const table = DMM_MANUAL_RANGES[mode];
    const spec = table[Math.max(0, Math.min(table.length - 1, manualRangeIdx))];
    const ol = Math.abs(siValue) > spec.max;
    const scaled = siValue * spec.scale;
    return {
      value: Number(siValue.toFixed(mode === 'DCA' ? 6 : 4)),
      unit: spec.unit,
      formatted: ol ? 'OL' : `${scaled.toFixed(spec.decimals)} ${spec.unit}`,
      overload: ol,
    };
  }

  if (mode === 'DCV') {
    const ol = Math.abs(siValue) > 600;
    return {
      value: Number(siValue.toFixed(4)),
      unit: 'V',
      formatted: ol ? 'OL' : formatEngineeringValue(siValue, 'V'),
      overload: ol,
    };
  }
  if (mode === 'mV') {
    const ol = Math.abs(siValue) > 4000;
    return {
      value: Number(siValue.toFixed(2)),
      unit: 'mV',
      formatted: ol ? 'OL' : `${siValue.toFixed(1)} mV`,
      overload: ol,
    };
  }
  if (mode === 'ACV') {
    const ol = Math.abs(siValue) > 600;
    return {
      value: Number(siValue.toFixed(4)),
      unit: 'Vrms',
      formatted: ol ? 'OL' : `${siValue.toFixed(3)} Vrms`,
      overload: ol,
    };
  }
  if (mode === 'HZ') {
    const ol = Math.abs(siValue) > 10e6;
    const fmt = formatFrequencyHz(siValue);
    return {
      value: Number(siValue.toFixed(2)),
      unit: fmt.unit,
      formatted: ol ? 'OL' : fmt.formatted,
      overload: ol,
    };
  }
  if (mode === 'DCA') {
    const ol = Math.abs(siValue) > 10.0;
    if (Math.abs(siValue) < 1.0) {
      const mA = siValue * 1000;
      return {
        value: Number(siValue.toFixed(6)),
        unit: 'mA',
        formatted: ol ? 'OL' : `${mA.toFixed(2)} mA`,
        overload: ol,
      };
    }
    return {
      value: Number(siValue.toFixed(4)),
      unit: 'A',
      formatted: ol ? 'OL' : `${siValue.toFixed(3)} A`,
      overload: ol,
    };
  }
  if (mode === 'DIODE') {
    const ol = Math.abs(siValue) > 3.3;
    return {
      value: Number(siValue.toFixed(3)),
      unit: 'V',
      formatted: ol ? 'OL' : `${siValue.toFixed(3)} V`,
      overload: ol,
    };
  }
  // OHM / CONT
  const ol = Math.abs(siValue) > 40e6;
  const sign = siValue < 0 ? '-' : '';
  const absR = Math.abs(siValue);
  const absFmt = formatResistance(absR);
  const resUnit = absR >= 1e6 ? 'MΩ' : absR >= 1e3 ? 'kΩ' : 'Ω';
  return {
    value: Number(siValue.toFixed(2)),
    unit: resUnit,
    formatted: ol ? 'OL' : `${sign}${absFmt}`,
    overload: ol,
  };
}

/** Return the active bargraph full-scale in canonical base SI units for a DMM mode & range */
export function getDmmBargraphFullScale(
  mode: MultimeterState['mode'],
  liveReading: number | null,
  autoRange = true,
  manualRangeIdx = 0
): number {
  if (mode === 'OFF') return 1;
  if (!autoRange) {
    const table = DMM_MANUAL_RANGES[mode];
    return table[Math.max(0, Math.min(table.length - 1, manualRangeIdx))].max;
  }
  const abs = Math.abs(liveReading ?? 0);
  switch (mode) {
    case 'OHM':
    case 'CONT':
      return abs <= 400 ? 400 : abs <= 4000 ? 4000 : abs <= 400_000 ? 400_000 : 40_000_000;
    case 'mV':
      return abs <= 400 ? 400 : 4000;
    case 'DCA':
      return abs <= 0.04 ? 0.04 : abs <= 0.4 ? 0.4 : abs <= 2.0 ? 2.0 : 10.0;
    case 'HZ':
      return abs <= 1000 ? 1000 : abs <= 100_000 ? 100_000 : 10_000_000;
    case 'DIODE':
      return 3.3;
    case 'DCV':
    case 'ACV':
    default:
      return abs <= 4 ? 4 : abs <= 40 ? 40 : 600;
  }
}

function computeDmmMeasurement(
  dmm: MultimeterState,
  redNet: string | null,
  blackNet: string | null,
  dcVoltages: Record<string, number>,
  transientWaves: Record<string, NetTransientWaveform>,
  allNets: string[],
  components: InternalComponent[],
  groundNet: string,
  activeDcSources: InternalVoltageSource[],
  _componentMetrics: Record<string, { voltageV: number; currentA: number; powerW: number; ledBrightness: number }>,
  relayContacts: IotMnaRelayContact[],
  mainShuntCurrentA: number | null = null
): LiveSimulationResult['dmmTelemetry'] {
  if (!dmm.power || dmm.mode === 'OFF') {
    return { value: null, rawValue: null, unit: '', formatted: 'OFF', overload: false, continuityBeep: false };
  }
  const autoRange = dmm.autoRange ?? true;
  const manualRangeIdx = dmm.manualRangeIdx ?? 0;
  const relOffset = dmm.relActive && typeof dmm.relReference === 'number' ? dmm.relReference : 0;

  if (!redNet || !blackNet) {
    const isOpenOl = dmm.mode === 'OHM' || dmm.mode === 'CONT' || dmm.mode === 'DIODE';
    const unit =
      dmm.mode === 'OHM' || dmm.mode === 'CONT'
        ? 'Ω'
        : dmm.mode === 'mV'
          ? 'mV'
          : dmm.mode === 'DCA'
            ? 'mA'
            : dmm.mode === 'HZ'
              ? 'Hz'
              : dmm.mode === 'ACV'
                ? 'Vrms'
                : 'V';
    return {
      value: isOpenOl ? null : 0,
      rawValue: isOpenOl ? null : 0,
      unit,
      formatted: isOpenOl ? 'OL' : `0.000 ${unit}`,
      overload: isOpenOl,
      continuityBeep: false,
    };
  }

  if (dmm.mode === 'DCV') {
    const rawV = (dcVoltages[redNet] ?? 0) - (dcVoltages[blackNet] ?? 0);
    const val = rawV - relOffset;
    const fmt = formatDmmValueForMode('DCV', val, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(rawV.toFixed(4)),
      continuityBeep: false,
    };
  }

  if (dmm.mode === 'mV') {
    const rawMv = ((dcVoltages[redNet] ?? 0) - (dcVoltages[blackNet] ?? 0)) * 1000;
    const valMv = rawMv - relOffset;
    const fmt = formatDmmValueForMode('mV', valMv, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(rawMv.toFixed(2)),
      continuityBeep: false,
    };
  }

  if (dmm.mode === 'ACV') {
    const wR = transientWaves[redNet];
    const wB = transientWaves[blackNet];
    let vRms = 0;
    if (wR || wB) {
      const len = Math.max(wR?.voltagesV.length ?? 0, wB?.voltagesV.length ?? 0);
      if (len > 0) {
        let mean = 0;
        const diffs = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const d = (wR?.voltagesV[i] ?? 0) - (wB?.voltagesV[i] ?? 0);
          diffs[i] = d;
          mean += d;
        }
        mean /= len;
        let sq = 0;
        for (let i = 0; i < len; i++) {
          const ac = diffs[i] - mean;
          sq += ac * ac;
        }
        vRms = Math.sqrt(sq / len);
      }
    }
    const val = vRms - relOffset;
    const fmt = formatDmmValueForMode('ACV', val, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(vRms.toFixed(4)),
      continuityBeep: false,
    };
  }

  if (dmm.mode === 'HZ') {
    const wR = transientWaves[redNet];
    const wB = transientWaves[blackNet];
    let freqHz = 0;
    const len = Math.max(wR?.voltagesV.length ?? 0, wB?.voltagesV.length ?? 0);
    if (len >= 6) {
      const times = wR?.timesS ?? wB?.timesS ?? [];
      let vmin = Infinity;
      let vmax = -Infinity;
      const diffs = new Float64Array(len);
      for (let i = 0; i < len; i++) {
        const d = (wR?.voltagesV[i] ?? 0) - (wB?.voltagesV[i] ?? 0);
        diffs[i] = d;
        if (d < vmin) vmin = d;
        if (d > vmax) vmax = d;
      }
      if (vmax - vmin > 0.15) {
        const mid = 0.5 * (vmax + vmin);
        const rises: number[] = [];
        for (let i = 1; i < len; i++) {
          if (diffs[i - 1] < mid && diffs[i] >= mid) {
            const dt = (times[i] ?? 0) - (times[i - 1] ?? 0);
            const frac = (mid - diffs[i - 1]) / Math.max(diffs[i] - diffs[i - 1], 1e-12);
            rises.push((times[i - 1] ?? 0) + frac * dt);
          }
        }
        if (rises.length >= 2) {
          const avgPeriod = (rises[rises.length - 1] - rises[0]) / (rises.length - 1);
          if (avgPeriod > 1e-9) freqHz = 1 / avgPeriod;
        } else if (wR?.periodS && wR.periodS > 1e-9) {
          freqHz = 1 / wR.periodS;
        } else if (wB?.periodS && wB.periodS > 1e-9) {
          freqHz = 1 / wB.periodS;
        }
      }
    }
    const valHz = dmm.relActive ? freqHz - relOffset : Math.max(0, freqHz);
    const fmt = formatDmmValueForMode('HZ', valHz, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(freqHz.toFixed(2)),
      continuityBeep: false,
    };
  }

  // Ensure both probe nets are explicitly present in the solver netlist (never collapse to -1/GND!)
  const probeAllNets =
    allNets.includes(redNet) && allNets.includes(blackNet)
      ? allNets
      : Array.from(new Set([...allNets, redNet, blackNet]));

  if (dmm.mode === 'DCA') {
    let iAmps = 0;
    if (redNet !== blackNet) {
      if (mainShuntCurrentA !== null && Number.isFinite(mainShuntCurrentA)) {
        // Real series ammeter shunt stamped directly inside the main MNA & PSU CC/SHORT pass!
        iAmps = mainShuntCurrentA;
      } else {
        const shuntSrc: InternalVoltageSource = {
          id: 'dmm-dca-shunt',
          posNet: redNet,
          negNet: blackNet,
          voltageV: 0,
          seriesR: 0.1,
        };
        const h: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
        const f = solveSingleMnaPoint(
          probeAllNets,
          groundNet,
          components,
          [...activeDcSources, shuntSrc],
          null,
          h,
          30,
          relayContacts
        );
        iAmps = -(f.sourceCurrentsA['dmm-dca-shunt'] ?? 0);
      }
    }
    // Note: when redNet === blackNet, zero current bypasses into the ammeter -> strictly 0.00 mA!
    const valA = iAmps - relOffset;
    const fmt = formatDmmValueForMode('DCA', valA, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(iAmps.toFixed(6)),
      continuityBeep: false,
    };
  }

  // Live-circuit safety check for unpowered resistance / continuity / diode test modes (OHM / CONT / DIODE)
  if (redNet !== blackNet) {
    const liveDcDiff = Math.abs((dcVoltages[redNet] ?? 0) - (dcVoltages[blackNet] ?? 0));
    let liveAcPeak = 0;
    const wR = transientWaves[redNet];
    const wB = transientWaves[blackNet];
    if (wR || wB) {
      const len = Math.max(wR?.voltagesV.length ?? 0, wB?.voltagesV.length ?? 0);
      for (let i = 0; i < len; i++) {
        const d = Math.abs((wR?.voltagesV[i] ?? 0) - (wB?.voltagesV[i] ?? 0));
        if (d > liveAcPeak) liveAcPeak = d;
      }
    }
    if (liveDcDiff > 0.25 || liveAcPeak > 0.25) {
      return {
        value: null,
        rawValue: null,
        unit: dmm.mode === 'DIODE' ? 'V' : 'Ω',
        formatted: 'OL LIVE',
        overload: true,
        continuityBeep: false,
      };
    }
  }

  if (dmm.mode === 'DIODE') {
    if (redNet === blackNet) {
      const val = 0 - relOffset;
      const fmt = formatDmmValueForMode('DIODE', val, autoRange, manualRangeIdx);
      return {
        ...fmt,
        rawValue: 0,
        continuityBeep: !dmm.relActive,
      };
    }
    // Standard 3.3 V / ~1 mA forward diode test current source (with live relay contacts!)
    const diodeProbe: InternalVoltageSource = {
      id: 'dmm-diode-probe',
      posNet: redNet,
      negNet: blackNet,
      voltageV: 3.3,
      seriesR: 2500.0,
    };
    const h: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
    const f = solveSingleMnaPoint(probeAllNets, blackNet, components, [diodeProbe], null, h, 35, relayContacts);
    const vDrop = (f.nodeVoltagesV[redNet] ?? 0) - (f.nodeVoltagesV[blackNet] ?? 0);
    const iTest = f.sourceCurrentsA['dmm-diode-probe'] ?? 0;
    if (iTest < 2e-5 || vDrop > 3.15) {
      return { value: null, rawValue: null, unit: 'V', formatted: 'OL', overload: true, continuityBeep: false };
    }
    const clampedV = Math.max(0, vDrop);
    const val = clampedV - relOffset;
    const fmt = formatDmmValueForMode('DIODE', val, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: Number(clampedV.toFixed(3)),
      continuityBeep: clampedV < 0.05,
    };
  }

  // OHM / CONT: inject 1 V / 100 Ω Thevenin probe on unpowered network (with live relay contacts!)
  if (redNet === blackNet) {
    const val = 0 - relOffset;
    const fmt = formatDmmValueForMode(dmm.mode, val, autoRange, manualRangeIdx);
    return {
      ...fmt,
      rawValue: 0,
      continuityBeep: dmm.mode === 'CONT',
    };
  }

  const probeSource: InternalVoltageSource = {
    id: 'dmm-ohm-probe',
    posNet: redNet,
    negNet: blackNet,
    voltageV: 1.0,
    seriesR: 100.0,
  };
  const h: ReactiveHistory = { capPrevV: new Map(), indPrevI: new Map(), timer555High: new Map() };
  const f = solveSingleMnaPoint(probeAllNets, blackNet, components, [probeSource], null, h, 25, relayContacts);
  const vMeasured = (f.nodeVoltagesV[redNet] ?? 0) - (f.nodeVoltagesV[blackNet] ?? 0);
  const iMeasured = f.sourceCurrentsA['dmm-ohm-probe'] ?? 0;

  if (Math.abs(iMeasured) < 1e-8) {
    return { value: null, rawValue: null, unit: 'Ω', formatted: 'OL', overload: true, continuityBeep: false };
  }
  const rMeasured = Math.max(0, vMeasured / iMeasured);
  if (rMeasured > 40e6) {
    return { value: null, rawValue: null, unit: 'Ω', formatted: 'OL', overload: true, continuityBeep: false };
  }
  const rDisplay = dmm.relActive ? rMeasured - relOffset : Math.max(0, rMeasured);
  const fmt = formatDmmValueForMode(dmm.mode, rDisplay, autoRange, manualRangeIdx);
  return {
    ...fmt,
    rawValue: Number(rMeasured.toFixed(2)),
    continuityBeep: dmm.mode === 'CONT' && rMeasured < 50,
  };
}

// ==================== LIVE RIGOL DS1054Z SIGNAL SOURCE PROVIDER ====================

export interface SimulationSignalSourceContext {
  getSimResult: () => LiveSimulationResult;
  getNetlist: () => CompiledNetlistResult;
  getFidelity: () => FidelityMode;
}

/**
 * Connects RIGOL DS1054Z directly to the live MNA simulation results:
 * - Disconnected probe -> realistic ~1.6 mVpp 0V thermal noise floor (NEVER fake waveforms!)
 * - 1 kHz CAL lug -> authentic 1 kHz 3.0 Vpp calibration square wave
 * - Breadboard hole -> TRUE simulated live waveform (DC level, AC sine/square/triangle,
 *   transformer stepped-down wave, rectified diode wave, NE555 pulse) + realistic physical noise!
 */
export function createSimulationSignalProvider(
  ctx: SimulationSignalSourceContext
): SignalSourceProvider {
  return {
    sampleChannel(
      channel: RigolChannelId,
      probeTarget: ProbeTarget | null,
      timeSpanS: number,
      sampleCount: number,
      nowS: number,
      netIdOverride?: string | null
    ): WaveformSampleFrame {
      const count = Math.max(16, sampleCount);
      const samplesV = new Float32Array(count);
      const safeTimeSpanS = Math.max(timeSpanS, 1e-12);
      const dt = safeTimeSpanS / count;
      const sampleRateHz = count / safeTimeSpanS;

      let seed = (channel * 1337 + Math.floor(nowS * 60) * 7919) | 0;
      const nextNoise = () => {
        seed = (seed * 1664525 + 1013904223) | 0;
        return ((seed >>> 16) / 65536 - 0.5) * 2;
      };

      // 1. Disconnected probe -> flat 0V front-end thermal noise floor
      if (!probeTarget || probeTarget.kind === 'disconnected') {
        let vmin = Infinity;
        let vmax = -Infinity;
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const v = nextNoise() * 0.0008;
          samplesV[i] = v;
          if (v < vmin) vmin = v;
          if (v > vmax) vmax = v;
          sum += v;
        }
        return {
          channel,
          connected: false,
          sourceLabel: 'OPEN (0 V)',
          samplesV,
          sampleRateHz,
          vpp: vmax - vmin,
          vavg: sum / count,
          vmax,
          vmin,
          frequencyHz: null,
        };
      }

      // 2. RIGOL front 1 kHz CAL lug -> 1 kHz 3.0 Vpp square wave
      if (probeTarget.kind === 'cal-lug') {
        const freq = 1000;
        const period = 1 / freq;
        const riseTime = 1.5e-6;
        let vmin = Infinity;
        let vmax = -Infinity;
        let sum = 0;
        for (let i = 0; i < count; i++) {
          const t = i * dt;
          const phase = ((t % period) + period) % period;
          let v: number;
          if (phase < riseTime) v = 3.0 * (phase / riseTime);
          else if (phase < period * 0.5) v = 3.0 + Math.exp(-(phase - riseTime) / 4e-6) * 0.04;
          else if (phase < period * 0.5 + riseTime) v = 3.0 * (1 - (phase - period * 0.5) / riseTime);
          else v = -Math.exp(-(phase - period * 0.5 - riseTime) / 4e-6) * 0.04;
          v += nextNoise() * 0.006;
          samplesV[i] = v;
          if (v < vmin) vmin = v;
          if (v > vmax) vmax = v;
          sum += v;
        }
        return {
          channel,
          connected: true,
          sourceLabel: 'CAL 1 kHz 3Vpp',
          samplesV,
          sampleRateHz,
          vpp: vmax - vmin,
          vavg: sum / count,
          vmax,
          vmin,
          frequencyHz: freq,
        };
      }

      // 3. Breadboard Hole -> LIVE MNA Simulated Node Voltage / Transient Waveform!
      const sim = ctx.getSimResult();
      const netlist = ctx.getNetlist();
      const fidelity = ctx.getFidelity();

      const hKey = makeHoleKey(probeTarget.boardId, probeTarget.holeId);
      const netId = netIdOverride ?? netlist.holeToNet[hKey] ?? null;
      const wave = netId ? sim.transientWaveforms[netId] : undefined;
      const dcV = netId ? (sim.nodeVoltagesV[netId] ?? 0) : 0;

      // First-principles Johnson-Nyquist + 1/f noise amplitude in Realistic mode
      const bwHz = Math.min(50e6, Math.max(1e4, sampleRateHz * 0.5));
      const vJohnson = Math.sqrt(4 * K_BOLTZMANN * 300 * 10_000 * bwHz);
      const vShot = Math.sqrt(2 * Q_ELECTRON * 0.01 * bwHz) * 100;
      const noiseAmp =
        fidelity === 'ideal'
          ? 0
          : fidelity === 'realistic'
            ? Math.max(0.008, (vJohnson + vShot) * 15)
            : 0.0012;

      let vmin = Infinity;
      let vmax = -Infinity;
      let sum = 0;
      let detectedFreqHz: number | null = null;

      if (wave && wave.voltagesV.length >= 2) {
        const wLen = wave.voltagesV.length;
        const wSpan = wave.timesS[wLen - 1] || 1 / Math.max(wave.sampleRateHz, 1);
        const period = wave.periodS ?? wSpan;
        const safeWSpan = Math.max(wSpan, 1e-15);

        for (let i = 0; i < count; i++) {
          const t = i * dt;
          const tMod = period > 0 ? ((t % period) + period) % period : Math.min(t, safeWSpan);
          const pos = Math.max(0, Math.min(wLen - 1, (tMod / safeWSpan) * (wLen - 1)));
          const i0 = Math.max(0, Math.min(wLen - 2, Math.floor(pos)));
          const frac = Math.max(0, Math.min(1, pos - i0));
          const baseV = wave.voltagesV[i0] * (1 - frac) + wave.voltagesV[i0 + 1] * frac;
          const v = baseV + nextNoise() * noiseAmp;
          samplesV[i] = v;
          if (v < vmin) vmin = v;
          if (v > vmax) vmax = v;
          sum += v;
        }

        if (vmax - vmin > 0.05) {
          if (wave.periodS && wave.periodS > 0) {
            detectedFreqHz = 1 / wave.periodS;
          } else {
            // Estimate zero/mid-crossing frequency
            const mid = 0.5 * (vmax + vmin);
            let crossings = 0;
            for (let i = 1; i < count; i++) {
              if (samplesV[i - 1] < mid && samplesV[i] >= mid) crossings++;
            }
            if (crossings >= 1) detectedFreqHz = crossings / timeSpanS;
          }
        }
      } else {
        for (let i = 0; i < count; i++) {
          const v = dcV + nextNoise() * noiseAmp;
          samplesV[i] = v;
          if (v < vmin) vmin = v;
          if (v > vmax) vmax = v;
          sum += v;
        }
      }

      const label = `${probeTarget.holeId}${netId ? ` (${netId})` : ''}`;
      return {
        channel,
        connected: true,
        sourceLabel: label,
        samplesV,
        sampleRateHz,
        vpp: vmax - vmin,
        vavg: sum / count,
        vmax,
        vmin,
        frequencyHz: detectedFreqHz,
      };
    },
  };
}

/**
 * Compute all 15 authentic RIGOL DS1054Z live waveform measurements from a sampled frame:
 * vpp, vmax, vmin, vamp, vtop, vbase, vavg, vrms, freq, period, duty, negDuty, posWidth, rise, fall.
 */
export function computeRigolWaveformMeasurements(
  frame: WaveformSampleFrame
): Record<RigolMeasurementId, number | null> {
  const s = frame.samplesV;
  const n = s.length;
  if (n === 0) {
    return {
      vpp: null,
      vmax: null,
      vmin: null,
      vamp: null,
      vtop: null,
      vbase: null,
      vavg: null,
      vrms: null,
      freq: null,
      period: null,
      duty: null,
      negDuty: null,
      posWidth: null,
      rise: null,
      fall: null,
    };
  }

  let vmin = Infinity;
  let vmax = -Infinity;
  let sum = 0;
  let sqSum = 0;
  for (let i = 0; i < n; i++) {
    const v = s[i];
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
    sum += v;
    sqSum += v * v;
  }

  const vpp = vmax - vmin;
  const vavg = sum / n;
  const vrms = Math.sqrt(sqSum / n);
  const dt = 1 / Math.max(frame.sampleRateHz, 1e-12);

  // Authentic IEEE-181 / RIGOL histogram estimation of Vtop & Vbase (with flat-histogram percentile fallback for triangle waves)
  let vtop = vmax;
  let vbase = vmin;
  if (vpp > 1e-4) {
    const BINS = 32;
    const halfBins = BINS >> 1;
    const binCounts = new Int32Array(BINS);
    const binSums = new Float64Array(BINS);
    const invSpan = (BINS - 1) / vpp;

    for (let i = 0; i < n; i++) {
      const idx = Math.max(0, Math.min(BINS - 1, Math.round((s[i] - vmin) * invSpan)));
      binCounts[idx]++;
      binSums[idx] += s[i];
    }

    let hiBestBin = BINS - 1;
    let hiBestCnt = -1;
    let hiTotalCnt = 0;
    for (let b = halfBins; b < BINS; b++) {
      hiTotalCnt += binCounts[b];
      if (binCounts[b] > hiBestCnt) {
        hiBestCnt = binCounts[b];
        hiBestBin = b;
      }
    }

    let loBestBin = 0;
    let loBestCnt = -1;
    let loTotalCnt = 0;
    for (let b = 0; b < halfBins; b++) {
      loTotalCnt += binCounts[b];
      if (binCounts[b] > loBestCnt) {
        loBestCnt = binCounts[b];
        loBestBin = b;
      }
    }

    const hiAvgPerBin = hiTotalCnt / halfBins;
    const loAvgPerBin = loTotalCnt / halfBins;

    if (hiTotalCnt > 0 && hiBestCnt >= Math.max(2, hiAvgPerBin * 1.45)) {
      let cSum = 0;
      let vSum = 0;
      for (let b = Math.max(halfBins, hiBestBin - 1); b <= Math.min(BINS - 1, hiBestBin + 1); b++) {
        cSum += binCounts[b];
        vSum += binSums[b];
      }
      if (cSum > 0) vtop = vSum / cSum;
    } else {
      // Flat distribution (e.g., triangle/sawtooth): use 98th percentile
      const sorted = Float32Array.from(s).sort();
      vtop = sorted[Math.min(n - 1, Math.floor(0.98 * (n - 1)))];
    }

    if (loTotalCnt > 0 && loBestCnt >= Math.max(2, loAvgPerBin * 1.45)) {
      let cSum = 0;
      let vSum = 0;
      for (let b = Math.max(0, loBestBin - 1); b <= Math.min(halfBins - 1, loBestBin + 1); b++) {
        cSum += binCounts[b];
        vSum += binSums[b];
      }
      if (cSum > 0) vbase = vSum / cSum;
    } else {
      const sorted = Float32Array.from(s).sort();
      vbase = sorted[Math.max(0, Math.floor(0.02 * (n - 1)))];
    }

    if (vtop < vbase) {
      const tmp = vtop;
      vtop = vbase;
      vbase = tmp;
    }
  }

  const vamp = Math.max(0, vtop - vbase);
  const mid = 0.5 * (vtop + vbase);

  let highCnt = 0;
  for (let i = 0; i < n; i++) {
    if (s[i] >= mid) highCnt++;
  }

  let freq: number | null = frame.frequencyHz;
  let period: number | null = null;
  let duty: number | null = null;
  let negDuty: number | null = null;
  let posWidth: number | null = null;
  let rise: number | null = null;
  let fall: number | null = null;

  if (vpp > 0.03) {
    // Hysteresis-guarded rising crossings across mid-level for noise-immune period detection
    const hyst = 0.05 * vpp;
    const loArm = mid - hyst;
    const hiArm = mid + hyst;
    let armedLow = s[0] <= mid;
    const risingIdx: number[] = [];

    for (let i = 1; i < n; i++) {
      if (!armedLow && s[i - 1] <= loArm) {
        armedLow = true;
      }
      if (armedLow && s[i - 1] < mid && s[i] >= mid) {
        const frac = (mid - s[i - 1]) / Math.max(s[i] - s[i - 1], 1e-12);
        risingIdx.push(i - 1 + frac);
        if (s[i] >= hiArm) {
          armedLow = false;
        }
      } else if (armedLow && s[i] >= hiArm && risingIdx.length > 0 && i - risingIdx[risingIdx.length - 1] < 4) {
        armedLow = false;
      }
    }

    if (risingIdx.length >= 2) {
      const avgCycleSamples =
        (risingIdx[risingIdx.length - 1] - risingIdx[0]) / (risingIdx.length - 1);
      if (avgCycleSamples > 0) {
        const measuredPeriod = avgCycleSamples * dt;
        // Always prioritize true measured rising-edge period from the signal itself so
        // 50 Hz full-wave bridge ripple accurately measures 100 Hz (2x mains frequency)!
        period = measuredPeriod;
        freq = 1 / period;
      }
    } else if (freq && freq > 0) {
      period = 1 / freq;
    }

    if (period && period > 0) {
      // Compute duty over exact integer cycles when >= 2 rising edges are captured to avoid partial-cycle bias
      let rawDutyPct: number;
      if (risingIdx.length >= 2) {
        const iStart = Math.max(0, Math.floor(risingIdx[0]));
        const iEnd = Math.min(n - 1, Math.ceil(risingIdx[risingIdx.length - 1]));
        let cHigh = 0;
        let cTot = 0;
        for (let i = iStart; i < iEnd; i++) {
          if (s[i] >= mid) cHigh++;
          cTot++;
        }
        rawDutyPct = cTot > 0 ? (cHigh / cTot) * 100 : (highCnt / n) * 100;
      } else {
        rawDutyPct = (highCnt / n) * 100;
      }
      duty = Math.max(0, Math.min(100, rawDutyPct));
      negDuty = Math.max(0, Math.min(100, 100 - duty));
      posWidth = period * (duty / 100);
    }

    // 10% -> 90% Rise Time and 90% -> 10% Fall Time anchored to Vbase / Vtop (IEEE-181)
    const refBase = vamp > 0.02 ? vbase : vmin;
    const refAmp = vamp > 0.02 ? vamp : vpp;
    const v10 = refBase + 0.1 * refAmp;
    const v90 = refBase + 0.9 * refAmp;

    // Rising edge (10% -> 90%)
    let t10: number | null = null;
    for (let i = 1; i < n; i++) {
      const y0 = s[i - 1];
      const y1 = s[i];
      if (y1 <= v10) {
        t10 = null;
      }
      if (t10 === null && y0 <= v10 && y1 > v10) {
        const frac10 = (v10 - y0) / Math.max(y1 - y0, 1e-12);
        t10 = (i - 1 + frac10) * dt;
      }
      if (t10 !== null && y1 >= v90) {
        const frac90 = y1 > y0 ? Math.max(0, Math.min(1, (v90 - y0) / (y1 - y0))) : 0;
        const t90 = (i - 1 + frac90) * dt;
        if (t90 > t10) {
          rise = t90 - t10;
          break;
        }
        t10 = null;
      }
    }

    // Falling edge (90% -> 10%)
    let t90Fall: number | null = null;
    for (let i = 1; i < n; i++) {
      const y0 = s[i - 1];
      const y1 = s[i];
      if (y1 >= v90) {
        t90Fall = null;
      }
      if (t90Fall === null && y0 >= v90 && y1 < v90) {
        const frac90 = (y0 - v90) / Math.max(y0 - y1, 1e-12);
        t90Fall = (i - 1 + frac90) * dt;
      }
      if (t90Fall !== null && y1 <= v10) {
        const frac10 = y0 > y1 ? Math.max(0, Math.min(1, (y0 - v10) / (y0 - y1))) : 0;
        const t10Fall = (i - 1 + frac10) * dt;
        if (t10Fall > t90Fall) {
          fall = t10Fall - t90Fall;
          break;
        }
        t90Fall = null;
      }
    }
  }

  return {
    vpp,
    vmax,
    vmin,
    vamp,
    vtop,
    vbase,
    vavg,
    vrms,
    freq,
    period,
    duty,
    negDuty,
    posWidth,
    rise,
    fall,
  };
}

/** Helper to check if a catalog ID is a known bench instrument */
export function isBenchInstrumentCatalogId(catalogId: string): boolean {
  return getCatalogDevice(catalogId)?.placementMode === 'instrument';
}
