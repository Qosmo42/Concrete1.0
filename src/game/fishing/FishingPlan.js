const CLUB_ANCHOR_X = -444.5;
const CLUB_ANCHOR_Z = 529.12;
const CLUB_YAW = 0.2413; // ~13.8° 东偏南，垂直风情港实测岸线直面开阔柳江与音乐喷泉全景
const CLUB_SIN = Math.sin(CLUB_YAW);
const CLUB_COS = Math.cos(CLUB_YAW);
const DEFAULT_BANK_Y = -1.99;
const DEFAULT_FREE_BANK_Y = -2.2;
const DEFAULT_WATER_Y = -5.0;
const BRIDGE_REL_Y = 1.17; // world y = -0.82m，净空越过风情港 -0.95m 墨绿四杠护栏
const PIER_REL_Y = -1.46; // world y = -3.45m（水面 -5.0m 以上 1.55m 亲水标高）

function localToWorldAt(ax, az, yaw, lx, lz, wy) {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  return {
    x: Number((ax + lx * cosY + lz * sinY).toFixed(2)),
    y: Number(wy.toFixed(2)),
    z: Number((az - lx * sinY + lz * cosY).toFixed(2)),
  };
}

function localToWorldStatic(lx, lz, ly = 0, bankY = DEFAULT_BANK_Y) {
  return {
    x: Number((CLUB_ANCHOR_X + lx * CLUB_COS + lz * CLUB_SIN).toFixed(2)),
    y: Number((bankY + ly).toFixed(2)),
    z: Number((CLUB_ANCHOR_Z - lx * CLUB_SIN + lz * CLUB_COS).toFixed(2)),
  };
}

// 东侧栈桥通往水上冲关，主平台沿岸向西伸展，入口近端为浅滩。
export const DECK_HALF = 32.4;
export const DECK_CENTER = -21.6;
export const zoneCenter = index => DECK_CENTER + (1 - index) * 20;
export const BAY_SPECS = Object.freeze(Array.from({ length: 24 }, (_, i) => {
  const bayNo = String(i + 1).padStart(2, '0');
  const lx = zoneCenter(Math.floor(i / 8)) - (i % 8 - 3.5) * 2.4;
  // 两端的短抛位给东侧浮桥、西侧云轨桥脚留出完整的遛鱼空间。
  const waterLz = i === 0 || i === 23 ? 16.5 : 18.85;
  return Object.freeze({ id: 'bay-' + bayNo, bayNo, lx, waterLz, npcOccupied: false });
}));

const CLUB_CORNER_NPCS = Object.freeze([
  Object.freeze({ id: 'club-npc-west', lx: DECK_CENTER - 30.8, rotY: 0.12, npcStyle: 'angler_west' }),
  Object.freeze({ id: 'club-npc-east', lx: DECK_CENTER + 30.8, rotY: -0.12, npcStyle: 'angler_east' }),
]);

const FREE_PIER_BAY_LX = Object.freeze([-5.75, -3.45, -1.15, 1.15, 3.45, 5.75]);

const STATIC_ENTRANCE_POS = localToWorldStatic(-2.2, -10.2, 0.03);
const STATIC_RECEPTION_POS = localToWorldStatic(-4.6, -8.85, 0.02);
const STATIC_PIER_CENTER = localToWorldStatic(DECK_CENTER, 8.9, PIER_REL_Y);

