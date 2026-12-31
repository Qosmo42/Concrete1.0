import { describe, it, expect, beforeEach } from 'vitest';
import {
  SCHEMATIC_GRID,
  SCHEMATIC_PALETTE_ITEMS,
  SCHEMATIC_WIRE_PALETTE,
  VIRTUAL_SCHEMATIC_IDS,
  boxesOverlap3D,
  buildWorkbenchFromSchematic,
  checkComponentFootprintOverlap,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  compileSchematicTopology,
  computeBoardComponentWorldBox,
  computeOrthogonalWaypoints,
  detectGraetzBridgeGroup,
  getCatalogDevice,
  getModuleHoles,
  getSchematicNodeBounds,
  getSchematicPinWorldPos,
  getSchematicSymbolDef,
  getWirePolyline,
  isVirtualSchematicCatalogId,
  makeSchematicPinKey,
  measureSchematicNodesDmm,
  resolveSchematicSymbolKind,
} from '../src/core';
import { allocateBenchInstrumentPose } from '../src/store/helpers/benchHelpers';
import { useStudioStore } from '../src/store/useStudioStore';

function boxesOverlap(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

describe('Phase 9 Lab #28 Zero-Collision Fix & Bidirectional 2D Schematic CAD Studio (3D <-> 2D)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('fixes Lab #28 with zero breadboard collisions, valid 1..50 rail holes, wired TRIG+ECHO, and live 18.0 cm ALARM! OLED', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-28-esp32-ultrasonic-alarm')).toBe(true);
    const evalRes = useStudioStore.getState().evaluateActiveLab();
    expect(evalRes?.passed).toBe(true);

    const s = useStudioStore.getState();
    expect(s.netlist.shortCircuits).toEqual([]);

    // 1. Verify EVERY breadboard hole referenced by wires & components exists on bb-830 (no invalid T-51!)
    const bb = s.modules[0];
    const validHoles = new Set(getModuleHoles(bb.kind).map((h) => h.holeId));
    for (const w of s.wires) {
      if (w.start.boardId === bb.id) {
        expect(validHoles.has(w.start.holeId), `Invalid wire start hole ${w.start.holeId}`).toBe(true);
      }
      if (w.end.boardId === bb.id) {
        expect(validHoles.has(w.end.holeId), `Invalid wire end hole ${w.end.holeId}`).toBe(true);
      }
    }

    // 2. Verify physical X-column separation (ZERO collisions between ESP32, R1/D1, HC-SR04 18-col body, BZ1, OLED1!)
    const esp = s.components.find((c) => c.catalogId === 'esp32-devkit-v1')!;
    const r1 = s.components.find((c) => c.catalogId === 'res-220')!;
    const d1 = s.components.find((c) => c.catalogId === 'led-yellow')!;
    const sonar = s.components.find((c) => c.catalogId === 'sensor-hcsr04')!;
    const bz = s.components.find((c) => c.catalogId === 'actuator-buzzer-5v')!;
    const oled = s.components.find((c) => c.catalogId === 'oled-096-i2c')!;

    const colOf = (holeId: string) => Number(holeId.replace(/^[A-Z]+/, ''));
    const espCols = esp.pins.map((p) => colOf(p.holeId));
    const r1Cols = r1.pins.map((p) => colOf(p.holeId));
    const d1Cols = d1.pins.map((p) => colOf(p.holeId));
    const sonarCenter = colOf(sonar.pins.find((p) => p.pinId === 'TRIG')!.holeId);
    const bzCols = bz.pins.map((p) => colOf(p.holeId));
    const oledCols = oled.pins.map((p) => colOf(p.holeId));

    // ESP32 far left (2..16), R1/D1 (19..26), HC-SR04 body (27..45), BZ1 (47..49), OLED1 (55..58)
    expect(Math.max(...espCols)).toBeLessThan(Math.min(...r1Cols));
    expect(Math.max(...d1Cols)).toBeLessThan(sonarCenter - 9); // strictly left of HC-SR04 45mm housing!
    expect(Math.min(...bzCols)).toBeGreaterThan(sonarCenter + 9); // strictly right of HC-SR04 45mm housing!
    expect(Math.max(...bzCols)).toBeLessThan(Math.min(...oledCols) - 2); // strictly clear of OLED glass!

    // 3. Verify BOTH TRIG & ECHO are wired to ESP32 (D18 & D5) and OLED shows live raycasted cm / ALARM! (NOT NO SENSOR!)
    const oledTel = s.simResult.iotTelemetry?.[oled.id];
    expect(oledTel?.powered).toBe(true);
    expect(oledTel?.oledData?.primaryText).toMatch(/^\d+\.\d cm$/);
    expect(oledTel?.oledData?.statusBadge).toBe('ALARM!');
    expect(oledTel?.oledData?.primaryText).not.toContain('NO SENSOR');
    expect(s.simResult.iotTelemetry?.[bz.id]?.buzzerActive).toBe(true);
    expect(s.simResult.components[d1.id]?.ledBrightness ?? 0).toBeGreaterThan(0.25);
  });

  it('extracts crisp, zero-overlap 20px-grid 2D schematics from 3D Labs #01, #02, #03, #06, #21, #25 & #28', () => {
    const labIds = [
      'lab-01-ohms-law',
      'lab-02-led-driver',
      'lab-03-voltage-divider',
      'lab-06-rc-lowpass',
      'lab-21-arduino-blink',
      'lab-25-hcsr04-radar-lcd',
      'lab-28-esp32-ultrasonic-alarm',
    ];

    for (const labId of labIds) {
      expect(useStudioStore.getState().autoBuildLab(labId)).toBe(true);
      useStudioStore.getState().enterSchematicMode();
      // Phase 17: Entering 2D from 3D extracts without auto-simulating; explicitly run simulation
      expect(useStudioStore.getState().schematicSimRun).toBe(false);
      expect(useStudioStore.getState().schematicSimStale).toBe(true);
      useStudioStore.getState().runSchematicSimulation();

      const s = useStudioStore.getState();
      expect(s.appMode).toBe('schematic');
      expect(s.schematicDoc.nodes.length, `${labId} extracted 0 nodes`).toBeGreaterThanOrEqual(2);
      expect(s.schematicDoc.wires.length, `${labId} extracted 0 wires`).toBeGreaterThanOrEqual(2);
      expect(s.schematicSimRun).toBe(true);
      expect(s.schematicSimStale).toBe(false);
      expect(s.schematicSim?.converged).toBe(true);

      // Verify every node & pin aligns cleanly to 20px grid and NO two main symbol boxes overlap
      const mainNodes = s.schematicDoc.nodes.filter((n) => n.sourceKind !== 'gnd');
      for (const n of mainNodes) {
        expect(n.x % SCHEMATIC_GRID).toBe(0);
        expect(n.y % SCHEMATIC_GRID).toBe(0);
        const def = getSchematicSymbolDef(n.catalogId);
        for (const p of def.pins) {
          const wp = getSchematicPinWorldPos(n, p.pinId);
          expect(wp).not.toBeNull();
          expect(wp!.x % SCHEMATIC_GRID).toBe(0);
          expect(wp!.y % SCHEMATIC_GRID).toBe(0);
        }
      }
      for (let i = 0; i < mainNodes.length; i++) {
        const bi = getSchematicNodeBounds(mainNodes[i]);
        for (let j = i + 1; j < mainNodes.length; j++) {
          const bj = getSchematicNodeBounds(mainNodes[j]);
          expect(
            boxesOverlap(bi, bj),
            `Overlap in ${labId} between ${mainNodes[i].designator} and ${mainNodes[j].designator}`
          ).toBe(false);
        }
      }

      // Specific physics checks on extracted schematics
      if (labId === 'lab-03-voltage-divider') {
        const psuNode = s.schematicDoc.nodes.find((n) => n.sourceKind === 'dc-psu')!;
        const r2Node = s.schematicDoc.nodes.find((n) => n.designator === 'R2')!;
        expect(s.schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(psuNode.id, '+')]).toBeCloseTo(10, 0);
        const vMid = s.schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(r2Node.id, '1')] ?? 0;
        expect(vMid).toBeGreaterThan(4.4);
        expect(vMid).toBeLessThan(5.6);
      }
      if (labId === 'lab-02-led-driver') {
        const ledNode = s.schematicDoc.nodes.find((n) => n.catalogId === 'led-red')!;
        expect(s.schematicSim?.ledBrightnessByNode[ledNode.id] ?? 0).toBeGreaterThan(0.2);
      }
      if (labId === 'lab-28-esp32-ultrasonic-alarm') {
        const catalogIds = new Set(s.schematicDoc.nodes.map((n) => n.catalogId));
        expect(catalogIds.has('esp32-devkit-v1')).toBe(true);
        expect(catalogIds.has('sensor-hcsr04')).toBe(true);
        expect(catalogIds.has('actuator-buzzer-5v')).toBe(true);
        expect(catalogIds.has('oled-096-i2c')).toBe(true);
        expect(catalogIds.has('led-yellow')).toBe(true);
      }
    }
  });

  it('captures a custom 2D LED circuit (DC PSU 5V -> 330Ω -> LED-RED -> GND), simulates live in 2D, and auto-builds a glowing 3D Breadboard', () => {
    expect(SCHEMATIC_PALETTE_ITEMS.length).toBeGreaterThanOrEqual(25);

    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();
    expect(useStudioStore.getState().schematicDoc.nodes).toHaveLength(0);

    // Draw: V1 (5V DC) -> R1 (330Ω) -> D1 (LED-RED) -> GND1 (+ RIGOL CH1 probe on LED anode)
    const v1 = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 160,
      y: 220,
      voltageV: 5,
    });
    const r1 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-330',
      x: 340,
      y: 180,
    });
    const led = useStudioStore.getState().addSchematicNode({
      catalogId: 'led-red',
      x: 540,
      y: 180,
    });
    const gnd = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
      x: 340,
      y: 340,
    });
    const probe = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
      x: 540,
      y: 100,
    });

    expect(useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: r1.id, toPinId: '1' })).not.toBeNull();
    expect(useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: led.id, toPinId: '1' })).not.toBeNull();
    expect(useStudioStore.getState().addSchematicWire({ fromNodeId: led.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' })).not.toBeNull();
    expect(useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' })).not.toBeNull();
    expect(useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: probe.id, toPinId: 'PROBE' })).not.toBeNull();

    // 1. Explicit 2D schematic Run Mode lights the Red LED (~9 mA) & shows exact node voltages!
    expect(useStudioStore.getState().schematicSimStale).toBe(true);
    expect(useStudioStore.getState().schematicSim).toBeNull();
    const sim2d = useStudioStore.getState().runSchematicSimulation()!;
    expect(sim2d.converged).toBe(true);
    expect(sim2d.ledBrightnessByNode[led.id] ?? 0).toBeGreaterThan(0.3);
    expect(Math.abs(sim2d.componentCurrentsA[led.id] ?? 0)).toBeGreaterThan(0.006);
    expect(sim2d.nodeVoltagesByPin[makeSchematicPinKey(v1.id, '+')]).toBeCloseTo(5.0, 1);
    const vAnode2d = sim2d.nodeVoltagesByPin[makeSchematicPinKey(led.id, '1')] ?? 0;
    expect(vAnode2d).toBeGreaterThan(1.6);
    expect(vAnode2d).toBeLessThan(2.5);

    // Move, rotate & auto-layout preserve connectivity cleanly
    useStudioStore.getState().moveSchematicNode(r1.id, 360, 180);
    useStudioStore.getState().rotateSchematicNode(led.id, 90);
    useStudioStore.getState().autoLayoutSchematic();
    expect(useStudioStore.getState().schematicDoc.wires).toHaveLength(5);

    // 2. Materialize 2D Schematic -> 3D Breadboard & verify ZERO shorts + live glowing 3D Red LED!
    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const wb = useStudioStore.getState();
    expect(wb.appMode).toBe('workbench');
    expect(wb.modules.some((m) => m.catalogId === 'bb-830')).toBe(true);
    expect(wb.instruments.some((i) => i.catalogId === 'inst-matrix-psu')).toBe(true);
    expect(wb.instruments.some((i) => i.catalogId === 'inst-rigol-ds1054z')).toBe(true);
    expect(wb.psu.outputEnabled).toBe(true);
    expect(wb.psu.ch1V).toBe(5);
    expect(wb.netlist.shortCircuits).toEqual([]);

    const led3d = wb.components.find((c) => c.catalogId === 'led-red')!;
    expect(led3d).toBeDefined();
    expect(wb.simResult.components[led3d.id]?.ledBrightness ?? 0).toBeGreaterThan(0.3);
    expect(Math.abs(wb.simResult.components[led3d.id]?.currentA ?? 0)).toBeGreaterThan(0.006);
  });

  it('builds an accurate 2D -> 3D voltage divider (10 V, 1 kΩ / 1 kΩ -> ~5.0 V midpoint)', () => {
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    const v1 = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 140,
      y: 200,
      voltageV: 10,
    });
    const r1 = useStudioStore.getState().addSchematicNode({ catalogId: 'res-1k', x: 320, y: 160 });
    const r2 = useStudioStore.getState().addSchematicNode({ catalogId: 'res-1k', x: 520, y: 160 });
    const gnd = useStudioStore.getState().addSchematicNode({ catalogId: VIRTUAL_SCHEMATIC_IDS.GND, x: 320, y: 320 });

    // Edit V1 voltage via updateSchematicNodeValue to verify live parsing
    expect(useStudioStore.getState().updateSchematicNodeValue(v1.id, '10V').valid).toBe(true);

    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: r1.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: r2.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r2.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' });

    useStudioStore.getState().runSchematicSimulation();
    const vMid2d = useStudioStore.getState().schematicSim?.nodeVoltagesByPin[makeSchematicPinKey(r2.id, '1')] ?? 0;
    expect(vMid2d).toBeGreaterThan(4.4);
    expect(vMid2d).toBeLessThan(5.6);

    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const wb = useStudioStore.getState();
    expect(wb.netlist.shortCircuits).toEqual([]);
    expect(wb.activeLabId).toBeNull();
    expect(wb.lastLabEval).toBeNull();
    const resistors = wb.components.filter((c) => c.catalogId === 'res-1k');
    expect(resistors).toHaveLength(2);
    for (const r of resistors) {
      const vR = Math.abs(wb.simResult.components[r.id]?.voltageV ?? 0);
      expect(vR).toBeGreaterThan(4.3);
      expect(vR).toBeLessThan(5.7);
    }
  });

  it('clears stale activeLabId on 2D -> 3D build and routes orthogonal wires cleanly outside symbol bodies', () => {
    // 1. Outward exit check for stacked R1.right -> R2.left (must step +20 right, NEVER cut left across R1 body!)
    const stackedWp = computeOrthogonalWaypoints(
      { x: 420, y: 140, side: 'right' },
      { x: 300, y: 260, side: 'left' }
    );
    expect(stackedWp.length).toBeGreaterThanOrEqual(4);
    expect(stackedWp[0][0]).toBeGreaterThan(420); // exits rightward first!
    expect(stackedWp[stackedWp.length - 1][0]).toBeLessThan(300); // enters leftward!

    // 2. Outward exit check for D1.right -> GND.top located to the left below D1
    const gndWp = computeOrthogonalWaypoints(
      { x: 600, y: 180, side: 'right' },
      { x: 340, y: 320, side: 'top' }
    );
    expect(gndWp[0][0]).toBeGreaterThan(600); // exits outward right first!
    expect(gndWp[gndWp.length - 1][1]).toBeLessThan(320); // approaches GND from top!

    // 3. Stale lab state cleared when building a custom 2D schematic after an active Lab!
    expect(useStudioStore.getState().autoBuildLab('lab-19-esp32-ultrasonic-alarm')).toBe(true);
    expect(useStudioStore.getState().evaluateActiveLab()?.passed).toBe(true);
    expect(useStudioStore.getState().activeLabId).toBe('lab-19-esp32-ultrasonic-alarm');

    useStudioStore.getState().enterSchematicMode();
    useStudioStore.getState().clearSchematic();
    const v1 = useStudioStore.getState().addSchematicNode({ catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU, x: 160, y: 200, voltageV: 5 });
    const r1 = useStudioStore.getState().addSchematicNode({ catalogId: 'res-1k', x: 340, y: 200 });
    const gnd = useStudioStore.getState().addSchematicNode({ catalogId: VIRTUAL_SCHEMATIC_IDS.GND, x: 340, y: 320 });
    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: r1.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' });

    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const after = useStudioStore.getState();
    expect(after.activeLabId).toBeNull();
    expect(after.lastLabEval).toBeNull();
    expect(after.labSheetOpen).toBe(false);
  });

  it('uses minimal 40px passive/diode pin spans smaller than transistors, extracts & measures sym-dmm on Lab #03, and round-trips sym-dmm back to 3D ROLLS MU118', () => {
    // 1. Verify minimal 40px 2-pin passive & diode geometry (strictly smaller than BJT/MOSFET transistors)
    for (const cid of ['res-1k', 'cap-cer-100n', 'cap-elec-100u', 'ind-drum-1m', 'diode-1n4007', 'fuse-500ma', 'sw-tactile']) {
      const def = getSchematicSymbolDef(cid);
      expect(def.halfW).toBe(20);
      expect(def.halfH).toBe(12);
      expect(def.pins[0].x).toBe(-20);
      expect(def.pins[1].x).toBe(20);
    }
    const ledDef = getSchematicSymbolDef('led-red');
    expect(ledDef.halfW).toBe(20);
    expect(ledDef.halfH).toBe(14);
    expect(ledDef.pins[0].x).toBe(-20);
    expect(ledDef.pins[1].x).toBe(20);

    // Transistors & MOSFETs must remain clearly larger than diodes and passives
    const diodeDef = getSchematicSymbolDef('diode-1n4007');
    const mosfetDef = getSchematicSymbolDef('mosfet-irf540n');
    const bjtDef = getSchematicSymbolDef('bjt-2n2222');
    expect(mosfetDef.halfW).toBeGreaterThan(diodeDef.halfW);
    expect(mosfetDef.halfH).toBeGreaterThan(diodeDef.halfH);
    expect(bjtDef.halfW).toBeGreaterThan(diodeDef.halfW);
    expect(bjtDef.halfH).toBeGreaterThan(diodeDef.halfH);

    const potDef = getSchematicSymbolDef('pot-10k');
    expect(potDef.pins.map((p) => [p.x, p.y])).toEqual([[-20, 0], [20, 0], [0, -20]]);
    const gndDef = getSchematicSymbolDef(VIRTUAL_SCHEMATIC_IDS.GND);
    expect(gndDef.halfW).toBe(16);
    expect(gndDef.halfH).toBe(18);
    const dmmDef = getSchematicSymbolDef(VIRTUAL_SCHEMATIC_IDS.DMM);
    expect(dmmDef.pins).toHaveLength(2);
    expect(SCHEMATIC_PALETTE_ITEMS.some((i) => i.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM)).toBe(true);

    // 2. Lab #03 has wired ROLLS MU118 across midpoint (C20) & GND -> extracts sym-dmm with ~5.0 V live reading!
    expect(useStudioStore.getState().autoBuildLab('lab-03-voltage-divider')).toBe(true);
    useStudioStore.getState().enterSchematicMode();
    useStudioStore.getState().runSchematicSimulation();
    const s = useStudioStore.getState();

    const dmmNode = s.schematicDoc.nodes.find((n) => n.sourceKind === 'dmm');
    expect(dmmNode).toBeDefined();
    const dmmRead = s.schematicSim?.dmmMeasurements[dmmNode!.id];
    expect(dmmRead).toBeDefined();
    expect(dmmRead!.dcv).toBeGreaterThan(4.4);
    expect(dmmRead!.dcv).toBeLessThan(5.6);

    // 3. Direct on-demand DMM measurement between midpoint net and GND via measureSchematicNodesDmm
    const midNet = s.schematicSim!.nodeNetList.find((n) => Math.abs(n.voltageV - 5.0) < 0.7);
    expect(midNet).toBeDefined();
    const directRead = measureSchematicNodesDmm(s.schematicDoc, midNet!.netId, 'GND', 'semi-ideal');
    expect(directRead.dcv).toBeGreaterThan(4.6);
    expect(directRead.dcv).toBeLessThan(5.4);
    // Unpowered resistance at voltage divider midpoint = R1 || R2 (since R1 connects to PSU +V open? Actually PSU unpowered -> R2 = 1 kΩ!)
    expect(directRead.resistanceOhms).not.toBeNull();
    expect(directRead.resistanceOhms!).toBeGreaterThan(400);
    expect(directRead.resistanceOhms!).toBeLessThan(1200);

    // 4. Round-trip 2D -> 3D materializes ROLLS MU118 wired with live ~5 V readout!
    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const wb = useStudioStore.getState();
    expect(wb.instruments.some((i) => i.catalogId === 'inst-rolls-mu118')).toBe(true);
    expect(wb.multimeter.redTarget).not.toBeNull();
    expect(wb.multimeter.blackTarget).not.toBeNull();
    expect(wb.multimeter.liveReading ?? 0).toBeGreaterThan(4.4);
    expect(wb.multimeter.liveReading ?? 0).toBeLessThan(5.6);
  });

  it('fixes floating-end resistor phantom current/power/voltage, creates automatic mid-wire T-junctions, and builds optimal 3D breadboard from free-form wires', () => {
    // 1. Load Lab #03 (10 V -> R1 1k -> N1 -> R2 1k -> GND) in 2D schematic
    expect(useStudioStore.getState().autoBuildLab('lab-03-voltage-divider')).toBe(true);
    useStudioStore.getState().enterSchematicMode();

    const s0 = useStudioStore.getState();
    const r1Node = s0.schematicDoc.nodes.find((n) => n.designator === 'R1')!;
    const r2Node = s0.schematicDoc.nodes.find((n) => n.designator === 'R2')!;
    const gndNode = s0.schematicDoc.nodes.find((n) => n.sourceKind === 'gnd')!;
    expect(r1Node).toBeDefined();
    expect(r2Node).toBeDefined();

    // Find the wire connecting R1 pin 2 to R2 pin 1 (midpoint node N1)
    const nodeMap = new Map(s0.schematicDoc.nodes.map((n) => [n.id, n]));
    const midWire = s0.schematicDoc.wires.find(
      (w) =>
        (w.fromNodeId === r1Node.id && w.toNodeId === r2Node.id) ||
        (w.fromNodeId === r2Node.id && w.toNodeId === r1Node.id)
    )!;
    expect(midWire).toBeDefined();
    const midPts = getWirePolyline(midWire, nodeMap);
    expect(midPts.length).toBeGreaterThanOrEqual(2);
    // Pick an interior point right on segment 1 of midWire (midway between two vertices!)
    const segIdx = midPts.length >= 3 ? 1 : 0;
    const tapX = Math.round((midPts[segIdx][0] + midPts[segIdx + 1][0]) / 2);
    const tapY = Math.round((midPts[segIdx][1] + midPts[segIdx + 1][1]) / 2);

    // 2. Add R3 (1 kΩ) in open space below/right of DMM1 with ONLY its left lead wired via a FREE-FORM T-tap wire from midWire -> R3:1!
    const r3 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-1k',
      x: 760,
      y: 340,
    });
    const r3Left = getSchematicPinWorldPos(r3, '1')!;
    const r3Right = getSchematicPinWorldPos(r3, '2')!;
    const stubWire = useStudioStore.getState().addSchematicWire({
      points: [
        [tapX, tapY],
        [tapX, 340],
        [r3Left.x, r3Left.y],
      ],
      toNodeId: r3.id,
      toPinId: '1',
    })!;
    expect(stubWire).not.toBeNull();

    const simFloat = useStudioStore.getState().runSchematicSimulation()!;

    // Verify automatic T-junction dot was generated right at (tapX, tapY)!
    expect(
      simFloat.junctionPoints.some((jp) => Math.hypot(jp.x - tapX, jp.y - tapY) <= 6)
    ).toBe(true);

    // CRITICAL USER REPRO ASSERTIONS:
    // Floating R3 MUST have 0 A current, 0 W power, 0 A on the stub wire, and NO phantom voltage on its open pin!
    expect(simFloat.componentCurrentsA[r3.id]).toBe(0);
    expect(simFloat.componentPowerW[r3.id]).toBe(0);
    expect(simFloat.wireCurrentsA[stubWire.id]).toBe(0);
    expect(simFloat.floatingPinKeys[makeSchematicPinKey(r3.id, '2')]).toBe(true);
    expect(simFloat.nodeVoltagesByPin[makeSchematicPinKey(r3.id, '2')]).toBeUndefined();
    // Meanwhile the active R1->R2 branch wire STILL shows ~4.9 mA!
    expect(Math.abs(simFloat.wireCurrentsA[midWire.id])).toBeGreaterThan(0.004);

    // 3. Now complete the circuit by drawing a purely free-form geometric wire (no fromNodeId/toNodeId!)
    //    from R3's right pin to a GND symbol!
    const gndPos = getSchematicPinWorldPos(gndNode, 'GND')!;
    const closeWire = useStudioStore.getState().addSchematicWire({
      points: [
        [r3Right.x, r3Right.y],
        [r3Right.x, gndPos.y],
        [gndPos.x, gndPos.y],
      ],
    })!;
    expect(closeWire).not.toBeNull();

    const simClosed = useStudioStore.getState().runSchematicSimulation()!;
    // Now R2 || R3 = 500 Ω -> V(N1) ≈ 3.33 V, I(R3) ≈ 3.33 mA!
    expect(simClosed.floatingPinKeys[makeSchematicPinKey(r3.id, '2')]).toBe(false);
    expect(Math.abs(simClosed.componentCurrentsA[r3.id])).toBeGreaterThan(0.0028);
    expect(Math.abs(simClosed.componentCurrentsA[r3.id])).toBeLessThan(0.004);
    expect(Math.abs(simClosed.wireCurrentsA[stubWire.id])).toBeGreaterThan(0.0028);

    // 4. Materialize this free-form T-junction 2D schematic -> optimal 3D Breadboard!
    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const wb = useStudioStore.getState();
    expect(wb.netlist.shortCircuits).toEqual([]);
    const res3d = wb.components.filter((c) => c.catalogId === 'res-1k');
    expect(res3d).toHaveLength(3);
    // Verify all 3 resistors carry real live current in 3D MNA (R1 ~6.67 mA, R2 & R3 ~3.33 mA)
    for (const rc of res3d) {
      expect(Math.abs(wb.simResult.components[rc.id]?.currentA ?? 0)).toBeGreaterThan(0.0025);
    }
  });

  it('ignores non-touching orthogonal wire crossings and supports 30-step 2D schematic Undo/Redo', () => {
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    // Two orthogonal wires crossing cleanly in the middle (no endpoint touching the other) -> NO short, NO junction dot!
    const wHoriz = useStudioStore.getState().addSchematicWire({
      points: [[100, 200], [300, 200]],
    })!;
    const wVert = useStudioStore.getState().addSchematicWire({
      points: [[200, 100], [200, 300]],
    })!;
    const topo = compileSchematicTopology(useStudioStore.getState().schematicDoc);
    expect(topo.wireToSchematicNet[wHoriz.id]).not.toBe(topo.wireToSchematicNet[wVert.id]);
    expect(topo.junctionPoints).toHaveLength(0);

    // Undo / Redo lifecycle
    expect(useStudioStore.getState().canSchematicUndo).toBe(true);
    expect(useStudioStore.getState().schematicDoc.wires).toHaveLength(2);
    expect(useStudioStore.getState().schematicUndo()).toBe(true);
    expect(useStudioStore.getState().schematicDoc.wires).toHaveLength(1);
    expect(useStudioStore.getState().canSchematicRedo).toBe(true);
    expect(useStudioStore.getState().schematicRedo()).toBe(true);
    expect(useStudioStore.getState().schematicDoc.wires).toHaveLength(2);
  });

  it('Phase 13: auto-syncs 2D -> 3D on exitSchematicMode(), materializes RIGOL in dedicated bay with fresh strip probe holes & smart vScale, and preserves single dual-channel probe on round-trip', () => {
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    // Build 10 V -> R1 (1k) -> N1 -> R2 (1k) -> GND + dual-channel sym-rigol-probe (CH1=N1, CH2=+V)
    const v1 = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 120,
      y: 200,
      voltageV: 10,
      value: '10 V',
      numericValue: 10,
    });
    const r1 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-1k',
      x: 280,
      y: 160,
    });
    const r2 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-1k',
      x: 440,
      y: 160,
    });
    const gnd = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
      x: 120,
      y: 320,
    });
    const osc = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
      x: 440,
      y: 300,
    });

    const addWire = useStudioStore.getState().addSchematicWire;
    expect(addWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: r1.id, toPinId: '1' })).not.toBeNull();
    expect(addWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: r2.id, toPinId: '1' })).not.toBeNull();
    expect(addWire({ fromNodeId: r2.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' })).not.toBeNull();
    expect(addWire({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' })).not.toBeNull();
    // Wire CH1 (PROBE) -> R1-R2 midpoint, CH2 -> +V rail
    expect(addWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: osc.id, toPinId: 'PROBE' })).not.toBeNull();
    expect(addWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: osc.id, toPinId: 'CH2' })).not.toBeNull();

    expect(useStudioStore.getState().schematicDirtyFrom3D).toBe(true);

    // Switch back to 3D Workbench WITHOUT manually clicking Sync -> must auto-sync!
    useStudioStore.getState().exitSchematicMode();

    const wb = useStudioStore.getState();
    expect(wb.appMode).toBe('workbench');
    expect(wb.schematicDirtyFrom3D).toBe(false);
    expect(wb.netlist.shortCircuits).toEqual([]);

    const rigolInst = wb.instruments.find((i) => i.catalogId === 'inst-rigol-ds1054z');
    const psuInst = wb.instruments.find((i) => i.catalogId === 'inst-matrix-psu');
    expect(rigolInst).toBeDefined();
    expect(psuInst).toBeDefined();
    // Dedicated primary bays: RIGOL at (0, -0.20), PSU at (-0.36, -0.19)
    expect(rigolInst!.x).toBeCloseTo(0, 3);
    expect(rigolInst!.z).toBeCloseTo(-0.2, 3);
    expect(psuInst!.x).toBeCloseTo(-0.36, 3);
    expect(psuInst!.z).toBeCloseTo(-0.19, 3);

    // Smart initial vScale for 10 V source -> 2 V/div
    expect(wb.rigol.channels[1].enabled).toBe(true);
    expect(wb.rigol.channels[2].enabled).toBe(true);
    expect(wb.rigol.channels[3].enabled).toBe(false);
    expect(wb.rigol.channels[1].vScale).toBe(2);
    expect(wb.rigol.channels[2].vScale).toBe(2);

    const ch1Target = wb.rigol.channels[1].probeTarget;
    const ch2Target = wb.rigol.channels[2].probeTarget;
    expect(ch1Target?.kind).toBe('hole');
    expect(ch2Target?.kind).toBe('hole');

    // CH1 probe hole must be a fresh access hole (not identical to any component pin or jumper wire hole!)
    if (ch1Target?.kind === 'hole') {
      const occupiedByPartsOrWires = new Set<string>();
      for (const c of wb.components) {
        for (const p of c.pins) occupiedByPartsOrWires.add(`${p.boardId}:${p.holeId}`);
      }
      for (const w of wb.wires) {
        occupiedByPartsOrWires.add(`${w.start.boardId}:${w.start.holeId}`);
        occupiedByPartsOrWires.add(`${w.end.boardId}:${w.end.holeId}`);
      }
      expect(occupiedByPartsOrWires.has(`${ch1Target.boardId}:${ch1Target.holeId}`)).toBe(false);
    }

    // Verify CH1 & CH2 probe holes map cleanly into the 3D netlist and read ~5 V (CH1) & ~10 V (CH2) in live 3D MNA!
    if (ch1Target?.kind === 'hole' && ch2Target?.kind === 'hole') {
      const ch1NetId = wb.netlist.holeToNet[`${ch1Target.boardId}:${ch1Target.holeId}`];
      const ch2NetId = wb.netlist.holeToNet[`${ch2Target.boardId}:${ch2Target.holeId}`];
      expect(ch1NetId).toBeDefined();
      expect(ch2NetId).toBeDefined();
      expect(wb.simResult.nodeVoltagesV[ch1NetId]).toBeGreaterThan(4.5);
      expect(wb.simResult.nodeVoltagesV[ch1NetId]).toBeLessThan(5.5);
      expect(wb.simResult.nodeVoltagesV[ch2NetId]).toBeGreaterThan(9.5);
      expect(wb.simResult.nodeVoltagesV[ch2NetId]).toBeLessThan(10.5);
    }

    // Modify PSU voltage in 3D -> must invalidate 2D dirty flag so re-entering 2D syncs 12 V back!
    useStudioStore.getState().setPsuVoltage(1, 12);
    expect(useStudioStore.getState().schematicDirtyFrom3D).toBe(false);

    // Round-trip 3D -> 2D: must preserve SINGLE dual-channel sym-rigol-probe (CH1 + CH2 wired, 0 duplication!)
    useStudioStore.getState().enterSchematicMode();
    const docRoundTrip = useStudioStore.getState().schematicDoc;
    const rigolNodes = docRoundTrip.nodes.filter((n) => n.catalogId === VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE);
    expect(rigolNodes).toHaveLength(1);
    const topoRt = compileSchematicTopology(docRoundTrip);
    expect(topoRt.pinDegreeByKey[makeSchematicPinKey(rigolNodes[0].id, 'PROBE')]).toBeGreaterThan(0);
    expect(topoRt.pinDegreeByKey[makeSchematicPinKey(rigolNodes[0].id, 'CH2')]).toBeGreaterThan(0);

    // Verify 3D PSU edit (12 V) synced cleanly back into 2D!
    const psuNodeRt = docRoundTrip.nodes.find((n) => n.catalogId === VIRTUAL_SCHEMATIC_IDS.DC_PSU);
    expect(psuNodeRt?.voltageV).toBeCloseTo(12, 2);
  });

  it('Phase 13: materializes unwired sym-rigol-probe & sym-dmm (0 wires, 0 components) into 3D and extracts them back to 2D losslessly', () => {
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    // Place ONLY unwired RIGOL + unwired DMM in 2D
    useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
      x: 240,
      y: 200,
    });
    useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DMM,
      x: 420,
      y: 200,
    });

    // Switch back to 3D -> both instruments must materialize in dedicated bays with null leads
    useStudioStore.getState().exitSchematicMode();
    const wb = useStudioStore.getState();
    expect(wb.components).toHaveLength(0);
    expect(wb.instruments.some((i) => i.catalogId === 'inst-rigol-ds1054z')).toBe(true);
    expect(wb.instruments.some((i) => i.catalogId === 'inst-rolls-mu118')).toBe(true);
    expect(wb.rigol.channels[1].probeTarget).toBeNull();
    expect(wb.multimeter.redTarget).toBeNull();
    expect(wb.multimeter.blackTarget).toBeNull();

    // Switch back to 2D (even with 0 components on bench!) -> BOTH symbols must extract cleanly!
    useStudioStore.getState().enterSchematicMode();
    const doc = useStudioStore.getState().schematicDoc;
    expect(doc.nodes.filter((n) => n.catalogId === VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE)).toHaveLength(1);
    expect(doc.nodes.filter((n) => n.catalogId === VIRTUAL_SCHEMATIC_IDS.DMM)).toHaveLength(1);
  });

  it('Phase 13: allocateBenchInstrumentPose assigns dedicated collision-free primary & fallback bays', () => {
    const bbModules = [
      { id: 'bb1', kind: 'bb-830' as const, catalogId: 'bb-830' as const, label: 'BB1', x: 0, y: 0, z: 0, rotationY: 0 },
    ];
    const placed: Array<{
      id: string;
      catalogId: string;
      label: string;
      x: number;
      y: number;
      z: number;
      rotationY: number;
    }> = [];

    const psuPose = allocateBenchInstrumentPose('inst-matrix-psu', placed, bbModules);
    expect(psuPose.x).toBeCloseTo(-0.36, 3);
    expect(psuPose.z).toBeCloseTo(-0.19, 3);
    placed.push({ id: 'i1', catalogId: 'inst-matrix-psu', label: 'PSU1', y: 0, ...psuPose });

    const rigolPose = allocateBenchInstrumentPose('inst-rigol-ds1054z', placed, bbModules);
    expect(rigolPose.x).toBeCloseTo(0, 3);
    expect(rigolPose.z).toBeCloseTo(-0.2, 3);
    placed.push({ id: 'i2', catalogId: 'inst-rigol-ds1054z', label: 'OSC1', y: 0, ...rigolPose });

    const acPose = allocateBenchInstrumentPose('inst-aps-500x', placed, bbModules);
    expect(acPose.x).toBeCloseTo(0.35, 3);
    expect(acPose.z).toBeCloseTo(-0.19, 3);
    placed.push({ id: 'i3', catalogId: 'inst-aps-500x', label: 'AC1', y: 0, ...acPose });

    const dmmPose = allocateBenchInstrumentPose('inst-rolls-mu118', placed, bbModules);
    expect(dmmPose.x).toBeCloseTo(0.36, 3);
    expect(dmmPose.z).toBeCloseTo(0.14, 3);
    placed.push({ id: 'i4', catalogId: 'inst-rolls-mu118', label: 'DMM1', y: 0, ...dmmPose });

    // Placing a 2nd RIGOL when primary bay (0, -0.20) is occupied MUST choose a collision-free fallback bay!
    // RIGOL chassis is 0.140m deep (minZ -0.122, maxZ +0.018), so fallback bay (0, -0.36) has 20mm physical clearance.
    const rigol2Pose = allocateBenchInstrumentPose('inst-rigol-ds1054z', placed, bbModules);
    expect(rigol2Pose.z).toBeCloseTo(-0.36, 3);
    expect(rigol2Pose.z + 0.018).toBeLessThan(rigolPose.z - 0.122);
    // Must not collide with PSU (-0.36, -0.19), AC (0.35, -0.19), DMM (0.36, 0.14), or BB1 (0, 0)
    expect(Math.hypot(rigol2Pose.x - psuPose.x, rigol2Pose.z - psuPose.z)).toBeGreaterThan(0.22);
    expect(Math.hypot(rigol2Pose.x - acPose.x, rigol2Pose.z - acPose.z)).toBeGreaterThan(0.22);
    expect(Math.hypot(rigol2Pose.x - 0, rigol2Pose.z - 0)).toBeGreaterThan(0.2);
  });

  it('Phase 17: lays out 4-diode Graetz bridges in textbook 2x2 rectangle, routes obstacle-free wires with 12-color palette & pin traceability, and enforces Explicit 2D Run Mode', { timeout: 30_000 }, () => {
    expect(SCHEMATIC_WIRE_PALETTE).toHaveLength(12);
    expect(new Set(SCHEMATIC_WIRE_PALETTE).size).toBe(12);

    // 1. Clean default 2D canvas toggles (NO automatic V/I/W clutter)
    const init = useStudioStore.getState();
    expect(init.schematicShowV).toBe(false);
    expect(init.schematicShowI).toBe(false);
    expect(init.schematicShowW).toBe(false);
    expect(init.schematicSimRun).toBe(false);

    // 2. Textbook 4-diode Graetz Bridge layout on BOTH Lab #08 and Lab #30!
    for (const bridgeLabId of ['lab-08-bridge-rectifier', 'lab-30-digital-clock-hhmmss']) {
      expect(useStudioStore.getState().autoBuildLab(bridgeLabId)).toBe(true);
      useStudioStore.getState().enterSchematicMode();
      const doc = useStudioStore.getState().schematicDoc;
      const bridge = detectGraetzBridgeGroup(doc.nodes, doc.wires);
      expect(bridge, `${bridgeLabId} bridge not detected`).not.toBeNull();

      const { upper1, upper2, lower1, lower2 } = bridge!;
      // Classic 2x2 rectangular bridge: upper1/lower1 on left column, upper2/lower2 on right column, pointing up (270 deg)
      expect(upper1.x).toBe(lower1.x);
      expect(upper2.x).toBe(lower2.x);
      expect(upper2.x).toBeGreaterThan(upper1.x);
      expect(upper1.y).toBe(upper2.y);
      expect(lower1.y).toBe(lower2.y);
      expect(lower1.y).toBeGreaterThan(upper1.y);
      expect(upper1.rotationDeg).toBe(270);
      expect(upper2.rotationDeg).toBe(270);
      expect(lower1.rotationDeg).toBe(270);
      expect(lower2.rotationDeg).toBe(270);
    }

    // 3. Obstacle-free routing (ZERO segments crossing ANY component bounding box) + wire traceability metadata
    const segHitsRect = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      b: { minX: number; maxX: number; minY: number; maxY: number }
    ): boolean => {
      if (Math.abs(y0 - y1) < 0.5) {
        if (y0 <= b.minY || y0 >= b.maxY) return false;
        return Math.max(x0, x1) > b.minX && Math.min(x0, x1) < b.maxX;
      }
      if (Math.abs(x0 - x1) < 0.5) {
        if (x0 <= b.minX || x0 >= b.maxX) return false;
        return Math.max(y0, y1) > b.minY && Math.min(y0, y1) < b.maxY;
      }
      return false;
    };

    const auditLabs = [
      'lab-01-ohms-law',
      'lab-04-rc-lowpass',
      'lab-08-bridge-rectifier',
      'lab-14-esp32-weather-oled',
      'lab-16-hcsr04-radar-lcd',
      'lab-18-rfid-door-lock',
      'lab-30-digital-clock-hhmmss',
    ];
    for (const labId of auditLabs) {
      expect(useStudioStore.getState().autoBuildLab(labId)).toBe(true);
      useStudioStore.getState().syncSchematicFromWorkbench();
      const doc = useStudioStore.getState().schematicDoc;
      const boxes = doc.nodes.map((n) => ({ n, b: getSchematicNodeBounds(n) }));

      for (const w of doc.wires) {
        expect(w.fromLabel, `${labId} wire ${w.id} missing fromLabel`).toBeTruthy();
        expect(w.toLabel, `${labId} wire ${w.id} missing toLabel`).toBeTruthy();
        expect(w.netName, `${labId} wire ${w.id} missing netName`).toBeTruthy();
        const pts = w.points ?? [];
        expect(pts.length).toBeGreaterThanOrEqual(2);
        for (let i = 0; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          for (const { n, b } of boxes) {
            const isEnd = n.id === w.fromNodeId || n.id === w.toNodeId;
            const checkBox = isEnd
              ? { minX: b.minX + 1, maxX: b.maxX - 1, minY: b.minY + 1, maxY: b.maxY - 1 }
              : b;
            expect(
              segHitsRect(x0, y0, x1, y1, checkBox),
              `${labId}: wire ${w.fromLabel}->${w.toLabel} cuts through ${n.designator}`
            ).toBe(false);
          }
        }
      }
    }

    // 4. Explicit 2D Run / Stale / Stop lifecycle
    expect(useStudioStore.getState().autoBuildLab('lab-03-voltage-divider')).toBe(true);
    useStudioStore.getState().syncSchematicFromWorkbench();
    expect(useStudioStore.getState().schematicSimRun).toBe(false);
    expect(useStudioStore.getState().schematicSimStale).toBe(true);
    expect(useStudioStore.getState().schematicSim).toBeNull();

    const ran = useStudioStore.getState().runSchematicSimulation();
    expect(ran?.converged).toBe(true);
    expect(useStudioStore.getState().schematicSimRun).toBe(true);
    expect(useStudioStore.getState().schematicSimStale).toBe(false);

    // Editing a component value marks simulation stale & stops auto-running until user clicks Run again
    const r1 = useStudioStore.getState().schematicDoc.nodes.find((n) => n.designator === 'R1')!;
    expect(useStudioStore.getState().updateSchematicNodeValue(r1.id, '2k').valid).toBe(true);
    expect(useStudioStore.getState().schematicSimRun).toBe(false);
    expect(useStudioStore.getState().schematicSimStale).toBe(true);
    expect(useStudioStore.getState().schematicSim).toBeNull();

    useStudioStore.getState().runSchematicSimulation();
    expect(useStudioStore.getState().schematicSimRun).toBe(true);
    useStudioStore.getState().stopSchematicSimulation();
    expect(useStudioStore.getState().schematicSimRun).toBe(false);
    expect(useStudioStore.getState().schematicSim).toBeNull();
  });

  it('Phase 28 Fix #2 & #3: defaults sw-tactile OPEN in 2D (preserving 3D<->2D switchClosed), resolves mosfet-p, and removes hidden SKUs from SCHEMATIC_PALETTE_ITEMS', () => {
    // 1. Fix #3: P-channel MOSFETs resolve to dedicated 'mosfet-p' symbol kind with G/D/S pins
    expect(resolveSchematicSymbolKind('mosfet-irf9540n')).toBe('mosfet-p');
    expect(resolveSchematicSymbolKind('mosfet-irf9540')).toBe('mosfet-p');
    expect(resolveSchematicSymbolKind('mosfet-irf540n')).toBe('mosfet-n');
    expect(getSchematicSymbolDef('mosfet-irf9540n').symbolKind).toBe('mosfet-p');
    expect(getSchematicSymbolDef('mosfet-irf9540n').pins.map((p) => p.pinId)).toEqual(['G', 'D', 'S']);

    // Zero hidden (`libraryVisible === false`) SKUs remain in SCHEMATIC_PALETTE_ITEMS
    for (const item of SCHEMATIC_PALETTE_ITEMS) {
      if (isVirtualSchematicCatalogId(item.catalogId)) continue;
      const dev = getCatalogDevice(item.catalogId);
      expect(dev, `Palette item ${item.catalogId} missing from DEVICE_CATALOG`).toBeDefined();
      expect(dev!.libraryVisible, `Hidden legacy SKU ${item.catalogId} still in SCHEMATIC_PALETTE_ITEMS`).not.toBe(
        false
      );
    }
    expect(SCHEMATIC_PALETTE_ITEMS.some((i) => i.catalogId === 'mosfet-irf9540n')).toBe(true);
    expect(SCHEMATIC_PALETTE_ITEMS.some((i) => i.catalogId === 'diode-zener-5v1')).toBe(true);
    expect(SCHEMATIC_PALETTE_ITEMS.find((i) => i.catalogId === 'sw-tactile')?.defaultValue).toBe('OPEN');

    // 2. Fix #2: 2D schematic with sw-tactile defaults OPEN (LED off), closes cleanly (LED on), and round-trips 3D <-> 2D
    const store = useStudioStore.getState();
    store.enterSchematicMode();
    store.clearSchematic();

    const v1 = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
      x: 120,
      y: 220,
      voltageV: 5,
    });
    const r1 = useStudioStore.getState().addSchematicNode({
      catalogId: 'res-family-carbon-025w',
      x: 280,
      y: 180,
      value: '330 Ω',
      numericValue: 330,
    });
    const sw = useStudioStore.getState().addSchematicNode({
      catalogId: 'sw-tactile',
      x: 440,
      y: 180,
    });
    const led = useStudioStore.getState().addSchematicNode({
      catalogId: 'led-red',
      x: 600,
      y: 180,
    });
    const gnd = useStudioStore.getState().addSchematicNode({
      catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
      x: 360,
      y: 340,
    });

    expect(sw.switchClosed).toBe(false);
    expect(sw.value).toBe('OPEN');

    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '+', toNodeId: r1.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: sw.id, toPinId: '1A' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: sw.id, fromPinId: '2A', toNodeId: led.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: led.id, fromPinId: '2', toNodeId: gnd.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: v1.id, fromPinId: '-', toNodeId: gnd.id, toPinId: 'GND' });

    // Default OPEN -> LED stays dark!
    const simOpen = useStudioStore.getState().runSchematicSimulation()!;
    expect(simOpen.converged).toBe(true);
    expect(simOpen.ledBrightnessByNode[led.id] ?? 0).toBeLessThan(0.01);

    // Close switch -> LED illuminates strongly!
    useStudioStore.getState().updateSchematicNodeProps(sw.id, { switchClosed: true });
    expect(useStudioStore.getState().schematicDoc.nodes.find((n) => n.id === sw.id)?.value).toBe('CLOSED');
    const simClosed = useStudioStore.getState().runSchematicSimulation()!;
    expect(simClosed.converged).toBe(true);
    expect(simClosed.ledBrightnessByNode[led.id] ?? 0).toBeGreaterThan(0.3);

    // 2D -> 3D materialization preserves switchClosed=true & glowing 3D LED
    expect(useStudioStore.getState().applySchematicToWorkbench()).toBe(true);
    const wbClosed = useStudioStore.getState();
    const sw3d = wbClosed.components.find((c) => c.catalogId === 'sw-tactile')!;
    const led3d = wbClosed.components.find((c) => c.catalogId === 'led-red')!;
    expect(sw3d.params15?.switchClosed).toBe(true);
    expect(wbClosed.simResult.components[led3d.id]?.ledBrightness ?? 0).toBeGreaterThan(0.3);

    // 3D -> 2D extraction preserves CLOSED, and toggling 3D switch OPEN preserves OPEN in 2D!
    useStudioStore.getState().syncSchematicFromWorkbench();
    const extractedClosed = useStudioStore
      .getState()
      .schematicDoc.nodes.find((n) => n.catalogId === 'sw-tactile')!;
    expect(extractedClosed.switchClosed).toBe(true);
    expect(extractedClosed.value).toBe('CLOSED');

    useStudioStore.getState().toggleSwitchState(sw3d.id);
    useStudioStore.getState().syncSchematicFromWorkbench();
    const extractedOpen = useStudioStore
      .getState()
      .schematicDoc.nodes.find((n) => n.catalogId === 'sw-tactile')!;
    expect(extractedOpen.switchClosed).toBe(false);
    expect(extractedOpen.value).toBe('OPEN');
  });

  it('Phase 39: builds Arduino + Relay + PIR + Buzzer + XFMR-220-12CT + 2 Resistors + LED from 2D->3D with 0 pin collisions, 0 3D body overlaps, 0 bench overlaps, 0 covered wires, and auto-adds BB2 when overcrowded', () => {
    const assertZero3DCollisions = (wb: ReturnType<typeof buildWorkbenchFromSchematic>, label: string) => {
      const scene = {
        modules: wb.modules,
        components: wb.components,
        instruments: wb.instruments,
        sceneObjects: [],
      };

      // 1. Zero pin collisions & zero 3D body overlaps across ALL breadboard components (with >= 1.9 mm clearance!)
      const boardComps = wb.components.filter((c) => !c.benchPos);
      for (let i = 0; i < boardComps.length; i++) {
        const c = boardComps[i];
        const fpCheck = checkComponentFootprintOverlap(
          c.pins,
          c.catalogId,
          wb.components,
          wb.modules,
          c.id,
          c.rotationDeg
        );
        expect(fpCheck.overlaps, `${label} footprint overlap on ${c.designator} (${c.catalogId})`).toBe(false);

        const boxA = computeBoardComponentWorldBox(c.catalogId, c.pins, wb.modules, c.rotationDeg);
        expect(boxA, `${label} world box for ${c.designator}`).not.toBeNull();
        for (let j = i + 1; j < boardComps.length; j++) {
          const other = boardComps[j];
          const boxB = computeBoardComponentWorldBox(
            other.catalogId,
            other.pins,
            wb.modules,
            other.rotationDeg
          );
          if (boxA && boxB) {
            expect(
              boxesOverlap3D(boxA, boxB, 0.0018),
              `${label} 3D overlap between ${c.designator}(${c.catalogId}) and ${other.designator}(${other.catalogId})`
            ).toBe(false);
          }
        }
      }

      // 2. Zero entity overlaps for bench components and breadboards
      for (const comp of wb.components) {
        if (!comp.benchPos) continue;
        const res = checkWorkbenchEntityCollision(
          {
            kind: 'bench-component',
            catalogId: comp.catalogId,
            x: comp.benchPos[0],
            z: comp.benchPos[1],
            rotationDeg: comp.rotationDeg ?? 0,
            excludeId: comp.id,
          },
          scene
        );
        expect(res.blocked, `${label} bench collision on ${comp.designator}: ${res.reasonEn}`).toBe(false);
      }

      for (const mod of wb.modules) {
        const res = checkWorkbenchEntityCollision(
          {
            kind: 'module',
            moduleKind: mod.kind,
            x: mod.x,
            z: mod.z,
            rotationY: mod.rotationY,
            excludeId: mod.id,
          },
          scene
        );
        expect(res.blocked, `${label} breadboard collision on ${mod.label}: ${res.reasonEn}`).toBe(false);
      }

      // 3. Zero covered breadboard wire endpoints (no wire poking through PIR, Buzzer, XFMR, etc.!)
      for (const w of wb.wires) {
        for (const ep of [w.start, w.end]) {
          if (ep.boardId === '__comp__') continue;
          const col = checkWireEndpointCollision(ep, wb.components, wb.modules, w.style);
          expect(
            col.blocked,
            `${label} covered wire endpoint ${ep.boardId}:${ep.holeId} (${col.reasonEn})`
          ).toBe(false);
        }
      }
    };

    // Scenario 1: Exact user bug report — Arduino Uno + Relay 1CH + PIR + Buzzer + XFMR-220-12CT + 2 Resistors + LED
    useStudioStore.getState().newProject();
    useStudioStore.getState().enterSchematicMode();
    const mcu = useStudioStore.getState().addSchematicNode({ catalogId: 'arduino-uno-r3', x: 160, y: 200 });
    const relay = useStudioStore.getState().addSchematicNode({ catalogId: 'module-relay-1ch', x: 460, y: 120 });
    const pir = useStudioStore.getState().addSchematicNode({ catalogId: 'sensor-pir-hcsr501', x: 460, y: 280 });
    const bz = useStudioStore.getState().addSchematicNode({ catalogId: 'actuator-buzzer-5v', x: 640, y: 120 });
    const xfmr = useStudioStore.getState().addSchematicNode({ catalogId: 'xfmr-220-12ct', x: 640, y: 280 });
    const r1 = useStudioStore.getState().addSchematicNode({ catalogId: 'res-330', x: 820, y: 120 });
    const r2 = useStudioStore.getState().addSchematicNode({ catalogId: 'res-1k', x: 820, y: 220 });
    const led = useStudioStore.getState().addSchematicNode({ catalogId: 'led-red', x: 960, y: 120 });

    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: '5V', toNodeId: pir.id, toPinId: 'VCC' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: '5V', toNodeId: bz.id, toPinId: 'VCC' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: '5V', toNodeId: relay.id, toPinId: 'VCC' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'GND1', toNodeId: pir.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'GND1', toNodeId: bz.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'GND1', toNodeId: relay.id, toPinId: 'GND' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'D2', toNodeId: pir.id, toPinId: 'OUT' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'D7', toNodeId: relay.id, toPinId: 'IN' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'D8', toNodeId: bz.id, toPinId: 'IO' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: mcu.id, fromPinId: 'D13', toNodeId: r1.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r1.id, fromPinId: '2', toNodeId: led.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: led.id, fromPinId: '2', toNodeId: mcu.id, toPinId: 'GND1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: xfmr.id, fromPinId: 'SEC1', toNodeId: r2.id, toPinId: '1' });
    useStudioStore.getState().addSchematicWire({ fromNodeId: r2.id, fromPinId: '2', toNodeId: xfmr.id, toPinId: 'CT' });

    const wb1 = buildWorkbenchFromSchematic(useStudioStore.getState().schematicDoc);
    expect(wb1.components).toHaveLength(8);
    expect(wb1.components.some((c) => c.catalogId === 'sensor-pir-hcsr501')).toBe(true);
    expect(wb1.components.some((c) => c.catalogId === 'actuator-buzzer-5v')).toBe(true);
    expect(wb1.components.some((c) => c.catalogId === 'xfmr-220-12ct')).toBe(true);
    assertZero3DCollisions(wb1, 'Phase39-UserBugRepro');

    // Scenario 2: Dense multi-module overflow — exceeds 1 breadboard -> auto-spawns BB2 with 0 collisions!
    useStudioStore.getState().newProject();
    useStudioStore.getState().enterSchematicMode();
    const bigParts = [
      'esp32-devkit-v1',
      'sensor-hcsr04',
      'sensor-pir-hcsr501',
      'oled-096-i2c',
      'actuator-buzzer-5v',
      'sensor-dht22',
      'xfmr-220-12ct',
      'display-7seg-5161as',
      'res-1k',
      'res-330',
      'led-red',
    ];
    bigParts.forEach((cid, idx) => {
      useStudioStore.getState().addSchematicNode({
        catalogId: cid,
        x: 140 + (idx % 4) * 200,
        y: 140 + Math.floor(idx / 4) * 180,
      });
    });
    const wb2 = buildWorkbenchFromSchematic(useStudioStore.getState().schematicDoc);
    expect(wb2.components).toHaveLength(bigParts.length);
    expect(wb2.modules.length).toBeGreaterThanOrEqual(2);
    assertZero3DCollisions(wb2, 'Phase39-AutoBB2Overflow');
  });
});
