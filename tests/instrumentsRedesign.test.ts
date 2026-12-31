/**
 * CircuitLoft — Phase 35 Instruments Redesign Core Test Suite
 *
 * Verifies:
 * 1. Expanded 15-metric RIGOL DS1054Z catalog, MAX_RIGOL_MEASUREMENTS = 6,
 *    toggleRigolAllMeasure(), and 5 ns/div – 500 ms/div timebase ladder.
 * 2. Accurate computation of all 15 waveform metrics (incl. vtop, vbase, vamp,
 *    negDuty, posWidth, rise 10->90%, fall 90->10%) across CAL, sine, square,
 *    triangle, and asymmetric pulse waves.
 * 3. Hardware-accurate triggerRigolAuto() (:AUToscale) on 1 kHz CAL, 50 Hz sine,
 *    5 MHz square, steady +5V DC, and multi-channel overlapping circuits.
 * 4. APS-500X AC Source 10 Hz – 10 MHz clamping, decade stepping (x10 / /10),
 *    decade-aware atomic normal/fine stepping (with exact power-of-10 boundaries),
 *    Vrms normal/fine stepping, and alias-free MNA transient waveforms up to 10 MHz.
 * 5. MATRIX MPS-3005H-3 coarse 1 V vs fine 0.1 V voltage stepping and 0.05 A current stepping.
 * 6. RIGOL finest atomic knob steps (0.05 div offset, 0.05 div hPos, 0.05*V/div trigger).
 * 7. 2D Schematic Scope parity exposing vtop, vbase, negDutyPct, posWidthS, riseTimeS, fallTimeS.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
  MAX_RIGOL_MEASUREMENTS,
  RIGOL_MEASUREMENT_CATALOG,
  sampleAcWaveform,
  sampleSchematicScope2D,
  type AcWaveformType,
  type RigolMeasurementId,
  type SchematicDocument,
  type WaveformSampleFrame,
} from '../src/core';
import {
  AC_FREQ_MAX_HZ,
  AC_FREQ_MIN_HZ,
  RIGOL_TIME_SCALES_US,
  stepAcFreqValue,
  useStudioStore,
} from '../src/store/useStudioStore';

function setupAcBreadboardCircuit(
  waveform: AcWaveformType,
  vrms: number,
  freqHz: number
): { boardId: string } {
  const s = useStudioStore.getState();
  s.newProject();
  const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.06 })!;
  useStudioStore.getState().addInstrument('inst-rigol-ds1054z');
  useStudioStore.getState().addInstrument('inst-aps-500x');

  // 1 kOhm resistive load between E10 and E20
  useStudioStore.getState().startPlacingDevice('res-1k');
  useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
  useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E20' });

  // Connect AC Hot -> A10, AC Neutral -> A20
  useStudioStore.getState().connectAcLead('hot', { boardId: bb.id, holeId: 'A10' });
  useStudioStore.getState().connectAcLead('neutral', { boardId: bb.id, holeId: 'A20' });
  useStudioStore.getState().setAcWaveform(waveform);
  useStudioStore.getState().setAcVrms(vrms);
  useStudioStore.getState().setAcFreqHz(freqHz);
  useStudioStore.getState().toggleAcOutput();

  // Probe CH1 at B10 (AC Hot across R1)
  useStudioStore.getState().connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: 'B10' });

  // Run live MNA simulation step so transientWaveforms & nodeVoltagesV populate
  useStudioStore.getState().stepSimulation(0.016);
  return { boardId: bb.id };
}

function setupDcBreadboardCircuit(volts: number): { boardId: string } {
  const s = useStudioStore.getState();
  s.newProject();
  const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.06 })!;
  useStudioStore.getState().addInstrument('inst-rigol-ds1054z');
  useStudioStore.getState().addInstrument('inst-matrix-psu');

  useStudioStore.getState().startPlacingDevice('res-1k');
  useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
  useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E20' });

  useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
  useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A20' });
  useStudioStore.getState().setPsuVoltage(1, volts);
  useStudioStore.getState().togglePsuOutput();

  useStudioStore.getState().connectRigolProbe(1, { kind: 'hole', boardId: bb.id, holeId: 'B10' });
  useStudioStore.getState().stepSimulation(0.016);
  return { boardId: bb.id };
}

describe('Phase 35 — Instruments Redesign Core Engine & Store', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  describe('1. Expanded 15 RIGOL DS1054Z Measurements & Timebases', () => {
    it('defines all 15 authentic RIGOL measurements with MAX_RIGOL_MEASUREMENTS = 6 and 5 ns/div – 500 ms/div scales', () => {
      expect(MAX_RIGOL_MEASUREMENTS).toBe(6);
      expect(RIGOL_MEASUREMENT_CATALOG).toHaveLength(15);

      const expectedIds: RigolMeasurementId[] = [
        'vpp',
        'vmax',
        'vmin',
        'vamp',
        'vtop',
        'vbase',
        'vavg',
        'vrms',
        'freq',
        'period',
        'duty',
        'negDuty',
        'posWidth',
        'rise',
        'fall',
      ];
      expect(RIGOL_MEASUREMENT_CATALOG.map((c) => c.id)).toEqual(expectedIds);
      for (const spec of RIGOL_MEASUREMENT_CATALOG) {
        expect(spec.shortLabel.length).toBeGreaterThan(0);
        expect(spec.labelEn.length).toBeGreaterThan(0);
        expect(spec.labelFa.length).toBeGreaterThan(0);
      }

      // 5 ns/div (0.005 us) up to 500 ms/div (500,000 us)
      expect(RIGOL_TIME_SCALES_US[0]).toBe(0.005);
      expect(RIGOL_TIME_SCALES_US[RIGOL_TIME_SCALES_US.length - 1]).toBe(500_000);
      expect(RIGOL_TIME_SCALES_US).toContain(0.02);
      expect(RIGOL_TIME_SCALES_US).toContain(0.05);
      expect(RIGOL_TIME_SCALES_US).toContain(0.1);
    });

    it('supports up to 6 selected measurements and toggleRigolAllMeasure()', () => {
      const store = useStudioStore.getState();
      store.setRigolMeasurements(['vpp', 'vmax', 'vmin', 'vtop', 'vbase', 'freq', 'rise']);
      expect(useStudioStore.getState().rigol.selectedMeasurements).toHaveLength(6);

      // Toggling a 7th rotates oldest out while keeping 6
      useStudioStore.getState().toggleRigolMeasurement('fall');
      const sel = useStudioStore.getState().rigol.selectedMeasurements;
      expect(sel).toHaveLength(6);
      expect(sel[5]).toBe('fall');

      expect(useStudioStore.getState().rigol.showAllMeasure).toBe(false);
      useStudioStore.getState().toggleRigolAllMeasure();
      expect(useStudioStore.getState().rigol.showAllMeasure).toBe(true);
      expect(useStudioStore.getState().rigol.showMeasure).toBe(true);
      useStudioStore.getState().toggleRigolAllMeasure();
      expect(useStudioStore.getState().rigol.showAllMeasure).toBe(false);
    });

    it('computes accurate values for all 15 metrics on an asymmetric pulse wave (25% duty, known rise/fall)', () => {
      const freq = 10_000; // 10 kHz -> T = 100 us
      const period = 1 / freq;
      const dutyFrac = 0.25;
      const tr = 2e-6; // 2 us 0->100% ramp -> 10->90% = 1.6 us
      const tf = 4e-6; // 4 us 100->0% ramp -> 90->10% = 3.2 us
      const count = 4000;
      const span = 4 * period;
      const dt = span / count;
      const samples = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const t = i * dt;
        const ph = ((t % period) + period) % period;
        let v: number;
        if (ph < tr) {
          v = 1.0 + 4.0 * (ph / tr);
        } else if (ph < period * dutyFrac) {
          v = 5.0;
        } else if (ph < period * dutyFrac + tf) {
          v = 5.0 - 4.0 * ((ph - period * dutyFrac) / tf);
        } else {
          v = 1.0;
        }
        samples[i] = v;
      }

      const frame: WaveformSampleFrame = {
        channel: 1,
        connected: true,
        sourceLabel: 'TEST PULSE',
        samplesV: samples,
        sampleRateHz: count / span,
        vpp: 4.0,
        vavg: 2.0,
        vmax: 5.0,
        vmin: 1.0,
        frequencyHz: null,
      };

      const m = computeRigolWaveformMeasurements(frame);
      expect(m.vmax).toBeCloseTo(5.0, 2);
      expect(m.vmin).toBeCloseTo(1.0, 2);
      expect(m.vpp).toBeCloseTo(4.0, 2);
      expect(m.vtop).toBeCloseTo(5.0, 1);
      expect(m.vbase).toBeCloseTo(1.0, 1);
      expect(m.vamp).toBeCloseTo(4.0, 1);
      expect(m.vavg!).toBeGreaterThan(1.8);
      expect(m.vavg!).toBeLessThan(2.3);
      expect(m.vrms!).toBeGreaterThan(2.2);
      expect(m.freq!).toBeGreaterThan(9_800);
      expect(m.freq!).toBeLessThan(10_200);
      expect(m.period!).toBeCloseTo(100e-6, 5);
      expect(m.duty!).toBeGreaterThan(23);
      expect(m.duty!).toBeLessThan(28);
      expect(m.negDuty!).toBeCloseTo(100 - m.duty!, 4);
      expect(m.posWidth!).toBeCloseTo(m.period! * (m.duty! / 100), 8);
      expect(m.rise!).toBeGreaterThan(1.2e-6);
      expect(m.rise!).toBeLessThan(2.0e-6);
      expect(m.fall!).toBeGreaterThan(2.6e-6);
      expect(m.fall!).toBeLessThan(3.8e-6);
    });

    it('computes accurate 15 metrics on 1 kHz CAL square wave (including overshoot-immune vtop/vbase)', () => {
      const provider = createSimulationSignalProvider({
        getSimResult: () => useStudioStore.getState().simResult,
        getNetlist: () => useStudioStore.getState().netlist,
        getFidelity: () => 'realistic',
      });
      const frame = provider.sampleChannel(1, { kind: 'cal-lug', instrumentId: 'rigol' }, 3e-3, 1200, 0);
      const m = computeRigolWaveformMeasurements(frame);
      expect(m.vtop!).toBeGreaterThan(2.92);
      expect(m.vtop!).toBeLessThan(3.08);
      expect(m.vbase!).toBeGreaterThan(-0.08);
      expect(m.vbase!).toBeLessThan(0.08);
      expect(m.vamp!).toBeGreaterThan(2.9);
      expect(m.freq).toBeCloseTo(1000, 0);
      expect(m.period).toBeCloseTo(1e-3, 6);
      expect(m.duty!).toBeGreaterThan(48);
      expect(m.duty!).toBeLessThan(52);
      expect(m.negDuty!).toBeCloseTo(100 - m.duty!, 4);
      expect(m.posWidth!).toBeCloseTo(500e-6, 4);
      expect(m.rise!).toBeGreaterThan(0);
      expect(m.fall!).toBeGreaterThan(0);
    });
  });

  describe('2. Real Hardware-Accurate triggerRigolAuto() (:AUToscale)', () => {
    it('auto-scales 1 kHz CAL lug cleanly (~2.4 cycles across 12 divs, centered at 1.5 V)', () => {
      useStudioStore.getState().addInstrument('inst-rigol-ds1054z');
      useStudioStore.getState().toggleRigolCalProbe(1);
      // Scramble settings beforehand
      useStudioStore.getState().setRigolTimeScale(50_000);
      useStudioStore.getState().setRigolChannelVScale(1, 10);
      useStudioStore.getState().setRigolChannelOffset(1, 3.0);
      useStudioStore.getState().setRigolHPos(2.5);
      useStudioStore.getState().setRigolTrigLevel(-8.0);

      useStudioStore.getState().triggerRigolAuto();
      const r = useStudioStore.getState().rigol;

      expect(r.power).toBe(true);
      expect(r.running).toBe(true);
      expect(r.trigMode).toBe('AUTO');
      expect(r.trigSlope).toBe('rising');
      expect(r.hPosDivs).toBe(0);
      expect(r.trigCh).toBe(1);
      expect(r.channels[1].enabled).toBe(true);
      expect(r.channels[1].vScale).toBe(1.0);
      expect(r.channels[1].offsetDivs).toBeCloseTo(-1.5, 1);
      expect(r.trigLevel).toBeCloseTo(1.5, 1);
      // 1 kHz (T=1000 us) -> 200 us/div gives 2.4 full cycles across 12 divs
      const cycles = (12 * r.timeScaleUs) / 1000;
      expect(cycles).toBeGreaterThanOrEqual(2.0);
      expect(cycles).toBeLessThanOrEqual(3.2);
      expect(r.lastAutoSetAt).toBeGreaterThan(0);
    });

    it('auto-scales 50 Hz 12 Vrms AC sine wave cleanly', () => {
      setupAcBreadboardCircuit('sine', 12, 50);
      useStudioStore.getState().setRigolTimeScale(1);
      useStudioStore.getState().setRigolChannelVScale(1, 0.1);

      useStudioStore.getState().triggerRigolAuto();
      const r = useStudioStore.getState().rigol;

      // 50 Hz -> T = 20,000 us; 5000 us/div gives 3.0 cycles across 12 divs
      const cycles = (12 * r.timeScaleUs) / 20_000;
      expect(cycles).toBeGreaterThanOrEqual(2.0);
      expect(cycles).toBeLessThanOrEqual(3.2);

      // 12 Vrms sine = 33.94 Vpp -> 10 V/div fills 3.39 vertical divisions
      const vDivs = (12 * Math.SQRT2 * 2) / r.channels[1].vScale;
      expect(vDivs).toBeGreaterThanOrEqual(3.0);
      expect(vDivs).toBeLessThanOrEqual(5.2);
      expect(Math.abs(r.channels[1].offsetDivs)).toBeLessThan(0.3);
      expect(Math.abs(r.trigLevel)).toBeLessThan(0.5);
    });

    it('auto-scales 5 MHz 5 Vrms AC square wave down to nanosecond timebase (50 ns/div)', () => {
      setupAcBreadboardCircuit('square', 5, 5_000_000);
      useStudioStore.getState().setRigolTimeScale(500);
      useStudioStore.getState().setRigolChannelVScale(1, 10);

      useStudioStore.getState().triggerRigolAuto();
      const r = useStudioStore.getState().rigol;

      // 5 MHz -> T = 0.2 us (200 ns); 0.05 us/div (50 ns/div) gives 3.0 cycles across 12 divs!
      const cycles = (12 * r.timeScaleUs) / 0.2;
      expect(r.timeScaleUs).toBe(0.05);
      expect(cycles).toBeCloseTo(3.0, 2);

      // 5 Vrms square = ±5 V = 10 Vpp -> 2.0 V/div fills 5.0 vertical divisions
      expect(r.channels[1].vScale).toBe(2.0);
      expect(Math.abs(r.trigLevel)).toBeLessThan(0.5);
    });

    it('auto-scales steady +5.0 V DC rail cleanly (~2.5 divs above 0 V without clipping)', () => {
      setupDcBreadboardCircuit(5.0);
      useStudioStore.getState().setRigolChannelVScale(1, 0.2);

      useStudioStore.getState().triggerRigolAuto();
      const r = useStudioStore.getState().rigol;

      expect(r.channels[1].enabled).toBe(true);
      expect(r.channels[1].vScale).toBe(2.0);
      const dcDivs = 5.0 / r.channels[1].vScale;
      expect(dcDivs).toBeGreaterThanOrEqual(1.5);
      expect(dcDivs).toBeLessThanOrEqual(2.6);
      expect(r.channels[1].offsetDivs).toBe(0);
    });

    it('auto-scales multi-channel overlapping signals, enabling connected channels and stacking lanes cleanly', () => {
      const { boardId } = setupAcBreadboardCircuit('sine', 5, 1000);
      // Connect CH2 to the same AC signal node so CH1 & CH2 overlap identically before stacking
      useStudioStore.getState().connectRigolProbe(2, { kind: 'hole', boardId, holeId: 'C10' });
      // Ensure CH3 is disconnected & was previously enabled
      useStudioStore.getState().toggleRigolChannel(3);
      useStudioStore.getState().stepSimulation(0.016);

      useStudioStore.getState().triggerRigolAuto();
      const r = useStudioStore.getState().rigol;

      expect(r.channels[1].enabled).toBe(true);
      expect(r.channels[2].enabled).toBe(true);
      expect(r.channels[3].enabled).toBe(false);
      expect(r.channels[4].enabled).toBe(false);
      // Stacked into distinct vertical lanes
      expect(r.channels[1].offsetDivs).toBeGreaterThan(0.5);
      expect(r.channels[2].offsetDivs).toBeLessThan(-0.5);
      expect(r.trigCh).toBe(1);
    });
  });

  describe('3. APS-500X AC Source (10 Hz – 10 MHz) Stepping & MNA Waveforms', () => {
    it('clamps setAcFreqHz to [10, 10_000_000] Hz and steps decades cleanly with x10 / /10', () => {
      const store = useStudioStore.getState();
      expect(AC_FREQ_MIN_HZ).toBe(10);
      expect(AC_FREQ_MAX_HZ).toBe(10_000_000);

      store.setAcFreqHz(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(10);

      store.setAcFreqHz(50_000_000);
      expect(useStudioStore.getState().acSource.freqHz).toBe(10_000_000);

      store.setAcFreqHz(50);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(500);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(5_000);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(50_000);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(500_000);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(5_000_000);
      store.stepAcFreqDecade(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(10_000_000);

      store.setAcFreqHz(50);
      store.stepAcFreqDecade(-1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(10);
    });

    it('executes decade-aware atomic stepping in normal & fine modes with clean power-of-10 boundary crossing', () => {
      // Pure helper boundary assertions
      expect(stepAcFreqValue(50, 1, false)).toBe(51);
      expect(stepAcFreqValue(50, 1, true)).toBe(50.1);
      expect(stepAcFreqValue(100, -1, false)).toBe(99);
      expect(stepAcFreqValue(100, -1, true)).toBe(99.9);
      expect(stepAcFreqValue(100, 1, false)).toBe(110);
      expect(stepAcFreqValue(100, 1, true)).toBe(101);
      expect(stepAcFreqValue(1000, -1, false)).toBe(990);
      expect(stepAcFreqValue(990, 1, false)).toBe(1000);
      expect(stepAcFreqValue(1000, -1, true)).toBe(999);
      expect(stepAcFreqValue(1_000_000, 1, false)).toBe(1_100_000);
      expect(stepAcFreqValue(1_000_000, 1, true)).toBe(1_010_000);
      expect(stepAcFreqValue(1_000_000, -1, false)).toBe(990_000);
      expect(stepAcFreqValue(10_000_000, -1, false)).toBe(9_900_000);
      expect(stepAcFreqValue(10_000_000, -1, true)).toBe(9_990_000);

      // Store actions: toggleAcFineMode + stepAcFreqAtomic + stepAcVrmsAtomic
      useStudioStore.getState().setAcFreqHz(1000);
      useStudioStore.getState().setAcVrms(12.0);
      expect(useStudioStore.getState().acSource.fineMode).toBe(false);

      useStudioStore.getState().stepAcFreqAtomic(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(1100);
      useStudioStore.getState().stepAcVrmsAtomic(1);
      expect(useStudioStore.getState().acSource.vrms).toBe(13.0);

      useStudioStore.getState().toggleAcFineMode();
      expect(useStudioStore.getState().acSource.fineMode).toBe(true);
      useStudioStore.getState().stepAcFreqAtomic(1);
      expect(useStudioStore.getState().acSource.freqHz).toBe(1110);
      useStudioStore.getState().stepAcVrmsAtomic(-1);
      expect(useStudioStore.getState().acSource.vrms).toBe(12.9);
    });

    it('synthesizes crisp, alias-free MNA transient sine/square/triangle waveforms from 10 Hz to 10 MHz', () => {
      // Direct waveform math check
      expect(sampleAcWaveform('sine', 10, 10_000_000, 0.25 / 10_000_000)).toBeCloseTo(10 * Math.SQRT2, 4);
      expect(sampleAcWaveform('square', 10, 10_000_000, 0)).toBeCloseTo(10, 4);
      expect(sampleAcWaveform('square', 10, 10_000_000, 0.6 / 10_000_000)).toBeCloseTo(-10, 4);
      expect(sampleAcWaveform('triangle', 10, 10_000_000, 0.25 / 10_000_000)).toBeCloseTo(
        10 * Math.sqrt(3),
        4
      );

      const cases: Array<{ wave: AcWaveformType; freq: number; vrms: number; expectedVpp: number }> = [
        { wave: 'sine', freq: 10, vrms: 10, expectedVpp: 10 * Math.SQRT2 * 2 },
        { wave: 'square', freq: 10_000_000, vrms: 5, expectedVpp: 10 },
        { wave: 'triangle', freq: 2_500_000, vrms: 6, expectedVpp: 6 * Math.sqrt(3) * 2 },
      ];

      for (const tc of cases) {
        setupAcBreadboardCircuit(tc.wave, tc.vrms, tc.freq);
        const state = useStudioStore.getState();
        expect(state.simResult.acTelemetry.actualVrms).toBeGreaterThan(tc.vrms * 0.9);
        expect(state.simResult.acTelemetry.actualVrms).toBeLessThan(tc.vrms * 1.1);

        const provider = createSimulationSignalProvider({
          getSimResult: () => useStudioStore.getState().simResult,
          getNetlist: () => useStudioStore.getState().netlist,
          getFidelity: () => 'ideal',
        });
        const spanS = 3 / tc.freq;
        const frame = provider.sampleChannel(1, state.rigol.channels[1].probeTarget, spanS, 512, 0);
        const m = computeRigolWaveformMeasurements(frame);
        expect(m.vpp!).toBeGreaterThan(tc.expectedVpp * 0.92);
        expect(m.vpp!).toBeLessThan(tc.expectedVpp * 1.08);
        expect(m.freq!).toBeGreaterThan(tc.freq * 0.98);
        expect(m.freq!).toBeLessThan(tc.freq * 1.02);
        expect(m.vrms!).toBeGreaterThan(tc.vrms * 0.92);
        expect(m.vrms!).toBeLessThan(tc.vrms * 1.08);
        expect(m.rise!).toBeGreaterThan(0);
        expect(m.fall!).toBeGreaterThan(0);
      }
    });
  });

  describe('4. MATRIX DC PSU Dual-Scale Stepping & RIGOL Atomic Steps', () => {
    it('steps PSU CH1 & CH2 voltages by coarse ±1.0 V, fine ±0.1 V, and current by ±0.05 A', () => {
      const store = useStudioStore.getState();
      store.setPsuVoltage(1, 5.0);
      store.stepPsuVoltageCoarse(1, 1);
      expect(useStudioStore.getState().psu.ch1V).toBe(6.0);
      store.stepPsuVoltageFine(1, 3);
      expect(useStudioStore.getState().psu.ch1V).toBe(6.3);
      store.stepPsuVoltageFine(1, -1);
      expect(useStudioStore.getState().psu.ch1V).toBe(6.2);

      // Clamp bounds [0, 30]
      store.setPsuVoltage(2, 29.8);
      store.stepPsuVoltageCoarse(2, 1);
      expect(useStudioStore.getState().psu.ch2V).toBe(30.0);
      store.setPsuVoltage(2, 0.05);
      store.stepPsuVoltageFine(2, -1);
      expect(useStudioStore.getState().psu.ch2V).toBe(0);

      // Current atomic ±0.05 A clamped [0.01, 5]
      store.setPsuCurrentLimit(1, 1.0);
      store.stepPsuCurrentAtomic(1, 1);
      expect(useStudioStore.getState().psu.ch1ILim).toBe(1.05);
      store.stepPsuCurrentAtomic(1, -2);
      expect(useStudioStore.getState().psu.ch1ILim).toBe(0.95);
    });

    it('steps RIGOL offset (±0.05 div), hPos (±0.05 div), and trigger level (±0.05 * trigVScale)', () => {
      const store = useStudioStore.getState();
      store.setRigolChannelOffset(1, 0);
      store.stepRigolChannelOffset(1, 1);
      expect(useStudioStore.getState().rigol.channels[1].offsetDivs).toBe(0.05);
      store.stepRigolChannelOffset(1, -3);
      expect(useStudioStore.getState().rigol.channels[1].offsetDivs).toBe(-0.1);

      store.setRigolHPos(0);
      store.stepRigolHPos(2);
      expect(useStudioStore.getState().rigol.hPosDivs).toBe(0.1);
      store.stepRigolHPos(-1);
      expect(useStudioStore.getState().rigol.hPosDivs).toBe(0.05);

      store.setRigolTrigChannel(1);
      store.setRigolChannelVScale(1, 2.0);
      store.setRigolTrigLevel(0);
      store.stepRigolTrigLevel(1); // 0.05 * 2.0 = 0.10 V
      expect(useStudioStore.getState().rigol.trigLevel).toBeCloseTo(0.1, 5);

      store.setRigolChannelVScale(1, 0.01);
      store.setRigolTrigLevel(0);
      store.stepRigolTrigLevel(1); // 0.05 * 0.01 = 0.0005 V
      expect(useStudioStore.getState().rigol.trigLevel).toBeCloseTo(0.0005, 5);

      // Verify finest nanosecond scale step works
      store.setRigolTimeScale(0.01);
      store.stepRigolTimeScale(-1);
      expect(useStudioStore.getState().rigol.timeScaleUs).toBe(0.005);
    });
  });

  describe('5. 2D Schematic Scope Parity', () => {
    it('exposes vtop, vbase, vamp, negDutyPct, posWidthS, riseTimeS, fallTimeS on sampleSchematicScope2D', () => {
      const doc: SchematicDocument = {
        nodes: [
          {
            id: 'n_ac',
            catalogId: 'sym-ac-source',
            designator: 'VAC1',
            value: '10V 1kHz',
            x: 100,
            y: 100,
            rotationDeg: 0,
            sourceKind: 'ac-source',
            voltageV: 10,
            freqHz: 1000,
            waveform: 'square',
          },
          {
            id: 'n_r1',
            catalogId: 'res-1k',
            designator: 'R1',
            value: '1 kΩ',
            numericValue: 1000,
            x: 240,
            y: 100,
            rotationDeg: 0,
          },
          {
            id: 'n_gnd',
            catalogId: 'sym-gnd',
            designator: 'GND1',
            value: '0V',
            x: 100,
            y: 220,
            rotationDeg: 0,
            sourceKind: 'gnd',
          },
        ],
        wires: [
          {
            id: 'w1',
            fromNodeId: 'n_ac',
            fromPinId: 'L',
            toNodeId: 'n_r1',
            toPinId: '1',
            waypoints: [],
          },
          {
            id: 'w2',
            fromNodeId: 'n_r1',
            fromPinId: '2',
            toNodeId: 'n_gnd',
            toPinId: 'GND',
            waypoints: [],
          },
          {
            id: 'w3',
            fromNodeId: 'n_ac',
            fromPinId: 'N',
            toNodeId: 'n_gnd',
            toPinId: 'GND',
            waypoints: [],
          },
        ],
        probes: [],
        hiddenBiasIds: [],
        revision: 1,
      };

      const res = sampleSchematicScope2D(doc, { timeScaleUs: 200 }, 'ideal');
      const ch1 = res.channels[1];
      expect(ch1.connected).toBe(true);
      expect(ch1.vtop).toBeDefined();
      expect(ch1.vbase).toBeDefined();
      expect(ch1.vamp).toBeDefined();
      expect(ch1.negDutyPct).not.toBeNull();
      expect(ch1.posWidthS).not.toBeNull();
      expect(ch1.riseTimeS).not.toBeNull();
      expect(ch1.fallTimeS).not.toBeNull();
    });
  });
});
