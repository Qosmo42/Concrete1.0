import { signs, streetAtlas, streetFrame, streetParts } from './StreetKit.js';
import { showDuring } from '../../game/CityRhythm.js';
import { streetCameraBox } from './StreetCamera.js';
import { createLightPools } from './StreetLight.js';
import { mountFlowerSprays } from './BlossomBorder.js';
import { foodIcon } from './ShopWindows.js';

// 8 个系列各自有门头、材质、陈列柜和标志。店名只说明橱窗品类，均为城市场景。
const STYLES = {
  record: ['唱片行', '黑胶唱片', 'VINYL', 0x155560, 0x233547, 0xf6965d],
  tea: ['柠檬茶', '手打柠檬', 'LEMON', 0xfcad27, 0x334738, 0xe56438],
  photo: ['照相馆', '相片冲印', 'FILM', 0xc63430, 0x642835, 0xffc457],
  grocery: ['便利店', '日用百货', '24 HOURS', 0x237f67, 0x144b40, 0xf49c39],
  breakfast: ['早餐铺', '现蒸现煮', '早点', 0xcc4829, 0x62302b, 0xdd982a],
  bakery: ['面包房', '新鲜出炉', 'BAKERY', 0x407187, 0x304161, 0xf28c43],
  workshop: ['手作社', '柳州好物', 'STUDIO', 0xc06b4a, 0x643e3a, 0xe9bb59],
  books: ['书  房', '书与咖啡', 'BOOKS', 0x166361, 0x163b45, 0xdb6946],
};

const IVORY = 0xffefcb,
  BRASS = 0xe39a4f,
  STEEL = 0x263438,
  TEAK = 0xa76441;
const color = (hex) => '#' + hex.toString(16).padStart(6, '0');
let atlas;
function getAtlas() {
  if (atlas) return atlas;
  atlas = streetAtlas(1536, 1536, (g) => {
    for (const [i, [key, [name, sub, letters, paint, base, accent]]] of Object.entries(STYLES).entries()) {
      g.save();
      g.translate((i % 2) * 768, Math.floor(i / 2) * 384);
      const rect = (c, x, y, w, h) => {
        g.fillStyle = color(c);
        g.fillRect(x, y, w, h);
      };
      const spot = (c, x, y, r) => {
        g.fillStyle = color(c);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      };
      const text = (c, x, y, str, size, font = 'PingFang SC') => {
        g.font = `900 ${size}px "${font}",sans-serif`;
        g.fillStyle = color(c);
        g.fillText(str, x, y);
      };
      const ink = key === 'tea' ? base : IVORY;
      g.textAlign = 'center';
      rect(base, 0, 0, 768, 384);
      rect(paint, 5, 4, 758, 140);
      for (const y of [10, 134]) rect(ink, 16, y, 736, 3);
      for (const x of [19, 743]) rect(ink, x, 10, 3, 127);
      if (key === 'record') {
        spot(IVORY, 119, 74, 51);
        spot(base, 119, 74, 46);
        spot(accent, 119, 74, 18);
        spot(IVORY, 119, 74, 5);
        for (const r of [32, 38]) {
          g.beginPath();
          g.arc(119, 74, r, 2.6, 4.15);
          g.strokeStyle = '#ffd898';
          g.lineWidth = 3;
          g.stroke();
        }
      } else if (key === 'photo') {
        rect(IVORY, 60, 43, 120, 70);
        rect(IVORY, 79, 30, 35, 15);
        spot(base, 121, 76, 33);
        spot(IVORY, 121, 76, 24);
        spot(base, 121, 76, 18);
        spot(IVORY, 114, 71, 6);
        spot(paint, 165, 58, 6);
      } else
        foodIcon(
          g,
          key === 'tea' ? 'fruit' : key === 'breakfast' ? 'bowl' : 'gift',
          117,
          73,
          53,
          color(ink),
          color(accent)
        );
      text(ink, 363, 109, name, 99, i % 2 ? 'Songti SC' : 'PingFang SC');
      rect(ink, 561, 30, 3, 86);
      text(ink, 648, 71, sub, 30);
      text(ink, 648, 104, letters, 24);
      const wash = g.createLinearGradient(0, 150, 0, 384);
      wash.addColorStop(0, color(base));
      wash.addColorStop(0.42, key === 'record' ? '#537077' : '#dc9457');
      wash.addColorStop(1, '#492c31');
      g.fillStyle = wash;
      g.fillRect(0, 150, 768, 234);
      for (let x = 0; x < 768; x += 18) rect(base, x, 150, 4, 234);
      for (let j = 0; j < 7; j++) {
        const x = 8 + j * 108;
        rect(j % 2 ? IVORY : paint, x, 170, 100, 88);
        if (key === 'record' || key === 'photo') {
          spot(j % 2 ? paint : accent, x + 53, 207, 19);
          rect(base, x + 14, 227, 70, 5);
          rect(base, x + 9, 238, 80, 8);
        } else {
          text(j % 2 ? base : IVORY, x + 50, 226, [...sub][j % 4], 43);
        }
      }
      for (let row = 0; row < 2; row++) {
        const y = 316 + row * 56;
        rect(TEAK, 0, y, 768, 7);
        rect(BRASS, 0, y - 2, 768, 2);
        for (let k = 0; k < 32; k++) {
          const x = k * 24 + 3,
            h = 27 + ((k * 17 + row * 11) % 17);
          rect([accent, paint, IVORY, TEAK][(row + k) % 4], x, y - h, 18, h);
          rect(base, x + 3, y - h + 5, 12, 3);
        }
      }
      g.restore();
    }
  });
  if (atlas) atlas.userData.shared = true;
  return atlas;
}

