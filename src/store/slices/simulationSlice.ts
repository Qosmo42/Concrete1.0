/**
 * CircuitLoft — Live MNA Simulation, Thermal, Burnout & Repair Slice
 */

import type { IotTelemetryState, LiveSimulationResult } from '../../core/contracts';
import {
  AMBIENT_TEMP_C,
  clearAllArduinoRuntimes,
  computeRfFieldMeterTelemetry,
  computeSpectrumAnalyzerTelemetry,
  createEmptySimulationResult,
  formatDmmValueForMode,
  resetArduinoRuntime,
  resolveEffectiveAcSourceWithFuncGen,
  stepLiveWorkbenchSimulation,
} from '../../core/simulation';
import type { AcSourceState, MultimeterState, PsuState } from '../../core/types';
import {
  getElectricallyConnectedComponents,
  pushHistory,
  recomputeNetlist,
} from '../helpers/benchHelpers';
import type { StudioSliceCreator, StudioStoreState } from '../helpers/storeTypes';

let burnoutToastSeq = 1;

function countKeys(obj: Record<string, unknown> | undefined): number {
  if (!obj) return 0;
  let n = 0;
  for (const _ in obj) n++;
  return n;
}

function iotTelemetryChanged(
  prevMap: Record<string, IotTelemetryState> | undefined,
  nextMap: Record<string, IotTelemetryState> | undefined,
  includeSketchDebug = false
): boolean {
  const prevLen = countKeys(prevMap);
  const nextLen = countKeys(nextMap);
  if (prevLen !== nextLen) return true;
  if (nextLen === 0 || !prevMap || !nextMap) return false;
  for (const cid in nextMap) {
    const a = prevMap[cid];
    const b = nextMap[cid];
    if (!a || !b) return true;
    if (
      a.powered !== b.powered ||
      a.powerSource !== b.powerSource ||
      a.relayClosed !== b.relayClosed ||
      a.buzzerActive !== b.buzzerActive ||
      a.buzzerFreqHz !== b.buzzerFreqHz ||
      a.lcdBacklightOn !== b.lcdBacklightOn ||
      a.sketchRunning !== b.sketchRunning ||
      a.statusTextEn !== b.statusTextEn ||
      a.faults.length !== b.faults.length ||
      Math.abs((a.servoAngleDeg ?? 0) - (b.servoAngleDeg ?? 0)) > 0.5 ||
      (a.distanceCm === null) !== (b.distanceCm === null) ||
      Math.abs((a.distanceCm ?? 0) - (b.distanceCm ?? 0)) > 0.1 ||
      Math.abs((a.supplyVoltageV ?? 0) - (b.supplyVoltageV ?? 0)) > 0.05
    ) {
      return true;
    }
    if (a.leds.length !== b.leds.length) return true;
    for (let i = 0; i < b.leds.length; i++) {
      if (
        a.leds[i].on !== b.leds[i].on ||
        Math.abs(a.leds[i].brightness - b.leds[i].brightness) > 0.02
      ) {
        return true;
      }
    }
    if (a.lcdLines || b.lcdLines) {
      if (!a.lcdLines || !b.lcdLines) return true;
      for (let i = 0; i < 4; i++) {
        if (a.lcdLines[i] !== b.lcdLines[i]) return true;
      }
    }
    if (a.oledData || b.oledData) {
      if (!a.oledData || !b.oledData) return true;
      if (
        a.oledData.header !== b.oledData.header ||
        a.oledData.statusBadge !== b.oledData.statusBadge ||
        a.oledData.primaryText !== b.oledData.primaryText ||
        a.oledData.footerText !== b.oledData.footerText
      ) {
        return true;
      }
    }
    if (a.gpioHighlights || b.gpioHighlights) {
      const ag = a.gpioHighlights;
      const bg = b.gpioHighlights;
      if (countKeys(ag) !== countKeys(bg)) return true;
      if (bg) {
        for (const gk in bg) {
          if (ag?.[gk] !== bg[gk]) return true;
        }
      }
    }
    if (includeSketchDebug && (a.sketchDebug || b.sketchDebug)) {
      const ad = a.sketchDebug;
      const bd = b.sketchDebug;
      if (!ad || !bd) return true;
      if (
        ad.currentLine !== bd.currentLine ||
        ad.serialRxBufferedBytes !== bd.serialRxBufferedBytes ||
        ad.usedPins.length !== bd.usedPins.length
      ) {
        return true;
      }
      for (let i = 0; i < bd.usedPins.length; i++) {
        if (ad.usedPins[i] !== bd.usedPins[i]) return true;
      }
      if (countKeys(ad.globals) !== countKeys(bd.globals)) return true;
      for (const gk in bd.globals) {
        if (ad.globals[gk] !== bd.globals[gk]) return true;
      }
      if (countKeys(ad.pins) !== countKeys(bd.pins)) return true;
      for (const pk in bd.pins) {
        const pa = ad.pins[pk];
        const pb = bd.pins[pk];
        if (
          !pa ||
          pa.mode !== pb.mode ||
          pa.digitalHigh !== pb.digitalHigh ||
          pa.servoAngleDeg !== pb.servoAngleDeg ||
          pa.adcValue !== pb.adcValue ||
          Math.abs((pa.pwmDuty ?? -1) - (pb.pwmDuty ?? -1)) > 0.01
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasMeaningfulSimDelta(
  prev: LiveSimulationResult,
  next: LiveSimulationResult,
  includeSketchDebug = false
): boolean {
  if (prev.simTimeS === 0) return true;
  if (prev.converged !== next.converged || prev.fidelity !== next.fidelity) return true;
  if (Boolean(prev.reactiveState?.activeTransient) !== Boolean(next.reactiveState?.activeTransient)) {
    return true;
  }
  if (next.newlyBurnedIds.length > 0 || prev.newlyBurnedIds.length > 0) return true;
  if (prev.activePowerShorts.length !== next.activePowerShorts.length) return true;
  for (let i = 0; i < next.activePowerShorts.length; i++) {
    const a = prev.activePowerShorts[i];
    const b = next.activePowerShorts[i];
    if (!a || a.id !== b.id || Math.abs(a.currentA - b.currentA) > 0.02) return true;
  }

  // Transient waveforms changed if cache missed and waveforms aren't both empty
  if (prev.transientWaveforms !== next.transientWaveforms) {
    if (countKeys(prev.transientWaveforms) > 0 || countKeys(next.transientWaveforms) > 0) {
      return true;
    }
  }

  // Node voltages (zero-alloc for..in scan)
  if (countKeys(prev.nodeVoltagesV) !== countKeys(next.nodeVoltagesV)) return true;
  for (const net in next.nodeVoltagesV) {
    const pv = prev.nodeVoltagesV[net];
    if (pv === undefined || Math.abs(pv - next.nodeVoltagesV[net]) > 1e-3) return true;
  }

  // Component telemetry
  if (countKeys(prev.components) !== countKeys(next.components)) return true;
  for (const cid in next.components) {
    const a = prev.components[cid];
    const b = next.components[cid];
    if (!a || !b) return true;
    if (
      a.burnedOut !== b.burnedOut ||
      a.burnReason !== b.burnReason ||
      a.acBrownout !== b.acBrownout ||
      Math.abs(a.voltageV - b.voltageV) > 1e-3 ||
      Math.abs(a.currentA - b.currentA) > 1e-4 ||
      Math.abs(a.powerW - b.powerW) > 1e-4 ||
      Math.abs(a.tempC - b.tempC) > 0.12 ||
      Math.abs(a.ledBrightness - b.ledBrightness) > 0.01 ||
      Math.abs(a.thermalStress - b.thermalStress) > 0.01 ||
      Math.abs((a.effectiveLightLux ?? -1) - (b.effectiveLightLux ?? -1)) > 0.5
    ) {
      return true;
    }
  }

  if (iotTelemetryChanged(prev.iotTelemetry, next.iotTelemetry, includeSketchDebug)) return true;

  // Phase 14: Detect live 7-segment, RGB LED, DC motor, or digital IC state deltas (zero-alloc)
  const prev7s = prev.sevenSegStates;
  const next7s = next.sevenSegStates;
  if (countKeys(prev7s) !== countKeys(next7s)) return true;
  if (next7s) {
    for (const k in next7s) {
      const a = prev7s?.[k];
      const b = next7s[k];
      if (
        !a ||
        a.digitChar !== b.digitChar ||
        a.ledColor !== b.ledColor ||
        Math.abs(a.a - b.a) > 0.05 ||
        Math.abs(a.b - b.b) > 0.05 ||
        Math.abs(a.c - b.c) > 0.05 ||
        Math.abs(a.d - b.d) > 0.05 ||
        Math.abs(a.e - b.e) > 0.05 ||
        Math.abs(a.f - b.f) > 0.05 ||
        Math.abs(a.g - b.g) > 0.05 ||
        Math.abs(a.dp - b.dp) > 0.05
      ) {
        return true;
      }
    }
  }

  const prevRgb = prev.rgbLedStates;
  const nextRgb = next.rgbLedStates;
  if (countKeys(prevRgb) !== countKeys(nextRgb)) return true;
  if (nextRgb) {
    for (const k in nextRgb) {
      const a = prevRgb?.[k];
      const b = nextRgb[k];
      if (!a || a.hexColor !== b.hexColor) return true;
    }
  }

  const prevMot = prev.motorStates;
  const nextMot = next.motorStates;
  if (countKeys(prevMot) !== countKeys(nextMot)) return true;
  if (nextMot) {
    for (const k in nextMot) {
      const a = prevMot?.[k];
      const b = nextMot[k];
      if (!a || a.rpm !== b.rpm || Math.abs(a.shaftAngleRad - b.shaftAngleRad) > 0.01) return true;
    }
  }

  const prevIc = prev.icLogicStates;
  const nextIc = next.icLogicStates;
  if (countKeys(prevIc) !== countKeys(nextIc)) return true;
  if (nextIc) {
    for (const k in nextIc) {
      const a = prevIc?.[k];
      const b = nextIc[k];
      if (!a || a.powered !== b.powered || a.counterValue !== b.counterValue || a.decodedDigit !== b.decodedDigit) {
        return true;
      }
    }
  }

  const prevRf = prev.rfAntennaTelemetry;
  const nextRf = next.rfAntennaTelemetry;
  if (countKeys(prevRf) !== countKeys(nextRf)) return true;
  if (nextRf) {
    for (const k in nextRf) {
      const a = prevRf?.[k];
      const b = nextRf[k];
      if (
        !a ||
        a.isTransmitting !== b.isTransmitting ||
        a.coupledFromId !== b.coupledFromId ||
        Math.abs(a.radiatedPowerDbm - b.radiatedPowerDbm) > 0.1 ||
        Math.abs(a.eFieldVPerM - b.eFieldVPerM) > 0.01 ||
        Math.abs(a.receivedVoltageV - b.receivedVoltageV) > 0.002 ||
        Math.abs(a.vswr - b.vswr) > 0.05 ||
        Math.abs(a.freqHz - b.freqHz) > 1
      ) {
        return true;
      }
    }
  }

  const prevEm = prev.emFieldEmitters;
  const nextEm = next.emFieldEmitters;
  const prevEmLen = prevEm ? prevEm.length : 0;
  const nextEmLen = nextEm ? nextEm.length : 0;
  if (prevEmLen !== nextEmLen) return true;
  if (prevEm && nextEm) {
    for (let i = 0; i < nextEmLen; i++) {
      const a = prevEm[i];
      const b = nextEm[i];
      if (
        !a ||
        a.componentId !== b.componentId ||
        a.kind !== b.kind ||
        a.isOscillating !== b.isOscillating ||
        Math.abs(a.freqHz - b.freqHz) > 1 ||
        Math.abs(a.eFieldVPerM - b.eFieldVPerM) > 1e-3 ||
        Math.abs(a.hFieldAPerM - b.hFieldAPerM) > 1e-4 ||
        Math.abs(a.eStrength01 - b.eStrength01) > 0.01 ||
        Math.abs(a.hStrength01 - b.hStrength01) > 0.01 ||
        Math.abs(a.vswr - b.vswr) > 0.05 ||
        Math.abs(a.worldPosM[0] - b.worldPosM[0]) > 1e-4 ||
        Math.abs(a.worldPosM[1] - b.worldPosM[1]) > 1e-4 ||
        Math.abs(a.worldPosM[2] - b.worldPosM[2]) > 1e-4 ||
        Math.abs(a.axisDir[0] - b.axisDir[0]) > 1e-3 ||
        Math.abs(a.axisDir[1] - b.axisDir[1]) > 1e-3 ||
        Math.abs(a.axisDir[2] - b.axisDir[2]) > 1e-3
      ) {
        return true;
      }
    }
  }

  const prevLinks = prev.emCouplingLinks;
  const nextLinks = next.emCouplingLinks;
  const prevLinksLen = prevLinks ? prevLinks.length : 0;
  const nextLinksLen = nextLinks ? nextLinks.length : 0;
  if (prevLinksLen !== nextLinksLen) return true;
  if (prevLinks && nextLinks) {
    for (let i = 0; i < nextLinksLen; i++) {
      const a = prevLinks[i];
      const b = nextLinks[i];
      if (
        !a ||
        a.txId !== b.txId ||
        a.rxId !== b.rxId ||
        Math.abs(a.receivedVoltageV - b.receivedVoltageV) > 0.002 ||
        Math.abs(a.polarizationFactor - b.polarizationFactor) > 0.01 ||
        Math.abs(a.strength01 - b.strength01) > 0.01
      ) {
        return true;
      }
    }
  }

  return false;
}

export type SimulationSlice = Pick<
  StudioStoreState,
  | 'simulationRunning'
  | 'flirView'
  | 'rfWaveView'
  | 'rfWaveChannel'
  | 'rfWaveScope'
  | 'simResult'
  | 'lastBurnoutEvent'
  | 'setSimulationRunning'
  | 'toggleSimulationRunning'
  | 'setGlobalFidelity'
  | 'setFlirView'
  | 'toggleFlirView'
  | 'setRfWaveView'
  | 'toggleRfWaveView'
  | 'setRfWaveChannel'
  | 'setRfWaveScope'
  | 'stepSimulation'
  | 'repairComponent'
  | 'repairAllComponents'
  | 'dismissBurnoutToast'
>;

export const createSimulationSlice: StudioSliceCreator<SimulationSlice> = (set, get) => {
  // Preserve exact continuous simTimeS & thermal ODE state across skipped steady-state broadcasts
  let lastInternalSimResult: LiveSimulationResult | null = null;
  let lastPublishedSimResultRef: LiveSimulationResult | null = null;

  return {
  simulationRunning: true,
  flirView: false,
  rfWaveView: false,
  rfWaveChannel: 'em',
  rfWaveScope: 'selected',
  simResult: createEmptySimulationResult('realistic'),
  lastBurnoutEvent: null,

  setSimulationRunning: (simulationRunning) => set({ simulationRunning }),
  toggleSimulationRunning: () => set((s) => ({ simulationRunning: !s.simulationRunning })),
  setGlobalFidelity: (globalFidelity) => set({ globalFidelity }),
  setFlirView: (flirView) =>
    set((s) => ({ flirView, rfWaveView: flirView ? false : s.rfWaveView })),
  toggleFlirView: () =>
    set((s) => {
      const next = !s.flirView;
      return { flirView: next, rfWaveView: next ? false : s.rfWaveView };
    }),
  setRfWaveView: (rfWaveView) =>
    set((s) => ({ rfWaveView, flirView: rfWaveView ? false : s.flirView })),
  toggleRfWaveView: () =>
    set((s) => {
      const next = !s.rfWaveView;
      return { rfWaveView: next, flirView: next ? false : s.flirView };
    }),
  setRfWaveChannel: (rfWaveChannel) => set({ rfWaveChannel }),
  setRfWaveScope: (rfWaveScope) => set({ rfWaveScope }),

  dismissBurnoutToast: () => set({ lastBurnoutEvent: null }),

  repairComponent: (componentId) => {
    const s = get();
    if (!s.components.some((c) => c.id === componentId)) return;
    resetArduinoRuntime(componentId);
    const components = s.components.map((c) =>
      c.id === componentId
        ? { ...c, burnedOut: false, burnReason: null, temperatureC: AMBIENT_TEMP_C, burnoutFactor: 0 }
        : c
    );
    const nextSimComps = { ...s.simResult.components };
    if (nextSimComps[componentId]) {
      nextSimComps[componentId] = {
        ...nextSimComps[componentId],
        burnedOut: false,
        burnReason: null,
        tempC: AMBIENT_TEMP_C,
        thermalStress: 0,
      };
    }
    const nextCapV = { ...(s.simResult.reactiveState?.capVoltagesV ?? {}) };
    const nextIndI = { ...(s.simResult.reactiveState?.indCurrentsA ?? {}) };
    delete nextCapV[componentId];
    delete nextIndI[componentId];
    set({
      ...pushHistory(s),
      components,
      simResult: {
        ...s.simResult,
        components: nextSimComps,
        newlyBurnedIds: [],
        reactiveState: {
          capVoltagesV: nextCapV,
          indCurrentsA: nextIndI,
          activeTransient: s.simResult.reactiveState?.activeTransient ?? false,
        },
      },
      lastBurnoutEvent: s.lastBurnoutEvent?.componentId === componentId ? null : s.lastBurnoutEvent,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
      }),
    });
  },

  repairAllComponents: () => {
    const s = get();
    if (!s.components.some((c) => c.burnedOut)) return;
    clearAllArduinoRuntimes();
    const components = s.components.map((c) => ({
      ...c,
      burnedOut: false,
      burnReason: null,
      temperatureC: AMBIENT_TEMP_C,
      burnoutFactor: 0,
    }));
    const nextSimComps = { ...s.simResult.components };
    for (const id of Object.keys(nextSimComps)) {
      nextSimComps[id] = {
        ...nextSimComps[id],
        burnedOut: false,
        burnReason: null,
        tempC: AMBIENT_TEMP_C,
        thermalStress: 0,
      };
    }
    set({
      ...pushHistory(s),
      components,
      simResult: {
        ...s.simResult,
        components: nextSimComps,
        newlyBurnedIds: [],
        reactiveState: { capVoltagesV: {}, indCurrentsA: {}, activeTransient: false },
      },
      lastBurnoutEvent: null,
      netlist: recomputeNetlist({
        modules: s.modules,
        components,
        wires: s.wires,
        instruments: s.instruments,
        rigol: s.rigol,
      }),
    });
  },

  stepSimulation: (dtSec) => {
    const s = get();
    if (s.simResult !== lastPublishedSimResultRef) {
      lastInternalSimResult = s.simResult;
      lastPublishedSimResultRef = s.simResult;
    }
    const activeComponents = getElectricallyConnectedComponents(s.components, s.movingComponentId);
    const effectiveAcSource = resolveEffectiveAcSourceWithFuncGen(
      s.acSource,
      s.funcGen,
      s.instruments,
      (lastInternalSimResult ?? s.simResult).simTimeS + dtSec
    );
    const res = stepLiveWorkbenchSimulation({
      netlist: s.netlist,
      components: activeComponents,
      modules: s.modules,
      sceneObjects: s.sceneObjects,
      psu: s.psu,
      acSource: effectiveAcSource,
      multimeter: s.multimeter,
      globalFidelity: s.globalFidelity,
      prevResult: lastInternalSimResult ?? s.simResult,
      dtSec,
    });

    // Phase 55/56: Compute live Spectrum Analyzer (FFT + Air-Sense + MaxHold + PeakTable) and 3-Axis SMP-6G telemetry
    const hasSpectrumInst = s.instruments.some((i) => i.catalogId === 'inst-rigol-dsa815');
    const hasRfMeterInst = s.instruments.some((i) => i.catalogId === 'inst-rf-field-meter');
    if (hasSpectrumInst) {
      res.spectrumTelemetry = computeSpectrumAnalyzerTelemetry({
        instruments: s.instruments,
        spectrum: s.spectrumAnalyzer,
        netlist: s.netlist,
        transientWaveforms: res.transientWaveforms,
        emFieldEmitters: res.emFieldEmitters ?? [],
        rfAntennaTelemetry: res.rfAntennaTelemetry,
        simTimeS: res.simTimeS,
        prevTelemetry: (lastInternalSimResult ?? s.simResult).spectrumTelemetry,
      });
    }
    let rfMeterPeakChanged = false;
    let nextRfFieldMeter = s.rfFieldMeter;
    if (hasRfMeterInst) {
      const rfmTel = computeRfFieldMeterTelemetry({
        instruments: s.instruments,
        emFieldEmitters: res.emFieldEmitters ?? [],
        rfFieldMeter: s.rfFieldMeter,
        prevTelemetry: (lastInternalSimResult ?? s.simResult).rfFieldMeterTelemetry,
      });
      res.rfFieldMeterTelemetry = rfmTel;
      if (s.rfFieldMeter.peakHold && s.rfFieldMeter.power) {
        const nextPeakE = Math.max(s.rfFieldMeter.peakEVPerM, rfmTel.eFieldVPerM);
        const nextPeakH = Math.max(s.rfFieldMeter.peakHMaPerM, rfmTel.hFieldMaPerM);
        const nextPeakS = Math.max(s.rfFieldMeter.peakSMwPerM2, rfmTel.poyntingMwPerM2);
        if (
          nextPeakE !== s.rfFieldMeter.peakEVPerM ||
          nextPeakH !== s.rfFieldMeter.peakHMaPerM ||
          nextPeakS !== s.rfFieldMeter.peakSMwPerM2
        ) {
          rfMeterPeakChanged = true;
          nextRfFieldMeter = {
            ...s.rfFieldMeter,
            peakEVPerM: nextPeakE,
            peakHMaPerM: nextPeakH,
            peakSMwPerM2: nextPeakS,
          };
        }
      }
    }
    lastInternalSimResult = res;

    // Propagate permanent burnouts & thermal readings onto component records ONLY on meaningful deltas
    let componentsChanged = false;
    let nextBurnoutEvent = s.lastBurnoutEvent;
    const nextComponents = s.components.map((c) => {
      const tel = res.components[c.id];
      if (!tel) return c;
      const becameBurned = tel.burnedOut && !c.burnedOut;
      if (becameBurned) {
        nextBurnoutEvent = {
          componentId: c.id,
          designator: c.designator,
          reason: tel.burnReason ?? 'overtemp',
          seq: burnoutToastSeq++,
        };
      }
      const nextBurn = tel.burnedOut ? 1 : Math.round(tel.thermalStress * 35) / 100;
      if (
        becameBurned ||
        Math.abs((c.temperatureC ?? AMBIENT_TEMP_C) - tel.tempC) > 0.8 ||
        Math.abs((c.burnoutFactor ?? 0) - nextBurn) > 0.03
      ) {
        componentsChanged = true;
        return {
          ...c,
          temperatureC: tel.tempC,
          burnedOut: tel.burnedOut,
          burnReason: tel.burnReason,
          burnoutFactor: nextBurn,
        };
      }
      return c;
    });

    const psuChanged =
      s.psu.ch1ActualV !== res.psuTelemetry.ch1ActualV ||
      s.psu.ch1ActualA !== res.psuTelemetry.ch1ActualA ||
      s.psu.ch1Mode !== res.psuTelemetry.ch1Mode ||
      s.psu.ch2ActualV !== res.psuTelemetry.ch2ActualV ||
      s.psu.ch2ActualA !== res.psuTelemetry.ch2ActualA ||
      s.psu.ch2Mode !== res.psuTelemetry.ch2Mode ||
      s.psu.shortActive !== res.psuTelemetry.shortActive;

    const nextPsu: PsuState = psuChanged
      ? {
          ...s.psu,
          ch1ActualV: res.psuTelemetry.ch1ActualV,
          ch1ActualA: res.psuTelemetry.ch1ActualA,
          ch1Mode: res.psuTelemetry.ch1Mode,
          ch2ActualV: res.psuTelemetry.ch2ActualV,
          ch2ActualA: res.psuTelemetry.ch2ActualA,
          ch2Mode: res.psuTelemetry.ch2Mode,
          shortActive: res.psuTelemetry.shortActive,
        }
      : s.psu;

    const acChanged =
      s.acSource.actualVrms !== res.acTelemetry.actualVrms ||
      s.acSource.actualIrms !== res.acTelemetry.actualIrms ||
      s.acSource.ocpShort !== res.acTelemetry.ocpShort;

    const nextAc: AcSourceState = acChanged
      ? {
          ...s.acSource,
          actualVrms: res.acTelemetry.actualVrms,
          actualIrms: res.acTelemetry.actualIrms,
          ocpShort: res.acTelemetry.ocpShort,
        }
      : s.acSource;

    const dmmRawVal = res.dmmTelemetry.value;
    const prevMin = s.multimeter.minValue ?? null;
    const prevMax = s.multimeter.maxValue ?? null;
    const canTrackMinMax =
      s.multimeter.minMaxMode &&
      s.multimeter.minMaxMode !== 'live' &&
      !res.dmmTelemetry.overload &&
      dmmRawVal !== null &&
      Number.isFinite(dmmRawVal);
    const nextMin = canTrackMinMax
      ? prevMin === null
        ? dmmRawVal
        : Math.min(prevMin, dmmRawVal)
      : prevMin;
    const nextMax = canTrackMinMax
      ? prevMax === null
        ? dmmRawVal
        : Math.max(prevMax, dmmRawVal)
      : prevMax;

    let dmmDisplayVal = dmmRawVal;
    let dmmDisplayUnit = res.dmmTelemetry.unit;
    let dmmDisplayFmt = res.dmmTelemetry.formatted;
    let dmmDisplayOverload = res.dmmTelemetry.overload;
    if (s.multimeter.minMaxMode === 'max' && nextMax !== null) {
      const fmtMax = formatDmmValueForMode(
        s.multimeter.mode,
        nextMax,
        s.multimeter.autoRange ?? true,
        s.multimeter.manualRangeIdx ?? 0
      );
      dmmDisplayVal = nextMax;
      dmmDisplayUnit = fmtMax.unit;
      dmmDisplayFmt = fmtMax.formatted;
      dmmDisplayOverload = fmtMax.overload;
    } else if (s.multimeter.minMaxMode === 'min' && nextMin !== null) {
      const fmtMin = formatDmmValueForMode(
        s.multimeter.mode,
        nextMin,
        s.multimeter.autoRange ?? true,
        s.multimeter.manualRangeIdx ?? 0
      );
      dmmDisplayVal = nextMin;
      dmmDisplayUnit = fmtMin.unit;
      dmmDisplayFmt = fmtMin.formatted;
      dmmDisplayOverload = fmtMin.overload;
    }

    const dmmHoldSilence = s.multimeter.hold && s.multimeter.continuityBeep;
    const dmmChanged =
      dmmHoldSilence ||
      (!s.multimeter.hold &&
        (s.multimeter.liveReading !== dmmDisplayVal ||
          s.multimeter.liveUnit !== dmmDisplayUnit ||
          s.multimeter.liveFormatted !== dmmDisplayFmt ||
          s.multimeter.overload !== dmmDisplayOverload ||
          s.multimeter.continuityBeep !== res.dmmTelemetry.continuityBeep ||
          s.multimeter.minValue !== nextMin ||
          s.multimeter.maxValue !== nextMax));

    const nextDmm: MultimeterState = dmmChanged
      ? s.multimeter.hold
        ? {
            ...s.multimeter,
            continuityBeep: false,
          }
        : {
            ...s.multimeter,
            liveReading: dmmDisplayVal,
            liveUnit: dmmDisplayUnit,
            liveFormatted: dmmDisplayFmt,
            overload: dmmDisplayOverload,
            continuityBeep: res.dmmTelemetry.continuityBeep,
            minValue: nextMin,
            maxValue: nextMax,
          }
      : s.multimeter;

    // Phase 7: Sync MCU Serial Monitor logs (reference-preserving when unchanged)
    let serialLogsChanged = false;
    let nextSerialLogs = s.mcuSerialLogs;
    if (res.iotTelemetry) {
      for (const [cid, iot] of Object.entries(res.iotTelemetry)) {
        if (!iot.serialLines) continue;
        const prev = s.mcuSerialLogs[cid];
        const lenDiff = !prev || prev.length !== iot.serialLines.length;
        const tailDiff =
          !lenDiff &&
          iot.serialLines.length > 0 &&
          prev[prev.length - 1] !== iot.serialLines[iot.serialLines.length - 1];
        if (lenDiff || tailDiff) {
          if (!serialLogsChanged) {
            nextSerialLogs = { ...s.mcuSerialLogs };
            serialLogsChanged = true;
          }
          nextSerialLogs[cid] = iot.serialLines;
        }
      }
    }

    const rfInstTelemetryChanged =
      Boolean(s.simResult.spectrumTelemetry) !== Boolean(res.spectrumTelemetry) ||
      Boolean(s.simResult.rfFieldMeterTelemetry) !== Boolean(res.rfFieldMeterTelemetry) ||
      (res.rfFieldMeterTelemetry !== undefined &&
        s.simResult.rfFieldMeterTelemetry !== undefined &&
        (Math.abs(res.rfFieldMeterTelemetry.eFieldVPerM - s.simResult.rfFieldMeterTelemetry.eFieldVPerM) > 0.02 ||
          Math.abs(res.rfFieldMeterTelemetry.hFieldMaPerM - s.simResult.rfFieldMeterTelemetry.hFieldMaPerM) > 0.05 ||
          Math.abs(res.rfFieldMeterTelemetry.probeWorldPosM[0] - s.simResult.rfFieldMeterTelemetry.probeWorldPosM[0]) > 0.002 ||
          Math.abs(res.rfFieldMeterTelemetry.probeWorldPosM[2] - s.simResult.rfFieldMeterTelemetry.probeWorldPosM[2]) > 0.002)) ||
      (res.spectrumTelemetry !== undefined &&
        s.simResult.spectrumTelemetry !== undefined &&
        (Math.abs(res.spectrumTelemetry.markerDbm - s.simResult.spectrumTelemetry.markerDbm) > 0.4 ||
          Math.abs(res.spectrumTelemetry.markerFreqHz - s.simResult.spectrumTelemetry.markerFreqHz) > 100 ||
          res.spectrumTelemetry.centerFreqHz !== s.simResult.spectrumTelemetry.centerFreqHz ||
          res.spectrumTelemetry.spanHz !== s.simResult.spectrumTelemetry.spanHz));

    // Phase 10: Skip redundant Zustand/React broadcasts on unchanged steady-state frames!
    if (
      !componentsChanged &&
      !psuChanged &&
      !acChanged &&
      !dmmChanged &&
      !rfMeterPeakChanged &&
      !rfInstTelemetryChanged &&
      !serialLogsChanged &&
      nextBurnoutEvent === s.lastBurnoutEvent &&
      !hasMeaningfulSimDelta(s.simResult, res, s.codeEditorOpen)
    ) {
      return res;
    }

    lastPublishedSimResultRef = res;
    set({
      simResult: res,
      components: componentsChanged ? nextComponents : s.components,
      psu: nextPsu,
      acSource: nextAc,
      multimeter: nextDmm,
      rfFieldMeter: rfMeterPeakChanged ? nextRfFieldMeter : s.rfFieldMeter,
      lastBurnoutEvent: nextBurnoutEvent,
      mcuSerialLogs: serialLogsChanged ? nextSerialLogs : s.mcuSerialLogs,
    });
    return res;
  },
  };
};
