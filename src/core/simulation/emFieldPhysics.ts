/**
 * CircuitLoft — Scientific Electromagnetic (EM / E / H) Field Physics Engine
 *
 * Pure, deterministic, zero-Three.js physical models powering the RF Wave Camera
 * (دوربین موج) and future RF Field Meter instrument:
 *  - Exact SI vacuum constants (ETA_0, C_LIGHT, MU_0)
 *  - All 6 RF Antennas (far-field E/H, loopstick near-field H enhancement, hinged rubber-duck tilt,
 *    dipole arm vector, directional patch broadside normal, and TX -> RX Friis coupling links)
 *  - Inductors, Transformers, RF Baluns & Relay Coils:
 *      * DC Magnetostatic (Biot-Savart 1/r^3 magnetic dipole, STRICTLY E = 0, isOscillating = false)
 *      * AC / RF Oscillating (Biot-Savart H + Faraday induced near-field E, isOscillating = true)
 *  - Powered Wireless IoT Modules (ESP32 2.412 GHz Wi-Fi, RFID-RC522 13.56 MHz NFC)
 *  - Point-field evaluator (`evaluateWorkbenchEmFieldAtPoint`) with 1/r far-field radiation patterns
 *    and 1/r^3 Biot-Savart magnetic dipole decay.
 */

import { getHoleWorldPosition } from '../breadboardGeometry';
import type {
  AntennaRfTelemetry,
  ComponentParameters15,
  ComponentSimTelemetry,
  EmCouplingLinkTelemetry,
  EmEmitterKind,
  EmFieldEmitterTelemetry,
  IotTelemetryState,
  NetTransientWaveform,
  RelayVisualState,
  RfWaveChannel,
} from '../contracts';
import { isAntennaCatalogId } from '../phase53Catalog';
import type { BenchModule, PlacedComponent } from '../types';
import { computeRubberDuckHingeRad } from './phase53Physics';

/** Exact free-space wave impedance η₀ = √(μ₀ / ε₀) [Ω] */
export const ETA_0 = 376.730313668;
/** Exact speed of light in vacuum c₀ [m/s] */
export const C_LIGHT = 2.99792458e8;
/** Exact vacuum magnetic permeability μ₀ [H/m] */
export const MU_0 = 4 * Math.PI * 1e-7;
/** Reference evaluation radius for emitter telemetry (10 cm = 0.1 m) */
export const EM_REF_DISTANCE_M = 0.1;

const TWO_PI = 2 * Math.PI;
const BIOT_SAVART_REF_DENOM = TWO_PI * EM_REF_DISTANCE_M * EM_REF_DISTANCE_M * EM_REF_DISTANCE_M;

function clamp01(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  return v >= 1 ? 1 : v;
}

function normalizeVec3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (len < 1e-9 || !Number.isFinite(len)) return [0, 1, 0];
  return [
    Number((x / len).toFixed(5)),
    Number((y / len).toFixed(5)),
    Number((z / len).toFixed(5)),
  ];
}

/** Right-handed Three.js Y-axis rotation: matches `entry.root.rotation.set(0, yawRad, 0)` */
function rotateLocalY(
  lx: number,
  ly: number,
  lz: number,
  yawRad: number
): [number, number, number] {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [lx * c + lz * s, ly, -lx * s + lz * c];
}

/** Smooth log10 mapping of E-field [V/m] over [-2.5 .. +2.0] -> [0 .. 1] */
export function mapEFieldToStrength01(eFieldVPerM: number): number {
  if (!Number.isFinite(eFieldVPerM) || eFieldVPerM <= 0) return 0;
  return clamp01((Math.log10(eFieldVPerM) + 2.5) / 4.5);
}

/** Smooth log10 mapping of H-field [A/m] over [-5.0 .. +0.5] -> [0 .. 1] */
export function mapHFieldToStrength01(hFieldAPerM: number): number {
  if (!Number.isFinite(hFieldAPerM) || hFieldAPerM <= 0) return 0;
  return clamp01((Math.log10(hFieldAPerM) + 5.0) / 5.5);
}

export interface ComputeWorkbenchEmFieldArgs {
  components: PlacedComponent[];
  modules: BenchModule[];
  compTelemetry: Record<string, ComponentSimTelemetry>;
  rfAntennaTelemetry?: Record<string, AntennaRfTelemetry>;
  iotTelemetry?: Record<string, IotTelemetryState>;
  relayStates?: Record<string, RelayVisualState>;
  transientWaveforms?: Record<string, NetTransientWaveform>;
  compPinNets?: Record<string, Record<string, string>>;
  dcCurrentsById?: Record<string, number>;
  acTelemetry?: { actualVrms: number; actualIrms: number; active: boolean };
  acFreqHz?: number;
  paramsById?: Record<string, ComponentParameters15>;
}

