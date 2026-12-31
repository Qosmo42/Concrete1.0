/**
 * CircuitLoft — Phase 51 4-Motor Electromechanical Physics, Non-Linear Spin Speed,
 * 2D Schematic, PCB (0 DRC Errors), Upgraded Blender GLBs & PBR Quality Verification Suite
 */

import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildPcbFromWorkbench,
  compileNetlist,
  extractSchematicFromWorkbench,
  getCatalogDevice,
  getSchematicSymbolDef,
  resolveSchematicSymbolKind,
  type AssetManifest,
} from '../src/core';
import { calibrateGlbMaterials } from '../src/engine3d/AssetLoader';
import {
  computeVisualMotorOmegaFromVoltage,
  computeVisualMotorOmegaRadPerSec,
} from '../src/engine3d/componentRig/phase14Visuals';
import { useStudioStore } from '../src/store/useStudioStore';

const MODELS_DIR = path.resolve(__dirname, '../public/models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'asset-manifest.json');

describe('Phase 51 — Non-Linear Visual Motor Speed Curve & Polarity Fidelity', () => {
  it('eliminates 0.2V saturation on FA-130 (12,000 RPM) with strictly distinct, stroboscope-free speeds from 1.5V to 9V and reversed polarity', () => {
    const w0 = computeVisualMotorOmegaRadPerSec(0, 12000);
    const w15 = computeVisualMotorOmegaRadPerSec(3000, 12000); // 1.5V
    const w30 = computeVisualMotorOmegaRadPerSec(6000, 12000); // 3.0V
    const w60 = computeVisualMotorOmegaRadPerSec(12000, 12000); // 6.0V
    const w90 = computeVisualMotorOmegaRadPerSec(18000, 12000); // 9.0V
    const wNeg60 = computeVisualMotorOmegaRadPerSec(-12000, 12000); // -6.0V

    expect(w0).toBe(0);
    // Every voltage step produces a clearly distinct, monotonically increasing visual angular velocity!
    expect(w15).toBeGreaterThan(5.0);
    expect(w15).toBeLessThan(11.0);
    expect(w30).toBeGreaterThan(w15 + 3.5);
    expect(w60).toBeGreaterThan(w30 + 5.0);
    expect(w90).toBeGreaterThan(w60 + 3.5);
    // Stays strictly below 60 FPS Nyquist aliasing ceiling (< 36 rad/s)
    expect(w90).toBeLessThan(36.0);
    // Polarity reversal mirrors exact angular velocity
    expect(wNeg60).toBeCloseTo(-w60, 5);

    // Voltage convenience helper matches Learning Studio & Mini-Breadboard previews
    expect(computeVisualMotorOmegaFromVoltage(0.2, 6, 12000, 0.4)).toBe(0);
    expect(computeVisualMotorOmegaFromVoltage(1.5, 6, 12000, 0.4)).toBeCloseTo(w15, 5);
    expect(computeVisualMotorOmegaFromVoltage(6.0, 6, 12000, 0.4)).toBeCloseTo(w60, 5);
    expect(computeVisualMotorOmegaFromVoltage(-6.0, 6, 12000, 0.4)).toBeCloseTo(wNeg60, 5);
  });

  it('uses authentic physical geared speed for Yellow TT 1:48 (200 RPM) and anti-aliased speed for 12V BLDC Fan', () => {
    const tt15 = computeVisualMotorOmegaRadPerSec(50, 200);
    const tt30 = computeVisualMotorOmegaRadPerSec(100, 200);
    const tt60 = computeVisualMotorOmegaRadPerSec(200, 200);
    expect(tt15).toBeGreaterThan(4.5);
    expect(tt30).toBeGreaterThan(tt15 * 1.7);
    expect(tt60).toBeGreaterThan(tt30 * 1.4);
    expect(tt60).toBeLessThan(24.0);

    const fan5v = computeVisualMotorOmegaRadPerSec(2080, 6000);
    const fan12v = computeVisualMotorOmegaRadPerSec(6000, 6000);
    expect(fan5v).toBeGreaterThan(7.0);
    expect(fan12v).toBeGreaterThan(fan5v + 8.0);
    expect(fan12v).toBeLessThan(26.0);
  });
});

describe('Phase 51 — Real MNA Electromechanical Physics for ALL 4 Motors', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  function ensurePsuOn() {
    if (!useStudioStore.getState().psu.power) {
      useStudioStore.getState().togglePsuPower();
    }
    if (!useStudioStore.getState().psu.outputEnabled) {
      useStudioStore.getState().togglePsuOutput();
    }
  }

  function wireTwoPinMotorAndStep(catalogId: string, volts: number, reversed = false) {
    const st = useStudioStore.getState();
    st.newProject();
    const bb = st.addBenchModule('bb-830')!;
    st.addInstrument('inst-matrix-psu');
    const mot = st.placeBenchComponent(catalogId, 0.14, 0.06, 0)!;
    st.setPsuVoltage(1, volts);
    st.setPsuCurrentLimit(1, 3.0);
    ensurePsuOn();
    st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });
    st.addWire({
      start: { boardId: '__comp__', holeId: `${mot.id}:${reversed ? '-' : '+'}` },
      end: { boardId: bb.id, holeId: 'T+4' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    st.addWire({
      start: { boardId: '__comp__', holeId: `${mot.id}:${reversed ? '+' : '-'}` },
      end: { boardId: bb.id, holeId: 'B-4' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
    const res = st.stepSimulation(0.05);
    return {
      compId: mot.id,
      tel: res.components[mot.id]!,
      motor: res.motorStates?.[mot.id]!,
      state: useStudioStore.getState(),
    };
  }

  it('simulates FA-130 Brushed DC Motor across 1.5V, 3V, 6V, 9V and reverse polarity accurately', () => {
    const at15 = wireTwoPinMotorAndStep('motor-dc-fa130', 1.5);
    const at30 = wireTwoPinMotorAndStep('motor-dc-fa130', 3.0);
    const at60 = wireTwoPinMotorAndStep('motor-dc-fa130', 6.0);
    const at90 = wireTwoPinMotorAndStep('motor-dc-fa130', 9.0);
    const atRev = wireTwoPinMotorAndStep('motor-dc-fa130', 6.0, true);

    expect(at15.motor.rpm).toBeGreaterThan(2500);
    expect(at30.motor.rpm).toBeGreaterThan(5500);
    expect(at60.motor.rpm).toBeGreaterThan(11000);
    expect(at90.motor.rpm).toBeGreaterThan(16500);
    expect(at60.motor.direction).toBe(1);
    expect(at60.tel.currentA).toBeGreaterThan(0.18);
    expect(at60.tel.currentA).toBeLessThan(0.32);
    expect(atRev.motor.direction).toBe(-1);
    expect(atRev.motor.rpm).toBeLessThan(-11000);
  });

  it('simulates Yellow TT 1:48 Geared DC Motor (~200 RPM @ 6V, breakaway threshold 0.6V, bidirectional)', () => {
    const below = wireTwoPinMotorAndStep('motor-dc-tt-gearbox', 0.4);
    expect(below.motor.rpm).toBe(0);
    expect(below.motor.stalled).toBe(true);

    const at3v = wireTwoPinMotorAndStep('motor-dc-tt-gearbox', 3.0);
    expect(at3v.motor.direction).toBe(1);
    expect(at3v.motor.rpm).toBeGreaterThan(85);
    expect(at3v.motor.rpm).toBeLessThan(115);

    const at6v = wireTwoPinMotorAndStep('motor-dc-tt-gearbox', 6.0);
    expect(at6v.motor.direction).toBe(1);
    expect(at6v.motor.rpm).toBeGreaterThan(185);
    expect(at6v.motor.rpm).toBeLessThan(215);
    expect(at6v.tel.currentA).toBeGreaterThan(0.15);
    expect(at6v.tel.currentA).toBeLessThan(0.3);

    const rev = wireTwoPinMotorAndStep('motor-dc-tt-gearbox', 6.0, true);
    expect(rev.motor.direction).toBe(-1);
    expect(rev.motor.rpm).toBeLessThan(-185);
  });

  it('simulates 12V BLDC Cooling Fan startup threshold (4.5V), reverse-polarity block, and 5V-12V RPM ramp', () => {
    const rev = wireTwoPinMotorAndStep('motor-bldc-fan-12v', 12.0, true);
    expect(rev.motor.rpm).toBe(0);
    expect(rev.motor.direction).toBe(0);
    expect(Math.abs(rev.tel.currentA)).toBeLessThan(0.001);

    const under = wireTwoPinMotorAndStep('motor-bldc-fan-12v', 3.0);
    expect(under.motor.rpm).toBe(0);
    expect(under.motor.stalled).toBe(true);
    expect(under.tel.currentA).toBeLessThan(0.01);

    const at6v = wireTwoPinMotorAndStep('motor-bldc-fan-12v', 6.0);
    expect(at6v.motor.direction).toBe(1);
    expect(at6v.motor.rpm).toBeGreaterThan(2200);
    expect(at6v.motor.rpm).toBeLessThan(3100);

    const at12v = wireTwoPinMotorAndStep('motor-bldc-fan-12v', 12.0);
    expect(at12v.motor.direction).toBe(1);
    expect(at12v.motor.rpm).toBeGreaterThan(5600);
    expect(at12v.motor.rpm).toBeLessThan(6300);
    expect(at12v.tel.currentA).toBeGreaterThan(0.14);
    expect(at12v.tel.currentA).toBeLessThan(0.24);
  });

  it('steps 28BYJ-48 4-Phase Unipolar Stepper cleanly CW & CCW in Full-Step and Half-Step sequences with 50 ohm phase draw', () => {
    const st = useStudioStore.getState();
    const bb = st.addBenchModule('bb-830')!;
    st.addInstrument('inst-matrix-psu');
    const stp = st.placeBenchComponent('motor-stepper-28byj48', 0.14, 0.06, 0)!;
    st.setPsuVoltage(1, 5.0);
    st.setPsuCurrentLimit(1, 2.0);
    ensurePsuOn();
    st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
    st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });

    // Tie COM to +5V
    st.addWire({
      start: { boardId: '__comp__', holeId: `${stp.id}:COM` },
      end: { boardId: bb.id, holeId: 'T+4' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });

    const wireIdsByPhase: Record<string, string> = {};
    const setActivePhases = (active: Array<'IN1' | 'IN2' | 'IN3' | 'IN4'>) => {
      // Clear previous phase ground wires
      for (const k of Object.keys(wireIdsByPhase)) {
        useStudioStore.getState().removeWire(wireIdsByPhase[k]);
        delete wireIdsByPhase[k];
      }
      // Pull energized phases to GND (classic ULN2003 low-side unipolar sink)
      active.forEach((pin, idx) => {
        const w = useStudioStore.getState().addWire({
          start: { boardId: '__comp__', holeId: `${stp.id}:${pin}` },
          end: { boardId: bb.id, holeId: `B-${6 + idx * 2}` },
          style: 'arched',
          color: 'blue',
          waypoints: [],
        })!;
        wireIdsByPhase[pin] = w.id;
      });
      return useStudioStore.getState().stepSimulation(0.05);
    };

    // Wave/Full CW sequence: IN1 -> IN1+IN2 (half-step!) -> IN2 -> IN3 -> IN4
    const s0 = setActivePhases(['IN1']);
    expect(s0.motorStates?.[stp.id]?.stepperPhaseMask).toBe(0b0001);
    expect(s0.components[stp.id]!.currentA).toBeCloseTo(0.1, 1);

    const s1 = setActivePhases(['IN1', 'IN2']); // Half-step (+1 -> +5.625°)
    expect(s1.motorStates?.[stp.id]?.stepperPhaseMask).toBe(0b0011);
    expect(s1.motorStates?.[stp.id]?.stepperStepCount).toBe(1);
    expect(s1.motorStates?.[stp.id]?.direction).toBe(1);
    expect(s1.components[stp.id]!.currentA).toBeCloseTo(0.2, 1);

    const s2 = setActivePhases(['IN2']); // Half-step (+2 -> +11.25°)
    expect(s2.motorStates?.[stp.id]?.stepperStepCount).toBe(2);

    const s3 = setActivePhases(['IN3']); // Full wave step (+4 -> +22.5°)
    expect(s3.motorStates?.[stp.id]?.stepperStepCount).toBe(4);
    expect(s3.motorStates?.[stp.id]?.stepperAngleDeg).toBeCloseTo(22.5, 2);

    // Reverse CCW step: IN3 -> IN2 (-2 -> +11.25°, direction -1!)
    const sRev = setActivePhases(['IN2']);
    expect(sRev.motorStates?.[stp.id]?.direction).toBe(-1);
    expect(sRev.motorStates?.[stp.id]?.stepperStepCount).toBe(2);
    expect(sRev.motorStates?.[stp.id]?.stepperAngleDeg).toBeCloseTo(11.25, 2);
  });
});

describe('Phase 51 — Upgraded GLBs, 2D Schematic Symbols, Commercial PCBs (0 DRC) & PBR Quality', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;

  it('verifies all 4 motors + 11 upgraded discrete/IC GLBs exist, stay <= 220KB, and obey manifest grounding & shaft contracts', () => {
    const motorIds = [
      { id: 'motor_dc_fa130', pins: 2, axis: 'Z' },
      { id: 'motor_dc_tt_gearbox', pins: 2, axis: 'Z' },
      { id: 'motor_stepper_28byj48', pins: 5, axis: 'Y' },
      { id: 'motor_bldc_fan_12v', pins: 2, axis: 'Z' },
    ];
    for (const m of motorIds) {
      const entry = manifest.assets[m.id];
      expect(entry, `Manifest entry ${m.id} missing`).toBeDefined();
      const absPath = path.join(MODELS_DIR, entry.filename);
      expect(fs.existsSync(absPath)).toBe(true);
      const sizeKb = fs.statSync(absPath).size / 1024;
      expect(sizeKb).toBeGreaterThan(20);
      expect(sizeKb).toBeLessThan(220);
      expect(entry.bodyNodeNames).toContain('Motor_Shaft');
      expect(entry.pins).toHaveLength(m.pins);
      expect(Math.abs(entry.boundingBox.min[1])).toBeLessThan(0.0002);
      expect((entry.interactiveParts as { rotationAxis?: string } | undefined)?.rotationAxis).toBe(m.axis);
    }

    const upgradedSmallIds = [
      'ic_dip8',
      'ic_dip14',
      'ic_dip16',
      'bjt_to92',
      'reg_lm7805',
      'cap_electrolytic',
      'cap_film_box',
      'transformer_ei',
      'resistor_cement_5w',
      'resistor_fusible_1w',
      'resistor_shunt_kelvin',
    ];
    for (const id of upgradedSmallIds) {
      const entry = manifest.assets[id];
      expect(entry, `Missing upgraded manifest entry ${id}`).toBeDefined();
      const absPath = path.join(MODELS_DIR, entry.filename);
      expect(fs.existsSync(absPath)).toBe(true);
      const sizeKb = fs.statSync(absPath).size / 1024;
      expect(sizeKb).toBeLessThan(220);
    }
  });

  it('maps all 4 motors cleanly into 2D Schematic and 100%-routed 0-DRC Commercial PCBs', () => {
    const motorSpecs = [
      { catalogId: 'motor-dc-fa130', symbolKind: 'motor-dc', pinCount: 2 },
      { catalogId: 'motor-dc-tt-gearbox', symbolKind: 'motor-gearbox', pinCount: 2 },
      { catalogId: 'motor-stepper-28byj48', symbolKind: 'motor-stepper', pinCount: 5 },
      { catalogId: 'motor-bldc-fan-12v', symbolKind: 'motor-bldc-fan', pinCount: 2 },
    ] as const;

    for (const spec of motorSpecs) {
      const dev = getCatalogDevice(spec.catalogId);
      expect(dev).toBeDefined();
      expect(resolveSchematicSymbolKind(spec.catalogId)).toBe(spec.symbolKind);
      const symDef = getSchematicSymbolDef(spec.catalogId);
      expect(symDef.pins).toHaveLength(spec.pinCount);

      // Build live workbench -> 2D Schematic -> 100%-routed 0-DRC PCB
      const st = useStudioStore.getState();
      st.newProject();
      const bb = st.addBenchModule('bb-830')!;
      st.addInstrument('inst-matrix-psu');
      const mot = st.placeBenchComponent(spec.catalogId, 0.14, 0.06, 0)!;
      st.setPsuVoltage(1, 5.0);
      if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
      if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
      st.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+2' });
      st.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-2' });

      if (spec.catalogId === 'motor-stepper-28byj48') {
        st.addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:COM` }, end: { boardId: bb.id, holeId: 'T+4' }, style: 'arched', color: 'red', waypoints: [] });
        st.addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:IN1` }, end: { boardId: bb.id, holeId: 'B-4' }, style: 'arched', color: 'blue', waypoints: [] });
      } else {
        st.addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:+` }, end: { boardId: bb.id, holeId: 'T+4' }, style: 'arched', color: 'red', waypoints: [] });
        st.addWire({ start: { boardId: '__comp__', holeId: `${mot.id}:-` }, end: { boardId: bb.id, holeId: 'B-4' }, style: 'arched', color: 'black', waypoints: [] });
      }

      const snap = useStudioStore.getState();
      const netlist = compileNetlist({
        modules: snap.modules,
        components: snap.components,
        wires: snap.wires,
        instruments: snap.instruments,
        rigol: snap.rigol,
      });

      const sch = extractSchematicFromWorkbench({
        components: snap.components,
        instruments: snap.instruments,
        psu: snap.psu,
        acSource: snap.acSource,
        rigol: snap.rigol,
        multimeter: snap.multimeter,
        netlist,
      });
      expect(
        sch.nodes.some(
          (s) => s.catalogId === spec.catalogId && resolveSchematicSymbolKind(s.catalogId) === spec.symbolKind
        )
      ).toBe(true);

      const pcb = buildPcbFromWorkbench({
        components: snap.components,
        netlist,
        psu: snap.psu,
        acSource: snap.acSource,
      });
      expect(pcb.footprints.some((f) => f.catalogId === spec.catalogId)).toBe(true);
      const drcErrors = pcb.drcViolations.filter((v) => v.severity === 'error');
      expect(drcErrors).toHaveLength(0);
      expect(pcb.routedNetCount).toBe(pcb.totalRoutableNets);
    }
  });

  it('calibrates Phase 51 matte cement ceramic, copper motor lugs, glossy TT ABS, and 8x discrete-GPU PBR data-map anisotropy', () => {
    const group = new THREE.Group();
    const nrmTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    nrmTex.anisotropy = 1;
    const cement = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.008, 0.008),
      new THREE.MeshStandardMaterial({ name: 'Mat_Cement_Ceramic', color: 0xeeece6 })
    );
    const copperLug = new THREE.Mesh(
      new THREE.BoxGeometry(0.002, 0.002, 0.001),
      new THREE.MeshStandardMaterial({ name: 'Mat_Motor_Copper_Lug', color: 0xd98f3d, normalMap: nrmTex })
    );
    const ttYellow = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.02, 0.018),
      new THREE.MeshStandardMaterial({ name: 'Mat_TT_Yellow_ABS', color: 0xf5c012 })
    );
    group.add(cement, copperLug, ttYellow);

    calibrateGlbMaterials(group, { maxAnisotropy: 16, crispReflections: true });
    expect((cement.material as THREE.MeshStandardMaterial).roughness).toBeCloseTo(0.78, 2);
    expect(cement.material).not.toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect((copperLug.material as THREE.MeshStandardMaterial).metalness).toBeCloseTo(0.96, 2);
    expect((copperLug.material as THREE.MeshStandardMaterial).normalMap?.anisotropy).toBe(8);
    expect(ttYellow.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect((ttYellow.material as THREE.MeshPhysicalMaterial).clearcoat).toBeCloseTo(0.42, 2);
  });
});