export const FISHING_CLUB_INFO = Object.freeze({
  id: 'fengqing-fishing-club',
  name: '百里柳江 · 龙城大钓场',
  shortName: '龙城大钓场',
  district: '风情港滨江亲水区',
  anchor: Object.freeze({ x: CLUB_ANCHOR_X, y: DEFAULT_BANK_Y, z: CLUB_ANCHOR_Z, yaw: CLUB_YAW }),
  entrancePos: Object.freeze({ ...STATIC_ENTRANCE_POS, yaw: CLUB_YAW }),
  receptionPos: Object.freeze({ ...STATIC_RECEPTION_POS, yaw: CLUB_YAW }),
  pierCenter: Object.freeze({ ...STATIC_PIER_CENTER, yaw: CLUB_YAW }),
  bays: Object.freeze(
    BAY_SPECS.map((b) => {
      const seat = localToWorldStatic(b.lx, 10.25, PIER_REL_Y);
      const water = localToWorldStatic(b.lx, b.waterLz, DEFAULT_WATER_Y - DEFAULT_BANK_Y);
      return Object.freeze({
        id: b.id,
        bayNo: b.bayNo,
        label: `${b.bayNo}号亲水钓位`,
        npcOccupied: false,
        seatPos: Object.freeze(seat),
        waterTarget: Object.freeze(water),
      });
    })
  ),
});

export const FISHING_TICKET_TIERS = Object.freeze([
  Object.freeze({
    id: 'single',
    name: '单场精钓票',
    badge: '入门优选',
    price: 15,
    casts: 5,
    vipUnlimited: false,
    durationMs: 0,
    rareBonusPct: 0,
    summary: '含 5 杆精钓，不限时使用，可任选 01–24 号亲水钓位。脱钩不扣次数，公共钓台免费',
    perks: Object.freeze([
      '含 5 杆精钓额度（可多次叠加）',
      '自由任选 01–24 号临江遮阳精钓位',
      '仅成功上鱼扣减次数，脱钩不浪费',
    ]),
  }),
  Object.freeze({
    id: 'daypass',
    name: 'VIP 畅钓日卡',
    badge: '爆率 +30%',
    price: 40,
    casts: 0,
    vipUnlimited: true,
    durationMs: 24 * 60 * 60 * 1000,
    rareBonusPct: 30,
    summary: '24 小时畅钓，仅限当天放养的鱼种。回收上限与单场票相同',
    perks: Object.freeze([
      '大钓场不限竿数，不消耗单场票',
      '珍稀鱼和鱼王的咬钩权重 +30%',
      '渔获增重 12%，最高不超过该鱼种余量',
    ]),
  }),
]);

