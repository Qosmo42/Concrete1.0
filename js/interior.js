// Interior fit-out from the 2020 listing photos (Property Media). Plan frame metres, y from finished ground.
// Returns nothing; calls add(materialKey, geometry). Nothing here blocks sunlight in the sun study.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function buildInterior(add, H) {
  const F = H.ffl, C = H.ceil;
  const box = (k, x0, y0, z0, x1, y1, z1) => {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); worldUV(g); add(k, g); return g;
  };
  const rbox = (k, x0, y0, z0, x1, y1, z1, r = 0.02, seg = 3) => {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); worldUV(g); add(k, g); return g;
  };
  const cyl = (k, x, y0, z, r, h, seg = 24, rTop = r) => { const g = new THREE.CylinderGeometry(rTop, r, h, seg); g.translate(x, y0 + h / 2, z); add(k, g); return g; };
  const tube = (k, pts, r, seg = 24) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); add(k, new THREE.TubeGeometry(c, seg, r, 10, false)); };

  // ================= KITCHEN (matte black, black stone, amber brick splash) =================
  const zB = 0.14, dB = 0.6, top = F + 0.87, bt = 0.03;
  // fridge bay with tall end panel and cupboard over
  box('cabBlack', 7.64, F, zB, 7.71, C - 0.02, zB + 0.66);   // fridge bay hard against the dining-recess wall
  box('cabBlack', 7.262, F, 0.762, 7.71, C - 0.02, zB + 0.72);   // black end panel carried across to meet the window frame, no white strip
  { // French-door stainless fridge 0.9 wide
    const x0 = 7.73, x1 = 8.61, zf = zB + 0.7;
    box('steel', x0, F + 0.02, zB + 0.05, x1, F + 1.78, zf - 0.03);
    box('steel', x0, F + 1.18, zf - 0.03, (x0 + x1) / 2 - 0.004, F + 1.78, zf); box('steel', (x0 + x1) / 2 + 0.004, F + 1.18, zf - 0.03, x1, F + 1.78, zf);
    box('steel', x0, F + 0.02, zf - 0.03, x1, F + 1.16, zf);
    box('blackGlass', x0 + 0.1, F + 1.28, zf, x0 + 0.3, F + 1.55, zf + 0.004); // dispenser
    for (const x of [(x0 + x1) / 2 - 0.035, (x0 + x1) / 2 + 0.035]) box('steelDark', x - 0.008, F + 1.25, zf, x + 0.008, F + 1.7, zf + 0.03);
    box('steelDark', x0 + 0.1, F + 1.08, zf, x1 - 0.1, F + 1.1, zf + 0.03);
    box('cabBlack', 7.71, F + 1.82, zB, 8.63, C - 0.02, zB + 0.66);
  }
  box('cabBlack', 8.61, F, zB, 8.66, C - 0.02, zB + 0.72);   // full-height black side panel between the fridge and the sink run
  // sink run: base drawers, stone top, splash, overheads, LED
  const xs0 = 8.63, xs1 = 10.4;   // sink run extended to meet the fridge panel
  box('cabBlack', xs0, F + 0.1, zB, xs1, top - 0.002, zB + dB);
  box('kick', xs0, F, zB, xs1, F + 0.1, zB + dB - 0.06);
  for (const y of [F + 0.42, F + 0.68]) box('groove', xs0, y - 0.012, zB + dB, xs1, y + 0.012, zB + dB + 0.004);
  for (const x of [9.66]) box('groove', x - 0.003, F + 0.1, zB + dB, x + 0.003, top, zB + dB + 0.004);
  box('stoneBlack', xs0, top, zB, xs1, top + bt, zB + dB + 0.02);
  box('steel', 9.25, top + bt - 0.01, zB + 0.12, 9.95, top + bt + 0.004, zB + 0.5);          // undermount sink rim
  box('steelDark', 9.29, top + bt - 0.01, zB + 0.16, 9.91, top + bt + 0.008, zB + 0.46);
  cyl('blackMetal', 9.6, top + bt, zB + 0.07, 0.022, 0.05);
  tube('blackMetal', [[9.6, top + bt + 0.04, zB + 0.07], [9.6, top + bt + 0.36, zB + 0.07], [9.6, top + bt + 0.44, zB + 0.17], [9.6, top + bt + 0.38, zB + 0.3], [9.6, top + bt + 0.3, zB + 0.31]], 0.011);
  box('splash', xs0 - 0.92, top + bt, zB, xs1, F + 1.58, zB + 0.012);   // runs on behind the fridge
  box('cabBlack', xs0, F + 1.6, zB, xs1, C - 0.02, zB + 0.36);
  for (const x of [9.42, 9.91]) box('groove', x - 0.003, F + 1.6, zB + 0.36, x + 0.003, C - 0.02, zB + 0.364);
  box('led', xs0 + 0.02, F + 1.585, zB + 0.03, xs1 - 0.02, F + 1.598, zB + 0.06);
  // kettle and toaster
  cyl('glassClear', 9.05, top + bt, zB + 0.3, 0.075, 0.22, 20, 0.065); cyl('steelDark', 9.05, top + bt, zB + 0.3, 0.085, 0.03);
  rbox('steel', 10.05, top + bt, zB + 0.18, 10.33, top + bt + 0.19, zB + 0.36, 0.03);
  // oven tower: oven + microwave
  const xo0 = 10.4, xo1 = 11.06;
  box('cabBlack', xo0, F, zB, xo1, C - 0.02, zB + dB);
  box('steel', xo0 + 0.03, F + 0.82, zB + dB, xo1 - 0.03, F + 1.4, zB + dB + 0.02);
  box('blackGlass', xo0 + 0.06, F + 0.85, zB + dB + 0.02, xo1 - 0.06, F + 1.3, zB + dB + 0.024);
  box('steelDark', xo0 + 0.08, F + 1.33, zB + dB + 0.02, xo1 - 0.08, F + 1.345, zB + dB + 0.05);
  box('steel', xo0 + 0.03, F + 1.45, zB + dB, xo1 - 0.03, F + 1.82, zB + dB + 0.02);
  box('blackGlass', xo0 + 0.06, F + 1.48, zB + dB + 0.02, xo1 - 0.16, F + 1.79, zB + dB + 0.024);
  // tall pantry + end wall of full-height black cupboards (photo 19)
  box('cabBlack', xo1, F, zB, 11.73, C - 0.02, zB + dB);
  box('cabBlack', 11.13, F, zB + dB, 11.73, C - 0.02, 3.07);
  for (const z of [1.2, 1.78, 2.4]) box('groove', 11.126, F + 0.1, z - 0.003, 11.13, C - 0.02, z + 0.003);
  box('groove', 11.126, F + 0.95, zB + dB, 11.13, F + 0.956, 3.07);

  // island with waterfall end, gas wok burner and induction hob
  const xi0 = 7.35, xi1 = 10.15, zi0 = 1.95, zi1 = 2.95, ti = F + 0.88;
  box('cabBlack', xi0 + 0.03, F + 0.1, zi0, xi1, ti, zi1);
  box('kick', xi0 + 0.1, F, zi0 + 0.06, xi1, F + 0.1, zi1 - 0.06);
  for (const y of [F + 0.36, F + 0.62]) box('groove', xi0 + 0.6, y - 0.012, zi0 - 0.004, xi1, y + 0.012, zi0);
  for (const x of [8.2, 9.1, 10.0]) box('groove', x - 0.003, F + 0.1, zi0 - 0.004, x + 0.003, ti, zi0);
  box('stoneBlack', xi0, ti, zi0 - 0.02, xi1 + 0.02, ti + bt, zi1 + 0.02);
  box('stoneBlack', xi0, F, zi0 - 0.02, xi0 + 0.03, ti, zi1 + 0.02); // waterfall
  box('blackGlass', 9.25, ti + bt, zi0 + 0.2, 9.95, ti + bt + 0.004, zi1 - 0.25);
  for (const [cx, cz] of [[9.42, 2.32], [9.78, 2.32], [9.42, 2.58], [9.78, 2.58]]) { const g = new THREE.RingGeometry(0.06, 0.065, 32); g.rotateX(-Math.PI / 2); g.translate(cx, ti + bt + 0.005, cz); add('ledDim', g); }
  { // large gas wok burner: stainless top, triple-ring cast burner, heavy cast-iron trivet, two front knobs
    const y = ti + bt, cx = 8.88, cz = (zi0 + zi1) / 2;
    box('steel', 8.56, y, zi0 + 0.17, 9.2, y + 0.008, zi1 - 0.17);
    for (const [r0, r1, h] of [[0.0, 0.045, 0.045], [0.06, 0.085, 0.035], [0.105, 0.13, 0.028]]) {   // burner crowns
      const g = r0 ? new THREE.RingGeometry(r0, r1, 40) : new THREE.CircleGeometry(r1, 32); g.rotateX(-Math.PI / 2); g.translate(cx, y + h, cz); add('blackMetal', g);
      const w = new THREE.CylinderGeometry(r1, r1 + 0.005, h, 40, 1, true); w.translate(cx, y + h / 2, cz); add('blackMetal', w); }
    const bowl = new THREE.CylinderGeometry(0.2, 0.15, 0.03, 48, 1, true); bowl.translate(cx, y + 0.02, cz); add('steelDark', bowl);
    const ring = new THREE.TorusGeometry(0.19, 0.012, 8, 48); ring.rotateX(Math.PI / 2); ring.translate(cx, y + 0.08, cz); add('blackMetal', ring);
    for (let a = 0; a < 4; a++) {   // trivet arms with raised wok fingers
      const g = new THREE.BoxGeometry(0.26, 0.02, 0.022); g.translate(0.17, 0, 0); g.rotateY(a * Math.PI / 2 + Math.PI / 4); g.translate(cx, y + 0.07, cz); add('blackMetal', g);
      const f = new THREE.BoxGeometry(0.06, 0.035, 0.018); f.translate(0.14, 0.015, 0); f.rotateY(a * Math.PI / 2 + Math.PI / 4); f.translate(cx, y + 0.08, cz); add('blackMetal', f); }
    for (const dz of [-0.1, 0.1]) { cyl('steelDark', 8.6, y + 0.008, cz + dz, 0.025, 0.03); }   // knobs on the cook's side
  }
  // stools (orange-tan seats, black steel frames)
  for (const [sx, sz] of [[7.85, 3.25], [8.45, 3.3]]) {
    const sh = F + 0.66; cyl('leather', sx, sh, sz, 0.18, 0.04, 28);
    for (const [dx, dz] of [[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]]) tube('blackMetal', [[sx + dx * 0.8, sh, sz + dz * 0.8], [sx + dx * 1.25, F, sz + dz * 1.25]], 0.011, 2);
    const ring = new THREE.TorusGeometry(0.17, 0.008, 6, 32); ring.rotateX(Math.PI / 2); ring.translate(sx, F + 0.25, sz); add('blackMetal', ring);
  }
  // flush ceiling rangehood in the bulkhead over the hob
  box('steel', 9.05, C - 0.145, 2.05, 10.15, C - 0.14, 2.85);
  box('blackGlass', 9.1, C - 0.149, 2.1, 10.1, C - 0.143, 2.8);

  // underfloor heating controller on the end wall beside the hall slider: 150 x 100 x 20 mm, centre 1.4 m up
  { const cx = 11.48, y = F + 1.4, z = 3.27;
    rbox('whitePaint', cx - 0.075, y - 0.05, z, cx + 0.075, y + 0.05, z + 0.02, 0.004, 2);
    box('blackGlass', cx - 0.06, y - 0.03, z + 0.015, cx + 0.03, y + 0.035, z + 0.024);
    box('led', cx - 0.05, y - 0.005, z + 0.02, cx + 0.015, y + 0.02, z + 0.027);   // lit temperature readout
    for (const dy of [0.015, -0.015]) box('steelDark', cx + 0.042, y + dy - 0.007, z + 0.02, cx + 0.062, y + dy + 0.007, z + 0.024); }
  // ================= DINING (rustic oak top, white trestles, benches) =================
  const tx0 = 5.1, tx1 = 7.3, tz0 = 2.05, tz1 = 3.0, tt = F + 0.76;
  rbox('rusticOak', tx0, tt - 0.05, tz0, tx1, tt, tz1, 0.008);
  const trestle = (x, z0, z1, h) => {
    for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.055, h * 1.05, 0.055); g.rotateX(s * 0.18); g.translate(x, F + h / 2, (z0 + z1) / 2 + s * (z1 - z0) * 0.32); worldUV(g); add('whitePaint', g); }
    box('whitePaint', x - 0.025, F + h * 0.32, z0 + 0.12, x + 0.025, F + h * 0.32 + 0.05, z1 - 0.12);
  };
  trestle(tx0 + 0.22, tz0, tz1, tt - 0.05 - F); trestle(tx1 - 0.22, tz0, tz1, tt - 0.05 - F);
  box('whitePaint', tx0 + 0.22, F + 0.3, (tz0 + tz1) / 2 - 0.025, tx1 - 0.22, F + 0.35, (tz0 + tz1) / 2 + 0.025);
  for (const [z0, z1] of [[1.55, 1.85], [3.2, 3.5]]) {
    rbox('rusticOak', tx0 + 0.1, F + 0.42, z0, tx1 - 0.1, F + 0.46, z1, 0.006);
    for (const x of [tx0 + 0.3, tx1 - 0.3]) for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.045, 0.44, 0.045); g.rotateX(s * 0.2); g.translate(x, F + 0.21, (z0 + z1) / 2 + s * 0.09); worldUV(g); add('whitePaint', g); }
  }
  // round timber-framed mirror on the dining wall (photo 17)
  { const g = new THREE.CircleGeometry(0.38, 48); g.rotateY(Math.PI); g.translate(7.48, F + 1.55, 5.025); add('mirror', g); }
  { const ring = new THREE.TorusGeometry(0.4, 0.025, 10, 64); ring.translate(7.48, F + 1.55, 5.025); add('oak', ring); }

  // ================= LIVING =================
  // modular L sofa (cream boucle), black marble block table, rug, TV on the end wall
  const fab = 'fabricCream';
  // sofa: back flush on the east (ESE) wall, long side along it, chaise at the dining end (built in its old frame, then turned 90 degrees)
  const add0 = add, M4 = new THREE.Matrix4().makeRotationY(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0.5, 0, 0.15)).multiply(new THREE.Matrix4().makeTranslation(-3.98, 0, 0));
  add = (k, g) => { g.applyMatrix4(M4); add0(k, g); };
  rbox(fab, 2.95, F + 0.08, 0.55, 3.95, F + 0.44, 3.75, 0.06, 4);       // seat base
  rbox(fab, 3.7, F + 0.08, 0.55, 3.98, F + 0.82, 3.75, 0.08, 4);        // back
  for (const z of [0.6, 1.66, 2.72]) rbox(fab, 3.0, F + 0.44, z, 3.72, F + 0.58, z + 1.0, 0.07, 4); // cushions
  rbox(fab, 1.55, F + 0.08, 2.75, 2.95, F + 0.44, 3.75, 0.06, 4);       // chaise
  rbox(fab, 1.6, F + 0.44, 2.8, 2.95, F + 0.58, 3.7, 0.07, 4);
  rbox(fab, 1.55, F + 0.08, 3.5, 2.95, F + 0.82, 3.78, 0.08, 4);        // chaise back
  rbox(fab, 2.95, F + 0.08, 0.45, 3.98, F + 0.66, 0.6, 0.06, 4);        // arm
  for (const [x, z] of [[3.05, 0.6], [3.9, 0.6], [3.05, 3.7], [1.6, 3.7], [1.6, 2.8]]) cyl('blackMetal', x, F, z, 0.02, 0.08, 10);
  add = add0;
  box('rug', 0.9, F + 0.001, 1.25, 3.2, F + 0.012, 3.65);
  box('marbleBlack', 1.65, F + 0.012, 1.75, 2.35, F + 0.4, 2.45);
  cyl('ceramicMatte', 1.9, F + 0.4, 2.0, 0.07, 0.12, 20, 0.05);
  // TV and low unit on the rear end wall
  box('whitePaint', 0.16, F + 0.1, 1.65, 0.56, F + 0.48, 3.95);
  box('groove', 0.55, F + 0.102, 2.798, 0.564, F + 0.48, 2.801);
  box('tvFrame', 0.16, F + 1.05, 2.08, 0.2, F + 1.88, 3.52);
  box('tv', 0.19, F + 1.065, 2.095, 0.204, F + 1.865, 3.505);
  // floor lamp and a plant in the corner
  cyl('blackMetal', 0.45, F, 4.7, 0.13, 0.02, 24); cyl('blackMetal', 0.45, F + 0.02, 4.7, 0.012, 1.5, 8);
  cyl('lampShade', 0.45, F + 1.45, 4.7, 0.2, 0.28, 32, 0.15);
  cyl('ceramicMatte', 0.55, F, 0.55, 0.17, 0.38, 24, 0.2);
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; tube('plant', [[0.55, F + 0.35, 0.55], [0.55 + Math.cos(a) * 0.15, F + 0.8 + (i % 3) * 0.15, 0.55 + Math.sin(a) * 0.15], [0.55 + Math.cos(a) * 0.32, F + 0.95 + (i % 3) * 0.12, 0.55 + Math.sin(a) * 0.32]], 0.018, 6); }

  // ================= BATHROOM (rebuilt from photos 6 to 9, 22, 23, 43 to 45; notes in data/photo-notes.json) =================
  // terrazzo: window wall (bath + shower), kitchen wall, shower back wall, shower side of the nib. Everything else white.
  const T = 0.012;
  { const wx0 = 11.95, wx1 = 12.65, wy0 = H.ffl + 0.65, wy1 = H.head, z0 = 0.14, z1 = 0.14 + T;     // window wall, cut around the window
    box('terrazzo', 11.83, F, z0, wx0, C - 0.005, z1); box('terrazzo', wx1, F, z0, 14.97, C - 0.005, z1);
    box('terrazzo', wx0, F, z0, wx1, wy0, z1); box('terrazzo', wx0, wy1, z0, wx1, C - 0.005, z1); }
  box('terrazzo', 11.83, F, 0.14 + T, 11.83 + T, C - 0.005, 3.02);          // kitchen wall behind bath and toilet
  box('terrazzo', 14.97 - 0.045 - T, F, 0.14 + T, 14.97 - 0.045, C - 0.005, 1.045); // shower back wall
  box('terrazzo', 13.56, F, 1.045 - T, 14.925 - T, C - 0.005, 1.045);       // shower side of the nib
  box('terrazzo', 13.552, F, 1.045 - T, 13.56, C - 0.005, 1.135);       // nib end (closed by the wall lining)
  // shower floor: dark charcoal tiles with a linear drain along the entry
  box('tileDark', 13.56, F + 0.0005, 0.152, 14.92, F + 0.004, 1.035);
  box('steelDark', 13.62, F - 0.006, 0.2, 13.68, F + 0.008, 1.0);
  // window film: lower part of the bath window is frosted, the top is clear (photo 7)
  box('frostFilm', 11.98, F + 0.68, 0.135, 12.62, F + 1.4, 0.139);
  // freestanding bath along the kitchen wall, end toward the window
  bathZ(add, 11.98, 12.78, 0.34, 2.04, F);
  // bath spout and separate wall mixer (brushed gunmetal) on the kitchen wall, over the middle of the bath
  tube('gunmetal', [[11.843, F + 0.86, 1.05], [11.9, F + 0.86, 1.05], [11.98, F + 0.855, 1.05], [12.0, F + 0.83, 1.05]], 0.011, 6);
  { const m = new THREE.CylinderGeometry(0.028, 0.028, 0.03, 24); m.rotateZ(Math.PI / 2); m.translate(11.858, F + 0.88, 0.86); add('gunmetal', m);
    const l = new THREE.CylinderGeometry(0.005, 0.005, 0.09, 8); l.translate(11.875, F + 0.84, 0.86); add('gunmetal', l); }
  // shower: rail and round rain head on the back wall, pin-lever mixer on the window wall near the entry, niche, ceiling grille
  tube('steel', [[14.913, F + 0.95, 0.6], [14.913, F + 2.0, 0.6]], 0.011, 2);
  tube('steel', [[14.913, F + 2.0, 0.6], [14.85, F + 2.08, 0.6], [14.72, F + 2.08, 0.6]], 0.009, 8);
  { const h = new THREE.CylinderGeometry(0.12, 0.12, 0.012, 40); h.translate(14.72, F + 2.06, 0.6); add('steel', h);
    const hh = new THREE.CylinderGeometry(0.022, 0.026, 0.15, 16); hh.rotateZ(Math.PI / 2); hh.translate(14.84, F + 1.35, 0.6); add('steel', hh);
    tube('steel', [[14.913, F + 1.35, 0.6], [14.85, F + 1.0, 0.62], [14.9, F + 0.95, 0.6]], 0.006, 12); }
  { const m = new THREE.CylinderGeometry(0.028, 0.028, 0.03, 24); m.rotateX(Math.PI / 2); m.translate(13.8, F + 1.0, 0.167); add('steel', m);
    const l = new THREE.CylinderGeometry(0.005, 0.005, 0.09, 8); l.translate(13.8, F + 0.96, 0.18); add('steel', l); }
  box('terrazzo', 14.15, F + 1.0, 1.0, 14.75, F + 1.33, 1.035);             // niche recess (back)
  box('nicheShadow', 14.15, F + 1.0, 1.033, 14.75, F + 1.001, 1.045);
  { const g = new THREE.CylinderGeometry(0.1, 0.1, 0.01, 32); g.translate(14.3, C - 0.006, 0.55); add('whitePaint', g); }
  // matte black towel rail on the room side of the nib
  tube('blackMetal', [[13.75, F + 1.15, 1.16], [13.75, F + 1.15, 1.185], [14.25, F + 1.15, 1.185], [14.25, F + 1.15, 1.16]], 0.008, 12);
  // wall-hung oak vanity on the vanity wall: one deep drawer with a finger groove, white ceramic top with basin
  rbox('oak', 13.84, F + 0.45, 1.45, 14.3, F + 0.81, 2.65, 0.006, 2);
  box('groove', 13.836, F + 0.76, 1.47, 13.84, F + 0.785, 2.63);
  rbox('ceramic', 13.82, F + 0.81, 1.44, 14.3, F + 0.85, 2.66, 0.008, 2);
  { const g = new THREE.CylinderGeometry(0.2, 0.17, 0.035, 40); g.scale(0.95, 1, 1.25); g.translate(14.03, F + 0.839, 2.05); add('ceramicBasin', g);
    const w = new THREE.CylinderGeometry(0.018, 0.018, 0.004, 20); w.translate(14.03, F + 0.818, 2.05); add('blackMetal', w); }
  cyl('steel', 14.24, F + 0.85, 2.05, 0.018, 0.16); tube('steel', [[14.24, F + 0.98, 2.05], [14.17, F + 0.97, 2.05], [14.13, F + 0.94, 2.05]], 0.008, 8);
  tube('steel', [[14.24, F + 0.99, 2.05], [14.24, F + 1.0, 2.08]], 0.003, 2);
  roundMirrorX(add, 14.3, F + 1.55, 2.05, 0.4, -1);
  { const r = new THREE.TorusGeometry(0.08, 0.006, 8, 40); r.translate(14.29, F + 0.95, 2.82); r.rotateY(0); add('blackMetal', r); }
  box('blackMetal', 14.27, F + 1.7, 2.88, 14.3, F + 1.72, 2.9);                // robe hook
  // close-coupled toilet with its back to the kitchen wall, beside the bath toward the hall
  closeCoupled(add, 11.85, 2.55, F, 1);
  tube('blackMetal', [[11.95, F + 0.7, 3.0], [11.95, F + 0.7, 2.94], [12.1, F + 0.7, 2.94]], 0.006, 6);   // roll holder on the hall wall
  { const roll = new THREE.CylinderGeometry(0.055, 0.055, 0.1, 24); roll.rotateZ(Math.PI / 2); roll.translate(12.03, F + 0.64, 2.94); add('linenWhite', roll); }

  // ================= ENSUITE (owner notes, Dec 2026): black hex tiles on every wall, white ceiling,
  // walk-in shower behind a solid tiled wall, window centred between that wall and the garage wall, toilet on the window wall
  { const t = 0.008, hx = 'hexBlack', top = C - 0.003, wy0 = F + 1.75, wy1 = F + 2.15;
    const wz = (x0, x1, z, sgn, cut) => { // tile skin on a wall facing z (sgn = +1 skin sits on the +z side)
      const z0 = sgn > 0 ? z : z - t, z1 = sgn > 0 ? z + t : z;
      if (!cut) { box(hx, x0, F, z0, x1, top, z1); return; }
      box(hx, x0, F, z0, cut[0], top, z1); box(hx, cut[1], F, z0, x1, top, z1);
      box(hx, cut[0], F, z0, cut[1], cut[2], z1); box(hx, cut[0], cut[3], z0, cut[1], top, z1); };
    const wx = (z0, z1, x, sgn, gaps = []) => { let cur = z0;
      for (const [a, b] of [...gaps, [z1, z1]]) { if (a > cur) box(hx, sgn > 0 ? x : x - t, F, cur, sgn > 0 ? x + t : x, top, a); if (b < z1 && b > a) box(hx, sgn > 0 ? x : x - t, F + 2.1, a, sgn > 0 ? x + t : x, top, b); cur = Math.max(cur, b); } };
    const WX0 = 14.575, WX1 = 15.275;                                       // window, centred between 14.44 and 15.455
    wz(11.825, 15.455, 8.58, -1, [WX0, WX1, wy0, wy1]);                      // window wall
    wz(13.595, 15.455, 5.245, 1);                                            // vanity wall
    wz(11.825, 13.6, 7.595, 1);                                              // wall to the robe, lower part
    wx(7.6, 8.58, 11.825, 1);                                                // end wall beside the shower
    wx(5.245, 7.6, 13.595, 1, [[6.2, 6.96]]);                                // robe wall with the sliding door
    wx(5.245, 8.58, 15.455, -1, [[6.18, 6.99]]);                              // garage wall with its door
    // solid shower wall (replaces the glass screen), tiled both sides
    box('wallInt', 14.36, F, 7.7, 14.44, C, 8.572); box(hx, 14.352, F, 7.7, 14.36, top, 8.572); box(hx, 14.44, F, 7.7, 14.448, top, 8.572);
    box(hx, 14.352, F, 7.692, 14.448, top, 7.7);
  }
  box('tileDark', 11.833, F + 0.0005, 7.69, 14.352, F + 0.004, 8.572);
  box('steelDark', 12.55, F - 0.006, 7.74, 14.3, F + 0.008, 7.8);
  // rail shower on the end wall on the master bedroom side, arm reaching into the shower
  tube('steel', [[11.84, F + 0.95, 8.13], [11.84, F + 2.0, 8.13]], 0.011, 2); tube('steel', [[11.84, F + 2.0, 8.13], [11.84, F + 2.08, 8.13], [12.1, F + 2.08, 8.13]], 0.009, 8);
  { const h = new THREE.CylinderGeometry(0.12, 0.12, 0.012, 40); h.translate(12.1, F + 2.06, 8.13); add('steel', h); }
  box('steel', 11.833, F + 1.0, 8.09, 11.86, F + 1.12, 8.17);   // mixer
  rbox('oak', 13.9, F + 0.45, 5.253, 15.1, F + 0.81, 5.71, 0.006, 2);
  box('groove', 13.92, F + 0.76, 5.71, 15.08, F + 0.785, 5.714);
  rbox('ceramic', 13.88, F + 0.81, 5.253, 15.12, F + 0.85, 5.73, 0.008, 2);
  { const g = new THREE.CylinderGeometry(0.2, 0.17, 0.035, 40); g.scale(1.25, 1, 0.95); g.translate(14.5, F + 0.839, 5.48); add('ceramicBasin', g); }
  cyl('steel', 14.5, F + 0.85, 5.31, 0.018, 0.16);
  roundMirror(add, 14.5, F + 1.55, 5.253, 0.4, 1);
  closeCoupled(add, 14.925, 8.572, F, 1, Math.PI / 2);                     // back to the window wall, facing into the room

  // ================= BEDROOMS (audited against photos 2, 29, 34, 35, 48) =================
  // master: king bed, head against the hall wall (z = 5.25), foot toward the WNW slider; grey upholstered headboard
  kingBed(add, 8.66, 10.51, 5.25, F);   // shifted north so the bedside table clears the door (x 11.0 to 11.76)
  sideTable(add, 8.41, 5.55, F, 'white'); sideTable(add, 10.75, 5.55, F, 'white');
  // bedroom 2: queen bed, head under the high window (z = 0.14), coral linen, open timber bedside shelves
  queenBed(add, 15.39, 16.92, 0.14, F, 'linenPink');
  sideTable(add, 15.05, 0.36, F); sideTable(add, 17.3, 0.36, F);
  // bedroom 3: two single beds, heads on the window wall, grey waffle duvets, single pillows
  singleBed(add, 18.45, 19.37, 0.14, F); singleBed(add, 20.55, 21.47, 0.14, F);
  sideTable(add, 19.7, 0.36, F); sideTable(add, 21.85, 0.36, F);
  // open plywood wardrobes with black steel frames (bedroom 2 on the bathroom side)
  plyRobe(add, 14.4, 1.2, 2.98, F);
  // walk-in robe shelving
  box('oak', 11.85, F + 1.7, 5.3, 13.45, F + 1.73, 5.7); box('steel', 11.85, F + 1.6, 5.5, 13.45, F + 1.615, 5.515);
  box('oak', 11.85, F + 1.7, 7.0, 13.45, F + 1.73, 7.45);

  // ================= CEILING DOWNLIGHT TRIMS =================
}

function worldUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; if (!uv) return g;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (ny > nx && ny > nz) { u = p.getX(i); v = p.getZ(i); } else if (nx > nz) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true; return g;
}

function bath(add, x0, x1, z0, z1, F) { // freestanding oval bath: lathe-like scaled shell
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, h = 0.58;
  const prof = [[0.0, 0], [0.80, 0.0], [0.86, 0.05], [0.95, 0.5], [1.0, 0.98], [1.0, 1.0], [0.93, 1.0], [0.88, 0.6], [0.78, 0.25], [0.0, 0.22]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 64);
  g.scale(rx, h, rz); g.translate(cx, F, cz); add('ceramic', g);
  const w = new THREE.CircleGeometry(1, 48); w.rotateX(-Math.PI / 2); w.scale(rx * 0.84, 1, rz * 0.78); w.translate(cx, F + h * 0.45, cz); add('water', w);
}
function roundMirror(add, x, y, z, r, dir) {
  const g = new THREE.CircleGeometry(r, 64); if (dir < 0) g.rotateY(Math.PI); g.translate(x, y, z + dir * 0.025); add('mirror', g);
  const ring = new THREE.TorusGeometry(r + 0.008, 0.012, 8, 64); ring.translate(x, y, z + dir * 0.02); add('led', ring);
}
function toilet(add, x, z, F, dir, alongX = false) {
  const g = new THREE.CylinderGeometry(0.19, 0.17, 0.4, 32); g.scale(1, 1, 1.3); g.translate(0, F + 0.2, 0);
  const lid = new RoundedBoxGeometry(0.38, 0.04, 0.5, 3, 0.02); lid.translate(0, F + 0.42, 0);
  const cist = new RoundedBoxGeometry(0.4, 0.42, 0.18, 3, 0.03); cist.translate(0, F + 0.62, -0.3);
  for (const k of [g, lid, cist]) { if (alongX) k.rotateY(Math.PI / 2 * dir); else if (dir < 0) k.rotateY(Math.PI); k.translate(x, 0, z); add('ceramic', k); }
}
function bed(add, x0, x1, z0, z1, F, linen, head) {
  const along = head === 'z' ? 'z' : 'x';
  const B = (k, a0, b0, y0, a1, b1, y1, r = 0.015) => { const w = Math.abs(a1 - a0), d = Math.abs(b1 - b0), h = y1 - y0; const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)); g.translate((a0 + a1) / 2, (y0 + y1) / 2, (b0 + b1) / 2); worldUV(g); add(k, g); };
  if (along === 'z') { // head at z0
    B('oak', x0 - 0.04, z0 + 0.05, F, x1 + 0.04, z1, F + 0.3);
    B('oak', x0 - 0.04, z0, F, x1 + 0.04, z0 + 0.06, F + 0.95);
    B('linenWhite', x0, z0 + 0.08, F + 0.3, x1, z1 - 0.03, F + 0.52, 0.06);
    B(linen, x0 - 0.02, z0 + 0.55, F + 0.5, x1 + 0.02, z1 - 0.01, F + 0.58, 0.04);
    B(linen, x0 - 0.05, z0 + 0.55, F + 0.2, x0 - 0.01, z1 - 0.01, F + 0.58, 0.02); B(linen, x1 + 0.01, z0 + 0.55, F + 0.2, x1 + 0.05, z1 - 0.01, F + 0.58, 0.02);
    for (const xp of [x0 + (x1 - x0) * 0.27, x0 + (x1 - x0) * 0.73]) B('linenWhite', xp - 0.32, z0 + 0.12, F + 0.52, xp + 0.32, z0 + 0.45, F + 0.66, 0.06);
  } else { // head at x1, bed runs toward -x
    B('oak', x0, z0 - 0.04, F, x1 - 0.05, z1 + 0.04, F + 0.3);
    B('oak', x1 - 0.06, z0 - 0.04, F, x1, z1 + 0.04, F + 0.95);
    B('linenWhite', x0 + 0.03, z0, F + 0.3, x1 - 0.08, z1, F + 0.52, 0.06);
    B(linen, x0 + 0.01, z0 - 0.02, F + 0.5, x1 - 0.55, z1 + 0.02, F + 0.58, 0.04);
    B(linen, x0 + 0.01, z0 - 0.05, F + 0.2, x1 - 0.55, z0 - 0.01, F + 0.58, 0.02); B(linen, x0 + 0.01, z1 + 0.01, F + 0.2, x1 - 0.55, z1 + 0.05, F + 0.58, 0.02);
    for (const zp of [z0 + (z1 - z0) * 0.27, z0 + (z1 - z0) * 0.73]) B('linenWhite', x1 - 0.45, zp - 0.34, F + 0.52, x1 - 0.12, zp + 0.34, F + 0.68, 0.06);
    B('linenRed', x1 - 0.6, (z0 + z1) / 2 - 0.25, F + 0.55, x1 - 0.45, (z0 + z1) / 2 + 0.25, F + 0.78, 0.05);
  }
}
function sideTable(add, x, z, F, style = 'oak') {
  const g = new RoundedBoxGeometry(0.45, 0.5, 0.38, 3, 0.01); g.translate(x, F + 0.25, z); worldUV(g); add(style === 'white' ? 'whitePaint' : 'oak', g);
  const l = new THREE.CylinderGeometry(0.06, 0.08, 0.3, 20); l.translate(x, F + 0.65, z); add('ceramicMatte', l);
  const s = new THREE.CylinderGeometry(0.11, 0.15, 0.18, 24, 1, true); s.translate(x, F + 0.86, z); add('lampShade', s);
}
function wardrobe(add, x0, z0, x1, z1, F, C) {
  const b = (x0_, y0, z0_, x1_, y1, z1_) => { const g = new THREE.BoxGeometry(x1_ - x0_, y1 - y0, z1_ - z0_); g.translate((x0_ + x1_) / 2, (y0 + y1) / 2, (z0_ + z1_) / 2); worldUV(g); add('oak', g); };
  b(x0, F, z0, x0 + 0.03, F + 2.1, z1); b(x1 - 0.03, F, z0, x1, F + 2.1, z1); b(x0, F + 2.07, z0, x1, F + 2.1, z1);
  for (const y of [0.0, 0.35, 0.7]) b(x0, F + y, z0, x1, F + y + 0.025, z1);
  const rail = new THREE.CylinderGeometry(0.012, 0.012, x1 - x0, 12); rail.rotateZ(Math.PI / 2); rail.translate((x0 + x1) / 2, F + 1.85, (z0 + z1) / 2); add('blackMetal', rail);
}

