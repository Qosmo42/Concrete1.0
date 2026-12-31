import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LAB_CATALOG,
  computeBenchComponentWorldBox,
  computeBoardComponentWorldBox,
  computeBreadboardWorldBox,
  getBreadboardConfig,
  getCatalogDevice,
  getHoleWorldPosition,
  parseComponentPinEndpoint,
  type AssetManifest,
} from '../src/core';
import { countDiagonalRoutedSegments } from '../src/core/labs/flatWireRouter';
import { useStudioStore } from '../src/store/useStudioStore';
import { buildArchedWireCurve } from '../src/engine3d/WireRouter3D';
import {
  appendFlatWireSegments,
  measureFlatWireOverComponentCount,
  measureSceneWireClearances,
  resolveCableAndWireCollisions,
  routeFlatBreadboardWire,
  type Aabb3,
  type ClearanceCurveSample,
  type FlatSeg2D,
  type Point3,
  type SceneCableCurveInput,
} from '../src/engine3d/wireCollisionSolver';

const WIRE_RADIUS = 0.00054;
const BASE_CLEARANCE_Y = 0.00168;

describe('Phase 22 — Zero Fly-Over Flat Solid-Core Wires (2D Obstacle-Avoiding Side-Detour A* Router)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  it('detours around the side of a DIP IC at flat height with 0 XZ overlap instead of flying over', () => {
    const deckY = 0.0095;
    const baseY = deckY + BASE_CLEARANCE_Y;

    // 16-pin DIP IC centered across the breadboard trench directly between start (J20) and end (A20)
    const dipIc: Aabb3 = {
      id: 'cmp_dip16:ic-cd4511',
      kind: 'component',
      minX: -0.012,
      maxX: 0.012,
      minY: deckY + 0.0022,
      maxY: deckY + 0.0072,
      minZ: 0.0445,
      maxZ: 0.0555,
    };
    const board: Aabb3 = {
      id: 'bb-1',
      kind: 'module',
      minX: -0.0825,
      maxX: 0.0825,
      minY: 0,
      maxY: deckY,
      minZ: 0.022,
      maxZ: 0.078,
    };

    const res = routeFlatBreadboardWire({
      wireId: 'wire_dip_detour',
      start: { x: 0.0, y: deckY, z: 0.036 },
      end: { x: 0.0, y: deckY, z: 0.064 },
      obstacles: [board, dipIc],
      baseClearanceY: BASE_CLEARANCE_Y,
      wireRadius: WIRE_RADIUS,
    });

    const maxY = Math.max(...res.points.map((p) => p.y));
    expect(res.obstacleAvoided).toBe(true);
    expect(maxY).toBeLessThanOrEqual(baseY + 0.0025);

    const curves: ClearanceCurveSample[] = [
      { id: 'wire:wire_dip_detour', kind: 'flat-wire', radius: WIRE_RADIUS, points: res.points },
    ];
    const report = measureSceneWireClearances({ curves, obstacles: [board, dipIc] });
    expect(report.obstacleIntersections).toHaveLength(0);
    expect(report.flatOverComponentIntersections).toHaveLength(0);
    expect(measureFlatWireOverComponentCount(curves, [board, dipIc])).toBe(0);
  });

  it('uses the 2D Manhattan A* router to snake around a tall sensor + flanking ICs at flat height', () => {
    const deckY = 0.0095;
    const baseY = deckY + BASE_CLEARANCE_Y;

    // Multi-obstacle staggered chicane where every straight & 4-pt L/Z/U template intersects a component XZ box!
    const board: Aabb3 = {
      id: 'bb-1',
      kind: 'module',
      minX: -0.0825,
      maxX: 0.0825,
      minY: 0,
      maxY: deckY,
      minZ: 0.022,
      maxZ: 0.078,
    };
    const tallSensor: Aabb3 = {
      id: 'cmp_dht22:sensor-dht22',
      kind: 'component',
      minX: -0.01,
      maxX: 0.01,
      minY: deckY + 0.0022,
      maxY: deckY + 0.038, // 38 mm tall sensor body
      minZ: 0.033,
      maxZ: 0.056,
    };
    const southWingIc: Aabb3 = {
      id: 'cmp_ic_south:ic-74hc08',
      kind: 'component',
      minX: -0.032,
      maxX: -0.013,
      minY: deckY + 0.0022,
      maxY: deckY + 0.0075,
      minZ: 0.052,
      maxZ: 0.068,
    };
    const northWingIc: Aabb3 = {
      id: 'cmp_ic_north:ic-74hc90',
      kind: 'component',
      minX: 0.013,
      maxX: 0.032,
      minY: deckY + 0.0022,
      maxY: deckY + 0.0075,
      minZ: 0.033,
      maxZ: 0.049,
    };
    const obstacles: Aabb3[] = [board, tallSensor, southWingIc, northWingIc];

    const res = routeFlatBreadboardWire({
      wireId: 'wire_astar_chicane',
      start: { x: -0.022, y: deckY, z: 0.044 },
      end: { x: 0.022, y: deckY, z: 0.058 },
      obstacles,
      baseClearanceY: BASE_CLEARANCE_Y,
      wireRadius: WIRE_RADIUS,
    });

    const maxY = Math.max(...res.points.map((p) => p.y));
    expect(res.obstacleAvoided).toBe(true);
    expect(maxY).toBeLessThanOrEqual(baseY + 0.0025);

    const curves: ClearanceCurveSample[] = [
      { id: 'wire:wire_astar_chicane', kind: 'flat-wire', radius: WIRE_RADIUS, points: res.points },
    ];
    const report = measureSceneWireClearances({ curves, obstacles });
    expect(report.obstacleIntersections).toHaveLength(0);
    expect(report.flatOverComponentIntersections).toHaveLength(0);
    expect(measureFlatWireOverComponentCount(curves, obstacles)).toBe(0);
  });

  it('fans 4 parallel flat wires side-by-side around an IC with zero fly-overs and zero pair collisions', () => {
    const deckY = 0.0095;
    const baseY = deckY + BASE_CLEARANCE_Y;

    const board: Aabb3 = {
      id: 'bb-1',
      kind: 'module',
      minX: -0.0825,
      maxX: 0.0825,
      minY: 0,
      maxY: deckY,
      minZ: 0.022,
      maxZ: 0.078,
    };
    const centerIc: Aabb3 = {
      id: 'cmp_center:ic-cd4511',
      kind: 'component',
      minX: -0.011,
      maxX: 0.011,
      minY: deckY + 0.0022,
      maxY: deckY + 0.0075,
      minZ: 0.0445,
      maxZ: 0.0555,
    };
    const obstacles = [board, centerIc];

    const pitch = 0.00254;
    const busPairs = [0, 1, 2, 3].map((i) => ({
      id: `wire_bus_${i}`,
      start: { x: -0.00381 + i * pitch, y: deckY, z: 0.036 },
      end: { x: -0.00381 + i * pitch, y: deckY, z: 0.064 },
    }));
    const reservedTerminals = busPairs.flatMap((w) => [
      { x: w.start.x, z: w.start.z },
      { x: w.end.x, z: w.end.z },
    ]);

    const existingSegs: FlatSeg2D[] = [];
    const curves: ClearanceCurveSample[] = [];
    for (const w of busPairs) {
      const res = routeFlatBreadboardWire({
        wireId: w.id,
        start: w.start,
        end: w.end,
        obstacles,
        existingFlatSegments: existingSegs,
        reservedTerminals,
        baseClearanceY: BASE_CLEARANCE_Y,
        wireRadius: WIRE_RADIUS,
      });
      const maxY = Math.max(...res.points.map((p) => p.y));
      // Flat + at most crisp wire-over-wire micro-hops, NEVER flying over the IC!
      expect(maxY).toBeLessThanOrEqual(baseY + 0.0045);
      appendFlatWireSegments(res.points, WIRE_RADIUS, existingSegs);
      curves.push({ id: `wire:${w.id}`, kind: 'flat-wire', radius: WIRE_RADIUS, points: res.points });
    }

    const report = measureSceneWireClearances({ curves, obstacles });
    expect(report.obstacleIntersections).toEqual([]);
    expect(report.pairIntersections).toEqual([]);
    expect(report.flatOverComponentIntersections).toEqual([]);
  });

  it('strictly flags any flat wire flying over a component XZ footprint at any height via measureFlatWireOverComponentCount', () => {
    const comp: Aabb3 = {
      id: 'cmp_res:res-1k',
      kind: 'component',
      minX: -0.004,
      maxX: 0.004,
      minY: 0.0117,
      maxY: 0.0145,
      minZ: 0.048,
      maxZ: 0.052,
    };

    // High sky-bridge flying 20 mm above the resistor (3D gap is clear, yet 2D XZ fly-over MUST be caught!)
    const flyOverCurve: ClearanceCurveSample = {
      id: 'wire:sky_bridge',
      kind: 'flat-wire',
      radius: WIRE_RADIUS,
      points: [
        { x: -0.015, y: 0.01, z: 0.05 },
        { x: -0.015, y: 0.035, z: 0.05 },
        { x: 0.015, y: 0.035, z: 0.05 },
        { x: 0.015, y: 0.01, z: 0.05 },
      ],
    };

    const report = measureSceneWireClearances({ curves: [flyOverCurve], obstacles: [comp] });
    expect(report.obstacleIntersections).toHaveLength(0);
    expect(report.flatOverComponentIntersections).toHaveLength(1);
    expect(measureFlatWireOverComponentCount([flyOverCurve], [comp])).toBe(1);
  });

  it('routes all 34 wires of Lab #27 (Decade BCD Counter) with zero fly-overs, zero collisions, and zero vertical bus stacking', () => {
    const store = useStudioStore.getState();
    store.autoBuildLab('lab-27-decade-bcd-counter');
    store.convertAllWiresStyle('routed', true);

    const st = useStudioStore.getState();
    const modById = new Map(st.modules.map((m) => [m.id, m]));
    const bodyFloorY = getBreadboardConfig().topSurfaceY + 0.0022;

    const obstacles: Aabb3[] = [];
    for (const m of st.modules) {
      obstacles.push({
        id: m.id,
        kind: 'module',
        ...computeBreadboardWorldBox(m.kind, m.x, m.z, m.rotationY),
        minY: 0,
        maxY: getBreadboardConfig().topSurfaceY,
      });
    }
    for (const c of st.components) {
      const box = computeBoardComponentWorldBox(c.catalogId, c.pins, st.modules, c.rotationDeg);
      if (!box) continue;
      obstacles.push({
        id: c.id,
        kind: 'component',
        minX: box.minX,
        maxX: box.maxX,
        minY: Math.min(box.maxY - 0.0005, Math.max(box.minY, bodyFloorY)),
        maxY: box.maxY,
        minZ: box.minZ,
        maxZ: box.maxZ,
      });
    }

    const wireEndpoints = st.wires.map((w) => {
      const a = getHoleWorldPosition(modById.get(w.start.boardId)!, w.start.holeId)!;
      const b = getHoleWorldPosition(modById.get(w.end.boardId)!, w.end.holeId)!;
      return {
        id: w.id,
        start: { x: a[0], y: a[1], z: a[2] },
        end: { x: b[0], y: b[1], z: b[2] },
      };
    });
    const reservedTerminals = wireEndpoints.flatMap((w) => [
      { x: w.start.x, z: w.start.z },
      { x: w.end.x, z: w.end.z },
    ]);

    // Route shortest-first (matching WireRouter3D bus ordering)
    const ordered = [...wireEndpoints].sort(
      (a, b) =>
        Math.hypot(a.end.x - a.start.x, a.end.z - a.start.z) -
        Math.hypot(b.end.x - b.start.x, b.end.z - b.start.z)
    );

    const existingSegs: FlatSeg2D[] = [];
    const curves: ClearanceCurveSample[] = [];
    const horizRuns: Array<{ id: string; z: number; y: number; x0: number; x1: number }> = [];

    for (const w of ordered) {
      const res = routeFlatBreadboardWire({
        wireId: w.id,
        start: w.start,
        end: w.end,
        obstacles,
        existingFlatSegments: existingSegs,
        reservedTerminals,
        baseClearanceY: BASE_CLEARANCE_Y,
        wireRadius: WIRE_RADIUS,
      });
      appendFlatWireSegments(res.points, WIRE_RADIUS, existingSegs);
      curves.push({ id: `wire:${w.id}`, kind: 'flat-wire', radius: WIRE_RADIUS, points: res.points });
      for (let i = 0; i < res.points.length - 1; i++) {
        const p0 = res.points[i];
        const p1 = res.points[i + 1];
        if (Math.hypot(p1.x - p0.x, p1.z - p0.z) >= 0.006 && Math.abs(p1.z - p0.z) < 0.0002) {
          horizRuns.push({
            id: w.id,
            z: p0.z,
            y: (p0.y + p1.y) * 0.5,
            x0: Math.min(p0.x, p1.x),
            x1: Math.max(p0.x, p1.x),
          });
        }
      }
    }

    const report = measureSceneWireClearances({ curves, obstacles });
    expect(report.obstacleIntersections).toEqual([]);
    expect(report.pairIntersections).toEqual([]);
    expect(report.flatOverComponentIntersections).toEqual([]);

    // Zero vertically stacked coaxial parallel bus runs (> 5 mm overlap with lateral spacing < 1.12 mm)
    let stackedCoaxialCount = 0;
    for (let i = 0; i < horizRuns.length; i++) {
      for (let j = i + 1; j < horizRuns.length; j++) {
        const a = horizRuns[i];
        const b = horizRuns[j];
        if (a.id === b.id) continue;
        const ovX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        if (ovX > 0.005 && Math.abs(a.z - b.z) < WIRE_RADIUS * 2 + 0.00004) {
          stackedCoaxialCount++;
        }
      }
    }
    expect(stackedCoaxialCount).toBe(0);
  });

  it('Phase 29: rejects colliding manualWaypoints and auto-detours around components while honoring obstacle-free manualWaypoints', () => {
    const deckY = 0.0095;
    const baseY = deckY + BASE_CLEARANCE_Y;

    const board: Aabb3 = {
      id: 'bb-1',
      kind: 'module',
      minX: -0.0825,
      maxX: 0.0825,
      minY: 0,
      maxY: deckY,
      minZ: 0.022,
      maxZ: 0.078,
    };
    const elecCap: Aabb3 = {
      id: 'cmp_cap:cap-elec-1000u',
      kind: 'component',
      minX: -0.005,
      maxX: 0.005,
      minY: deckY + 0.0022,
      maxY: deckY + 0.021,
      minZ: 0.045,
      maxZ: 0.055,
    };

    // Legacy preset waypoint intentionally flying straight across the 1000uF electrolytic capacitor!
    const colliding = routeFlatBreadboardWire({
      wireId: 'wire_legacy_flyover',
      start: { x: -0.02, y: deckY, z: 0.05 },
      end: { x: 0.02, y: deckY, z: 0.05 },
      manualWaypoints: [
        { x: -0.008, z: 0.05, yOffset: 0.00285 },
        { x: 0.008, z: 0.05, yOffset: 0.00285 },
      ],
      obstacles: [board, elecCap],
      baseClearanceY: BASE_CLEARANCE_Y,
      wireRadius: WIRE_RADIUS,
    });

    expect(colliding.obstacleAvoided).toBe(true);
    expect(Math.max(...colliding.points.map((p) => p.y))).toBeLessThanOrEqual(baseY + 0.0025);
    const repColliding = measureSceneWireClearances({
      curves: [{ id: 'wire:wire_legacy_flyover', kind: 'flat-wire', radius: WIRE_RADIUS, points: colliding.points }],
      obstacles: [board, elecCap],
    });
    expect(repColliding.obstacleIntersections).toEqual([]);
    expect(repColliding.flatOverComponentIntersections).toEqual([]);

    // Obstacle-free manual waypoints in an open alley (z = 0.036) are honored verbatim!
    const clean = routeFlatBreadboardWire({
      wireId: 'wire_clean_manual',
      start: { x: -0.02, y: deckY, z: 0.05 },
      end: { x: 0.02, y: deckY, z: 0.05 },
      manualWaypoints: [
        { x: -0.02, z: 0.036, yOffset: 0 },
        { x: 0.02, z: 0.036, yOffset: 0 },
      ],
      obstacles: [board, elecCap],
      baseClearanceY: BASE_CLEARANCE_Y,
      wireRadius: WIRE_RADIUS,
    });

    expect(clean.obstacleAvoided).toBe(false);
    expect(clean.waypoints.some((wp) => Math.abs(wp.z - 0.036) < 0.0005)).toBe(true);
    expect(
      measureFlatWireOverComponentCount(
        [{ id: 'wire:wire_clean_manual', kind: 'flat-wire', radius: WIRE_RADIUS, points: clean.points }],
        [board, elecCap]
      )
    ).toBe(0);
  });

  it('Phase 29: laterally side-bows arched jumper wires around crossed 7-segment display faces with 0 obstacle intersections', () => {
    const deckY = 0.0095;
    const display7Seg: Aabb3 = {
      id: 'cmp_disp:display-7seg-5161as',
      kind: 'component',
      minX: -0.0063,
      maxX: 0.0063,
      minY: deckY + 0.0022,
      maxY: deckY + 0.011, // 20.5 mm top surface
      minZ: 0.041,
      maxZ: 0.059,
    };

    const p1 = new THREE.Vector3(-0.018, deckY, 0.05);
    const p2 = new THREE.Vector3(0.018, deckY, 0.05);
    const curve = buildArchedWireCurve(p1, p2, undefined, [display7Seg]);
    const pts = curve.getPoints(24).map((v) => ({ x: v.x, y: v.y, z: v.z }));

    // Mid-arch bows laterally outside the 5161AS display face instead of cutting straight across its digits!
    const midPt = pts[Math.floor(pts.length / 2)];
    const midInsideDisplayXZ =
      midPt.x > display7Seg.minX &&
      midPt.x < display7Seg.maxX &&
      midPt.z > display7Seg.minZ &&
      midPt.z < display7Seg.maxZ;
    expect(midInsideDisplayXZ).toBe(false);

    const solved = resolveCableAndWireCollisions({
      curves: [
        {
          id: 'wire:arched_disp',
          kind: 'arched-wire',
          points: pts,
          radius: 0.00056,
          pinStartCount: 1,
          pinEndCount: 1,
          minY: deckY + 0.013,
        },
      ],
      obstacles: [display7Seg],
      minAirGapM: 0.0018,
      obstacleGapM: 0.0022,
      maxIterations: 48,
    });
    const report = measureSceneWireClearances({
      curves: solved.curves.map((c) => ({ id: c.id, kind: 'arched-wire', radius: c.radius, points: c.points })),
      obstacles: [display7Seg],
    });
    expect(report.obstacleIntersections).toEqual([]);
  });

  it('Phase 29: audits ALL 40 labs (incl. 5-board Ben Eater Digital Clock) with 0 obstacle intersections and 0 flat fly-overs in BOTH default & converted-to-routed modes', () => {
    expect(LAB_CATALOG).toHaveLength(40);
    const bodyFloorY = getBreadboardConfig().topSurfaceY + 0.0022;
    const archedRadius = 0.00056;
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/models/asset-manifest.json'), 'utf8')
    ) as AssetManifest;
    const manifestByPath = new Map(Object.values(manifest.assets).map((e) => [e.path, e]));

    const buildSceneObstacles = (st: ReturnType<typeof useStudioStore.getState>): Aabb3[] => {
      const obs: Aabb3[] = [];
      for (const m of st.modules) {
        obs.push({
          id: m.id,
          kind: 'module',
          ...computeBreadboardWorldBox(m.kind, m.x, m.z, m.rotationY),
          minY: 0,
          maxY: getBreadboardConfig().topSurfaceY,
        });
      }
      for (const c of st.components) {
        let box = computeBoardComponentWorldBox(c.catalogId, c.pins, st.modules, c.rotationDeg);
        if (!box && c.benchPos) {
          box = computeBenchComponentWorldBox(c.catalogId, c.benchPos[0], c.benchPos[1], c.rotationDeg);
        }
        if (!box) continue;
        obs.push({
          id: `${c.id}:${c.catalogId}`,
          kind: 'component',
          minX: box.minX,
          maxX: box.maxX,
          minY: c.benchPos ? box.minY : Math.min(box.maxY - 0.0005, Math.max(box.minY, bodyFloorY)),
          maxY: box.maxY,
          minZ: box.minZ,
          maxZ: box.maxZ,
        });
      }
      return obs;
    };

    const evaluateCurrentStoreScene = (checkPairs: boolean) => {
      const st = useStudioStore.getState();
      const modById = new Map(st.modules.map((m) => [m.id, m]));
      const compById = new Map(st.components.map((c) => [c.id, c]));
      const obstacles = buildSceneObstacles(st);

      const resolveEp = (ep: { boardId: string; holeId: string }): Point3 | null => {
        const mod = modById.get(ep.boardId);
        if (mod) {
          const p = getHoleWorldPosition(mod, ep.holeId);
          if (p) return { x: p[0], y: p[1], z: p[2] };
        }
        const parsed = parseComponentPinEndpoint(ep);
        if (parsed) {
          const comp = compById.get(parsed.componentId);
          if (comp?.benchPos) {
            const dev = getCatalogDevice(comp.catalogId);
            const mEntry = dev ? manifestByPath.get(dev.glbPath) : undefined;
            const mp = mEntry?.pins?.find((p) => p.id === parsed.pinId);
            if (mp && mEntry) {
              const [lx, ly, lz] = mp.localTipPos;
              const localY = ly < 0 ? 0.0024 : ly;
              const seatY = Math.max(0, -(mEntry.boundingBox.min[1] ?? 0));
              const rotRad = (comp.rotationDeg * Math.PI) / 180;
              const cos = Math.cos(rotRad);
              const sin = Math.sin(rotRad);
              return {
                x: comp.benchPos[0] + lx * cos + lz * sin,
                y: seatY + localY,
                z: comp.benchPos[1] - lx * sin + lz * cos,
              };
            }
            return { x: comp.benchPos[0], y: 0.012, z: comp.benchPos[1] };
          }
        }
        return null;
      };

      const flatWires: Array<{
        id: string;
        start: Point3;
        end: Point3;
        waypoints?: Array<{ x: number; z: number; yOffset?: number }>;
      }> = [];
      const archedWires: Array<{ id: string; start: Point3; end: Point3; archHeightM?: number }> = [];

      for (const w of st.wires) {
        const a = resolveEp(w.start);
        const b = resolveEp(w.end);
        if (!a || !b) continue;
        if (w.style === 'routed') {
          flatWires.push({ id: w.id, start: a, end: b, waypoints: w.waypoints });
        } else {
          archedWires.push({ id: w.id, start: a, end: b, archHeightM: w.archHeightM });
        }
      }

      const curves: ClearanceCurveSample[] = [];
      if (flatWires.length > 0) {
        const reservedTerminals = flatWires.flatMap((w) => [
          { x: w.start.x, z: w.start.z },
          { x: w.end.x, z: w.end.z },
        ]);
        const ordered = [...flatWires].sort(
          (a, b) =>
            Math.hypot(a.end.x - a.start.x, a.end.z - a.start.z) -
            Math.hypot(b.end.x - b.start.x, b.end.z - b.start.z)
        );
        const existingSegs: FlatSeg2D[] = [];
        for (const w of ordered) {
          const res = routeFlatBreadboardWire({
            wireId: w.id,
            start: w.start,
            end: w.end,
            manualWaypoints: w.waypoints && w.waypoints.length > 0 ? w.waypoints : undefined,
            obstacles,
            existingFlatSegments: existingSegs,
            reservedTerminals,
            baseClearanceY: BASE_CLEARANCE_Y,
            wireRadius: WIRE_RADIUS,
          });
          appendFlatWireSegments(res.points, WIRE_RADIUS, existingSegs);
          curves.push({ id: `wire:${w.id}`, kind: 'flat-wire', radius: WIRE_RADIUS, points: res.points });
        }
      }

      if (archedWires.length > 0) {
        const archedInputs: SceneCableCurveInput[] = archedWires.map((w) => {
          const p1 = new THREE.Vector3(w.start.x, w.start.y, w.start.z);
          const p2 = new THREE.Vector3(w.end.x, w.end.y, w.end.z);
          const curve = buildArchedWireCurve(p1, p2, w.archHeightM, obstacles);
          return {
            id: `wire:${w.id}`,
            kind: 'arched-wire',
            points: curve.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z })),
            radius: archedRadius,
            pinStartCount: 1,
            pinEndCount: 1,
            minY: Math.max(p1.y, p2.y) + 0.013,
          };
        });
        const solved = resolveCableAndWireCollisions({
          curves: archedInputs,
          obstacles,
          minAirGapM: 0.0018,
          obstacleGapM: 0.0022,
          maxIterations: 48,
        });
        for (const sc of solved.curves) {
          const c = new THREE.CatmullRomCurve3(
            sc.points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
            false,
            'centripetal'
          );
          curves.push({
            id: sc.id,
            kind: 'arched-wire',
            radius: sc.radius,
            points: c.getPoints(30).map((v) => ({ x: v.x, y: v.y, z: v.z })),
          });
        }
      }

      const report = measureSceneWireClearances({ curves, obstacles });
      return {
        obs: report.obstacleIntersections,
        fly: report.flatOverComponentIntersections,
        pair: checkPairs ? report.pairIntersections : [],
      };
    };

    const failures: string[] = [];
    for (const lab of LAB_CATALOG) {
      const store = useStudioStore.getState();
      store.newProject();
      store.autoBuildLab(lab.id);

      if (lab.id === 'lab-30-digital-clock-hhmmss') {
        const stClock = useStudioStore.getState();
        expect(countDiagonalRoutedSegments(stClock.modules, stClock.wires)).toBe(0);
      }

      const defReport = evaluateCurrentStoreScene(false);
      if (defReport.obs.length > 0 || defReport.fly.length > 0) {
        const obsDetail = defReport.obs
          .slice(0, 3)
          .map(
            (o) =>
              `${o.curveId}->${o.obstacleId}(gap=${(o.minSurfaceGapM * 1000).toFixed(2)}mm pt=${o.point.x.toFixed(4)},${o.point.y.toFixed(4)},${o.point.z.toFixed(4)})`
          )
          .join(', ');
        failures.push(
          `${lab.id} [DEFAULT]: obs=${defReport.obs.length} fly=${defReport.fly.length}${obsDetail ? ` [${obsDetail}]` : ''}`
        );
      }

      store.convertAllWiresStyle('routed', true);
      const convReport = evaluateCurrentStoreScene(true);
      if (convReport.obs.length > 0 || convReport.fly.length > 0 || convReport.pair.length > 0) {
        failures.push(
          `${lab.id} [CONVERTED]: obs=${convReport.obs.length} fly=${convReport.fly.length} pair=${convReport.pair.length}`
        );
      }
    }

    expect(failures).toEqual([]);
  }, 30000);

  it('Phase 45: arched jumpers cross freely without wire-vs-wire repulsion while still clearing component obstacles', () => {
    const deckY = 0.0095;
    const archedRadius = 0.00062;

    // Part (a): Two arched jumpers crossing in an exact X at identical height over empty breadboard
    const p1a = new THREE.Vector3(-0.025, deckY, -0.015);
    const p1b = new THREE.Vector3(0.025, deckY, 0.015);
    const p2a = new THREE.Vector3(-0.025, deckY, 0.015);
    const p2b = new THREE.Vector3(0.025, deckY, -0.015);

    const curve1 = buildArchedWireCurve(p1a, p1b, 0.026, []);
    const curve2 = buildArchedWireCurve(p2a, p2b, 0.026, []);
    const pts1Before = curve1.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z }));
    const pts2Before = curve2.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z }));
    const maxY1Before = Math.max(...pts1Before.map((p) => p.y));
    const maxY2Before = Math.max(...pts2Before.map((p) => p.y));

    const crossingInputs: SceneCableCurveInput[] = [
      {
        id: 'wire:arch-cross-1',
        kind: 'arched-wire',
        points: pts1Before.map((p) => ({ ...p })),
        radius: archedRadius,
        pinStartCount: 1,
        pinEndCount: 1,
        minY: deckY + 0.013,
      },
      {
        id: 'wire:arch-cross-2',
        kind: 'arched-wire',
        points: pts2Before.map((p) => ({ ...p })),
        radius: archedRadius,
        pinStartCount: 1,
        pinEndCount: 1,
        minY: deckY + 0.013,
      },
    ];

    const crossingSolved = resolveCableAndWireCollisions({
      curves: crossingInputs,
      obstacles: [],
      minAirGapM: 0.0018,
      obstacleGapM: 0.0022,
      maxIterations: 48,
    });

    const maxY1After = Math.max(...crossingSolved.curves[0].points.map((p) => p.y));
    const maxY2After = Math.max(...crossingSolved.curves[1].points.map((p) => p.y));
    // Neither arched jumper should be artificially pushed upward by the other
    expect(Math.abs(maxY1After - maxY1Before)).toBeLessThan(0.0005);
    expect(Math.abs(maxY2After - maxY2Before)).toBeLessThan(0.0005);

    const crossingReport = measureSceneWireClearances({
      curves: crossingSolved.curves.map((c) => ({
        id: c.id,
        kind: 'arched-wire' as const,
        radius: c.radius,
        points: c.points,
      })),
      obstacles: [],
    });
    expect(crossingReport.pairIntersections).toHaveLength(0);
    expect(crossingReport.obstacleIntersections).toHaveLength(0);

    // Part (b): An arched jumper whose raw low arch passes straight through a tall component AABB
    // MUST still be cleanly repelled around/over the obstacle with 0 obstacle intersections.
    const tallCapObstacle: Aabb3 = {
      id: 'cmp_cap:cap-electrolytic-100u',
      kind: 'component',
      minX: -0.006,
      maxX: 0.006,
      minY: deckY + 0.001,
      maxY: deckY + 0.032,
      minZ: -0.006,
      maxZ: 0.006,
    };

    const obsStart = new THREE.Vector3(-0.028, deckY, 0);
    const obsEnd = new THREE.Vector3(0.028, deckY, 0);
    // Intentionally construct a low arch without pre-lifting over the obstacle so the solver must clear it
    const lowArch = buildArchedWireCurve(obsStart, obsEnd, 0.018, []);
    const lowPts = lowArch.getPoints(19).map((v) => ({ x: v.x, y: v.y, z: v.z }));

    const obsSolved = resolveCableAndWireCollisions({
      curves: [
        {
          id: 'wire:arch-over-cap',
          kind: 'arched-wire',
          points: lowPts,
          radius: archedRadius,
          pinStartCount: 1,
          pinEndCount: 1,
          minY: deckY + 0.013,
        },
      ],
      obstacles: [tallCapObstacle],
      minAirGapM: 0.0018,
      obstacleGapM: 0.0022,
      maxIterations: 48,
    });

    const obsReport = measureSceneWireClearances({
      curves: obsSolved.curves.map((c) => ({
        id: c.id,
        kind: 'arched-wire' as const,
        radius: c.radius,
        points: c.points,
      })),
      obstacles: [tallCapObstacle],
    });
    expect(obsReport.obstacleIntersections).toHaveLength(0);
    // Verify the solver actually displaced the wire out of the obstacle volume
    const maxYOverCap = Math.max(...obsSolved.curves[0].points.map((p) => p.y));
    const maxAbsZOverCap = Math.max(...obsSolved.curves[0].points.map((p) => Math.abs(p.z)));
    expect(maxYOverCap > tallCapObstacle.maxY || maxAbsZOverCap > tallCapObstacle.maxZ).toBe(true);
  });
});
