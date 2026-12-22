# `@zeropart/cad-web-tools`

Zero-dependency, zero-copyleft (**100% MIT**) browser-local CAD & CNC engineering tools and pure ES2020 geometry math in vanilla JavaScript.

Built by **[ZeroPart](https://zeropart.dev)** — runs 100% client-side in any modern browser or Node.js (`>= 18`), with **zero server uploads**, **zero npm runtime dependencies**, and **zero LGPL/GPL OpenCASCADE or WebAssembly dependencies**.

## Live Zero-Upload Browser Tools

Try all four tools instantly at **[zeropart.dev/tools](https://zeropart.dev/tools)** (your CAD files never leave your device):

| Tool | Live Zero-Upload Demo | What It Checks Locally |
| --- | --- | --- |
| **DXF Viewer & Area Checker** | [zeropart.dev/tools/dxf-inspector](https://zeropart.dev/tools/dxf-inspector) | ASCII DXF parsing (`LINE`, `CIRCLE`, `ARC`, `LWPOLYLINE` + bulge arcs, `POLYLINE`, `ELLIPSE`, `SPLINE`), loop chaining, outer vs. hole nesting, net material area, open-path detection, cut length |
| **STL Mesh & Watertight Checker** | [zeropart.dev/tools/stl-mesh-checker](https://zeropart.dev/tools/stl-mesh-checker) | Binary (`84 + 50*N`) & ASCII STL parsing, divergence-theorem volume, surface area, directed half-edge manifold watertightness, alloy/polymer mass, pure Canvas 2D orbit preview |
| **ISO Metric Thread Calculator** | [zeropart.dev/tools/iso-thread-calculator](https://zeropart.dev/tools/iso-thread-calculator) | Exact ISO 261 / ISO 273 / ISO 4762 / ISO 7380 / ISO 10642 M1.6–M24 coarse & fine tap drills (cut & forming), clearance holes, counterbores, and countersinks |
| **CNC DFM & Sheet-Metal Bend** | [zeropart.dev/tools/cnc-dfm-calculator](https://zeropart.dev/tools/cnc-dfm-calculator) | Endmill `L/D` chatter ratio, internal corner relief radius, minimum wall checks, thin-plate vacuum workholding flags, and sheet-metal BA / OSSB / BD flat-blank math |

## Why Zero-Copyleft MIT?

Many browser CAD libraries bundle LGPL-2.1 OpenCASCADE (`opencascade.js`) or GPL/AGPL geometry kernels, creating heavy multi-megabyte WASM payloads and copyleft compliance obligations for commercial web apps.

`@zeropart/cad-web-tools` is written from scratch in pure ES2020 JavaScript under the permissive **MIT License** — zero LGPL OpenCASCADE dependency, zero external packages, and safe to embed directly in commercial, proprietary, or open-source frontends, backends, and quoting pipelines.

## Package Structure

```text
cad-web-tools/
├── src/
│   ├── core-math.mjs                  # Pure ES2020 ESM library (Node.js & Browser)
│   └── browser/
│       ├── dxf-inspector.js           # Browser Canvas 2D DXF viewer UI script
│       ├── stl-mesh-checker.js        # Browser Canvas 2D 3D-orbit STL inspector UI script
│       ├── iso-thread-calculator.js   # Browser SVG cross-section ISO thread UI script
│       └── cnc-dfm-calculator.js      # Browser SVG CNC DFM & sheet-metal bend UI script
├── demo/
│   └── index.html                     # Lightweight standalone demo & hosted tool links
├── tests/
│   └── core-math.test.mjs             # Built-in node:test unit test suite
├── LICENSE                            # MIT License (2026 ZeroPart / NOH KIJIN)
└── package.json
```

## ESM Quick Start

Import directly from `./src/core-math.mjs` in Node.js (`>= 18`) or any modern browser — zero build step required.

```js
import {
  parseDxfMetrics,
  parseStlMetrics,
  lookupIsoThread,
  evaluateCncPocketDfm,
  computeSheetMetalBend
} from '@zeropart/cad-web-tools';

// 1. DXF 2D contour nesting, net area & cut-length analysis
const dxfReport = parseDxfMetrics(dxfAsciiString);
// => {
//   entityCount: 2,
//   outerContours: 1,
//   innerHoles: 1,
//   openSegments: 0,
//   netAreaMm2: 9685.8407,
//   totalCutLengthMm: 462.8319,
//   bbox: { minX: 0, minY: 0, maxX: 100, maxY: 100, width: 100, height: 100 }
// }

// 2. Binary or ASCII STL volume, watertightness & mass (Al 6061-T6 = 2.70 g/cm^3)
const stlReport = parseStlMetrics(stlArrayBufferOrText, 2.70);
// => {
//   format: 'Binary STL',
//   triangleCount: 12,
//   volumeCm3: 1.0,
//   surfaceAreaCm2: 6.0,
//   bbox: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 10, dx: 10, dy: 10, dz: 10 },
//   badEdges: 0,
//   watertight: true,
//   massG: 2.7
// }

// 3. ISO 261 / 273 / 4762 metric thread lookup (supports "M6x1.0", "M6", "M6x0.75", ...)
const m6 = lookupIsoThread('M6x1.0');
// => {
//   id: 'M6x1.0', d: 6, p: 1, cutTap: 5, formTap: 5.55,
//   clear: { close: 6.4, medium: 6.6, free: 7 },
//   cboreD: 11, cboreH: 6.4, pitchDia: 5.3505, minorDia: 4.9175, ...
// }

// 4. CNC 3-axis pocket DFM & workholding check
const dfm = evaluateCncPocketDfm({
  material: 'al6061',
  pocketDepthMm: 18,
  cornerRadiusMm: 3.2,
  wallThicknessMm: 1.5,
  plateThicknessMm: 2.5
});
// => {
//   ldRatio: 2.8125,
//   recommendedMinCornerR: 3.2,
//   wallStatus: 'pass',
//   workholding: 'Vacuum Table / Fixture Plate',
//   verdict: 'warn',
//   ...
// }

// 5. Sheet-metal bend allowance, deduction & flat blank length
const bend = computeSheetMetalBend({
  thicknessMm: 2.0,
  insideRadiusMm: 2.0,
  angleDeg: 90,
  kFactor: 0.38,
  flangeAMm: 40,
  flangeBMm: 30
});
// => {
//   bendAllowanceMm: 4.3354,
//   outsideSetbackMm: 4.0,
//   bendDeductionMm: 3.6646,
//   flatBlankMm: 66.3354,
//   minFlangeMm: 10.0,
//   ...
// }
```

## API Reference

- **`parseDxfMetrics(dxfText)`**: Parses ASCII DXF entities, scales `$INSUNITS` to millimeters, chains open segments (`0.05 mm` tolerance), and classifies nested contours via even-odd point-in-polygon tests.
- **`parseStlMetrics(bufferOrText, densityGCm3 = 2.70)`**: Auto-detects Binary (`84 + 50 * N` bytes) vs. ASCII STL, computes divergence-theorem signed volume, surface area, bounding box, and directed half-edge manifold watertightness (`1 µm` vertex quantization).
- **`ISO_THREADS` / `lookupIsoThread(id)`**: Read-only dataset and case-insensitive lookup for M1.6–M24 coarse and fine metric fasteners with ISO 68-1 pitch and minor diameters.
- **`evaluateCncPocketDfm({ material, pocketDepthMm, cornerRadiusMm, wallThicknessMm, plateThicknessMm })`**: Evaluates endmill `L/D` reach, recommended corner relief radius (`max(depth / 6, 1.0) + 0.2 mm`), material-specific wall limits (`al6061`, `steel`, `titanium`, `cfrp`, `plastic`), and vise vs. soft-jaw vs. vacuum-table workholding.
- **`computeSheetMetalBend({ thicknessMm, insideRadiusMm, angleDeg, kFactor, flangeAMm, flangeBMm })`**: Computes bend allowance (`BA`), outside setback (`OSSB`), bend deduction (`BD`), flat blank length (`A + B - BD`), and minimum V-die flange (`4 * t + R`).

## Running Tests

Zero external test runners required — uses Node.js's built-in `node:test` module:

```bash
npm test
```

## Related ZeroPart Projects

- **[ZeroPart](https://zeropart.dev)** — Parametric mechanical CAD & instant DFM verification platform
- **[zeropartcad/zeropart-free](https://github.com/zeropartcad/zeropart-free)** — Free open CAD tools & MCP ecosystem from ZeroPart

## License

[MIT](./LICENSE) &copy; 2026 ZeroPart (NOH KIJIN)
