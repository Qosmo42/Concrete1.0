import * as THREE from 'three';
import { box, cylinder, rod } from '../../../player/ShopTruckModel.js';

const TOP = 1.029; // 台面上沿（车身局部坐标）
const WHITE = 0xfff2d4, JADE = 0x266559, BAMBOO = 0xc68b47, RIM = 0xbac8bf, TIN = 0x778b8d;
const LIME = 0x93b136, CITRUS = 0xff9a2b, BERRY = 0xe74e36;

function bowl(parts, x, y, z, soup, scale = 1) {
  const r = .116 * scale;
  cylinder(parts, JADE, x, y + .012, z, .069, .057, .024, null, 10);
  cylinder(parts, WHITE, x, y + .052, z, r, .065, .079, null, 10);
  cylinder(parts, JADE, x, y + .083, z, r * 1.01, r * .952, .014, null, 10);
  cylinder(parts, WHITE, x, y + .095, z, r * 1.036, r, .012, null, 10);
  if (soup) {
    cylinder(parts, 0xb32f15, x, y + .102, z, r * .936, r * .936, .005, null, 12);
    for (let i = 0; i < 4; i++) {
      const color = [0xe39d44,0x6ea62d,0x398341,0xffdb87][i];
      box(parts, color, x - .067 + i * .038, y + .114, z + .03 * Math.sin(i * 4), .039,.026,.057,0,[.2, i * .7, .1]);
    }
    for (const d of [-1,1]) rod(parts, BAMBOO, [x - .12, y + .111, z + .012 * d], [x + .132, y + .117, z - .073 + .008 * d], .005);
  }
}

function pot(parts, x, z) {
  cylinder(parts, 0x273c40, x, TOP + .034, z, .221, .234, .068, null, 14);
  cylinder(parts, TIN, x, TOP + .182, z, .219, .20, .266, null, 14);
  cylinder(parts, RIM, x, TOP + .297, z, .229, .215, .038, null, 14);
  cylinder(parts, 0x983b1b, x, TOP + .319, z, .208, .208, .01, null, 14);
  for (const d of [-1, 1]) {
    const handle = x + d * .256;
    box(parts, 0x4b392e, handle, TOP + .248, z, .039, .042, .174, .21);
    for (const h of [-.07,.07]) rod(parts, RIM, [handle,TOP + .249,z + h], [x + d * .185,TOP + .238,z + h], .012);
  }
  // 斜靠在锅沿的锅盖、提手与舀汤勺。
  const angle = -1.14;
  cylinder(parts, RIM, x, TOP + .492, z - .137, .172, .227, .036, [angle,0,0], 14);
  cylinder(parts, 0x394145, x, TOP + .51, z - .18, .047, .028, .065, [angle,0,0], 8);
  rod(parts, 0xe1d5af, [x + .07, TOP + .316, z + .089], [x + .31, TOP + .643, z + .08], .012);
  rod(parts, 0x5f3424, [x + .241, TOP + .552, z + .081], [x + .33, TOP + .664, z + .08], .019);
}

function jars(parts, x, y, z, colors) {
  for (let i = 0; i < colors.length; i++) {
    const cx = x + i * .158, height = .14 + .065 * (i % 2);
    cylinder(parts, colors[i], cx, y + height / 2, z, .062, .069, height, null, 9);
    cylinder(parts, WHITE, cx, y + height * .44, z, .071, .071, .054, null, 9);
    cylinder(parts, 0x784330, cx, y + height, z, .069, .067, .026, null, 9);
    cylinder(parts, 0xc3955e, cx, y + height + .022, z, .019, .027, .023, null, 7);
  }
}

function fruitBasket(parts, x, z, color) {
  const radius = .203;
  cylinder(parts, BAMBOO, x, TOP + .069, z, radius, .142, .14, null, 12);
  for (const lift of [.034,.069,.121]) {
    const r = .15 + lift * .432;
    cylinder(parts, 0x895436, x, TOP + lift, z, r, r - .008, .015, null, 12);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, r = i < 8 ? .131 : i < 11 ? .068 : .005;
    const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    const ty = TOP + (i < 8 ? .155 : i < 11 ? .232 : .293);
    parts.push({ geo: new THREE.SphereGeometry(.058, 7, 4), pos: [tx,ty,tz], scale: [1,.93,1],
      color: i % 4 ? color : color === LIME ? 0xd8c426 : 0xfbbb33 });
    if (i >= 8) box(parts, 0x4b823b, tx + .014, ty + .052, tz, .038,.009,.024,0,[0,a,.34]);
  }
}

function sweetFlasks(parts) {
  for (const [x, color] of [[-.97,0xf6bf43],[-.638,0x9b4228]]) {
    const z = .403;
    cylinder(parts, JADE, x, TOP + .08, z, .119, .14, .16, null, 12);
    cylinder(parts, color, x, TOP + .319, z, .143, .128, .315, null, 12);
    cylinder(parts, WHITE, x, TOP + .365, z, .146, .141, .074, null, 12);
    cylinder(parts, 0xd8a45a, x, TOP + .502, z, .079, .156, .057, null, 12);
    cylinder(parts, JADE, x, TOP + .547, z, .036, .03, .04, null, 10);
    rod(parts, RIM, [x,TOP + .249,z + .10], [x,TOP + .249,z + .207], .023);
    cylinder(parts, TIN, x, TOP + .22, z + .197, .021, .016, .065, null, 7);
    box(parts, BERRY, x, TOP + .288, z + .176, .028,.024,.082);
  }
}

export function stockCounter(parts, sweet, { back = -.625, shelf = .943 } = {}) {
  if (sweet) {
    sweetFlasks(parts);
    fruitBasket(parts, -.21, .534, CITRUS);
    fruitBasket(parts, .268, .504, LIME);
    jars(parts, .658, TOP, .418, [0xa74134,0xf6c259,0xa0b23d]);
  } else {
    pot(parts, -.794, .48);
    bowl(parts, -.198, TOP, .536, true);
    bowl(parts, .105, TOP, .612, true);
    jars(parts, .505, TOP, .438, [0xca4425,0xbf892d,0x4d7d37]);
    // 竹筒里的筷子，各有倾角。
    cylinder(parts, BAMBOO, .993, TOP + .107, .446, .085, .074, .214, null, 10);
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4;
      rod(parts, i % 2 ? 0xe7b977 : 0x643c29, [.993,TOP + .034,.446],
        [.993 + .071 * Math.cos(a),TOP + .355 + i % 3 * .014,.446 + .067 * Math.sin(a)], .007);
    }
  }
  for (let j = 0; j < 4; j++) bowl(parts, -.7, shelf + .038 * j, back, false);
  jars(parts, .123, shelf, back, [0xc2452e,0xe0a53d,0x708c33,0x642f22,0xd58a30]);
}
