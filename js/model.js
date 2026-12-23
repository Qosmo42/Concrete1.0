// 38 Shepherd Road, Jacks Point. Geometry from council-approved plans BC190499 (GJ Gardner, 17 May 2019).
// Local "plan" frame: x = metres along the long axis toward Shepherd Road (bearing 201.8°),
// z = metres toward the WNW boundary (bearing 291.8°), y = metres above finished ground (FGL 353.600).
// Origin = outer corner of the living wing at the rear ESE side (top-left of the floor plan sheet).
import * as THREE from 'three';
import { buildInterior } from './interior.js';

export const SITE = {
  name: '38 Shepherd Road, Jacks Point, Queenstown 9371',
  legal: 'Lot 184 DP 505055, 448 m²',
  // Parcel corner on the road at the ESE side (QLDC parcel data, WGS84)
  anchor: { lat: -45.063355615711, lon: 168.74794743283, plan: [27.051, -2.159] },
  bearingX: 201.8,   // plan +x direction, degrees true
  bearingZ: 291.8,   // plan +z direction
  fgl: 353.600, ffl: 353.825,
  lot: { x0: -4.947, x1: 27.051, z0: -2.159, z1: 11.841 },
};

const D2R = Math.PI / 180;
const ux = [Math.sin(SITE.bearingX * D2R), Math.cos(SITE.bearingX * D2R)]; // [E,N]
const uz = [Math.sin(SITE.bearingZ * D2R), Math.cos(SITE.bearingZ * D2R)];
export const PLAN_CENTRE = [11.25, 5.14];
// plan -> local ENU metres relative to plan centre
export function planToEN(x, z) {
  const dx = x - PLAN_CENTRE[0], dz = z - PLAN_CENTRE[1];
  return [dx * ux[0] + dz * uz[0], dx * ux[1] + dz * uz[1]];
}
export function planToLatLon(x, z) {
  const a = SITE.anchor; const [ea, na] = planToEN(a.plan[0], a.plan[1]);
  const [e, n] = planToEN(x, z);
  const lat = a.lat + (n - na) / 111132.9;
  const lon = a.lon + (e - ea) / (111319.5 * Math.cos(a.lat * D2R));
  return [lat, lon];
}
// three.js world: x = East, y = up, z = South. Plan group rotation about Y:
export const PLAN_ROT_Y = Math.atan2(uz[0], ux[0]) ; // angle so that local x->(ux), local z->(uz)
export function applyPlanTransform(obj) {
  // world = R * (local - centre); x_w = E, z_w = -N
  const m = new THREE.Matrix4().set(
    ux[0], 0, uz[0], 0,
    0, 1, 0, 0,
    -ux[1], 0, -uz[1], 0,
    0, 0, 0, 1);
  const t = new THREE.Matrix4().makeTranslation(-PLAN_CENTRE[0], 0, -PLAN_CENTRE[1]);
  obj.matrixAutoUpdate = false;
  obj.matrix.copy(m.multiply(t));
  obj.updateMatrixWorld(true);
  return obj;
}

// ---------- Heights ----------
export const H = {
  ffl: 0.225, ceil: 0.225 + 2.465, wallTop: 2.72, head: 0.225 + 2.15, doorHead: 0.225 + 2.0,
  ridgeZ: 5.14, ridgeTop: 4.871, roofT: 0.16, pitch: 20 * D2R,
};
const TAN = Math.tan(H.pitch);
// underside of roof at plan (x,z)
export function roofUnder(z) { return H.ridgeTop - H.roofT - Math.abs(z - H.ridgeZ) * TAN; }

// ---------- Walls ----------
// Exterior walls: outer line a->b, interior on the left when walking a->b... we just give thickness + inward normal.
// clad: 'wb' Linea weatherboard (Castlecliff), 'cor' charcoal vertical shiplap, 'cedar' vertical cedar shiplap
// openings: [from, to] measured along a->b (m), sill/head heights above ground; kind: win|slider|door|garage|entry
const W = (a, b, n, clad, openings = [], opts = {}) => ({ a, b, n, clad, openings, t: 0.14, ...opts });
const head = H.head, ffl = H.ffl;
export const EXT_WALLS = [
  // ESE face (z = 0): vertical corrugate, clerestories + bath + recess
  W([0, 0], [5.65, 0], [0, 1], 'cor', [
    { s: 0.87, e: 2.37, sill: ffl + 1.65, head, kind: 'win', name: 'Living clerestory' },
    { s: 3.56, e: 5.06, sill: ffl + 1.65, head, kind: 'win', name: 'Dining clerestory' }]),
  W([5.65, 0], [5.65, 0.66], [-1, 0], 'cor'),
  W([5.65, 0.66], [7.5, 0.66], [0, 1], 'cor', [{ s: 0.12, e: 1.62, sill: ffl, head, kind: 'win', name: 'Dining full-height window' }]),
  W([7.5, 0.66], [7.5, 0], [1, 0], 'cor'),
  W([7.5, 0], [22.49, 0], [0, 1], 'cor', [
    { s: 4.45, e: 5.15, sill: ffl + 0.65, head, kind: 'win', name: 'Bathroom window' },
    { s: 7.9, e: 9.4, sill: ffl + 1.65, head, kind: 'win', name: 'Bedroom 2 clerestory' },
    { s: 11.9, e: 13.4, sill: ffl + 1.65, head, kind: 'win', name: 'Bedroom 3 clerestory' }]),
  // Road (SSW) face of bedroom 3, cedar
  W([22.49, 0], [22.49, 3.21], [-1, 0], 'cedar', [
    { s: 0.45, e: 1.05, sill: ffl, head, kind: 'win', name: 'Bedroom 3 tall window' },
    { s: 1.35, e: 1.95, sill: ffl, head, kind: 'win', name: 'Bedroom 3 tall window' },
    { s: 2.25, e: 2.85, sill: ffl, head, kind: 'win', name: 'Bedroom 3 tall window' }]),
  // Porch recess
  W([22.49, 3.21], [20.75, 3.21], [0, -1], 'cedar'),
  W([20.75, 3.21], [20.75, 4.3], [-1, 0], 'cedar', [{ s: 0.14, e: 0.95, sill: ffl, head: ffl + 2.1, kind: 'entry', name: 'Entry door' }]),
  W([20.75, 4.3], [22.19, 4.3], [0, 1], 'cor'),
  // Garage road face
  W([22.19, 4.3], [22.19, 10.28], [-1, 0], 'cor', [{ s: 0.6, e: 5.4, sill: ffl, head: ffl + 2.1, kind: 'garage', name: 'Garage door' }]),
  // Garage WNW face
  W([22.19, 10.28], [15.5, 10.28], [0, -1], 'cor'),
  W([15.5, 10.28], [15.5, 8.72], [1, 0], 'cor', [{ s: 0.25, e: 1.11, sill: ffl, head, kind: 'door', glass: true, name: 'Garage side door' }]),
  // Master wing WNW face
  W([15.5, 8.72], [8.0, 8.72], [0, -1], 'wb', [
    { s: 0.225, e: 0.925, sill: ffl + 1.75, head, kind: 'win', frosted: true, name: 'Ensuite window' },
    { s: 4.25, e: 6.65, sill: ffl, head, kind: 'slider', anim: true, panes: 2, blind: true, name: 'Master slider (WNW)' }]),
  // Master wing NNE face
  W([8.0, 8.72], [8.0, 5.18], [1, 0], 'wb', [{ s: 0.92, e: 2.72, sill: ffl, head, kind: 'slider', anim: true, panes: 2, blind: true, name: 'Master slider (NNE)' }]),
  // Living WNW face (tall wall up to the ridge)
  W([8.0, 5.18], [0, 5.18], [0, -1], 'wb', [{ s: 1.03, e: 6.53, sill: ffl, head, kind: 'slider', anim: true, blind: true, name: 'Living double slider' }]),
  // Living NNE end
  W([0, 5.18], [0, 0], [1, 0], 'wb', [
    { s: 0.28, e: 1.18, sill: ffl, head, kind: 'win', blind: true, name: 'Living tall window' },
    { s: 3.58, e: 4.48, sill: ffl, head, kind: 'win', blind: true, name: 'Living tall window' }]),
];

