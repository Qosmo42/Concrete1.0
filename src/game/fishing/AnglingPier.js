import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY_SPECS, PIER_REL_Y as y, DECK_HALF, DECK_CENTER, zoneCenter } from './FishingPlan.js';
import { CATALOG_BY_ID } from './FishCatalog.js';
import { ZONES, zoneIndex, jin, remainingLabel } from './Fishery.js';

const roofs = [0x157468, 0x225782, 0xa4472e];
export const trim = [0x6ee2b6, 0x7dd9ff, 0xffc557];
const ink = 0x192c32;
const brass = 0xda9445;
const ivory = 0xfff2d2;
const signZ = -7.4;
const signX = 4.12;
const columnX = Array.from({ length: 14 }, (_, i) => DECK_CENTER + (i - 6.5) * 4.8)
  .flatMap(x => Math.abs(x) < 2 ? [-2.4, 2.4] : [x]);
export const STOCK_PANEL = { x: signX, z: signZ, halfW: 1.86, halfL: 0.24 };
export const POST_X = columnX;

// 结构与装饰分别放入现有批次，长廊两侧不在水边立柱。木格栅上方接分段的弧形帆布。
export function addPierDetails({ box, cyl, solid, rails, roof, glow, deck, ground }) {
  const beamY = y + 3.05;
  const hw = DECK_HALF;
  for (let n = 1; n < 108; n++) {
    const x = DECK_CENTER + n * 0.6 - hw;
    deck.push(box(0.013, 0.008, 4.54, x, y + 0.013, 8.88, 0x8e5f42));
  }
  for (const z of [7.1, 8.91]) {
    deck.push(box(2 * hw - 1, 0.012, 0.042, DECK_CENTER, y + 0.018, z, 0x815334));
  }
  for (const x of columnX) {
    solid.push(box(0.32, 0.16, 0.32, x, y + 0.08, 6.68, 0xa39883));
    solid.push(box(0.20, 3.05, 0.20, x, y + 1.525, 6.68, ink));
    solid.push(box(0.22, 1.56, 0.23, x, y + 0.89, 6.68, 0x694732));
    solid.push(box(0.255, 0.08, 0.255, x, y + 1.64, 6.68, brass));
    roof.push(box(0.17, 0.17, 3.75, x, beamY, 8.38, ink));
    roof.push(box(0.115, 0.13, 1.56, x, beamY - 0.33, 7.37, 0x96613a, [-0.42, 0, 0]));
    // 铆接吊架、乳白渔灯与灯帽
    roof.push(cyl(0.018, 0.018, 0.32, 6, x, beamY - 0.20, 7.84, ink));
    roof.push(cyl(0.07, 0.23, 0.12, 8, x, beamY - 0.38, 7.84, brass));
    glow.push(cyl(0.14, 0.105, 0.20, 8, x, beamY - 0.52, 7.84, 0xffe29a));
    roof.push(cyl(0.112, 0.09, 0.045, 8, x, beamY - 0.63, 7.84, ink));
  }
  for (const z of [6.68, 10.05]) {
    roof.push(box(hw * 2 - 0.20, 0.18, 0.20, DECK_CENTER, beamY, z, ink));
    glow.push(box(hw * 2 - 0.48, 0.04, 0.07, DECK_CENTER, beamY - 0.09, z, 0xffd99e));
  }
  for (let z = 6.9; z < 9.88; z += 0.40) {
    roof.push(box(hw * 2 - 0.28, 0.065, 0.10, DECK_CENTER, beamY + 0.105, z, 0xd5a778));
  }

  for (let zone = 0; zone < 3; zone++) {
    const cx = zoneCenter(zone);
    const sail = roofs[zone];
    const edge = trim[zone];
    for (let segment = 0; segment < 4; segment++) {
      const left = cx - 10 + segment * 5;
      const ridge = i => 0.22 + Math.sin(i * Math.PI / 8) * 0.66;
      for (let n = 0; n < 8; n++) {
        const dx = 0.625;
        const dy = ridge(n + 1) - ridge(n);
        const rot = [0, 0, Math.atan2(dy, dx)];
        const arcY = beamY + (ridge(n) + ridge(n + 1)) / 2;
        const x = left + dx * (n + 0.5);
        const w = Math.hypot(dx, dy) + 0.013;
        roof.push(box(w, 0.075, 4.02, x, arcY, 8.36, n === 0 || n === 7 ? ivory : sail, rot));
        for (const z of [6.34, 10.38]) {
          roof.push(box(w, 0.125, 0.075, x, arcY - 0.02, z, edge, rot));
        }
      }
      roof.push(box(0.08, 0.17, 3.96, left, beamY + 0.16, 8.36, ink));
    }
    // 朝向岸边与水面的双面分区招牌
    roof.push(box(3.85, 0.82, 0.14, cx, beamY + 0.66, 6.31, ink));
    roof.push(box(3.91, 0.045, 0.17, cx, beamY + 1.08, 6.31, edge));
    roof.push(box(3.85, 0.82, 0.14, cx, beamY + 0.66, 10.41, ink));
    roof.push(box(3.91, 0.045, 0.17, cx, beamY + 1.08, 10.41, edge));
    for (const x of [cx - 7.0, cx + 7.0]) {
      // 四段反光布缠绕的救生圈挂在沿岸护栏上。
      for (let q = 0; q < 4; q++) {
        for (const [a, length, color] of [[0, 1.13, 0xeb5222], [1.13, Math.PI / 2 - 1.13, ivory]]) {
          rails.push({
            geo: new THREE.TorusGeometry(0.286, 0.078, 6, 6, length),
            pos: [x, y + 0.78, 6.63], rot: [0, 0, q * Math.PI / 2 + a],
            color, disposeSource: true,
          });
        }
      }
      rails.push(box(0.08, 0.22, 0.14, x, y + 1.05, 6.57, ink));
    }
    for (const side of [-1, 1]) {
      deck.push(box(0.045, 0.008, 4.68, cx + side * 9.89, y + 0.020, 8.82, edge));
    }
  }
  for (const b of BAY_SPECS) {
    roof.push(box(0.735, 0.45, 0.075, b.lx, y + 2.76, 9.99, ink));
    roof.push(box(0.735, 0.045, 0.085, b.lx, y + 2.54, 9.99, trim[zoneIndex(b.bayNo)]));
    deck.push(box(0.812, 0.012, 0.51, b.lx, y + 0.021, 9.42, ink));
  }

  // 拱门另一侧的渔讯牌。电子墨水面板亮度由材质负责，不在沿江增加灯源。
  for (const side of [-1, 1]) {
    const x = signX + side * 1.51;
    solid.push(box(0.38, 0.18, 0.50, x, ground + 0.09, signZ, 0xafafa3));
    solid.push(box(0.17, 2.69, 0.18, x, ground + 1.37, signZ, ink));
    solid.push(box(0.22, 0.075, 0.20, x, ground + 0.33, signZ, brass));
  }
  solid.push(box(3.61, 2.19, 0.18, signX, ground + 1.52, signZ, 0x805233));
  solid.push(box(3.48, 2.07, 0.21, signX, ground + 1.52, signZ, ink));
  solid.push(box(3.82, 0.11, 0.55, signX, ground + 2.67, signZ, ink));
  glow.push(box(3.48, 0.042, 0.04, signX, ground + 2.59, signZ - 0.17, 0xffdd8a));
}

