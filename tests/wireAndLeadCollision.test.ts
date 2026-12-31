import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ALL_SUBTRACK_LABS,
  checkBoardComponentWorldCollision,
  checkComponentFootprintOverlap,
  checkWireEndpointCollision,
  computeBenchComponentWorldBox,
  computeBoardComponentWorldBox,
  computeBreadboardWorldBox,
  getBreadboardConfig,
  getCatalogDevice,
  getHoleWorldPosition,
  materializeLabPreset,
  relocateBlockedWireEndpoints,
  segmentIntersectsBox2D,
  segmentToSegmentDist2D,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';
import { buildArchedWireCurve } from '../src/engine3d/WireRouter3D';
import { buildBentLeadGeometry } from '../src/engine3d/componentRig/leadGeometry';
import {
  measureSceneWireClearances,
  resolveCableAndWireCollisions,
  type Aabb3,
  type Point3,
} from '../src/engine3d/wireCollisionSolver';

function ptBoxDistSq(px: number, py: number, pz: number, ob: Aabb3): number {
  const dx = px < ob.minX ? ob.minX - px : px > ob.maxX ? px - ob.maxX : 0;
  const dy = py < ob.minY ? ob.minY - py : py > ob.maxY ? py - ob.maxY : 0;
  const dz = pz < ob.minZ ? ob.minZ - pz : pz > ob.maxZ ? pz - ob.maxZ : 0;
  return dx * dx + dy * dy + dz * dz;
}

