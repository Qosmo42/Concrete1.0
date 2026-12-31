/**
 * CircuitLoft — Bench Instruments Slice
 *
 * Manages: RIGOL DS1054Z Oscilloscope, MATRIX MPS-3005H-3 DC PSU,
 * APS-500X Programmable AC Source, ROLLS MU118 DMM, and unified probe/lead connector.
 */

import { makeHoleKey } from '../../core/breadboardGeometry';
import { getCatalogDevice } from '../../core/catalog';
import {
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  findClearInstrumentPose,
} from '../../core/workbenchCollision';
import {
  MAX_RIGOL_MEASUREMENTS,
  type RigolChannelId,
  type RigolMeasurementId,
} from '../../core/contracts';
import { structuredCloneSafe } from '../../core/projectFile';
import {
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
} from '../../core/simulation';
import { DMM_MODE_ORDER, type CameraPreset, type PlacedInstrument } from '../../core/types';
import {
  computeCalLugActive,
  defaultInstrumentBenchPose,
  nextDesignator,
  nextUid,
  pushHistory,
  recomputeNetlist,
  syncCircuitAfterMutation,
} from '../helpers/benchHelpers';

/**
 * Syncs MNA telemetry immediately when the simulation is paused (so displays never stay
 * frozen on stale values after toggling PSU/AC/DMM or moving leads) or when an active lab
 * evaluation is open. While live simulation is running, off-telemetry is already zeroed in
 * set(...) and the active loop / explicit stepSimulation(dt) advances physics without an
 * extra hidden 16 ms time jump.
 */
function syncInstrumentAfterMutation(get: () => StudioStoreState): void {
  const cur = get();
  if (!cur.simulationRunning || (cur.activeLabId !== null && cur.lastLabEval !== null)) {
    syncCircuitAfterMutation(get);
  }
}
import {
  createDefaultAcSourceState,
  createDefaultFuncGenState,
  createDefaultMultimeterState,
  createDefaultPsuState,
  createDefaultRfFieldMeterState,
  createDefaultRigolState,
  createDefaultSpectrumAnalyzerState,
  RIGOL_TIME_SCALES_US,
  RIGOL_V_SCALES,
  stepSequenceValue,
  type StudioSliceCreator,
  type StudioStoreState,
} from '../helpers/storeTypes';

export type InstrumentsSlice = Pick<
  StudioStoreState,
  | 'instruments'
  | 'rigol'
  | 'psu'
  | 'acSource'
  | 'multimeter'
  | 'funcGen'
  | 'spectrumAnalyzer'
  | 'rfFieldMeter'
  | 'probeChannelToConnect'
  | 'activeLeadConnect'
  | 'focusedInstrumentId'
  | 'rigolExactEdit'
  | 'addInstrument'
  | 'moveInstrument'
  | 'rotateInstrument'
  | 'removeInstrument'
  | 'setFocusedInstrument'
  | 'requestRigolExactEdit'
  | 'toggleRigolPower'
  | 'toggleRigolRunStop'
  | 'triggerRigolSingle'
  | 'triggerRigolAuto'
  | 'setRigolActiveChannel'
  | 'toggleRigolChannel'
  | 'setRigolChannelVScale'
  | 'stepRigolChannelVScale'
  | 'setRigolChannelOffset'
  | 'stepRigolChannelOffset'
  | 'setRigolChannelCoupling'
  | 'setRigolChannelProbeAttenuation'
  | 'setRigolTimeScale'
  | 'stepRigolTimeScale'
  | 'setRigolHPos'
  | 'stepRigolHPos'
  | 'setRigolTrigChannel'
  | 'setRigolTrigLevel'
  | 'stepRigolTrigLevel'
  | 'setRigolTrigMode'
  | 'toggleRigolTrigSlope'
  | 'toggleRigolMeasure'
  | 'toggleRigolAllMeasure'
  | 'toggleRigolCursor'
  | 'toggleRigolMeasurement'
  | 'setRigolMeasurements'
  | 'resetRigolDefaults'
  | 'toggleRigolDisplayMenu'
  | 'toggleRigolMeasureMenu'
  | 'setRigolGridBrightness'
  | 'toggleRigolDisplayVectors'
  | 'toggleRigolPersistence'
  | 'toggleRigolBwLimit'
  | 'setProbeChannelToConnect'
  | 'connectRigolProbe'
  | 'toggleRigolCalProbe'
  | 'togglePsuPower'
  | 'togglePsuOutput'
  | 'setPsuActiveCh'
  | 'setPsuVoltage'
  | 'stepPsuVoltageCoarse'
  | 'stepPsuVoltageFine'
  | 'setPsuCurrentLimit'
  | 'stepPsuCurrentAtomic'
  | 'connectPsuLead'
  | 'disconnectPsuChannelLeads'
  | 'toggleAcPower'
  | 'toggleAcOutput'
  | 'setAcVrms'
  | 'stepAcVrmsAtomic'
  | 'setAcFreqHz'
  | 'toggleAcFineMode'
  | 'stepAcFreqDecade'
  | 'stepAcFreqAtomic'
  | 'setAcWaveform'
  | 'setAcCurrentLimit'
  | 'connectAcLead'
  | 'disconnectAcLeads'
  | 'toggleDmmPower'
  | 'setDmmMode'
  | 'stepDmmMode'
  | 'toggleDmmHold'
  | 'toggleDmmRel'
  | 'cycleDmmMinMax'
  | 'cycleDmmRange'
  | 'toggleDmmBacklight'
  | 'connectDmmProbe'
  | 'disconnectDmmProbes'
  | 'toggleFuncGenPower'
  | 'setFuncGenActiveCh'
  | 'toggleFuncGenChannel'
  | 'setFuncGenWaveform'
  | 'setFuncGenFreqHz'
  | 'stepFuncGenFreqDecade'
  | 'setFuncGenVpp'
  | 'setFuncGenOffsetV'
  | 'setFuncGenDutyPct'
  | 'setFuncGenPhaseDeg'
  | 'toggleFuncGenLoadImpedance'
  | 'toggleFuncGenInvert'
  | 'setFuncGenSynthMode'
  | 'setFuncGenModType'
  | 'setFuncGenModParams'
  | 'setFuncGenSweepParams'
  | 'setFuncGenBurstCycles'
  | 'copyFuncGenCh1ToCh2'
  | 'connectFuncGenLead'
  | 'disconnectFuncGenLeads'
  | 'toggleSpectrumPower'
  | 'setSpectrumCenterFreqHz'
  | 'setSpectrumSpanHz'
  | 'setSpectrumFullSpan'
  | 'toggleSpectrumZeroSpan'
  | 'setSpectrumRefLevelDbm'
  | 'setSpectrumScaleDbPerDiv'
  | 'setSpectrumRbwHz'
  | 'toggleSpectrumPreamp'
  | 'setSpectrumAttenDb'
  | 'setSpectrumTraceMode'
  | 'toggleSpectrumDeltaMarker'
  | 'stepSpectrumNextPeak'
  | 'setSpectrumPeakToCenter'
  | 'toggleSpectrumAirSense'
  | 'toggleSpectrumWaterfall'
  | 'toggleSpectrumTg'
  | 'setSpectrumTgLevelDbm'
  | 'toggleSpectrumPeakHold'
  | 'autoTuneSpectrumToPeak'
  | 'presetSpectrumAnalyzer'
  | 'connectSpectrumLead'
  | 'disconnectSpectrumLeads'
  | 'toggleRfFieldMeterPower'
  | 'setRfFieldMeterMode'
  | 'cycleRfFieldMeterMode'
  | 'setRfFieldMeterAxis'
  | 'cycleRfFieldMeterAxis'
  | 'setRfFieldMeterBand'
  | 'cycleRfFieldMeterBand'
  | 'setRfFieldMeterDetector'
  | 'toggleRfFieldMeterPeakHold'
  | 'resetRfFieldMeterPeak'
  | 'setRfFieldMeterUnit'
  | 'toggleRfFieldMeterUnit'
  | 'toggleRfFieldMeterAlarm'
  | 'cycleRfFieldMeterAlarmThreshold'
  | 'toggleRfFieldMeterFreeze'
  | 'startConnectingLead'
  | 'connectActiveLeadToHole'
>;

export const AC_FREQ_MIN_HZ = 10;
export const AC_FREQ_MAX_HZ = 10_000_000;

/**
 * Compute next AC source frequency for decade-aware atomic stepping:
 * - [10..99] Hz: 1 Hz normal / 0.1 Hz fine
 * - [100..999] Hz: 10 Hz normal / 1 Hz fine
 * - ...
 * - [1 MHz..10 MHz]: 100 kHz normal / 10 kHz fine
 * Smoothly steps down across exact power-of-10 boundaries (e.g. 1000 -> 990, 100 -> 99 / 99.9).
 */
