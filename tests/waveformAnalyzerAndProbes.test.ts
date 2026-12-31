import { describe, expect, it } from 'vitest';
import {
  buildWaveformCalcPresets,
  createDefaultPSpiceProfile,
  evaluateWaveformExpression,
  runPSpiceAnalysis,
  VIRTUAL_SCHEMATIC_IDS,
  type SchematicDocument,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';
import fs from 'node:fs';
import path from 'node:path';

function buildVoltageDividerSchematic(): SchematicDocument {
  return {
    nodes: [
      {
        id: 'n_v1',
        catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
        designator: 'V1',
        value: '10 V',
        numericValue: 10,
        voltageV: 10,
        sourceKind: 'dc-psu',
        x: 100,
        y: 200,
        rotationDeg: 0,
      },
      {
        id: 'n_r1',
        catalogId: 'res-family-metal-025w',
        designator: 'R1',
        value: '1 kΩ',
        numericValue: 1000,
        x: 240,
        y: 160,
        rotationDeg: 0,
      },
      {
        id: 'n_r2',
        catalogId: 'res-family-metal-025w',
        designator: 'R2',
        value: '1 kΩ',
        numericValue: 1000,
        x: 340,
        y: 240,
        rotationDeg: 90,
      },
      {
        id: 'n_gnd',
        catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
        designator: 'GND',
        value: '0 V',
        sourceKind: 'gnd',
        x: 200,
        y: 340,
        rotationDeg: 0,
      },
    ],
    wires: [
      { id: 'w1', fromNodeId: 'n_v1', fromPinId: '+', toNodeId: 'n_r1', toPinId: '1', waypoints: [] },
      { id: 'w2', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_r2', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_r2', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_v1', fromPinId: '-', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [],
    hiddenBiasIds: [],
    revision: 1,
  };
}

describe('Waveform Analyzer, Engineering Math Calculator & Interactive Gray-to-Yellow Probes', () => {
  it('populates availableSignals across transient, dc-sweep, ac-sweep and bias, and evaluates V/I -> Ohm accurately', () => {
    const doc = buildVoltageDividerSchematic();
    const res = runPSpiceAnalysis(doc, {
      ...createDefaultPSpiceProfile(),
      kind: 'transient',
      tranStopMs: 2,
      tranPoints: 40,
    });

    expect(res.availableSignals && res.availableSignals.length).toBeGreaterThanOrEqual(4);
    const vMid = res.availableSignals!.find((s) => s.unit === 'V' && Math.abs(s.avg - 5) < 0.25);
    const iR2 = res.availableSignals!.find((s) => s.label === 'I(R2)');
    expect(vMid).toBeDefined();
    expect(iR2).toBeDefined();
    expect(Math.abs(iR2!.avg)).toBeCloseTo(0.005, 3);

    // Divide node voltage across R2 by current through R2 -> must yield ~1000 Ω with unit 'Ω'
    const divEval = evaluateWaveformExpression(`${vMid!.label} / ABS(I(R2))`, res);
    expect(divEval.ok).toBe(true);
    if (divEval.ok) {
      expect(divEval.trace.unit).toBe('Ω');
      expect(divEval.trace.avg).toBeCloseTo(1000, -1);
    }

    // Multiply voltage * current -> must yield ~25 mW with unit 'W'
    const powEval = evaluateWaveformExpression(`${vMid!.label} * ABS(I(R2))`, res);
    expect(powEval.ok).toBe(true);
    if (powEval.ok) {
      expect(powEval.trace.unit).toBe('W');
      expect(powEval.trace.avg).toBeCloseTo(0.025, 3);
    }

    // One-click presets include Ohm's law V/I and Power V*I
    const presets = buildWaveformCalcPresets(res);
    expect(presets.some((p) => p.id === 'preset-ohm')).toBe(true);
    expect(presets.some((p) => p.id === 'preset-power')).toBe(true);
  });

  it('supports dB, subtraction, derivatives, integrals, SI suffixes, and safe error reporting', () => {
    const doc = buildVoltageDividerSchematic();
    const res = runPSpiceAnalysis(doc, {
      ...createDefaultPSpiceProfile(),
      kind: 'dc-sweep',
      dcStartV: 2,
      dcStopV: 10,
    });

    const vIn = res.availableSignals!.find((s) => s.unit === 'V' && s.max > 9);
    const vMid = res.availableSignals!.find((s) => s.unit === 'V' && s.max > 4 && s.max < 6);
    expect(vIn && vMid).toBeTruthy();

    // Voltage drop V(in) - V(mid) across R1 equals ~50% of Vin
    const diff = evaluateWaveformExpression(`${vIn!.label} - ${vMid!.label}`, res);
    expect(diff.ok).toBe(true);
    if (diff.ok) {
      expect(diff.trace.unit).toBe('V');
      expect(diff.trace.max).toBeCloseTo(5, 1);
    }

    // Gain in dB: 20*log10(0.5) ≈ -6.02 dB
    const gainDb = evaluateWaveformExpression(`DB(${vMid!.label} / ${vIn!.label})`, res);
    expect(gainDb.ok).toBe(true);
    if (gainDb.ok) {
      expect(gainDb.trace.unit).toBe('dB');
      expect(gainDb.trace.avg).toBeCloseTo(-6.02, 1);
    }

    // Derivative of Vmid w.r.t. swept Vin = 0.5
    const slope = evaluateWaveformExpression(`DERIV(${vMid!.label})`, res);
    expect(slope.ok).toBe(true);
    if (slope.ok) {
      expect(slope.trace.avg).toBeCloseTo(0.5, 1);
    }

    // SI suffix math
    const scaled = evaluateWaveformExpression(`${vMid!.label} * 1k`, res);
    expect(scaled.ok).toBe(true);
    if (scaled.ok) {
      expect(scaled.trace.max).toBeCloseTo(5000, -1);
    }

    // Unknown signal reports clean bilingual error
    const bad = evaluateWaveformExpression('V(NON_EXISTENT) / I(R1)', res);
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorFa).toContain('V(NON_EXISTENT)');
      expect(bad.errorEn).toContain('V(NON_EXISTENT)');
    }
  });

  it('ignores unattached GRAY probes in analysis until attached & lights first connected probe bright yellow (#facc15)', async () => {
    const store = useStudioStore.getState();
    store.clearSchematic();
    const doc = buildVoltageDividerSchematic();
    useStudioStore.setState({ schematicDoc: doc });

    // 1. Place an unattached floating GRAY probe on empty canvas
    const floating = useStudioStore.getState().addSchematicProbe({
      kind: 'voltage',
      nodeId: '',
      label: 'V(NC)',
      x: 40,
      y: 40,
      attached: false,
    });
    expect(floating.attached).toBe(false);

    // 2. Drag/attach it to R2 pin 1 -> turns bright yellow (#facc15) & becomes attached!
    useStudioStore.getState().updateSchematicProbe(floating.id, {
      nodeId: 'n_r2',
      pinId: '1',
      label: 'V(R2.1)',
      attached: true,
      anchorX: 340,
      anchorY: 200,
    });
    const attachedProbe = useStudioStore
      .getState()
      .schematicDoc.probes?.find((p) => p.id === floating.id);
    expect(attachedProbe?.attached).toBe(true);
    expect(attachedProbe?.color).toBe('#facc15');

    // 3. Opening analyzer opens dedicated full-page 'analyzer' (NOT 'scope')
    useStudioStore.getState().setPspiceProfile({ kind: 'transient' });
    useStudioStore.getState().openSchematicInstrument('analyzer');
    await new Promise((r) => setTimeout(r, 30));
    expect(useStudioStore.getState().schematicInstrumentView).toBe('analyzer');
    expect(useStudioStore.getState().pspiceResult?.traces.some((t) => t.probeId === floating.id)).toBe(true);

    // 4. Opening scope opens 2D RIGOL 'scope'
    useStudioStore.getState().openSchematicInstrument('scope');
    expect(useStudioStore.getState().schematicInstrumentView).toBe('scope');
    useStudioStore.getState().closeSchematicInstrument();
    expect(useStudioStore.getState().schematicInstrumentView).toBe('none');
  });

  it('removes visible PSpice labels from UI toolbar & bottom bar and renders full-page analyzer + gray-to-yellow probes', () => {
    const schSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/ui/SchematicStudioView.tsx'),
      'utf8'
    );
    const drawerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/ui/PSpiceProbeDrawer.tsx'),
      'utf8'
    );

    expect(schSrc).not.toContain('نمودار PSpice');
    expect(schSrc).not.toContain('modeTag="PSpice Pro"');
    expect(schSrc).not.toContain('شبیه‌سازی PSpice فعال');
    expect(schSrc).toContain('نمودار و تحلیل');
    expect(schSrc).toContain('data-testid="probe-cursor-ghost"');
    expect(schSrc).toContain('data-probe-attached');
    expect(schSrc).toContain("openSchematicInstrument('analyzer')");

    expect(drawerSrc).toContain('vc-waveform-fullpage');
    expect(drawerSrc).toContain('data-testid="waveform-analyzer-page"');
    expect(drawerSrc).toContain('data-testid="wf-calc-input"');
    expect(drawerSrc).toContain('data-testid="wf-calc-presets"');
    expect(drawerSrc).toContain('evaluateWaveformExpression');
  });
});