function bathZ(add, x0, x1, z0, z1, F) { // freestanding bath with its long axis along z
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, h = 0.58;
  const prof = [[0.0, 0], [0.80, 0.0], [0.86, 0.05], [0.95, 0.5], [1.0, 0.98], [1.0, 1.0], [0.93, 1.0], [0.88, 0.6], [0.78, 0.25], [0.0, 0.22]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 96);
  squircle(g, 0.55); g.computeVertexNormals();
  g.scale(rx, h, rz); g.translate(cx, F, cz); add('ceramic', g);
}
function squircle(g, e) { // push a round plan toward a soft rounded rectangle (bath and basin shapes)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 1e-6) continue; const a = Math.atan2(z, x), c = Math.cos(a), s = Math.sin(a);
    p.setXYZ(i, r * Math.sign(c) * Math.pow(Math.abs(c), e), p.getY(i), r * Math.sign(s) * Math.pow(Math.abs(s), e)); }
}
function roundMirrorX(add, x, y, z, r, dir) { // round LED mirror on a wall facing along x
  const g = new THREE.CircleGeometry(r, 64); g.rotateY(dir < 0 ? -Math.PI / 2 : Math.PI / 2); g.translate(x + dir * 0.025, y, z); add('mirror', g);
  const ring = new THREE.TorusGeometry(r + 0.008, 0.012, 8, 64); ring.rotateY(Math.PI / 2); ring.translate(x + dir * 0.02, y, z); add('led', ring);
}
function toiletX(add, x, z, F, dir) { // back-to-wall toilet on a wall facing +x (dir 1) or -x (dir -1)
  const bowl = new THREE.CylinderGeometry(0.19, 0.17, 0.4, 32); bowl.scale(1.3, 1, 1); bowl.translate(dir * 0.33, F + 0.2, 0);
  const lid = new RoundedBoxGeometry(0.5, 0.04, 0.38, 3, 0.02); lid.translate(dir * 0.33, F + 0.42, 0);
  const cist = new RoundedBoxGeometry(0.18, 0.42, 0.4, 3, 0.03); cist.translate(dir * 0.09, F + 0.62, 0);
  for (const k of [bowl, lid, cist]) { k.translate(x, 0, z); add('ceramic', k); }
}
function pillow(add, k, cx, cy, cz, w, d, h, alongX) { // soft pillow: rounded slab, slightly domed
  const g = new RoundedBoxGeometry(alongX ? w : d, h, alongX ? d : w, 4, Math.min(h / 2.05, 0.06));
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = (alongX ? p.getX(i) / (w / 2) : p.getZ(i) / (w / 2)), v = (alongX ? p.getZ(i) / (d / 2) : p.getX(i) / (d / 2)); p.setY(i, p.getY(i) * (1 - 0.35 * Math.min(1, u * u + v * v * 0.6))); }
  g.computeVertexNormals(); g.translate(cx, cy, cz); add(k, g);
}
function frame(add, x0, x1, z0, z1, F, deckH, legs = true) { // timber bed frame with tapered legs and a slatted head
  const g = new RoundedBoxGeometry(x1 - x0, 0.06, z1 - z0, 2, 0.008); g.translate((x0 + x1) / 2, F + deckH - 0.03, (z0 + z1) / 2); worldUV(g); add('oak', g);
  for (const [x, z] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.06, z0 + 0.06], [x0 + 0.06, z1 - 0.06], [x1 - 0.06, z1 - 0.06]]) { const l = new THREE.CylinderGeometry(0.022, 0.016, deckH - 0.06, 10); l.translate(x, F + (deckH - 0.06) / 2, z); add('oak', l); }
  const r = new RoundedBoxGeometry(x1 - x0, 0.12, 0.03, 2, 0.008); r.translate((x0 + x1) / 2, F + deckH - 0.06, z1 - 0.015); worldUV(r); add('oak', r);
}
function queenBed(add, x0, x1, zHead, F, linen) { // head at zHead, length 2.03 along +z
  const z0 = zHead + 0.04, z1 = z0 + 2.08;
  frame(add, x0 - 0.04, x1 + 0.04, z0, z1, F, 0.32);
  const hb = new RoundedBoxGeometry(x1 - x0 + 0.08, 0.62, 0.04, 2, 0.01); hb.translate((x0 + x1) / 2, F + 0.62, z0 + 0.02); worldUV(hb); add('oak', hb);
  const m = new RoundedBoxGeometry(x1 - x0, 0.24, z1 - z0 - 0.08, 4, 0.06); m.translate((x0 + x1) / 2, F + 0.44, (z0 + z1) / 2 + 0.02); add('linenWhite', m);
  const q = new RoundedBoxGeometry(x1 - x0 + 0.16, 0.07, z1 - z0 - 0.45, 4, 0.035); q.translate((x0 + x1) / 2, F + 0.57, (z0 + z1) / 2 + 0.2); add(linen, q);
  for (const s of [-1, 1]) { const f = new RoundedBoxGeometry(0.04, 0.36, z1 - z0 - 0.45, 3, 0.02); f.translate((x0 + x1) / 2 + s * ((x1 - x0) / 2 + 0.06), F + 0.42, (z0 + z1) / 2 + 0.2); add(linen, f); }
  const cx = (x0 + x1) / 2;
  for (const dx of [-0.37, 0.37]) { pillow(add, 'linenWhite', cx + dx, F + 0.62, z0 + 0.3, 0.68, 0.44, 0.13, true); pillow(add, linen, cx + dx, F + 0.72, z0 + 0.42, 0.66, 0.42, 0.13, true); }
}
function singleBed(add, x0, x1, zHead, F) {
  const z0 = zHead + 0.04, z1 = z0 + 1.95;
  frame(add, x0 - 0.03, x1 + 0.03, z0, z1, F, 0.3);
  const m = new RoundedBoxGeometry(x1 - x0, 0.22, z1 - z0 - 0.06, 4, 0.06); m.translate((x0 + x1) / 2, F + 0.41, (z0 + z1) / 2 + 0.02); add('linenWhite', m);
  const q = new RoundedBoxGeometry(x1 - x0 + 0.12, 0.07, z1 - z0 - 0.4, 4, 0.035); q.translate((x0 + x1) / 2, F + 0.53, (z0 + z1) / 2 + 0.18); add('linenGrey', q);
  for (const s of [-1, 1]) { const f = new RoundedBoxGeometry(0.04, 0.3, z1 - z0 - 0.4, 3, 0.02); f.translate((x0 + x1) / 2 + s * ((x1 - x0) / 2 + 0.05), F + 0.4, (z0 + z1) / 2 + 0.18); add('linenGrey', f); }
  pillow(add, 'linenGrey', (x0 + x1) / 2, F + 0.6, z0 + 0.3, 0.7, 0.45, 0.13, true);
}
function kingBed(add, x0, x1, zHead, F) { // upholstered base and headboard, charcoal quilt, red throw, euro and standard pillows
  const z0 = zHead + 0.08, z1 = z0 + 2.08, cx = (x0 + x1) / 2;
  const base = new RoundedBoxGeometry(x1 - x0, 0.38, z1 - z0, 3, 0.03); base.translate(cx, F + 0.21, (z0 + z1) / 2); add('linenGrey', base);
  const hb = new RoundedBoxGeometry(x1 - x0 + 0.1, 1.15, 0.1, 4, 0.04); hb.translate(cx, F + 0.575, zHead + 0.05); add('linenGrey', hb);
  const m = new RoundedBoxGeometry(x1 - x0 - 0.02, 0.26, z1 - z0 - 0.04, 4, 0.06); m.translate(cx, F + 0.53, (z0 + z1) / 2); add('linenWhite', m);
  const q = new RoundedBoxGeometry(x1 - x0 + 0.2, 0.09, z1 - z0 - 0.5, 4, 0.04); q.translate(cx, F + 0.68, (z0 + z1) / 2 + 0.23); add('linenDark', q);
  for (const s of [-1, 1]) { const f = new RoundedBoxGeometry(0.05, 0.45, z1 - z0 - 0.5, 3, 0.02); f.translate(cx + s * ((x1 - x0) / 2 + 0.08), F + 0.48, (z0 + z1) / 2 + 0.23); add('linenDark', f); }
  const t = new RoundedBoxGeometry(x1 - x0 + 0.24, 0.03, 0.55, 3, 0.012); t.translate(cx, F + 0.74, z1 - 0.35); add('linenRed', t);
  for (const dx of [-0.45, 0.45]) { pillow(add, 'linenGrey', cx + dx, F + 0.85, z0 + 0.14, 0.65, 0.12, 0.62, true); pillow(add, 'linenWhite', cx + dx, F + 0.78, z0 + 0.38, 0.72, 0.44, 0.14, true); pillow(add, 'linenDark', cx + dx * 0.95, F + 0.86, z0 + 0.5, 0.6, 0.4, 0.16, true); }
}

