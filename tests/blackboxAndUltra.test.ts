import { beforeEach, describe, expect, it } from 'vitest';
import {
  BLACKBOX_STORAGE_KEY,
  buildCharacterizedBlackBoxDefinition,
  clearBlackBoxRegistryForTesting,
  detectCircuitBlackBoxDraft,
  exportBlackBoxToJson,
  extractSchematicFromWorkbench,
  getAllCatalogDevices,
  getCatalogDevice,
  getSafeStorage,
  getSchematicNodeBounds,
  isBlackBoxCatalogId,
  loadPersistedBlackBoxes,
  parseBlackBoxImportJson,
  resetBlackBoxStates,
  resetDigitalLogicStates,
  resolveSchematicSymbolKind,
  type BlackBoxDefinition,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

function segHitsRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  b: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  if (Math.abs(y0 - y1) < 0.5) {
    if (y0 <= b.minY || y0 >= b.maxY) return false;
    return Math.max(x0, x1) > b.minX && Math.min(x0, x1) < b.maxX;
  }
  if (Math.abs(x0 - x1) < 0.5) {
    if (x0 <= b.minX || x0 >= b.maxX) return false;
    return Math.max(y0, y1) > b.minY && Math.min(y0, y1) < b.maxY;
  }
  return false;
}

