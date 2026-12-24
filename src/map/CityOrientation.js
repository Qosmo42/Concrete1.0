import { hasClockCourt } from './urban/CourtyardPlan.js';
import { pointInRing } from './MapBounds.js';
import { onRiverwalk } from './landmarks/luobozhou-sunset-bar/RiverPlan.js';
import { ISLAND_FRAME } from './landmarks/luobozhou-sunset-bar/IslandFrame.js';

// 只用于地名提示，不参与物理或地块排除。桥头、街巷、园区等精确匹配优先。
const NEIGHBORHOODS = [
  [-2729, 714, '火车站片区'], [-1320, 1051, '飞鹅路片区'], [-280, 1440, '马鞍山片区'],
  [-800, 1480, '鱼峰山片区'], [-392, 141, '五星街片区'], [-772, 184, '青云片区'],
  [-439, 433, '风情港片区'], [-481, -815, '地王商圈'], [-176, -2520, '白沙路片区'],
  [-2320, -2534, '壶西片区'], [-2289, -1016, '广雅桥西'], [-1992, 903, '汽车南站片区'],
  [-1613, -2476, '壶西大桥附近'], [-1729, -1052, '广雅大桥附近'], [504, -3853, '白沙大桥附近'],
  [1820, -3494, '体育中心片区'], [1133, -620, '窑埠片区'], [1214, -1245, '市民广场片区'],
  [2689, -1862, '城中万达片区'], [3383, -1115, '万象城片区'], [602, 528, '文庙片区'],
  [865, -1596, '东堤路片区'], [1651, 1075, '箭盘山片区'], [2621, -3154, '马鹿山片区'],
];

export function cityAreaAt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return '柳州';
  let nearest = null, d2 = 680 ** 2;
  for (const [px, pz, name] of NEIGHBORHOODS) {
    const d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < d2) { d2 = d; nearest = name; }
  }
  if (nearest) return nearest;
  if (x < -1700) return '柳州西部';
  if (z > 720) return '柳州南部';
  if (x > 770) return '河东片区';
  return z < -1600 ? '柳州北部' : '城中半岛';
}

// 水系底图没有扣掉岛上的步道。复用实体岛岸线与登船廊，防止把岛上位置报成江面。
export function onLuobozhou(x, z) {
  if (Math.abs(x - ISLAND_FRAME.ORIGIN.x) > 180 || Math.abs(z - ISLAND_FRAME.ORIGIN.z) > 410) return false;
  const { lx, lz } = ISLAND_FRAME.worldToLocal(x, 0, z);
  const pier = ISLAND_FRAME.ZONES.pier;
  if (lz >= pier.minZ && lz <= pier.maxZ) {
    if (lx >= pier.minX && lx <= pier.maxX) return true;
    for (const deck of pier.branches) {
      if (Math.abs(lx - deck.lx) <= deck.halfW && Math.abs(lz - deck.lz) <= deck.halfL) return true;
    }
  }
  return pointInRing(lx, lz, ISLAND_FRAME.LOCAL_POLYGON) ||
    onRiverwalk(lx,lz) || (lx>=-36.3 && lx<=-30 && lz>=-50.8 && lz<=-21.2) ||
    (lx>=-36.2 && lx<=-27.2 && Math.abs(lz-ISLAND_FRAME.ZONES.northSwing.cz)<=(lx < -33.2 ? 2.4 : 1.5));
}

const PARK_NAMES = new Set([
  '柳州马鹿山奇石博览园', '柳侯公园', '箭盘山奇石园', '小桃源景区', '柳州市法治文化公园', '青少年宫广场', '雕像公园',
]);

// 西岸已有的公共建筑及滨水绿地。名称来自功能区，说明只描述游戏里实际可见的入口。
const WEST_PLACES = new Map([
  ['柳州市柳南区人民政府', { label: '柳南区政府', sub: '潭中西路 · 旗杆广场' }],
  ['四桥西小游园', { sub: '壶西大桥西侧 · 环形园路', open: true }],
  ['广雅星光球场', { name: '广雅桥西步道', sub: '广雅大桥西侧 · 亭廊绿地', open: true }],
  ['柳铁中心医院', { sub: '鹅岗路 · 东门' }],
  ['柳州铁路工人文化宫', { label: '铁路工人文化宫', sub: '飞鹅路 · 东门', gate: '东门' }],
  ['柳州汽车南站', { sub: '飞鹅路 · 西北门', gate: '西北门' }],
  ['菜园屯健身广场', { sub: '沿河步道 · 林荫廊架', open: true }],
]);