function closeCoupled(add, xWall, z, F, dir, rot = 0) { // close-coupled suite: cistern sits on the back of the pan; dir +1 faces +x (before rot)
  const B = (k, g) => { if (rot) g.rotateY(rot); g.translate(xWall, 0, z); add(k, g); };
  const pan = new THREE.CylinderGeometry(0.17, 0.15, 0.38, 32); pan.scale(1.35, 1, 1); pan.translate(dir * 0.36, F + 0.19, 0); B('ceramic', pan);
  const foot = new RoundedBoxGeometry(0.3, 0.38, 0.26, 3, 0.04); foot.translate(dir * 0.2, F + 0.19, 0); B('ceramic', foot);
  const seat = new THREE.CylinderGeometry(0.185, 0.185, 0.03, 32); seat.scale(1.35, 1, 1); seat.translate(dir * 0.37, F + 0.405, 0); B('ceramic', seat);
  const cist = new RoundedBoxGeometry(0.17, 0.4, 0.38, 4, 0.03); cist.translate(dir * 0.11, F + 0.6, 0); B('ceramic', cist);
  const lid = new RoundedBoxGeometry(0.19, 0.025, 0.4, 3, 0.01); lid.translate(dir * 0.11, F + 0.81, 0); B('ceramic', lid);
  const btn = new THREE.CylinderGeometry(0.025, 0.025, 0.006, 20); btn.translate(dir * 0.11, F + 0.826, 0); B('steel', btn);
}