// 4 处新增实测岸线免费公共亲水钓台配置（经 geometry.json + 轻轨桥墩 + 跨江大桥 + 地标排斥区全量实测校验）
const FREE_PIER_CONFIGS = Object.freeze([
  Object.freeze({
    id: 'dongmen-wild-pier',
    name: '东门城楼·古渡免费野钓台',
    shortName: '东门古渡野钓台',
    fullName: '东门城楼 · 古渡免费野钓台',
    district: '东门城楼滨江步道',
    themeKey: 'dongmen',
    anchor: Object.freeze({ x: 25.2, y: DEFAULT_FREE_BANK_Y, z: 361.8 }),
    yaw: 0.6729,
    free: true,
    bayCount: 6,
    bossId: 'boss_crimson_carp',
    bonusShort: '新手友好 · 鲫鱼/竹鱼+',
    bonusText: '免费 6 席 · 新手友好 · 野生鲫鱼/竹鱼/古铜钱概率提升',
    desc: '紧邻东门古城楼与 1802 湾景公寓的明清木构古渡野钓台，零门票随到随钓，新手最易连杆。',
    signTop: '东门古渡 · 免费亲水野钓台',
    signMain: '东门古渡野钓台',
    signSub: '免费开放 01–06号钓位 · 野生鲫鱼/竹鱼/古铜钱爆率提升',
    palette: Object.freeze({
      post: 0x3b2a1e,
      railMid: 0x5c4635,
      woodMain: 0xb6824e,
      woodLight: 0xcfa06e,
      woodDark: 0x6f4726,
      accent: 0xd97736,
      roof: 0x2d343d,
      stone: 0xd4cfc5,
      pile: 0x67727d,
      glow: 0xffc878,
      waterGlow: 0xffd584,
      seatCloth: 0x3f5e4c,
      boxBody: 0xe6dcc8,
      signBg: '#1d1916',
      signBand: '#e2a447',
      signSubCol: '#fde68a',
    }),
  }),
  Object.freeze({
    id: 'yaobu-night-pier',
    name: '窑埠古镇·灯影夜钓栈桥',
    shortName: '窑埠夜钓栈桥',
    fullName: '窑埠古镇 · 灯影夜钓栈桥',
    district: '窑埠古镇北滨江画廊',
    themeKey: 'yaobu',
    anchor: Object.freeze({ x: 1015.51, y: DEFAULT_FREE_BANK_Y, z: -621.7 }),
    yaw: -1.5815,
    free: true,
    bayCount: 6,
    bossId: 'boss_neon_koi',
    bonusShort: '夜间珍稀 +25%',
    bonusText: '免费 6 席 · 望文昌桥夜景 · 夜间珍稀咬钩 +25%',
    desc: '窑埠古镇东岸红柱宫灯夜钓木栈桥，直面宽阔江面与文昌桥霓虹倒影，入夜后珍稀鱼获爆率 +25%。',
    signTop: '窑埠古镇 · 免费夜钓木栈桥',
    signMain: '窑埠灯影夜钓栈桥',
    signSub: '免费开放 01–06号钓位 · 夜间珍稀江产咬钩概率 +25%',
    palette: Object.freeze({
      post: 0x6b201c,
      railMid: 0x452824,
      woodMain: 0xa66a3d,
      woodLight: 0xc48858,
      woodDark: 0x5c341d,
      accent: 0xe5a93c,
      roof: 0x262a33,
      stone: 0xdcd5c9,
      pile: 0x626c78,
      glow: 0xff9b54,
      waterGlow: 0xffba6b,
      seatCloth: 0x702624,
      boxBody: 0xf2e8d9,
      signBg: '#231314',
      signBand: '#e5a93c',
      signSubCol: '#ffd280',
    }),
  }),
  Object.freeze({
    id: 'jinshajiao-bay-pier',
    name: '金沙角·浅湾观江钓台',
    shortName: '金沙角观江钓台',
    fullName: '金沙角 · 浅湾观江钓台',
    district: '金沙角人工沙滩南湾',
    themeKey: 'jinshajiao',
    anchor: Object.freeze({ x: 301.4, y: DEFAULT_FREE_BANK_Y, z: 140.2 }),
    yaw: 0.8088,
    free: true,
    bayCount: 6,
    bossId: 'boss_gold_catfish',
    bonusShort: '巨物增重 +20% · 鲶鱼+',
    bonusText: '免费 6 席 · 巨物增重 +20% · 鲶鱼/黄骨/甲鱼爆率提升',
    desc: '坐落金沙角开阔沙湾南畔的阳光木栈钓台，水深回流丰富，专出大个头鲶鱼、黄骨与破纪录巨物。',
    signTop: '金沙角浅湾 · 免费巨物钓台',
    signMain: '金沙角浅湾观江钓台',
    signSub: '免费开放 01–06号钓位 · 鱼获增重 +20% · 鲶鱼/黄骨爆率+',
    palette: Object.freeze({
      post: 0x224b5c,
      railMid: 0x3b768c,
      woodMain: 0xc9965c,
      woodLight: 0xddb27c,
      woodDark: 0x875d32,
      accent: 0x2dd4bf,
      roof: 0xf1f5f9,
      stone: 0xe4dfd5,
      pile: 0x6d7985,
      glow: 0x7ef7e6,
      waterGlow: 0x56f0dc,
      seatCloth: 0x1d6875,
      boxBody: 0xf6f9fc,
      signBg: '#122631',
      signBand: '#2dd4bf',
      signSubCol: '#99f6e4',
    }),
  }),
  Object.freeze({
    id: 'binjiang-east-pier',
    name: '滨江东·老柳州江心木台',
    shortName: '滨江东江心木台',
    fullName: '滨江东 · 老柳州江心木台',
    district: '滨江东路亲水漫步道',
    themeKey: 'binjiang',
    anchor: Object.freeze({ x: 498.8, y: DEFAULT_FREE_BANK_Y, z: -330.6 }),
    yaw: 1.7593,
    free: true,
    bayCount: 6,
    bossId: 'boss_crimson_carp',
    bonusShort: '珍稀图鉴/盲盒多样性+',
    bonusText: '免费 6 席 · 对望龙城阁 · 未解锁珍稀与盲盒概率提升',
    desc: '老柳州滨江东路经典木构亲水台，隔江正望窑埠古镇龙城阁，水层丰富最适合冲刺全图鉴收集。',
    signTop: '滨江东路 · 免费图鉴收集钓台',
    signMain: '老柳州江心木台',
    signSub: '免费开放 01–06号钓位 · 未收录珍稀江产与奇趣盲盒概率+',
    palette: Object.freeze({
      post: 0x1f3630,
      railMid: 0x39574e,
      woodMain: 0xa87646,
      woodLight: 0xc29364,
      woodDark: 0x634124,
      accent: 0xccf73a,
      roof: 0x22302c,
      stone: 0xd6d2c7,
      pile: 0x66717b,
      glow: 0xe8f58e,
      waterGlow: 0x52e8b8,
      seatCloth: 0x265447,
      boxBody: 0xf0f4ef,
      signBg: '#15221e',
      signBand: '#00b894',
      signSubCol: '#ccf73a',
    }),
  }),
]);

