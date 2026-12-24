import { streetParts, streetFrame, signs, streetAtlas } from './StreetKit.js';
import { addNeighbourhoodShops } from './NeighbourhoodShops.js';
import { curtainWalls } from './CurtainWalls.js';
import { coolingBank, plantRoom, roofBorder, solarArray, waterCistern } from './RoofKit.js';

const IVORY = 0xe5e0d2,
  WARM = 0xc5b6a1,
  SMOKE = 0x37444c,
  BRONZE = 0xa77946;

// 五星商厦西立面沿地块北边的实际转角排布。商场西侧两个设备核心之间是竖向遮阳片。
function department(details, glass, lit, sign) {
  const rot = 0.194;
  const top = streetFrame(-410.58, 26.855, 219.47, rot);
  roofBorder(details, top, 51.26, 79.45, 1.14);
  plantRoom(details, top, 4, -2, 28.94, 48.2, 3.48);
  solarArray(details, streetFrame(-410.58, 30.617, 219.47, rot), 4, -5.3, 25.37, 37.21, 12, 11);
  for (const i of [-1, 1]) {
    solarArray(details, top, -0.8, i * 32.53, 44.28, 9.25, 4, 20);
    solarArray(details, top, -18.3, i * 12.47, 10.3, 22.81, 10, 4);
    coolingBank(details, top, 11, i * 24.4, 4, 0.96);
  }
  for (let j = 0; j < 5; j++) waterCistern(details, top, 22.14, -19 + j * 7.83, 1.4);
  const p = streetFrame(...top(-28.236, -24.355, 0), rot - Math.PI / 2);
  p.box(glass(0x0e635e), 0, 14.47, 0.144, 77.6, 18.661, 0.775);
  for (const level of [5.3, 7.8, 12.54, 17.3, 22.06, 23.92]) {
    p.box(details(level === 7.8 ? BRONZE : IVORY), 0, level, 0.611, 77.81, 0.442, 0.683);
    p.box(lit(0xffcc65), 0, level - 0.229, 0.98, 77.5, 0.081, 0.083);
  }
  for (let i = -19; i <= 19; i++) p.box(details(SMOKE), i * 2, 15.39, 0.665, 0.109, 15.44, 0.323);
  for (const u of [-29.25, 30.2]) {
    p.box(details(0xaca49b), u, 15.081, 1, 7.25, 20.387, 2.32);
    p.box(details(IVORY), u, 25.41, 1, 7.781, 0.361, 2.76);
    p.box(details(0x6d655d), u, 14.38, 2.087, 5.621, 15.78, 0.414);
  }
  sign.face(p.face(-29.25, 14.38, 2.308, 5.51, 15.67), [0, 0, 352, 960]);
  sign.face(p.face(30.2, 14.38, 2.308, 5.51, 15.67), [352, 0, 352, 960]);
  p.box(details(WARM), 0.4, 14.81, 0.907, 30.4, 12.24, 0.467);
  p.box(details(SMOKE), 0.4, 14.81, 1.281, 29.8, 11.78, 0.388);
  sign.face(p.face(0.4, 14.81, 1.496, 29.25, 11.25), [704, 0, 1280, 490]);
}

// 老街口的山墙、转角阳台及晾晒平台。首层步行净高不变。
function apartments(details, glass, lit) {
  const p = streetFrame(-447.84, 0, 158.9, Math.atan2(-21.2, 3.6));
  p.box(details(IVORY), 0, 13.27, 0.415, 21.522, 19.87, 0.86);
  for (const i of [-1, 1]) {
    p.box(details(0x807a73), i * 10.61, 13.161, 0.986, 0.743, 19.988, 0.728);
    p.box(details(0xd0c4ad), i * 9.83, 13.161, 1.01, 0.157, 19.81, 0.138);
  }
  for (let i = 0; i < 6; i++) {
    const v = 5.37 + 3.019 * i;
    p.box(details(0xb39269), -0.05, v - 1.106, 0.888, 20.82, 0.151, 0.246);
    for (let j = 0; j < 5; j++) {
      const u = j * 3.807 - 7.67;
      p.box(details(0xc0b6a2), u, v, 0.916, 2.753, 1.838, 0.214);
      p.box(glass(0x416979), u, v, 1.051, 2.495, 1.588, 0.23);
      p.box(details(IVORY), u, v, 1.209, 0.097, 1.625, 0.056);
      p.box(details(SMOKE), u, v - 0.771, 1.35, 2.83, 0.073, 0.58);
      if (j === 0 || j === 4) {
        p.box(details(WARM), u, v - 1.084, 1.366, 3.121, 0.307, 1.57);
        p.box(details(j === 4 ? 0xe9992f : 0x81969c), u, v - 0.562, 2.116, 3.183, 0.758, 0.174);
        for (const k of [-1, 1]) p.box(details(IVORY), u + 1.525 * k, v - 0.53, 1.5, 0.14, 0.817, 1.215);
      }
    }
    p.box(lit(0xffca65), 9.35, v, 1.18, 0.062, 2.03, 0.071);
  }
  p.box(details(IVORY), 0, 22.967, 0.57, 22.379, 0.387, 2.886);
  // 屋顶彩钢斜棚两侧是竖向女儿墙，封住原楼体没封边的檐口。
  p.box(details(0xa7a9a4), 0, 24.166, 0.015, 21.398, 2.566, 0.474);
  for (let i = -5; i <= 5; i++) p.box(details(IVORY), i * 1.907, 24.381, 0.29, 0.111, 2.712, 0.107);
  p.box(details(SMOKE), 0, 25.605, 0.117, 21.564, 0.236, 0.565);
}

