import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseDxfMetrics,
  parseStlMetrics,
  ISO_THREADS,
  lookupIsoThread,
  evaluateCncPocketDfm,
  computeSheetMetalBend
} from '../src/core-math.mjs';

function assertClose(actual, expected, tol = 1e-4, label = '') {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label ? label + ': ' : ''}expected ${actual} to be within ${tol} of ${expected}`
  );
}

/**
 * Helper to encode triangles into a spec-compliant Binary STL ArrayBuffer (84 + 50 * N bytes).
 */
function buildBinaryStl(triangles) {
  const triCount = triangles.length;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  view.setUint32(80, triCount, true);

  let offset = 84;
  for (const [v0, v1, v2] of triangles) {
    // Normal (recomputed by parser anyway; write 0,0,0)
    view.setFloat32(offset, 0, true); offset += 4;
    view.setFloat32(offset, 0, true); offset += 4;
    view.setFloat32(offset, 0, true); offset += 4;

    for (const v of [v0, v1, v2]) {
      view.setFloat32(offset, v[0], true); offset += 4;
      view.setFloat32(offset, v[1], true); offset += 4;
      view.setFloat32(offset, v[2], true); offset += 4;
    }
    view.setUint16(offset, 0, true); offset += 2;
  }
  return buffer;
}

/**
 * Outward-wound 10 x 10 x 10 mm cube (volume = 1000 mm^3 = 1.0 cm^3, area = 600 mm^2 = 6.0 cm^2).
 */
function makeCubeTriangles(size = 10) {
  const s = size;
  const p = [
    [0, 0, 0], // 0
    [s, 0, 0], // 1
    [s, s, 0], // 2
    [0, s, 0], // 3
    [0, 0, s], // 4
    [s, 0, s], // 5
    [s, s, s], // 6
    [0, s, s]  // 7
  ];
  return [
    // Bottom (-Z)
    [p[0], p[2], p[1]],
    [p[0], p[3], p[2]],
    // Top (+Z)
    [p[4], p[5], p[6]],
    [p[4], p[6], p[7]],
    // Front (-Y)
    [p[0], p[1], p[5]],
    [p[0], p[5], p[4]],
    // Back (+Y)
    [p[3], p[7], p[6]],
    [p[3], p[6], p[2]],
    // Left (-X)
    [p[0], p[4], p[7]],
    [p[0], p[7], p[3]],
    // Right (+X)
    [p[1], p[2], p[6]],
    [p[1], p[6], p[5]]
  ];
}

// ============================================================================
// 1. parseDxfMetrics tests
// ============================================================================

test('parseDxfMetrics computes exact net area & cut length for square plate with circular hole', () => {
  const dxf = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '4',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', 'OUTER', '90', '4', '70', '1',
    '10', '0', '20', '0',
    '10', '100', '20', '0',
    '10', '100', '20', '100',
    '10', '0', '20', '100',
    '0', 'CIRCLE', '8', 'HOLE', '10', '50', '20', '50', '40', '10',
    '0', 'ENDSEC',
    '0', 'EOF'
  ].join('\n');

  const m = parseDxfMetrics(dxf);
  assert.equal(m.entityCount, 2);
  assert.equal(m.outerContours, 1);
  assert.equal(m.innerHoles, 1);
  assert.equal(m.openSegments, 0);
  assertClose(m.netAreaMm2, 100 * 100 - Math.PI * 10 * 10, 1e-3, 'netAreaMm2');
  assertClose(m.totalCutLengthMm, 400 + 2 * Math.PI * 10, 1e-3, 'totalCutLengthMm');
  assertClose(m.bbox.width, 100, 1e-6, 'bbox.width');
  assertClose(m.bbox.height, 100, 1e-6, 'bbox.height');
});

test('parseDxfMetrics chains open LINE segments into closed loop and flags dangling open segment', () => {
  const dxf = [
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '50', '21', '0',
    '0', 'LINE', '8', '0', '10', '50', '20', '0', '11', '50', '21', '40',
    '0', 'LINE', '8', '0', '10', '50', '20', '40', '11', '0', '21', '40',
    '0', 'LINE', '8', '0', '10', '0', '20', '40', '11', '0', '21', '0',
    // Separate unclosed scribe line
    '0', 'LINE', '8', 'ETCH', '10', '10', '20', '20', '11', '30', '21', '20',
    '0', 'ENDSEC',
    '0', 'EOF'
  ].join('\n');

  const m = parseDxfMetrics(dxf);
  assert.equal(m.entityCount, 5);
  assert.equal(m.outerContours, 1);
  assert.equal(m.innerHoles, 0);
  assert.equal(m.openSegments, 1);
  assertClose(m.netAreaMm2, 2000, 1e-4, 'chained rectangle area');
  assertClose(m.totalCutLengthMm, 180 + 20, 1e-4, 'total cut length');
});

test('parseDxfMetrics supports LWPOLYLINE bulge arcs and inch unit conversion ($INSUNITS=1)', () => {
  // 2 in x 1 in pill slot (two 1 in straight segments + two 0.5 in radius semicircles, bulge = 1.0)
  const dxf = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '1',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LWPOLYLINE', '8', 'SLOT', '90', '4', '70', '1',
    '10', '0', '20', '-0.5',
    '10', '1', '20', '-0.5', '42', '1.0',
    '10', '1', '20', '0.5',
    '10', '0', '20', '0.5', '42', '1.0',
    '0', 'ENDSEC',
    '0', 'EOF'
  ].join('\n');

  const m = parseDxfMetrics(dxf);
  const s = 25.4;
  const r = 0.5 * s;
  const expectedArea = s * (2 * r) + Math.PI * r * r;
  const expectedCut = 2 * s + 2 * Math.PI * r;

  assert.equal(m.outerContours, 1);
  assert.equal(m.openSegments, 0);
  assertClose(m.bbox.width, 2 * s, 1e-2, 'pill width mm');
  assertClose(m.bbox.height, 1 * s, 1e-2, 'pill height mm');
  assertClose(m.totalCutLengthMm, expectedCut, 1e-2, 'pill perimeter mm');
  assertClose(m.netAreaMm2, expectedArea, 5.0, 'pill area mm^2');
});

// ============================================================================
// 2. parseStlMetrics tests
// ============================================================================

test('parseStlMetrics computes exact 1.0 cm^3 volume, surface area, mass, and watertightness for binary unit cube', () => {
  const cubeBuffer = buildBinaryStl(makeCubeTriangles(10));
  assert.equal(cubeBuffer.byteLength, 84 + 12 * 50);

  const m = parseStlMetrics(cubeBuffer, 2.70);
  assert.equal(m.format, 'Binary STL');
  assert.equal(m.triangleCount, 12);
  assertClose(m.volumeCm3, 1.0, 1e-5, 'volumeCm3');
  assertClose(m.surfaceAreaCm2, 6.0, 1e-5, 'surfaceAreaCm2');
  assert.equal(m.badEdges, 0);
  assert.equal(m.watertight, true);
  assertClose(m.massG, 2.70, 1e-5, 'massG Al6061');
  assertClose(m.bbox.dx, 10, 1e-5);
  assertClose(m.bbox.dy, 10, 1e-5);
  assertClose(m.bbox.dz, 10, 1e-5);

  // Verify Uint8Array view with non-zero byteOffset works cleanly
  const padded = new Uint8Array(cubeBuffer.byteLength + 16);
  padded.set(new Uint8Array(cubeBuffer), 8);
  const slicedView = padded.subarray(8, 8 + cubeBuffer.byteLength);
  const mSteel = parseStlMetrics(slicedView, 8.00);
  assert.equal(mSteel.watertight, true);
  assertClose(mSteel.massG, 8.00, 1e-5, 'massG SS304');
});

test('parseStlMetrics detects non-watertight open-face binary STL mesh', () => {
  const openTris = makeCubeTriangles(10).slice(0, 11); // remove 1 triangle to create open hole
  const openBuffer = buildBinaryStl(openTris);

  const m = parseStlMetrics(openBuffer);
  assert.equal(m.format, 'Binary STL');
  assert.equal(m.triangleCount, 11);
  assert.equal(m.watertight, false);
  assert.ok(m.badEdges >= 3, `expected at least 3 open half-edges, got ${m.badEdges}`);
});

test('parseStlMetrics parses ASCII STL string and validates watertightness', () => {
  const tris = makeCubeTriangles(20); // 20 mm cube = 8.0 cm^3, 24.0 cm^2
  const lines = ['solid cube'];
  for (const [v0, v1, v2] of tris) {
    lines.push('  facet normal 0 0 0');
    lines.push('    outer loop');
    lines.push(`      vertex ${v0[0]} ${v0[1]} ${v0[2]}`);
    lines.push(`      vertex ${v1[0]} ${v1[1]} ${v1[2]}`);
    lines.push(`      vertex ${v2[0]} ${v2[1]} ${v2[2]}`);
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push('endsolid cube');

  const m = parseStlMetrics(lines.join('\n'), 1.24);
  assert.equal(m.format, 'ASCII STL');
  assert.equal(m.triangleCount, 12);
  assertClose(m.volumeCm3, 8.0, 1e-5, 'ASCII cube volume');
  assertClose(m.surfaceAreaCm2, 24.0, 1e-5, 'ASCII cube area');
  assert.equal(m.badEdges, 0);
  assert.equal(m.watertight, true);
  assertClose(m.massG, 8.0 * 1.24, 1e-5, 'ASCII cube PLA mass');
});

// ============================================================================
// 3. ISO_THREADS & lookupIsoThread tests
// ============================================================================

test('lookupIsoThread returns exact ISO 261/273/4762 values for M6 and M3 (coarse & fine)', () => {
  assert.ok(Array.isArray(ISO_THREADS) && ISO_THREADS.length >= 19);

  const m6 = lookupIsoThread('M6x1.0');
  assert.ok(m6);
  assert.equal(m6.d, 6.0);
  assert.equal(m6.p, 1.0);
  assert.equal(m6.cutTap, 5.0);
  assert.equal(m6.formTap, 5.55);
  assert.equal(m6.clear.close, 6.4);
  assert.equal(m6.clear.medium, 6.6);
  assert.equal(m6.clear.free, 7.0);
  assert.equal(m6.shcsHead, 10.0);
  assert.equal(m6.cboreD, 11.0);
  assert.equal(m6.cboreH, 6.4);

  // Shorthand & case-insensitive lookup
  assert.deepEqual(lookupIsoThread('m6'), m6);
  assert.deepEqual(lookupIsoThread('M6 × 1.0'), m6);

  const m3 = lookupIsoThread('M3');
  assert.ok(m3);
  assert.equal(m3.id, 'M3x0.5');
  assert.equal(m3.cutTap, 2.5);
  assert.equal(m3.formTap, 2.8);
  assert.equal(m3.clear.close, 3.2);
  assert.equal(m3.clear.medium, 3.4);
  assert.equal(m3.clear.free, 3.6);
  assert.equal(m3.cboreD, 6.5);
  assert.equal(m3.cboreH, 3.4);

  // Fine pitch lookup
  const m6Fine = lookupIsoThread('M6x0.75');
  assert.ok(m6Fine);
  assert.equal(m6Fine.series, 'Fine');
  assert.equal(m6Fine.cutTap, 5.25);

  // Unknown size returns null
  assert.equal(lookupIsoThread('M99x4.0'), null);
});

// ============================================================================
// 4. evaluateCncPocketDfm tests
// ============================================================================

test('evaluateCncPocketDfm passes standard 3-axis aluminum pocket and flags thin-plate vacuum workholding', () => {
  const healthy = evaluateCncPocketDfm({
    material: 'al6061',
    pocketDepthMm: 12,
    cornerRadiusMm: 3.0,
    wallThicknessMm: 2.0,
    plateThicknessMm: 18
  });
  assertClose(healthy.ldRatio, 2.0, 1e-6);
  assertClose(healthy.recommendedMinCornerR, 2.2, 1e-6);
  assert.equal(healthy.wallStatus, 'pass');
  assert.equal(healthy.workholding, 'Standard CNC Vise');
  assert.equal(healthy.vacuumRequired, false);
  assert.equal(healthy.verdict, 'pass');

  // Thin plate (<= 3.0 mm) triggers vacuum table / fixture plate flag
  const thinPlate = evaluateCncPocketDfm({
    material: 'al6061',
    pocketDepthMm: 1.5,
    cornerRadiusMm: 2.0,
    wallThicknessMm: 2.0,
    plateThicknessMm: 2.0
  });
  assert.equal(thinPlate.vacuumRequired, true);
  assert.match(thinPlate.workholding, /Vacuum/i);
  assert.equal(thinPlate.verdict, 'warn');

  // Deep small-radius pocket + ultra-thin wall fails DFM
  const deepChatter = evaluateCncPocketDfm({
    material: 'steel',
    pocketDepthMm: 36,
    cornerRadiusMm: 2.0,
    wallThicknessMm: 0.5,
    plateThicknessMm: 45
  });
  assertClose(deepChatter.ldRatio, 9.0, 1e-6);
  assertClose(deepChatter.recommendedMinCornerR, 6.2, 1e-6);
  assert.equal(deepChatter.wallStatus, 'fail');
  assert.equal(deepChatter.verdict, 'fail');
});

// ============================================================================
// 5. computeSheetMetalBend tests
// ============================================================================

test('computeSheetMetalBend computes exact 90-degree bend allowance, deduction, setback, and flat blank', () => {
  const b = computeSheetMetalBend({
    thicknessMm: 2.0,
    insideRadiusMm: 2.0,
    angleDeg: 90,
    kFactor: 0.38,
    flangeAMm: 40,
    flangeBMm: 30
  });

  const expectedBA = (Math.PI / 2) * (2.0 + 0.38 * 2.0); // 4.33539786...
  const expectedOSSB = Math.tan(Math.PI / 4) * (2.0 + 2.0); // 4.0
  const expectedBD = 2 * expectedOSSB - expectedBA; // 3.66460213...
  const expectedFlat = 40 + 30 - expectedBD; // 66.33539786...

  assertClose(b.bendAllowanceMm, expectedBA, 1e-6, 'bendAllowanceMm');
  assertClose(b.outsideSetbackMm, expectedOSSB, 1e-6, 'outsideSetbackMm');
  assertClose(b.bendDeductionMm, expectedBD, 1e-6, 'bendDeductionMm');
  assertClose(b.flatBlankMm, expectedFlat, 1e-6, 'flatBlankMm');
  assertClose(b.minFlangeMm, 10.0, 1e-6, 'minFlangeMm');
  assert.equal(b.flangeOk, true);
  assert.equal(b.bendRadiusOk, true);

  // Short flange + tight inside radius warning flags
  const tight = computeSheetMetalBend({
    thicknessMm: 2.0,
    insideRadiusMm: 1.0,
    angleDeg: 90,
    kFactor: 0.42,
    flangeAMm: 6,
    flangeBMm: 25
  });
  assertClose(tight.minFlangeMm, 9.0, 1e-6);
  assert.equal(tight.flangeOk, false);
  assert.equal(tight.bendRadiusOk, false);
});
