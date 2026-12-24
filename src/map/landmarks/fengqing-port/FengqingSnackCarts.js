import { streetCameraBox } from '../../urban/StreetCamera.js';
import { showDuring } from '../../../game/CityRhythm.js';
import * as THREE from 'three';
import { markShared, mergeWithVertexColors } from '../../../player/ProceduralAssetUtils.js';
import { box, cylinder, rod, decal } from '../../../player/ShopTruckModel.js';
import { getCartAtlas } from './FengqingCartSigns.js';
import { stockCounter } from './FengqingCartFood.js';
import { addPart, promenadeMaterial } from '../../urban/PromenadeMaterials.js';

const BRASS = 0xd59f54, IVORY = 0xf7dfb5, IRON = 0x283e3d, TEAK = 0xa6683d;
const prototypes = new Map();

// 坐标与朝向只存一份。沿展亭东南角错开，留出转身看江的空间，不跨主路、升空区和原有楼梯。
export const CARTS = [
  { id: 'noodles', x: -453.0, z: 443.3, yaw: -.54, sweet: false, start:6, end:2 },
  { id: 'sweets', x: -448.4, z: 446.4, yaw: -.94, sweet: true, start:9, end:2 },
];

function lettering(parts, rect, x, y, z, width, height, yaw, sweet) {
  const [u, v, w, h] = rect;
  // 沿用手推车牌面原有的 1024 × 512 UV 工具。两幅画分列在同一图集上下两半。
  decal(parts, [u, (sweet ? 256 : 0) + v / 2, w, h / 2], x, y, z, width, height, yaw);
}

function addWheel(parts, x, z) {
  const axis = [Math.PI / 2, 0, 0];
  parts.push({ geo: new THREE.TorusGeometry(.203, .037, 5, 16), color: IRON, pos: [x, .24, z] });
  parts.push({ geo: new THREE.TorusGeometry(.166, .015, 4, 16), color: BRASS, pos: [x, .24, z] });
  cylinder(parts, 0xad7245, x, .24, z, .056, .056, .102, axis, 10);
  for (let i = 0; i < 4; i++) {
    const dx = .169 * Math.cos(i * Math.PI / 4), dy = .169 * Math.sin(i * Math.PI / 4);
    rod(parts, 0xa9b7a8, [x - dx, .24 - dy, z], [x + dx, .24 + dy, z], .008);
  }
}

function body({ solid, trim, lamps, letters }, sweet, paint, dark) {
  // 台面 1.02m，车厢中部留有真实的站人空间，四角实杆独立于高处遮篷。
  box(solid, IRON, 0, .244, 0, 2.58, .084, 1.43);
  box(solid, paint, 0, .613, .495, 2.57, .68, .47);
  box(solid, dark, 0, .585, -.635, 2.57, .62, .16);
  box(solid, TEAK, 0, .977, .5, 2.75, .086, .687, .15);
  box(trim, IVORY, 0, 1.023, .5, 2.68, .012, .63);
  box(trim, TEAK, 0, .91, -.624, 2.65, .065, .267);
  for (const sign of [-1, 1]) {
    box(solid, paint, sign * 1.195, .585, -.149, .169, .622, .94);
    box(trim, TEAK, sign * 1.202, .916, -.14, .25, .064, .98);
    box(trim, BRASS, 0, .61 + sign * .27, .739, 2.42, .022, .024);
    box(trim, BRASS, 0, .57 + sign * .23, -.719, 2.45, .018, .02);
    for (let j = 0; j < 6; j++) {
      box(trim, dark, sign * (.507 + j * .108), .611, .736, .019, .51, .025);
      box(trim, dark, sign * 1.29, .579, -.383 + j * .159, .025, .54, .024);
    }
    for (const face of [-1, 1]) {
      const x = sign * 1.205, z = face * .644;
      cylinder(solid, IRON, x, 1.647, z, .035, .035, 1.72, null, 8);
      cylinder(trim, BRASS, x, 1.068, z, .057, .054, .113, null, 8);
      cylinder(trim, BRASS, x, 2.228, z, .06, .06, .097, null, 8);
      rod(trim, BRASS, [x, 2.20, z], [x, 2.49, z + face * .333], .018);
      addWheel(trim, sign * .986, face * .786);
    }
    cylinder(trim, IRON, sign * .986, .24, 0, .037, .037, 1.566, [Math.PI / 2, 0, 0], 8);
    box(trim, IRON, sign * 1.205, 2.454, 0, .084, .092, 2.03);
    // 双面侧招，背板和挂耳均有厚度。
    const bx = sign * 1.305, bz = -.024;
    box(trim, BRASS, bx, 1.982, bz, .092, .618, .616, .12);
    for (const dz of [-.18, .18]) rod(trim, IRON, [bx, 2.259, bz + dz], [sign * 1.22, 2.45, bz + dz], .016);
    for (const dir of [-1, 1]) {
      lettering(letters, [0, 228, 276, 284], bx + dir * .049, 1.982, bz, .56, .56, dir * Math.PI / 2, sweet);
    }
    box(trim, dark, 0, 2.451, sign * .975, 3.05, .082, .08);
    box(lamps, IVORY, 0, 2.405, sign * .892, 2.61, .035, .047);
    box(trim, BRASS, 0, .606, sign * .746, .875, .547, .049);
    lettering(letters, [570, 228, 454, 284], 0, .606, sign * .774, .817, .502, sign > 0 ? 0 : Math.PI, sweet);
  }
  // 两根倒角立杆承托灯箱，正背两面汉字均为可读方向。
  for (const x of [-.828,.828]) box(trim, IRON, x, 2.636, .863, .058, .45, .059);
  box(trim, dark, 0, 2.947, .863, 2.546, .648, .145, .13);
  box(trim, BRASS, 0, 2.947, .863, 2.491, .596, .169, .065);
  for (const sign of [-1, 1]) {
    lettering(letters, [0, 0, 1024, 228], 0, 2.947, .863 + sign * .087, 2.424, .54, sign > 0 ? 0 : Math.PI, sweet);
  }
  box(trim, dark, .881, 1.236, .772, .426, .41, .056, .10);
  lettering(letters, [276,228,294,284], .881, 1.236, .803, .38, .37, 0, sweet);
  box(trim, BRASS, .881, 1.436, .801, .093, .042, .019);
}