function showcase(p, details, lamps, key, width) {
  const [, , , paint, base, accent] = STYLES[key],
    span = width - 0.68;
  for (const h of [0.74, 1.5]) {
    p.box(details(TEAK), 0, h, 0.396, span, 0.094, 0.32);
    p.box(lamps(0xffdf9a), 0, h - 0.059, 0.555, span, 0.019, 0.023);
    const count = Math.floor(span / 0.535),
      pitch = span / count;
    for (let k = 0; k < count; k++) {
      const x = -span * 0.5 + pitch * (k + 0.5);
      const c = [paint, IVORY, accent, 0x55a697, 0x872e27][(k + (h < 1 ? 0 : 2)) % 5];
      if (key === 'photo') {
        p.box(details(IVORY), x, h + 0.302, 0.43, 0.42, 0.46, 0.037);
        p.box(details(c), x, h + 0.344, 0.463, 0.359, 0.298, 0.036);
        p.box(details(base), x, h + 0.13, 0.461, 0.218, 0.022, 0.031);
      } else if (key === 'record') {
        p.box(details(c), x, h + 0.265, 0.382, 0.405, 0.405, 0.034);
        for (const [r, depth, shade] of [
          [0.164, 0.417, 0x272135],
          [0.069, 0.43, accent],
          [0.017, 0.44, IVORY],
        ])
          details(shade).pushTube(p(x, h + 0.27, 0.401), p(x, h + 0.27, depth), r, 12);
      } else if (key === 'tea' || key === 'bakery') {
        for (let i = -1; i <= 1; i++) {
          const l = p(x + i * 0.143, h + 0.049, 0.47);
          details(i === 0 ? paint : IVORY).pushCylinder(...l, 0.053, 0.073, 0.194, 7);
          details(accent).pushCylinder(l[0], l[1] + 0.189, l[2], 0.083, 0.072, 0.042, 8);
          details(0x367d4d).pushTube(
            p(x + i * 0.143, h + 0.269, 0.47),
            p(x + i * 0.143 + 0.032, h + 0.384, 0.476),
            0.011,
            5
          );
        }
      } else {
        for (let i = -1; i <= 1; i++)
          p.box(details(i === 1 ? accent : c), x + i * 0.144, h + 0.202, 0.413, 0.127, 0.309 + i * 0.055, 0.206);
      }
    }
  }
}