describe('Phase 18–19 — Universal Custom Black-Box DIP IC Packager & Legacy Purge', () => {
  beforeEach(() => {
    clearBlackBoxRegistryForTesting();
    resetBlackBoxStates();
    resetDigitalLogicStates();
    useStudioStore.getState().newProject();
  });

  it('characterizes a real hardware Half-Adder (XOR + AND) via MNA, saves as custom bbx-* IC, re-places on a fresh breadboard with exact truth table, enforces real VCC/GND wire-cut power-off, and extracts a 0-overlap 2D schematic', () => {
    expect(BLACKBOX_STORAGE_KEY).toBe('voltcraft_blackboxes_v1');

    // 1. Build a real 2-input Half-Adder on the workbench (74HC86 XOR + 74HC08 AND)
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    store.addInstrument('inst-matrix-psu');
    store.setPsuVoltage(1, 5.0);
    store.connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'T+1' });
    store.connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'B-1' });
    if (!useStudioStore.getState().psu.outputEnabled) {
      store.togglePsuOutput();
    }

    // Inputs: SW_A (tactile at E5 -> pins 4 & 6), SW_B (tactile at E10 -> pins 9 & 11)
    const swA = store.placeRigidComponent('sw-tactile', bb.id, 'E5', 0)!;
    const swB = store.placeRigidComponent('sw-tactile', bb.id, 'E10', 0)!;
    // Gates: U_XOR (74HC86 at E16), U_AND (74HC08 at E26)
    const uXor = store.placeRigidComponent('ic-74hc86', bb.id, 'E16', 0)!;
    const uAnd = store.placeRigidComponent('ic-74hc08', bb.id, 'E26', 0)!;
    // Outputs: LED_SUM (green) & LED_CARRY (yellow) with 330 Ω resistors
    store.startPlacingDevice('res-330');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E38' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E41' });

    store.startPlacingDevice('led-green');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'B41' });
    const ledSum = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'B43' })!;

    store.startPlacingDevice('res-330');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E46' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E49' });

    store.startPlacingDevice('led-yellow');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'B49' });
    const ledCarry = store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'B51' })!;

    expect(swA && swB && uXor && uAnd && ledSum && ledCarry).toBeTruthy();

    const wire = (h1: string, h2: string, color: 'red' | 'black' | 'yellow' | 'green' = 'yellow') =>
      useStudioStore.getState().addWire({
        start: { boardId: bb.id, holeId: h1 },
        end: { boardId: bb.id, holeId: h2 },
        color,
        style: 'routed',
        waypoints: [],
      });

    // Rail center bridges & power
    wire('T+25', 'T+26', 'red');
    wire('B-25', 'B-26', 'black');
    wire('T+4', 'A4', 'red'); // SW_A 1A(E4) -> +5V
    wire('T+8', 'A9', 'red'); // SW_B 1A(E9) -> +5V
    wire('T+12', 'J16', 'red'); // U_XOR VCC
    wire('B-16', 'A22', 'black'); // U_XOR GND
    wire('T+20', 'J26', 'red'); // U_AND VCC
    wire('B-24', 'A32', 'black'); // U_AND GND
    // A(2B=F6) & B(2B=F11) -> XOR(E16, E17) & AND(E26, E27)
    wire('G6', 'D16', 'yellow');
    wire('G11', 'D17', 'yellow');
    wire('H6', 'D26', 'yellow');
    wire('H11', 'D27', 'yellow');
    // XOR 1Y(E18) -> LED_SUM (E38), AND 1Y(E28) -> LED_CARRY (E46)
    wire('D18', 'D38', 'green');
    wire('D28', 'D46', 'green');
    wire('A43', 'B-36', 'black');
    wire('A51', 'B-42', 'black');

    // 2. Auto-detect & characterize via REAL MNA!
    const snapBefore = useStudioStore.getState();
    const draft = detectCircuitBlackBoxDraft({
      components: snapBefore.components,
      wires: snapBefore.wires,
      modules: snapBefore.modules,
      activeLabId: snapBefore.activeLabId,
    });
    expect(draft.behaviorKind).toBe('truth-table');
    expect(draft.pins.filter((p) => p.dir === 'in')).toHaveLength(2);
    expect(draft.pins.filter((p) => p.dir === 'out' && !p.id.startsWith('NC'))).toHaveLength(2);

    const { definition, elapsedMs } = buildCharacterizedBlackBoxDefinition(
      draft,
      {
        modules: snapBefore.modules,
        components: snapBefore.components,
        wires: snapBefore.wires,
        instruments: snapBefore.instruments,
        psu: snapBefore.psu,
        acSource: snapBefore.acSource,
        rigol: snapBefore.rigol,
        multimeter: snapBefore.multimeter,
      },
      {
        id: 'bbx-half-adder-test',
        partCode: 'HA-1B',
        nameEn: '1-Bit Half Adder',
        nameFa: 'نیم‌جمع‌کننده ۱بیتی',
        accent: 'emerald',
      }
    );

    expect(elapsedMs).toBeLessThan(2000);
    expect(definition.truthTable).toHaveLength(4);
    const findRow = (a: 0 | 1, b: 0 | 1) =>
      definition.truthTable!.find((r) => r.inputs.A === a && r.inputs.B === b)!;
    expect(findRow(0, 0).outputs).toEqual({ Y: 0, Y2: 0 });
    expect(findRow(1, 0).outputs).toEqual({ Y: 1, Y2: 0 });
    expect(findRow(0, 1).outputs).toEqual({ Y: 1, Y2: 0 });
    expect(findRow(1, 1).outputs).toEqual({ Y: 0, Y2: 1 });

    // 3. Save custom Black Box into dynamic registry & catalog, then place on a brand-new breadboard!
    useStudioStore.getState().saveBlackBoxDefinition(definition);
    expect(isBlackBoxCatalogId(definition.id)).toBe(true);
    expect(getCatalogDevice(definition.id)?.partNumber).toBe('HA-1B');
    expect(getAllCatalogDevices().some((d) => d.id === definition.id)).toBe(true);

    useStudioStore.getState().newProject();
    const s2 = useStudioStore.getState();
    const bbNew = s2.addBenchModule('bb-830')!;
    s2.addInstrument('inst-matrix-psu');
    s2.setPsuVoltage(1, 5.0);
    s2.connectPsuLead(1, 'pos', { boardId: bbNew.id, holeId: 'T+1' });
    s2.connectPsuLead(1, 'neg', { boardId: bbNew.id, holeId: 'B-1' });
    s2.togglePsuOutput();

    const inA = s2.placeRigidComponent('sw-tactile', bbNew.id, 'E5', 0)!;
    const inB = s2.placeRigidComponent('sw-tactile', bbNew.id, 'E10', 0)!;
    const bbxComp = s2.placeRigidComponent('bbx-half-adder-test', bbNew.id, 'E18', 0)!;
    expect(bbxComp).not.toBeNull();

    s2.startPlacingDevice('res-330');
    s2.setTwoPinPin1({ boardId: bbNew.id, holeId: 'E26' });
    s2.commitTwoPinPlacement({ boardId: bbNew.id, holeId: 'E29' });
    s2.startPlacingDevice('led-green');
    s2.setTwoPinPin1({ boardId: bbNew.id, holeId: 'B29' });
    const outSumLed = s2.commitTwoPinPlacement({ boardId: bbNew.id, holeId: 'B31' })!;

    s2.startPlacingDevice('res-330');
    s2.setTwoPinPin1({ boardId: bbNew.id, holeId: 'E35' });
    s2.commitTwoPinPlacement({ boardId: bbNew.id, holeId: 'E38' });
    s2.startPlacingDevice('led-yellow');
    s2.setTwoPinPin1({ boardId: bbNew.id, holeId: 'B38' });
    const outCarryLed = s2.commitTwoPinPlacement({ boardId: bbNew.id, holeId: 'B40' })!;

    const w2 = (h1: string, h2: string, color: 'red' | 'black' | 'yellow' | 'green' = 'yellow') =>
      useStudioStore.getState().addWire({
        start: { boardId: bbNew.id, holeId: h1 },
        end: { boardId: bbNew.id, holeId: h2 },
        color,
        style: 'routed',
        waypoints: [],
      });

    w2('T+25', 'T+26', 'red');
    w2('B-25', 'B-26', 'black');
    w2('T+4', 'A4', 'red');
    w2('T+8', 'A9', 'red');
    const vccWire = w2('T+14', 'A18', 'red');
    const gndWire = w2('B-16', 'A21', 'black');
    w2('G6', 'D19', 'yellow');
    w2('G11', 'D20', 'yellow');
    w2('G21', 'D26', 'green');
    w2('G20', 'D35', 'green');
    w2('A31', 'B-24', 'black');
    w2('A40', 'B-31', 'black');

    const evalCombo = (aOn: boolean, bOn: boolean) => {
      useStudioStore.getState().updateComponentParam15(inA.id, 'switchClosed', aOn);
      useStudioStore.getState().updateComponentParam15(inB.id, 'switchClosed', bOn);
      useStudioStore.getState().stepSimulation(0.05);
      const res = useStudioStore.getState().simResult;
      return {
        sum: (res.components[outSumLed.id]?.ledBrightness ?? 0) > 0.2 ? 1 : 0,
        carry: (res.components[outCarryLed.id]?.ledBrightness ?? 0) > 0.2 ? 1 : 0,
        powered: Boolean(res.blackboxStates?.[bbxComp.id]?.powered),
      };
    };

    expect(evalCombo(false, false)).toEqual({ sum: 0, carry: 0, powered: true });
    expect(evalCombo(true, false)).toEqual({ sum: 1, carry: 0, powered: true });
    expect(evalCombo(false, true)).toEqual({ sum: 1, carry: 0, powered: true });
    expect(evalCombo(true, true)).toEqual({ sum: 0, carry: 1, powered: true });

    // 4. Verify 0-overlap 2D schematic extraction of custom Black-Box IC circuit!
    const sSch = useStudioStore.getState();
    const schDoc = extractSchematicFromWorkbench({
      components: sSch.components,
      instruments: sSch.instruments,
      netlist: sSch.netlist,
      psu: sSch.psu,
      acSource: sSch.acSource,
      rigol: sSch.rigol,
      multimeter: sSch.multimeter,
    });
    expect(schDoc.nodes.some((n) => resolveSchematicSymbolKind(n.catalogId) === 'blackbox-ic')).toBe(true);
    const boxes = schDoc.nodes.map((n) => ({ n, b: getSchematicNodeBounds(n) }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].b;
        const b = boxes[j].b;
        const ov = a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
        expect(ov, `2D node overlap: ${boxes[i].n.designator} vs ${boxes[j].n.designator}`).toBe(false);
      }
    }
    for (const w of schDoc.wires) {
      const pts = w.points ?? [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        for (const { n, b } of boxes) {
          const isEnd = n.id === w.fromNodeId || n.id === w.toNodeId;
          const checkBox = isEnd
            ? { minX: b.minX + 1, maxX: b.maxX - 1, minY: b.minY + 1, maxY: b.maxY - 1 }
            : b;
          expect(segHitsRect(x0, y0, x1, y1, checkBox)).toBe(false);
        }
      }
    }

    // 5. Cut VCC wire -> Black Box immediately powers off and outputs drop to 0!
    useStudioStore.getState().removeWire(vccWire!.id);
    useStudioStore.getState().stepSimulation(0.05);
    const afterVccCut = useStudioStore.getState().simResult;
    expect(afterVccCut.blackboxStates?.[bbxComp.id]?.powered).toBe(false);
    expect(afterVccCut.components[outCarryLed.id]?.ledBrightness ?? 0).toBe(0);

    // Reconnect VCC, then cut GND wire -> MUST ALSO immediately power off!
    w2('T+14', 'A18', 'red');
    useStudioStore.getState().stepSimulation(0.05);
    expect(useStudioStore.getState().simResult.blackboxStates?.[bbxComp.id]?.powered).toBe(true);

    useStudioStore.getState().removeWire(gndWire!.id);
    useStudioStore.getState().stepSimulation(0.05);
    const afterGndCut = useStudioStore.getState().simResult;
    expect(afterGndCut.blackboxStates?.[bbxComp.id]?.powered).toBe(false);
    expect(afterGndCut.components[outCarryLed.id]?.ledBrightness ?? 0).toBe(0);

    // 6. Verify .vclab project export/import cleanly restores custom Black Boxes!
    const exported = useStudioStore.getState().exportVclabProject();
    expect(exported.customBlackBoxes?.some((d) => d.id === 'bbx-half-adder-test')).toBe(true);
    clearBlackBoxRegistryForTesting();
    expect(getCatalogDevice('bbx-half-adder-test')).toBeUndefined();
    useStudioStore.getState().loadVclabProject(exported);
    expect(getCatalogDevice('bbx-half-adder-test')?.partNumber).toBe('HA-1B');
  });

  it('auto-purges legacy bbx-8bit-* IDs from persisted storage while preserving valid user Black Boxes', () => {
    const storage = getSafeStorage();
    if (!storage) return;

    const mixed = [
      {
        id: 'bbx-8bit-cpu-alu',
        partCode: 'CPU-ALU-8B',
        nameFa: 'Legacy CPU',
        nameEn: 'Legacy CPU',
        descriptionFa: 'Legacy',
        descriptionEn: 'Legacy',
        packageKind: 'dip-24',
        accent: 'indigo',
        behaviorKind: 'ultra-8bit-cpu',
        pins: [{ pinNumber: 1, id: 'VCC', label: 'VCC', dir: 'vcc' }],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'bbx-user-xor',
        partCode: 'MY-XOR',
        nameFa: 'گیت اختصاصی',
        nameEn: 'My XOR',
        descriptionFa: 'Custom',
        descriptionEn: 'Custom',
        packageKind: 'dip-8',
        accent: 'emerald',
        behaviorKind: 'truth-table',
        pins: [
          { pinNumber: 1, id: 'VCC', label: 'VCC', dir: 'vcc' },
          { pinNumber: 2, id: 'A', label: 'A', dir: 'in' },
          { pinNumber: 3, id: 'B', label: 'B', dir: 'in' },
          { pinNumber: 4, id: 'GND', label: 'GND', dir: 'gnd' },
          { pinNumber: 5, id: 'Y', label: 'Y', dir: 'out' },
        ],
        truthTable: [],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    storage.setItem(BLACKBOX_STORAGE_KEY, JSON.stringify(mixed));

    const loaded = loadPersistedBlackBoxes();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('bbx-user-xor');
    // Verify storage was also cleaned so legacy 8-bit entries never come back
    const reParsed = JSON.parse(storage.getItem(BLACKBOX_STORAGE_KEY) || '[]');
    expect(reParsed).toHaveLength(1);
    expect(reParsed[0].id).toBe('bbx-user-xor');
  });

  it('Phase 45: exports & imports portable .vcbbx.json Black-Box definitions (envelope & raw), sanitizes IDs without clobbering, rejects malformed JSON, and exposes CST View store state', () => {
    const sampleDef: BlackBoxDefinition = {
      id: 'bbx-custom-nand',
      partCode: 'MY-NAND2',
      nameEn: 'Custom 2-Input NAND',
      nameFa: 'گیت NAND اختصاصی',
      descriptionEn: 'Portable test NAND black box',
      descriptionFa: 'بلک‌باکس NAND قابل‌حمل',
      packageKind: 'dip-8',
      accent: 'cyan',
      behaviorKind: 'truth-table',
      pins: [
        { pinNumber: 1, id: 'VCC', label: 'VCC', dir: 'vcc' },
        { pinNumber: 2, id: 'A', label: 'A', dir: 'in' },
        { pinNumber: 3, id: 'B', label: 'B', dir: 'in' },
        { pinNumber: 4, id: 'GND', label: 'GND', dir: 'gnd' },
        { pinNumber: 5, id: 'Y', label: 'Y', dir: 'out' },
      ],
      truthTable: [
        { inputs: { A: 0, B: 0 }, outputs: { Y: 1 } },
        { inputs: { A: 0, B: 1 }, outputs: { Y: 1 } },
        { inputs: { A: 1, B: 0 }, outputs: { Y: 1 } },
        { inputs: { A: 1, B: 1 }, outputs: { Y: 0 } },
      ],
      createdAt: '2026-12-08T00:00:00.000Z',
    };

    // 1. Export envelope & round-trip parse
    const exportedJson = exportBlackBoxToJson(sampleDef);
    const parsedEnvelope = JSON.parse(exportedJson);
    expect(parsedEnvelope.format).toBe('voltcraft-blackbox');
    expect(parsedEnvelope.version).toBe(1);
    expect(typeof parsedEnvelope.exportedAt).toBe('string');

    const roundTrip = parseBlackBoxImportJson(exportedJson);
    expect(roundTrip).toEqual(sampleDef);

    // 2. Store importBlackBoxDefinition registers, updates blackBoxDefs/blackBoxVersion & adds to pickedDeviceIds
    const prevVer = useStudioStore.getState().blackBoxVersion;
    const importRes = useStudioStore.getState().importBlackBoxDefinition(exportedJson);
    expect(importRes.ok).toBe(true);
    expect(importRes.saved?.id).toBe('bbx-custom-nand');
    expect(useStudioStore.getState().blackBoxVersion).toBe(prevVer + 1);
    expect(useStudioStore.getState().blackBoxDefs.some((d) => d.id === 'bbx-custom-nand')).toBe(true);
    expect(useStudioStore.getState().pickedDeviceIds).toContain('bbx-custom-nand');
    expect(getCatalogDevice('bbx-custom-nand')?.partNumber).toBe('MY-NAND2');

    // 3. Importing an unrelated chip with colliding id does NOT overwrite the existing definition
    const collidingRaw = JSON.stringify({
      ...sampleDef,
      partCode: 'OTHER-NOR2',
      nameEn: 'Unrelated 2-Input NOR',
    });
    const collideRes = useStudioStore.getState().importBlackBoxDefinition(collidingRaw);
    expect(collideRes.ok).toBe(true);
    expect(collideRes.saved?.id).toBe('bbx-custom-nand-2');
    expect(getCatalogDevice('bbx-custom-nand')?.partNumber).toBe('MY-NAND2');
    expect(getCatalogDevice('bbx-custom-nand-2')?.partNumber).toBe('OTHER-NOR2');

    // 4. Raw analog-transfer JSON without bbx- prefix is sanitized cleanly
    const rawAnalog = JSON.stringify({
      id: 'my-opamp-gain2',
      partCode: 'AMP-2X',
      nameEn: 'Gain-2 Amplifier',
      behaviorKind: 'analog-transfer',
      pins: [
        { pinNumber: 1, id: 'VCC', label: 'VCC', dir: 'vcc' },
        { pinNumber: 2, id: 'IN', label: 'IN', dir: 'in' },
        { pinNumber: 4, id: 'GND', label: 'GND', dir: 'gnd' },
        { pinNumber: 5, id: 'OUT', label: 'OUT', dir: 'out' },
      ],
      analogCurve: [
        { vinV: 0, voutV: 0 },
        { vinV: 2.5, voutV: 5.0 },
      ],
    });
    const analogParsed = parseBlackBoxImportJson(rawAnalog);
    expect(analogParsed.id.startsWith('bbx-')).toBe(true);
    expect(analogParsed.packageKind).toBe('dip-8');
    expect(analogParsed.analogCurve).toHaveLength(2);

    // 5. Malformed JSON & invalid schemas are strictly rejected
    expect(() => parseBlackBoxImportJson('{not valid json')).toThrow(/Invalid Black-Box JSON/i);
    expect(() =>
      parseBlackBoxImportJson(JSON.stringify({ format: 'wrong-format', definition: sampleDef }))
    ).toThrow(/Unsupported Black-Box file format/i);
    expect(() =>
      parseBlackBoxImportJson(JSON.stringify({ ...sampleDef, pins: [sampleDef.pins[0]] }))
    ).toThrow(/at least 2/i);
    expect(() =>
      parseBlackBoxImportJson(JSON.stringify({ ...sampleDef, truthTable: undefined }))
    ).toThrow(/truthTable/i);

    const badStoreRes = useStudioStore.getState().importBlackBoxDefinition('{"partCode":""}');
    expect(badStoreRes.ok).toBe(false);
    expect(badStoreRes.error).toBeTruthy();

    // 6. CST Studio Suite 2026 View-Tab store defaults, toggles & 'front'/'iso' camera presets
    const sView = useStudioStore.getState();
    expect(sView.globalFidelity).toBe('realistic');
    expect(sView.viewShowAxes).toBe(true);
    expect(sView.viewShowBoundingBox).toBe(false);
    expect(sView.viewWireframe).toBe(false);
    expect(sView.viewShowGrid).toBe(true);
    expect(sView.viewOrthographic).toBe(false);
    expect(sView.viewMouseControl).toBe('orbit');

    sView.toggleViewShowAxes();
    expect(useStudioStore.getState().viewShowAxes).toBe(false);
    sView.toggleViewShowAxes(true);
    expect(useStudioStore.getState().viewShowAxes).toBe(true);

    sView.toggleViewShowBoundingBox(true);
    expect(useStudioStore.getState().viewShowBoundingBox).toBe(true);
    sView.toggleViewWireframe();
    expect(useStudioStore.getState().viewWireframe).toBe(true);
    sView.toggleViewShowGrid(false);
    expect(useStudioStore.getState().viewShowGrid).toBe(false);
    sView.toggleViewOrthographic();
    expect(useStudioStore.getState().viewOrthographic).toBe(true);
    sView.setViewMouseControl('pan');
    expect(useStudioStore.getState().viewMouseControl).toBe('pan');
    sView.setViewMouseControl('zoom');
    expect(useStudioStore.getState().viewMouseControl).toBe('zoom');

    sView.issueCameraCommand('front');
    expect(useStudioStore.getState().cameraCommand?.preset).toBe('front');
    sView.issueCameraCommand('iso');
    expect(useStudioStore.getState().cameraCommand?.preset).toBe('iso');

    // Reset view prefs to defaults for clean store hygiene
    sView.toggleViewShowBoundingBox(false);
    sView.toggleViewWireframe(false);
    sView.toggleViewShowGrid(true);
    sView.toggleViewOrthographic(false);
    sView.setViewMouseControl('orbit');
  });
});