// Animated glass sliders: four panes, the middle two slide out behind the fixed outer panes (built in app.js)
export const GLASS_SLIDERS = EXT_WALLS.flatMap(w => w.openings.filter(o => o.anim).map(o => {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], f = 0.05;
  const P = t => [w.a[0] + u[0] * t + w.n[0] * 0.06, w.a[1] + u[1] * t + w.n[1] * 0.06];
  return { a: P(o.s + f), b: P(o.e - f), n: w.n, y0: o.sill + f, y1: o.head - f, name: o.name, panes: o.panes || 4 };
}));

// Blackout roller blinds: cassette just inside the head, fabric drops to the sill (built in app.js)
export const BLINDS = EXT_WALLS.flatMap(w => w.openings.filter(o => o.blind).map(o => {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L], d = 0.19;   // just proud of the lining face
  const P = t => [w.a[0] + u[0] * t + w.n[0] * d, w.a[1] + u[1] * t + w.n[1] * d];
  return { a: P(o.s - 0.04), b: P(o.e + 0.04), n: w.n, y0: o.sill, y1: o.head + 0.06, name: o.name };
}));

// Roller garage door: curtain of horizontal slats that coils onto a drum above the opening (built in app.js)
export const GARAGE_DOORS = EXT_WALLS.flatMap(w => w.openings.filter(o => o.kind === 'garage').map(o => {
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
  const P = t => [w.a[0] + u[0] * t + w.n[0] * 0.06, w.a[1] + u[1] * t + w.n[1] * 0.06];
  return { a: P(o.s), b: P(o.e), n: w.n, y0: o.sill, y1: o.head };
}));

// Interior partitions (centrelines), doors [s,e] along a->b
const I = (a, b, doors = []) => ({ a, b, doors, t: 0.09 });
export const INT_WALLS = [
  I([11.78, 0.14], [11.78, 3.07]),
  // bathroom / bedroom 2: the shower alcove pushes into bedroom 2 behind the vanity wall (floor plan + photos 43 to 45)
  I([14.35, 1.09], [14.35, 3.07]), I([13.56, 1.09], [15.02, 1.09]), I([14.97, 0.14], [14.97, 1.09]),
  I([18.2, 0.14], [18.2, 3.07]),
  I([11.78, 3.07], [20.75, 3.07], [[0.75, 1.51], [5.1, 5.91], [7.3, 8.11]]),
  I([11.78, 4.3], [15.5, 4.3], [[0.3, 1.62], [1.9, 3.34]]),
  I([15.5, 4.3], [20.61, 4.3], [[0.45, 1.26]]),
  I([8.14, 5.2], [15.5, 5.2], [[2.86, 3.62]]),
  I([11.78, 4.3], [11.78, 8.6], [[1.9, 2.66]]),
  I([13.55, 4.3], [13.55, 7.55], [[1.9, 2.66]]),
  I([15.5, 4.3], [15.5, 8.58], [[1.88, 2.69]]),   // garage door centred on the robe-to-ensuite door opposite
  I([11.78, 7.55], [13.55, 7.55]),
];

