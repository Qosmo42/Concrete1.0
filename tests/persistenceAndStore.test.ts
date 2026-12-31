import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadAutoSaveFromStorage,
  parseVclab,
  saveAutoSaveToStorage,
  serializeVclab,
  VCLAB_SCHEMA_VERSION,
} from '../src/core/projectFile';
import { MAX_UNDO_HISTORY, useStudioStore } from '../src/store/useStudioStore';

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

describe('useStudioStore & .vclab persistence', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    useStudioStore.getState().newProject();
  });

  it('starts with a clean empty modular workbench by default', () => {
    const s = useStudioStore.getState();
    expect(s.modules).toHaveLength(0);
    expect(s.instruments).toHaveLength(0);
    expect(s.components).toHaveLength(0);
    expect(s.wires).toHaveLength(0);
    expect(s.canUndo).toBe(false);
    expect(s.canRedo).toBe(false);
    expect(s.lang).toBe('en');
    expect(s.theme).toBe('dark');
  });

  it('supports modular breadboard placement, attach/detach power rails, 2-click placement & live value edit', () => {
    const store = useStudioStore.getState();
    const core = store.addBenchModule('bb-core-630', { x: 0, z: 0 })!;
    const railNorth = store.attachPowerRailToModule(core.id, 'north');
    expect(railNorth).not.toBeNull();
    expect(railNorth!.attachedToId).toBe(core.id);
    expect(railNorth!.z).toBeCloseTo(-0.0222, 6);

    // 2-click resistor placement across E10 -> E16 (6 holes)
    store.startPlacingDevice('res-1k');
    store.setTwoPinPin1({ boardId: core.id, holeId: 'E10' });
    store.updateTwoPinHover({ boardId: core.id, holeId: 'E16' });
    expect(useStudioStore.getState().twoPinDraft?.spanValid).toBe(true);
    expect(useStudioStore.getState().twoPinDraft?.sameStripShort).toBe(false);

    const r1 = store.commitTwoPinPlacement({ boardId: core.id, holeId: 'E16' });
    expect(r1).not.toBeNull();
    expect(r1!.designator).toBe('R1');
    expect(useStudioStore.getState().components).toHaveLength(1);
    // PSpice-style: stays in placement mode ready for next resistor!
    expect(useStudioStore.getState().activeTool).toBe('place');
    expect(useStudioStore.getState().twoPinDraft?.pin1).toBeNull();

    // Live Inspector value edit -> updates formatted resistance & numericValue
    const editRes = store.updateComponentValue(r1!.id, '4.7k');
    expect(editRes.valid).toBe(true);
    expect(editRes.formatted).toBe('4.7 kΩ');
    expect(useStudioStore.getState().components[0].numericValue).toBe(4700);

    // Invalid value rejected without corrupting component
    const badRes = store.updateComponentValue(r1!.id, 'not-a-number');
    expect(badRes.valid).toBe(false);
    expect(useStudioStore.getState().components[0].numericValue).toBe(4700);

    // Rigid 3-pin BJT placement + rotation
    const q1 = store.placeRigidComponent('bjt-2n2222a', core.id, 'F20', 0);
    expect(q1).not.toBeNull();
    expect(q1!.designator).toBe('Q1');
    expect(q1!.pins.map((p) => `${p.pinId}:${p.holeId}`)).toEqual(['E:F19', 'B:F20', 'C:F21']);

    // Detach power rails cleanly
    store.detachPowerRailsFromModule(core.id);
    expect(useStudioStore.getState().modules.map((m) => m.id)).toEqual([core.id]);
  });

  it('supports dual-mode arched & routed wires with waypoints + Undo/Redo up to 50 steps', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;

    // Arched wire
    store.setWireStyle('arched');
    store.setWireColor('red');
    store.startWireDraft({ boardId: bb.id, holeId: 'T+1' });
    const w1 = store.commitWireDraft({ boardId: bb.id, holeId: 'A10' });
    expect(w1).not.toBeNull();
    expect(w1!.style).toBe('arched');
    expect(w1!.color).toBe('red');

    // Routed CRUMB wire with corner waypoints
    store.setWireStyle('routed');
    store.setWireColor('green');
    store.startWireDraft({ boardId: bb.id, holeId: 'E10' });
    store.addWireDraftWaypoint({ x: -0.05, z: 0.002 });
    store.addWireDraftWaypoint({ x: -0.03, z: -0.002 });
    const w2 = store.commitWireDraft({ boardId: bb.id, holeId: 'F15' });
    expect(w2).not.toBeNull();
    expect(w2!.style).toBe('routed');
    expect(w2!.waypoints).toHaveLength(2);

    // Edit waypoint & clear bends
    store.updateWireWaypoint(w2!.id, 0, { x: -0.045, z: 0.001 });
    expect(useStudioStore.getState().wires[1].waypoints[0].x).toBeCloseTo(-0.045, 6);
    store.clearWireWaypoints(w2!.id);
    expect(useStudioStore.getState().wires[1].waypoints).toHaveLength(0);

    // Undo / Redo restores waypoint & wire mutations
    expect(store.undo()).toBe(true);
    expect(useStudioStore.getState().wires[1].waypoints).toHaveLength(2);
    expect(store.redo()).toBe(true);
    expect(useStudioStore.getState().wires[1].waypoints).toHaveLength(0);

    // Verify 50-step cap on Undo history
    for (let i = 0; i < MAX_UNDO_HISTORY + 15; i++) {
      store.updateWireColor(w1!.id, i % 2 === 0 ? 'blue' : 'yellow');
    }
    expect(useStudioStore.getState().historyPast.length).toBeLessThanOrEqual(MAX_UNDO_HISTORY);
  });

  it('controls RIGOL DS1054Z calibrated 1-2-5 scales, CAL lug & breadboard probes', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830')!;
    const osc = store.addInstrument('inst-rigol-ds1054z')!;
    expect(osc.label).toBe('OSC1');

    // Step CH1 V/div: 1.0 -> 2.0 -> 5.0 -> 2.0
    store.stepRigolChannelVScale(1, 1);
    expect(useStudioStore.getState().rigol.channels[1].vScale).toBe(2);
    store.stepRigolChannelVScale(1, 1);
    expect(useStudioStore.getState().rigol.channels[1].vScale).toBe(5);
    store.stepRigolChannelVScale(1, -1);
    expect(useStudioStore.getState().rigol.channels[1].vScale).toBe(2);

    // Toggle 1 kHz CAL lug on CH1
    store.toggleRigolCalProbe(1);
    expect(useStudioStore.getState().rigol.calLugActive).toBe(true);
    expect(useStudioStore.getState().rigol.channels[1].probeTarget?.kind).toBe('cal-lug');

    // Connect CH2 probe to breadboard hole
    store.connectRigolProbe(2, { kind: 'hole', boardId: bb.id, holeId: 'A12' });
    expect(useStudioStore.getState().rigol.channels[2].enabled).toBe(true);
    expect(useStudioStore.getState().netlist.canonical.probes[1].netId).toBeTruthy();
  });

  it('round-trips unified .vclab JSON format, validation & localStorage auto-save/restore', () => {
    const store = useStudioStore.getState();
    store.setProjectName('Amplifier Lab 1');
    const bb = store.addBenchModule('bb-830', { x: 0.01, z: 0.02 })!;
    store.startPlacingDevice('res-4k7');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    store.commitTwoPinPlacement({ boardId: bb.id, holeId: 'E15' });
    store.addWire({
      start: { boardId: bb.id, holeId: 'A10' },
      end: { boardId: bb.id, holeId: 'T+1' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });

    const exported = store.exportVclabProject();
    expect(exported.version).toBe(VCLAB_SCHEMA_VERSION);
    expect(exported.meta.name).toBe('Amplifier Lab 1');
    expect(exported.breadboard3d.modules).toHaveLength(1);
    expect(exported.breadboard3d.components).toHaveLength(1);
    expect(exported.breadboard3d.wires).toHaveLength(1);
    expect(exported.netlist.components).toHaveLength(1);
    expect(exported.schematic2d).toBeDefined();

    // Serialize & parse back
    const json = serializeVclab(exported);
    const parsed = parseVclab(json);
    expect(parsed.valid).toBe(true);
    expect(parsed.errors).toEqual([]);

    // Reject malformed payloads cleanly
    expect(parseVclab('{ bad json').valid).toBe(false);
    expect(parseVclab(JSON.stringify({ version: '1.0.0' })).valid).toBe(false);

    // Auto-save, wipe bench, then restore from localStorage
    expect(saveAutoSaveToStorage(exported)).toBe(true);
    store.newProject();
    expect(useStudioStore.getState().modules).toHaveLength(0);

    // Put back into storage (newProject clears autosave) & test store.restoreAutoSave()
    saveAutoSaveToStorage(exported);
    const loadedDirect = loadAutoSaveFromStorage();
    expect(loadedDirect?.meta.name).toBe('Amplifier Lab 1');

    expect(store.restoreAutoSave()).toBe(true);
    const restored = useStudioStore.getState();
    expect(restored.projectName).toBe('Amplifier Lab 1');
    expect(restored.modules).toHaveLength(1);
    expect(restored.components).toHaveLength(1);
    expect(restored.wires).toHaveLength(1);
    expect(restored.netlist.canonical.components[0].value).toBe('4.7 kΩ');
  });

  it('Phase 40: supports CST context menu, full Datasheet/Pinout modal, universal rotatePlacement & auto-cleanup', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const q1 = store.placeRigidComponent('bjt-2n2222a', bb.id, 'H20', 0)!;
    const wire = store.addWire({
      start: { boardId: bb.id, holeId: 'A10' },
      end: { boardId: bb.id, holeId: 'T+1' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    })!;
    const inst = store.addInstrument('inst-rolls-mu118', { x: 0.34, z: 0.14 })!;
    const obj = store.addSceneObject('obj-cube', { x: -0.34, z: 0.22 })!;

    // 1. Context menu opens, syncs selection, and closes cleanly
    expect(useStudioStore.getState().contextMenu).toBeNull();
    expect(useStudioStore.getState().datasheetModal).toBeNull();
    store.openContextMenu({ x: 420, y: 260, target: { kind: 'component', id: q1.id } });
    expect(useStudioStore.getState().contextMenu).toEqual({
      x: 420,
      y: 260,
      target: { kind: 'component', id: q1.id },
    });
    expect(useStudioStore.getState().selection).toEqual({ kind: 'component', id: q1.id });

    // 2. openDatasheetModal rejects nonexistent IDs, opens valid component & auto-closes contextMenu
    store.openDatasheetModal('nonexistent-id', 'pinout');
    expect(useStudioStore.getState().datasheetModal).toBeNull();

    store.openDatasheetModal(q1.id);
    expect(useStudioStore.getState().datasheetModal).toEqual({ componentId: q1.id, tab: 'datasheet' });
    expect(useStudioStore.getState().contextMenu).toBeNull();

    store.setDatasheetModalTab('pinout');
    expect(useStudioStore.getState().datasheetModal).toEqual({ componentId: q1.id, tab: 'pinout' });

    // 3. cancelActiveDraft closes contextMenu first, then datasheetModal, leaving selection intact
    store.openContextMenu({ x: 100, y: 120, target: { kind: 'component', id: q1.id } });
    store.cancelActiveDraft();
    expect(useStudioStore.getState().contextMenu).toBeNull();
    expect(useStudioStore.getState().datasheetModal).toEqual({ componentId: q1.id, tab: 'pinout' });

    store.cancelActiveDraft();
    expect(useStudioStore.getState().datasheetModal).toBeNull();
    expect(useStudioStore.getState().selection).toEqual({ kind: 'component', id: q1.id });

    // 4. Universal rotatePlacement(90) across component, module, instrument & scene-object
    store.setActiveTool('select');

    // Component
    store.setSelection({ kind: 'component', id: q1.id });
    store.rotatePlacement(90);
    expect(useStudioStore.getState().components.find((c) => c.id === q1.id)?.rotationDeg).toBe(90);

    // Module
    const prevModRot = useStudioStore.getState().modules.find((m) => m.id === bb.id)!.rotationY;
    store.setSelection({ kind: 'module', id: bb.id });
    store.rotatePlacement(90);
    expect(useStudioStore.getState().modules.find((m) => m.id === bb.id)!.rotationY).toBeCloseTo(
      prevModRot + Math.PI / 2,
      6
    );

    // Instrument
    const prevInstRot = useStudioStore.getState().instruments.find((i) => i.id === inst.id)!.rotationY;
    store.setSelection({ kind: 'instrument', id: inst.id });
    store.rotatePlacement(90);
    expect(useStudioStore.getState().instruments.find((i) => i.id === inst.id)!.rotationY).toBeCloseTo(
      prevInstRot + Math.PI / 2,
      6
    );

    // Scene Object
    const prevObjRot = useStudioStore.getState().sceneObjects.find((o) => o.id === obj.id)!.rotationY;
    store.setSelection({ kind: 'scene-object', id: obj.id });
    store.rotatePlacement(90);
    expect(useStudioStore.getState().sceneObjects.find((o) => o.id === obj.id)!.rotationY).toBeCloseTo(
      prevObjRot + Math.PI / 2,
      6
    );

    // 5. Auto-cleanup on setActiveTool, setFocusedInstrument, removeWire, removeSceneObject, removeInstrument, removeComponent, newProject
    store.openContextMenu({ x: 200, y: 200, target: { kind: 'wire', id: wire.id } });
    store.setActiveTool('wire');
    expect(useStudioStore.getState().contextMenu).toBeNull();
    store.setActiveTool('select');

    store.openContextMenu({ x: 210, y: 210, target: { kind: 'instrument', id: inst.id } });
    store.setFocusedInstrument(inst.id);
    expect(useStudioStore.getState().contextMenu).toBeNull();
    store.setFocusedInstrument(null);

    store.openContextMenu({ x: 220, y: 220, target: { kind: 'wire', id: wire.id } });
    store.removeWire(wire.id);
    expect(useStudioStore.getState().contextMenu).toBeNull();

    store.openContextMenu({ x: 230, y: 230, target: { kind: 'scene-object', id: obj.id } });
    store.removeSceneObject(obj.id);
    expect(useStudioStore.getState().contextMenu).toBeNull();

    store.openContextMenu({ x: 240, y: 240, target: { kind: 'instrument', id: inst.id } });
    store.removeInstrument(inst.id);
    expect(useStudioStore.getState().contextMenu).toBeNull();

    store.openDatasheetModal(q1.id, 'datasheet');
    store.openContextMenu({ x: 250, y: 250, target: { kind: 'component', id: q1.id } });
    store.removeComponent(q1.id);
    expect(useStudioStore.getState().contextMenu).toBeNull();
    expect(useStudioStore.getState().datasheetModal).toBeNull();

    const q2 = store.placeRigidComponent('bjt-2n2222a', bb.id, 'F30', 0)!;
    store.openDatasheetModal(q2.id, 'pinout');
    store.openContextMenu({ x: 260, y: 260, target: { kind: 'module', id: bb.id } });
    store.newProject();
    expect(useStudioStore.getState().contextMenu).toBeNull();
    expect(useStudioStore.getState().datasheetModal).toBeNull();
  });
});