export interface WorkbenchEmFieldResult {
  emitters: EmFieldEmitterTelemetry[];
  links: EmCouplingLinkTelemetry[];
}

export interface EmFieldPointSample {
  eFieldVPerM: number;
  hFieldAPerM: number;
  powerDensityWPerM2: number;
  powerDbm: number;
  dominantFreqHz: number;
}

interface ResolvedComponentPose {
  basePos: [number, number, number];
  yawRad: number;
  pinPositions: Array<[number, number, number]>;
  isBench: boolean;
}

function resolveComponentWorldPose(
  comp: PlacedComponent,
  modById: Map<string, BenchModule>
): ResolvedComponentPose {
  const compRotRad = ((comp.rotationDeg ?? 0) * Math.PI) / 180;
  if (comp.benchPos) {
    return {
      basePos: [comp.benchPos[0], 0, comp.benchPos[1]],
      yawRad: compRotRad,
      pinPositions: [],
      isBench: true,
    };
  }
  const pinPositions: Array<[number, number, number]> = [];
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  let refYaw = 0;
  let foundMod = false;
  for (let i = 0; i < comp.pins.length; i++) {
    const pin = comp.pins[i];
    const mod = modById.get(pin.boardId);
    if (!mod) continue;
    const w = getHoleWorldPosition(mod, pin.holeId);
    if (!w) continue;
    pinPositions.push(w);
    sumX += w[0];
    sumY += w[1];
    sumZ += w[2];
    if (!foundMod) {
      refYaw = mod.rotationY ?? 0;
      foundMod = true;
    }
  }
  if (pinPositions.length > 0) {
    const inv = 1 / pinPositions.length;
    return {
      basePos: [sumX * inv, sumY * inv, sumZ * inv],
      yawRad: refYaw + compRotRad,
      pinPositions,
      isBench: false,
    };
  }
  return {
    basePos: [0, 0.0085, 0],
    yawRad: compRotRad,
    pinPositions: [],
    isBench: false,
  };
}

interface AntennaGeometryPose {
  kind: EmEmitterKind;
  worldPosM: [number, number, number];
  axisDir: [number, number, number];
  polDir: [number, number, number];
}

function resolveAntennaGeometryPose(
  comp: PlacedComponent,
  pose: ResolvedComponentPose,
  p15: ComponentParameters15 | undefined
): AntennaGeometryPose {
  const [bx, by, bz] = pose.basePos;
  const yaw = pose.yawRad;

  if (comp.catalogId === 'ant-rubber-duck-sma') {
    const hingeRad = computeRubberDuckHingeRad((p15 ?? {}) as ComponentParameters15);
    const sinH = Math.sin(hingeRad);
    const cosH = Math.cos(hingeRad);
    const [dx, dy, dz] = rotateLocalY(0.026 * sinH, 0.012 + 0.026 * cosH, 0, yaw);
    const [ax, ay, az] = rotateLocalY(sinH, cosH, 0, yaw);
    const axisDir = normalizeVec3(ax, ay, az);
    return {
      kind: 'antenna-monopole',
      worldPosM: [
        Number((bx + dx).toFixed(5)),
        Number((by + dy).toFixed(5)),
        Number((bz + dz).toFixed(5)),
      ],
      axisDir,
      polDir: axisDir,
    };
  }

  if (comp.catalogId === 'ant-whip-telescopic') {
    const ext = clamp01(p15?.wiperPosition ?? 0.75);
    const yOff = 0.02 + 0.016 * ext;
    return {
      kind: 'antenna-monopole',
      worldPosM: [
        Number(bx.toFixed(5)),
        Number((by + yOff).toFixed(5)),
        Number(bz.toFixed(5)),
      ],
      axisDir: [0, 1, 0],
      polDir: [0, 1, 0],
    };
  }

  if (comp.catalogId === 'ant-helical-433') {
    return {
      kind: 'antenna-monopole',
      worldPosM: [
        Number(bx.toFixed(5)),
        Number((by + 0.014).toFixed(5)),
        Number(bz.toFixed(5)),
      ],
      axisDir: [0, 1, 0],
      polDir: [0, 1, 0],
    };
  }

  if (comp.catalogId === 'ant-dipole-mini') {
    const [ax, ay, az] = rotateLocalY(1, 0, 0, yaw);
    const axisDir = normalizeVec3(ax, ay, az);
    return {
      kind: 'antenna-dipole',
      worldPosM: [
        Number(bx.toFixed(5)),
        Number((by + 0.011).toFixed(5)),
        Number(bz.toFixed(5)),
      ],
      axisDir,
      polDir: axisDir,
    };
  }

  if (comp.catalogId === 'ant-patch-24g') {
    // Broadside radiation normal tilted forward (+Z) and upward (+Y)
    const [ax, ay, az] = rotateLocalY(0, 0.6, 0.8, yaw);
    const axisDir = normalizeVec3(ax, ay, az);
    return {
      kind: 'antenna-patch',
      worldPosM: [
        Number(bx.toFixed(5)),
        Number((by + 0.007).toFixed(5)),
        Number(bz.toFixed(5)),
      ],
      axisDir,
      polDir: [0, 1, 0],
    };
  }

  // 'ant-ferrite-loopstick' — horizontal ferrite rod axis along local X
  const [ax, ay, az] = rotateLocalY(1, 0, 0, yaw);
  const axisDir = normalizeVec3(ax, ay, az);
  return {
    kind: 'antenna-loopstick',
    worldPosM: [
      Number(bx.toFixed(5)),
      Number((by + 0.0085).toFixed(5)),
      Number(bz.toFixed(5)),
    ],
    axisDir,
    polDir: [0, 1, 0],
  };
}