function canopy({ trim, lamps }, sweet, paint) {
  // 条纹布篷沿弧形篷骨逐片成型，内外双面，布边 22 mm，前后各一排圆弧垂边。
  const shape = new THREE.Shape();
  const arc = (t) => 2.49 + (sweet ? .29 : .386) * (1 - t * t);
  shape.moveTo(-1.055, arc(-1));
  for (let i = 1; i <= 10; i++) shape.lineTo((i * .2 - 1) * 1.055, arc(i * .2 - 1));
  for (let i = 10; i >= 0; i--) shape.lineTo((i * .2 - 1) * 1.055, arc(i * .2 - 1) - .022);
  shape.closePath();
  const fringe = new THREE.Shape();
  fringe.moveTo(-.149, .009);
  fringe.lineTo(-.149, -.12);
  fringe.bezierCurveTo(-.14, -.29, .14, -.29, .149, -.12);
  fringe.lineTo(.149, .009);
  fringe.closePath();
  const panel = new THREE.ExtrudeGeometry(shape, { depth: .3001, bevelEnabled: false });
  const edge = new THREE.ExtrudeGeometry(fringe, { depth: .028, bevelEnabled: false, curveSegments: 6 });
  for (let i = 0; i < 10; i++) {
    const x = -.3 * 4.5 + i * .3, color = i % 2 ? IVORY : paint;
    trim.push({ geo: panel, pos: [x - .15, 0, 0], rot: [0, Math.PI / 2, 0], color });
    for (const d of [-1, 1]) {
      trim.push({ geo: edge, pos: [x, 2.49, d * 1.049 - .014], color });
    }
    if (i % 2 === 0) {
      cylinder(trim, BRASS, x, 2.313, .935, .021, .038, .192, null, 6);
      cylinder(lamps, IVORY, x, 2.152, .935, .064, .049, .142, null, 8);
      cylinder(trim, BRASS, x, 2.075, .935, .047, .032, .026, null, 6);
    }
  }
  for (const d of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const pt = t => [1.482 * d, arc(t) - .016, t * 1.055];
      rod(trim, BRASS, pt(i / 5 - 1), pt((i + 1) / 5 - 1), .024);
    }
  }
}

function getCart({ id, sweet }) {
  if (prototypes.has(id)) return prototypes.get(id);
  const buckets = { solid: [], trim: [], letters: [], lamps: [], food: [] };
  const paint = sweet ? 0x388972 : 0xca5243;
  body(buckets, sweet, paint, sweet ? 0x234f4d : 0x772e25);
  canopy(buckets, sweet, paint);
  stockCounter(buckets.food, sweet);
  const prototype = {};
  for (const [type, entries] of Object.entries(buckets)) {
    prototype[type] = markShared(mergeWithVertexColors(entries, { name: `PortCart_${id}_${type}` }));
  }
  prototypes.set(id, prototype);
  return prototype;
}

export function addSnackCarts(parent, lib, deckY) {
  const letteringMap = getCartAtlas();
  const timber = promenadeMaterial(lib, { vertex: true, fill: .38 });
  const bulbs = promenadeMaterial(lib, {
    vertex: true, emissive: 0xffc57a, emissiveIntensity: .09, nightEmissiveIntensity: 1.75,
  });
  const type = promenadeMaterial(lib, {
    map: letteringMap, emissive: 0xffdeab, emissiveMap: letteringMap, emissiveIntensity: .26, nightEmissiveIntensity: .94,
  });
  const food = promenadeMaterial(lib, { vertex: true, fill: .67, bounce: .19 });
  for (const site of CARTS) {
    const group = new THREE.Group();
    group.name = `PortCart_${site.id}`;
    group.position.set(site.x, deckY, site.z);
    group.rotation.y = site.yaw;
    const parts = getCart(site);
    addPart(group, 'CartCountersAndUprights', parts.solid, timber, { obstacle: true, thin: true, shadow: true });
    addPart(group, 'CartClothAndFittings', parts.trim, timber, { shadow: true });
    addPart(group, 'CartPaintedSigns', parts.letters, type);
    streetCameraBox(lib,site.x,deckY,site.z,site.yaw,3,3.33,2.21);
    showDuring(lib,addPart(group, 'CartLamps', parts.lamps, bulbs),site);
    showDuring(lib,addPart(group, 'CartCounterFood', parts.food, food),site);
    parent.add(group);
  }
}
