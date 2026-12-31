import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSavedPcbBlackBoxDefinition,
  getAllRegisteredBlackBoxCatalogDevices,
  isSavedPcbBlackBox,
  unregisterBlackBox,
} from '../src/core/blackbox';
import { getCatalogDevice } from '../src/core/catalog';
import { buildSamplePcbCircuit } from '../src/core/pcb';
import {
  createDefaultPSpiceProfile,
  runPSpiceAnalysis,
  VIRTUAL_SCHEMATIC_IDS,
  type SchematicDocument,
} from '../src/core/schematic';
import { useStudioStore } from '../src/store/useStudioStore';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function buildAcSineDividerDoc(freqHz = 1000, vrms = 5): SchematicDocument {
  return {
    nodes: [
      {
        id: 'n_ac',
        catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
        designator: 'VAC1',
        value: `${vrms} Vrms`,
        numericValue: vrms,
        voltageV: vrms,
        freqHz,
        waveform: 'sine',
        sourceKind: 'ac-source',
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
      { id: 'w1', fromNodeId: 'n_ac', fromPinId: 'L', toNodeId: 'n_r1', toPinId: '1', waypoints: [] },
      { id: 'w2', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_r2', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_r2', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_ac', fromPinId: 'N', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [
      {
        id: 'pr_out',
        kind: 'voltage',
        nodeId: 'n_r2',
        pinId: '1',
        label: 'V(OUT)',
        color: '#facc15',
        x: 340,
        y: 180,
        attached: true,
      },
    ],
    hiddenBiasIds: [],
    revision: 1,
  };
}

function buildHalfWaveRectifierDoc(freqHz = 500, vrms = 6): SchematicDocument {
  return {
    nodes: [
      {
        id: 'n_ac',
        catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
        designator: 'VAC1',
        value: `${vrms} Vrms`,
        numericValue: vrms,
        voltageV: vrms,
        freqHz,
        waveform: 'sine',
        sourceKind: 'ac-source',
        x: 100,
        y: 200,
        rotationDeg: 0,
      },
      {
        id: 'n_d1',
        catalogId: 'diode-1n4148',
        designator: 'D1',
        value: '1N4148',
        x: 240,
        y: 160,
        rotationDeg: 0,
      },
      {
        id: 'n_rl',
        catalogId: 'res-family-metal-025w',
        designator: 'RL',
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
      { id: 'w1', fromNodeId: 'n_ac', fromPinId: 'L', toNodeId: 'n_d1', toPinId: 'A', waypoints: [] },
      { id: 'w2', fromNodeId: 'n_d1', fromPinId: 'K', toNodeId: 'n_rl', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_rl', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_ac', fromPinId: 'N', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [
      {
        id: 'pr_rect',
        kind: 'voltage',
        nodeId: 'n_rl',
        pinId: '1',
        label: 'V(RECT)',
        color: '#facc15',
        x: 340,
        y: 180,
        attached: true,
      },
    ],
    hiddenBiasIds: [],
    revision: 1,
  };
}

function buildRcLowPassStepDoc(): SchematicDocument {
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
        id: 'n_c1',
        catalogId: 'cap-cer-100n',
        designator: 'C1',
        value: '1 µF',
        numericValue: 1e-6,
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
      { id: 'w2', fromNodeId: 'n_r1', fromPinId: '2', toNodeId: 'n_c1', toPinId: '1', waypoints: [] },
      { id: 'w3', fromNodeId: 'n_c1', fromPinId: '2', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
      { id: 'w4', fromNodeId: 'n_v1', fromPinId: '-', toNodeId: 'n_gnd', toPinId: 'GND', waypoints: [] },
    ],
    probes: [
      {
        id: 'pr_vc',
        kind: 'voltage',
        nodeId: 'n_c1',
        pinId: '1',
        label: 'V(C1)',
        color: '#22d3ee',
        x: 340,
        y: 180,
        attached: true,
      },
    ],
    hiddenBiasIds: [],
    revision: 1,
  };
}

describe('Waveform Analyzer Redesign — Harmonic FFT, Step Response, Start/Stop/Step & Topbar Tool Popovers', () => {
  it('computes accurate Harmonic FFT spectrum & THD% for linear sine divider (~0% THD) vs nonlinear diode rectifier (>25% THD)', () => {
    const sineDoc = buildAcSineDividerDoc(1000, 5);
    const sineHarm = runPSpiceAnalysis(sineDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'harmonic',
      harmonicMaxOrder: 11,
    });

    expect(sineHarm.kind).toBe('harmonic');
    expect(sineHarm.isDiscreteSpectrum).toBe(true);
    expect(sineHarm.xValues.length).toBe(12); // DC + 1..11
    expect(sineHarm.xValues[1]).toBeCloseTo(1000, 1);

    const trSine = sineHarm.traces[0];
    expect(trSine).toBeDefined();
    // Vpeak = 5 * sqrt(2) = 7.071 V; divider / 2 => ~3.535 V fundamental!
    expect(trSine.values[1]).toBeCloseTo((5 * Math.SQRT2) / 2, 1);
    expect(trSine.thdPercent ?? 100).toBeLessThan(1.5);

    const rectDoc = buildHalfWaveRectifierDoc(500, 6);
    const rectHarm = runPSpiceAnalysis(rectDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'harmonic',
      harmonicMaxOrder: 11,
    });
    const trRect = rectHarm.traces[0];
    expect(trRect).toBeDefined();
    expect(trRect.fundamentalHz).toBeCloseTo(500, 1);
    // Half-wave rectifier has strong 2nd harmonic -> THD well over 25%
    expect(trRect.values[2]).toBeGreaterThan(1.0);
    expect(trRect.thdPercent ?? 0).toBeGreaterThan(25);
  });

  it('computes Step Response with pre-step hold, 10%->90% rise time & overshoot, and honors Start/Stop/Step parameters', () => {
    const rcDoc = buildRcLowPassStepDoc();
    const stepRes = runPSpiceAnalysis(rcDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'step',
      stepDelayMs: 1,
      stepStopMs: 10,
      stepStepMs: 0.1,
    });

    expect(stepRes.kind).toBe('step');
    const tr = stepRes.traces[0];
    expect(tr).toBeDefined();
    // Pre-step at t = 0.5 ms must be near 0 V
    const preIdx = stepRes.xValues.findIndex((t) => t >= 0.0004 && t <= 0.0007);
    expect(preIdx).toBeGreaterThan(0);
    expect(Math.abs(tr.values[preIdx])).toBeLessThan(0.05);
    // Final steady voltage near 10 V
    expect(tr.values[tr.values.length - 1]).toBeGreaterThan(9.5);
    // RC tau = 1ms => theoretical 10%->90% rise time = ln(9)*tau ≈ 2.20 ms
    expect(tr.riseTimeS ?? 0).toBeGreaterThan(0.0016);
    expect(tr.riseTimeS ?? 0).toBeLessThan(0.0029);
    expect(tr.overshootPct ?? 99).toBeLessThan(3);

    // Transient Start / Stop / Step honoring
    const tranRes = runPSpiceAnalysis(rcDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'transient',
      tranStartMs: 2,
      tranStopMs: 6,
      tranStepMs: 0.2,
    });
    expect(tranRes.xValues[0]).toBeGreaterThanOrEqual(0.00199);
    expect(tranRes.xValues[tranRes.xValues.length - 1]).toBeCloseTo(0.006, 4);

    // DC Sweep explicit Step honoring (0..10V step 0.5V -> 21 points)
    const dcRes = runPSpiceAnalysis(rcDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'dc-sweep',
      dcStartV: 0,
      dcStopV: 10,
      dcStepV: 0.5,
    });
    expect(dcRes.xValues.length).toBe(21);

    // AC Sweep explicit Pts/Dec honoring (10..1000Hz = 2 decades @ 10 pts/dec -> 21 points)
    const acRes = runPSpiceAnalysis(rcDoc, {
      ...createDefaultPSpiceProfile(),
      kind: 'ac-sweep',
      acStartHz: 10,
      acStopHz: 1000,
      acPtsPerDec: 10,
    });
    expect(acRes.xValues.length).toBe(21);
  });

  it('replaces bulky Waveform Analyzer right sidebar with 3 organized Topbar Tool Popovers & full-width graph', () => {
    const src = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PSpiceProbeDrawer.tsx'),
      'utf8'
    );
    // Bulky right sidebar and redundant second domain strip are completely gone
    expect(src).not.toContain('vc-wf-sidebar');
    expect(src).not.toContain('wf-calculator-sidebar');
    expect(src).not.toContain('vc-wf-domain-bar');

    // 3 Topbar tool sections + custom mini waveform SVG icon + 6 analysis types + Start/Stop/Step + markers
    expect(src).toContain('MiniWaveformGraphIcon');
    expect(src).toContain('data-testid="wf-tool-display"');
    expect(src).toContain('data-testid="wf-tool-calc"');
    expect(src).toContain('data-testid="wf-tool-settings"');
    expect(src).toContain('data-testid="wf-opt-max"');
    expect(src).toContain('data-testid="wf-opt-min"');
    expect(src).toContain('data-testid="wf-opt-rms-avg"');
    expect(src).toContain('data-testid="wf-opt-pkpk"');
    expect(src).toContain('data-testid="wf-opt-pin-mode"');
    expect(src).toContain('data-testid="wf-param-start"');
    expect(src).toContain('data-testid="wf-param-step"');
    expect(src).toContain('data-testid="wf-harmonic-thd-badge"');
    expect(src).toContain("id: 'harmonic'");
    expect(src).toContain("id: 'step'");
  });
});