export function stepAcFreqValue(currentHz: number, deltaSteps: number, fineMode: boolean): number {
  const count = Math.trunc(deltaSteps);
  if (count === 0) return Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, currentHz));
  const dir = count > 0 ? 1 : -1;
  let f = Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, currentHz));

  for (let i = 0; i < Math.abs(count); i++) {
    const exp = Math.floor(Math.log10(Math.max(AC_FREQ_MIN_HZ, f)));
    let decadeBase = Math.pow(10, Math.min(6, Math.max(1, exp)));
    // Smooth boundary drop when decrementing from an exact power of 10 (e.g. 100 -> 99, 1000 -> 990, 1e6 -> 990k)
    if (dir < 0 && f <= decadeBase + 1e-9 && decadeBase > AC_FREQ_MIN_HZ) {
      decadeBase /= 10;
    }
    const baseStep = decadeBase / 10; // 1 Hz in 10..99, 10 Hz in 100..999, ..., 100 kHz in 1M..10M
    const step = fineMode ? baseStep / 10 : baseStep;
    f = Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, f + dir * step));
    f = f < 100 ? Number(f.toFixed(1)) : Math.round(f);
  }
  return f;
}

/** Pick 1-2-5 V/div so AC Vpp fills ~3.2–5.0 vertical divisions (or up to maxDivs in multi-channel lanes) */
function pickRigolAutoVScale(vpp: number, maxDivs = 5.2): number {
  const safeVpp = Math.max(0.001, vpp);
  for (const s of RIGOL_V_SCALES) {
    if (safeVpp / s <= maxDivs) return s;
  }
  return RIGOL_V_SCALES[RIGOL_V_SCALES.length - 1];
}

/** Pick 1-2-5 V/div for steady DC so |Vavg| sits cleanly ~1.5–2.5 divs from 0 V without clipping */
function pickRigolAutoDcVScale(vavg: number): number {
  const mag = Math.abs(vavg);
  if (mag < 0.02) return 1.0;
  for (const s of RIGOL_V_SCALES) {
    if (mag / s <= 2.6) return Math.max(0.1, s);
  }
  return RIGOL_V_SCALES[RIGOL_V_SCALES.length - 1];
}

/** Pick 1-2-5 timeScaleUs so ~2.0–3.2 full cycles fit across 12 horizontal divisions */
function pickRigolAutoTimeScaleUs(freqHz: number): number {
  const periodUs = 1e6 / Math.max(0.05, freqHz);
  let bestTs = RIGOL_TIME_SCALES_US[0];
  let bestScore = Infinity;
  for (const ts of RIGOL_TIME_SCALES_US) {
    const cycles = (12 * ts) / periodUs;
    const distLog = Math.abs(Math.log(Math.max(cycles, 1e-6) / 2.55));
    const inSweetSpot = cycles >= 2.0 && cycles <= 3.2;
    const score = inSweetSpot ? distLog * 0.5 : distLog + 0.35;
    if (score < bestScore) {
      bestScore = score;
      bestTs = ts;
    }
  }
  return bestTs;
}

