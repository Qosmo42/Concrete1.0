import * as THREE from 'three';
import { mergeWithVertexColors, markShared } from '../../../player/ProceduralAssetUtils.js';
import { box, cylinder, rod } from '../../../player/ShopTruckModel.js';
import { addPart, promenadeMaterial } from '../../urban/PromenadeMaterials.js';

const TEAK = 0x925c3c, BRASS = 0xc38348, METAL = 0x314744;

// 分体金属树篦。内径随树干根颈变化，格条下铺暗土。所有顶点随现有铺地起伏。
let grate, pinlights;
function makeGrate() {
  const frame = [], lights = [];
  cylinder(frame, 0x644837, 0, .001, 0, .684, .684, .014, null, 20);
  for (const [r, w, c] of [[.66,.048,METAL],[.478,.037,METAL],[.51,.016,BRASS]]) {
    frame.push({ geo: new THREE.RingGeometry(r - w * .5, r + w * .5, 24).rotateX(-Math.PI / 2),
      pos: [0,.023,0], color: c });
  }
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12;
    const x = Math.sin(a) * .574, z = Math.cos(a) * .574;
    if (!(k % 6)) {
      cylinder(frame, BRASS, x, .02, z, .057, .063, .022, null, 8);
      cylinder(lights, 0xffce78, x, .032, z, .043, .043, .006, null, 8);
    } else box(frame, METAL, x, .014, z, .066, .014, .148, 0, [0, a, 0]);
  }
  grate = markShared(mergeWithVertexColors(frame));
  pinlights = markShared(mergeWithVertexColors(lights));
}

function pendant(parts, shades, x, y, z, r, drop) {
  const top = y - drop, base = top - r * 2.13;
  rod(parts, METAL, [x, y, z], [x, top, z], .011);
  cylinder(parts, BRASS, x, top, z, r * .36, r * .56, .05, null, 8);
  cylinder(parts, BRASS, x, base, z, r * .53, r * .38, .04, null, 8);
  const curve = [[.41,0],[.84,.25],[1,.7],[1,1.42],[.86,1.87],[.43,2.13]];
  shades.push({
    geo: new THREE.LatheGeometry(curve.map(([a,b]) => new THREE.Vector2(a * r,b * r)), 10),
    pos: [x,base,z], color: 0xffc264,
  });
  if (r < .12) return;
  for (const f of [.62, 1.5]) cylinder(parts, 0xae5c38, x, base + f * r, z, r * 1.012, r * 1.012, .016, null, 10);
  cylinder(parts, 0xad422d, x, base - .086, z, .015, .036, .14, null, 6);
}

function festoon(parts, shades, a, b) {
  const count = Math.max(6, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / .8));
  const cable = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    return [
      THREE.MathUtils.lerp(a.x, b.x, t) + .09,
      THREE.MathUtils.lerp(a.y, b.y, t) + 3.02 - .39 * 4 * t * (1 - t),
      THREE.MathUtils.lerp(a.z, b.z, t) - .02,
    ];
  });
  for (let i = 1; i <= count; i++) {
    rod(parts, METAL, cable[i - 1], cable[i], .014);
    if (i < count) pendant(parts, shades, ...cable[i], i % 3 ? .069 : .143, i % 3 ? .082 : .157);
  }
}

export function addTreeLighting(parent, lib, trees, heightAt) {
  const frames = [], lights = [];
  if (!grate) makeGrate();
  for (const { x, y, z, sx, lift } of trees) {
    if (lift > .5) continue;
    for (const [shared, entries] of [[grate,frames],[pinlights,lights]]) {
      const geo = shared.clone();
      const p = geo.getAttribute('position');
      const s = Math.min(sx * .78, lift ? 1.07 : 1.46);
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * s, v = p.getZ(i) * s;
        const offset = lift ? 0 : heightAt(x + u, z + v) - y;
        p.setXYZ(i, u, p.getY(i) + offset + .005, v);
      }
      entries.push({ geo, pos: [x,y,z], disposeSource: true });
    }
  }
  // 只连接同一排的树干，不横跨台阶、行车道、影城入口和升空点。
  const onSeat = trees.filter((t) => t.lift === .44);
  for (let i = 1; i < onSeat.length; i++) {
    const a = onSeat[i - 1], b = onSeat[i];
    festoon(frames, lights, a, b);
    // 利用原 44 cm 石座，在树之间铺 3 cm 厚木条，避开树篦与原有立面。
    const width = Math.min(4.6, b.x - a.x - 2.04), x = (a.x + b.x) / 2;
    for (let j = 0; j < 5; j++) {
      box(frames, j % 2 ? TEAK : 0xb37a52, x, a.y + .019, a.z + .17 + .129 * j, width, .035, .118);
    }
    box(frames, METAL, x, a.y - .08, a.z + .844, width, .096, .035);
    box(lights, 0xffcd91, x, a.y - .086, a.z + .862, width - .10, .033, .013);
  }
  const east = trees.filter((t) => t.x >= -422);
  const west = trees.filter((t) => t.x > -506 && t.x < -486);
  for (const row of [east, west]) {
    for (let i = 1; i < row.length; i++) festoon(frames, lights, row[i - 1], row[i]);
  }
  addPart(parent, 'FengqingTreeTrims', mergeWithVertexColors(frames), promenadeMaterial(lib, { vertex: true, fill: .2 }));
  addPart(parent, 'FengqingTerraceLamps', mergeWithVertexColors(lights), promenadeMaterial(lib, {
    vertex: true, emissive: 0xffab4b, emissiveIntensity: .11, nightEmissiveIntensity: 1.57,
  }));
}