// Doors (white). slide: -1 slides toward a, +1 toward b, into a pocket in the wall; otherwise hinged.
const ix = (w, d) => { const [a, b] = [w.a, w.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return [[a[0] + u[0] * d[0], a[1] + u[1] * d[0]], [a[0] + u[0] * d[1], a[1] + u[1] * d[1]]]; };
const SLIDE = { '12.53,3.07': -1, '11.78,6.2': -1, '13.55,6.2': -1 };   // bathroom (north), master to robe, robe to ensuite (east)
const SWING = { '15.5,6.18': 1 };   // garage to ensuite door swings into the garage
export const DOORS = [
  { a: [11.78, 3.27], b: [11.78, 4.3], slide: 1, name: 'Hall to kitchen' },   // 1.03 m opening   // slides west into the wall
  ...INT_WALLS.flatMap(w => w.doors.map(d => { const [a, b] = ix(w, d); const k = `${+a[0].toFixed(2)},${+a[1].toFixed(2)}`; return { a, b, slide: SLIDE[k] || 0, swingTo: SWING[k] }; })),
  { a: [20.75, 3.35], b: [20.75, 4.16], slide: 0, entry: true, name: 'Front door' },
];

// Rooms for labels and the sun study (axis-aligned rectangles, inside faces)
export const ROOMS = [
  { id: 'living', name: 'Living', rects: [[0.14, 0.14, 4.6, 5.04]] },
  { id: 'dining', name: 'Dining', rects: [[4.6, 0.14, 5.65, 5.04], [5.65, 0.8, 7.5, 5.04], [7.5, 0.14, 8.0, 5.04]] },
  { id: 'kitchen', name: 'Kitchen', rects: [[8.0, 0.14, 11.73, 5.15]] },
  { id: 'bath', name: 'Bathroom', rects: [[11.83, 0.14, 14.3, 3.02], [14.3, 0.14, 14.92, 1.04]] },
  { id: 'bed2', name: 'Bedroom 2', rects: [[14.4, 1.14, 18.15, 3.02], [15.02, 0.14, 18.15, 1.14]] },
  { id: 'bed3', name: 'Bedroom 3', rects: [[18.25, 0.14, 22.35, 3.02]] },
  { id: 'hall', name: 'Hall and entry', rects: [[11.83, 3.12, 20.7, 4.25]] },
  { id: 'laundry', name: 'Laundry and storage', rects: [[11.83, 4.35, 15.45, 5.15]] },
  { id: 'master', name: 'Master bedroom', rects: [[8.14, 5.25, 11.73, 8.58]] },
  { id: 'wir', name: 'Walk-in robe', rects: [[11.83, 5.25, 13.5, 7.5]] },
  { id: 'ensuite', name: 'Ensuite', rects: [[13.6, 5.25, 15.45, 8.58], [11.83, 7.6, 13.6, 8.58]] },
  { id: 'garage', name: 'Garage', rects: [[15.64, 4.4, 22.05, 10.14]], floor: H.ffl },
];
export const OUTDOOR = [
  { id: 'deck', name: 'Deck', rects: [[0.2, 5.18, 8.0, 8.72], [8.0, 8.72, 15.5, 10.1]] },
  { id: 'lawn', name: 'Back yard (turf)', rects: [[-4.45, -0.15, -0.45, 7.4], [-0.45, 5.18, 0.2, 7.4], [-4.947, -2.159, 0.0, -0.15]] },
  { id: 'rear', name: 'Rear courtyard (gravel, bench)', rects: [[-4.7, 7.6, 0.2, 11.6]] },
];

// ---------- Landscape (from the listing photos) ----------
export const SHED = { x0: -4.9, z0: 0.6, x1: -2.525, z1: 4.21, hFront: 2.15, hBack: 1.95 };   // back to the NNE fence, door faces the house
export const LANDSCAPE = {
  deck: OUTDOOR[0].rects,
  turf: OUTDOOR[1].rects,
  gravel: [[-4.947, 7.4, 0.2, 11.841], [0.2, 8.72, 8.0, 11.841], [8.0, 10.1, 15.5, 11.841], [0.0, -2.159, 22.49, -0.2], [22.49, -2.159, 27.051, 3.21], [22.19, 10.28, 27.051, 11.841], [15.5, 10.28, 22.19, 11.841]] /* gravel in front of bedroom 3 and beside the drive */,
  soil: [[-4.947, -0.15, -4.45, 7.4], [-0.45, 0.0, 0.0, 5.18], ...[[0.95, 2.2], [3.7, 4.95]].flatMap(([a, b]) => [[a, 11.0, b, 11.25, 0.38], [a, 11.35, b, 11.8, 0.8]])],
  // concrete drive: level with the garage floor at the house (20 mm weather lip), falling evenly to the roadside edge
  driveway: { x0: 20.6, face: 22.14, top: 22.49, x1: 27.051, z0: 3.21, z1: 10.28, yTop: H.ffl - 0.02, yRoad: 0.04 },
  frontLawn: [],
  sleepers: [ // edging, planters and benches (x0,z0,x1,z1,height)
    [-4.5, -0.15, -4.4, 0.6, 0.22], [-4.5, 4.21, -4.4, 7.4, 0.22], [-0.52, 0.0, -0.42, 5.18, 0.2],
    // two split planters on the back fence, each stepped (reverse L in section): low front tier, high back tier; Weber between them
    ...[[0.85, 2.3], [3.6, 5.05]].flatMap(([a, b]) => [[a, 10.9, b, 11.0, 0.42], [a, 11.25, b, 11.35, 0.85], [a, 11.0, a + 0.1, 11.8, 0.85], [b - 0.1, 11.0, b, 11.8, 0.85]]),
    // courtyard seating: U of sleeper benches; the turf-side bench runs to the fence with a backrest along the lawn edge
    [-4.8, 7.4, -2.25, 7.98, 0.42],   // lawn-side bench: two thirds the courtyard width, no backrest
    [-4.9, 7.98, -4.35, 11.79, 0.42], [-4.35, 11.25, -0.9, 11.79, 0.42],
    [-4.94, 7.4, -4.8, 11.835, 0.85], [-4.8, 11.7, -0.9, 11.835, 0.85]],
  fences: [ // x0,z0,x1,z1, height (6 mm outside the turf and gravel edges)
    [-4.953, -2.165, -4.953, 11.847, 1.8], [-4.953, -2.165, 20.6, -2.165, 1.8], [-4.953, 11.847, 22.19, 11.847, 1.8]],
  hedge: [[22.7, -2.11, 27.0, -1.35, 1.8], [26.25, -1.35, 27.0, 1.3, 1.8]],   // L-shaped hedge: along the side boundary, then along the street
  weber: [2.95, 11.25],
  shrubs: [...Array.from({ length: 9 }, (_, i) => [-4.7, 0.3 + i * 0.82, 0.22]).filter(([, z]) => z < 0.35 || z > 4.45), ...Array.from({ length: 6 }, (_, i) => [-0.22, 0.35 + i * 0.85, 0.2]),
    ...[1.25, 1.9, 4.05, 4.7].map(x => [x, 11.58, 0.22]).map(([x, z, r]) => [x, z, r, 0.8]), ...[1.6, 4.35].map(x => [x, 11.13, 0.13, 0.38])],
  wallLights: [[1.13, 5.18, 0, 1], [7.45, 5.18, 0, 1], [20.75, 4.24, 1, 0], [22.49, 1.37, 1, 0], [22.19, 5.5, 1, 0, 2.5], [22.19, 9.1, 1, 0, 2.5], [15.5, 9.4, -1, 0, H.head + 0.2]]   // two lights above the garage door,  // from the electrical plan: deck wall lights, entry lantern, three sensor lights
};

// Approximate neighbouring houses (from 2026 aerial imagery; outlines estimated, single storey)
export const NEIGHBOURS = [
  { x0: 3.0, z0: -14.4, x1: 24.0, z1: -3.7, ridge: 4.9, eave: 2.7, ridgeAlong: 'x' },
  { x0: 2.5, z0: 13.4, x1: 24.0, z1: 24.4, ridge: 4.9, eave: 2.7, ridgeAlong: 'x' },
  { x0: -24.0, z0: -1.0, x1: -11.0, z1: 10.0, ridge: 4.8, eave: 2.7, ridgeAlong: 'z' },
  { x0: -24.0, z0: -15.0, x1: -11.0, z1: -4.0, ridge: 4.8, eave: 2.7, ridgeAlong: 'z' },
  { x0: -24.0, z0: 13.0, x1: -11.0, z1: 24.0, ridge: 4.8, eave: 2.7, ridgeAlong: 'z' },
];

// ---------- Geometry builders ----------
function box(x0, y0, z0, x1, y1, z1) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
function segBox(a, b, t, y0, y1, s, e, side = 0) {
  // box along segment a->b from distance s to e, thickness t offset by side (0 centred, +1 toward normal)
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const ux_ = dx / L, uz_ = dz / L;
  const g = new THREE.BoxGeometry(e - s, y1 - y0, t);
  const ang = Math.atan2(-uz_, ux_);
  g.rotateY(ang);
  const m = (s + e) / 2;
  g.translate(a[0] + ux_ * m, (y0 + y1) / 2, a[1] + uz_ * m);
  return g;
}
function uvBoxWorld(g, scale = 1) {
  // planar world-space UVs so procedural textures tile at true size
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (ny > nx && ny > nz) { u = p.getX(i); v = p.getZ(i); }
    else if (nx > nz) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * scale, v * scale);
  }
  uv.needsUpdate = true; return g;
}

function mergeInto(list) {
  return list.length ? mergeGeoms(list) : null;
}
export function mergeGeoms(geoms) {
  // minimal merge (position, normal, uv) to avoid addon import in node
  let n = 0, idx = 0;
  const gs = geoms.map(g => g.index ? g.toNonIndexed() : g);
  gs.forEach(g => n += g.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// polygon (in a vertical plane along a wall) extruded to thickness: pts [[s,y],...] along a->b
function wallPoly(a, b, n, t, pts) {
  const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const ux_ = dx / L, uz_ = dz / L;
  // local x along wall, y up, z along inward normal
  const m = new THREE.Matrix4().set(
    ux_, 0, n[0], a[0],
    0, 1, 0, 0,
    uz_, 0, n[1], a[1],
    0, 0, 0, 1);
  g.applyMatrix4(m);
  return g;
}

// Solid built from a grid of cells: only outside faces are made, every corner is shared, so there are no
// hidden inner faces, doubled surfaces or hairline cracks. us, vs = grid lines; full(u, v) = is this cell solid;
// at(u, v, w) maps to world; the solid runs from w0 to w1.
function cellSolid(us, vs, full, w0, w1, at) {
  const uniq = a => [...a].sort((p, q) => p - q).filter((v, i, r) => !i || v - r[i - 1] > 1e-5);
  us = uniq(us); vs = uniq(vs); const P = [], N = [], o = at(0, 0, 0);
  const dir = (a, b, c) => { const q = at(a, b, c); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
  const quad = (a, b, c, d, n) => { const e1 = b.map((v, i) => v - a[i]), e2 = c.map((v, i) => v - a[i]);
    const x = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const f = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]; for (const q of f) { P.push(...q); N.push(...n); } };
  const on = us.slice(1).map((u, i) => vs.slice(1).map((v, j) => !!full((us[i] + u) / 2, (vs[j] + v) / 2)));
  const has = (i, j) => i >= 0 && j >= 0 && i < us.length - 1 && j < vs.length - 1 && on[i][j];
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) { if (!on[i][j]) continue; const [a, b, c, d] = [us[i], us[i + 1], vs[j], vs[j + 1]];
    quad(at(a, c, w1), at(b, c, w1), at(b, d, w1), at(a, d, w1), dir(0, 0, 1)); quad(at(a, c, w0), at(b, c, w0), at(b, d, w0), at(a, d, w0), dir(0, 0, -1));
    if (!has(i - 1, j)) quad(at(a, c, w0), at(a, d, w0), at(a, d, w1), at(a, c, w1), dir(-1, 0, 0)); if (!has(i + 1, j)) quad(at(b, c, w0), at(b, d, w0), at(b, d, w1), at(b, c, w1), dir(1, 0, 0));
    if (!has(i, j - 1)) quad(at(a, c, w0), at(b, c, w0), at(b, c, w1), at(a, c, w1), dir(0, -1, 0)); if (!has(i, j + 1)) quad(at(a, d, w0), at(b, d, w0), at(b, d, w1), at(a, d, w1), dir(0, 1, 0)); }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); return uvBoxWorld(g);
}

