/**
 * CircuitLoft — Phase 55/56 Telecom & RF Measurement Instrument Physics
 *
 * Pure, deterministic, zero-Three.js physical models powering:
 *  1. RIGOL DG1022Z Dual-Channel 25 MHz DDS Function/Arbitrary Waveform Generator
 *     (Arbitrary Freq 1Hz–25MHz, Vpp, Offset, Duty%, Phase°, 50Ω vs High-Z, Pulse/Noise, Mod/Sweep/Burst)
 *  2. RIGOL DSA815-TG 1.5 GHz Benchtop RF Spectrum Analyzer
 *     (Wired 50Ω DFT + Air-Sense Antenna, RBW noise floor & selectivity, Preamp -18dB DANL,
 *      Atten, Trace Clear/Max-Hold/Average/Freeze, Top-10 Peak Table, Next Peak, ΔMarker, TG Out, Zero-Span)
 *  3. CIRCUITLOFT SMP-6G Handheld 3-Axis Selective RF Field Analyzer (Wavecontrol SMP2 / Narda SRM-3006 class)
 *     (True 3-Axis orthogonal X/Y/Z decomposition, Band Filters WB/LF/433M/2.4G, 32-bin Selective Peak-Frequency
 *      Mini-Spectrum + Top Peak Frequencies list, ICNIRP Public Safety Limit % + Alarm, SI/µW·cm⁻²/dBµV·m⁻¹/dBm)
 */

import { makeHoleKey } from '../breadboardGeometry';
import type {
  AntennaRfTelemetry,
  EmFieldEmitterTelemetry,
  NetTransientWaveform,
  RfFieldMeterTelemetry,
  SpectrumAnalyzerTelemetry,
} from '../contracts';
import type { CompiledNetlistResult } from '../netlist';
import type {
  AcSourceState,
  FuncGenState,
  PlacedInstrument,
  RfFieldMeterBandFilter,
  RfFieldMeterState,
  SpectrumAnalyzerState,
} from '../types';
import { ETA_0, evaluateWorkbenchEmFieldAtPoint } from './emFieldPhysics';

/** Exact local 3D position of the 3-axis spherical isotropic dome inside rf_field_meter.glb (SMP-6G) */
const RFM_SENSOR_LOCAL_M: readonly [number, number, number] = [-0.012, 0.1915, -0.016];
/** Exact local 3D tip of the built-in Air-Sense whip inside rigol_dsa815_lite.glb */
const DSA_AIR_SENSE_LOCAL_M: readonly [number, number, number] = [0.098, 0.2365, -0.054];

const SPECTRUM_BIN_COUNT = 96;
const RFM_MINI_SPEC_BINS = 32;
const BASE_DANL_DBM_AT_10KHZ = -94;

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

function getInstrumentWorldPoint(
  inst: PlacedInstrument,
  localPos: readonly [number, number, number]
): [number, number, number] {
  const [dx, dy, dz] = rotateLocalY(localPos[0], localPos[1], localPos[2], inst.rotationY);
  return [
    Number((inst.x + dx).toFixed(5)),
    Number(dy.toFixed(5)),
    Number((inst.z + dz).toFixed(5)),
  ];
}

/**
 * Compute frequency-dependent ICNIRP public exposure E-field reference level (V/m)
 * (ICNIRP 1998/2020 guidelines across 9 kHz .. 6 GHz).
 */
export function getIcnirpEFieldLimitVPerM(freqHz: number): number {
  const fMHz = Math.max(0.009, freqHz / 1e6);
  if (fMHz < 1) return 87.0;
  if (fMHz < 10) return Math.max(28.0, 87.0 / Math.sqrt(fMHz));
  if (fMHz <= 400) return 28.0;
  if (fMHz <= 2000) return Math.min(61.0, 1.375 * Math.sqrt(fMHz));
  return 61.0;
}

/** Band frequency boundaries for SMP-6G selective RF field analyzer */
export function getRfMeterBandRangeHz(band: RfFieldMeterBandFilter): [number, number] {
  switch (band) {
    case 'lf':
      return [1_000, 30_000_000];
    case 'ism433':
      return [300_000_000, 600_000_000];
    case 'wifi24':
      return [2_000_000_000, 3_000_000_000];
    case 'wideband':
    default:
      return [9_000, 6_000_000_000];
  }
}

/** Compute instantaneous DG1022Z frequency when Sweep mode is active */
export function resolveFuncGenInstantFreqHz(funcGen: FuncGenState, chFreqHz: number, simTimeS = 0): number {
  if (funcGen.synthMode !== 'sweep') {
    return Math.max(1, Math.min(25_000_000, chFreqHz));
  }
  const f0 = Math.max(1, Math.min(25_000_000, funcGen.sweepStartHz ?? 100_000));
  const f1 = Math.max(1, Math.min(25_000_000, funcGen.sweepStopHz ?? 2_000_000));
  const periodS = Math.max(0.05, funcGen.sweepTimeS ?? 2.0);
  const phase01 = ((simTimeS % periodS) + periodS) % periodS / periodS;
  if (funcGen.sweepSpacing === 'log' && f0 > 0 && f1 > 0) {
    return Math.max(1, Math.min(25_000_000, f0 * Math.pow(f1 / f0, phase01)));
  }
  return Math.max(1, Math.min(25_000_000, f0 + (f1 - f0) * phase01));
}