export function districtEntrances(districts) {
  const places = [];
  for (const d of districts) {
    if (hasClockCourt(d)) {
      const east = d.gates?.find((g) => g.name === '东门');
      if (Number.isFinite(east?.x) && Number.isFinite(east.z)) {
        places.push({
          id: d.id, name: d.name + '钟楼', x: east.x, z: east.z, badgeText: '地标', type: 'landmark',
          shortLabel: d.name, subLabel: '龙城路 · 东门进红廊', searchText: '蓝色港湾 钟楼 骑楼 红廊 柳江大桥',
        });
      }
      continue;
    }
    const west = WEST_PLACES.get(d.name);
    if (!west && (d.cat !== 'park' || !PARK_NAMES.has(d.name))) continue;
    // 避开西南门路坎和站前障碍。文化宫两个东门选靠南、步程较短的那个。
    const preferred = d.name === '雕像公园' ? '北门' : west?.gate;
    const entry = preferred ? d.gates?.filter((g) => g.name === preferred).sort((a, b) => b.z - a.z)[0] : null;
    let gate = entry || d.gates?.find((g) => g.main) || d.gates?.[0];
    // 这三处开放绿地没有围墙和大门，引导至临路的北缘，避开中心的亭子、雕塑。
    if (!gate && west?.open && d.ring?.length) {
      const z = Math.min(...d.ring.map((p) => p[1])) + 4;
      if (pointInRing(d.cx, z, d.ring)) gate = { x: d.cx, z };
    }
    if (!Number.isFinite(gate?.x) || !Number.isFinite(gate?.z)) continue;
    const park = d.cat === 'park';
    const name = west?.name || d.name;
    places.push({
      id: d.id, name, x: gate.x, z: gate.z, badgeText: park ? '公园' : d.cat === 'plaza' ? '广场' : '地标',
      type: park ? 'scenic' : 'landmark',
      shortLabel: west?.label || (d.name === '柳州马鹿山奇石博览园' ? '马鹿山奇石园' : name),
      searchText: [d.name, west ? '西岸 河西' : '', park ? '公园 绿地 散步 观景' : ''].join(' '),
      subLabel: west?.sub || '步行入口 · ' + (gate.name || '园区正门'),
    });
  }
  return places;
}

// 取自 geometry.json 对应道路中线的入口投影。导航到沿岸道路，保留最后一段步行。
const RIVER_ENTRANCES = [
  ['baisha-sail-plaza', '白沙白帆广场', 765.2, -3726.36, '观光路', '白沙大桥 · 白帆亭'],
  ['jinshajiao', '金沙角观景台', 300.42, -3.25, '滨江东路', '船形观景台 · 波浪广场'],
  ['shiwu-east-gate', '市委东门挑台', 224.02, -1515.79, '滨江东路', '滨江长廊 · 临江台阶'],
  ['xilai-temple', '西来古寺', -1340.84, -183.64, '滨江西路', '古寺 · 半圆放生台'],
  ['wenchang-west-lookout', '文昌桥西观景台', 316.63, -1067.25, '滨江东路', '文昌大桥 · 棋盘石挑台'],
  ['dongdi-riverside-steps', '东堤阶梯广场', 892.88, -1601.74, '东堤路', '半圆阶梯 · 江岸绿岛'],
];

// 三十五中校门和街面之间有座椅。沿北侧绕行，保留原校门坐标和传送。
export function schoolApproach(id) {
  return id === 'liuzhou-35z' ? { walkVia: [[-344, -2734.35], [-355, -2734.35]], hint: '走长椅北侧' } : null;
}

// 从路网终点到入口的步行转折点。在完整场景逐段验收，不生成新道路。
// 从「萝卜洲」和「登船码头」两种搜索结果进入，同一座登船厅沿同一条步行线。
export const TERMINAL_APPROACH = [[277, -1265], [277.5, -1265.5], [279, -1266]];
const ENTRANCE_TURNS = new Map([
  ['park_014', [[4058.5, 52], [4061.5, 67.5]]], // 法治文化公园西北门
  ['luobozhou-island', TERMINAL_APPROACH],
]);

export function mapDestinations(entrances, terminal) {
  const places = RIVER_ENTRANCES.map(([id, name, x, z, road, feature]) => ({
    id, name, x, z, road, badgeText: '观景', subLabel: road + ' · ' + feature, searchText: '观景 滨江 柳江 散步',
  }));
  places.push(...entrances);
  if (terminal) {
    places.push({
      id: 'luobozhou-island', name: '萝卜洲', ...ISLAND_FRAME.ORIGIN, badgeText: '乘船',
      subLabel: '先到滨江东路航站楼，乘接驳船登岛', searchText: '江心岛 海岛 沙滩 灯塔 乘船 摆渡',
      navPoint: { x: terminal.x, z: terminal.z }, navLabel: '萝卜洲 · 登船码头',
    });
  }
  return places.map((a) => ({
    ...a, type: a.type || 'scenic', badgeClass: a.type === 'landmark' ? 'landmark' : 'scenic',
    isCraftedLandmark: true, canTeleport: false, walkVia: ENTRANCE_TURNS.get(a.id),
  }));
}