function surface(w, h) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  g.textBaseline = 'middle';
  return { g, texture };
}
function sign(group, name, geo, texture) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  m.name = name;
  m.userData.obstacle = false;
  m.userData.skipAnimeOutline = true;
  group.add(m);
  return m;
}
function type(g, size) {
  g.font = `900 ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
}

// 一张图集、一批面片，区牌、席号和地牌的绘制次数与钓位数无关。
export function installPierSignage(group, ground) {
  const atlas = surface(1536, 768);
  if (!atlas) return () => {};
  const { g } = atlas;
  const tiles = [];
  function tile(box, w, h, x, height, z, floor = false, front = false) {
    const [u, v, sw, sh] = box;
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (u + 2 + uv.getX(i) * (sw - 4)) / 1536, 1 - (v + 2 + (1 - uv.getY(i)) * (sh - 4)) / 768);
    }
    if (floor) geo.rotateX(-Math.PI / 2);
    if (!front) geo.rotateY(Math.PI);
    tiles.push(geo.translate(x, height, z));
  }
  g.fillStyle = '#102c34';
  g.fillRect(0, 0, 1536, 768);
  g.textAlign = 'center';
  BAY_SPECS.forEach((b, i) => {
    const zone = zoneIndex(b.bayNo);
    const u = (i % 8) * 192, v = zone * 128;
    const box = [u, v, 192, 128];
    g.fillStyle = '#' + trim[zone].toString(16);
    type(g, 94);
    g.fillText(b.bayNo, u + 96, v + 70);
    tile(box, 0.688, 0.386, b.lx, y + 2.76, 9.945);
    tile(box, 0.77, 0.48, b.lx, y + 0.029, 9.42, true);
  });
  ZONES.forEach((zone, i) => {
    const v = 384 + 128 * i;
    const color = '#' + trim[i].toString(16);
    g.fillStyle = color;
    g.fillRect(22, v + 16, 164, 96);
    g.fillStyle = '#102c34';
    type(g, 66);
    g.fillText(zone.name, 104, v + 69);
    g.fillStyle = '#fff6da';
    type(g, 59);
    g.fillText(['01–08', '09–16', '17–24'][i], 296, v + 70);
    type(g, 32);
    g.fillStyle = color;
    g.fillText(zone.hint.split(' · ')[1], 492, v + 66);
    const x = zoneCenter(i);
    tile([0, v, 605, 128], 3.76, 0.756, x, y + 3.71, 6.231);
    tile([0, v, 605, 128], 3.76, 0.756, x, y + 3.71, 10.489, false, true);
  });
  sign(group, 'AnglingPierNumberPanels', mergeGeometries(tiles), atlas.texture);
  tiles.forEach(t => t.dispose());
  const board = surface(1024, 600);
  const panel = sign(group, 'AnglingPierDailyBoard', new THREE.PlaneGeometry(3.39, 1.985), board.texture);
  panel.position.set(signX, ground + 1.52, signZ - 0.116);
  panel.rotation.y = Math.PI;
  let displayed = '';
  return report => {
    const key = report ? report.day + '/' + report.stock.map(r => r.left).join('/') : 'waiting';
    if (displayed === key) return;
    displayed = key;
    const { g } = board;
    g.fillStyle = '#102c34';
    g.fillRect(0, 0, 1024, 600);
    g.fillStyle = '#76ebb8';
    g.fillRect(0, 0, 1024, 104);
    g.fillStyle = '#102c34';
    type(g, 57);
    g.fillText('今日放鱼', 32, 56);
    type(g, 36);
    g.textAlign = 'right';
    g.fillText(report ? report.day.replaceAll('-', ' / ') : '风情港 · 龙城大钓场', 978, 58);
    g.fillStyle = '#d2f9de';
    type(g, 30);
    g.fillText('余量', 977, 143);
    g.fillText('放鱼量', 686, 143);
    g.textAlign = 'left';
    g.fillText('柳江渔协', 36, 143);
    (report?.stock || []).forEach((r, i) => {
      const fish = CATALOG_BY_ID.get(r.id);
      const baseline = i * 59 + 197;
      g.textAlign = 'left';
      g.fillStyle = ['#fffadd', '#fffadd', '#fffadd', '#90eed4', '#90eed4', '#ffcf6b'][i];
      type(g, 44);
      g.fillText(fish.name, 34, baseline);
      g.textAlign = 'right';
      g.fillText(jin(r.units / 100), 686, baseline);
      type(g, 37);
      g.fillText(remainingLabel(r), 977, baseline);
    });
    g.fillStyle = '#ffc26a';
    g.textAlign = 'center';
    type(g, 32);
    g.fillText('零点更新    /    三片水域    /    单尾称王', 512, 561);
    g.textAlign = 'left';
    board.texture.needsUpdate = true;
  };
}

