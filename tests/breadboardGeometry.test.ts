import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PITCH,
  computeAttachPowerRailPlacement,
  computeDovetailSnap,
  computeHoleSpanPitches,
  findNearestHoleLocal,
  findNearestHoleWorld,
  getBreadboardConfig,
  getHoleById,
  getHoleWorldPosition,
  getModuleDimensions,
  getModuleHoles,
  getStripHoles,
  resetBreadboardConfig,
  resolveRigidPinHoles,
  syncBreadboardGeometryFromManifest,
  validateTwoPinSpan,
} from '../src/core/breadboardGeometry';
import { getCatalogDevice } from '../src/core/catalog';
import type { AssetManifest } from '../src/core/contracts';
import type { BenchModule } from '../src/core/types';

describe('breadboardGeometry', () => {
  beforeEach(() => {
    resetBreadboardConfig();
  });

  it('generates exact hole counts for MB-102 830, Core 630, and Power Rail 100', () => {
    const bb830 = getModuleHoles('bb-830');
    const core630 = getModuleHoles('bb-core-630');
    const rail100 = getModuleHoles('bb-power-rail');

    expect(bb830).toHaveLength(830);
    expect(core630).toHaveLength(630);
    expect(rail100).toHaveLength(100);

    // Column 32 is dead center X = 0
    const a32 = getHoleById('bb-830', 'A32');
    const j32 = getHoleById('bb-830', 'J32');
    expect(a32).toBeDefined();
    expect(j32).toBeDefined();
    expect(a32!.localX).toBeCloseTo(0, 8);
    expect(a32!.localY).toBeCloseTo(0.0095, 8);
    expect(a32!.localZ).toBeCloseTo(0.01397, 8);
    expect(j32!.localZ).toBeCloseTo(-0.01397, 8);

    // Adjacent columns spaced by exact 2.54 mm pitch
    const a33 = getHoleById('bb-830', 'A33')!;
    expect(a33.localX - a32!.localX).toBeCloseTo(PITCH, 8);
  });

  it('maps 5-hole main strips and 50-hole power rail strips accurately', () => {
    const ae10 = getStripHoles('bb-830', 'A10');
    expect(ae10.map((h) => h.holeId).sort()).toEqual(['A10', 'B10', 'C10', 'D10', 'E10']);

    const fj10 = getStripHoles('bb-830', 'F10');
    expect(fj10.map((h) => h.holeId).sort()).toEqual(['F10', 'G10', 'H10', 'I10', 'J10']);

    const topPos = getStripHoles('bb-830', 'T+1');
    expect(topPos).toHaveLength(50);
    expect(topPos.every((h) => h.polarity === '+')).toBe(true);
  });

  it('syncs cleanly with public/models/asset-manifest.json', () => {
    const manifestPath = path.resolve(__dirname, '../public/models/asset-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as AssetManifest;

    const cfg = syncBreadboardGeometryFromManifest(manifest);
    expect(cfg.pitchM).toBeCloseTo(0.00254, 8);
    expect(cfg.topSurfaceY).toBeCloseTo(0.0095, 8);
    expect(cfg.pinPlungeY).toBeCloseTo(0.0061, 8);
    expect(cfg.core630DepthM).toBeCloseTo(0.0338, 6);
    expect(cfg.powerRailDepthM).toBeCloseTo(0.0106, 6);
    expect(cfg.coreToRailOffsetZ).toBeCloseTo(0.0222, 6);
    expect(getBreadboardConfig().widthM).toBeCloseTo(0.165, 6);
  });

  it('computes exact dovetail snapping between Core 630 and Power Rails matching MB-102 830 to 0.000 mm', () => {
    const core: BenchModule = {
      id: 'core1',
      kind: 'bb-core-630',
      catalogId: 'bb-core-630',
      label: 'BBC1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };

    // Snap power rail near north (-Z) edge of Core 630
    const snapNorth = computeDovetailSnap('bb-power-rail', 0.004, -0.020, 0, [core]);
    expect(snapNorth.snapped).toBe(true);
    expect(snapNorth.snapEdge).toBe('north');
    expect(snapNorth.x).toBeCloseTo(0, 8);
    expect(snapNorth.z).toBeCloseTo(-0.0222, 6);

    // Check that snapped standalone rail hole P+1 sits at the EXACT same world Z as bb-830 T+1!
    const snappedRail: BenchModule = {
      id: 'rail1',
      kind: 'bb-power-rail',
      catalogId: 'bb-power-rail',
      label: 'PR1',
      x: snapNorth.x,
      y: 0,
      z: snapNorth.z,
      rotationY: snapNorth.rotationY,
    };
    const full830: BenchModule = {
      id: 'bb1',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };

    const pPlusWorld = getHoleWorldPosition(snappedRail, 'P+1')!;
    const tPlusWorld = getHoleWorldPosition(full830, 'T+1')!;
    expect(pPlusWorld[0]).toBeCloseTo(tPlusWorld[0], 7);
    expect(pPlusWorld[1]).toBeCloseTo(tPlusWorld[1], 7);
    expect(pPlusWorld[2]).toBeCloseTo(tPlusWorld[2], 7);

    // Side-by-side snap between two full 830 breadboards
    const snapEast = computeDovetailSnap('bb-830', 0.160, 0.005, 0, [full830]);
    expect(snapEast.snapped).toBe(true);
    expect(snapEast.snapEdge).toBe('east');
    expect(snapEast.x).toBeCloseTo(0.165, 6);
    expect(snapEast.z).toBeCloseTo(0, 6);

    // Helper attach power rail picks north first, then south
    const attach1 = computeAttachPowerRailPlacement(core, [core], 'north');
    expect(attach1?.edge).toBe('north');
    const attach2 = computeAttachPowerRailPlacement(core, [core, snappedRail], 'north');
    expect(attach2?.edge).toBe('south');
    expect(attach2?.z).toBeCloseTo(0.0222, 6);
  });

  it('picks nearest hole accurately in local and rotated world coordinates', () => {
    const hitLocal = findNearestHoleLocal('bb-830', 0.0002, 0.0138);
    expect(hitLocal?.hole.holeId).toBe('A32');

    // Rotated 90 degrees around Y
    const modRot: BenchModule = {
      id: 'bb-rot',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0.1,
      y: 0,
      z: -0.05,
      rotationY: Math.PI / 2,
    };
    const e15World = getHoleWorldPosition(modRot, 'E15')!;
    const picked = findNearestHoleWorld([modRot], e15World[0] + 0.0003, e15World[2] - 0.0002);
    expect(picked?.hole.holeId).toBe('E15');
    expect(picked?.module.id).toBe('bb-rot');

    expect(getModuleDimensions('bb-830').widthM).toBeCloseTo(0.165, 6);
  });

  it('validates 2-pin stretch spans and detects same-strip shorts', () => {
    const bb: BenchModule = {
      id: 'bb1',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };

    expect(computeHoleSpanPitches('bb-830', 'E10', 'E16')).toBeCloseTo(6, 5);

    const validSpan = validateTwoPinSpan([bb], { boardId: 'bb1', holeId: 'E10' }, { boardId: 'bb1', holeId: 'E16' }, 2, 12);
    expect(validSpan.valid).toBe(true);
    expect(validSpan.sameStripShort).toBe(false);
    expect(validSpan.reason).toBe('ok');

    // Same hole rejected
    const sameHole = validateTwoPinSpan([bb], { boardId: 'bb1', holeId: 'E10' }, { boardId: 'bb1', holeId: 'E10' }, 2, 12);
    expect(sameHole.valid).toBe(false);
    expect(sameHole.reason).toBe('same-hole');

    // Too long rejected (>12 pitches)
    const tooLong = validateTwoPinSpan([bb], { boardId: 'bb1', holeId: 'E10' }, { boardId: 'bb1', holeId: 'E30' }, 2, 12);
    expect(tooLong.valid).toBe(false);
    expect(tooLong.reason).toBe('too-long');

    // Same 5-hole column (A10 -> E10): span = 4 pitches, flagged as same-strip short!
    const sameStrip = validateTwoPinSpan([bb], { boardId: 'bb1', holeId: 'A10' }, { boardId: 'bb1', holeId: 'E10' }, 2, 12);
    expect(sameStrip.valid).toBe(true);
    expect(sameStrip.sameStripShort).toBe(true);
    expect(sameStrip.reason).toBe('same-strip');
  });

  it('resolves rigid 3-pin TO-92 & TO-220 holes across 0/90/180/270 rotations', () => {
    const bb: BenchModule = {
      id: 'bb1',
      kind: 'bb-830',
      catalogId: 'bb-830',
      label: 'BB1',
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
    };
    const bjt = getCatalogDevice('bjt-2n2222a')!;

    // 0 deg: E=E19, B=E20, C=E21 (3 separate strips, no short)
    const r0 = resolveRigidPinHoles(bb, 'E20', bjt.pins, 0);
    expect(r0.valid).toBe(true);
    expect(r0.sameStripShort).toBe(false);
    expect(r0.mappedPins.map((p) => `${p.pinId}:${p.holeId}`)).toEqual(['E:E19', 'B:E20', 'C:E21']);

    // 180 deg: reversed columns
    const r180 = resolveRigidPinHoles(bb, 'E20', bjt.pins, 180);
    expect(r180.valid).toBe(true);
    expect(r180.sameStripShort).toBe(false);
    expect(r180.mappedPins.map((p) => `${p.pinId}:${p.holeId}`)).toEqual(['E:E21', 'B:E20', 'C:E19']);

    // 90 deg centered at C20: pins land vertically on B20, C20, D20 -> all same strip -> sameStripShort!
    const r90 = resolveRigidPinHoles(bb, 'C20', bjt.pins, 90);
    expect(r90.valid).toBe(true);
    expect(r90.sameStripShort).toBe(true);
  });
});
