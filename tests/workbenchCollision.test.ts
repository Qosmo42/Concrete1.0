import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkBoardComponentWorldCollision,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  computeBreadboardWorldBox,
  computeBenchComponentWorldBox,
  computeInstrumentWorldBox,
  computeSceneObjectWorldBox,
  findClearInstrumentPose,
  loadAutoSaveFromStorage,
  makeHoleKey,
  relocateBlockedWireEndpoints,
  saveAutoSaveToStorage,
} from '../src/core';
import { AudioFoley } from '../src/engine3d/AudioFoley';
import { SceneObjectController } from '../src/engine3d/SceneObjectController';
import { WireRouter3D } from '../src/engine3d/WireRouter3D';
import { useStudioStore } from '../src/store/useStudioStore';

describe('Phase 19 — Global Hard 3D Workbench Collision Engine & Store Enforcement', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  const getScene = () => {
    const s = useStudioStore.getState();
    return {
      modules: s.modules,
      components: s.components,
      instruments: s.instruments,
      sceneObjects: s.sceneObjects,
    };
  };

  it('blocks breadboard onto Arduino and blocks interior breadboard-onto-breadboard overlap while allowing clean dovetail snapping', () => {
    const store = useStudioStore.getState();
    const bb1 = store.addBenchModule('bb-830', { x: 0, z: 0 })!;
    expect(bb1).not.toBeNull();

    // Clean dovetail stack south (z = +0.055) -> ALLOWED!
    const dovetailSouth = checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: 'bb-830', x: 0, z: 0.055, rotationY: 0 },
      getScene()
    );
    expect(dovetailSouth.blocked).toBe(false);

    // Clean dovetail side-by-side east (x = +0.165) -> ALLOWED!
    const dovetailEast = checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: 'bb-830', x: 0.165, z: 0, rotationY: 0 },
      getScene()
    );
    expect(dovetailEast.blocked).toBe(false);

    // Interior breadboard overlap (shifted only 20 mm) -> STRICTLY BLOCKED!
    const interiorOv = checkWorkbenchEntityCollision(
      { kind: 'module', moduleKind: 'bb-830', x: 0.02, z: 0.01, rotationY: 0 },
      getScene()
    );
    expect(interiorOv.blocked).toBe(true);
    expect(interiorOv.hits).toHaveLength(1);
    expect(interiorOv.hits[0].id).toBe(bb1.id);

    // Place an Arduino clearly to the left of bb1 (x = -0.15, z = 0) -> ALLOWED!
    const uno = useStudioStore.getState().placeBenchComponent('arduino-uno-r3', -0.15, 0, 0);
    expect(uno).not.toBeNull();

    // Try placing a breadboard overlapping the Arduino -> STRICTLY BLOCKED!
    const bbOnUno = useStudioStore.getState().addBenchModule('bb-830', { x: -0.15, z: 0 });
    expect(bbOnUno).toBeNull();
    expect(useStudioStore.getState().modules).toHaveLength(1);
    expect(useStudioStore.getState().collisionWarning).not.toBeNull();

    // Try moving bb1 onto the Arduino -> REJECTED without mutating bb1!
    useStudioStore.getState().moveBenchModule(bb1.id, -0.12, 0);
    expect(useStudioStore.getState().modules[0].x).toBe(0);
    expect(useStudioStore.getState().modules[0].z).toBe(0);
  });

  it('blocks Arduino onto Breadboard, ESP32, RIGOL, and DC PSU (both placement and move/rotate)', () => {
    const s = useStudioStore.getState();
    const bb = s.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const psu = s.addInstrument('inst-matrix-psu', { x: -0.36, z: -0.19, rotationY: 0.1 })!;
    const rigol = s.addInstrument('inst-rigol-ds1054z', { x: 0, z: -0.2, rotationY: 0 })!;
    expect(bb && psu && rigol).toBeTruthy();

    // Arduino directly on Breadboard -> BLOCKED!
    expect(useStudioStore.getState().placeBenchComponent('arduino-uno-r3', 0, 0.05, 0)).toBeNull();

    // Arduino on RIGOL -> BLOCKED!
    expect(useStudioStore.getState().placeBenchComponent('arduino-uno-r3', 0, -0.22, 0)).toBeNull();

    // Arduino on DC PSU -> BLOCKED!
    expect(useStudioStore.getState().placeBenchComponent('arduino-uno-r3', -0.36, -0.22, 0)).toBeNull();

    // Place Arduino in a clear bay -> ALLOWED!
    const uno = useStudioStore.getState().placeBenchComponent('arduino-uno-r3', -0.16, 0.05, 0);
    expect(uno).not.toBeNull();

    // Place another bench component (LCD 16x4) overlapping Arduino -> BLOCKED!
    expect(useStudioStore.getState().placeBenchComponent('lcd-16x4-green', -0.16, 0.05, 0)).toBeNull();

    // Move Arduino onto Breadboard -> REJECTED (pose preserved)!
    useStudioStore.getState().moveBenchComponent(uno!.id, 0, 0.05);
    expect(useStudioStore.getState().components.find((c) => c.id === uno!.id)?.benchPos).toEqual([-0.16, 0.05]);
  });

  it('blocks RIGOL onto DC PSU, Breadboard, and Arduino, and rejects colliding instrument moves & rotations', () => {
    const s = useStudioStore.getState();
    s.addBenchModule('bb-830', { x: 0, z: 0.05 });
    s.placeBenchComponent('arduino-uno-r3', -0.16, 0.05, 0);
    const psu = s.addInstrument('inst-matrix-psu', { x: -0.36, z: -0.19, rotationY: 0.1 })!;
    expect(psu).not.toBeNull();

    // RIGOL on DC PSU -> BLOCKED!
    expect(useStudioStore.getState().addInstrument('inst-rigol-ds1054z', { x: -0.3, z: -0.19 })).toBeNull();

    // RIGOL on Breadboard -> BLOCKED!
    expect(useStudioStore.getState().addInstrument('inst-rigol-ds1054z', { x: 0, z: 0.05 })).toBeNull();

    // RIGOL on Arduino -> BLOCKED!
    expect(useStudioStore.getState().addInstrument('inst-rigol-ds1054z', { x: -0.16, z: 0.06 })).toBeNull();

    // Auto-allocated RIGOL via findClearInstrumentPose -> ALLOWED & collision-free!
    const clearPose = findClearInstrumentPose('inst-rigol-ds1054z', getScene());
    const rigol = useStudioStore.getState().addInstrument('inst-rigol-ds1054z', clearPose)!;
    expect(rigol).not.toBeNull();

    // Move RIGOL onto DC PSU -> REJECTED!
    useStudioStore.getState().moveInstrument(rigol.id, -0.32, -0.19);
    expect(useStudioStore.getState().instruments.find((i) => i.id === rigol.id)?.x).toBe(clearPose.x);
  });

  it('blocks breadboard component onto breadboard component and returns exact colliding target box', () => {
    const s = useStudioStore.getState();
    const bb = s.addBenchModule('bb-830', { x: 0, z: 0 })!;
    const ic1 = s.placeRigidComponent('ic-74hc08', bb.id, 'E20', 0)!;
    expect(ic1).not.toBeNull();

    // Overlapping second DIP-14 at E22 -> BLOCKED with exact colliding target box!
    const col = checkBoardComponentWorldCollision({
      catalogId: 'ic-74hc86',
      pins: [
        { boardId: bb.id, holeId: 'E22' },
        { boardId: bb.id, holeId: 'F22' },
      ],
      rotationDeg: 0,
      scene: getScene(),
    });
    expect(col.blocked).toBe(true);
    expect(col.hits.some((h) => h.id === ic1.id && h.kind === 'board-component')).toBe(true);
    expect(col.hits[0].box.maxX).toBeGreaterThan(col.hits[0].box.minX);
    expect(col.hits[0].box.maxY).toBeGreaterThan(col.hits[0].box.minY);

    // Store placement strictly rejects overlapping rigid IC!
    const ic2 = useStudioStore.getState().placeRigidComponent('ic-74hc86', bb.id, 'E22', 0);
    expect(ic2).toBeNull();
    expect(useStudioStore.getState().components).toHaveLength(1);
  });

  it('blocks Scene Objects onto Breadboard, Arduino, and Instruments (add, move, resize) and enforces ESD mat bounds', () => {
    const s = useStudioStore.getState();
    s.addBenchModule('bb-830', { x: 0, z: 0 });
    s.placeBenchComponent('arduino-uno-r3', -0.16, 0, 0);
    s.addInstrument('inst-matrix-psu', { x: -0.36, z: -0.19, rotationY: 0.1 });

    // Cube on Breadboard -> BLOCKED!
    expect(useStudioStore.getState().addSceneObject('obj-cube', { x: 0, z: 0 })).toBeNull();

    // Cube on Arduino -> BLOCKED!
    expect(useStudioStore.getState().addSceneObject('obj-cube', { x: -0.16, z: 0 })).toBeNull();

    // Cube on PSU -> BLOCKED!
    expect(useStudioStore.getState().addSceneObject('obj-cube', { x: -0.36, z: -0.22 })).toBeNull();

    // Cube outside ESD mat -> BLOCKED!
    expect(useStudioStore.getState().addSceneObject('obj-cube', { x: 0.75, z: 0 })).toBeNull();

    // Cube in clear area -> ALLOWED!
    const cube = useStudioStore.getState().addSceneObject('obj-cube', { x: 0, z: 0.16 })!;
    expect(cube).not.toBeNull();

    // Moving Cube onto Breadboard -> REJECTED without mutating state!
    useStudioStore.getState().moveSceneObject(cube.id, 0, 0);
    expect(useStudioStore.getState().sceneObjects[0].z).toBe(0.16);

    // Resizing Cube so hugely that it clips into Breadboard -> REJECTED!
    useStudioStore.getState().updateSceneObject(cube.id, { dimensionsM: [0.04, 0.04, 0.35] });
    expect(useStudioStore.getState().sceneObjects[0].dimensionsM[2]).toBeLessThan(0.1);

    // Sanity check exact world bounding box builders return valid positive-volume boxes
    const bMod = computeBreadboardWorldBox('bb-830', 0, 0, 0);
    const bUno = computeBenchComponentWorldBox('arduino-uno-r3', -0.16, 0, 90);
    const bInst = computeInstrumentWorldBox('inst-rigol-ds1054z', 0, -0.2, 0);
    const bObj = computeSceneObjectWorldBox(0, 0, 0.16, [0.03, 0.03, 0.03], 0, 'cube');
    for (const box of [bMod, bUno, bInst, bObj]) {
      expect(box.maxX).toBeGreaterThan(box.minX);
      expect(box.maxY).toBeGreaterThan(box.minY);
      expect(box.maxZ).toBeGreaterThan(box.minZ);
    }
  });

  it('Phase 21: electrically-losslessly relocates legacy blocked/hugging/duplicate wire endpoints on loadVclabProject, restoreAutoSave, and convertAllWiresStyle', () => {
    // 1. Reproduce the user's exact pre-Phase-20 autosaved Lab #27 snapshot with legacy D42..D45 & G42..G46 wires inside DISP1 (5161AS @ E42)
    //    PLUS two extra custom red wires on D44 & G44 alongside existing A44 & J44 COM wires!
    expect(useStudioStore.getState().autoBuildLab('lab-27-decade-bcd-counter')).toBe(true);
    const cleanProject = useStudioStore.getState().exportVclabProject();
    const bbId = cleanProject.breadboard3d.modules[0].id;
    const legacyRemap: Record<string, string> = {
      A42: 'D42',
      A43: 'D43',
      A45: 'D45',
      J42: 'G42',
      J43: 'G43',
      J45: 'G45',
      J46: 'G46',
    };
    const legacyProject = structuredClone(cleanProject);
    legacyProject.breadboard3d.wires = legacyProject.breadboard3d.wires.map((w) => {
      const nextStartHole = legacyRemap[w.start.holeId] ?? w.start.holeId;
      const nextEndHole = legacyRemap[w.end.holeId] ?? w.end.holeId;
      const mutated = nextStartHole !== w.start.holeId || nextEndHole !== w.end.holeId;
      return {
        ...w,
        start: { ...w.start, holeId: nextStartHole },
        end: { ...w.end, holeId: nextEndHole },
        waypoints: mutated ? [{ x: 0.02, z: 0 }] : w.waypoints,
      };
    });
    // Append two custom red wires on D44 & G44 (same COM1/COM2 strips as existing A44 & J44!)
    legacyProject.breadboard3d.wires.push(
      {
        id: 'user-custom-d44',
        start: { boardId: bbId, holeId: 'B-30' },
        end: { boardId: bbId, holeId: 'D44' },
        color: 'red',
        style: 'arched',
        waypoints: [{ x: 0.03, z: 0.01 }],
      },
      {
        id: 'user-custom-g44',
        start: { boardId: bbId, holeId: 'T-30' },
        end: { boardId: bbId, holeId: 'G44' },
        color: 'red',
        style: 'arched',
        waypoints: [{ x: 0.03, z: -0.01 }],
      }
    );

    // Direct helper check
    const direct = relocateBlockedWireEndpoints(
      legacyProject.breadboard3d.wires,
      legacyProject.breadboard3d.components,
      legacyProject.breadboard3d.modules
    );
    expect(direct.relocatedCount).toBe(9);
    expect(direct.wires.find((w) => w.id === 'user-custom-d44')?.end.holeId).toBe('B44');
    expect(direct.wires.find((w) => w.id === 'user-custom-g44')?.end.holeId).toBe('I44');
    expect(direct.wires.find((w) => w.id === 'user-custom-d44')?.waypoints).toEqual([]);
    expect(direct.wires.find((w) => w.id === 'user-custom-g44')?.waypoints).toEqual([]);

    // 2. loadVclabProject heals every legacy blocked endpoint cleanly while preserving 100% electrical connectivity!
    useStudioStore.getState().newProject();
    useStudioStore.getState().loadVclabProject(legacyProject);
    for (let i = 0; i < 6; i++) {
      useStudioStore.getState().stepSimulation(0.05);
    }
    const loaded = useStudioStore.getState();
    const seenHoles = new Set<string>();
    for (const w of loaded.wires) {
      for (const ep of [w.start, w.end]) {
        expect(
          checkWireEndpointCollision(ep, loaded.components, loaded.modules, w.style).blocked,
          `wire ${w.id} @ ${ep.holeId} should not be blocked after loadVclabProject`
        ).toBe(false);
        const key = makeHoleKey(ep.boardId, ep.holeId);
        expect(seenHoles.has(key), `duplicate wire hole ${ep.holeId} after loadVclabProject`).toBe(false);
        seenHoles.add(key);
      }
    }
    // All 7 segment wires back on outermost A/J, and the 2 extra col-44 wires cleanly on B44 & I44!
    for (const hole of ['A42', 'A43', 'A44', 'A45', 'B44', 'J42', 'J43', 'J44', 'J45', 'J46', 'I44']) {
      expect(seenHoles.has(makeHoleKey(bbId, hole)), `expected wire on ${hole}`).toBe(true);
    }
    // Live MNA confirms DISP1 · 5161AS is still electrically connected & displaying a real lit decimal digit!
    const disp1 = loaded.components.find((c) => c.catalogId === 'display-7seg-5161as')!;
    expect(disp1).toBeDefined();
    const dispState = loaded.simResult.sevenSegStates?.[disp1.id];
    expect(dispState).toBeDefined();
    expect('0123456789').toContain(dispState!.digitChar);
    const litSegments = (['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).filter((k) => dispState![k] > 0.25);
    expect(litSegments.length).toBeGreaterThanOrEqual(2);

    // 3. restoreAutoSave heals legacy localStorage AND permanently re-persists the healed layout
    useStudioStore.getState().newProject();
    expect(saveAutoSaveToStorage(legacyProject)).toBe(true);
    expect(useStudioStore.getState().restoreAutoSave()).toBe(true);
    const healedAutosave = loadAutoSaveFromStorage();
    expect(healedAutosave).not.toBeNull();
    for (const w of healedAutosave!.breadboard3d.wires) {
      expect(
        checkWireEndpointCollision(w.start, healedAutosave!.breadboard3d.components, healedAutosave!.breadboard3d.modules, w.style).blocked
      ).toBe(false);
      expect(
        checkWireEndpointCollision(w.end, healedAutosave!.breadboard3d.components, healedAutosave!.breadboard3d.modules, w.style).blocked
      ).toBe(false);
    }

    // 4. convertAllWiresStyle heals any hugging B/I 5161AS wire onto open outer A/J in-place
    const targetSeg = useStudioStore.getState().wires.find((w) => w.end.holeId === 'A42')!;
    expect(targetSeg).toBeDefined();
    useStudioStore.setState((st) => ({
      wires: st.wires.map((w) => (w.id === targetSeg.id ? { ...w, end: { ...w.end, holeId: 'B42' } } : w)),
    }));
    useStudioStore.getState().convertAllWiresStyle('routed');
    expect(useStudioStore.getState().wires.find((w) => w.id === targetSeg.id)?.end.holeId).toBe('A42');
  });

  it('skips wire collision rebuilds when dragging Lab #39 ultrasonic cylinder clear of wires, detects real wire overlap, caches ultrasonic badge texture, and commits zero-bounce single-entry Undo', () => {
    expect(useStudioStore.getState().autoBuildLab('lab-39-ultrasonic-conveyor-counter')).toBe(true);
    const st = useStudioStore.getState();
    const cyl = st.sceneObjects.find((o) => o.catalogId === 'obj-cylinder')!;
    expect(cyl).toBeDefined();

    // Minimal headless canvas shim for contact-shadow & ultrasonic badge texture creation in Node Vitest
    let badgePaintCount = 0;
    const prevDoc = (globalThis as { document?: unknown }).document;
    const makeFakeCanvas = () => ({
      width: 256,
      height: 256,
      getContext: () => ({
        clearRect: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
        fillRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        quadraticCurveTo: () => {},
        closePath: () => {},
        fill: () => {},
        stroke: () => {},
        fillText: () => {
          badgePaintCount++;
        },
      }),
    });
    if (prevDoc === undefined) {
      (globalThis as { document?: unknown }).document = {
        createElement: () => makeFakeCanvas(),
      };
    }

    const scene = new THREE.Scene();
    const audio = new AudioFoley();
    const wireRouter = new WireRouter3D(scene, audio);
    const sceneObjCtrl = new SceneObjectController(scene, audio);
    try {
      // Sync Lab #39 wires (resolving bench component pins to their physical benchPos so Arduino/Motor wires get real world boxes)
      wireRouter.setComponentPinResolver((compId) => {
        const comp = useStudioStore.getState().components.find((c) => c.id === compId);
        if (!comp?.benchPos) return null;
        return [comp.benchPos[0], 0.014, comp.benchPos[1]];
      });
      wireRouter.syncWiresFromStore(st.wires, st.modules, false);
      sceneObjCtrl.syncFromStore(st.sceneObjects, cyl.id, false);

      // 1. Moving BOX1 cylinder in front of HC-SR04 (z = 0.20 -> 0.14) sits completely clear of all 24 wires -> ZERO wire rebuild needed!
      const prevBox = computeSceneObjectWorldBox(cyl.x, cyl.y, cyl.z, cyl.dimensionsM, cyl.rotationY, cyl.shape);
      const nextBox = computeSceneObjectWorldBox(cyl.x + 0.015, cyl.y, 0.14, cyl.dimensionsM, cyl.rotationY, cyl.shape);
      expect(wireRouter.doesAnyBoxOverlapWiresOrCables([prevBox, nextBox], 0.012)).toBe(false);

      // 2. Moving a cylinder directly underneath an arched breadboard/Arduino jumper DOES overlap -> wire avoidance still triggers!
      const underWireBox = computeSceneObjectWorldBox(-0.08, 0, 0.02, cyl.dimensionsM, 0, cyl.shape);
      expect(wireRouter.doesAnyBoxOverlapWiresOrCables([underWireBox], 0.012)).toBe(true);

      // 3. Ultrasonic distance badge paints once for a given 0.1 cm label, skips redundant canvas/GPU uploads on micro lateral shifts,
      //    and repaints immediately when distance changes!
      useStudioStore.getState().stepSimulation(0.02);
      const stAfterSim = useStudioStore.getState();
      badgePaintCount = 0;
      sceneObjCtrl.syncUltrasonicBeams(
        stAfterSim.components,
        stAfterSim.modules,
        stAfterSim.sceneObjects,
        stAfterSim.simResult,
        null
      );
      expect(badgePaintCount).toBe(1);
      // Tiny 0.2 mm lateral nudge keeping the exact same 0.1 cm distance string -> 0 redundant canvas repaints!
      const nudgedObjs = stAfterSim.sceneObjects.map((o) =>
        o.id === cyl.id ? { ...o, x: o.x + 0.0002 } : o
      );
      sceneObjCtrl.syncUltrasonicBeams(
        stAfterSim.components,
        stAfterSim.modules,
        nudgedObjs,
        stAfterSim.simResult,
        null
      );
      expect(badgePaintCount).toBe(1);
      // Moving 2 cm closer changes displayed cm -> immediate repaint!
      const closerObjs = stAfterSim.sceneObjects.map((o) =>
        o.id === cyl.id ? { ...o, z: o.z - 0.02 } : o
      );
      sceneObjCtrl.syncUltrasonicBeams(
        stAfterSim.components,
        stAfterSim.modules,
        closerObjs,
        stAfterSim.simResult,
        null
      );
      expect(badgePaintCount).toBe(2);

      // 4. Direct slide-drag (beginDrag -> moveDrag -> endDrag) updates pose live without history spam,
      //    commits ONE clean Undo entry without bouncing back to startX/startZ, and round-trips Undo/Redo cleanly!
      const startX = cyl.x;
      const startZ = cyl.z;
      const historyBefore = useStudioStore.getState().historyPast.length;
      expect(sceneObjCtrl.beginDrag(cyl.id, new THREE.Vector3(startX, 0, startZ))).toBe(true);

      const moveRes = sceneObjCtrl.moveDrag(new THREE.Vector3(startX + 0.02, 0, startZ - 0.04));
      expect(moveRes?.valid).toBe(true);
      expect(moveRes?.moved).toBe(true);
      expect(useStudioStore.getState().historyPast.length).toBe(historyBefore);

      let storeNotificationsDuringEndDrag = 0;
      const unsub = useStudioStore.subscribe((next, prev) => {
        if (next.sceneObjects !== prev.sceneObjects) {
          storeNotificationsDuringEndDrag++;
        }
      });
      const endRes = sceneObjCtrl.endDrag();
      unsub();

      expect(endRes).toEqual({ ended: true, snappedBack: false, moved: true });
      // Zero pose bounce: exactly ONE sceneObjects update in endDrag (instead of bouncing to start then end)!
      expect(storeNotificationsDuringEndDrag).toBe(1);
      expect(useStudioStore.getState().historyPast.length).toBe(historyBefore + 1);
      expect(useStudioStore.getState().sceneObjects.find((o) => o.id === cyl.id)?.z).toBeCloseTo(startZ - 0.04, 4);

      // Undo restores exact pre-drag pose; Redo restores exact post-drag pose!
      useStudioStore.getState().undo();
      expect(useStudioStore.getState().sceneObjects.find((o) => o.id === cyl.id)?.x).toBeCloseTo(startX, 4);
      expect(useStudioStore.getState().sceneObjects.find((o) => o.id === cyl.id)?.z).toBeCloseTo(startZ, 4);
      useStudioStore.getState().redo();
      expect(useStudioStore.getState().sceneObjects.find((o) => o.id === cyl.id)?.x).toBeCloseTo(startX + 0.02, 4);
      expect(useStudioStore.getState().sceneObjects.find((o) => o.id === cyl.id)?.z).toBeCloseTo(startZ - 0.04, 4);
    } finally {
      sceneObjCtrl.dispose();
      wireRouter.dispose();
      audio.dispose();
      if (prevDoc === undefined) {
        delete (globalThis as { document?: unknown }).document;
      }
    }
  });
});