export const FISHING_SPOTS = Object.freeze([
  Object.freeze({
    id: FISHING_CLUB_INFO.id,
    name: FISHING_CLUB_INFO.shortName,
    shortName: FISHING_CLUB_INFO.shortName,
    fullName: '风情港 · 龙城大钓场',
    district: FISHING_CLUB_INFO.district,
    x: FISHING_CLUB_INFO.entrancePos.x,
    y: FISHING_CLUB_INFO.entrancePos.y,
    z: FISHING_CLUB_INFO.entrancePos.z,
    yaw: CLUB_YAW,
    entrancePos: Object.freeze({ ...FISHING_CLUB_INFO.entrancePos }),
    free: false,
    bayCount: BAY_SPECS.length,
    bossId: 'boss_neon_koi',
    bonusText: '24 席 · 每日放鱼 · 单尾赛',
    desc: '风情港临江栈桥，浅滩、洄湾、深潭各 8 席。每天零点换鱼，按单尾重量争榜。',
  }),
  ...FREE_PIER_CONFIGS.map((cfg) => {
    const ent = localToWorldAt(cfg.anchor.x, cfg.anchor.z, cfg.yaw, 0, -6.6, cfg.anchor.y + 0.03);
    return Object.freeze({
      id: cfg.id,
      name: cfg.name,
      shortName: cfg.shortName,
      fullName: cfg.fullName,
      district: cfg.district,
      x: ent.x,
      y: ent.y,
      z: ent.z,
      yaw: cfg.yaw,
      entrancePos: Object.freeze({ ...ent, yaw: cfg.yaw }),
      free: true,
      bayCount: cfg.bayCount,
      bossId: cfg.bossId,
      bonusText: cfg.bonusText,
      desc: cfg.desc,
    });
  }),
]);

export { CLUB_ANCHOR_X, CLUB_ANCHOR_Z, CLUB_YAW, CLUB_SIN, CLUB_COS, DEFAULT_BANK_Y, DEFAULT_FREE_BANK_Y, DEFAULT_WATER_Y, BRIDGE_REL_Y, PIER_REL_Y, FREE_PIER_CONFIGS, CLUB_CORNER_NPCS, FREE_PIER_BAY_LX, localToWorldAt };