function terraces(details, glass, lit) {
  // 五星商场北侧、住宅东端的机房和水箱。
  const a = streetFrame(-505.72, 16.88, 140, 0.043 * -1);
  plantRoom(details, a, -3, 0, 49, 20.59, 2.56);
  const b = streetFrame(-505.72, 19.688, 140, -0.043);
  solarArray(details, b, -4, -0.21, 43.79, 16.18, 7, 19);
  coolingBank(details, a, -17, 13.882, 6, 1.04);
  coolingBank(details, a, 5, 13.882, 5, 1.04);
  for (let j = 0; j < 5; j++) waterCistern(details, a, 22.56 + (j % 2) * 5.773, -11.43 + 5.866 * j, 1.325);
  const tea = streetFrame(-535.6, 16.876, 147.42, -0.043);
  const [cx, cy, cz] = tea(0, 0, 0);
  for (const [base, r, r1, h, palette, tint] of [
    [-0.34, 6.367, 6.37, 0.63, details, WARM],
    [0.29, 5.99, 5.99, 3.19, glass, 0x224e53],
    [3.48, 6.28, 6.627, 0.27, lit, 0xffc471],
    [3.75, 6.65, 3.27, 1.92, details, SMOKE],
    [5.67, 3.47, 3.26, 0.23, details, IVORY],
    [5.9, 3.08, 1.53, 0.882, details, 0x727673],
  ])
    palette(tint).pushCylinder(cx, cy + base, cz, r, r1, h, 12);
  for (let i = 0; i < 12; i++) {
    const a = (2 * Math.PI * i) / 12;
    details(SMOKE).pushBox(cx + 5.921 * Math.sin(a), cy + 1.864, cz + 5.921 * Math.cos(a), 0.24, 3.533, 0.343, a);
  }
  // 金色转角建筑南侧屋面。以原楼顶红色防水层为底，留出楼梯间。
  const roof = streetFrame(-543.512, 42.314, 63.051, 0.046);
  roof.box(details(0xc2bdb0), 0, 0.138, 0, 11.75, 0.47, 33.6);
  for (const k of [-11, -4]) waterCistern(details, roof, -2.76, k, 1.552);
  plantRoom(details, roof, 2.47, -5.18, 4.83, 16.173, 3.68);
  coolingBank(details, roof, 0.2, 9.32, 3, 1.11);
  solarArray(details, roof, 0.352, 14.16, 8.49, 3.12, 2, 5);
  // 北裙房的空中连廊紧贴实体楼面。视线穿过两栋白色斜撑之间的绿荫。
  const deck = streetFrame(-506.75, 16.651, 245);
  coolingBank(details, deck, 0, 32, 4, 1.15);
  coolingBank(details, deck, 0, 36.7, 4, 1.15);
  for (let i = -3; i < 4; i++) {
    const v = 4.99 * i;
    for (const s of [-1, 1]) {
      const u = 7.37 * s;
      deck.box(details(0xbdac8d), u, 0.159, v, 3.1, 0.359, 4.676);
      deck.box(details(0x537d45), u, 0.68, v, 2.876, 0.8, 4.515);
      for (let k = 0; k < 3; k++)
        deck.box(
          details([0x699843, 0x4a8843, 0x8aab57][(k + i + 6) % 3]),
          u,
          1.109,
          v + 1.38 * (k - 1),
          2.628,
          0.64 + ((k - i + 6) % 3) * 0.182,
          1.39
        );
      deck.box(lit(0xffb75d), u - s * 1.538, 0.32, v, 0.079, 0.157, 4.415);
    }
  }
  for (const k of [-1, 1]) {
    const p = streetFrame(-507 + k * 14, 16.65, 209);
    for (const u of [-5, 5]) for (const d of [-3.2, 3.2]) p.box(details(BRONZE), u, 1.774, d, 0.18, 3.83, 0.18);
    for (let j = -5; j <= 5; j++) p.box(details(WARM), j, 3.77, 0, 0.39, 0.337, 7.434);
    for (const d of [-3.224, 3.224]) p.box(details(SMOKE), 0, 3.6, d, 10.711, 0.255, 0.261);
    p.box(glass(0x315154), 0, 3.73, 0, 10.61, 0.166, 7.521);
  }
}