function plyRobe(add, xBack, z0, z1, F) { // bedroom 2 open plywood wardrobe (photos 29, 34): back to the wall at xBack, runs along z
  const d = 0.58, x1 = xBack + d, H2 = 2.1;
  const P = (a0, y0, b0, a1, y1, b1, k = 'ply') => { const g = new THREE.BoxGeometry(a1 - a0, y1 - y0, b1 - b0); g.translate((a0 + a1) / 2, (y0 + y1) / 2, (b0 + b1) / 2); worldUV(g); add(k, g); };
  const L = z1 - z0, zA = z0 + L * 0.36, zB = z0 + L * 0.64;            // three bays: drawers+rail | closed door unit | open shelves
  // bay 1 (nearest the window): three drawers under a hanging rail
  P(xBack, F + 0.05, z0, x1, F + 0.8, zA - 0.01);
  for (const y of [F + 0.3, F + 0.55]) P(x1 - 0.004, y - 0.004, z0 + 0.02, x1 + 0.004, y + 0.004, zA - 0.03, 'groove');
  for (const y of [F + 0.18, F + 0.43, F + 0.68]) { const k = new THREE.SphereGeometry(0.012, 10, 8); k.translate(x1 + 0.008, y, (z0 + zA) / 2); add('blackMetal', k); }
  P(xBack, F + 0.8, z0, x1, F + 0.825, zA - 0.01);
  { const r = new THREE.CylinderGeometry(0.012, 0.012, zA - z0 - 0.05, 12); r.rotateX(Math.PI / 2); r.translate(xBack + d / 2, F + 1.75, (z0 + zA) / 2); add('blackMetal', r); }
  // bay 2: tall closed unit with one plywood door and a small black knob
  P(xBack, F + 0.05, zA, x1, F + H2, zB);
  P(x1 - 0.004, F + 0.08, zA + 0.003, x1 + 0.004, F + H2 - 0.03, zA + 0.006, 'groove');
  { const k = new THREE.SphereGeometry(0.013, 10, 8); k.translate(x1 + 0.01, F + 1.05, zB - 0.06); add('blackMetal', k); }
  // bay 3: open shelves
  for (const y of [0.05, 0.42, 0.79, 1.16, 1.53, 1.9]) P(xBack, F + y, zB + 0.01, x1, F + y + 0.022, z1);
  // black steel ladder frames at the bay ends
  for (const z of [z0, zA - 0.005, zB + 0.005, z1]) {
    for (const x of [xBack + 0.02, x1 - 0.02]) { const g = new THREE.BoxGeometry(0.02, H2 + 0.12, 0.02); g.translate(x, F + (H2 + 0.12) / 2, z); add('blackMetal', g); }
    for (const y of [0.05, 1.2, H2 + 0.1]) { const g = new THREE.BoxGeometry(d - 0.04, 0.015, 0.015); g.translate(xBack + d / 2, F + y, z); add('blackMetal', g); }
  }
}