describe('PCB 2D Zoom Bug Fixes & PCB 3D Pure Output Topbar + Save-to-3D Module Workflow', () => {
  it('fixes copper pour SVG mask clipping on zoom and counter-rotates 180-deg footprint labels upright', () => {
    const canvasSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbCanvas2D.tsx'),
      'utf8'
    );
    const orientSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbOrientationGraphics.tsx'),
      'utf8'
    );

    // Explicit mask bounds prevent browser SVG mask cutoff when zoomed in
    expect(canvasSrc).toContain('id="vcPcbPourMaskBot"');
    expect(canvasSrc).toContain('id="vcPcbPourMaskTop"');
    expect(canvasSrc).toContain('width={doc.widthMm}');
    expect(canvasSrc).toContain('height={doc.heightMm}');
    // No duplicate always-on labels colliding with zoomed-in pad labels
    expect(canvasSrc).toContain('showPinLabelsAlways={false}');
    // Upright text counter-rotation for 180° rotated footprints
    expect(orientSrc).toContain('uprightAt');
    expect(orientSrc).toContain('fp.rotationDeg === 180');
  });

  it('replaces bottom PCB 3D bar & 2D topbar clutter with 4 clean 3D boxes (Color/View, X-Ray, Photo, Save-to-3D)', () => {
    const viewSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src', 'ui', 'PcbStudioView.tsx'),
      'utf8'
    );
    // Bottom floating 3D bar is completely removed
    expect(viewSrc).not.toContain('vc-pcb-3d-cam-bar');
    expect(viewSrc).not.toContain('data-testid="pcb-3d-camera-bar"');

    // 4 dedicated 3D topbar boxes + Save-to-3D modal
    expect(viewSrc).toContain('data-testid="pcb-3d-box-color-view"');
    expect(viewSrc).toContain('data-testid="pcb-3d-box-xray"');
    expect(viewSrc).toContain('data-testid="pcb-3d-box-photo"');
    expect(viewSrc).toContain('data-testid="pcb-3d-box-save"');
    expect(viewSrc).toContain('data-testid="pcb-3d-save-module-btn"');
    expect(viewSrc).toContain('data-testid="pcb-save-3d-modal"');
    expect(viewSrc).toContain('data-testid="pcb-save-3d-place-btn"');
  });

  it('saves a designed PCB board into the 3D workbench library as a usable 3D PCB module (bbx-pcb-*)', () => {
    const sampleDoc = buildSamplePcbCircuit('ne555-blinker');
    sampleDoc.soldermask = 'teal';
    const def = buildSavedPcbBlackBoxDefinition({
      name: 'Timer Driver PCB',
      doc: sampleDoc,
    });

    expect(def.id.startsWith('bbx-pcb-')).toBe(true);
    expect(isSavedPcbBlackBox(def)).toBe(true);
    expect(def.pcbModuleSpec?.soldermask).toBe('teal');
    expect(def.pcbModuleSpec?.widthMm).toBe(sampleDoc.widthMm);
    expect(def.pins.some((p) => p.dir === 'vcc')).toBe(true);
    expect(def.pins.some((p) => p.dir === 'gnd')).toBe(true);

    // Save through the live store action -> immediately available in 3D catalog AND pickedDeviceIds!
    const saved = useStudioStore.getState().saveBlackBoxDefinition(def);
    try {
      const catDevice = getCatalogDevice(saved.id);
      expect(catDevice).toBeDefined();
      expect(catDevice?.assetContract?.packageName).toContain('PCB');
      expect(catDevice?.specs?.Mask).toBe('TEAL');
      expect(catDevice?.designatorPrefix).toBe('PCB');
      expect(getAllRegisteredBlackBoxCatalogDevices().some((d) => d.id === saved.id)).toBe(true);
      expect(useStudioStore.getState().pickedDeviceIds.includes(saved.id)).toBe(true);
    } finally {
      unregisterBlackBox(saved.id);
    }
  });
});