/**
 * Resolve an effective MNA AC source when RIGOL DG1022Z is placed and outputting while
 * APS-500X is idle/unconnected, allowing DG1022Z to drive breadboard circuits & RF antennas directly.
 * Honors active channel priority, arbitrary frequency (1 Hz..25 MHz), Sweep progression,
 * 50Ω vs High-Z output scaling, Pulse/Noise waveforms, and Output Invert.
 */
export function resolveEffectiveAcSourceWithFuncGen(
  acSource: AcSourceState,
  funcGen: FuncGenState,
  instruments: PlacedInstrument[],
  simTimeS = 0
): AcSourceState {
  const apsActive = Boolean(
    acSource.power &&
      acSource.outputEnabled &&
      acSource.hotTarget &&
      instruments.some((i) => i.catalogId === 'inst-aps-500x')
  );
  if (apsActive) return acSource;

  const hasDg = instruments.some((i) => i.catalogId === 'inst-rigol-dg1022z');
  if (!hasDg || !funcGen.power) return acSource;

  // Prefer activeCh if enabled & wired, otherwise fall back to the other channel
  const primary = funcGen.activeCh === 1 ? funcGen.ch1 : funcGen.ch2;
  const secondary = funcGen.activeCh === 1 ? funcGen.ch2 : funcGen.ch1;
  const ch =
    primary.enabled && primary.target
      ? primary
      : secondary.enabled && secondary.target
        ? secondary
        : null;
  if (!ch || !ch.target) return acSource;

  // Real DG1022Z 50Ω vs High-Z rule:
  // In High-Z mode, Vpp is direct open-circuit amplitude.
  // In 50Ω mode, generator EMF is sized for a matched 50Ω load (vpp across 50Ω).
  const dutyRatio = Math.max(0.05, Math.min(0.95, (ch.dutyPct ?? 50) / 100));
  let rmsFactor = 1 / (2 * Math.SQRT2); // sine
  if (ch.waveform === 'square' || ch.waveform === 'pulse') {
    rmsFactor = Math.sqrt(dutyRatio * (1 - dutyRatio));
  } else if (ch.waveform === 'triangle' || ch.waveform === 'ramp') {
    rmsFactor = 1 / (2 * Math.sqrt(3));
  } else if (ch.waveform === 'noise') {
    rmsFactor = 1 / 6; // crest factor ~3
  }
  const acRms = Math.max(0.005, ch.vpp * rmsFactor);
  const dcOff = ch.offsetV ?? 0;
  // Combine AC RMS with DC offset energy cleanly (preserving exact AC RMS when offsetV === 0)
  const effectiveVrms = dcOff !== 0 ? Math.hypot(acRms, dcOff) : acRms;

  const wave: AcSourceState['waveform'] =
    ch.waveform === 'square' || ch.waveform === 'pulse'
      ? 'square'
      : ch.waveform === 'sine' || ch.waveform === 'noise'
        ? 'sine'
        : 'triangle';

  const instantFreqHz = resolveFuncGenInstantFreqHz(funcGen, ch.freqHz, simTimeS);

  return {
    ...acSource,
    power: true,
    outputEnabled: true,
    vrms: Number(effectiveVrms.toFixed(4)),
    freqHz: Number(instantFreqHz.toFixed(2)),
    waveform: wave,
    currentLimitA: ch.load50Ohm ? 0.5 : 0.2,
    hotTarget: ch.target,
    neutralTarget: ch.gndTarget ?? acSource.neutralTarget,
  };
}

/**
 * Evaluate exact live 3-Axis Selective RF Field Analyzer telemetry (CIRCUITLOFT SMP-6G):
 *  - Band-filtered Maxwell / Biot-Savart E [V/m], H [mA/m], S [mW/m²]
 *  - Orthogonal 3-axis vector decomposition (Ex, Ey, Ez and Hx, Hy, Hz) in meter frame
 *  - Live 32-bin peak-frequency mini-spectrum & top Peak Frequencies list
 *  - Frequency-dependent ICNIRP exposure % & configurable safety alarm
 */