interface CoilCalibration {
  kind: 'coil-inductor' | 'coil-transformer' | 'coil-relay';
  /** Effective turns * area product (N * A_eff) in m^2, calibrated for realistic bench dipole H */
  nAEff: number;
  /** Effective coil loop radius [m] for Faraday near-field E = 2π f μ₀ r_coil H */
  rCoilM: number;
  /** Vertical center height above base [m] */
  heightOffsetM: number;
  /** Whether a 2-pin breadboard solenoid lies horizontally between pins */
  axialPinAxis: boolean;
}

function getCoilCalibration(catalogId: string): CoilCalibration | null {
  if (catalogId.startsWith('ind-')) {
    if (catalogId.includes('toroid') || catalogId.includes('common-mode')) {
      return {
        kind: 'coil-inductor',
        nAEff: 6.0e-4,
        rCoilM: 0.007,
        heightOffsetM: 0.0085,
        axialPinAxis: false,
      };
    }
    if (catalogId.includes('drum') || catalogId.includes('shielded')) {
      return {
        kind: 'coil-inductor',
        nAEff: 1.8e-3,
        rCoilM: 0.005,
        heightOffsetM: 0.0075,
        axialPinAxis: false,
      };
    }
    return {
      kind: 'coil-inductor',
      nAEff: 2.4e-3,
      rCoilM: 0.004,
      heightOffsetM: 0.0055,
      axialPinAxis: true,
    };
  }
  if (catalogId.startsWith('xfmr-')) {
    if (catalogId.includes('balun')) {
      return {
        kind: 'coil-transformer',
        nAEff: 4.5e-3,
        rCoilM: 0.006,
        heightOffsetM: 0.0085,
        axialPinAxis: false,
      };
    }
    return {
      kind: 'coil-transformer',
      nAEff: 6.5e-2,
      rCoilM: 0.015,
      heightOffsetM: 0.014,
      axialPinAxis: false,
    };
  }
  if (catalogId === 'relay-spdt-5v' || catalogId === 'module-relay-1ch') {
    return {
      kind: 'coil-relay',
      nAEff: 3.5e-2,
      rCoilM: 0.006,
      heightOffsetM: catalogId === 'module-relay-1ch' ? 0.013 : 0.009,
      axialPinAxis: false,
    };
  }
  return null;
}