describe('2-Pin Component Lead Crossing, Radial Lead Geometry & Strict 3D Wire Obstacle Avoidance', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('strictly blocks crossing or interleaved 2-pin radial leads (LED + NTC) while allowing clean parallel & sequential placement', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    expect(bb).not.toBeNull();

    // Place a 5mm LED spanning D56 -> D59
    store.startPlacingDevice('led-red');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D56' });
    const led = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D59' });
    expect(led).not.toBeNull();

    // 1. Interleaved scissors on SAME row: NTC spanning D58 -> D61 crosses LED's right lead (D57.5 -> D59) -> MUST BE BLOCKED!
    const scissorOv = checkComponentFootprintOverlap(
      [
        { boardId: bb.id, holeId: 'D58' },
        { boardId: bb.id, holeId: 'D61' },
      ],
      'sensor-ntc-mf52',
      useStudioStore.getState().components,
      useStudioStore.getState().modules
    );
    expect(scissorOv.overlaps).toBe(true);
    expect(scissorOv.reason).toBe('lead-overlap');

    useStudioStore.getState().startPlacingDevice('sensor-ntc-mf52');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'D58' });
    expect(
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D61' })
    ).toBeNull();
    expect(useStudioStore.getState().collisionWarning?.textEn.toLowerCase()).toContain('lead');

    // 2. Diagonal X crossing: NTC spanning C57 -> E58 crosses LED span D56 -> D59 -> MUST BE BLOCKED!
    const crossCol = checkBoardComponentWorldCollision({
      catalogId: 'sensor-ntc-mf52',
      pins: [
        { boardId: bb.id, holeId: 'C57' },
        { boardId: bb.id, holeId: 'E58' },
      ],
      rotationDeg: 0,
      scene: {
        modules: useStudioStore.getState().modules,
        components: useStudioStore.getState().components,
        instruments: [],
        sceneObjects: [],
      },
    });
    expect(crossCol.blocked).toBe(true);

    // 3. Clean sequential non-overlapping placement on same row (D60 -> D62) -> ALLOWED!
    useStudioStore.getState().startPlacingDevice('sensor-ntc-mf52');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'D60' });
    const ntcClean = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D62' });
    expect(ntcClean).not.toBeNull();

    // 4. Clean parallel adjacent row (B56 -> B59) -> ALLOWED!
    useStudioStore.getState().startPlacingDevice('res-1k');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'B56' });
    const resParallel = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'B59' });
    expect(resParallel).not.toBeNull();
  });

  it('blocks a stretched 2-pin lead spearing through another component body AND blocks wire boots stabbing through radial leads', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;

    // Place LED stretched D56 -> D60 (exposed radial leads cross D57 and D59)
    store.startPlacingDevice('led-red');
    store.setTwoPinPin1({ boardId: bb.id, holeId: 'D56' });
    const led = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D60' })!;
    expect(led).not.toBeNull();

    // A wire endpoint plugged directly onto D57 (right through LED's stretched radial leg!) -> BLOCKED!
    const wireHit = checkWireEndpointCollision(
      { boardId: bb.id, holeId: 'D57' },
      useStudioStore.getState().components,
      useStudioStore.getState().modules,
      'arched'
    );
    expect(wireHit.blocked).toBe(true);

    // Relocating a legacy wire plugged at D57 moves it cleanly to an unblocked hole on the same strip (A57)!
    const healed = relocateBlockedWireEndpoints(
      [
        {
          id: 'w_legacy_radial',
          start: { boardId: bb.id, holeId: 'D57' },
          end: { boardId: bb.id, holeId: 'B-25' },
          color: 'yellow',
          style: 'arched',
          waypoints: [],
        },
      ],
      useStudioStore.getState().components,
      useStudioStore.getState().modules
    );
    expect(healed.relocatedCount).toBe(1);
    expect(healed.wires[0].start.holeId).toBe('A57');

    // Place a 5mm LED at D22..D24 (body centered at D23), then stretch a resistor whose body is
    // centered clear at C19.5 while its right metal lead spears straight through the LED dome -> BLOCKED as lead-overlap!
    useStudioStore.getState().startPlacingDevice('led-green');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'D22' });
    const led2 = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'D24' });
    expect(led2).not.toBeNull();
    const spear = checkComponentFootprintOverlap(
      [
        { boardId: bb.id, holeId: 'B15' },
        { boardId: bb.id, holeId: 'E25' },
      ],
      'res-1k',
      useStudioStore.getState().components,
      useStudioStore.getState().modules
    );
    expect(spear.overlaps).toBe(true);
    expect(spear.reason).toBe('lead-overlap');
  });

  it('keeps arched jumper wires strictly clear of adjacent tall TO-220 bodies (no false 3.76 mm collar clip)', () => {
    const deckY = getBreadboardConfig().topSurfaceY;
    const bb = {
      id: 'bb1',
      kind: 'bb-830' as const,
      catalogId: 'bb-830' as const,
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0.05,
      rotationY: 0,
    };
    const to220Box = computeBoardComponentWorldBox(
      'mosfet-irfz44n',
      [
        { boardId: 'bb1', holeId: 'E53' },
        { boardId: 'bb1', holeId: 'E54' },
        { boardId: 'bb1', holeId: 'E55' },
      ],
      [bb],
      0
    )!;
    const to220Obs: Aabb3 = {
      id: 'to220',
      kind: 'component',
      minX: to220Box.minX,
      maxX: to220Box.maxX,
      minY: deckY + 0.0022,
      maxY: to220Box.maxY,
      minZ: to220Box.minZ,
      maxZ: to220Box.maxZ,
    };

    const spans: Array<[string, string]> = [
      ['D54', 'F54'],
      ['D54', 'G52'],
      ['C54', 'F54'],
      ['C54', 'G54'],
      ['B54', 'F54'],
    ];
    for (const [h1, h2] of spans) {
      const p1 = getHoleWorldPosition(bb, h1)!;
      const p2 = getHoleWorldPosition(bb, h2)!;
      const curve = buildArchedWireCurve(
        new THREE.Vector3(p1[0], p1[1], p1[2]),
        new THREE.Vector3(p2[0], p2[1], p2[2]),
        undefined,
        [to220Obs]
      );
      const solved = resolveCableAndWireCollisions({
        curves: [
          {
            id: `w_${h1}_${h2}`,
            kind: 'arched-wire',
            points: curve.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z })),
            radius: 0.00056,
            pinStartCount: 1,
            pinEndCount: 1,
            minY: deckY + 0.013,
          },
        ],
        obstacles: [to220Obs],
        minAirGapM: 0.0018,
        obstacleGapM: 0.0022,
        maxIterations: 48,
      });

      const cat = new THREE.CatmullRomCurve3(
        solved.curves[0].points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
        false,
        'centripetal'
      );
      const sampled: Point3[] = cat.getPoints(40).map((v) => ({ x: v.x, y: v.y, z: v.z }));

      // Verify zero interior penetration against TO-220 body at every interior curve point!
      // Starting from D54 (which is only 0.19 mm in front of TO-220), the wire MUST pull outward/upward
      // (never penetrating inside the TO-220 and clearing >= 0.56 mm beyond the initial boot takeoff!).
      const startDist = Math.sqrt(ptBoxDistSq(sampled[0].x, sampled[0].y, sampled[0].z, to220Obs));
      for (let i = 1; i < sampled.length - 1; i++) {
        const pt = sampled[i];
        const distToBox = Math.sqrt(ptBoxDistSq(pt.x, pt.y, pt.z, to220Obs));
        const minAllowed = i <= 2 ? Math.min(0.00056, Math.max(0.00018, startDist)) : 0.00056;
        expect(
          distToBox,
          `span ${h1}->${h2} sample #${i} (${pt.x.toFixed(4)},${pt.y.toFixed(4)},${pt.z.toFixed(4)}) penetrated TO-220`
        ).toBeGreaterThanOrEqual(minAllowed);
      }

      const report = measureSceneWireClearances({
        curves: [{ id: `w_${h1}_${h2}`, kind: 'arched-wire', radius: 0.00056, points: sampled }],
        obstacles: [to220Obs],
      });
      expect(report.obstacleIntersections, `span ${h1}->${h2}`).toEqual([]);
    }
  });

  it('builds compact shoulder-formed radial 2-pin leads with finite non-empty geometry across short and stretched spans', () => {
    for (const targetX of [0.00127, 0.00254, 0.00508]) {
      const geo = buildBentLeadGeometry([0.00127, 0.0038, 0], targetX, false, 0.00032, 0);
      const pos = geo.getAttribute('position');
      expect(pos.count).toBeGreaterThan(30);
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
      }
      geo.dispose();
    }
  });

  it('audits ALL 88 subtrack labs for 0 component-lead crossings, 0 lead-through-body penetrations, and 0 arched/wire obstacle clips', () => {
    const issues: string[] = [];
    const deckY = getBreadboardConfig().topSurfaceY;
    const bodyFloorY = deckY + 0.0022;

    for (const lab of ALL_SUBTRACK_LABS) {
      const snap = materializeLabPreset(lab.id, lab.buildPreset());
      const modById = new Map(snap.modules.map((m) => [m.id, m]));

      // 1. Pairwise component footprint + lead overlap check across all board components
      for (let i = 0; i < snap.components.length; i++) {
        const comp = snap.components[i];
        if (comp.benchPos) continue;
        const ov = checkComponentFootprintOverlap(
          comp.pins,
          comp.catalogId,
          snap.components.slice(i + 1),
          snap.modules,
          comp.id,
          comp.rotationDeg
        );
        if (ov.overlaps) {
          issues.push(`[${lab.id}] ${comp.designator} vs ${ov.conflictingDesignator} (${ov.reason})`);
        }
      }

      // 2. Wire endpoints vs ALL 2-pin radial/axial leads
      for (const w of snap.wires) {
        for (const [slot, ep] of [
          ['start', w.start],
          ['end', w.end],
        ] as const) {
          const wCol = checkWireEndpointCollision(ep, snap.components, snap.modules, w.style);
          if (wCol.blocked) {
            issues.push(`[${lab.id}] wire ${w.id}.${slot}@${ep.holeId} hits ${wCol.hits.map((h) => h.label).join(',')}`);
          }
        }
      }

      // 3. Arched wire vs obstacle clearance audit
      const obstacles: Aabb3[] = [];
      for (const m of snap.modules) {
        obstacles.push({
          id: m.id,
          kind: 'module',
          ...computeBreadboardWorldBox(m.kind, m.x, m.z, m.rotationY),
          minY: 0,
          maxY: deckY,
        });
      }
      for (const c of snap.components) {
        let box = computeBoardComponentWorldBox(c.catalogId, c.pins, snap.modules, c.rotationDeg);
        if (!box && c.benchPos) {
          box = computeBenchComponentWorldBox(c.catalogId, c.benchPos[0], c.benchPos[1], c.rotationDeg);
        }
        if (!box) continue;
        obstacles.push({
          id: `${c.designator}:${c.catalogId}`,
          kind: 'component',
          minX: box.minX,
          maxX: box.maxX,
          minY: c.benchPos ? box.minY : Math.min(box.maxY - 0.0005, Math.max(box.minY, bodyFloorY)),
          maxY: box.maxY,
          minZ: box.minZ,
          maxZ: box.maxZ,
        });
      }

      const archedInputs = [];
      for (const w of snap.wires) {
        if (w.style === 'routed') continue;
        const m1 = modById.get(w.start.boardId);
        const m2 = modById.get(w.end.boardId);
        const p1 = m1 ? getHoleWorldPosition(m1, w.start.holeId) : null;
        const p2 = m2 ? getHoleWorldPosition(m2, w.end.holeId) : null;
        if (!p1 || !p2) continue;
        const devCheck = getCatalogDevice('bb-830');
        expect(devCheck).toBeDefined();
        const curve = buildArchedWireCurve(
          new THREE.Vector3(p1[0], p1[1], p1[2]),
          new THREE.Vector3(p2[0], p2[1], p2[2]),
          w.archHeightM,
          obstacles
        );
        archedInputs.push({
          id: `${w.id}(${w.start.holeId}->${w.end.holeId})`,
          kind: 'arched-wire' as const,
          points: curve.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z })),
          radius: 0.00056,
          pinStartCount: 1,
          pinEndCount: 1,
          minY: Math.max(p1[1], p2[1]) + 0.013,
        });
      }
      if (archedInputs.length > 0) {
        const solved = resolveCableAndWireCollisions({
          curves: archedInputs,
          obstacles,
          minAirGapM: 0.0018,
          obstacleGapM: 0.0022,
          maxIterations: 48,
        });
        const rep = measureSceneWireClearances({
          curves: solved.curves.map((sc) => ({
            id: sc.id,
            kind: 'arched-wire' as const,
            radius: sc.radius,
            points: sc.points,
          })),
          obstacles,
        });
        if (rep.obstacleIntersections.length > 0) {
          issues.push(
            `[${lab.id}] arched obs=${rep.obstacleIntersections.length} (${rep.obstacleIntersections[0].curveId}->${rep.obstacleIntersections[0].obstacleId})`
          );
        }
      }
    }

    // Sanity check exported pure geometry helpers directly
    expect(segmentToSegmentDist2D(0, 0, 1, 1, 0, 1, 1, 0)).toBe(0);
    expect(segmentIntersectsBox2D(0, 0, 2, 2, 0.5, 0.5, 1.5, 1.5)).toBe(true);
    expect(segmentIntersectsBox2D(0, 0, 0, 2, 0.5, 0.5, 1.5, 1.5)).toBe(false);

    expect(issues).toEqual([]);
  }, 60000);
});