export function buildHouse(M, opts = {}) {
  // M: materials map {wb, cor, cedar, frame, glass, frosted, garageDoor, entryDoor, roof, fascia, soffit, slab, floor, wallInt, ceiling, deck, turf, gravel, concrete, aggregate, fence, sleeper, hedge, neighbour, neighbourRoof, lawn}
  const root = new THREE.Group(); root.name = 'site';
  const occluders = []; // geometries that block sunlight (in plan frame)
  const groups = {};
  const add = (key, geom, cast = true, receive = true, occ = true) => {
    if (!geom) return;
    (groups[key] = groups[key] || { geoms: [], cast, receive }).geoms.push(geom);
    if (occ) occluders.push(geom);
  };

  // --- modelled horizontal weatherboards: each board is a sloped face with a shadow lip, rows on one grid for the whole house ---
  const BOARD = 0.15, LIP = 0.018;
  const boardRows = (A, dx, dz, nx, nz, span, y0, y1) => {   // span(yb) -> [s, e] or null
    const P = [], push = (u, y, d) => P.push(A[0] + dx * u + nx * d, y, A[1] + dz * u + nz * d);
    const quad = (a, b, c, e) => { push(...a); push(...b); push(...c); push(...a); push(...c); push(...e); };
    for (let k = Math.floor((y0 - 0.12) / BOARD); 0.12 + k * BOARD < y1; k++) {
      const yb = 0.12 + k * BOARD, lo = Math.max(yb, y0), hi = Math.min(yb + BOARD, y1); if (hi - lo < 0.004) continue;
      const r = span(yb); if (!r) continue; const [u0, u1] = r; if (u1 - u0 < 0.005) continue;
      const dAt = y => LIP * (y - yb) / BOARD;
      quad([u0, lo, dAt(lo)], [u1, lo, dAt(lo)], [u1, hi, dAt(hi)], [u0, hi, dAt(hi)]);              // board face, leaning in toward the top
      if (yb >= y0 - 1e-4) quad([u0, lo, LIP], [u1, lo, LIP], [u1, lo, 0], [u0, lo, 0]);               // lip: the shadow line under each board
      for (const u of [u0, u1]) { push(u, lo, dAt(lo)); push(u, hi, dAt(hi)); push(u, lo, LIP); push(u, hi, dAt(hi)); push(u, hi, LIP); push(u, lo, LIP); }   // end caps
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    // faces are drawn double sided (material), so winding does not matter
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.computeVertexNormals(); uvBoxWorld(g); return g;
  };

  // --- modelled vertical cedar shiplap: 140 mm boards with an 8 mm shadow rebate between them ---
  const SHIP = 0.14, REB = 0.008, RD = 0.012;
  const SHIPMAT = { cedar: ['cedarBoard', 'cedarDark'], cor: ['charBoard', 'charDark'] };   // the black cladding is charcoal shiplap too
  const shiplap = (A, dx, dz, nx, nz, s, e, y0, topAt) => {
    const P = [], push = (u, y, d) => P.push(A[0] + dx * u + nx * d, y, A[1] + dz * u + nz * d);
    const quad = (a, b, c, f) => { push(...a); push(...b); push(...c); push(...a); push(...c); push(...f); };
    for (let ub = Math.floor(s / SHIP) * SHIP; ub < e; ub += SHIP) {
      const r0 = Math.max(ub, s), r1 = Math.min(ub + REB, e), f0 = Math.max(ub + REB, s), f1 = Math.min(ub + SHIP, e);
      if (r1 > r0 && r0 === ub && ub > s) quad([r0, y0, 0], [r0, topAt(r0), 0], [r0, topAt(r0), RD], [r0, y0, RD]);   // edge of the previous board
      if (r1 > r0) quad([r0, y0, RD], [r1, y0, RD], [r1, topAt(r1), RD], [r0, topAt(r0), RD]);   // rebate
      if (f1 > f0) { quad([f0, y0, 0], [f1, y0, 0], [f1, topAt(f1), 0], [f0, topAt(f0), 0]);       // board face
        if (f0 === ub + REB) quad([f0, y0, 0], [f0, topAt(f0), 0], [f0, topAt(f0), RD], [f0, y0, RD]); }   // board edge into the rebate
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.computeVertexNormals(); uvBoxWorld(g); return g;
  };

  // --- Exterior walls with openings ---
  const FOOT = [[0, 0, 5.65, 5.18], [5.65, 0.66, 7.5, 5.18], [7.5, 0, 8.0, 5.18], [8.0, 0, 22.49, 3.21], [8.0, 3.21, 20.75, 4.3], [8.0, 4.3, 15.5, 8.72], [15.5, 4.3, 22.19, 10.28]];
  const inFootRaw = (x, z) => FOOT.some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const inFoot = (x, z) => FOOT.some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const corners = new Set();
  const glassPanes = [];
  { const ends = [];
    for (const w of EXT_WALLS) if (w.clad === 'wb') for (const e of [w.a, w.b]) ends.push({ e, n: w.n });
    const done = new Set();
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const A = ends[i], B = ends[j];
      if (Math.hypot(A.e[0] - B.e[0], A.e[1] - B.e[1]) > 0.02 || Math.abs(A.n[0] * B.n[0] + A.n[1] * B.n[1]) > 0.1) continue;
      const out = [A.e[0] - (A.n[0] + B.n[0]) * 0.02, A.e[1] - (A.n[1] + B.n[1]) * 0.02];
      if (!inFootRaw(out[0], out[1]) && inFootRaw(A.e[0] + (A.n[0] + B.n[0]) * 0.05, A.e[1] + (A.n[1] + B.n[1]) * 0.05)) {   // inside corner seen from outside
        const k = A.e.join(); if (done.has(k)) continue; done.add(k);
        const xs = [A.e[0], A.e[0] - (A.n[0] + B.n[0]) * 0.04], zs = [A.e[1], A.e[1] - (A.n[1] + B.n[1]) * 0.04];
        add('wbBoard', uvBoxWorld(box(Math.min(...xs), 0.12, Math.min(...zs), Math.max(...xs), roofUnder(A.e[1]) - 0.005, Math.max(...zs))));
      }
    }
  }
  // where a wall turns away from the room (e.g. living wall to dining window) both linings run past the corner so it closes solid
  const turnsOut = (e, dx, dz, n) => inFootRaw(e[0] + dx * 0.02 - n[0] * -0.02, e[1] + dz * 0.02 - n[1] * -0.02) && inFootRaw(e[0] + dx * 0.02 - n[0] * 0.02, e[1] + dz * 0.02 - n[1] * 0.02);
  for (const w of EXT_WALLS) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const ops = [...w.openings].sort((p, q) => p.s - q.s);
    // cladding layer (outer 0.03) and framing+lining (inner)
    const pieces = [];
    let cur = 0;
    for (const o of ops) {
      if (o.s > cur) pieces.push([cur, o.s, 0, H.wallTop]);
      if (o.sill > 0.001) pieces.push([o.s, o.e, 0, o.sill]);
      pieces.push([o.s, o.e, o.head, H.wallTop]);
      cur = o.e;
    }
    if (cur < L) pieces.push([cur, L, 0, H.wallTop]);
    const nx = w.n[0], nz = w.n[1];
    const outerA = w.a, outerB = w.b;
    const clad = [], lining = [];
    const dx = (outerB[0] - outerA[0]) / L, dz = (outerB[1] - outerA[1]) / L;
    // a wall end is a convex (outside) corner when the space just beyond it is outside the house
    const convex = t => !inFoot(outerA[0] + dx * t + nx * 0.015, outerA[1] + dz * t + nz * 0.015);
    const cvA = convex(-0.02), cvB = convex(L + 0.02);
    for (const [end, cv, sg] of [[outerA, cvA, -1], [outerB, cvB, 1]]) {
      if (!cv) continue;
      const key = end.map(v => v.toFixed(2)).join(); if (corners.has(key)) continue; corners.add(key);
      // box corner flashing: wraps both cladding ends so the two planes never meet edge on edge
      const ux = dx * sg, uz = dz * sg, pts = [];
      for (const a of [-0.045, 0.004]) for (const b of [-0.004, 0.045]) pts.push([end[0] + ux * a + nx * b, end[1] + uz * a + nz * b]);
      const xs = pts.map(q => q[0]), zs = pts.map(q => q[1]);
      add(w.clad === 'wb' ? 'wbBoard' : SHIPMAT[w.clad] ? SHIPMAT[w.clad][0] : w.clad, uvBoxWorld(box(Math.min(...xs), 0.12, Math.min(...zs), Math.max(...xs), w.clad === 'wb' ? Math.max(H.wallTop, roofUnder(end[1]) - 0.005) : H.wallTop, Math.max(...zs))));
    }
    for (const [s0, e0, y0, y1] of pieces) {
      const s = s0 === 0 && cvA ? 0.035 : s0, e = e0 === L && cvB ? L - 0.035 : e0;
      if (e - s < 0.005 || y1 - y0 < 0.005) continue;
      if (SHIPMAT[w.clad]) {   // modelled shiplap (cedar, or charcoal-stained boards) over a backing
        const sg = shiplap(outerA, dx, dz, nx, nz, s, e, Math.max(y0, 0.12), () => y1); if (sg) add(SHIPMAT[w.clad][0], sg, true, true, false);
        clad.push(uvBoxWorld(segBox([outerA[0] + nx * 0.026, outerA[1] + nz * 0.026], [outerB[0] + nx * 0.026, outerB[1] + nz * 0.026], 0.018, Math.max(y0, 0.12), y1, s, e)));
      } else if (w.clad === 'wb') {   // real boards over a thin backing
        const bg = boardRows(outerA, dx, dz, nx, nz, () => [s, e], Math.max(y0, 0.12), y1); if (bg) add('wbBoard', bg, true, true, false);
        clad.push(uvBoxWorld(segBox([outerA[0] + nx * 0.024, outerA[1] + nz * 0.024], [outerB[0] + nx * 0.024, outerB[1] + nz * 0.024], 0.012, Math.max(y0, 0.12), y1, s, e)));
      } else {
        const g = segBox([outerA[0] + nx * 0.015, outerA[1] + nz * 0.015], [outerB[0] + nx * 0.015, outerB[1] + nz * 0.015], 0.03, Math.max(y0, 0.12), y1, s, e);
        clad.push(uvBoxWorld(g));
      }
    }
    { const s = cvA ? 0.035 : turnsOut(outerA, -dx, -dz, w.n) ? -0.14 : 0, e = cvB ? L - 0.035 : turnsOut(outerB, dx, dz, w.n) ? L + 0.14 : L;
      const g = cellSolid([s, e, ...ops.flatMap(o => [o.s, o.e])], [H.ffl, H.ceil, ...ops.flatMap(o => [Math.max(H.ffl, o.sill), Math.min(H.ceil, o.head)])],
        (u, y) => !ops.some(o => u > o.s && u < o.e && y > o.sill && y < o.head), 0.04, 0.14, (u, y, d) => [outerA[0] + dx * u + nx * d, y, outerA[1] + dz * u + nz * d]);
      if (g) lining.push(g); }
    clad.forEach(g => add(w.clad === 'wb' ? 'wbBoard' : SHIPMAT[w.clad] ? SHIPMAT[w.clad][1] : w.clad, g));
    lining.forEach(g => add('wallInt', g));
    // openings: frames + glass/doors
    for (const o of ops) {
      const fr = 0.05, depth = 0.09;
      const A = [outerA[0] + nx * 0.06, outerA[1] + nz * 0.06], B = [outerB[0] + nx * 0.06, outerB[1] + nz * 0.06];
      if (o.kind === 'entry') continue;
      if (o.kind === 'garage') continue;
      if (false) {
        const g = segBox(A, B, 0.05, o.sill, o.head, o.s, o.e);
        add(o.kind === 'garage' ? 'garageDoor' : 'entryDoor', uvBoxWorld(g));
        continue;
      }
      add('frame', segBox(A, B, depth, o.sill, o.sill + fr, o.s, o.e));
      add('frame', segBox(A, B, depth, o.head - fr, o.head, o.s, o.e));
      add('frame', segBox(A, B, depth, o.sill, o.head, o.s, o.s + fr));
      add('frame', segBox(A, B, depth, o.sill, o.head, o.e - fr, o.e));
      { // aluminium facing: laps 28 mm over the cladding all round, so board ends finish behind it
        const q = 0.028, yb = o.sill > ffl + 0.01 ? o.sill - q : o.sill - 0.018;
        const inn = (u, y) => u > o.s + 0.02 && u < o.e - 0.02 && y > o.sill + 0.02 && y < o.head - 0.02;
        add('frame', cellSolid([o.s - q, o.s + 0.02, o.e - 0.02, o.e + q], [yb, o.sill + 0.02, o.head - 0.02, o.head + q], (u, y) => !inn(u, y), -0.012, 0.0145, (u, y, d) => [outerA[0] + dx * u + nx * d, y, outerA[1] + dz * u + nz * d]), true, true, false); }
      const width = o.e - o.s;
      if (o.anim) continue;   // panes are animated objects
      const nMull = o.kind === 'slider' ? (width > 4 ? 3 : 1) : (width > 1.2 && o.sill > 1 ? 1 : 0);
      for (let k = 1; k <= nMull; k++) {
        const m = o.s + width * k / (nMull + 1);
        add('frame', segBox(A, B, depth, o.sill, o.head, m - 0.03, m + 0.03));
      }
      if (o.kind === 'win' && o.sill < 0.5 && width < 1.0) { /* tall narrow window: transom bar */ }
      const gp = segBox(A, B, 0.012, o.sill + fr, o.head - fr, o.s + fr, o.e - fr);
      glassPanes.push({ geom: gp, frosted: !!o.frosted, name: o.name });
      if (o.frosted) occluders.push(gp); // obscure glass still lets light in; treat as transmitting for sun hours below
    }
  }
  // frosted panes are translucent: remove them from occluders (sun still enters)
  for (const p of glassPanes) { const i = occluders.indexOf(p.geom); if (i >= 0) occluders.splice(i, 1); }

  // --- Gable and upper wall infills (above wallTop up to roof underside) ---
  const ridgeZ = H.ridgeZ;
  const infill = (a, b, n, clad) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const zAt = s => a[1] + (b[1] - a[1]) * s / L;
    const samples = [0, L];
    const za = a[1], zb = b[1];
    if ((za - ridgeZ) * (zb - ridgeZ) < 0) samples.splice(1, 0, (ridgeZ - za) / (zb - za) * L);
    const top = samples.map(s => [s, roofUnder(zAt(s)) + 0.02]);
    if (top.every(p => p[1] <= H.wallTop + 0.01)) return;
    const pts = [[0, H.wallTop - 0.02], ...top, [L, H.wallTop - 0.02]].reverse();
    if (SHIPMAT[clad]) {   // shiplap boards following the rake, backing behind
      const g = wallPoly([a[0] + n[0] * 0.017, a[1] + n[1] * 0.017], [b[0] + n[0] * 0.017, b[1] + n[1] * 0.017], n, 0.12, pts.map(([q, y]) => [Math.min(L - 0.012, Math.max(0.012, q)), y])); uvBoxWorld(g); add(SHIPMAT[clad][1], g);
      const topAt = u => { for (let i = 0; i < top.length - 1; i++) { const [s0, y0] = top[i], [s1, y1] = top[i + 1]; if (u >= s0 - 1e-6 && u <= s1 + 1e-6) return y0 + (y1 - y0) * (u - s0) / (s1 - s0 || 1); } return top[top.length - 1][1]; };
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, sg = shiplap(a, dx, dz, n[0], n[1], 0, L, H.wallTop, u => topAt(u) - 0.02);
      if (sg) add(SHIPMAT[clad][0], sg, true, true, false);
      return;
    }
    if (clad === 'wb') {   // boards stepped under the roof line, backing set in behind them
      const g = wallPoly([a[0] + n[0] * 0.018, a[1] + n[1] * 0.018], [b[0] + n[0] * 0.018, b[1] + n[1] * 0.018], n, 0.12, pts); uvBoxWorld(g); add('wbBoard', g);
      const topAt = u => { for (let i = 0; i < top.length - 1; i++) { const [s0, y0] = top[i], [s1, y1] = top[i + 1]; if (u >= s0 - 1e-6 && u <= s1 + 1e-6) return y0 + (y1 - y0) * (u - s0) / (s1 - s0 || 1); } return top[top.length - 1][1]; };
      const span = yb => { const yy = yb + BOARD * 0.5; let u0 = null, u1 = null; for (let u = 0; u <= L + 1e-6; u += 0.02) if (topAt(u) >= yy) { if (u0 === null) u0 = u; u1 = u; } return u0 === null ? null : [u0, u1]; };
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, bg = boardRows(a, dx, dz, n[0], n[1], span, H.wallTop, Math.max(...top.map(t => t[1])));
      if (bg) add('wbBoard', bg, true, true, false);
      return;
    }
    const g = wallPoly([a[0] + n[0] * 0.0, a[1] + n[1] * 0.0], [b[0], b[1]], n, 0.14, pts);
    uvBoxWorld(g);
    add(clad, g);
  };
  infill([0, 5.18], [0, 0], [1, 0], 'wb');                 // living rear end (half gable)
  infill([8.0, 5.18], [0, 5.18], [0, -1], 'wb');           // living tall WNW wall
  infill([8.0, 8.72], [8.0, 5.18], [1, 0], 'wb');          // master gable end
  infill([15.5, 8.72], [8.0, 8.72], [0, -1], 'wb');        // master WNW wall top
  infill([15.5, 10.28], [15.5, 8.72], [1, 0], 'cor');      // garage side gable piece
  infill([22.49, 0], [22.49, 4.3], [-1, 0], 'cedar');      // road gable over bed 3 and entry
  // cedar closing the porch: return between the garage face and the bedroom gable, and the head over the porch opening
  add('cedar', uvBoxWorld(box(22.19, H.head + 0.1, 4.3, 22.49, roofUnder(4.3) + 0.02, 4.44)));   // above the porch only
  add('cedar', uvBoxWorld(box(22.35, H.head + 0.1, 3.21, 22.49, H.wallTop, 4.3)));
  add('ceiling', box(20.75, H.head + 0.1, 3.21, 22.35, H.head + 0.13, 4.3), false, true, false);   // white porch ceiling
  infill([22.19, 4.3], [22.19, 10.28], [-1, 0], 'cor');    // road gable over garage
  infill([0, 0], [22.49, 0], [0, 1], 'cor');

  // --- Roof ---
  const roofPlane = (x0, x1, z0, z1) => {
    // rectangle in plan; height from roofUnder(z) + roofT, with thickness
    const g = new THREE.BufferGeometry();
    const yTop = z => roofUnder(z) + H.roofT, yBot = z => roofUnder(z);
    const v = [], uv = [];
    const quad = (p) => { // p: 4 points [x,y,z]
      v.push(...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]);
      const u = q => [q[0], q[2]];
      uv.push(...u(p[0]), ...u(p[1]), ...u(p[2]), ...u(p[0]), ...u(p[2]), ...u(p[3]));
    };
    quad([[x0, yTop(z0), z0], [x0, yTop(z1), z1], [x1, yTop(z1), z1], [x1, yTop(z0), z0]]); // top (normal up)
    const nTop = v.length;
    quad([[x0, yBot(z0), z0], [x1, yBot(z0), z0], [x1, yBot(z1), z1], [x0, yBot(z1), z1]]); // underside
    quad([[x0, yBot(z0), z0], [x0, yBot(z1), z1], [x0, yTop(z1), z1], [x0, yTop(z0), z0]]);
    quad([[x1, yBot(z0), z0], [x1, yTop(z0), z0], [x1, yTop(z1), z1], [x1, yBot(z1), z1]]);
    quad([[x0, yBot(z0), z0], [x0, yTop(z0), z0], [x1, yTop(z0), z0], [x1, yBot(z0), z0]]);
    quad([[x0, yBot(z1), z1], [x1, yBot(z1), z1], [x1, yTop(z1), z1], [x0, yTop(z1), z1]]);
    const mk = (vv, uu) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vv, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uu, 2)); g.computeVertexNormals(); return g; };
    const under = mk(v.slice(nTop), uv.slice(nTop / 3 * 2)); under.translate(0, -0.002, 0);
    add('fascia', under, true, true, false);   // underside and cut edges: black aluminium
    return mk(v.slice(0, nTop), uv.slice(0, nTop / 3 * 2));
  };
  add('roof', roofPlane(-0.15, 22.64, -0.32, ridgeZ));
  add('roof', roofPlane(7.85, 15.5, ridgeZ, 9.04));
  add('roof', roofPlane(15.5, 22.64, ridgeZ, 10.6));
  add('roof', roofPlane(-0.15, 7.85, ridgeZ, ridgeZ + 0.22)); // barge over the tall living wall
  // fascia + gutters (box along eaves)
  const fasc = (x0, x1, z) => { const y = roofUnder(z); add('fascia', box(x0, y - 0.2, z - 0.07, x1, y + H.roofT, z + 0.07)); };
  fasc(-0.15, 22.64, -0.32); fasc(7.85, 15.5, 9.04); fasc(15.5, 22.64, 10.6);
  // soffits (flat linings under eaves)
  const sof = (x0, x1, z0, z1) => { const y = Math.min(roofUnder(z0), roofUnder(z1)) - 0.01; add('soffit', box(x0 + 0.004, y - 0.02, Math.min(z0, z1), x1 - 0.004, y, Math.max(z0, z1)), false, true); };
  sof(-0.15, 22.64, -0.32, 0.0); sof(7.85, 15.5, 8.72, 9.04); sof(15.5, 22.64, 10.28, 10.6);

  // --- Slab, floors, ceilings ---
  // each level is one continuous solid following the house outline, set in by k from the outside faces
  const GAR = [15.5, 4.3, 22.19, 10.28], inGar = (x, z) => x > GAR[0] && z > GAR[1];
  const plate = (k, y0, y1, keep = () => true) => { const ks = [-k, 0, k], q = k - 1e-4;
    return cellSolid(FOOT.flatMap(r => ks.flatMap(d => [r[0] + d, r[2] + d])), FOOT.flatMap(r => ks.flatMap(d => [r[1] + d, r[3] + d])),
      (x, z) => keep(x, z) && [[0, 0], [q, 0], [-q, 0], [0, q], [0, -q], [q, q], [q, -q], [-q, q], [-q, -q]].every(([a, b]) => inFootRaw(x + a, z + b)), y0, y1, (x, z, y) => [x, y, z]); };
  const inHouse = (x, z) => !inGar(x, z);
  add('slab', plate(0.05, 0, 0.12), true, true, false);                    // foundation, recessed 5 cm behind the cladding
  add('slab', plate(0.095, 0.12, H.ffl - 0.012, inHouse), false, false, false);
  add('floor', plate(0.05, H.ffl - 0.012, H.ffl, inHouse), false, true, false);
  add('garageFloor', plate(0.05, 0.12, H.ffl, inGar), false, true, false);
  add('ceiling', plate(0.045, H.ceil, H.ceil + 0.03), true, true, true);
  // kitchen bulkhead with skylight well (over island)
  add('ceiling', box(8.35, H.ceil - 0.14, 1.7, 11.25, H.ceil, 3.3), true, true, false);

  // --- Interior walls ---
  for (const w of INT_WALLS) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uz = (w.b[1] - w.a[1]) / L, dh = H.doorHead + 0.1;
    add('wallInt', cellSolid([0, L, ...w.doors.flat()], [H.ffl, dh, H.ceil], (u, y) => y > dh || !w.doors.some(d => u > d[0] && u < d[1]), -w.t / 2, w.t / 2, (u, y, d) => [w.a[0] + ux * u - uz * d, y, w.a[1] + uz * u + ux * d]));
  }

  add('wallInt', uvBoxWorld(box(8.0, H.ffl, 5.155, 8.14, H.ceil, 5.18)));
  add('wallInt', uvBoxWorld(box(11.735, H.doorHead + 0.1, 3.27, 11.825, H.ceil, 4.3)));
  add('wallInt', uvBoxWorld(box(11.13, H.ffl, 3.07, 11.825, H.ceil, 3.27)));   // 200 mm white wall closing the end of the tall cupboards   // wall over the hall to kitchen slider
  // kitchen side of the master wall brought out flush with the dining wall (no step at the mirror)
  add('wallInt', uvBoxWorld(box(8.0, H.ffl, 5.04, 11.0, H.ceil, 5.157)));
  add('wallInt', uvBoxWorld(box(11.0, H.doorHead + 0.1, 5.04, 11.735, H.ceil, 5.157)));   // tall cupboards sit flush with this return
  // --- Joinery, appliances and furniture (from the listing photos) ---
  buildInterior((k, g) => add(k, g, true, true, false), H);

  // --- Landscape ---
  const flat = (key, rects, y0, y1, occ = false) => rects.forEach(r => add(key, uvBoxWorld(box(r[0], y0, r[1], r[2], y1, r[3])), false, true, occ));
  flat('deck', LANDSCAPE.deck, 0.0, 0.2);
  flat('turf', LANDSCAPE.turf, 0.0, 0.035);
  flat('gravel', LANDSCAPE.gravel, 0.0, 0.03);
  for (const r of LANDSCAPE.soil) add('soil', uvBoxWorld(box(r[0], 0, r[1], r[2], r[4] || 0.06, r[3])), false, true, false);
  { const D = LANDSCAPE.driveway;   // one sloping slab from the garage and entry to the road, plus the level porch landing
    const shape = new THREE.Shape([[D.face, 0], [D.x1, 0], [D.x1, D.yRoad], [D.top, D.yTop], [D.face, D.yTop]].map(p => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: D.z1 - D.z0, bevelEnabled: false }); g.translate(0, 0, D.z0); add('aggregate', uvBoxWorld(g), true, true, false);
    add('aggregate', uvBoxWorld(box(D.x0, 0, D.z0 - 0.02, D.top, D.yTop, 4.32)), false, true, false); }
  flat('lawn', LANDSCAPE.frontLawn, 0.0, 0.025);
  for (const s of LANDSCAPE.sleepers) add('sleeper', uvBoxWorld(box(s[0], 0, s[1], s[2], s[4], s[3])), true, true, false);
  for (const f of LANDSCAPE.fences) {
    const [x0, z0, x1, z1, h] = f;
    const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = -uz, nz = ux;
    const off = (d) => [[x0 + nx * d, z0 + nz * d], [x1 + nx * d, z1 + nz * d]];
    const parts = [];
    for (let s = 0; s < L - 0.01; s += 0.105) parts.push(uvBoxWorld(segBox(...off(0.012), 0.022, 0.03, h - 0.005 * ((s * 37) % 1), s, Math.min(L, s + 0.09))));   // 90 mm slats, 15 mm gaps
    for (const y of [0.25, h - 0.3]) parts.push(uvBoxWorld(segBox(...off(-0.035), 0.045, y, y + 0.09, 0, L)));   // rails
    for (let s = 0; s <= L + 0.01; s += 2.4) parts.push(uvBoxWorld(segBox(...off(-0.035), 0.1, 0, h + 0.03, Math.max(0, s - 0.05), Math.min(L, s + 0.05))));
    for (const g of parts) add('fenceSlat', g, true, true, true);
  }
  { let sd = 5; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (const h of LANDSCAPE.hedge) {   // clipped hedge: a solid core with leafy clumps over its faces
      const [x0, z0, x1, z1, ht] = h; add('hedge', box(x0 + 0.08, 0, z0 + 0.08, x1 - 0.08, ht - 0.08, z1 - 0.08));
      const alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0, w = alongX ? z1 - z0 : x1 - x0;
      for (let t = 0.2; t < L; t += 0.32) for (let y = 0.35; y < ht; y += 0.38) for (const side of [-1, 1]) {
        const r = 0.2 + rn() * 0.06, g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + rn() * 0.3), p.getY(i) * (0.85 + rn() * 0.3), p.getZ(i) * (0.85 + rn() * 0.3));
        g.computeVertexNormals(); const off = side * (w / 2 - r * 0.55), yy = Math.min(y, ht - r * 0.6);
        g.translate(alongX ? x0 + t : (x0 + x1) / 2 + off, yy, alongX ? (z0 + z1) / 2 + off : z0 + t); add('plant', g, true, true, false); } } }
  // garden shed: black-stained vertical boards, mono-pitch dark roof, ledged door facing the turf
  { const S = SHED, w = 0.04, D = 0.82;
    const shape = new THREE.Shape([new THREE.Vector2(S.x0, 0), new THREE.Vector2(S.x1, 0), new THREE.Vector2(S.x1, S.hFront), new THREE.Vector2(S.x0, S.hBack)]);
    for (const z of [S.z0, S.z1 - w]) { const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }); g.translate(0, 0, z); uvBoxWorld(g); add('fence', g); }
    add('fence', uvBoxWorld(box(S.x0, 0, S.z0 + w, S.x0 + w, S.hBack, S.z1 - w)));
    const zm = (S.z0 + S.z1) / 2, d0 = zm - D / 2, d1 = zm + D / 2;
    add('fence', uvBoxWorld(box(S.x1 - w, 0, S.z0 + w, S.x1, S.hFront, d0)));
    add('fence', uvBoxWorld(box(S.x1 - w, 0, d1, S.x1, S.hFront, S.z1 - w)));
    add('fence', uvBoxWorld(box(S.x1 - w, 1.95, d0, S.x1, S.hFront, d1)));
    add('shedDoor', uvBoxWorld(box(S.x1 - w - 0.005, 0.03, d0 + 0.005, S.x1 + 0.012, 1.94, d1 - 0.005)));
    add('blackMetal', box(S.x1 + 0.012, 0.95, d1 - 0.12, S.x1 + 0.04, 1.1, d1 - 0.09), true, true, false);
    const rise = S.hFront - S.hBack, run = S.x1 - S.x0 + 0.3, ang = Math.atan2(rise, run);
    const r = new THREE.BoxGeometry(Math.hypot(run, rise), 0.05, S.z1 - S.z0 + 0.2); r.rotateZ(ang); r.translate((S.x0 + S.x1) / 2 + 0.05, (S.hFront + S.hBack) / 2 + 0.04, zm); uvBoxWorld(r); add('shedRoof', r); }
  // shrubs (lavender, rosemary, hebe)
  { let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [x, z, r, y0 = 0] of LANDSCAPE.shrubs) for (let k = 0; k < 4; k++) {
      const g = new THREE.IcosahedronGeometry(r * (0.6 + rnd() * 0.5), 2); g.scale(1, 0.75, 1);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + rnd() * 0.3), p.getY(i) * (0.85 + rnd() * 0.3), p.getZ(i) * (0.85 + rnd() * 0.3));
      g.computeVertexNormals(); g.translate(x + (rnd() - 0.5) * r, y0 + 0.06 + r * 0.55, z + (rnd() - 0.5) * r * 1.4); add(rnd() > 0.7 ? 'plantGrey' : 'plant', g, true, true, false);
    } }
  // fire pit in the courtyard: steel bowl on a hollow box of grey concrete blocks
  { const cx = -2.75, cz = 9.6, h = 0.4, o = 0.3, t = 0.1;
    for (const [x0, z0, x1, z1] of [[cx - o, cz - o, cx + o, cz - o + t], [cx - o, cz + o - t, cx + o, cz + o], [cx - o, cz - o + t, cx - o + t, cz + o - t], [cx + o - t, cz - o + t, cx + o, cz + o - t]])
      add('aggregate', uvBoxWorld(box(x0, 0, z0, x1, h, z1)), true, true, true);
    for (const y of [0.2]) for (const [x0, z0, x1, z1] of [[cx - o - 0.004, cz - o - 0.004, cx + o + 0.004, cz - o], [cx - o - 0.004, cz + o, cx + o + 0.004, cz + o + 0.004], [cx - o - 0.004, cz - o, cx - o, cz + o], [cx + o, cz - o, cx + o + 0.004, cz + o]])
      add('groove', box(x0, y - 0.005, z0, x1, y + 0.005, z1), false, true, false);   // block coursing joint
    const prof = []; for (let i = 0; i <= 8; i++) { const a = i / 8; prof.push(new THREE.Vector2(0.001 + 0.35 * Math.sin(a * Math.PI / 2), -0.17 * Math.cos(a * Math.PI / 2))); }
    for (let i = 8; i >= 0; i--) { const a = i / 8; prof.push(new THREE.Vector2(0.001 + 0.335 * Math.sin(a * Math.PI / 2), 0.012 - 0.155 * Math.cos(a * Math.PI / 2))); }
    const bowl = new THREE.LatheGeometry(prof, 48); bowl.translate(cx, h + 0.17, cz); /* shallow steel dish with wall thickness */ add('blackMetal', bowl, true, true, false);
    const rim = new THREE.TorusGeometry(0.345, 0.008, 6, 48); rim.rotateX(Math.PI / 2); rim.translate(cx, h + 0.17, cz); add('blackMetal', rim, true, true, false);
    for (let i = 0; i < 5; i++) { const l = new THREE.CylinderGeometry(0.03, 0.03, 0.35, 8); l.rotateZ(Math.PI / 2); l.rotateY(i * 1.3); l.translate(cx, h + 0.07 + (i % 2) * 0.03, cz); add('sleeper', l, true, true, false); } }
  // Weber kettle barbecue between the planters (black enamel bowl and lid, three legs, ash catcher, wheels)
  { const [wx, wz] = LANDSCAPE.weber, Y = 0.72;
    const bowl = new THREE.SphereGeometry(0.29, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowl.translate(wx, Y, wz); add('enamelBlack', bowl, true, true, false);
    const lid = new THREE.SphereGeometry(0.295, 40, 16, 0, Math.PI * 2, 0, Math.PI * 0.42); lid.scale(1, 0.85, 1); lid.translate(wx, Y + 0.005, wz); add('enamelBlack', lid, true, true, false);
    const vent = new THREE.CylinderGeometry(0.04, 0.045, 0.02, 20); vent.translate(wx, Y + 0.25, wz); add('steel', vent, true, true, false);
    const hdl = new THREE.TorusGeometry(0.06, 0.012, 8, 20, Math.PI); hdl.translate(wx, Y + 0.255, wz); add('blackMetal', hdl, true, true, false);
    const ring = new THREE.TorusGeometry(0.295, 0.008, 6, 48); ring.rotateX(Math.PI / 2); ring.translate(wx, Y, wz); add('steel', ring, true, true, false);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.4, lx = wx + Math.cos(a) * 0.24, lz = wz + Math.sin(a) * 0.24;
      const leg = new THREE.CylinderGeometry(0.012, 0.012, Y - 0.12, 10); const t = new THREE.Vector3(wx - lx, 0, wz - lz).multiplyScalar(0.55);
      leg.translate(0, (Y - 0.12) / 2, 0); leg.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, t.x / (Y - 0.12), 0, t.z / (Y - 0.12), 0)); leg.translate(lx, 0, lz); add('steel', leg, true, true, false);
      if (i < 2) { const wh = new THREE.CylinderGeometry(0.07, 0.07, 0.03, 20); wh.rotateZ(Math.PI / 2); wh.rotateY(a); wh.translate(lx, 0.07, lz); add('blackMetal', wh, true, true, false); } }
    const ash = new THREE.CylinderGeometry(0.13, 0.11, 0.06, 24); ash.translate(wx, 0.32, wz); add('steel', ash, true, true, false); }
  // outdoor wall lights (black up/down cylinders)
  for (const [x, z, nx, nz, y = 1.95] of LANDSCAPE.wallLights) {
    const g = new THREE.CylinderGeometry(0.045, 0.045, 0.2, 20); g.translate(x + nx * 0.047, y, z + nz * 0.047); add('blackMetal', g, true, true, false);
    const e = new THREE.CircleGeometry(0.035, 16); e.rotateX(Math.PI / 2); e.translate(x + nx * 0.047, y - 0.101, z + nz * 0.047); add('outLight', e, false, false, false);
  }

  // --- Neighbours (approximate) ---
  const nb = [];
  for (const n of NEIGHBOURS) {
    const g = [];
    g.push(box(n.x0, 0, n.z0, n.x1, n.eave, n.z1));
    const rise = n.ridge - n.eave;
    if (n.ridgeAlong === 'x') {
      const shape = new THREE.Shape([new THREE.Vector2(n.z0 - 0.4, n.eave - 0.1), new THREE.Vector2(n.z1 + 0.4, n.eave - 0.1), new THREE.Vector2((n.z0 + n.z1) / 2, n.ridge)]);
      const r = new THREE.ExtrudeGeometry(shape, { depth: n.x1 - n.x0 + 0.6, bevelEnabled: false });
      r.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, n.x0 - 0.3, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
      g.push(r);
    } else {
      const shape = new THREE.Shape([new THREE.Vector2(n.x0 - 0.4, n.eave - 0.1), new THREE.Vector2(n.x1 + 0.4, n.eave - 0.1), new THREE.Vector2((n.x0 + n.x1) / 2, n.ridge)]);
      const r = new THREE.ExtrudeGeometry(shape, { depth: n.z1 - n.z0 + 0.6, bevelEnabled: false });
      r.translate(0, 0, n.z0 - 0.3);
      g.push(r);
    }
    nb.push(...g);
  }

  // build meshes
  if (!opts.geometryOnly) {
    for (const [key, grp] of Object.entries(groups)) {
      const mesh = new THREE.Mesh(mergeInto(grp.geoms), M[key] || M.default);
      mesh.castShadow = grp.cast; mesh.receiveShadow = grp.receive; mesh.name = key;
      root.add(mesh);
    }
    const glass = new THREE.Mesh(mergeInto(glassPanes.filter(p => !p.frosted).map(p => p.geom)), M.glass);
    glass.name = 'glass'; root.add(glass);
    const frosted = glassPanes.filter(p => p.frosted);
    if (frosted.length) { const fm = new THREE.Mesh(mergeInto(frosted.map(p => p.geom)), M.frosted); fm.name = 'frosted'; root.add(fm); }
    const nbGroup = new THREE.Group(); nbGroup.name = 'neighbours';
    const walls = nb.filter((_, i) => i % 2 === 0), roofs = nb.filter((_, i) => i % 2 === 1);
    const wm = new THREE.Mesh(mergeInto(walls.map(g => uvBoxWorld(g))), M.neighbour); wm.castShadow = wm.receiveShadow = true;
    const rm = new THREE.Mesh(mergeInto(roofs.map(g => g.index ? g.toNonIndexed() : g)), M.neighbourRoof); rm.castShadow = rm.receiveShadow = true;
    nbGroup.add(wm, rm); root.add(nbGroup);
  }
  return { root, occluders, neighbourGeoms: nb, glassPanes, groups };
}