function analyzeCoilPinWaveform(
  comp: PlacedComponent,
  pinNets: Record<string, string> | undefined,
  transientWaveforms: Record<string, NetTransientWaveform> | undefined
): { hasWaveform: boolean; vAcRms: number; vMeanAbs: number; freqHz: number } {
  if (!pinNets || !transientWaveforms) {
    return { hasWaveform: false, vAcRms: 0, vMeanAbs: 0, freqHz: 0 };
  }

  let k0: string | undefined;
  let k1: string | undefined;
  if (comp.catalogId === 'relay-spdt-5v') {
    k0 = 'COIL1';
    k1 = 'COIL2';
  } else if (comp.catalogId.startsWith('xfmr-')) {
    k0 = 'P1' in pinNets ? 'P1' : 'PRI1' in pinNets ? 'PRI1' : undefined;
    k1 = 'P2' in pinNets ? 'P2' : 'PRI2' in pinNets ? 'PRI2' : undefined;
  } else {
    k0 = '1' in pinNets ? '1' : undefined;
    k1 = '2' in pinNets ? '2' : undefined;
  }
  if (!k0 || !k1) {
    const keys = Object.keys(pinNets);
    if (keys.length >= 2) {
      k0 = keys[0];
      k1 = keys[1];
    }
  }
  if (!k0 || !k1) {
    return { hasWaveform: false, vAcRms: 0, vMeanAbs: 0, freqHz: 0 };
  }

  const n0 = pinNets[k0];
  const n1 = pinNets[k1];
  const wf0 = n0 ? transientWaveforms[n0] : undefined;
  const wf1 = n1 ? transientWaveforms[n1] : undefined;
  const refWf = wf0 && wf0.voltagesV.length > 4 ? wf0 : wf1 && wf1.voltagesV.length > 4 ? wf1 : undefined;
  if (!refWf) {
    return { hasWaveform: false, vAcRms: 0, vMeanAbs: 0, freqHz: 0 };
  }

  const len = refWf.voltagesV.length;
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const v = (wf0?.voltagesV[i] ?? 0) - (wf1?.voltagesV[i] ?? 0);
    sum += v;
  }
  const mean = sum / len;

  let varSum = 0;
  let zeroCrossings = 0;
  let prevSign = 0;
  let firstCrossT = -1;
  let lastCrossT = -1;
  const times = refWf.timesS;
  for (let i = 0; i < len; i++) {
    const ac = (wf0?.voltagesV[i] ?? 0) - (wf1?.voltagesV[i] ?? 0) - mean;
    varSum += ac * ac;
    const s = ac > 1e-4 ? 1 : ac < -1e-4 ? -1 : 0;
    if (s !== 0) {
      if (prevSign !== 0 && s !== prevSign) {
        zeroCrossings++;
        const t = times[i] ?? 0;
        if (firstCrossT < 0) firstCrossT = t;
        lastCrossT = t;
      }
      prevSign = s;
    }
  }

  const vAcRms = Math.sqrt(varSum / len);
  let freqHz = 0;
  if (zeroCrossings >= 2 && lastCrossT > firstCrossT) {
    freqHz = (zeroCrossings - 1) / (2 * (lastCrossT - firstCrossT));
  } else if (times.length >= 2) {
    const span = times[times.length - 1] - times[0];
    if (span > 1e-12 && zeroCrossings >= 1) {
      freqHz = zeroCrossings / (2 * span);
    }
  }

  return {
    hasWaveform: true,
    vAcRms,
    vMeanAbs: Math.abs(mean),
    freqHz: Number.isFinite(freqHz) ? freqHz : 0,
  };
}

/**
 * Compute all active electromagnetic (EM / E / H) field emitters and over-the-air TX -> RX
 * Friis coupling links on the live workbench.
 *
 * Strictly guarantees ZERO emitters for unpowered, burned-out, or zero-current parts.
 */