export const createInstrumentsSlice: StudioSliceCreator<InstrumentsSlice> = (set, get) => ({
  instruments: [],
  rigol: createDefaultRigolState(),
  psu: createDefaultPsuState(),
  acSource: createDefaultAcSourceState(),
  multimeter: createDefaultMultimeterState(),
  funcGen: createDefaultFuncGenState(),
  spectrumAnalyzer: createDefaultSpectrumAnalyzerState(),
  rfFieldMeter: createDefaultRfFieldMeterState(),
  probeChannelToConnect: 1,
  activeLeadConnect: null,
  focusedInstrumentId: null,
  rigolExactEdit: null,

  // ==================== BENCH INSTRUMENTS ====================
  addInstrument: (catalogId, pos) => {
    const s = get();
    const device = getCatalogDevice(catalogId);
    const scene = {
      modules: s.modules,
      components: s.components,
      instruments: s.instruments,
      sceneObjects: s.sceneObjects,
    };

    let targetX: number;
    let targetZ: number;
    let targetRotY: number;

    if (pos !== undefined) {
      targetX = pos.x;
      targetZ = pos.z;
      targetRotY = pos.rotationY ?? 0;
      const col = checkWorkbenchEntityCollision(
        {
          kind: 'instrument',
          catalogId,
          x: targetX,
          z: targetZ,
          rotationY: targetRotY,
        },
        scene
      );
      if (col.blocked) {
        set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
        return null;
      }
    } else {
      const clearPose = findClearInstrumentPose(catalogId, scene);
      const fallbackPose = defaultInstrumentBenchPose(catalogId, s.instruments, s.modules, s.components);
      const chosen = clearPose ?? fallbackPose;
      targetX = chosen.x;
      targetZ = chosen.z;
      targetRotY = chosen.rotationY;
    }

    const inst: PlacedInstrument = {
      id: nextUid('inst'),
      catalogId,
      label: nextDesignator(device?.designatorPrefix ?? 'INST', s.instruments),
      x: targetX,
      y: 0,
      z: targetZ,
      rotationY: targetRotY,
    };
    const instruments = [...s.instruments, inst];
    const pickedDeviceIds = s.pickedDeviceIds.includes(catalogId)
      ? s.pickedDeviceIds
      : [...s.pickedDeviceIds, catalogId];

    set({
      ...pushHistory(s),
      instruments,
      pickedDeviceIds,
      collisionWarning: null,
      selection: { kind: 'instrument', id: inst.id },
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires: s.wires,
        instruments,
        rigol: s.rigol,
      }),
    });
    return inst;
  },

  moveInstrument: (id, x, z, rotationY) => {
    const s = get();
    const existing = s.instruments.find((i) => i.id === id);
    if (!existing) return;
    const nextRotY = rotationY ?? existing.rotationY;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'instrument',
        catalogId: existing.catalogId,
        x,
        z,
        rotationY: nextRotY,
        excludeId: id,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const instruments = s.instruments.map((i) =>
      i.id === id ? { ...i, x, z, rotationY: nextRotY } : i
    );
    set({
      ...pushHistory(s),
      instruments,
      collisionWarning: null,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'instrument' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
    });
  },

  rotateInstrument: (id, deltaDeg = 90) => {
    const s = get();
    const existing = s.instruments.find((i) => i.id === id);
    if (!existing) return;
    const nextRotY = existing.rotationY + (deltaDeg * Math.PI) / 180;
    const col = checkWorkbenchEntityCollision(
      {
        kind: 'instrument',
        catalogId: existing.catalogId,
        x: existing.x,
        z: existing.z,
        rotationY: nextRotY,
        excludeId: id,
      },
      {
        modules: s.modules,
        components: s.components,
        instruments: s.instruments,
        sceneObjects: s.sceneObjects,
      }
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const instruments = s.instruments.map((i) =>
      i.id === id ? { ...i, rotationY: nextRotY } : i
    );
    set({ ...pushHistory(s), instruments, collisionWarning: null });
  },

  removeInstrument: (id) => {
    const s = get();
    const removed = s.instruments.find((i) => i.id === id);
    if (!removed) return;
    const instruments = s.instruments.filter((i) => i.id !== id);
    const nextRigol = structuredCloneSafe(s.rigol);
    let nextPsu = s.psu;
    let nextAc = s.acSource;
    let nextDmm = s.multimeter;

    const hasRigol = instruments.some((i) => i.catalogId === 'inst-rigol-ds1054z');
    const hasPsu = instruments.some((i) => i.catalogId === 'inst-matrix-psu');
    const hasAc = instruments.some((i) => i.catalogId === 'inst-aps-500x');
    const hasDmm = instruments.some((i) => i.catalogId === 'inst-rolls-mu118');
    const hasFuncGen = instruments.some((i) => i.catalogId === 'inst-rigol-dg1022z');
    const hasSpectrum = instruments.some((i) => i.catalogId === 'inst-rigol-dsa815');
    let nextFuncGen = s.funcGen;
    let nextSpectrum = s.spectrumAnalyzer;

    if (!hasFuncGen) {
      nextFuncGen = {
        ...s.funcGen,
        ch1: { ...s.funcGen.ch1, enabled: false, target: null, gndTarget: null },
        ch2: { ...s.funcGen.ch2, enabled: false, target: null, gndTarget: null },
      };
    }
    if (!hasSpectrum) {
      nextSpectrum = {
        ...s.spectrumAnalyzer,
        rfInTarget: null,
        tgOutTarget: null,
        tgEnabled: false,
      };
    }

    if (!hasRigol) {
      for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
        nextRigol.channels[ch].probeTarget = null;
      }
      nextRigol.calLugActive = false;
    }
    if (!hasPsu) {
      nextPsu = {
        ...s.psu,
        outputEnabled: false,
        posTarget: null,
        negTarget: null,
        ch2PosTarget: null,
        ch2NegTarget: null,
        ch1ActualV: 0,
        ch1ActualA: 0,
        ch1Mode: 'OFF',
        ch2ActualV: 0,
        ch2ActualA: 0,
        ch2Mode: 'OFF',
      };
    }
    if (!hasAc) {
      nextAc = {
        ...s.acSource,
        outputEnabled: false,
        hotTarget: null,
        neutralTarget: null,
        actualVrms: 0,
        actualIrms: 0,
        ocpShort: false,
      };
    }
    if (!hasDmm) {
      nextDmm = {
        ...s.multimeter,
        power: false,
        mode: 'OFF',
        redTarget: null,
        blackTarget: null,
        hold: false,
        heldDisplay: null,
        relActive: false,
        relReference: null,
        minMaxMode: 'live',
        minValue: null,
        maxValue: null,
        continuityBeep: false,
        overload: false,
        liveReading: null,
        liveUnit: '',
        liveFormatted: 'OFF',
      };
    }

    const removedLeadInst =
      (s.activeLeadConnect?.instrument === 'rigol' && !hasRigol) ||
      (s.activeLeadConnect?.instrument === 'psu' && !hasPsu) ||
      (s.activeLeadConnect?.instrument === 'ac' && !hasAc) ||
      (s.activeLeadConnect?.instrument === 'dmm' && !hasDmm) ||
      (s.activeLeadConnect?.instrument === 'funcgen' && !hasFuncGen) ||
      (s.activeLeadConnect?.instrument === 'spectrum' && !hasSpectrum);

    set({
      ...pushHistory(s),
      instruments,
      rigol: nextRigol,
      psu: nextPsu,
      acSource: nextAc,
      multimeter: nextDmm,
      funcGen: nextFuncGen,
      spectrumAnalyzer: nextSpectrum,
      activeLeadConnect: removedLeadInst ? null : s.activeLeadConnect,
      activeTool: removedLeadInst && s.activeTool === 'probe' ? 'select' : s.activeTool,
      rigolExactEdit: !hasRigol ? null : s.rigolExactEdit,
      focusedInstrumentId: s.focusedInstrumentId === id ? null : s.focusedInstrumentId,
      selection: s.selection?.kind === 'instrument' && s.selection.id === id ? null : s.selection,
      movingBenchEntity:
        s.movingBenchEntity?.kind === 'instrument' && s.movingBenchEntity.id === id
          ? null
          : s.movingBenchEntity,
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires: s.wires,
        instruments,
        rigol: nextRigol,
        movingComponentId: s.movingComponentId,
      }),
    });
    syncInstrumentAfterMutation(get);
  },

  setFocusedInstrument: (id) => {
    const s = get();
    const prevSeq = s.cameraCommand?.seq ?? 0;
    const inst = id ? s.instruments.find((i) => i.id === id) : null;
    const preset: CameraPreset = !id
      ? 'home'
      : inst?.catalogId === 'inst-rigol-ds1054z'
        ? 'rigol-focus'
        : 'instrument-focus';

    set({
      focusedInstrumentId: id,
      rigolExactEdit: id ? s.rigolExactEdit : null,
      cameraCommand: { seq: prevSeq + 1, preset, targetId: id ?? undefined },
    });
  },

  requestRigolExactEdit: (req) => {
    const prevSeq = get().rigolExactEdit?.seq ?? 0;
    set({ rigolExactEdit: req ? { ...req, seq: prevSeq + 1 } : null });
  },

  // ==================== RIGOL DS1054Z CONTROLS ====================
  toggleRigolPower: () => set((s) => ({ rigol: { ...s.rigol, power: !s.rigol.power } })),
  toggleRigolRunStop: () =>
    set((s) => ({ rigol: { ...s.rigol, running: !s.rigol.running, singleArmed: false } })),
  triggerRigolSingle: () =>
    set((s) => ({ rigol: { ...s.rigol, running: true, singleArmed: true, trigMode: 'SINGLE' } })),

  triggerRigolAuto: () =>
    set((s) => {
      const next = structuredCloneSafe(s.rigol);
      next.power = true;
      next.running = true;
      next.singleArmed = false;
      next.trigMode = 'AUTO';
      next.trigSlope = 'rising';
      next.hPosDivs = 0;
      next.lastAutoSetAt = Date.now();

      const provider = createSimulationSignalProvider({
        getSimResult: () => s.simResult,
        getNetlist: () => s.netlist,
        getFidelity: () => s.globalFidelity,
      });

      interface AnalyzedChannel {
        ch: RigolChannelId;
        vpp: number;
        vmax: number;
        vmin: number;
        vavg: number;
        freqHz: number | null;
        isTimeVarying: boolean;
        vScale: number;
        offsetDivs: number;
      }

      const analyzed: AnalyzedChannel[] = [];
      const fallbackSpansS = [2e-7, 2e-6, 3e-5, 3e-4, 3e-2, 0.3];
      const activeFg =
        s.funcGen.power && s.funcGen.ch1.enabled
          ? s.funcGen.ch1
          : s.funcGen.power && s.funcGen.ch2.enabled
            ? s.funcGen.ch2
            : null;

      for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
        const target = next.channels[ch].probeTarget;
        if (!target || target.kind === 'disconnected') continue;
        // Authentic RIGOL :AUToscale exits GND coupling so real signal is visible
        if (next.channels[ch].coupling === 'GND') {
          next.channels[ch].coupling = 'DC';
        }
        const chCoupling = next.channels[ch].coupling;
        const chAtten = next.channels[ch].probeAttenuation ?? 1;

        let netId: string | null = null;
        const candidateSpans: number[] = [];

        if (target.kind === 'cal-lug') {
          candidateSpans.push(3e-3); // 3 cycles of 1 kHz CAL
        } else if (target.kind === 'hole') {
          const hk = makeHoleKey(target.boardId, target.holeId);
          netId = s.netlist.holeToNet[hk] ?? null;
          const wave = netId ? s.simResult.transientWaveforms[netId] : undefined;
          if (wave?.periodS && wave.periodS > 0) {
            candidateSpans.push(wave.periodS * 3);
          } else if (wave && wave.timesS.length >= 2) {
            const wSpan = wave.timesS[wave.timesS.length - 1];
            if (wSpan > 0) candidateSpans.push(wSpan * 2.5);
          }
          if (s.acSource.power && s.acSource.outputEnabled && s.acSource.freqHz > 0) {
            candidateSpans.push(3 / Math.max(AC_FREQ_MIN_HZ, s.acSource.freqHz));
          }
          if (activeFg && activeFg.freqHz > 0) {
            candidateSpans.push(3 / Math.max(1, activeFg.freqHz));
          }
          candidateSpans.push(...fallbackSpansS);
        }

        let bestVpp = 0;
        let bestVmax = 0;
        let bestVmin = 0;
        let bestVavg = 0;
        let bestFreq: number | null = null;
        let hasSample = false;

        for (const spanS of candidateSpans) {
          const frame = provider.sampleChannel(
            ch,
            target,
            spanS,
            256,
            s.simResult.simTimeS,
            netId
          );
          const m = computeRigolWaveformMeasurements(frame);
          const vpp = m.vpp ?? frame.vpp;
          const rawVavg = m.vavg ?? frame.vavg;
          const rawVmax = m.vmax ?? frame.vmax;
          const rawVmin = m.vmin ?? frame.vmin;
          const vmax = chCoupling === 'AC' ? rawVmax - rawVavg : rawVmax;
          const vmin = chCoupling === 'AC' ? rawVmin - rawVavg : rawVmin;
          const vavg = chCoupling === 'AC' ? 0 : rawVavg;
          const freq = m.freq ?? frame.frequencyHz;

          if (!hasSample || (freq && freq > 0 && !bestFreq) || vpp > bestVpp + 0.02) {
            hasSample = true;
            bestVpp = vpp;
            bestVmax = vmax;
            bestVmin = vmin;
            bestVavg = vavg;
            if (freq && freq > 0) bestFreq = freq;
          }
          // Stop scanning once we've locked a crisp periodic waveform or verified DC from primary span
          if (bestVpp >= 0.05 && bestFreq && bestFreq > 0) break;
          if (target.kind === 'cal-lug') break;
          if (
            target.kind === 'hole' &&
            netId &&
            !s.simResult.transientWaveforms[netId]
          ) {
            break;
          }
        }

        const isTimeVarying = bestVpp >= 0.05 && bestFreq !== null && bestFreq > 0;
        const rawVScale = isTimeVarying
          ? pickRigolAutoVScale(bestVpp, 5.2)
          : pickRigolAutoDcVScale(bestVavg);
        const vScale = Math.max(0.001 * chAtten, Math.min(10 * chAtten, rawVScale));
        const midV = isTimeVarying ? 0.5 * (bestVmax + bestVmin) : bestVavg;
        const offsetDivs = isTimeVarying
          ? Number(Math.max(-3.5, Math.min(3.5, -midV / vScale)).toFixed(2))
          : 0;

        analyzed.push({
          ch,
          vpp: bestVpp,
          vmax: bestVmax,
          vmin: bestVmin,
          vavg: bestVavg,
          freqHz: bestFreq,
          isTimeVarying,
          vScale,
          offsetDivs,
        });
      }

      if (analyzed.length === 0) {
        // No physical probes attached: configure active channel cleanly from energized AC source, DG1022Z, or default
        if (s.acSource.power && s.acSource.outputEnabled) {
          next.timeScaleUs = pickRigolAutoTimeScaleUs(s.acSource.freqHz);
          const vppEst =
            s.acSource.waveform === 'square'
              ? s.acSource.vrms * 2
              : s.acSource.waveform === 'triangle'
                ? s.acSource.vrms * Math.sqrt(3) * 2
                : s.acSource.vrms * Math.SQRT2 * 2;
          const actAtten = next.channels[next.activeCh].probeAttenuation ?? 1;
          next.channels[next.activeCh].enabled = true;
          next.channels[next.activeCh].vScale = Math.max(
            0.001 * actAtten,
            Math.min(10 * actAtten, pickRigolAutoVScale(vppEst, 5.2))
          );
          next.channels[next.activeCh].offsetDivs = 0;
          next.trigCh = next.activeCh;
          next.trigLevel = 0;
        } else if (activeFg) {
          next.timeScaleUs = pickRigolAutoTimeScaleUs(activeFg.freqHz);
          const actAtten = next.channels[next.activeCh].probeAttenuation ?? 1;
          next.channels[next.activeCh].enabled = true;
          next.channels[next.activeCh].vScale = Math.max(
            0.001 * actAtten,
            Math.min(10 * actAtten, pickRigolAutoVScale(activeFg.vpp, 5.2))
          );
          next.channels[next.activeCh].offsetDivs = 0;
          next.trigCh = next.activeCh;
          next.trigLevel = activeFg.offsetV ?? 0;
        } else {
          next.timeScaleUs = 500;
          next.channels[next.activeCh].enabled = true;
          next.channels[next.activeCh].vScale = 2.0;
          next.channels[next.activeCh].offsetDivs = 0;
          next.trigCh = next.activeCh;
          next.trigLevel = 0;
        }
        return { rigol: next };
      }

      // Enable every connected channel and hide disconnected noisy channels (authentic RIGOL :AUToscale behavior)
      const connectedSet = new Set(analyzed.map((a) => a.ch));
      for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
        next.channels[ch].enabled = connectedSet.has(ch);
      }

      // Cleanly stack multiple connected channels if their vertical screen bands overlap
      if (analyzed.length > 1) {
        let overlaps = false;
        for (let i = 0; i < analyzed.length && !overlaps; i++) {
          const a = analyzed[i];
          const aLo = a.offsetDivs + a.vmin / a.vScale;
          const aHi = a.offsetDivs + a.vmax / a.vScale;
          for (let j = i + 1; j < analyzed.length; j++) {
            const b = analyzed[j];
            const bLo = b.offsetDivs + b.vmin / b.vScale;
            const bHi = b.offsetDivs + b.vmax / b.vScale;
            if (Math.min(aHi, bHi) - Math.max(aLo, bLo) > -0.35) {
              overlaps = true;
              break;
            }
          }
        }
        if (overlaps) {
          const lanesByCount: Record<number, { centers: number[]; maxDivs: number }> = {
            2: { centers: [1.75, -1.75], maxDivs: 3.1 },
            3: { centers: [2.25, 0, -2.25], maxDivs: 2.0 },
            4: { centers: [2.45, 0.85, -0.85, -2.45], maxDivs: 1.45 },
          };
          const layout = lanesByCount[analyzed.length] ?? lanesByCount[4];
          analyzed.forEach((a, idx) => {
            const laneCenter = layout.centers[idx] ?? 0;
            if (a.isTimeVarying) {
              a.vScale = pickRigolAutoVScale(a.vpp, layout.maxDivs);
              const midV = 0.5 * (a.vmax + a.vmin);
              a.offsetDivs = Number(
                Math.max(-3.5, Math.min(3.5, laneCenter - midV / a.vScale)).toFixed(2)
              );
            } else {
              a.vScale = pickRigolAutoDcVScale(a.vavg);
              a.offsetDivs = Number(
                Math.max(-3.5, Math.min(3.5, laneCenter - a.vavg / a.vScale)).toFixed(2)
              );
            }
          });
        }
      }

      for (const a of analyzed) {
        next.channels[a.ch].vScale = a.vScale;
        next.channels[a.ch].offsetDivs = a.offsetDivs;
      }

      // Trigger on lowest active time-varying channel, else lowest active connected channel
      const primary = analyzed.find((a) => a.isTimeVarying) ?? analyzed[0];
      next.activeCh = primary.ch;
      next.trigCh = primary.ch;
      const trigMid = primary.isTimeVarying
        ? 0.5 * (primary.vmax + primary.vmin)
        : primary.vavg;
      next.trigLevel = Number(Math.max(-50, Math.min(50, trigMid)).toFixed(3));
      next.timeScaleUs =
        primary.isTimeVarying && primary.freqHz
          ? pickRigolAutoTimeScaleUs(primary.freqHz)
          : 500;

      return { rigol: next };
    }),

  setRigolActiveChannel: (ch) =>
    set((s) => ({
      rigol: { ...s.rigol, activeCh: ch },
      probeChannelToConnect: ch,
    })),

  toggleRigolChannel: (ch) =>
    set((s) => {
      const cur = s.rigol.channels[ch];
      return {
        rigol: {
          ...s.rigol,
          activeCh: !cur.enabled ? ch : s.rigol.activeCh,
          channels: { ...s.rigol.channels, [ch]: { ...cur, enabled: !cur.enabled } },
        },
      };
    }),

  setRigolChannelVScale: (ch, vScale) =>
    set((s) => {
      if (!Number.isFinite(vScale) || vScale <= 0) return s;
      const atten = s.rigol.channels[ch].probeAttenuation ?? 1;
      const clamped = Math.max(0.001 * atten, Math.min(10 * atten, vScale));
      return {
        rigol: {
          ...s.rigol,
          channels: { ...s.rigol.channels, [ch]: { ...s.rigol.channels[ch], vScale: clamped } },
        },
      };
    }),

  stepRigolChannelVScale: (ch, deltaSteps) => {
    const chState = get().rigol.channels[ch];
    const atten = chState.probeAttenuation ?? 1;
    const allowed = RIGOL_V_SCALES.filter((v) => v >= 0.001 * atten - 1e-9 && v <= 10 * atten + 1e-9);
    get().setRigolChannelVScale(ch, stepSequenceValue(chState.vScale, allowed, deltaSteps));
  },

  setRigolChannelOffset: (ch, offsetDivs) =>
    set((s) => {
      if (!Number.isFinite(offsetDivs)) return s;
      const clamped = Math.max(-6, Math.min(6, offsetDivs));
      return {
        rigol: {
          ...s.rigol,
          channels: {
            ...s.rigol.channels,
            [ch]: { ...s.rigol.channels[ch], offsetDivs: Number(clamped.toFixed(2)) },
          },
        },
      };
    }),

  stepRigolChannelOffset: (ch, delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const cur = get().rigol.channels[ch].offsetDivs;
    get().setRigolChannelOffset(ch, cur + delta * 0.05);
  },

  setRigolChannelCoupling: (ch, coupling) =>
    set((s) => ({
      rigol: {
        ...s.rigol,
        channels: { ...s.rigol.channels, [ch]: { ...s.rigol.channels[ch], coupling } },
      },
    })),

  setRigolChannelProbeAttenuation: (ch, atten) =>
    set((s) => {
      const cur = s.rigol.channels[ch];
      const minV = 0.001 * atten;
      const maxV = 10 * atten;
      const nextVScale = Number(Math.max(minV, Math.min(maxV, cur.vScale)).toFixed(4));
      return {
        rigol: {
          ...s.rigol,
          channels: {
            ...s.rigol.channels,
            [ch]: { ...cur, probeAttenuation: atten, vScale: nextVScale },
          },
        },
      };
    }),

  setRigolTimeScale: (timeScaleUs) =>
    set((s) => {
      if (!Number.isFinite(timeScaleUs) || timeScaleUs <= 0) return s;
      return { rigol: { ...s.rigol, timeScaleUs: Math.max(0.005, Math.min(50_000_000, timeScaleUs)) } };
    }),

  stepRigolTimeScale: (deltaSteps) => {
    const cur = get().rigol.timeScaleUs;
    get().setRigolTimeScale(stepSequenceValue(cur, RIGOL_TIME_SCALES_US, deltaSteps));
  },

  setRigolHPos: (hPosDivs) =>
    set((s) => {
      if (!Number.isFinite(hPosDivs)) return s;
      return { rigol: { ...s.rigol, hPosDivs: Number(Math.max(-6, Math.min(6, hPosDivs)).toFixed(2)) } };
    }),

  stepRigolHPos: (delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    get().setRigolHPos(get().rigol.hPosDivs + delta * 0.05);
  },

  setRigolTrigChannel: (ch) => set((s) => ({ rigol: { ...s.rigol, trigCh: ch } })),

  setRigolTrigLevel: (volts) =>
    set((s) => {
      if (!Number.isFinite(volts)) return s;
      return { rigol: { ...s.rigol, trigLevel: Number(Math.max(-50, Math.min(50, volts)).toFixed(5)) } };
    }),

  stepRigolTrigLevel: (delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const rigol = get().rigol;
    const trigVScale = rigol.channels[rigol.trigCh].vScale;
    const stepV = 0.05 * trigVScale;
    get().setRigolTrigLevel(rigol.trigLevel + delta * stepV);
  },

  setRigolTrigMode: (mode) => set((s) => ({ rigol: { ...s.rigol, trigMode: mode } })),
  toggleRigolTrigSlope: () =>
    set((s) => ({ rigol: { ...s.rigol, trigSlope: s.rigol.trigSlope === 'rising' ? 'falling' : 'rising' } })),
  toggleRigolMeasure: () => set((s) => ({ rigol: { ...s.rigol, showMeasure: !s.rigol.showMeasure } })),
  toggleRigolAllMeasure: () =>
    set((s) => {
      const nextAll = !(s.rigol.showAllMeasure ?? false);
      return {
        rigol: {
          ...s.rigol,
          showAllMeasure: nextAll,
          showMeasure: nextAll ? true : s.rigol.showMeasure,
        },
      };
    }),
  toggleRigolCursor: () => set((s) => ({ rigol: { ...s.rigol, showCursor: !s.rigol.showCursor } })),

  toggleRigolMeasurement: (id) =>
    set((s) => {
      const cur = s.rigol.selectedMeasurements;
      let next: RigolMeasurementId[];
      if (cur.includes(id)) {
        next = cur.filter((m) => m !== id);
      } else if (cur.length < MAX_RIGOL_MEASUREMENTS) {
        next = [...cur, id];
      } else {
        // Keep newest 5 when user selects a 6th
        next = [...cur.slice(1), id];
      }
      return {
        rigol: {
          ...s.rigol,
          showMeasure: next.length > 0 ? true : s.rigol.showMeasure,
          selectedMeasurements: next,
        },
      };
    }),

  setRigolMeasurements: (ids) =>
    set((s) => {
      const unique = Array.from(new Set(ids)).slice(0, MAX_RIGOL_MEASUREMENTS);
      return {
        rigol: {
          ...s.rigol,
          selectedMeasurements: unique,
        },
      };
    }),

  resetRigolDefaults: () =>
    set((s) => {
      const fresh = createDefaultRigolState();
      // Preserve connected physical probe leads while restoring factory scope setup
      for (const ch of [1, 2, 3, 4] as RigolChannelId[]) {
        fresh.channels[ch].probeTarget = s.rigol.channels[ch].probeTarget;
        if (fresh.channels[ch].probeTarget) {
          fresh.channels[ch].enabled = true;
        }
      }
      fresh.power = true;
      fresh.calLugActive = computeCalLugActive(fresh);
      return { rigol: fresh };
    }),

  toggleRigolDisplayMenu: () =>
    set((s) => {
      const nextOpen = !s.rigol.displayMenuOpen;
      return {
        rigol: {
          ...s.rigol,
          displayMenuOpen: nextOpen,
          measureMenuOpen: nextOpen ? false : s.rigol.measureMenuOpen,
        },
      };
    }),

  toggleRigolMeasureMenu: () =>
    set((s) => {
      const nextOpen = !s.rigol.measureMenuOpen;
      return {
        rigol: {
          ...s.rigol,
          measureMenuOpen: nextOpen,
          displayMenuOpen: nextOpen ? false : s.rigol.displayMenuOpen,
        },
      };
    }),

  setRigolGridBrightness: (brightness) =>
    set((s) => {
      if (!Number.isFinite(brightness)) return s;
      const clamped = Number(Math.max(0.15, Math.min(1.0, brightness)).toFixed(2));
      return { rigol: { ...s.rigol, gridBrightness: clamped } };
    }),

  toggleRigolDisplayVectors: () =>
    set((s) => ({
      rigol: { ...s.rigol, displayVectors: !(s.rigol.displayVectors ?? true) },
    })),

  toggleRigolPersistence: () =>
    set((s) => ({
      rigol: { ...s.rigol, persistence: !(s.rigol.persistence ?? false) },
    })),

  toggleRigolBwLimit: () =>
    set((s) => ({
      rigol: { ...s.rigol, bwLimit: !(s.rigol.bwLimit ?? false) },
    })),

  setProbeChannelToConnect: (ch) =>
    set({
      probeChannelToConnect: ch,
      activeLeadConnect: { instrument: 'rigol', channel: ch },
    }),

  connectRigolProbe: (ch, target) => {
    const s = get();
    const nextRigol = structuredCloneSafe(s.rigol);
    const normalizedTarget = target && target.kind !== 'disconnected' ? target : null;
    nextRigol.channels[ch].probeTarget = normalizedTarget;
    if (normalizedTarget) {
      nextRigol.channels[ch].enabled = true;
      nextRigol.activeCh = ch;
    }
    nextRigol.calLugActive = computeCalLugActive(nextRigol);

    set({
      ...pushHistory(s),
      rigol: nextRigol,
      netlist: recomputeNetlist({
        modules: s.modules,
        components: s.components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: nextRigol,
      }),
    });
    syncInstrumentAfterMutation(get);
  },

  toggleRigolCalProbe: (ch) => {
    const s = get();
    const targetCh = ch ?? s.rigol.activeCh;
    const current = s.rigol.channels[targetCh].probeTarget;
    if (current?.kind === 'cal-lug') {
      get().connectRigolProbe(targetCh, null);
    } else {
      const instId = s.instruments.find((i) => i.catalogId === 'inst-rigol-ds1054z')?.id ?? 'rigol-default';
      get().connectRigolProbe(targetCh, { kind: 'cal-lug', instrumentId: instId });
    }
  },

  // ==================== MATRIX MPS-3005H-3 DC PSU ====================
  togglePsuPower: () => {
    set((s) => {
      const nextPower = !s.psu.power;
      const nextOut = nextPower ? s.psu.outputEnabled : false;
      return {
        psu: {
          ...s.psu,
          power: nextPower,
          outputEnabled: nextOut,
          ...(!nextOut
            ? {
                ch1ActualV: 0,
                ch1ActualA: 0,
                ch1Mode: 'OFF' as const,
                ch2ActualV: 0,
                ch2ActualA: 0,
                ch2Mode: 'OFF' as const,
              }
            : {}),
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  togglePsuOutput: () => {
    set((s) => {
      const nextOut = !s.psu.outputEnabled;
      return {
        psu: {
          ...s.psu,
          power: true,
          outputEnabled: nextOut,
          ...(!nextOut
            ? {
                ch1ActualV: 0,
                ch1ActualA: 0,
                ch1Mode: 'OFF' as const,
                ch2ActualV: 0,
                ch2ActualA: 0,
                ch2Mode: 'OFF' as const,
              }
            : {}),
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setPsuActiveCh: (activeCh) => set((s) => ({ psu: { ...s.psu, activeCh } })),

  setPsuVoltage: (ch, volts) =>
    set((s) => {
      if (!Number.isFinite(volts)) return s;
      const clamped = Number(Math.max(0, Math.min(30, volts)).toFixed(2));
      return {
        psu: ch === 1 ? { ...s.psu, ch1V: clamped } : { ...s.psu, ch2V: clamped },
        schematicDirtyFrom3D: s.appMode === 'schematic' ? s.schematicDirtyFrom3D : false,
      };
    }),

  stepPsuVoltageCoarse: (ch, delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const cur = ch === 1 ? get().psu.ch1V : get().psu.ch2V;
    const step = Math.abs(delta) >= 1 ? Math.round(delta) : Math.sign(delta);
    const curInt = Math.floor(cur + 1e-6);
    const fineTenths = Math.min(9, Math.max(0, Math.round((cur - curInt) * 10)));
    const nextInt = Math.max(0, Math.min(30, curInt + step));
    const nextV = nextInt >= 30 ? 30 : Number((nextInt + fineTenths * 0.1).toFixed(2));
    get().setPsuVoltage(ch, nextV);
  },

  stepPsuVoltageFine: (ch, delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const cur = ch === 1 ? get().psu.ch1V : get().psu.ch2V;
    const step = Math.abs(delta) >= 1 ? Math.round(delta) : Math.sign(delta);
    const curInt = Math.floor(cur + 1e-6);
    if (curInt >= 30) {
      get().setPsuVoltage(ch, 30);
      return;
    }
    const curTenths = Math.min(9, Math.max(0, Math.round((cur - curInt) * 10)));
    // Fine knob rotates strictly one turn across 0.0 .. 0.9 V within the current integer volt
    const nextTenths = Math.max(0, Math.min(9, curTenths + step));
    get().setPsuVoltage(ch, Number((curInt + nextTenths * 0.1).toFixed(2)));
  },

  setPsuCurrentLimit: (ch, amps) =>
    set((s) => {
      if (!Number.isFinite(amps)) return s;
      const clamped = Number(Math.max(0.01, Math.min(5, amps)).toFixed(3));
      return { psu: ch === 1 ? { ...s.psu, ch1ILim: clamped } : { ...s.psu, ch2ILim: clamped } };
    }),

  stepPsuCurrentAtomic: (ch, delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const cur = ch === 1 ? get().psu.ch1ILim : get().psu.ch2ILim;
    get().setPsuCurrentLimit(ch, cur + delta * 0.05);
  },

  connectPsuLead: (ch, polarity, target) => {
    const s = get();
    const nextPsu = { ...s.psu };
    if (ch === 1) {
      if (polarity === 'pos') nextPsu.posTarget = target;
      else nextPsu.negTarget = target;
    } else {
      if (polarity === 'pos') nextPsu.ch2PosTarget = target;
      else nextPsu.ch2NegTarget = target;
    }
    set({ ...pushHistory(s), psu: nextPsu });
    syncInstrumentAfterMutation(get);
  },

  disconnectPsuChannelLeads: (ch) => {
    const s = get();
    const nextPsu = {
      ...s.psu,
      ...(ch === 1
        ? { posTarget: null, negTarget: null }
        : { ch2PosTarget: null, ch2NegTarget: null }),
    };
    set({ ...pushHistory(s), psu: nextPsu });
    syncInstrumentAfterMutation(get);
  },

  // ==================== APS-500X AC POWER SOURCE ====================
  toggleAcPower: () => {
    set((s) => {
      const nextPower = !s.acSource.power;
      const nextOut = nextPower ? s.acSource.outputEnabled : false;
      return {
        acSource: {
          ...s.acSource,
          power: nextPower,
          outputEnabled: nextOut,
          ...(!nextOut ? { actualVrms: 0, actualIrms: 0, ocpShort: false } : {}),
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  toggleAcOutput: () => {
    set((s) => {
      const nextOut = !s.acSource.outputEnabled;
      return {
        acSource: {
          ...s.acSource,
          power: true,
          outputEnabled: nextOut,
          ...(!nextOut ? { actualVrms: 0, actualIrms: 0, ocpShort: false } : {}),
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setAcVrms: (vrms) =>
    set((s) => {
      if (!Number.isFinite(vrms)) return s;
      return {
        acSource: { ...s.acSource, vrms: Number(Math.max(0.1, Math.min(300, vrms)).toFixed(2)) },
        schematicDirtyFrom3D: s.appMode === 'schematic' ? s.schematicDirtyFrom3D : false,
      };
    }),

  stepAcVrmsAtomic: (delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const ac = get().acSource;
    const stepV = ac.fineMode ? 0.1 : 1.0;
    get().setAcVrms(ac.vrms + delta * stepV);
  },

  setAcFreqHz: (freqHz) =>
    set((s) => {
      if (!Number.isFinite(freqHz)) return s;
      const clamped = Math.max(AC_FREQ_MIN_HZ, Math.min(AC_FREQ_MAX_HZ, freqHz));
      const normalized = clamped < 100 ? Number(clamped.toFixed(1)) : Math.round(clamped);
      return {
        acSource: { ...s.acSource, freqHz: normalized },
        schematicDirtyFrom3D: s.appMode === 'schematic' ? s.schematicDirtyFrom3D : false,
      };
    }),

  toggleAcFineMode: () =>
    set((s) => ({
      acSource: { ...s.acSource, fineMode: !(s.acSource.fineMode ?? false) },
    })),

  stepAcFreqDecade: (delta) => {
    if (delta !== -1 && delta !== 1) return;
    const cur = get().acSource.freqHz;
    const next = delta > 0 ? cur * 10 : cur / 10;
    get().setAcFreqHz(next);
  },

  stepAcFreqAtomic: (delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const ac = get().acSource;
    const next = stepAcFreqValue(ac.freqHz, delta, Boolean(ac.fineMode));
    get().setAcFreqHz(next);
  },

  setAcWaveform: (waveform) =>
    set((s) => ({
      acSource: { ...s.acSource, waveform },
      schematicDirtyFrom3D: s.appMode === 'schematic' ? s.schematicDirtyFrom3D : false,
    })),

  setAcCurrentLimit: (amps) =>
    set((s) => {
      if (!Number.isFinite(amps)) return s;
      return { acSource: { ...s.acSource, currentLimitA: Number(Math.max(0.05, Math.min(10, amps)).toFixed(2)) } };
    }),

  connectAcLead: (terminal, target) => {
    const s = get();
    const nextAc = {
      ...s.acSource,
      ...(terminal === 'hot' ? { hotTarget: target } : { neutralTarget: target }),
    };
    set({ ...pushHistory(s), acSource: nextAc });
    syncInstrumentAfterMutation(get);
  },

  disconnectAcLeads: () => {
    const s = get();
    set({
      ...pushHistory(s),
      acSource: { ...s.acSource, hotTarget: null, neutralTarget: null },
    });
    syncInstrumentAfterMutation(get);
  },

  // ==================== ROLLS MU118 MULTIMETER ====================
  toggleDmmPower: () => {
    set((s) => {
      const nextPower = !s.multimeter.power;
      return {
        multimeter: {
          ...s.multimeter,
          power: nextPower,
          mode: nextPower ? (s.multimeter.mode === 'OFF' ? 'DCV' : s.multimeter.mode) : 'OFF',
          hold: nextPower ? s.multimeter.hold : false,
          heldDisplay: nextPower ? s.multimeter.heldDisplay : null,
          relActive: nextPower ? s.multimeter.relActive : false,
          relReference: nextPower ? s.multimeter.relReference : null,
          minMaxMode: nextPower ? s.multimeter.minMaxMode : 'live',
          minValue: nextPower ? s.multimeter.minValue : null,
          maxValue: nextPower ? s.multimeter.maxValue : null,
          continuityBeep: nextPower ? s.multimeter.continuityBeep : false,
          overload: nextPower ? s.multimeter.overload : false,
          liveReading: nextPower ? s.multimeter.liveReading : null,
          liveUnit: nextPower ? s.multimeter.liveUnit : '',
          liveFormatted: nextPower ? s.multimeter.liveFormatted : 'OFF',
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setDmmMode: (mode) => {
    set((s) => ({
      multimeter: {
        ...s.multimeter,
        power: mode !== 'OFF',
        mode,
        hold: false,
        heldDisplay: null,
        relActive: false,
        relReference: null,
        minMaxMode: 'live',
        minValue: null,
        maxValue: null,
        continuityBeep: false,
        overload: mode === 'OFF' ? false : s.multimeter.overload,
        liveReading: mode === 'OFF' ? null : s.multimeter.liveReading,
        liveUnit: mode === 'OFF' ? '' : s.multimeter.liveUnit,
        liveFormatted: mode === 'OFF' ? 'OFF' : s.multimeter.liveFormatted,
      },
      schematicDirtyFrom3D: s.appMode === 'schematic' ? s.schematicDirtyFrom3D : false,
    }));
    syncInstrumentAfterMutation(get);
  },

  stepDmmMode: (delta) => {
    const curMode = get().multimeter.power ? get().multimeter.mode : 'OFF';
    const curIdx = Math.max(0, DMM_MODE_ORDER.indexOf(curMode));
    const len = DMM_MODE_ORDER.length;
    const nextIdx = (((curIdx + delta) % len) + len) % len;
    get().setDmmMode(DMM_MODE_ORDER[nextIdx]);
  },

  toggleDmmHold: () =>
    set((s) => {
      const nextHold = !s.multimeter.hold;
      return {
        multimeter: {
          ...s.multimeter,
          hold: nextHold,
          heldDisplay: nextHold ? s.multimeter.liveFormatted : null,
          continuityBeep: nextHold ? false : s.multimeter.continuityBeep,
        },
      };
    }),

  toggleDmmRel: () =>
    set((s) => {
      const nextRel = !(s.multimeter.relActive ?? false);
      const rawSeed =
        s.simResult?.dmmTelemetry.rawValue ??
        s.simResult?.dmmTelemetry.value ??
        s.multimeter.liveReading ??
        0;
      return {
        multimeter: {
          ...s.multimeter,
          relActive: nextRel,
          relReference: nextRel ? rawSeed : null,
          minValue: null,
          maxValue: null,
        },
      };
    }),

  cycleDmmMinMax: () =>
    set((s) => {
      const cur = s.multimeter.minMaxMode ?? 'live';
      const next = cur === 'live' ? 'max' : cur === 'max' ? 'min' : 'live';
      const rawLive = s.simResult?.dmmTelemetry.value ?? s.multimeter.liveReading;
      const seed = s.simResult?.dmmTelemetry.overload ? null : rawLive;
      return {
        multimeter: {
          ...s.multimeter,
          minMaxMode: next,
          minValue: next === 'live' ? null : (s.multimeter.minValue ?? seed),
          maxValue: next === 'live' ? null : (s.multimeter.maxValue ?? seed),
        },
      };
    }),

  cycleDmmRange: () =>
    set((s) => {
      const isAuto = s.multimeter.autoRange ?? true;
      const idx = s.multimeter.manualRangeIdx ?? 0;
      if (isAuto) {
        return { multimeter: { ...s.multimeter, autoRange: false, manualRangeIdx: 0 } };
      }
      if (idx >= 3) {
        return { multimeter: { ...s.multimeter, autoRange: true, manualRangeIdx: 0 } };
      }
      return { multimeter: { ...s.multimeter, autoRange: false, manualRangeIdx: idx + 1 } };
    }),

  toggleDmmBacklight: () =>
    set((s) => ({
      multimeter: { ...s.multimeter, backlightOn: !(s.multimeter.backlightOn ?? true) },
    })),

  connectDmmProbe: (terminal, target) => {
    const s = get();
    const nextDmm = {
      ...s.multimeter,
      ...(terminal === 'red' ? { redTarget: target } : { blackTarget: target }),
    };
    set({ ...pushHistory(s), multimeter: nextDmm });
    syncInstrumentAfterMutation(get);
  },

  disconnectDmmProbes: () => {
    const s = get();
    set({
      ...pushHistory(s),
      multimeter: { ...s.multimeter, redTarget: null, blackTarget: null },
    });
    syncInstrumentAfterMutation(get);
  },

  // ==================== RIGOL DG1022Z DDS FUNCTION GENERATOR ====================
  toggleFuncGenPower: () => {
    set((s) => {
      const nextPower = !s.funcGen.power;
      return {
        funcGen: {
          ...s.funcGen,
          power: nextPower,
          ch1: nextPower ? s.funcGen.ch1 : { ...s.funcGen.ch1, enabled: false },
          ch2: nextPower ? s.funcGen.ch2 : { ...s.funcGen.ch2, enabled: false },
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenActiveCh: (ch) =>
    set((s) => ({ funcGen: { ...s.funcGen, activeCh: ch } })),

  toggleFuncGenChannel: (ch) => {
    set((s) => {
      if (!s.funcGen.power) return {};
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: {
          ...s.funcGen,
          activeCh: ch,
          [key]: { ...s.funcGen[key], enabled: !s.funcGen[key].enabled },
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenWaveform: (ch, waveform) => {
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], waveform } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenFreqHz: (ch, freqHz) => {
    const clamped = Math.max(1, Math.min(25_000_000, Number(freqHz) || 1000));
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], freqHz: clamped } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  stepFuncGenFreqDecade: (ch, delta) => {
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      const cur = s.funcGen[key].freqHz;
      const next = delta > 0 ? cur * 10 : cur / 10;
      const clamped = Math.max(1, Math.min(25_000_000, Number(next.toFixed(3))));
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], freqHz: clamped } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenVpp: (ch, vpp) => {
    const clamped = Math.max(0.01, Math.min(20, Number(vpp) || 1));
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], vpp: Number(clamped.toFixed(3)) } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenOffsetV: (ch, offsetV) => {
    const clamped = Math.max(-10, Math.min(10, Number(offsetV) || 0));
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], offsetV: Number(clamped.toFixed(3)) } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenDutyPct: (ch, dutyPct) => {
    const clamped = Math.max(1, Math.min(99, Number(dutyPct) || 50));
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], dutyPct: Number(clamped.toFixed(1)) } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenPhaseDeg: (ch, phaseDeg) => {
    const clamped = Math.max(-180, Math.min(180, Number(phaseDeg) || 0));
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], phaseDeg: Number(clamped.toFixed(1)) } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  toggleFuncGenLoadImpedance: (ch) => {
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      const next50 = !s.funcGen[key].load50Ohm;
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], load50Ohm: next50 } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  toggleFuncGenInvert: (ch) => {
    set((s) => {
      const key = ch === 1 ? 'ch1' : 'ch2';
      return {
        funcGen: { ...s.funcGen, [key]: { ...s.funcGen[key], inverted: !s.funcGen[key].inverted } },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setFuncGenSynthMode: (mode) => {
    set((s) => ({
      funcGen: {
        ...s.funcGen,
        synthMode: mode,
        modType: mode === 'mod' && s.funcGen.modType === 'none' ? 'AM' : mode === 'cw' ? 'none' : s.funcGen.modType,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  setFuncGenModType: (modType) => {
    set((s) => ({
      funcGen: {
        ...s.funcGen,
        modType,
        synthMode: modType === 'none' ? 'cw' : 'mod',
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  setFuncGenModParams: (patch) => {
    set((s) => ({
      funcGen: {
        ...s.funcGen,
        modFreqHz:
          patch.modFreqHz !== undefined
            ? Math.max(1, Math.min(1_000_000, Number(patch.modFreqHz) || 1000))
            : s.funcGen.modFreqHz,
        modDepthPct:
          patch.modDepthPct !== undefined
            ? Math.max(0, Math.min(100, Number(patch.modDepthPct) || 50))
            : s.funcGen.modDepthPct,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  setFuncGenSweepParams: (patch) => {
    set((s) => ({
      funcGen: {
        ...s.funcGen,
        sweepStartHz:
          patch.sweepStartHz !== undefined
            ? Math.max(1, Math.min(25_000_000, Number(patch.sweepStartHz) || 100_000))
            : s.funcGen.sweepStartHz ?? 100_000,
        sweepStopHz:
          patch.sweepStopHz !== undefined
            ? Math.max(1, Math.min(25_000_000, Number(patch.sweepStopHz) || 2_000_000))
            : s.funcGen.sweepStopHz ?? 2_000_000,
        sweepTimeS:
          patch.sweepTimeS !== undefined
            ? Math.max(0.05, Math.min(30, Number(patch.sweepTimeS) || 2.0))
            : s.funcGen.sweepTimeS ?? 2.0,
        sweepSpacing: patch.sweepSpacing ?? s.funcGen.sweepSpacing ?? 'lin',
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  setFuncGenBurstCycles: (cycles) => {
    const clamped = Math.max(1, Math.min(50_000, Math.round(Number(cycles) || 5)));
    set((s) => ({ funcGen: { ...s.funcGen, burstCycles: clamped } }));
    syncInstrumentAfterMutation(get);
  },

  copyFuncGenCh1ToCh2: () => {
    set((s) => ({
      funcGen: {
        ...s.funcGen,
        ch2: {
          ...s.funcGen.ch2,
          waveform: s.funcGen.ch1.waveform,
          freqHz: s.funcGen.ch1.freqHz,
          vpp: s.funcGen.ch1.vpp,
          offsetV: s.funcGen.ch1.offsetV,
          load50Ohm: s.funcGen.ch1.load50Ohm,
          dutyPct: s.funcGen.ch1.dutyPct ?? 50,
          phaseDeg: s.funcGen.ch1.phaseDeg ?? 0,
        },
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  connectFuncGenLead: (ch, polarity, target) => {
    const s = get();
    const key = ch === 1 ? 'ch1' : 'ch2';
    const nextFg = {
      ...s.funcGen,
      [key]: {
        ...s.funcGen[key],
        ...(polarity === 'sig' ? { target } : { gndTarget: target }),
      },
    };
    set({ ...pushHistory(s), funcGen: nextFg });
    syncInstrumentAfterMutation(get);
  },

  disconnectFuncGenLeads: (ch) => {
    const s = get();
    set({
      ...pushHistory(s),
      funcGen: {
        ...s.funcGen,
        ch1:
          ch === undefined || ch === 1
            ? { ...s.funcGen.ch1, target: null, gndTarget: null }
            : s.funcGen.ch1,
        ch2:
          ch === undefined || ch === 2
            ? { ...s.funcGen.ch2, target: null, gndTarget: null }
            : s.funcGen.ch2,
      },
    });
    syncInstrumentAfterMutation(get);
  },

  // ==================== RIGOL DSA815-TG RF SPECTRUM ANALYZER ====================
  toggleSpectrumPower: () => {
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, power: !s.spectrumAnalyzer.power },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumCenterFreqHz: (freqHz) => {
    const clamped = Math.max(9_000, Math.min(1_500_000_000, Number(freqHz) || 1_000_000));
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, centerFreqHz: clamped, peakRankIndex: 0 },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumSpanHz: (spanHz) => {
    const clamped = Math.max(100, Math.min(1_500_000_000, Number(spanHz) || 2_000_000));
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, spanHz: clamped, zeroSpan: false, peakRankIndex: 0 },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumFullSpan: () => {
    set((s) => ({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        centerFreqHz: 750_000_000,
        spanHz: 1_500_000_000,
        zeroSpan: false,
        peakRankIndex: 0,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleSpectrumZeroSpan: () => {
    set((s) => ({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        zeroSpan: !s.spectrumAnalyzer.zeroSpan,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumRefLevelDbm: (dbm) => {
    const clamped = Math.max(-60, Math.min(30, Number(dbm) || 0));
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, refLevelDbm: clamped },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumScaleDbPerDiv: (scale) => {
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, scaleDbPerDiv: scale },
    }));
  },

  setSpectrumRbwHz: (rbwHz) => {
    const clamped = Math.max(100, Math.min(1_000_000, Number(rbwHz) || 10_000));
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, rbwHz: clamped },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleSpectrumPreamp: () => {
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, preampEnabled: !s.spectrumAnalyzer.preampEnabled },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumAttenDb: (attenDb) => {
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, attenDb },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumTraceMode: (mode) => {
    set((s) => ({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        traceMode: mode,
        peakHold: mode === 'max-hold',
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleSpectrumDeltaMarker: () => {
    set((s) => {
      const next = !s.spectrumAnalyzer.deltaMarkerEnabled;
      const tel = s.simResult.spectrumTelemetry;
      return {
        spectrumAnalyzer: {
          ...s.spectrumAnalyzer,
          deltaMarkerEnabled: next,
          deltaRefFreqHz: next ? (tel?.markerFreqHz ?? s.spectrumAnalyzer.centerFreqHz) : null,
          deltaRefDbm: next ? (tel?.markerDbm ?? -50) : null,
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  stepSpectrumNextPeak: () => {
    set((s) => {
      const count = Math.max(1, s.simResult.spectrumTelemetry?.topPeaks?.length ?? 1);
      const nextRank = ((s.spectrumAnalyzer.peakRankIndex ?? 0) + 1) % count;
      return {
        spectrumAnalyzer: { ...s.spectrumAnalyzer, peakRankIndex: nextRank },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  setSpectrumPeakToCenter: () => {
    const s = get();
    const mkrFreq = s.simResult.spectrumTelemetry?.markerFreqHz;
    if (mkrFreq && mkrFreq >= 9_000) {
      set({
        spectrumAnalyzer: {
          ...s.spectrumAnalyzer,
          centerFreqHz: Math.max(9_000, Math.min(1_500_000_000, mkrFreq)),
          peakRankIndex: 0,
        },
      });
      syncInstrumentAfterMutation(get);
    } else {
      get().autoTuneSpectrumToPeak();
    }
  },

  toggleSpectrumAirSense: () => {
    set((s) => ({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        airSenseEnabled: !s.spectrumAnalyzer.airSenseEnabled,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleSpectrumWaterfall: () =>
    set((s) => ({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        waterfallEnabled: !s.spectrumAnalyzer.waterfallEnabled,
      },
    })),

  toggleSpectrumTg: () => {
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, tgEnabled: !s.spectrumAnalyzer.tgEnabled },
    }));
    syncInstrumentAfterMutation(get);
  },

  setSpectrumTgLevelDbm: (dbm) => {
    const clamped = Math.max(-20, Math.min(0, Number(dbm) || -10));
    set((s) => ({
      spectrumAnalyzer: { ...s.spectrumAnalyzer, tgLevelDbm: clamped },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleSpectrumPeakHold: () => {
    set((s) => {
      const next = !s.spectrumAnalyzer.peakHold;
      return {
        spectrumAnalyzer: {
          ...s.spectrumAnalyzer,
          peakHold: next,
          traceMode: next ? 'max-hold' : 'clear-write',
        },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  autoTuneSpectrumToPeak: () => {
    const s = get();
    const ems = (s.simResult.emFieldEmitters ?? []).filter((e) => e.isOscillating && e.freqHz > 0);
    let targetFreq = s.acSource.outputEnabled && s.acSource.freqHz > 0 ? s.acSource.freqHz : 1_000_000;
    if (ems.length > 0) {
      const strongest = [...ems].sort((a, b) => b.eFieldVPerM - a.eFieldVPerM)[0];
      targetFreq = strongest.freqHz;
    } else if (s.funcGen.power && s.funcGen.ch1.enabled) {
      targetFreq = s.funcGen.ch1.freqHz;
    } else if (s.funcGen.power && s.funcGen.ch2.enabled) {
      targetFreq = s.funcGen.ch2.freqHz;
    }
    const spanHz = Math.max(50_000, Math.min(500_000_000, targetFreq * 2));
    set({
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        centerFreqHz: Math.max(9_000, Math.min(1_500_000_000, targetFreq)),
        spanHz,
        zeroSpan: false,
        peakRankIndex: 0,
      },
    });
    syncInstrumentAfterMutation(get);
  },

  presetSpectrumAnalyzer: () => {
    set((s) => ({
      spectrumAnalyzer: {
        ...createDefaultSpectrumAnalyzerState(),
        rfInTarget: s.spectrumAnalyzer.rfInTarget,
        tgOutTarget: s.spectrumAnalyzer.tgOutTarget,
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  connectSpectrumLead: (port, target) => {
    const s = get();
    set({
      ...pushHistory(s),
      spectrumAnalyzer: {
        ...s.spectrumAnalyzer,
        ...(port === 'rfin' ? { rfInTarget: target } : { tgOutTarget: target }),
      },
    });
    syncInstrumentAfterMutation(get);
  },

  disconnectSpectrumLeads: () => {
    const s = get();
    set({
      ...pushHistory(s),
      spectrumAnalyzer: { ...s.spectrumAnalyzer, rfInTarget: null, tgOutTarget: null },
    });
    syncInstrumentAfterMutation(get);
  },

  // ==================== HANDHELD 3-AXIS RF FIELD ANALYZER (SMP-6G) ====================
  toggleRfFieldMeterPower: () => {
    set((s) => ({
      rfFieldMeter: { ...s.rfFieldMeter, power: !s.rfFieldMeter.power },
    }));
    syncInstrumentAfterMutation(get);
  },

  setRfFieldMeterMode: (mode) => {
    set((s) => ({ rfFieldMeter: { ...s.rfFieldMeter, mode } }));
    syncInstrumentAfterMutation(get);
  },

  cycleRfFieldMeterMode: () => {
    set((s) => {
      const next = s.rfFieldMeter.mode === 'em' ? 'e' : s.rfFieldMeter.mode === 'e' ? 'h' : 'em';
      return { rfFieldMeter: { ...s.rfFieldMeter, mode: next } };
    });
    syncInstrumentAfterMutation(get);
  },

  setRfFieldMeterAxis: (axisMode) => {
    set((s) => ({ rfFieldMeter: { ...s.rfFieldMeter, axisMode } }));
    syncInstrumentAfterMutation(get);
  },

  cycleRfFieldMeterAxis: () => {
    const order = ['xyz', 'x', 'y', 'z'] as const;
    set((s) => {
      const cur = s.rfFieldMeter.axisMode ?? 'xyz';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      return { rfFieldMeter: { ...s.rfFieldMeter, axisMode: next } };
    });
    syncInstrumentAfterMutation(get);
  },

  setRfFieldMeterBand: (bandFilter) => {
    set((s) => ({ rfFieldMeter: { ...s.rfFieldMeter, bandFilter } }));
    syncInstrumentAfterMutation(get);
  },

  cycleRfFieldMeterBand: () => {
    const order = ['wideband', 'lf', 'ism433', 'wifi24'] as const;
    set((s) => {
      const cur = s.rfFieldMeter.bandFilter ?? 'wideband';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      return { rfFieldMeter: { ...s.rfFieldMeter, bandFilter: next } };
    });
    syncInstrumentAfterMutation(get);
  },

  setRfFieldMeterDetector: (detectorMode) => {
    set((s) => ({
      rfFieldMeter: {
        ...s.rfFieldMeter,
        detectorMode,
        peakHold: detectorMode === 'peak',
      },
    }));
    syncInstrumentAfterMutation(get);
  },

  toggleRfFieldMeterPeakHold: () =>
    set((s) => {
      const next = !s.rfFieldMeter.peakHold;
      const cur = s.simResult.rfFieldMeterTelemetry;
      return {
        rfFieldMeter: {
          ...s.rfFieldMeter,
          peakHold: next,
          detectorMode: next ? 'peak' : 'rms',
          peakEVPerM: next ? (cur?.eFieldVPerM ?? 0) : 0,
          peakHMaPerM: next ? (cur?.hFieldMaPerM ?? 0) : 0,
          peakSMwPerM2: next ? (cur?.poyntingMwPerM2 ?? 0) : 0,
        },
      };
    }),

  resetRfFieldMeterPeak: () =>
    set((s) => ({
      rfFieldMeter: { ...s.rfFieldMeter, peakEVPerM: 0, peakHMaPerM: 0, peakSMwPerM2: 0 },
    })),

  setRfFieldMeterUnit: (unitPreset) => {
    set((s) => ({ rfFieldMeter: { ...s.rfFieldMeter, unitPreset } }));
  },

  toggleRfFieldMeterUnit: () => {
    const order = ['si', 'uwcm2', 'dbuvm', 'dbm'] as const;
    set((s) => {
      const idx = order.indexOf(s.rfFieldMeter.unitPreset);
      const next = order[(idx + 1) % order.length];
      return {
        rfFieldMeter: {
          ...s.rfFieldMeter,
          unitPreset: next,
        },
      };
    });
  },

  toggleRfFieldMeterAlarm: () => {
    set((s) => ({
      rfFieldMeter: { ...s.rfFieldMeter, alarmEnabled: !(s.rfFieldMeter.alarmEnabled ?? true) },
    }));
    syncInstrumentAfterMutation(get);
  },

  cycleRfFieldMeterAlarmThreshold: () => {
    const thresholds = [10, 50, 100];
    set((s) => {
      const cur = s.rfFieldMeter.alarmThresholdPct ?? 50;
      const idx = thresholds.indexOf(cur);
      const next = thresholds[(idx + 1) % thresholds.length];
      return {
        rfFieldMeter: { ...s.rfFieldMeter, alarmEnabled: true, alarmThresholdPct: next },
      };
    });
    syncInstrumentAfterMutation(get);
  },

  toggleRfFieldMeterFreeze: () => {
    set((s) => ({
      rfFieldMeter: { ...s.rfFieldMeter, frozen: !s.rfFieldMeter.frozen },
    }));
  },

  // ==================== UNIFIED LEAD / PROBE CONNECTOR ====================
  startConnectingLead: (target) => {
    const s = get();
    const prevSeq = s.cameraCommand?.seq ?? 0;
    set({
      activeTool: 'probe',
      activeLeadConnect: target,
      probeChannelToConnect: target.instrument === 'rigol' ? target.channel : s.probeChannelToConnect,
      // Exit instrument Focus-Lock so user can click a breadboard hole!
      focusedInstrumentId: null,
      cameraCommand: s.focusedInstrumentId ? { seq: prevSeq + 1, preset: 'home' } : s.cameraCommand,
    });
  },

  connectActiveLeadToHole: (boardId, holeId) => {
    const s = get();
    const col = checkWireEndpointCollision(
      { boardId, holeId },
      s.components,
      s.modules,
      'arched'
    );
    if (col.blocked) {
      set({ collisionWarning: { textFa: col.reasonFa, textEn: col.reasonEn } });
      return;
    }
    const active = s.activeLeadConnect ?? { instrument: 'rigol', channel: s.probeChannelToConnect };
    if (active.instrument === 'rigol') {
      get().connectRigolProbe(active.channel, { kind: 'hole', boardId, holeId });
    } else if (active.instrument === 'psu') {
      get().connectPsuLead(active.channel, active.polarity, { boardId, holeId });
    } else if (active.instrument === 'ac') {
      get().connectAcLead(active.terminal, { boardId, holeId });
    } else if (active.instrument === 'dmm') {
      get().connectDmmProbe(active.terminal, { boardId, holeId });
    } else if (active.instrument === 'funcgen') {
      get().connectFuncGenLead(active.channel, active.polarity, { boardId, holeId });
    } else if (active.instrument === 'spectrum') {
      get().connectSpectrumLead(active.port, { boardId, holeId });
    }
    set({ activeTool: 'select', activeLeadConnect: null, collisionWarning: null });
  },
});