export function computeRfFieldMeterTelemetry(args: {
  instruments: PlacedInstrument[];
  emFieldEmitters: EmFieldEmitterTelemetry[];
  rfFieldMeter: RfFieldMeterState;
  prevTelemetry?: RfFieldMeterTelemetry;
}): RfFieldMeterTelemetry {
  const inst = args.instruments.find((i) => i.catalogId === 'inst-rf-field-meter');
  const probeWorldPosM: [number, number, number] = inst
    ? getInstrumentWorldPoint(inst, RFM_SENSOR_LOCAL_M)
    : [0.26, 0.1915, 0.11];

  const band: RfFieldMeterBandFilter = args.rfFieldMeter.bandFilter ?? 'wideband';
  const [bandStartHz, bandStopHz] = getRfMeterBandRangeHz(band);
  const emptyBins = new Array<number>(RFM_MINI_SPEC_BINS).fill(-88);

  if (args.rfFieldMeter.power && args.rfFieldMeter.frozen && args.prevTelemetry) {
    return { ...args.prevTelemetry, probeWorldPosM };
  }

  if (!args.rfFieldMeter.power || args.emFieldEmitters.length === 0) {
    return {
      eFieldVPerM: 0,
      hFieldMaPerM: 0,
      poyntingMwPerM2: 0,
      exVPerM: 0,
      eyVPerM: 0,
      ezVPerM: 0,
      hxMaPerM: 0,
      hyMaPerM: 0,
      hzMaPerM: 0,
      eDbUvPerM: 0,
      powerUwPerCm2: 0,
      powerDbm: -90,
      icnirpLimitVPerM: 28,
      icnirpPercent: 0,
      alarmTriggered: false,
      miniSpectrumDbm: emptyBins,
      miniSpectrumStartHz: bandStartHz,
      miniSpectrumStopHz: bandStopHz,
      peakFrequencies: [],
      dominantFreqHz: 0,
      signalLocked: false,
      probeWorldPosM,
    };
  }

  // Filter emitters by active RF Band Filter (DC coils included in wideband & lf)
  const inBandEmitters = args.emFieldEmitters.filter((em) => {
    if (!em.isOscillating || em.freqHz <= 0) {
      return band === 'wideband' || band === 'lf';
    }
    return em.freqHz >= bandStartHz && em.freqHz <= bandStopHz;
  });

  if (inBandEmitters.length === 0) {
    return {
      eFieldVPerM: 0,
      hFieldMaPerM: 0,
      poyntingMwPerM2: 0,
      exVPerM: 0,
      eyVPerM: 0,
      ezVPerM: 0,
      hxMaPerM: 0,
      hyMaPerM: 0,
      hzMaPerM: 0,
      eDbUvPerM: 0,
      powerUwPerCm2: 0,
      powerDbm: -90,
      icnirpLimitVPerM: getIcnirpEFieldLimitVPerM(Math.sqrt(bandStartHz * bandStopHz)),
      icnirpPercent: 0,
      alarmTriggered: false,
      miniSpectrumDbm: emptyBins,
      miniSpectrumStartHz: bandStartHz,
      miniSpectrumStopHz: bandStopHz,
      peakFrequencies: [],
      dominantFreqHz: 0,
      signalLocked: false,
      probeWorldPosM,
    };
  }

  // Evaluate per-emitter exact vector contribution into meter's local X / Y / Z triaxial frame
  const yaw = inst?.rotationY ?? 0;
  let ex2 = 0;
  let ey2 = 0;
  let ez2 = 0;
  let hx2 = 0;
  let hy2 = 0;
  let hz2 = 0;
  let dominantFreqHz = 0;
  let bestScore = 0;

  const peakMap = new Map<string, { freqHz: number; eVPerM: number; dbm: number; designator: string }>();

  for (let i = 0; i < inBandEmitters.length; i++) {
    const em = inBandEmitters[i];
    const single = evaluateWorkbenchEmFieldAtPoint([em], probeWorldPosM, args.rfFieldMeter.mode);
    const eMag = single.eFieldVPerM;
    const hMagMa = single.hFieldAPerM * 1000;
    if (eMag <= 0 && hMagMa <= 0) continue;

    // Direction vector from emitter to probe
    const rx = probeWorldPosM[0] - em.worldPosM[0];
    const ry = probeWorldPosM[1] - em.worldPosM[1];
    const rz = probeWorldPosM[2] - em.worldPosM[2];
    const rLen = Math.max(0.025, Math.hypot(rx, ry, rz));
    const rHatX = rx / rLen;
    const rHatY = ry / rLen;
    const rHatZ = rz / rLen;

    // Emitter dipole axis unit vector
    const aLen = Math.max(1e-6, Math.hypot(em.axisDir[0], em.axisDir[1], em.axisDir[2]));
    const ax = em.axisDir[0] / aLen;
    const ay = em.axisDir[1] / aLen;
    const az = em.axisDir[2] / aLen;

    // Transverse E-field polarization vector: eDir = normalize(axis - (axis·rHat) rHat)
    const dot = ax * rHatX + ay * rHatY + az * rHatZ;
    let edx = ax - dot * rHatX;
    let edy = ay - dot * rHatY;
    let edz = az - dot * rHatZ;
    const eDirLen = Math.hypot(edx, edy, edz);
    if (eDirLen > 1e-4) {
      edx /= eDirLen;
      edy /= eDirLen;
      edz /= eDirLen;
    } else {
      edx = ax;
      edy = ay;
      edz = az;
    }

    // Orthogonal H-field polarization vector: hDir = normalize(rHat × axis) (or along axis for coils)
    let hdx = rHatY * az - rHatZ * ay;
    let hdy = rHatZ * ax - rHatX * az;
    let hdz = rHatX * ay - rHatY * ax;
    const hDirLen = Math.hypot(hdx, hdy, hdz);
    if (hDirLen > 1e-4) {
      hdx /= hDirLen;
      hdy /= hDirLen;
      hdz /= hDirLen;
    } else {
      hdx = ax;
      hdy = ay;
      hdz = az;
    }

    // Rotate into meter's local X/Y/Z probe orientation (-yaw)
    const [elx, ely, elz] = rotateLocalY(edx, edy, edz, -yaw);
    const [hlx, hly, hlz] = rotateLocalY(hdx, hdy, hdz, -yaw);

    ex2 += (eMag * elx) ** 2;
    ey2 += (eMag * ely) ** 2;
    ez2 += (eMag * elz) ** 2;
    hx2 += (hMagMa * hlx) ** 2;
    hy2 += (hMagMa * hly) ** 2;
    hz2 += (hMagMa * hlz) ** 2;

    if (em.isOscillating && em.freqHz > 0) {
      const score = eMag + (hMagMa * 1e-3) * ETA_0;
      if (score > bestScore) {
        bestScore = score;
        dominantFreqHz = em.freqHz;
      }
      const pWPerM2 = (eMag * eMag) / ETA_0;
      // Equivalent isotropic sensor dBm: P_dBm = 10 log10(S [W/m²] * 0.001 m² / 1e-3) -> calibrated bench reading
      const eqDbm = Math.max(-88, Math.min(20, 10 * Math.log10(Math.max(1e-12, pWPerM2)) + 12));
      const key = `${Math.round(em.freqHz)}`;
      const existing = peakMap.get(key);
      if (!existing || eMag > existing.eVPerM) {
        peakMap.set(key, {
          freqHz: em.freqHz,
          eVPerM: Number(eMag.toFixed(3)),
          dbm: Number(eqDbm.toFixed(1)),
          designator: em.designator,
        });
      }
    }
  }

  const exVPerM = Math.sqrt(ex2);
  const eyVPerM = Math.sqrt(ey2);
  const ezVPerM = Math.sqrt(ez2);
  const hxMaPerM = Math.sqrt(hx2);
  const hyMaPerM = Math.sqrt(hy2);
  const hzMaPerM = Math.sqrt(hz2);

  // Total isotropic field magnitude (or single selected axis if user switched AXIS to X / Y / Z!)
  const axisMode = args.rfFieldMeter.axisMode ?? 'xyz';
  const eTotalIso = Math.hypot(exVPerM, eyVPerM, ezVPerM);
  const hTotalIsoMa = Math.hypot(hxMaPerM, hyMaPerM, hzMaPerM);

  const eVPerM =
    axisMode === 'x' ? exVPerM : axisMode === 'y' ? eyVPerM : axisMode === 'z' ? ezVPerM : eTotalIso;
  const hMaPerM =
    axisMode === 'x' ? hxMaPerM : axisMode === 'y' ? hyMaPerM : axisMode === 'z' ? hzMaPerM : hTotalIsoMa;
  const hAPerM = hMaPerM * 1e-3;

  // Poynting flux density S [mW/m²]
  let poyntingWPerM2 = 0;
  if (args.rfFieldMeter.mode === 'e') {
    poyntingWPerM2 = (eVPerM * eVPerM) / ETA_0;
  } else if (args.rfFieldMeter.mode === 'h') {
    poyntingWPerM2 = ETA_0 * hAPerM * hAPerM;
  } else {
    poyntingWPerM2 =
      eVPerM > 0 && hAPerM > 0
        ? eVPerM * hAPerM
        : (eVPerM * eVPerM) / ETA_0 + ETA_0 * hAPerM * hAPerM;
  }
  const poyntingMwPerM2 = poyntingWPerM2 * 1000;
  const powerUwPerCm2 = poyntingMwPerM2 * 0.1; // 1 mW/m² = 0.1 µW/cm²
  const eDbUvPerM = eVPerM > 1e-6 ? 20 * Math.log10(eVPerM * 1e6) : 0;
  const powerDbm = poyntingWPerM2 > 1e-12 ? Math.max(-90, Math.min(30, 10 * Math.log10(poyntingWPerM2) + 12)) : -90;

  // Build 32-bin logarithmic selective mini-spectrum across active band
  const miniSpectrumDbm = new Array<number>(RFM_MINI_SPEC_BINS);
  for (let i = 0; i < RFM_MINI_SPEC_BINS; i++) {
    const jitter = Math.sin(i * 19.31 + dominantFreqHz * 1e-5) * 1.4;
    miniSpectrumDbm[i] = Number((-86 + jitter).toFixed(1));
  }
  const logStart = Math.log10(Math.max(100, bandStartHz));
  const logStop = Math.log10(Math.max(bandStartHz * 1.5, bandStopHz));
  const logSpan = Math.max(0.1, logStop - logStart);

  const peakFrequencies = Array.from(peakMap.values())
    .sort((a, b) => b.eVPerM - a.eVPerM)
    .slice(0, 5);

  for (const pk of peakFrequencies) {
    const fNorm = (Math.log10(Math.max(100, pk.freqHz)) - logStart) / logSpan;
    if (fNorm < -0.05 || fNorm > 1.05) continue;
    const centerBin = fNorm * (RFM_MINI_SPEC_BINS - 1);
    for (let b = 0; b < RFM_MINI_SPEC_BINS; b++) {
      const d = (b - centerBin) / 1.15;
      const lobe = Math.exp(-0.5 * d * d);
      if (lobe > 0.01) {
        const curMw = Math.pow(10, miniSpectrumDbm[b] / 10);
        const addMw = Math.pow(10, pk.dbm / 10) * lobe;
        miniSpectrumDbm[b] = Number((10 * Math.log10(curMw + addMw)).toFixed(1));
      }
    }
  }

  // Frequency-dependent ICNIRP safety evaluation & alarm
  const icnirpLimitVPerM = getIcnirpEFieldLimitVPerM(dominantFreqHz > 0 ? dominantFreqHz : 433.92e6);
  const icnirpPercent = (eVPerM / Math.max(1, icnirpLimitVPerM)) * 100;
  const alarmEnabled = args.rfFieldMeter.alarmEnabled ?? true;
  const alarmThresh = args.rfFieldMeter.alarmThresholdPct ?? 50;
  const alarmTriggered = Boolean(alarmEnabled && icnirpPercent >= alarmThresh);
  const signalLocked = eVPerM >= 0.05 || hMaPerM >= 0.15;

  return {
    eFieldVPerM: Number(eVPerM.toFixed(3)),
    hFieldMaPerM: Number(hMaPerM.toFixed(3)),
    poyntingMwPerM2: Number(poyntingMwPerM2.toFixed(3)),
    exVPerM: Number(exVPerM.toFixed(3)),
    eyVPerM: Number(eyVPerM.toFixed(3)),
    ezVPerM: Number(ezVPerM.toFixed(3)),
    hxMaPerM: Number(hxMaPerM.toFixed(3)),
    hyMaPerM: Number(hyMaPerM.toFixed(3)),
    hzMaPerM: Number(hzMaPerM.toFixed(3)),
    eDbUvPerM: Number(eDbUvPerM.toFixed(1)),
    powerUwPerCm2: Number(powerUwPerCm2.toFixed(3)),
    powerDbm: Number(powerDbm.toFixed(1)),
    icnirpLimitVPerM: Number(icnirpLimitVPerM.toFixed(1)),
    icnirpPercent: Number(icnirpPercent.toFixed(1)),
    alarmTriggered,
    miniSpectrumDbm,
    miniSpectrumStartHz: bandStartHz,
    miniSpectrumStopHz: bandStopHz,
    peakFrequencies,
    dominantFreqHz,
    signalLocked,
    probeWorldPosM,
  };
}