export function computeWorkbenchEmField(
  args: ComputeWorkbenchEmFieldArgs
): WorkbenchEmFieldResult {
  const emitters: EmFieldEmitterTelemetry[] = [];
  const links: EmCouplingLinkTelemetry[] = [];

  if (!args.components || args.components.length === 0) {
    return { emitters, links };
  }

  const modById = new Map<string, BenchModule>();
  for (let i = 0; i < args.modules.length; i++) {
    modById.set(args.modules[i].id, args.modules[i]);
  }

  // Track antenna poses so TX -> RX Friis links resolve exact 3D endpoints & polarization factors
  const antennaPoses = new Map<string, AntennaGeometryPose>();

  for (let i = 0; i < args.components.length; i++) {
    const comp = args.components[i];
    const tel = args.compTelemetry[comp.id];
    if (comp.burnedOut || tel?.burnedOut) continue;

    const cid = comp.catalogId;
    const p15 = args.paramsById?.[comp.id] ?? comp.params15;

    // ---- (a) All 6 RF Antennas ----
    if (isAntennaCatalogId(cid)) {
      const pose = resolveComponentWorldPose(comp, modById);
      const antPose = resolveAntennaGeometryPose(comp, pose, p15);
      antennaPoses.set(comp.id, antPose);

      const rfTel = args.rfAntennaTelemetry?.[comp.id];
      if (!rfTel || !rfTel.isTransmitting || !(rfTel.eFieldVPerM > 0)) {
        continue;
      }

      const eField = rfTel.eFieldVPerM;
      const hField =
        cid === 'ant-ferrite-loopstick'
          ? (3.5 * eField) / ETA_0
          : eField / ETA_0;

      emitters.push({
        componentId: comp.id,
        catalogId: cid,
        designator: comp.designator,
        kind: antPose.kind,
        worldPosM: antPose.worldPosM,
        axisDir: antPose.axisDir,
        isOscillating: true,
        freqHz: rfTel.freqHz,
        eFieldVPerM: Number(eField.toFixed(4)),
        hFieldAPerM: Number(hField.toFixed(6)),
        radiatedPowerDbm: rfTel.radiatedPowerDbm,
        vswr: rfTel.vswr,
        eStrength01: Number(mapEFieldToStrength01(eField).toFixed(4)),
        hStrength01: Number(mapHFieldToStrength01(hField).toFixed(4)),
      });
      continue;
    }

    // ---- (b) Powered Wireless IoT Modules (ESP32 Wi-Fi 2.412 GHz, RFID-RC522 NFC 13.56 MHz) ----
    if (cid === 'esp32-devkit-v1') {
      const iot = args.iotTelemetry?.[comp.id];
      if (!iot || iot.powered !== true) continue;

      const pose = resolveComponentWorldPose(comp, modById);
      // PCB meander antenna sits at +X end of the ESP32 DevKit V1 module
      const [ox, oy, oz] = rotateLocalY(0.021, 0.014, 0, pose.yawRad);
      const pRadW = Math.pow(10, (15 - 30) / 10); // 15 dBm = 31.6228 mW
      const gainLin = 1.6;
      const eField = Math.sqrt(30 * pRadW * gainLin) / EM_REF_DISTANCE_M;
      const hField = eField / ETA_0;

      emitters.push({
        componentId: comp.id,
        catalogId: cid,
        designator: comp.designator,
        kind: 'wireless-wifi',
        worldPosM: [
          Number((pose.basePos[0] + ox).toFixed(5)),
          Number((pose.basePos[1] + oy).toFixed(5)),
          Number((pose.basePos[2] + oz).toFixed(5)),
        ],
        axisDir: [0, 1, 0],
        isOscillating: true,
        freqHz: 2.412e9,
        eFieldVPerM: Number(eField.toFixed(4)),
        hFieldAPerM: Number(hField.toFixed(6)),
        radiatedPowerDbm: 15,
        vswr: 1.35,
        eStrength01: Number(mapEFieldToStrength01(eField).toFixed(4)),
        hStrength01: Number(mapHFieldToStrength01(hField).toFixed(4)),
      });
      continue;
    }

    if (cid === 'rfid-rc522') {
      const iot = args.iotTelemetry?.[comp.id];
      if (!iot || iot.powered !== true) continue;

      const pose = resolveComponentWorldPose(comp, modById);
      // Planar 13.56 MHz PCB trace coil centered on the antenna half of RC522
      const [ox, oy, oz] = rotateLocalY(-0.026, 0.009, 0, pose.yawRad);
      const freqHz = 13.56e6;
      const hField = 1.5;
      const eField = Math.min(ETA_0 * hField, TWO_PI * freqHz * MU_0 * 0.022 * hField);

      emitters.push({
        componentId: comp.id,
        catalogId: cid,
        designator: comp.designator,
        kind: 'wireless-nfc',
        worldPosM: [
          Number((pose.basePos[0] + ox).toFixed(5)),
          Number((pose.basePos[1] + oy).toFixed(5)),
          Number((pose.basePos[2] + oz).toFixed(5)),
        ],
        axisDir: [0, 1, 0],
        isOscillating: true,
        freqHz,
        eFieldVPerM: Number(eField.toFixed(4)),
        hFieldAPerM: Number(hField.toFixed(6)),
        radiatedPowerDbm: 0,
        vswr: 1.2,
        eStrength01: Number(mapEFieldToStrength01(eField).toFixed(4)),
        hStrength01: Number(mapHFieldToStrength01(hField).toFixed(4)),
      });
      continue;
    }

    // ---- (c) Inductors, Transformers, RF Balun & Electromagnetic Relay Coils ----
    const coilCal = getCoilCalibration(cid);
    if (!coilCal) continue;

    let iTotalRms = Math.abs(tel?.currentA ?? 0);
    if (cid === 'module-relay-1ch') {
      const iot = args.iotTelemetry?.[comp.id];
      if (!iot || !iot.powered || !iot.relayClosed) continue;
      // SRD-05VDC-SL-C 5V coil draws ~71.4 mA DC when energized
      iTotalRms = Math.max(iTotalRms, 0.0714);
    } else if (cid === 'relay-spdt-5v') {
      const rState = args.relayStates?.[comp.id];
      if (rState) {
        iTotalRms = Math.max(iTotalRms, Math.abs(rState.coilCurrentA));
      }
    }

    if (iTotalRms < 0.0005) continue;

    const wfInfo = analyzeCoilPinWaveform(
      comp,
      args.compPinNets?.[comp.id],
      args.transientWaveforms
    );
    const dcCurAbs =
      args.dcCurrentsById && comp.id in args.dcCurrentsById
        ? Math.abs(args.dcCurrentsById[comp.id])
        : null;

    let isOscillating = false;
    let oscFreqHz = 0;
    let iAcRms = 0;

    if (wfInfo.hasWaveform && wfInfo.vAcRms > 0.005) {
      const fCandidate =
        wfInfo.freqHz > 1
          ? wfInfo.freqHz
          : args.acTelemetry?.active && (args.acFreqHz ?? 0) > 1
            ? (args.acFreqHz as number)
            : 0;
      if (fCandidate > 1) {
        if (dcCurAbs !== null) {
          const acDiffSq = iTotalRms * iTotalRms - dcCurAbs * dcCurAbs;
          if (acDiffSq > 0) {
            iAcRms = Math.sqrt(acDiffSq);
          } else if (wfInfo.vMeanAbs < wfInfo.vAcRms * 0.5) {
            iAcRms = iTotalRms;
          }
        } else {
          iAcRms = iTotalRms;
        }
        if (iAcRms >= 0.0005) {
          isOscillating = true;
          oscFreqHz = fCandidate;
        }
      }
    } else if (
      !wfInfo.hasWaveform &&
      args.acTelemetry?.active &&
      (args.acFreqHz ?? 0) > 1 &&
      cid !== 'module-relay-1ch' &&
      (cid.startsWith('xfmr-') || (dcCurAbs === null && Math.abs(tel?.voltageV ?? 0) > 0.01))
    ) {
      isOscillating = true;
      oscFreqHz = args.acFreqHz as number;
      iAcRms = iTotalRms;
    }

    // Enforce strict minimum current thresholds (DC >= 2 mA, AC >= 0.5 mA)
    const iEffective = isOscillating ? iAcRms : dcCurAbs !== null ? Math.max(dcCurAbs, iTotalRms) : iTotalRms;
    if (isOscillating) {
      if (iEffective < 0.0005 || oscFreqHz <= 1) continue;
    } else {
      if (iEffective < 0.002) continue;
    }

    const pose = resolveComponentWorldPose(comp, modById);
    let worldPosM: [number, number, number];
    let axisDir: [number, number, number] = [0, 1, 0];

    if (cid === 'module-relay-1ch') {
      const [ox, oy, oz] = rotateLocalY(0.019, coilCal.heightOffsetM, 0, pose.yawRad);
      worldPosM = [
        Number((pose.basePos[0] + ox).toFixed(5)),
        Number((pose.basePos[1] + oy).toFixed(5)),
        Number((pose.basePos[2] + oz).toFixed(5)),
      ];
    } else {
      worldPosM = [
        Number(pose.basePos[0].toFixed(5)),
        Number((pose.basePos[1] + coilCal.heightOffsetM).toFixed(5)),
        Number(pose.basePos[2].toFixed(5)),
      ];
      if (coilCal.axialPinAxis && pose.pinPositions.length >= 2) {
        const p0 = pose.pinPositions[0];
        const p1 = pose.pinPositions[1];
        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const dz = p1[2] - p0[2];
        if (Math.hypot(dx, dy, dz) > 1e-4) {
          axisDir = normalizeVec3(dx, dy, dz);
        }
      }
    }

    // Exact Biot-Savart magnetic dipole field at r = 10 cm: H = m / (2π r^3), m = I * N * A_eff
    const hField = (iEffective * coilCal.nAEff) / BIOT_SAVART_REF_DENOM;

    let eField = 0;
    let radiatedPowerDbm = -120;
    if (isOscillating) {
      // Induced Faraday near-field electric field E = min(η₀ H, 2π f μ₀ r_coil H)
      eField = Math.min(ETA_0 * hField, TWO_PI * oscFreqHz * MU_0 * coilCal.rCoilM * hField);
      const pRadW = (4 * Math.PI * EM_REF_DISTANCE_M * EM_REF_DISTANCE_M * (eField * eField)) / ETA_0;
      radiatedPowerDbm =
        pRadW > 1e-15
          ? Number(Math.max(-120, Math.min(30, 10 * Math.log10(pRadW * 1000))).toFixed(1))
          : -120;
    }

    emitters.push({
      componentId: comp.id,
      catalogId: cid,
      designator: comp.designator,
      kind: coilCal.kind,
      worldPosM,
      axisDir,
      isOscillating,
      freqHz: isOscillating ? Number(oscFreqHz.toFixed(2)) : 0,
      eFieldVPerM: isOscillating ? Number(eField.toFixed(6)) : 0,
      hFieldAPerM: Number(hField.toFixed(6)),
      radiatedPowerDbm,
      vswr: 1,
      eStrength01: isOscillating ? Number(mapEFieldToStrength01(eField).toFixed(4)) : 0,
      hStrength01: Number(mapHFieldToStrength01(hField).toFixed(4)),
    });
  }

  // ---- (d) Build TX -> RX Over-the-Air Friis Coupling Links ----
  if (args.rfAntennaTelemetry && antennaPoses.size >= 2) {
    for (let i = 0; i < args.components.length; i++) {
      const comp = args.components[i];
      if (comp.burnedOut || args.compTelemetry[comp.id]?.burnedOut) continue;
      if (!isAntennaCatalogId(comp.catalogId)) continue;

      const rfTel = args.rfAntennaTelemetry[comp.id];
      if (!rfTel || !rfTel.coupledFromId || !(rfTel.receivedVoltageV > 0.002)) continue;

      const rxPose = antennaPoses.get(comp.id);
      const txPose = antennaPoses.get(rfTel.coupledFromId);
      if (!rxPose || !txPose) continue;

      const dotPol =
        txPose.polDir[0] * rxPose.polDir[0] +
        txPose.polDir[1] * rxPose.polDir[1] +
        txPose.polDir[2] * rxPose.polDir[2];
      const polarizationFactor = Number(Math.max(0.08, Math.min(1, Math.abs(dotPol))).toFixed(3));
      const strength01 = Number(
        clamp01((Math.log10(Math.max(1e-4, rfTel.receivedVoltageV)) + 2.7) / 3.0).toFixed(4)
      );

      links.push({
        txId: rfTel.coupledFromId,
        rxId: comp.id,
        txPosM: txPose.worldPosM,
        rxPosM: rxPose.worldPosM,
        freqHz: rfTel.freqHz,
        receivedVoltageV: rfTel.receivedVoltageV,
        polarizationFactor,
        strength01,
      });
    }
  }

  return { emitters, links };
}

