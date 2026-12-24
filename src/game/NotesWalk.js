import { boatId } from './CityNotes.js';
import { LD_BOOK, LD_KEYS, LD_X, LD_Z } from '../map/landmarks/liudong/LiudongPlan.js';
import { EAST } from '../map/urban/GubuStreetPlan.js';

// 小船与印章的坐标同源。靠书桌、凉亭的两只用实体桌面承托，另外七只浮在浅金色水纹上。
// x/y/z 是可步行的导航落点，prop 对应视觉中心，信在桌上时二者分开。
const spot = (x, y, z) => ({ x, y, z });
function boat(place, x, y, z, yaw, prop = null) {
  return { id: boatId(place), place, ...spot(x, y, z), yaw, prop };
}
export const PAPER_BOATS = [
  boat('port', -482.09, -1.882, 518.63, -0.66),
  boat('star', -326.38, 2.5, 109.67, 0.272),
  boat('park', -151.12, -0.463, -260.73, -0.282),
  boat('old', 1089.42, -2.2, -346.38, 0.305),
  boat('bay', -55.46, -2.2, 359.69, -0.5),
  boat('food', -905.37, 0.08, 1110.71, 0.5),
  boat('lane', -438.93, 1.246, 1144.37, -0.814),
  boat('hill', -254.88, 181.6, 1456.14, 1.275, spot(-253.5, 182.32, 1456.5)),
  boat('east', LD_BOOK.x, LD_BOOK.y, LD_BOOK.z, -0.21, spot(LD_BOOK.x, LD_BOOK.y + 0.91, LD_Z - 29.246)),
];

export const NOTES_TARGETS = {
  breeze: spot(-462, 7.6, 449),
  hello: spot(-460, 7.6, 448),
  taste: spot(-301.17, 2.63, 112.27),
  concert: spot(-384.84, 2.5, 137.5),
  lotus: spot(-66, 2.74, -316),
  taichi: spot(-140, 2.54, -481.65),
  shadow: spot(1098.04, -2.2, -374.86),
  tower: spot(1118.55, 3, -334.9),
  ride: spot(-56.7, -2.2, 374.55),
  chess: spot(-64.16, -2.2, 368.99),
  snack: alongMall(52.38, 3.96),
  song: alongMall(68.45, 7.413),
  arcade: spot(-437.6, 1.28, 1146),
  local: spot(-469.55, 1.59, 1165),
  scope: spot(-284, 178.6, 1417.12),
  postcard: spot(-273.5, 178.64, 1424.5),
  expo: spot(LD_X - 51, 3.24, LD_Z - 37),
  octave: spot(LD_KEYS.x - 8, LD_KEYS.y, LD_KEYS.z),
  ...Object.fromEntries(PAPER_BOATS.map((p) => [p.id, p])),
};

function alongMall(u, d) {
  const [x, z] = EAST.point(u, d);
  return spot(x, -0.08, z);
}

const INTERACTIONS = [
  ['fq-', 'hello'],
  ['stall-', 'taste'],
  ['wx-music', 'concert'],
  ['park-hands-', 'taichi'],
  ['yao-paper', 'shadow'],
  ['bay-chess-', 'chess'],
  ['gb-cart-', 'snack'],
  ['gb-music', 'song'],
  ['jh-', 'local'],
];

export function neighbourMoment(id) {
  if (!id?.startsWith('resident-')) return null;
  const key = id.slice('resident-'.length);
  return INTERACTIONS.find(([prefix]) => key.startsWith(prefix))?.[1] || null;
}

const near = (p, dest, r, h = 1.6) => Math.abs(p.y - dest.y) < h && (p.x - dest.x) ** 2 + (p.z - dest.z) ** 2 <= r * r;

export function findPaperBoat(p) {
  for (const letter of PAPER_BOATS) {
    if (near(p, letter.prop || letter, letter.prop ? 2.52 : 2.16, 1.56)) return letter;
  }
  return null;
}

// 真实位移触发。跨地图、从车上下来的那一帧、重连复位和打开相机不能把一次瞬移算作行程。
const ROUTES = [
  ['breeze', 'foot', 27, (x, y, z) => y > 6.8 && y < 8.5 && x > -521 && x < -422 && z > 440 && z < 462],
  ['lotus', 'foot', 12, (x, y, z) => y > 0.6 && y < 3.23 && x > -84 && x < -46 && z > -318.1 && z < -314],
  ['ride', 'ride', 18, (x, y, z) => y < 5 && x > -107 && x < -32 && z > 349 && z < 392],
  ['arcade', 'foot', 30, (x, y, z) => y > 0 && y < 3.23 && x > -448 && x < -430 && z > 1067 && z < 1173],
];

export function createNoteWalk(store, reward) {
  let x = 0,
    z = 0,
    interval = 0,
    lastMode = '',
    current = null,
    meters = 0;
  function clear() {
    x = z = interval = meters = 0;
    current = null;
    lastMode = '';
  }
  function update(dt, player, active) {
    if (!active || !player.enabled || (player.mode !== 'foot' && player.mode !== 'ride')) {
      if (lastMode) clear();
      return;
    }
    interval += dt;
    if (interval < 0.095) return;
    const p = player.position;
    const step = Math.hypot(p.x - x, p.z - z);
    const speedLimit = (player.mode === 'ride' ? 38 : 15) * interval + 0.16;
    const moved = lastMode === player.mode && step <= speedLimit && interval < 0.68;
    x = p.x;
    z = p.z;
    lastMode = player.mode;
    interval = 0;
    if (!moved) {
      current = null;
      meters = 0;
    }
    if (lastMode === 'foot') {
      if (near(p, NOTES_TARGETS.tower, 2.57, 0.79) && !store.hasCityNote('tower')) reward('tower');
      if (near(p, NOTES_TARGETS.expo, 8.49) && !store.hasCityNote('expo')) reward('expo');
    }
    let lane = null;
    for (const r of ROUTES) {
      if (lastMode === r[1] && r[3](x, p.y, z)) {
        lane = r;
        break;
      }
    }
    if (current !== lane) {
      current = lane;
      meters = 0;
      return;
    }
    if (!lane || !moved || step < 0.045 || store.hasCityNote(lane[0])) return;
    const before = meters;
    meters += step;
    if (before < lane[2] && meters >= lane[2]) reward(lane[0]);
  }
  return { clear, update, read: () => ({ meters, goal: current?.[2], id: current?.[0] }) };
}