function paint(g) {
  for (let i = 0; i < 2; i++) {
    g.fillStyle = i ? '#216c68' : '#af3527';
    g.fillRect(i * 352, 0, 352, 960);
    g.strokeStyle = '#f3c289';
    g.lineWidth = 6;
    g.strokeRect(21 + i * 352, 21, 310, 918);
    g.fillStyle = '#fff3d8';
    g.textAlign = 'center';
    g.font = '900 158px "Songti SC",serif';
    Array.from(i ? '龙城有约' : '五星商厦').forEach((letter, k) => g.fillText(letter, i * 352 + 176, 209 + 201 * k));
  }
  const x = 704;
  g.translate(x, 0);
  g.fillStyle = '#3e6990';
  g.fillRect(0, 0, 1280, 490);
  g.fillStyle = '#f9ba68';
  g.beginPath();
  g.arc(973, 227, 157, 0, 2 * Math.PI);
  g.fill();
  for (let i = 0; i < 2; i++) {
    g.fillStyle = i ? '#22616b' : '#46888c';
    g.beginPath();
    g.moveTo(0, 490);
    for (let j = 0; j <= 260; j++) {
      const u = j * 5;
      g.lineTo(u, 314 + 65 * i - 78 * Math.pow(Math.abs(Math.sin(0.0092 * u + i)), 7) - 19 * Math.sin(u * 0.036 + i));
    }
    g.lineTo(1280, 490);
    g.fill();
  }
  g.strokeStyle = '#ffde9d';
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(424, 374);
  g.lineTo(1280, 374);
  g.stroke();
  for (let j = 0; j < 2; j++) {
    const c = 785 + 277 * j;
    g.beginPath();
    g.arc(c, 375, 135, Math.PI, 2 * Math.PI);
    g.stroke();
    g.lineWidth = 3;
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.moveTo(c + 26 * i, 374);
      g.lineTo(c + 26 * i, 375 - Math.sqrt(135 ** 2 - (26 * i) ** 2));
      g.stroke();
    }
    g.lineWidth = 9;
  }
  g.fillStyle = '#124058';
  g.fillRect(0, 393, 1280, 98);
  for (let i = 0; i < 47; i++) {
    g.fillStyle = i % 3 ? '#699090' : '#ffdaa2';
    g.fillRect(461 + ((i * 77) % 743), 408 + ((i * 7) % 77), 23 + (i % 13), 4);
  }
  g.textAlign = 'left';
  g.fillStyle = '#fff4d9';
  g.font = '900 135px "Songti SC",serif';
  g.fillText('漫游柳州', 57, 195);
  g.font = 'bold 42px "PingFang SC",sans-serif';
  g.fillText('沿着柳江，走到日落', 68, 282);
  g.font = '800 27px sans-serif';
  g.fillText('W U X I N G    /    L I U Z H O U', 69, 455);
}

export function addLongchengRoofs(ctx) {
  const { lib } = ctx;
  const group = ctx.zone('WuxingUpperFloors', -501, 160, 892, 506);
  const glass = curtainWalls(lib),
    lit = streetParts(),
    details = streetParts(),
    sign = signs(1984, 960);
  apartments(details, glass, lit);
  department(details, glass, lit, sign);
  terraces(details, glass, lit);
  const street = ctx.zone('WestArcade', -441, 216, 289, 194);
  const axis = streetFrame(-446.56, 0, 184.88, 0.194 - Math.PI / 2);
  addNeighbourhoodShops(
    street,
    lib,
    ['record', 'tea', 'books', 'workshop', 'bakery', 'grocery', 'photo'].map((style, i) => {
      const [x, , z] = axis(7.82 + i * 9.047, 0, 0.104);
      return { x, y: ctx.surface(x - 0.9, z) - 0.128, z, yaw: axis.yaw, width: 9.043, style };
    }),
    'WestArcade'
  );
  sign.finish(group, 'WuxingMallPosters', lib, streetAtlas(1984, 960, paint), {
    day: 0.407,
    fill: 1.167,
    cycle: 'late',
  });
  details.finish(group, 'UpperFloorsAndRoofs', lib, { day: 0.067, fill: 0.126 }, { shadow: true });
  glass.install(group, 'WuxingMallGlass');
  lit.finish(group, 'WuxingMallGilt', lib, { day: 0.196, fill: 2.17, cycle: 'night' });
}
