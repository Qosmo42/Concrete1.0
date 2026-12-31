import { describe, expect, it, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEVICE_CATALOG,
  ENABLE_LAB_AUTO_BUILD,
  LAB_CATALOG,
  checkBoardComponentWorldCollision,
  checkComponentFootprintOverlap,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  getAllCatalogDevices,
  getCatalogDevice,
  getHoleWorldPosition,
  getLabById,
  getLabsByTrack,
  getModuleHoles,
  matchesLabCatalogRequirement,
} from '../src/core';
import type { AssetManifest, AssetManifestEntry } from '../src/core/contracts';
import {
  COMPLETED_LABS_STORAGE_KEY,
  LAB_PROGRESS_STORAGE_KEY,
  useStudioStore,
} from '../src/store/useStudioStore';
import { loadLabProgressMap } from '../src/store/helpers/benchHelpers';

const MANIFEST = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../public/models/asset-manifest.json'), 'utf-8')
) as AssetManifest;
const MANIFEST_BY_FILENAME = new Map<string, AssetManifestEntry>(
  Object.values(MANIFEST.assets).map((entry) => [entry.filename, entry])
);

function isAxialManifestPart(catalogId: string): boolean {
  return (
    catalogId.startsWith('res-') ||
    catalogId.startsWith('diode-') ||
    catalogId.startsWith('fuse-') ||
    (catalogId.startsWith('ind-') && !catalogId.includes('drum') && !catalogId.includes('toroid'))
  );
}

function segDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-12) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

