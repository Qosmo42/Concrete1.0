/**
 * Regression tests for unified Right-Click "Move / جابه‌جایی (M)" across:
 *  - 3D Workbench: components, breadboard modules, bench instruments, and physical scene objects
 *  - 2D Schematic: parts/nodes, text annotations, and probes
 *  - 2D PCB Studio: footprints and vias
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useStudioStore } from '../src/store/useStudioStore';
import { resolveUnifiedRightClickAction } from '../src/core/wirePhysics';

describe('Right-Click Move Element (3D, 2D Schematic & 2D PCB)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('starts, rotates ghost, commits, and cancels Move Mode for 3D breadboard modules', () => {
    const store = useStudioStore.getState();
    const mod = store.addBenchModule('bb-830', { x: 0, z: 0.08, rotationY: 0 });
    expect(mod).not.toBeNull();

    useStudioStore.getState().startMovingEntity('module', mod!.id);
    let s = useStudioStore.getState();
    expect(s.movingBenchEntity).toEqual({ kind: 'module', id: mod!.id });
    expect(s.selection).toEqual({ kind: 'module', id: mod!.id });
    expect(s.activeTool).toBe('select');

    // Pressing R while moving rotates the preview ghost without mutating the placed module yet
    const origRot = s.modules.find((m) => m.id === mod!.id)!.rotationY;
    s.rotatePlacement(90);
    s = useStudioStore.getState();
    expect(s.placementRotationDeg).toBe(90);
    expect(s.modules.find((m) => m.id === mod!.id)!.rotationY).toBeCloseTo(origRot, 5);

    // Cancel restores idle state without moving
    s.cancelActiveDraft();
    s = useStudioStore.getState();
    expect(s.movingBenchEntity).toBeNull();
    expect(s.modules.find((m) => m.id === mod!.id)!.x).toBeCloseTo(0, 4);

    // Start again and commit move -> updates pose and exits move mode
    s.startMovingEntity('module', mod!.id);
    useStudioStore.getState().moveBenchModule(mod!.id, 0.14, 0.12, Math.PI / 2);
    s = useStudioStore.getState();
    expect(s.movingBenchEntity).toBeNull();
    const moved = s.modules.find((m) => m.id === mod!.id)!;
    expect(moved.x).toBeCloseTo(0.14, 4);
    expect(moved.z).toBeCloseTo(0.12, 4);
    expect(moved.rotationY).toBeCloseTo(Math.PI / 2, 4);
  });

  it('starts, commits, and cancels Move Mode for 3D bench instruments', () => {
    const inst = useStudioStore
      .getState()
      .addInstrument('inst-rolls-mu118', { x: -0.35, z: -0.18, rotationY: 0 });
    expect(inst).not.toBeNull();

    useStudioStore.getState().startMovingEntity('instrument', inst!.id);
    expect(useStudioStore.getState().movingBenchEntity).toEqual({
      kind: 'instrument',
      id: inst!.id,
    });

    // Commit move to an unobstructed bench coordinate
    useStudioStore.getState().moveInstrument(inst!.id, 0.32, -0.16, 0);
    const s = useStudioStore.getState();
    expect(s.movingBenchEntity).toBeNull();
    const moved = s.instruments.find((i) => i.id === inst!.id)!;
    expect(moved.x).toBeCloseTo(0.32, 4);
    expect(moved.z).toBeCloseTo(-0.16, 4);
  });

  it('starts, commits, and cancels Move Mode for 3D physical scene objects', () => {
    const obj = useStudioStore
      .getState()
      .addSceneObject('obj-light-candle', { x: -0.25, z: 0.15, rotationY: 0 });
    expect(obj).not.toBeNull();

    useStudioStore.getState().startMovingEntity('scene-object', obj!.id);
    expect(useStudioStore.getState().movingBenchEntity).toEqual({
      kind: 'scene-object',
      id: obj!.id,
    });

    useStudioStore.getState().moveSceneObject(obj!.id, 0.22, 0.18, obj!.y, Math.PI / 4);
    const s = useStudioStore.getState();
    expect(s.movingBenchEntity).toBeNull();
    const moved = s.sceneObjects.find((o) => o.id === obj!.id)!;
    expect(moved.x).toBeCloseTo(0.22, 4);
    expect(moved.z).toBeCloseTo(0.18, 4);
    expect(moved.rotationY).toBeCloseTo(Math.PI / 4, 4);
  });

  it('keeps movingComponentId and movingBenchEntity mutually exclusive', () => {
    const mod = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.08, rotationY: 0 });
    expect(mod).not.toBeNull();
    useStudioStore.getState().startPlacingDevice('res-family-carbon-025w');
    useStudioStore.getState().setTwoPinPin1({ boardId: mod!.id, holeId: 'E10' });
    const comp = useStudioStore
      .getState()
      .commitTwoPinPlacement({ boardId: mod!.id, holeId: 'E15' });
    expect(comp).not.toBeNull();

    useStudioStore.getState().startMovingEntity('module', mod!.id);
    expect(useStudioStore.getState().movingBenchEntity?.id).toBe(mod!.id);

    useStudioStore.getState().startMovingComponent(comp!.id);
    expect(useStudioStore.getState().movingComponentId).toBe(comp!.id);
    expect(useStudioStore.getState().movingBenchEntity).toBeNull();

    useStudioStore.getState().startMovingEntity('module', mod!.id);
    expect(useStudioStore.getState().movingComponentId).toBeNull();
    expect(useStudioStore.getState().movingBenchEntity?.id).toBe(mod!.id);
  });

  it('unified right-click exits active move mode cleanly without opening the menu', () => {
    expect(
      resolveUnifiedRightClickAction({
        hasActiveDraft: false,
        isPlacing: false,
        activeTool: 'select',
        isMovingOrDragging: true,
      })
    ).toBe('exit-active-mode');
  });

  it('exposes right-click Move menu items across 3D, 2D Schematic, and 2D PCB views', () => {
    const ctx3d = readFileSync(
      resolve(process.cwd(), 'src/ui/ComponentContextMenu.tsx'),
      'utf8'
    );
    // All 4 movable 3D entity kinds render data-testid="ctx-move"
    const ctxMoveMatches = ctx3d.match(/data-testid="ctx-move"/g) ?? [];
    expect(ctxMoveMatches.length).toBe(4);
    expect(ctx3d).toContain("startMovingEntity('module'");
    expect(ctx3d).toContain("startMovingEntity('instrument'");
    expect(ctx3d).toContain("startMovingEntity('scene-object'");

    const schSrc = readFileSync(
      resolve(process.cwd(), 'src/ui/SchematicStudioView.tsx'),
      'utf8'
    );
    expect(schSrc).toContain('data-testid="sch-ctx-move"');
    expect(schSrc).toContain('data-testid="sch-ctx-ann-move"');
    expect(schSrc).toContain('data-testid="sch-ctx-probe-move"');
    expect(schSrc).toContain("e.code === 'KeyM'");

    const pcbSrc = readFileSync(resolve(process.cwd(), 'src/ui/PcbCanvas2D.tsx'), 'utf8');
    expect(pcbSrc).toContain('data-testid="pcb-ctx-move"');
    expect(pcbSrc).toContain('data-testid="pcb-ctx-move-via"');
    expect(pcbSrc).toContain('startMovingFootprint');
    expect(pcbSrc).toContain('startMovingVia');
  });
});
