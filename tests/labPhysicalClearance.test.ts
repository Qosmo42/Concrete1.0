import { describe, expect, it } from 'vitest';
import {
  ALL_SUBTRACK_LABS,
  checkComponentFootprintOverlap,
  checkWireEndpointCollision,
  checkWorkbenchEntityCollision,
  getCatalogDevice,
  getPhysicalMaxPinSpanCols,
  getPhysicalMinPinSpanCols,
  materializeLabPreset,
  validateTwoPinSpan,
  type WireEndpoint,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

describe('Global 3D Physical Clearance & Minimum Lead-Span Rules (All 88 Labs + Interactive Placement)', () => {
  it('blocks interactive 2-pin placement when pin span clips into component body and allows valid wide spans', () => {
    useStudioStore.getState().newProject();
    useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 });
    const store = useStudioStore.getState();
    const boardId = store.modules[0].id;

    // 1. White 5W Cement Brick (19.9 mm body -> requires >= 9 holes = 22.86 mm)
    store.startPlacingDevice('res-family-cement-5w');
    store.setTwoPinPin1({ boardId, holeId: 'C20' });
    // 6 holes (15.24 mm) -> leads would fold into the ceramic block -> MUST BE BLOCKED!
    store.updateTwoPinHover({ boardId, holeId: 'C26' });
    expect(useStudioStore.getState().twoPinDraft?.spanValid).toBe(false);
    expect(useStudioStore.getState().twoPinDraft?.reason).toBe('too-short');
    expect(store.commitTwoPinPlacement({ boardId, holeId: 'C26' })).toBeNull();
    expect(useStudioStore.getState().collisionWarning?.textFa).toContain('9');

    // 9 holes (22.86 mm) -> leads cleanly exit outside ceramic body -> ALLOWED!
    store.updateTwoPinHover({ boardId, holeId: 'C29' });
    expect(useStudioStore.getState().twoPinDraft?.spanValid).toBe(true);
    const placedCement = store.commitTwoPinPlacement({ boardId, holeId: 'C29' });
    expect(placedCement).not.toBeNull();

    // 2. Standard 1/4W Axial Resistor (7.0 mm body -> requires >= 3 holes = 7.62 mm)
    store.startPlacingDevice('res-family-metal-025w');
    store.setTwoPinPin1({ boardId, holeId: 'H10' });
    expect(store.commitTwoPinPlacement({ boardId, holeId: 'H12' })).toBeNull(); // 2 holes -> blocked
    expect(useStudioStore.getState().collisionWarning?.textFa).toContain('3');
    expect(store.commitTwoPinPlacement({ boardId, holeId: 'H13' })).not.toBeNull(); // 3 holes -> ok

    // 3. Axial DO-35 Diode (5.2 mm body -> requires >= 3 holes = 7.62 mm)
    store.startPlacingDevice('diode-1n4148');
    store.setTwoPinPin1({ boardId, holeId: 'H20' });
    expect(store.commitTwoPinPlacement({ boardId, holeId: 'H22' })).toBeNull(); // 2 holes -> blocked
    expect(store.commitTwoPinPlacement({ boardId, holeId: 'H23' })).not.toBeNull(); // 3 holes -> ok
  });

  it('audits all 88 labs for 0 tight 2-pin spans, 0 3D body overlaps, 0 wire/probe body clips, and 0 bench collisions', () => {
    const violations: string[] = [];

    for (const lab of ALL_SUBTRACK_LABS) {
      const snap = materializeLabPreset(lab.id, lab.buildPreset());
      const labErrs: string[] = [];

      // 1. Strict 2-pin span check (no leads folding inside component body!)
      for (const comp of snap.components) {
        if (comp.benchPos) continue;
        const dev = getCatalogDevice(comp.catalogId);
        if (!dev || dev.placementMode !== 'two-pin-stretch' || comp.pins.length < 2) continue;
        const minCols = Math.max(dev.minPinSpanCols ?? 1, getPhysicalMinPinSpanCols(dev.id));
        const maxCols = getPhysicalMaxPinSpanCols(dev.id, dev.maxPinSpanCols);
        const span = validateTwoPinSpan(
          snap.modules,
          { boardId: comp.pins[0].boardId, holeId: comp.pins[0].holeId },
          { boardId: comp.pins[1].boardId, holeId: comp.pins[1].holeId },
          minCols,
          maxCols
        );
        if (!span.valid) {
          labErrs.push(
            `SPAN(${comp.designator}:${comp.catalogId} ${comp.pins[0].holeId}-${comp.pins[1].holeId} span=${span.spanPitches?.toFixed(2)} need ${minCols}..${maxCols} [${span.reason}])`
          );
        }
      }

      // 2. Strict GLB-calibrated component-to-component 3D footprint & pin overlap check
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
          labErrs.push(
            `BODY(${comp.designator}:${comp.catalogId} vs ${ov.conflictingDesignator}:${ov.conflictingCatalogId} [${ov.reason} dx=${ov.overlapXM} dz=${ov.overlapZM}])`
          );
        }
      }

      // 3. Strict wire-endpoint under component body check
      for (const w of snap.wires) {
        for (const [slot, ep] of [
          ['start', w.start],
          ['end', w.end],
        ] as const) {
          const wCol = checkWireEndpointCollision(ep, snap.components, snap.modules, w.style);
          if (wCol.blocked) {
            labErrs.push(
              `WIRE(${w.id}.${slot}=${ep.holeId} hits ${wCol.hits.map((h) => h.label).join(',')})`
            );
          }
        }
      }

      // 4. Strict instrument probe under component body check
      const probeEntries: Array<[string, WireEndpoint | null | undefined]> = [
        ['PSU+', snap.psu.posTarget],
        ['PSU-', snap.psu.negTarget],
        ['PSU2+', snap.psu.ch2PosTarget],
        ['PSU2-', snap.psu.ch2NegTarget],
        ['AC_HOT', snap.acSource.hotTarget],
        ['AC_NEU', snap.acSource.neutralTarget],
        ['DMM_R', snap.multimeter.redTarget],
        ['DMM_B', snap.multimeter.blackTarget],
        ...([1, 2, 3, 4] as const).map(
          (ch) =>
            [
              `RIGOL_CH${ch}`,
              snap.rigol.channels[ch].probeTarget?.kind === 'hole'
                ? {
                    boardId: snap.rigol.channels[ch].probeTarget.boardId,
                    holeId: snap.rigol.channels[ch].probeTarget.holeId,
                  }
                : null,
            ] as [string, WireEndpoint | null]
        ),
      ];
      for (const [label, ep] of probeEntries) {
        if (!ep) continue;
        const pCol = checkWireEndpointCollision(ep, snap.components, snap.modules, 'arched');
        if (pCol.blocked) {
          labErrs.push(
            `PROBE(${label}=${ep.holeId} hits ${pCol.hits.map((h) => h.label).join(',')})`
          );
        }
      }

      // 5. Global bench entity collision check (bench components, instruments, modules, scene objects)
      const colScene = {
        modules: snap.modules,
        components: snap.components,
        instruments: snap.instruments,
        sceneObjects: snap.sceneObjects ?? [],
      };
      for (const comp of snap.components) {
        if (!comp.benchPos) continue;
        const bc = checkWorkbenchEntityCollision(
          {
            kind: 'bench-component',
            catalogId: comp.catalogId,
            x: comp.benchPos[0],
            z: comp.benchPos[1],
            rotationDeg: comp.rotationDeg ?? 0,
            excludeId: comp.id,
          },
          colScene
        );
        if (bc.blocked) {
          labErrs.push(`BENCH(${comp.designator}:${comp.catalogId} -> ${bc.reasonEn})`);
        }
      }

      if (labErrs.length > 0) {
        violations.push(`[${lab.subTrack}] ${lab.id} (${labErrs.length}):\n  - ${labErrs.join('\n  - ')}`);
      }
    }

    expect(
      violations,
      `Found physical clearance violations in ${violations.length}/${ALL_SUBTRACK_LABS.length} labs:\n${violations.join('\n')}`
    ).toHaveLength(0);
  });
});