describe('CircuitLoft 2.0 Curated University Labs (40 Labs across 4×10 Tracks + Live MNA Verifier)', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
    useStudioStore.setState({
      activeLabId: null,
      completedLabIds: [],
      labProgressById: {},
      labModalOpen: false,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
    });
  });

  it('defines exactly 40 numbered labs across 4 university tracks + 1 Ultra project (Ben Eater 6-Digit Clock)', () => {
    expect(ENABLE_LAB_AUTO_BUILD).toBe(true);
    expect(LAB_CATALOG).toHaveLength(40);

    const ids = new Set<string>();
    const schematicIds = new Set<string>();
    const catalogIds = new Set(getAllCatalogDevices().map((d) => d.id));
    expect(DEVICE_CATALOG.length).toBeGreaterThanOrEqual(106);

    LAB_CATALOG.forEach((lab, idx) => {
      expect(lab.number).toBe(idx + 1);
      expect(ids.has(lab.id)).toBe(false);
      ids.add(lab.id);

      expect(lab.schematicId).toBe(`lab-${String(idx + 1).padStart(2, '0')}`);
      schematicIds.add(lab.schematicId);

      // Rich bilingual metadata
      expect(lab.titleFa.length).toBeGreaterThan(5);
      expect(lab.titleEn.length).toBeGreaterThan(5);
      expect(lab.theoryFa.length).toBeGreaterThan(20);
      expect(lab.theoryEn.length).toBeGreaterThan(20);
      expect(lab.stepsFa.length).toBeGreaterThanOrEqual(3);
      expect(lab.stepsEn.length).toBeGreaterThanOrEqual(3);
      expect(lab.expectedOutputFa.length).toBeGreaterThan(10);
      expect(lab.expectedOutputEn.length).toBeGreaterThan(10);

      // Every BOM item maps to a real catalog device
      expect(lab.bom.length).toBeGreaterThanOrEqual(3);
      for (const item of lab.bom) {
        expect(catalogIds.has(item.catalogId), `Lab ${lab.number} unknown BOM part ${item.catalogId}`).toBe(true);
        expect(item.qty).toBeGreaterThanOrEqual(1);
      }
    });

    expect(getLabsByTrack('analog')).toHaveLength(10);
    expect(getLabsByTrack('modules')).toHaveLength(10);
    expect(getLabsByTrack('logic')).toHaveLength(9);
    expect(getLabsByTrack('hybrid')).toHaveLength(10);
    expect(getLabsByTrack('ultra')).toHaveLength(1);
    expect(getLabsByTrack('all')).toHaveLength(40);
    expect(getLabById('lab-30-digital-clock-hhmmss')?.track).toBe('ultra');
    expect(getLabById('lab-30-digital-clock-hhmmss')?.number).toBe(40);
    expect(getLabById('lab-40-autonomous-smart-lab-capstone')?.number).toBe(39);
    expect(getLabById('ultra-8bit-s1-clock')).toBeUndefined();
    expect(getLabById('ultra-8bit-s5-computer')).toBeUndefined();
    // Legacy aliases resolve cleanly
    expect(getLabById('lab-06-rc-lowpass')?.id).toBe('lab-04-rc-lowpass');
    expect(getLabById('lab-28-esp32-ultrasonic-alarm')?.id).toBe('lab-19-esp32-ultrasonic-alarm');
  });

  it.each(LAB_CATALOG.map((lab) => [lab.number, lab.id, lab.titleEn]))(
    'Lab %i (%s — %s): Auto-Build + live MNA passes 100% with 0 pin collisions, 0 shorts and 0 burnouts',
    (_num, labId) => {
      const store = useStudioStore.getState();
      const built = store.autoBuildLab(labId);
      expect(built).toBe(true);

      // Run 10 live physics frames (0.5 s simulated thermal + transient settling)
      for (let tick = 0; tick < 10; tick++) {
        useStudioStore.getState().stepSimulation(0.05);
      }

      const state = useStudioStore.getState();

      // Verify ZERO invalid breadboard holes and ZERO component pin hole collisions!
      const validByBoard = new Map<string, Set<string>>();
      for (const m of state.modules) {
        validByBoard.set(m.id, new Set(getModuleHoles(m.kind).map((h) => h.holeId)));
      }
      const occupiedCompHoles = new Set<string>();
      for (const comp of state.components) {
        expect(comp.pins.length, `${labId} ${comp.designator} has 0 pins`).toBeGreaterThan(0);
        for (const p of comp.pins) {
          if (p.boardId === '__comp__') continue;
          const validSet = validByBoard.get(p.boardId);
          expect(validSet?.has(p.holeId), `${labId} ${comp.designator} invalid hole ${p.holeId}`).toBe(true);
          const key = `${p.boardId}:${p.holeId}`;
          expect(occupiedCompHoles.has(key), `${labId} pin collision at ${key} (${comp.designator})`).toBe(false);
          occupiedCompHoles.add(key);
        }
      }
      for (const w of state.wires) {
        if (w.start.boardId !== '__comp__') {
          expect(validByBoard.get(w.start.boardId)?.has(w.start.holeId), `${labId} invalid wire start ${w.start.holeId}`).toBe(true);
        }
        if (w.end.boardId !== '__comp__') {
          expect(validByBoard.get(w.end.boardId)?.has(w.end.holeId), `${labId} invalid wire end ${w.end.holeId}`).toBe(true);
        }
      }

      // Verify ZERO physical 3D component body overlaps across ALL breadboard parts in this lab!
      for (let i = 0; i < state.components.length; i++) {
        const comp = state.components[i];
        const ov = checkComponentFootprintOverlap(
          comp.pins,
          comp.catalogId,
          state.components.slice(i + 1),
          state.modules,
          comp.id,
          comp.rotationDeg
        );
        expect(
          ov.overlaps,
          `${labId} physical overlap: ${comp.designator} (${comp.catalogId}) vs ${ov.conflictingDesignator} (${ov.conflictingCatalogId}) [${ov.reason}, dx=${ov.overlapXM}m, dz=${ov.overlapZM}m]`
        ).toBe(false);
      }

      // Phase 19: Verify ZERO global 3D workbench entity collisions across modules, bench components, instruments, board parts & scene objects!
      const colScene = {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      };
      for (const mod of state.modules) {
        const col = checkWorkbenchEntityCollision(
          {
            kind: 'module',
            moduleKind: mod.kind,
            x: mod.x,
            z: mod.z,
            rotationY: mod.rotationY,
            excludeId: mod.id,
            snappedToModuleId: mod.attachedToId,
          },
          colScene
        );
        expect(
          col.blocked,
          `${labId} module ${mod.label} (${mod.x},${mod.z}) collision: ${col.reasonEn} [${col.hits.map((h) => h.label).join(', ')}]`
        ).toBe(false);
      }
      for (const comp of state.components) {
        if (comp.benchPos) {
          const col = checkWorkbenchEntityCollision(
            {
              kind: 'bench-component',
              catalogId: comp.catalogId,
              x: comp.benchPos[0],
              z: comp.benchPos[1],
              rotationDeg: comp.rotationDeg,
              excludeId: comp.id,
            },
            colScene
          );
          expect(
            col.blocked,
            `${labId} bench-component ${comp.designator} (${comp.catalogId} @ ${comp.benchPos.join(',')}) collision: ${col.reasonEn} [${col.hits.map((h) => h.label).join(', ')}]`
          ).toBe(false);
        } else {
          const col = checkBoardComponentWorldCollision({
            catalogId: comp.catalogId,
            pins: comp.pins,
            rotationDeg: comp.rotationDeg,
            excludeId: comp.id,
            scene: colScene,
          });
          expect(
            col.blocked,
            `${labId} board-component ${comp.designator} (${comp.catalogId}) collision: ${col.reasonEn} [${col.hits.map((h) => h.label).join(', ')}]`
          ).toBe(false);
        }
      }
      for (const inst of state.instruments) {
        const col = checkWorkbenchEntityCollision(
          {
            kind: 'instrument',
            catalogId: inst.catalogId,
            x: inst.x,
            z: inst.z,
            rotationY: inst.rotationY,
            excludeId: inst.id,
          },
          colScene
        );
        expect(
          col.blocked,
          `${labId} instrument ${inst.label} (${inst.catalogId} @ ${inst.x},${inst.z}) collision: ${col.reasonEn} [${col.hits.map((h) => h.label).join(', ')}]`
        ).toBe(false);
      }
      for (const obj of state.sceneObjects) {
        const col = checkWorkbenchEntityCollision(
          {
            kind: 'scene-object',
            x: obj.x,
            y: obj.y,
            z: obj.z,
            dimensionsM: obj.dimensionsM,
            shape: obj.shape,
            rotationY: obj.rotationY,
            excludeId: obj.id,
          },
          colScene
        );
        expect(
          col.blocked,
          `${labId} scene-object ${obj.label} (${obj.x},${obj.z}) collision: ${col.reasonEn} [${col.hits.map((h) => h.label).join(', ')}]`
        ).toBe(false);
      }

      // Phase 20: Verify ZERO covered-hole wire or instrument probe/lead endpoints across all 40 labs!
      const coveredViolations: string[] = [];
      for (const w of state.wires) {
        const sCol = checkWireEndpointCollision(w.start, state.components, state.modules, w.style);
        if (sCol.blocked) {
          coveredViolations.push(`wire(${w.start.holeId}->${w.end.holeId}) start ${w.start.holeId} blocked by ${sCol.hits.map((h) => h.label).join(',')}`);
        }
        const eCol = checkWireEndpointCollision(w.end, state.components, state.modules, w.style);
        if (eCol.blocked) {
          coveredViolations.push(`wire(${w.start.holeId}->${w.end.holeId}) end ${w.end.holeId} blocked by ${eCol.hits.map((h) => h.label).join(',')}`);
        }
      }
      const probeEntries: Array<[string, { boardId: string; holeId: string } | null | undefined]> = [
        ['PSU CH1+', state.psu.posTarget],
        ['PSU CH1-', state.psu.negTarget],
        ['PSU CH2+', state.psu.ch2PosTarget],
        ['PSU CH2-', state.psu.ch2NegTarget],
        ['AC Hot', state.acSource.hotTarget],
        ['AC Neutral', state.acSource.neutralTarget],
        ['DMM Red', state.multimeter.redTarget],
        ['DMM Black', state.multimeter.blackTarget],
      ];
      for (const ch of [1, 2, 3, 4] as const) {
        const pt = state.rigol.channels[ch].probeTarget;
        if (pt?.kind === 'hole') {
          probeEntries.push([`RIGOL CH${ch}`, { boardId: pt.boardId, holeId: pt.holeId }]);
        }
      }
      for (const [label, ep] of probeEntries) {
        if (!ep) continue;
        const pCol = checkWireEndpointCollision(ep, state.components, state.modules, 'arched');
        if (pCol.blocked) {
          coveredViolations.push(`probe ${label} @ ${ep.holeId} blocked by ${pCol.hits.map((h) => h.label).join(',')}`);
        }
      }
      expect(coveredViolations, `${labId} covered-hole endpoints`).toEqual([]);

      // Phase 21: STRICT Real-Manifest GLB Bounding-Box Clearance Audit across ALL 40 labs!
      // Reads actual Blender GLB bounds from public/models/asset-manifest.json and verifies:
      // 1) ZERO wire/probe endpoints have negative clearance (gap < 0) against ANY placed component GLB body/lead
      // 2) EVERY wire connected to a 5161AS 7-segment display column sits strictly on outermost rows A/J (gap >= +2.0 mm)!
      const modById = new Map(state.modules.map((m) => [m.id, m]));
      const manifestBoxes: Array<{
        compId: string;
        boardId: string;
        designator: string;
        catalogId: string;
        minX: number;
        maxX: number;
        minZ: number;
        maxZ: number;
        isAxial: boolean;
        p1?: [number, number];
        p2?: [number, number];
        pins: Set<string>;
      }> = [];
      for (const comp of state.components) {
        if (comp.benchPos) continue;
        const dev = getCatalogDevice(comp.catalogId);
        if (!dev?.glbPath) continue;
        const entry = MANIFEST_BY_FILENAME.get(path.basename(dev.glbPath));
        const bb = entry?.boundingBox;
        if (!bb) continue;
        const pts: Array<[number, number]> = [];
        let primaryMod = null as (typeof state.modules)[number] | null;
        const pinSet = new Set<string>();
        for (const p of comp.pins) {
          if (p.boardId === '__comp__') continue;
          pinSet.add(`${p.boardId}:${p.holeId}`);
          const m = modById.get(p.boardId);
          if (!m) continue;
          if (!primaryMod) primaryMod = m;
          const wp = getHoleWorldPosition(m, p.holeId);
          if (wp) pts.push([wp[0], wp[2]]);
        }
        if (pts.length === 0 || !primaryMod) continue;
        let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
        for (const [x, z] of pts) {
          if (x < pMinX) pMinX = x;
          if (x > pMaxX) pMaxX = x;
          if (z < pMinZ) pMinZ = z;
          if (z > pMaxZ) pMaxZ = z;
        }
        const cx = (pMinX + pMaxX) * 0.5;
        const cz = (pMinZ + pMaxZ) * 0.5;
        const isTwoPin = dev.placementMode === 'two-pin-stretch' && pts.length >= 2;
        const isAxial = isTwoPin && isAxialManifestPart(comp.catalogId);
        let lx0 = bb.min[0];
        let lx1 = bb.max[0];
        const lz0 = bb.min[2];
        const lz1 = bb.max[2];
        if (isAxial && entry.pins && entry.pins.length >= 2 && entry.pins[0].leadExitPos) {
          const halfBody = Math.abs(entry.pins[0].leadExitPos[0]);
          lx0 = -halfBody;
          lx1 = halfBody;
        }
        let yaw = primaryMod.rotationY + (comp.rotationDeg * Math.PI) / 180;
        if (isTwoPin) {
          yaw = -Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
        }
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const corners: Array<[number, number]> = [
          [lx0, lz0],
          [lx1, lz0],
          [lx1, lz1],
          [lx0, lz1],
        ];
        let wMinX = Infinity, wMaxX = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;
        for (const [lx, lz] of corners) {
          const wx = cx + lx * cos + lz * sin;
          const wz = cz - lx * sin + lz * cos;
          if (wx < wMinX) wMinX = wx;
          if (wx > wMaxX) wMaxX = wx;
          if (wz < wMinZ) wMinZ = wz;
          if (wz > wMaxZ) wMaxZ = wz;
        }
        manifestBoxes.push({
          compId: comp.id,
          boardId: primaryMod.id,
          designator: comp.designator,
          catalogId: comp.catalogId,
          minX: wMinX,
          maxX: wMaxX,
          minZ: wMinZ,
          maxZ: wMaxZ,
          isAxial,
          p1: isAxial ? pts[0] : undefined,
          p2: isAxial ? pts[1] : undefined,
          pins: pinSet,
        });
      }

      const manifestViolations: string[] = [];
      const checkManifestEndpoint = (
        tag: string,
        ep: { boardId: string; holeId: string },
        style: 'arched' | 'routed'
      ) => {
        if (ep.boardId === '__comp__') return;
        const m = modById.get(ep.boardId);
        const pos = m ? getHoleWorldPosition(m, ep.holeId) : null;
        if (!m || !pos) return;
        const hx = pos[0];
        const hz = pos[2];
        const bootHalfW = style === 'routed' ? 0.00054 : 0.00094;
        const holeKey = `${ep.boardId}:${ep.holeId}`;
        for (const b of manifestBoxes) {
          if (b.pins.has(holeKey)) {
            manifestViolations.push(`${tag} @ ${ep.holeId} shares pin hole with ${b.designator}(${b.catalogId})`);
            continue;
          }
          const dxGap = Math.max(b.minX - (hx + bootHalfW), (hx - bootHalfW) - b.maxX);
          const dzGap = Math.max(b.minZ - (hz + bootHalfW), (hz - bootHalfW) - b.maxZ);
          const boxGap = Math.max(dxGap, dzGap);
          if (boxGap < -0.00005) {
            manifestViolations.push(
              `${tag} @ ${ep.holeId} clips ${b.designator}(${b.catalogId}) real GLB (gap=${(boxGap * 1000).toFixed(2)}mm)`
            );
          } else if (b.isAxial && b.p1 && b.p2) {
            const leadGap = segDist2D(hx, hz, b.p1[0], b.p1[1], b.p2[0], b.p2[1]) - (0.00045 + bootHalfW);
            if (leadGap < -0.00005) {
              manifestViolations.push(
                `${tag} @ ${ep.holeId} clips ${b.designator}(${b.catalogId}) bent axial lead (gap=${(leadGap * 1000).toFixed(2)}mm)`
              );
            }
          }
          // Enforce wide-open outer rows A/J (gap >= +2.0 mm) for EVERY 5161AS display wire on the same board!
          if (
            b.catalogId === 'display-7seg-5161as' &&
            b.boardId === ep.boardId &&
            /^[A-J]\d+$/.test(ep.holeId) &&
            hx >= b.minX - 0.002 &&
            hx <= b.maxX + 0.002
          ) {
            const row = ep.holeId[0];
            if ((row !== 'A' && row !== 'J') || boxGap < 0.002) {
              manifestViolations.push(
                `${tag} @ ${ep.holeId} near 5161AS ${b.designator} must use outer row A/J with gap>=2mm (got row=${row}, gap=${(boxGap * 1000).toFixed(2)}mm)`
              );
            }
          }
        }
      };

      const occupiedWireOrProbeHoles = new Map<string, string>();
      const claimHole = (tag: string, ep: { boardId: string; holeId: string }) => {
        if (ep.boardId === '__comp__') return;
        const key = `${ep.boardId}:${ep.holeId}`;
        const prev = occupiedWireOrProbeHoles.get(key);
        if (prev) {
          manifestViolations.push(`${tag} shares breadboard hole ${ep.holeId} with ${prev}`);
        } else {
          occupiedWireOrProbeHoles.set(key, tag);
        }
      };
      for (const w of state.wires) {
        claimHole(`wire(${w.start.holeId}->${w.end.holeId}) start`, w.start);
        claimHole(`wire(${w.start.holeId}->${w.end.holeId}) end`, w.end);
        checkManifestEndpoint(`wire(${w.start.holeId}->${w.end.holeId}) start`, w.start, w.style);
        checkManifestEndpoint(`wire(${w.start.holeId}->${w.end.holeId}) end`, w.end, w.style);
      }
      for (const [label, ep] of probeEntries) {
        if (!ep) continue;
        claimHole(`probe ${label}`, ep);
        checkManifestEndpoint(`probe ${label}`, ep, 'arched');
      }
      expect(manifestViolations, `${labId} real-manifest GLB clearance`).toEqual([]);

      // Zero unintended breadboard short-circuit alerts (errors AND warnings — no false-positive banners!)
      expect(
        state.netlist.shortCircuits.map((s) => `${s.severity}:${s.kind}:${s.designator}(${s.holeIds.join(',')})`),
        `${labId} shortCircuits`
      ).toEqual([]);

      // Zero power source short-circuit faults
      expect(
        state.simResult.activePowerShorts,
        `${labId} power shorts: ${JSON.stringify(state.simResult.activePowerShorts)}`
      ).toHaveLength(0);

      // Zero burned-out components
      const burned = state.components.filter((c) => c.burnedOut);
      expect(
        burned.map((b) => `${b.designator}(${b.catalogId}:${b.burnReason}@${b.temperatureC?.toFixed(1)}C)`),
        `${labId} burned components`
      ).toEqual([]);

      // Live MNA lab verifier passes EVERY criterion
      const evalResult = useStudioStore.getState().evaluateActiveLab();
      expect(evalResult).not.toBeNull();
      const failedCriteria = (evalResult?.criteria ?? []).filter((c) => !c.passed);
      expect(
        failedCriteria.map((c) => `${c.id}: measured=${c.measuredText}, target=${c.targetText}`),
        `${labId} failed verification criteria`
      ).toEqual([]);
      expect(evalResult?.passed).toBe(true);

      // Marked completed automatically in store
      expect(useStudioStore.getState().completedLabIds).toContain(labId);
    }
  );

  it('supports manual startLab, modal/sheet toggles, exitLab, and completedLabIds persistence', () => {
    const store = useStudioStore.getState();
    store.openLabModal();
    expect(useStudioStore.getState().labModalOpen).toBe(true);

    store.startLab('lab-01-ohms-law');
    expect(useStudioStore.getState().activeLabId).toBe('lab-01-ohms-law');
    expect(useStudioStore.getState().labModalOpen).toBe(false);

    // On an empty bench, evaluating lab-01 must truthfully FAIL (no fake pass!)
    const failEval = useStudioStore.getState().evaluateActiveLab();
    expect(failEval?.passed).toBe(false);
    expect(useStudioStore.getState().completedLabIds).not.toContain('lab-01-ohms-law');

    store.openLabSheet();
    expect(useStudioStore.getState().labSheetOpen).toBe(true);

    // Esc closes sheet first
    store.cancelActiveDraft();
    expect(useStudioStore.getState().labSheetOpen).toBe(false);

    store.exitLab();
    expect(useStudioStore.getState().activeLabId).toBeNull();
    expect(useStudioStore.getState().lastLabEval).toBeNull();
    expect(COMPLETED_LABS_STORAGE_KEY).toBe('voltcraft-studio:completed-labs:v1');
  });

  it('Phase 17: persists per-lab progress (percent + bench snapshot), resumes saved labs cleanly, and toggles collapsible labDrawerOpen', () => {
    expect(LAB_PROGRESS_STORAGE_KEY).toBe('voltcraft_lab_progress_v2');

    const store = useStudioStore.getState();
    expect(store.labDrawerOpen).toBe(true);
    expect(store.resumeSavedLab('lab-01-ohms-law')).toBe(false);

    // Build Lab #02, collapse drawer to top pill, evaluate -> records 100% progress + snapshot
    expect(store.autoBuildLab('lab-02-led-driver')).toBe(true);
    useStudioStore.getState().setLabDrawerOpen(false);
    expect(useStudioStore.getState().labDrawerOpen).toBe(false);

    const evalPass = useStudioStore.getState().evaluateActiveLab();
    expect(evalPass?.passed).toBe(true);
    const savedPass = useStudioStore.getState().labProgressById['lab-02-led-driver'];
    expect(savedPass).toBeDefined();
    expect(savedPass.percent).toBe(100);
    expect(savedPass.passedCount).toBe(savedPass.totalCount);
    expect(savedPass.snapshot?.components.length).toBeGreaterThanOrEqual(2);

    // Partial progress save: remove LED on Lab #02 & saveActiveLabProgress -> updates snapshot & partial percent
    const ledComp = useStudioStore.getState().components.find((c) => c.catalogId === 'led-red')!;
    expect(ledComp).toBeDefined();
    useStudioStore.getState().removeComponent(ledComp.id);
    const expectedPartialCompCount = useStudioStore.getState().components.length;
    useStudioStore.getState().saveActiveLabProgress();

    const savedPartial = useStudioStore.getState().labProgressById['lab-02-led-driver'];
    expect(savedPartial.percent).toBeGreaterThanOrEqual(0);
    expect(savedPartial.percent).toBeLessThan(100);
    expect(savedPartial.snapshot?.components).toHaveLength(expectedPartialCompCount);

    // Persisted map reloads safely via getSafeStorage()
    const reloaded = loadLabProgressMap();
    expect(reloaded['lab-02-led-driver']?.percent).toBe(savedPartial.percent);

    // Exit & start clean blank project, then resumeSavedLab -> restores saved bench state & opens drawer!
    useStudioStore.getState().exitLab();
    useStudioStore.getState().newProject();
    expect(useStudioStore.getState().components).toHaveLength(0);
    expect(useStudioStore.getState().activeLabId).toBeNull();

    expect(useStudioStore.getState().resumeSavedLab('lab-02-led-driver')).toBe(true);
    const resumed = useStudioStore.getState();
    expect(resumed.activeLabId).toBe('lab-02-led-driver');
    expect(resumed.labDrawerOpen).toBe(true);
    expect(resumed.components).toHaveLength(expectedPartialCompCount);

    // Clearing lab progress removes entry cleanly
    useStudioStore.getState().clearLabProgress('lab-02-led-driver');
    expect(useStudioStore.getState().labProgressById['lab-02-led-driver']).toBeUndefined();
    expect(useStudioStore.getState().resumeSavedLab('lab-02-led-driver')).toBe(false);
  });

  it('Phase 21: enforces real-GLB boot clearances, blocks bent axial lead holes, and strips stale covered wires on resumeSavedLab', () => {
    // 1. Real-GLB footprint & bent axial lead occlusion via checkWireEndpointCollision
    const store = useStudioStore.getState();
    expect(store.autoBuildLab('lab-14-esp32-weather-oled')).toBe(true);
    const sEsp = useStudioStore.getState();
    const bbEsp = sEsp.modules[0];
    // ESP32 sits across B..I (cols 8..22); outermost rows A/J (±13.97mm) clear ±12.8mm + 0.94mm boot = +0.23mm
    expect(
      checkWireEndpointCollision({ boardId: bbEsp.id, holeId: 'A12' }, sEsp.components, sEsp.modules, 'arched').blocked
    ).toBe(false);
    expect(
      checkWireEndpointCollision({ boardId: bbEsp.id, holeId: 'J12' }, sEsp.components, sEsp.modules, 'arched').blocked
    ).toBe(false);
    // Inner rows under ESP32 PCB (C12, H12) must be strictly blocked
    expect(
      checkWireEndpointCollision({ boardId: bbEsp.id, holeId: 'C12' }, sEsp.components, sEsp.modules, 'arched').blocked
    ).toBe(true);
    expect(
      checkWireEndpointCollision({ boardId: bbEsp.id, holeId: 'H12' }, sEsp.components, sEsp.modules, 'arched').blocked
    ).toBe(true);

    // 2. Bent horizontal axial resistor lead (H5..H11) must block intermediate lead holes (H6, H10)
    useStudioStore.getState().newProject();
    const bbMod = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0 });
    expect(bbMod).not.toBeNull();
    const bbId = bbMod!.id;
    useStudioStore.getState().startPlacingDevice('res-10k');
    useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: 'H5' });
    expect(useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: 'H11' })).not.toBeNull();
    const sRes = useStudioStore.getState();
    expect(
      checkWireEndpointCollision({ boardId: bbId, holeId: 'H10' }, sRes.components, sRes.modules, 'arched').blocked
    ).toBe(true);
    expect(
      checkWireEndpointCollision({ boardId: bbId, holeId: 'H6' }, sRes.components, sRes.modules, 'arched').blocked
    ).toBe(true);
    expect(
      checkWireEndpointCollision({ boardId: bbId, holeId: 'J10' }, sRes.components, sRes.modules, 'arched').blocked
    ).toBe(false);

    // 3. Stale saved-lab snapshot guard: resumeSavedLab electrically-losslessly relocates pre-Phase-21 covered 5161AS wires
    expect(useStudioStore.getState().autoBuildLab('lab-24-bcd-7seg-decoder')).toBe(true);
    useStudioStore.getState().saveActiveLabProgress();
    const s24 = useStudioStore.getState();
    const bb24 = s24.modules[0].id;
    const cleanWireCount = s24.wires.length;
    const progress = s24.labProgressById['lab-24-bcd-7seg-decoder'];
    expect(progress?.snapshot).toBeDefined();
    // Inject a stale covered wire whose endpoint D39 sits underneath 5161AS DISP1 (anchored at E36, where A39 is already taken by seg c)
    const poisoned = {
      ...progress,
      snapshot: {
        ...progress.snapshot!,
        wires: [
          ...progress.snapshot!.wires,
          {
            id: 'stale-covered-wire',
            start: { boardId: bb24, holeId: 'G25' },
            end: { boardId: bb24, holeId: 'D39' },
            color: 'red' as const,
            style: 'arched' as const,
            waypoints: [{ x: 0.01, z: 0 }],
          },
        ],
      },
    };
    useStudioStore.setState({
      labProgressById: {
        ...s24.labProgressById,
        'lab-24-bcd-7seg-decoder': poisoned,
      },
    });
    useStudioStore.getState().exitLab();
    useStudioStore.getState().newProject();
    expect(useStudioStore.getState().resumeSavedLab('lab-24-bcd-7seg-decoder')).toBe(true);
    const resumed = useStudioStore.getState();
    const healedWire = resumed.wires.find((w) => w.id === 'stale-covered-wire');
    expect(healedWire).toBeDefined();
    expect(healedWire!.end.holeId).toBe('B39');
    expect(healedWire!.waypoints).toEqual([]);
    expect(resumed.wires).toHaveLength(cleanWireCount + 1);
    for (const w of resumed.wires) {
      expect(checkWireEndpointCollision(w.start, resumed.components, resumed.modules, w.style).blocked).toBe(false);
      expect(checkWireEndpointCollision(w.end, resumed.components, resumed.modules, w.style).blocked).toBe(false);
    }
  });

  it('Phase 28 Fix #1: matches Phase 20 adjustable passive families (±15%) & datasheet aliases across manual Lab #01 and Lab #02 builds', () => {
    // 1. Direct alias & polarity/tolerance unit assertions
    expect(matchesLabCatalogRequirement({ catalogId: 'diode-zener-5v1' }, 'diode-1n4733a')).toBe(true);
    expect(matchesLabCatalogRequirement({ catalogId: 'diode-1n4733a' }, 'diode-zener-5v1')).toBe(true);
    expect(matchesLabCatalogRequirement({ catalogId: 'mosfet-irf9540n' }, 'mosfet-irf9540')).toBe(true);
    expect(matchesLabCatalogRequirement({ catalogId: 'mosfet-irf9540' }, 'mosfet-irf9540n')).toBe(true);

    expect(
      matchesLabCatalogRequirement({ catalogId: 'cap-family-electrolytic-50v', numericValue: 100e-6 }, 'cap-elec-100u')
    ).toBe(true);
    expect(
      matchesLabCatalogRequirement({ catalogId: 'cap-family-electrolytic-50v', numericValue: 100e-6 }, 'cap-elec-1000u')
    ).toBe(false);
    expect(
      matchesLabCatalogRequirement({ catalogId: 'cap-family-ceramic-50v', numericValue: 100e-9 }, 'cap-cer-100n')
    ).toBe(true);
    expect(
      matchesLabCatalogRequirement({ catalogId: 'cap-family-ceramic-50v', numericValue: 10e-6 }, 'cap-elec-10u')
    ).toBe(false);
    expect(
      matchesLabCatalogRequirement({ catalogId: 'ind-family-drum-power', numericValue: 1e-3 }, 'ind-drum-1m')
    ).toBe(true);
    expect(
      matchesLabCatalogRequirement({ catalogId: 'ind-family-drum-power', numericValue: 1e-3 }, 'ind-axial-100u')
    ).toBe(false);

    // 2. Manual build of Lab #01 (Ohm's Law) using ONLY visible Phase 20 `res-family-carbon-025w` (1 kΩ)
    const s1 = useStudioStore.getState();
    s1.startLab('lab-01-ohms-law');
    const bb1 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0 })!;
    expect(useStudioStore.getState().addInstrument('inst-matrix-psu', { x: -0.25, z: -0.18 })).not.toBeNull();
    expect(useStudioStore.getState().addInstrument('inst-rolls-mu118', { x: 0.25, z: -0.18 })).not.toBeNull();

    useStudioStore.getState().startPlacingDevice('res-family-carbon-025w');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb1.id, holeId: 'E15' });
    const rLab1 = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb1.id, holeId: 'E20' })!;
    expect(rLab1).not.toBeNull();
    expect(rLab1.catalogId).toBe('res-family-carbon-025w');

    useStudioStore.getState().addWire({
      start: { boardId: bb1.id, holeId: 'T+12' },
      end: { boardId: bb1.id, holeId: 'A15' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    useStudioStore.getState().addWire({
      start: { boardId: bb1.id, holeId: 'B-16' },
      end: { boardId: bb1.id, holeId: 'A20' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
    if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
    useStudioStore.getState().setPsuVoltage(1, 5.0);
    useStudioStore.getState().setPsuCurrentLimit(1, 0.5);
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb1.id, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb1.id, holeId: 'B-2' });
    if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();

    if (!useStudioStore.getState().multimeter.power) useStudioStore.getState().toggleDmmPower();
    useStudioStore.getState().setDmmMode('DCV');
    useStudioStore.getState().connectDmmProbe('red', { boardId: bb1.id, holeId: 'C15' });
    useStudioStore.getState().connectDmmProbe('black', { boardId: bb1.id, holeId: 'C20' });
    useStudioStore.getState().stepSimulation(0.05);

    const eval1Pass = useStudioStore.getState().evaluateActiveLab()!;
    expect(eval1Pass.passed).toBe(true);
    expect(eval1Pass.criteria.every((c) => c.passed)).toBe(true);

    // Changing the adjustable resistor to wrong value (100 kΩ) MUST fail BOM & evaluation!
    expect(useStudioStore.getState().updateComponentValue(rLab1.id, '100k').valid).toBe(true);
    useStudioStore.getState().stepSimulation(0.05);
    const eval1Fail = useStudioStore.getState().evaluateActiveLab()!;
    expect(eval1Fail.passed).toBe(false);
    expect(eval1Fail.criteria.find((c) => c.id === 'bom')?.passed).toBe(false);

    // 3. Manual build of Lab #02 (LED Driver) using ONLY visible `res-family-carbon-025w` tuned to 330 Ω
    useStudioStore.getState().newProject();
    useStudioStore.getState().startLab('lab-02-led-driver');
    const bb2 = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0 })!;
    expect(useStudioStore.getState().addInstrument('inst-matrix-psu', { x: -0.25, z: -0.18 })).not.toBeNull();

    useStudioStore.getState().startPlacingDevice('res-family-carbon-025w', 330);
    useStudioStore.getState().setTwoPinPin1({ boardId: bb2.id, holeId: 'E14' });
    const rLab2 = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb2.id, holeId: 'E19' })!;
    expect(rLab2).not.toBeNull();

    useStudioStore.getState().startPlacingDevice('led-red');
    useStudioStore.getState().setTwoPinPin1({ boardId: bb2.id, holeId: 'D19' });
    expect(useStudioStore.getState().commitTwoPinPlacement({ boardId: bb2.id, holeId: 'D22' })).not.toBeNull();

    useStudioStore.getState().addWire({
      start: { boardId: bb2.id, holeId: 'T+11' },
      end: { boardId: bb2.id, holeId: 'A14' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    useStudioStore.getState().addWire({
      start: { boardId: bb2.id, holeId: 'B-18' },
      end: { boardId: bb2.id, holeId: 'A22' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
    if (!useStudioStore.getState().psu.power) useStudioStore.getState().togglePsuPower();
    useStudioStore.getState().setPsuVoltage(1, 5.0);
    useStudioStore.getState().setPsuCurrentLimit(1, 0.5);
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb2.id, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb2.id, holeId: 'B-2' });
    if (!useStudioStore.getState().psu.outputEnabled) useStudioStore.getState().togglePsuOutput();
    useStudioStore.getState().stepSimulation(0.05);

    const eval2Pass = useStudioStore.getState().evaluateActiveLab()!;
    expect(eval2Pass.passed).toBe(true);
    expect(eval2Pass.criteria.every((c) => c.passed)).toBe(true);
  });
});