/**
 * Evaluate exact electromagnetic field strength at an arbitrary 3D world point (in SI meters)
 * produced by all active workbench emitters:
 *  - Radiating antennas & Wi-Fi: 1/r far-field decay with physical angular patterns
 *    (omni sin(θ), dipole figure-8 |sin∠(r̂, â)|, directional patch max(0, r̂·b̂)^2).
 *  - Coils, relays, ferrite loopstick & NFC: 1/r^3 Biot-Savart magnetic dipole decay.
 *  - Respects channel selection ('em' | 'e' | 'h').
 */
export function evaluateWorkbenchEmFieldAtPoint(
  emitters: readonly EmFieldEmitterTelemetry[],
  worldPosM: readonly [number, number, number],
  channel: RfWaveChannel = 'em'
): EmFieldPointSample {
  if (!emitters || emitters.length === 0) {
    return {
      eFieldVPerM: 0,
      hFieldAPerM: 0,
      powerDensityWPerM2: 0,
      powerDbm: -120,
      dominantFreqHz: 0,
    };
  }

  const px = worldPosM[0];
  const py = worldPosM[1];
  const pz = worldPosM[2];

  let eSumSq = 0;
  let hSumSq = 0;
  let maxEnergy = 0;
  let dominantFreqHz = 0;

  for (let i = 0; i < emitters.length; i++) {
    const em = emitters[i];
    const dx = px - em.worldPosM[0];
    const dy = py - em.worldPosM[1];
    const dz = pz - em.worldPosM[2];
    const rawR = Math.hypot(dx, dy, dz);
    const r = Math.max(0.015, rawR);

    let rx: number;
    let ry: number;
    let rz: number;
    if (rawR > 1e-6) {
      const invR = 1 / rawR;
      rx = dx * invR;
      ry = dy * invR;
      rz = dz * invR;
    } else {
      // At emitter centroid, use a direction orthogonal to axisDir
      if (Math.abs(em.axisDir[1]) < 0.9) {
        rx = 0;
        ry = 1;
        rz = 0;
      } else {
        rx = 1;
        ry = 0;
        rz = 0;
      }
    }

    const cosTheta = rx * em.axisDir[0] + ry * em.axisDir[1] + rz * em.axisDir[2];
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
    const ratio = EM_REF_DISTANCE_M / r;

    let eLocal = 0;
    let hLocal = 0;

    if (
      em.kind === 'antenna-monopole' ||
      em.kind === 'antenna-dipole' ||
      em.kind === 'antenna-patch' ||
      em.kind === 'wireless-wifi'
    ) {
      let pattern: number;
      if (em.kind === 'antenna-patch') {
        const fwd = Math.max(0, cosTheta);
        pattern = fwd * fwd;
      } else if (em.kind === 'antenna-dipole') {
        pattern = Math.max(0.02, sinTheta);
      } else {
        // Monopole & Wi-Fi omnidirectional sin(theta) around axisDir
        pattern = Math.max(0.05, sinTheta);
      }
      eLocal = em.eFieldVPerM * ratio * pattern;
      hLocal = em.hFieldAPerM * ratio * pattern;
    } else if (em.kind === 'antenna-loopstick') {
      // Near-field 1/r^3 Biot-Savart magnetic dipole + 1/r far-field electric radiation
      const dipAngle = 0.5 * Math.sqrt(3 * cosTheta * cosTheta + 1);
      hLocal = em.hFieldAPerM * ratio * ratio * ratio * dipAngle;
      eLocal = em.eFieldVPerM * ratio * Math.max(0.05, sinTheta);
    } else {
      // Coils (inductor, transformer, relay) & 13.56 MHz NFC: exact 1/r^3 Biot-Savart magnetic dipole
      const dipAngle = 0.5 * Math.sqrt(3 * cosTheta * cosTheta + 1);
      hLocal = em.hFieldAPerM * ratio * ratio * ratio * dipAngle;
      eLocal = em.eFieldVPerM * ratio * ratio * Math.max(0.15, sinTheta);
    }

    if (channel === 'e') {
      hLocal = 0;
    } else if (channel === 'h') {
      eLocal = 0;
    }

    eSumSq += eLocal * eLocal;
    hSumSq += hLocal * hLocal;

    const localEnergy = (eLocal * eLocal) / ETA_0 + ETA_0 * hLocal * hLocal;
    if (localEnergy > maxEnergy) {
      maxEnergy = localEnergy;
      dominantFreqHz = em.freqHz;
    }
  }

  const eFieldVPerM = Math.sqrt(eSumSq);
  const hFieldAPerM = Math.sqrt(hSumSq);

  let powerDensityWPerM2: number;
  if (channel === 'e') {
    powerDensityWPerM2 = (eFieldVPerM * eFieldVPerM) / ETA_0;
  } else if (channel === 'h') {
    powerDensityWPerM2 = ETA_0 * hFieldAPerM * hFieldAPerM;
  } else {
    // Poynting flux S = E * H (zero for pure DC magnetostatic where E === 0!)
    powerDensityWPerM2 = eFieldVPerM * hFieldAPerM;
  }

  // Convert local power flux to dBm over a standard 100 cm^2 (0.01 m^2) RF sensor aperture
  const sensorPowerW = powerDensityWPerM2 * 0.01;
  const powerDbm =
    sensorPowerW > 1e-15
      ? Math.max(-120, 10 * Math.log10(sensorPowerW * 1000))
      : -120;

  return {
    eFieldVPerM: Number(eFieldVPerM.toFixed(6)),
    hFieldAPerM: Number(hFieldAPerM.toFixed(6)),
    powerDensityWPerM2: Number(powerDensityWPerM2.toFixed(8)),
    powerDbm: Number(powerDbm.toFixed(2)),
    dominantFreqHz,
  };
}