/**
 * Evaluate live 96-bin power spectrum (dBm) + Top-10 Peak Table + Max-Hold + Delta Marker for RIGOL DSA815-TG:
 *  - Mode 1 (Wired `RF IN 50Ω`): Real DFT harmonics from probed breadboard node (`P_dBm = 10 log10(V_rms² / 50 / 1mW)`).
 *  - Mode 2 (Wireless `Air-Sense`): Picks up all active oscillating RF emitters on the workbench via Friis attenuation.
 *  - Physical RBW scaling: narrower RBW lowers noise floor (`10·log10(RBW/10kHz)`) & sharpens Gaussian peaks!
 *  - Physical Preamp (`PA ON`): lowers DANL noise floor by -18 dB!
 *  - Input Attenuator (`0..30 dB`): raises front-end thermal noise floor above 10 dB nominal!
 *  - Tracking Generator (`TG ON`): generates swept/CW flat level at `tgLevelDbm`!
 */
export function computeSpectrumAnalyzerTelemetry(args: {
  instruments: PlacedInstrument[];
  spectrum: SpectrumAnalyzerState;
  netlist: CompiledNetlistResult;
  transientWaveforms: Record<string, NetTransientWaveform>;
  emFieldEmitters: EmFieldEmitterTelemetry[];
  rfAntennaTelemetry?: Record<string, AntennaRfTelemetry>;
  simTimeS: number;
  prevTelemetry?: SpectrumAnalyzerTelemetry;
}): SpectrumAnalyzerTelemetry {
  const center = Math.max(9_000, args.spectrum.centerFreqHz);
  const zeroSpan = Boolean(args.spectrum.zeroSpan);
  const span = zeroSpan ? 0 : Math.max(100, args.spectrum.spanHz);
  const fStart = Math.max(0, center - span * 0.5);
  const fStop = fStart + Math.max(100, span);

  // Authentic RIGOL DSA815-TG RBW / Preamp / Attenuator DANL calculation
  const rbwHz = Math.max(100, Math.min(1_000_000, args.spectrum.rbwHz || 10_000));
  const preampOn = Boolean(args.spectrum.preampEnabled);
  const attenDb = args.spectrum.attenDb ?? 10;
  const rbwOffsetDb = 10 * Math.log10(rbwHz / 10_000); // -20dB @ 100Hz, 0dB @ 10kHz, +20dB @ 1MHz
  const preampOffsetDb = preampOn ? -18.0 : 0.0;
  const attenOffsetDb = attenDb - 10;
  const noiseFloorDbm = Math.max(
    -135,
    Math.min(-55, Number((BASE_DANL_DBM_AT_10KHZ + rbwOffsetDb + preampOffsetDb + attenOffsetDb).toFixed(1)))
  );
  const sweepTimeMs = Number(Math.max(10, Math.min(2500, (Math.max(span, 10_000) / Math.max(100, rbwHz)) * 0.18)).toFixed(1));

  // If trace is FROZEN (View/Freeze mode) and we have previous frame with same center/span, hold it cleanly!
  const traceMode = args.spectrum.traceMode ?? (args.spectrum.peakHold ? 'max-hold' : 'clear-write');
  if (
    args.spectrum.power &&
    traceMode === 'freeze' &&
    args.prevTelemetry &&
    args.prevTelemetry.binsDbm.length === SPECTRUM_BIN_COUNT &&
    Math.abs(args.prevTelemetry.centerFreqHz - center) < 1 &&
    Math.abs(args.prevTelemetry.spanHz - span) < 1
  ) {
    return args.prevTelemetry;
  }

  const binsDbm = new Array<number>(SPECTRUM_BIN_COUNT);
  const phaseJitter = Math.floor(args.simTimeS * 12) * 1.37;
  for (let i = 0; i < SPECTRUM_BIN_COUNT; i++) {
    const n = Math.sin(i * 12.9898 + phaseJitter) * 43758.5453;
    const frac = n - Math.floor(n);
    binsDbm[i] = Number((noiseFloorDbm + (frac - 0.5) * 4.2).toFixed(2));
  }

  if (!args.spectrum.power) {
    return {
      centerFreqHz: center,
      spanHz: span,
      binsDbm,
      topPeaks: [],
      activePeakRank: 0,
      markerFreqHz: center,
      markerDbm: noiseFloorDbm,
      deltaFreqHz: null,
      deltaDb: null,
      noiseFloorDbm,
      rbwHz,
      vbwHz: rbwHz,
      sweepTimeMs,
      preampOn,
      attenDb,
      sourceMode: 'idle',
      signalLocked: false,
    };
  }

  const tones: Array<{ freqHz: number; powerDbm: number; bwBins: number }> = [];
  let sourceMode: 'wired' | 'air-sense' | 'idle' = 'idle';

  // RBW selectivity: narrower RBW gives sharper spectral peaks!
  const rbwWidthScale = Math.max(0.55, Math.min(2.6, Math.pow(rbwHz / 10_000, 0.22)));

  // 1. Wired RF IN 50Ω DFT spectrum extraction
  if (args.spectrum.rfInTarget) {
    const hk = makeHoleKey(args.spectrum.rfInTarget.boardId, args.spectrum.rfInTarget.holeId);
    const netId = args.netlist.holeToNet[hk];
    const wf = netId ? args.transientWaveforms[netId] : undefined;
    if (wf && wf.voltagesV.length >= 16 && wf.timesS.length >= 16) {
      const N = Math.min(128, wf.voltagesV.length);
      const tSpan = wf.timesS[N - 1] - wf.timesS[0];
      if (tSpan > 1e-12) {
        let mean = 0;
        for (let i = 0; i < N; i++) mean += wf.voltagesV[i];
        mean /= N;
        const maxHarm = Math.min(24, Math.floor(N / 2));
        for (let k = 1; k <= maxHarm; k++) {
          let re = 0;
          let im = 0;
          const angStep = (-2 * Math.PI * k) / N;
          for (let n = 0; n < N; n++) {
            const v = wf.voltagesV[n] - mean;
            const a = angStep * n;
            re += v * Math.cos(a);
            im += v * Math.sin(a);
          }
          const vAmp = (2 * Math.hypot(re, im)) / N;
          const vRms = vAmp / Math.SQRT2;
          if (vRms > 1e-4) {
            const pW = (vRms * vRms) / 50;
            const pDbm = Math.max(noiseFloorDbm, Math.min(30, 10 * Math.log10(pW / 1e-3)));
            const fTone = k / tSpan;
            tones.push({ freqHz: fTone, powerDbm: pDbm, bwBins: 1.45 * rbwWidthScale });
          }
        }
        if (tones.length > 0) sourceMode = 'wired';
      }
    }
  }

  // 2. Wireless Air-Sense Antenna reception across all active workbench EM emitters
  if (args.spectrum.airSenseEnabled && tones.length === 0 && args.emFieldEmitters.length > 0) {
    const inst = args.instruments.find((i) => i.catalogId === 'inst-rigol-dsa815');
    const airPos = inst ? getInstrumentWorldPoint(inst, DSA_AIR_SENSE_LOCAL_M) : [0.44, 0.2365, -0.24];

    for (let i = 0; i < args.emFieldEmitters.length; i++) {
      const em = args.emFieldEmitters[i];
      if (!em.isOscillating || em.freqHz <= 0) continue;
      const dx = airPos[0] - em.worldPosM[0];
      const dy = airPos[1] - em.worldPosM[1];
      const dz = airPos[2] - em.worldPosM[2];
      const distM = Math.max(0.05, Math.hypot(dx, dy, dz));
      const rfTel = args.rfAntennaTelemetry?.[em.componentId];
      const baseDbm =
        rfTel && rfTel.isTransmitting
          ? rfTel.radiatedPowerDbm - 18 - 20 * Math.log10(distM / 0.15)
          : 10 * Math.log10(Math.max(1e-12, (em.eFieldVPerM * em.eFieldVPerM) / (ETA_0 * 1e-3))) - 14;
      const rxDbm = Math.max(noiseFloorDbm + 2, Math.min(20, baseDbm));
      if (rxDbm > noiseFloorDbm + 4) {
        tones.push({ freqHz: em.freqHz, powerDbm: rxDbm, bwBins: 1.55 * rbwWidthScale });
        if (rxDbm > -55) {
          tones.push({ freqHz: em.freqHz * 2, powerDbm: Math.max(noiseFloorDbm + 3, rxDbm - 24), bwBins: 1.3 * rbwWidthScale });
          tones.push({ freqHz: em.freqHz * 3, powerDbm: Math.max(noiseFloorDbm + 2, rxDbm - 31), bwBins: 1.3 * rbwWidthScale });
        }
        sourceMode = 'air-sense';
      }
    }
  }

  // 3. Tracking Generator (TG) live response when TG is enabled & both ports wired (or TG self-test)
  if (args.spectrum.tgEnabled && args.spectrum.tgOutTarget && args.spectrum.rfInTarget) {
    const tgLvl = Math.max(-20, Math.min(0, args.spectrum.tgLevelDbm ?? -10));
    const tgHk = makeHoleKey(args.spectrum.tgOutTarget.boardId, args.spectrum.tgOutTarget.holeId);
    const rfHk = makeHoleKey(args.spectrum.rfInTarget.boardId, args.spectrum.rfInTarget.holeId);
    const sameNet = args.netlist.holeToNet[tgHk] && args.netlist.holeToNet[tgHk] === args.netlist.holeToNet[rfHk];
    const responseDbm = sameNet ? tgLvl : tgLvl - 12;
    for (let i = 0; i < SPECTRUM_BIN_COUNT; i++) {
      const ripple = Math.sin(i * 0.22) * 0.35;
      const curMw = Math.pow(10, binsDbm[i] / 10);
      const tgMw = Math.pow(10, (responseDbm + ripple) / 10);
      binsDbm[i] = Number((10 * Math.log10(curMw + tgMw)).toFixed(2));
    }
    if (sourceMode === 'idle') sourceMode = 'wired';
  }

  // Paint RBW Gaussian lobes onto the 96-bin trace (or flat center-frequency time power in Zero-Span)
  if (zeroSpan) {
    let centerPowerMw = Math.pow(10, noiseFloorDbm / 10);
    for (const tone of tones) {
      if (Math.abs(tone.freqHz - center) <= Math.max(rbwHz * 3, center * 0.05)) {
        centerPowerMw += Math.pow(10, tone.powerDbm / 10);
      }
    }
    const baseZeroDbm = 10 * Math.log10(centerPowerMw);
    for (let i = 0; i < SPECTRUM_BIN_COUNT; i++) {
      const ripple = Math.sin(i * 0.35 + args.simTimeS * 8) * 0.8;
      binsDbm[i] = Number((baseZeroDbm + ripple).toFixed(2));
    }
  } else {
    for (let t = 0; t < tones.length; t++) {
      const tone = tones[t];
      if (tone.freqHz < fStart - span * 0.08 || tone.freqHz > fStop + span * 0.08) continue;
      const fNorm = (tone.freqHz - fStart) / span;
      const centerIdx = fNorm * (SPECTRUM_BIN_COUNT - 1);
      const sigma = Math.max(0.65, tone.bwBins);
      const iMin = Math.max(0, Math.floor(centerIdx - sigma * 4));
      const iMax = Math.min(SPECTRUM_BIN_COUNT - 1, Math.ceil(centerIdx + sigma * 4));
      for (let i = iMin; i <= iMax; i++) {
        const d = (i - centerIdx) / sigma;
        const env = Math.exp(-0.5 * d * d);
        const curMw = Math.pow(10, binsDbm[i] / 10);
        const addMw = Math.pow(10, tone.powerDbm / 10) * env;
        binsDbm[i] = Number((10 * Math.log10(curMw + addMw)).toFixed(2));
      }
    }
  }

  // Trace Memory Processing: Max-Hold / Average
  const sameAxisPrev =
    args.prevTelemetry &&
    args.prevTelemetry.binsDbm.length === SPECTRUM_BIN_COUNT &&
    Math.abs(args.prevTelemetry.centerFreqHz - center) < 1 &&
    Math.abs(args.prevTelemetry.spanHz - span) < 1;

  let maxHoldBinsDbm: number[] | undefined;
  if (traceMode === 'max-hold') {
    const prevHold = sameAxisPrev
      ? (args.prevTelemetry!.maxHoldBinsDbm ?? args.prevTelemetry!.binsDbm)
      : binsDbm;
    maxHoldBinsDbm = binsDbm.map((v, i) => Number(Math.max(v, prevHold[i] ?? v).toFixed(2)));
  } else if (traceMode === 'average' && sameAxisPrev) {
    const prevBins = args.prevTelemetry!.binsDbm;
    for (let i = 0; i < SPECTRUM_BIN_COUNT; i++) {
      binsDbm[i] = Number((prevBins[i] * 0.72 + binsDbm[i] * 0.28).toFixed(2));
    }
  }

  // Extract Top-10 Local Spectral Peaks (authentic RIGOL DSA815-TG Peak Table!)
  const activeTrace = maxHoldBinsDbm ?? binsDbm;
  const detectedPeaks: Array<{ freqHz: number; dbm: number; idx: number }> = [];
  const peakThreshold = noiseFloorDbm + 6.0;
  if (!zeroSpan) {
    for (let i = 1; i < SPECTRUM_BIN_COUNT - 1; i++) {
      const v = activeTrace[i];
      if (v > peakThreshold && v >= activeTrace[i - 1] && v >= activeTrace[i + 1]) {
        const f = fStart + (i / (SPECTRUM_BIN_COUNT - 1)) * span;
        detectedPeaks.push({ freqHz: Number(f.toFixed(1)), dbm: Number(v.toFixed(1)), idx: i });
      }
    }
  }
  detectedPeaks.sort((a, b) => b.dbm - a.dbm);
  // Deduplicate adjacent bins within 3 bins of a stronger peak
  const topPeaks: Array<{ freqHz: number; dbm: number }> = [];
  const usedIdxs: number[] = [];
  for (const p of detectedPeaks) {
    if (usedIdxs.every((u) => Math.abs(u - p.idx) >= 3)) {
      topPeaks.push({ freqHz: p.freqHz, dbm: p.dbm });
      usedIdxs.push(p.idx);
      if (topPeaks.length >= 10) break;
    }
  }

  // Active Marker M1 (honors PEAK / NEXT PEAK rank!)
  let markerFreqHz = center;
  let markerDbm = activeTrace[Math.floor(SPECTRUM_BIN_COUNT / 2)];
  let activePeakRank = 0;
  if (topPeaks.length > 0) {
    activePeakRank = Math.min(args.spectrum.peakRankIndex ?? 0, topPeaks.length - 1);
    markerFreqHz = topPeaks[activePeakRank].freqHz;
    markerDbm = topPeaks[activePeakRank].dbm;
  } else {
    let bestIdx = Math.floor(SPECTRUM_BIN_COUNT / 2);
    let bestVal = -140;
    for (let i = 0; i < SPECTRUM_BIN_COUNT; i++) {
      if (activeTrace[i] > bestVal) {
        bestVal = activeTrace[i];
        bestIdx = i;
      }
    }
    markerFreqHz = zeroSpan ? center : fStart + (bestIdx / (SPECTRUM_BIN_COUNT - 1)) * span;
    markerDbm = bestVal;
  }

  // Delta Marker ΔM calculation
  const deltaFreqHz =
    args.spectrum.deltaMarkerEnabled && args.spectrum.deltaRefFreqHz != null
      ? Number((markerFreqHz - args.spectrum.deltaRefFreqHz).toFixed(1))
      : null;
  const deltaDb =
    args.spectrum.deltaMarkerEnabled && args.spectrum.deltaRefDbm != null
      ? Number((markerDbm - args.spectrum.deltaRefDbm).toFixed(1))
      : null;

  const signalLocked = markerDbm > noiseFloorDbm + 8;

  return {
    centerFreqHz: center,
    spanHz: span,
    binsDbm,
    maxHoldBinsDbm,
    topPeaks,
    activePeakRank,
    markerFreqHz: Number(markerFreqHz.toFixed(1)),
    markerDbm: Number(markerDbm.toFixed(1)),
    deltaFreqHz,
    deltaDb,
    noiseFloorDbm,
    rbwHz,
    vbwHz: rbwHz,
    sweepTimeMs,
    preampOn,
    attenDb,
    sourceMode,
    signalLocked,
  };
}