// 设计约束：底商仅贴勘测过的实墙设置，背板紧贴墙面，开敞通道、校门及门禁不在本层添加商铺。
export function addNeighbourhoodShops(parent, lib, sites, name) {
  if (!sites.length) return;
  const closed = new Map();
  const solids = streetParts(),
    fittings = streetParts(),
    lamps = streetParts(),
    pools = createLightPools(lib);
  const decals = signs(1536, 1536),
    allHours = signs(1536, 1536),
    flowers = [];
  for (const { x, y, z, yaw, width: w, style: key } of sites) {
    const p = streetFrame(x, y, z, yaw);
    streetCameraBox(lib, ...p(0, 0, 0.25), yaw, w, 4.32, 0.682);
    streetCameraBox(lib, ...p(0, 2.79, 0.82), yaw, w, 0.39, 1.46);
    const [, , , paint, base, accent] = STYLES[key],
      id = Object.keys(STYLES).indexOf(key);
    const ox = (id % 2) * 768,
      oy = Math.floor(id / 2) * 384;
    const labels = key === 'grocery' ? allHours : decals;
    if (key !== 'grocery') {
      const hours = key === 'breakfast' ? 'morning' : key === 'bakery' ? 'bread' : 'day';
      if (!closed.has(hours)) closed.set(hours, streetParts());
      const gate = closed.get(hours);
      p.box(gate(0x526066), 0, 1.666, 0.917, w - 0.133, 2.226, 0.063);
      for (let j = 0; j < 13; j++) p.box(gate(0x77827d), 0, 0.636 + 0.171 * j, 0.962, w - 0.176, 0.031, 0.038);
      for (const u of [-1, 1]) {
        p.box(gate(base), u * (w / 2 - 0.096), 1.711, 0.968, 0.152, 2.354, 0.086);
        p.box(gate(0x443d34), u * 0.126 * w, 0.913, 1.017, 0.334, 0.065, 0.115);
      }
    }
    const doorX = -w * 0.5 + 1.07;
    p.box(solids(base), 0, 2, 0.018, w, 4.48, 0.187);
    p.box(solids(paint), 0, 3.746, 0.241, w - 0.025, 1.106, 0.38);
    labels.face(p.face(0, 3.752, 0.44, w - 0.12, 1.041), [ox, oy, 768, 150]);
    for (const side of [-1, 1]) {
      p.box(solids(base), side * (w / 2 - 0.068), 1.622, 0.343, 0.131, 3.353, 0.482);
      p.box(fittings(BRASS), side * (w / 2 - 0.068), 1.7, 0.593, 0.037, 2.944, 0.027);
      p.box(fittings(base), 0, 3.75 + side * 0.578, 0.334, w, 0.053, 0.403);
    }
    // 半揭布篷，分条有厚度；钢支撑、压边和暖光带在下方。
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = ((i - (n - 1) * 0.5) * (w - 0.12)) / n,
        mat = fittings(i % 2 ? IVORY : paint);
      mat.pushOrientedBox(...p(a, 3.068, 0.862), (w - 0.12) / n + 0.004, 0.048, 1.297, 0.183, yaw, 0);
      p.box(mat, a, 2.879, 1.493, (w - 0.12) / n + 0.004, 0.176, 0.055);
    }
    p.box(lamps(0xffdd8a), 0, 2.803, 1.452, w - 0.126, 0.029, 0.032);
    for (const u of [-1, 1])
      fittings(STEEL).pushTube(p(u * (w / 2 - 0.15), 2.372, 0.372), p(u * (w / 2 - 0.15), 2.935, 1.404), 0.038, 6);
    // 靠左双玻璃门，外侧拉手、下槛、门垫。
    p.box(solids(STEEL), doorX, 1.41, 0.198, 1.78, 2.937, 0.163);
    labels.face(p.face(doorX, 1.44, 0.289, 1.684, 2.68), [ox + 5, oy + 152, 324, 225]);
    for (const side of [-1, 1]) {
      p.box(fittings(base), doorX + side * 0.392, 1.44, 0.315, 0.063, 2.77, 0.061);
      p.box(fittings(BRASS), doorX + side * 0.12, 1.2, 0.374, 0.037, 0.514, 0.052);
    }
    p.box(fittings(base), doorX, 1.44, 0.319, 0.043, 2.77, 0.049);
    p.box(fittings(0x58413a), doorX, 0.046, 0.492, 1.76, 0.091, 0.984);
    p.box(fittings(accent), doorX, 0.099, 0.658, 1.406, 0.019, 0.53);
    const window = streetFrame(...p(0.93, 0), yaw),
      span = w - 2.274;
    labels.face(window.face(0, 1.496, 0.138, span, 2.687), [ox + 2, oy + 153, 764, 229]);
    window.box(solids(base), 0, 0.246, 0.389, span, 0.689, 0.542);
    window.box(solids(TEAK), 0, 0.609, 0.395, span + 0.031, 0.079, 0.614);
    window.box(solids(base), 0, 1.616, 0.088, span, 2.324, 0.068);
    showcase(window, fittings, lamps, key, span);
    for (const u of [-0.35, 0, 0.35]) {
      window.box(fittings(STEEL), u * span, 2.686, 0.462, 0.021, 0.47, 0.021);
      lamps(0xffe9ac).pushCylinder(...window(u * span, 2.447, 0.462), 0.143, 0.066, 0.101, 9);
      pools.halo(window(u * span, 2.438, 0.502), 0.653, 0xffb45f, 0.244);
    }
    // 窗台小花箱置于售卖区内侧。
    window.box(solids(0x603931), 0, 0.345, 0.714, span - 0.226, 0.326, 0.266);
    window.box(fittings(TEAK), 0, 0.486, 0.729, span - 0.187, 0.057, 0.316);
    for (let u = -span * 0.5 + 0.31; u < span * 0.5 - 0.1; u += 0.283) {
      const [fx, fy, fz] = window(u, 0.485, 0.735);
      flowers.push({ x: fx, y: fy, z: fz, yaw: u * 6.82, scale: 0.43, h: 0.921 });
    }
    pools.pool(p(0.02, 0.071, 1.52), w * 0.829, 3.431, 0xffac64, 0.257, yaw);
  }
  for (const [type, batch] of closed) {
    const hours =
      type === 'morning' ? { start: 6, end: 11 } : type === 'bread' ? { start: 6, end: 21 } : { start: 9, end: 22 };
    const mesh = batch.finish(parent, name + 'Shutters' + type, lib, { day: 0.03, fill: 0.15 }, { shadow: true });
    showDuring(lib, mesh, hours, true);
  }
  solids.finish(parent, name + 'Frames', lib, { fill: 0.258 }, { obstacle: true, thin: true, shadow: true });
  fittings.finish(parent, name + 'Showcases', lib, { day: 0.17, fill: 0.53 }, { shadow: true });
  lamps.finish(parent, name + 'Pendents', lib, { day: 0.33, fill: 1.69, cycle: 'late' });
  decals.finish(parent, name + 'DaySigns', lib, getAtlas(), { day: 0.41, fill: 1.47, cycle: 'dayShops' });
  allHours.finish(parent, name + 'Grocery', lib, getAtlas(), { day: 0.39, fill: 1.16 });
  mountFlowerSprays(parent, lib, flowers, name + 'WindowBoxes', 0.32);
  pools.finish(parent, name + 'StreetGlow');
}
