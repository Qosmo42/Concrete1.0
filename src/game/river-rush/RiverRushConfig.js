/**
 * 《男生女生向前冲 × 百里柳江水上超级冲关》全局唯一真值配置（Single Source of Truth）
 *
 * 统一单一超级宽幅奇观赛道（不再拆分男女难易道，单人爽刷纪录 + 多人好友踩圈同频开冲）：
 * - 坐标系：水线 waterY = -5.0m，基准甲板 deckY = -4.35m（世界 y = DECK_Y + h）
 * - 空间包络：x ∈ [-426, -168]（全程约 236m），统一中轴 z = Z_CENTER = 615.0
 * - 垂直过山车起伏：0.0m 起点广场 → +2.8m 五菱飞坡 → +2.0m 巨型螺蛳粉旋转碗 → +2.6m 巨风车滚筒
 *   → +10.2m 冲天弹跳塔高空栈道 → 20m 高速水上过山车俯冲滑梯 → +9.2m 终极弧形瀑布英雄墙
 *   → +10.6m 22m 黄金塔巨型青铜大钟 → +5.2m (y=+0.85m) 荣耀冠军大冰箱广播主舞台 (-175.0, 615.0)
 * - 严格遵守 `.agents/rules/collision-contract.md` 及 `verify-collision.mjs` 冰箱实心探针 (-175.0, 615.0, y=1.27)
 */

export const WATER_Y = -5.0;
export const DECK_Y = -4.35; // WATER_Y + 0.65

export function hToY(h) {
  return DECK_Y + h;
}

// ---------------------------------------------------------------------------
// 空间包络与中轴坐标
// ---------------------------------------------------------------------------
export const VENUE_X_MIN = -426.0;
export const VENUE_X_MAX = -168.0;
export const VENUE_Z_MIN = 588.0;
export const VENUE_Z_MAX = 646.0;
export const VENUE_CENTER = Object.freeze({ x: -297.0, y: DECK_Y, z: 615.0 });
export const FAR_SLEEP_DIST = 300.0;

// customSurfaceProvider 全覆盖包络（含风情港码头木栈桥与终点螺旋回程水滑梯）
export const SURFACE_BOUNDS = Object.freeze({
  minX: -432.0,
  maxX: -162.0,
  minZ: 514.0,
  maxZ: 652.0,
});

// 风情港亲水入口台阶 + 浮筒木栈桥
export const PIER_CFG = Object.freeze({
  x: -422.0,
  halfW: 2.9, // 5.8m 宽
  topY: -1.99,
  zStart: 517.8,
  stairZEnd: 530.2,
  zEnd: 601.5,
  stairCount: 14,
});

export const Z_CENTER = 615.0;
export const GRANDSTAND_Z_NORTH = 595.0;
export const GRANDSTAND_Z_SOUTH = 635.0;
export const BUOY_Z_NORTH = 602.5;
export const BUOY_Z_SOUTH = 627.5;

// 起点宽阔综艺主舞台 & 多人发光集结圈
export const START_PLAZA = Object.freeze({
  minX: -426.0,
  maxX: -402.0,
  minZ: 601.0,
  maxZ: 629.0,
  h: 0.0,
  startGateX: -402.2,
  startRunX: -407.2,
  rallyCenter: Object.freeze({ x: -410.5, z: Z_CENTER, r: 4.4 }),
  hostPos: Object.freeze({ x: -417.5, z: Z_CENTER - 7.8, h: 0.35 }),
  warmupPads: Object.freeze([
    Object.freeze({ x: -418.0, z: Z_CENTER + 7.2, r: 1.85, h: 0.22 }),
    Object.freeze({ x: -414.2, z: Z_CENTER + 9.2, r: 1.45, h: 0.18 }),
  ]),
});

// ---------------------------------------------------------------------------
// 多巴胺夏日综艺 × 柳州奇观调色板
// ---------------------------------------------------------------------------
export const PALETTE = Object.freeze({
  skyBlue: 0x0ea5e9,         // 晴空水蓝
  royalBlue: 0x2563eb,       // 电光冲锋蓝
  coralRed: 0xff4757,        // 烈焰珊瑚红
  bauhiniaPink: 0xff5fa2,    // 柳州紫荆粉
  sunYellow: 0xffd426,       // 阳光柠檬黄
  mintAqua: 0x00e0a8,        // 薄荷浪花青
  wulingLime: 0xccf73a,      // 五菱荧光青柠（加速/弹射/完美引导）
  pvcWhite: 0xf8fbff,        // 高光充气亮白
  porcelainBlue: 0x1e40af,   // 螺蛳粉青花瓷蓝
  porcelainCream: 0xfefce8,  // 青花瓷釉奶白
  brothOrange: 0xf97316,     // 红油螺蛳汤橙红
  chiliRed: 0xe11d48,        // 爆辣辣椒红
  steelGalv: 0xa8b8cc,       // 热镀锌钢桁架
  steelDark: 0x2b3648,       // 工业深钢
  pontoonDark: 0x162032,     // 深海 HDPE 浮箱与护舷
  hazardYellow: 0xfacc15,    // 警示黄
  hazardBlack: 0x111827,     // 警示黑
  woodWarm: 0xd09558,        // 亲水暖木
  bronzeGold: 0xf59e0b,      // 铸铜大钟与胜利金
  goldBright: 0xfde047,      // 冠军流光金
  emeraldGo: 0x10b981,       // 翡翠绿放行灯
  amberWait: 0xf59e0b,       // 琥珀灯
  fridgePearl: 0xf7f4ee,     // 冠军大冰箱珍珠白
  fridgeChampagne: 0xe3c78d, // 冠军大冰箱香槟金
  ribbonCrimson: 0xe11d48,   // 绯红大蝴蝶结
  waterCyan: 0x38bdf8,       // 瀑布/水滑梯青蓝
});

// ---------------------------------------------------------------------------
// 5 大高记忆点柳州奇观关卡元数据
// ---------------------------------------------------------------------------
export const STAGES = Object.freeze([
  Object.freeze({
    id: 1,
    index: 1,
    key: 'bauhinia_wuling',
    shortName: '紫荆飞坡',
    name: '第 1 关 · 紫荆弹射阵 & 五菱飞跃坡',
    icon: '🌺',
    minX: -402.0,
    maxX: -355.0,
    hMin: 0.0,
    hMax: 2.8,
    bgmMode: 'rush',
  }),
  Object.freeze({
    id: 2,
    index: 2,
    key: 'luosifen_boxing',
    shortName: '螺蛳魔碗',
    name: '第 2 关 · 巨型螺蛳粉旋碗 & 弹簧重拳',
    icon: '🍜',
    minX: -355.0,
    maxX: -309.0,
    hMin: 1.2,
    hMax: 2.2,
    bgmMode: 'rush',
  }),
  Object.freeze({
    id: 3,
    index: 3,
    key: 'windmill_rollers',
    shortName: '风车滚筒',
    name: '第 3 关 · 疯癫大风车 & 爆辣水炮滚筒',
    icon: '🌀',
    minX: -309.0,
    maxX: -260.0,
    hMin: 1.8,
    hMax: 2.6,
    bgmMode: 'rush',
  }),
  Object.freeze({
    id: 4,
    index: 4,
    key: 'sky_coaster',
    shortName: '冲天滑梯',
    name: '第 4 关 · 冲天弹射塔 & 高空俯冲水滑梯',
    icon: '🎢',
    minX: -260.0,
    maxX: -214.0,
    hMin: 1.6,
    hMax: 10.2,
    bgmMode: 'rush_finale',
  }),
  Object.freeze({
    id: 5,
    index: 5,
    key: 'hero_waterfall_bell',
    shortName: '英雄拍钟',
    name: '第 5 关 · 终极瀑布英雄墙 & 凌空撞巨钟',
    icon: '🔔',
    minX: -214.0,
    maxX: -187.0,
    hMin: 1.6,
    hMax: 10.8,
    bgmMode: 'rush_finale',
  }),
  Object.freeze({
    id: 6,
    index: 6,
    key: 'champion_stage',
    shortName: '搬走大冰箱',
    name: '终点 · 荣耀大冰箱主舞台',
    icon: '🧊',
    minX: -187.0,
    maxX: -168.0,
    hMin: 5.2,
    hMax: 9.2,
    bgmMode: 'rush_finale',
  }),
]);

// 奖牌门槛（统一单一赛道黄金 35~55s 节奏）
export const TRACK_MEDALS = Object.freeze({
  goldSec: 38.0,
  silverSec: 52.0,
  bronzeSec: 80.0,
});

// ---------------------------------------------------------------------------
// 2 座宽幅节庆安全存档岛（CP1 / CP2）
// ---------------------------------------------------------------------------
export const CHECKPOINTS = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'cp1',
    label: 'CP1 · 螺蛳能量水雾站',
    minX: -316.0,
    maxX: -309.0,
    centerX: -312.5,
    h: 1.8,
    halfW: 5.0,
    hasMistArch: true,
    hasBoostStrip: true,
    boostMinX: -312.0,
    boostMaxX: -309.2,
  }),
  Object.freeze({
    index: 1,
    id: 'cp2',
    label: 'CP2 · 五菱弹射起飞站',
    minX: -267.0,
    maxX: -260.0,
    centerX: -263.5,
    h: 2.0,
    halfW: 5.0,
    hasMistArch: false,
    hasBoostStrip: true,
    boostMinX: -264.0,
    boostMaxX: -260.2,
  }),
]);

// ---------------------------------------------------------------------------
// Stage 1: 紫荆连环弹射阵 + 五菱涡轮飞跃坡 (-402..-355)
// ---------------------------------------------------------------------------
export const STAGE1_PADS = Object.freeze([
  Object.freeze({ idx: 0, x: -397.8, dz: -2.4, r: 2.65, h: 0.25, boostCenter: true, color: PALETTE.bauhiniaPink }),
  Object.freeze({ idx: 1, x: -392.2, dz: 2.4, r: 2.65, h: 0.55, boostCenter: true, color: PALETTE.skyBlue }),
  Object.freeze({ idx: 2, x: -386.6, dz: -2.2, r: 2.65, h: 0.85, boostCenter: true, color: PALETTE.sunYellow }),
  Object.freeze({ idx: 3, x: -381.0, dz: 2.2, r: 2.65, h: 1.15, boostCenter: true, color: PALETTE.bauhiniaPink }),
  Object.freeze({ idx: 4, x: -375.4, dz: 0.0, r: 2.85, h: 1.40, boostCenter: true, color: PALETTE.mintAqua }),
]);

export const STAGE1_CFG = Object.freeze({
  sinkMax: 0.26,
  sinkLimitSec: 1.65,
  bounceVyBase: 9.8,
  bounceVyComboBonus: 0.65,
  bounceVyMax: 12.8,
  boostCoreRatio: 0.54,
  friction: 10.5,
  // 五菱涡轮飞跃跳台 (-370.5..-361.5, h: 1.3 -> 2.85m)，自动加速弹射跨江 8m 落入螺蛳粉大碗！
  wulingRamp: Object.freeze({
    minX: -370.5,
    maxX: -361.2,
    hStart: 1.25,
    hEnd: 2.85,
    halfW: 3.9,
    launchMinX: -363.2,
    launchVy: 11.4,
    launchVxBoost: 5.5,
    carryX: 4.8,
  }),
});

export function sampleStage1RampH(x) {
  const r = STAGE1_CFG.wulingRamp;
  const t = Math.max(0, Math.min(1, (x - r.minX) / (r.maxX - r.minX)));
  return r.hStart + (r.hEnd - r.hStart) * (t * t * 0.35 + t * 0.65);
}

// ---------------------------------------------------------------------------
// Stage 2: 巨型“螺蛳粉大碗”漩涡魔盘 + 弹簧重拳霓虹墙 (-355..-316)
// ---------------------------------------------------------------------------
export const STAGE2_CFG = Object.freeze({
  bowls: Object.freeze([
    Object.freeze({ idx: 0, x: -348.2, r: 5.6, h: 1.55, omega: 0.88 }),
    Object.freeze({ idx: 1, x: -335.4, r: 5.4, h: 1.65, omega: -0.98 }),
    Object.freeze({ idx: 2, x: -323.0, r: 5.1, h: 1.85, omega: 0.92 }),
  ]),
  // 碗内漂浮高弹配料岛（炸腐竹/酸笋小高台，踩上去可连跳加 Combo）
  toppings: Object.freeze([
    Object.freeze({ bowlIdx: 0, localR: 2.6, localAng: 0.4, r: 1.15, dh: 0.28, kind: 'fuzhu' }),
    Object.freeze({ bowlIdx: 0, localR: 2.9, localAng: 3.5, r: 1.05, dh: 0.24, kind: 'egg' }),
    Object.freeze({ bowlIdx: 1, localR: 2.5, localAng: 1.2, r: 1.15, dh: 0.28, kind: 'fuzhu' }),
    Object.freeze({ bowlIdx: 2, localR: 2.4, localAng: 2.1, r: 1.10, dh: 0.26, kind: 'egg' }),
  ]),
  // 两侧 4 根夸张漫画弹簧重拳（交替南北出拳，带红色激光瞄准预警！）
  boxingWalls: Object.freeze([
    Object.freeze({ side: -1, minX: -341.0, maxX: -329.6, zWall: Z_CENTER - 6.35, hBase: 1.2, hTop: 4.1 }),
    Object.freeze({ side: 1, minX: -341.0, maxX: -329.6, zWall: Z_CENTER + 6.35, hBase: 1.2, hTop: 4.1 }),
  ]),
  gloves: Object.freeze([
    Object.freeze({ idx: 0, x: -338.8, side: -1, phase: 0.0 }),
    Object.freeze({ idx: 1, x: -335.4, side: 1, phase: 0.85 }),
    Object.freeze({ idx: 2, x: -332.0, side: -1, phase: 1.7 }),
    Object.freeze({ idx: 3, x: -328.8, side: 1, phase: 2.55 }),
  ]),
  gloveH: 2.65,
  gloveRadius: 0.62,
  gloveRetractOffset: 0.65,
  gloveExtendDist: 4.65,
  gloveCycleSec: 3.4,
  gloveWarnSec: 0.72,
  glovePunchSec: 0.36,
  gloveKnockbackSpeed: 13.8,
  gloveKnockbackVy: 7.4,
});

// ---------------------------------------------------------------------------
// Stage 3: 巨型双摆大风车 + 湿滑彩虹滚筒 & 双塔高压水炮 (-309..-267)
// ---------------------------------------------------------------------------
export const STAGE3_CFG = Object.freeze({
  runway: Object.freeze({
    minX: -309.0,
    maxX: -285.0,
    hStart: 1.8,
    hEnd: 2.4,
    halfW: 4.8, // 9.6m 超宽派对跑道，好友并排狂奔！
    railHalfW: 4.95,
    treadmillCarryX: -2.15, // 爽快的迎浪阻力，不按 Shift 依然高速前进！
  }),
  armLen: 4.65,
  sweepers: Object.freeze([
    // 低扫腿大风车：barLocalY=0.52, r=0.26 -> 顶 0.78m < 新跳跃高度 1.56m（轻松爽跳！）
    Object.freeze({ idx: 0, x: -302.5, kind: 'low', barLocalY: 0.52, barRadius: 0.26, omega: 1.48, dir: 1, phase: 0.0 }),
    // 高扫胸大风车（挂黄色「低头滑铲 C」横幅）：下沿 1.06m > 滑铲身高 0.78m（丝滑穿底！）
    Object.freeze({ idx: 1, x: -295.0, kind: 'high', barLocalY: 1.32, barRadius: 0.26, omega: 1.38, dir: -1, phase: 1.2 }),
    // 低扫腿大风车
    Object.freeze({ idx: 2, x: -288.2, kind: 'low', barLocalY: 0.52, barRadius: 0.26, omega: 1.62, dir: 1, phase: 2.3 }),
  ]),
  boostStrips: Object.freeze([
    Object.freeze({ idx: 0, minX: -306.5, maxX: -299.5, dz: 3.1, halfW: 0.85, phaseOffset: 0.0 }),
    Object.freeze({ idx: 1, minX: -298.5, maxX: -291.5, dz: -3.1, halfW: 0.85, phaseOffset: 1.5 }),
    Object.freeze({ idx: 2, minX: -291.0, maxX: -285.5, dz: 3.1, halfW: 0.85, phaseOffset: 3.0 }),
  ]),
  boostCycleSec: 4.5,
  boostActiveSec: 2.8,
  // 3 根超宽爆辣糖果滚筒 (-284..-268)
  rollers: Object.freeze([
    Object.freeze({ idx: 0, x: -281.4, r: 1.75, halfLenZ: 4.2, hTop: 2.4, dir: 1, speed: 3.1 }),
    Object.freeze({ idx: 1, x: -275.8, r: 1.75, halfLenZ: 4.2, hTop: 2.3, dir: -1, speed: 3.4 }),
    Object.freeze({ idx: 2, x: -270.2, r: 1.75, halfLenZ: 4.2, hTop: 2.15, dir: 1, speed: 3.2 }),
  ]),
  rollerWetFriction: 4.2,
  rollerCenterGripHalfZ: 1.15, // 中央高亮防滑抓地环，高速稳健路线！
  // 两侧高塔高压水炮（交替横扫滚筒区）
  cannons: Object.freeze([
    Object.freeze({ idx: 0, x: -278.6, z: Z_CENTER - 7.8, side: -1, nozzleH: 3.6, phaseOffset: 0.0 }),
    Object.freeze({ idx: 1, x: -273.0, z: Z_CENTER + 7.8, side: 1, nozzleH: 3.6, phaseOffset: 2.1 }),
  ]),
  cannonCycleSec: 4.2,
  cannonWarnSec: 0.85,
  cannonFireSec: 1.45,
  cannonPushZ: 10.5,
  cannonHitHalfX: 1.95,
});

export function sampleStage3RunwayH(x) {
  const r = STAGE3_CFG.runway;
  const t = Math.max(0, Math.min(1, (x - r.minX) / (r.maxX - r.minX)));
  return r.hStart + (r.hEnd - r.hStart) * t;
}

// ---------------------------------------------------------------------------
// Stage 4: 冲天巨炮弹跳塔 → 9.2m 高空辣椒沙包阵 → 20m 水上过山车俯冲大滑梯 (-260..-214)
// ---------------------------------------------------------------------------
export const STAGE4_CFG = Object.freeze({
  // 巨型八角超级弹簧弹射座
  trampoline: Object.freeze({
    x: -255.2,
    r: 3.35,
    h: 2.0,
    bounceMode: 'auto',
    bounceVy: 17.6, // g=21.5 -> 腾空 +7.2m，峰值 h=+9.2m+，一口气飞上 +8.6m 超级高空栈道！
    forwardBoostX: 6.4,
  }),
  // 高空全景天桥栈道 (+8.6m，俯瞰百里柳江与风情港喷泉！)
  skywalk: Object.freeze({
    minX: -249.5,
    maxX: -232.0,
    h: 8.6,
    halfW: 3.8,
  }),
  // 3 枚巨型爆辣漫画充气大沙包（从 +13.6m 巨型钢桁架横梁垂吊）
  pendulumBags: Object.freeze([
    Object.freeze({ idx: 0, x: -245.2, pivotH: 13.6, ropeLen: 3.55, bagRadius: 0.88, ampZ: 3.25, freq: 1.65, phase: 0.0 }),
    Object.freeze({ idx: 1, x: -240.5, pivotH: 13.6, ropeLen: 3.55, bagRadius: 0.88, ampZ: 3.25, freq: 1.78, phase: Math.PI * 0.72 }),
    Object.freeze({ idx: 2, x: -235.8, pivotH: 13.6, ropeLen: 3.55, bagRadius: 0.88, ampZ: 3.25, freq: 1.70, phase: Math.PI * 1.45 }),
  ]),
  // 20m 巨型水上过山车俯冲滑梯 (+8.6m -> +1.6m，一路狂飙进终极英雄墙！)
  hydroSlide: Object.freeze({
    minX: -232.0,
    maxX: -214.0,
    hStart: 8.6,
    hEnd: 1.6,
    halfW: 3.4,
    slopeSlideX: 9.8,
    carryX: 4.5,
  }),
});

export function sampleStage4SlideH(x) {
  const s = STAGE4_CFG.hydroSlide;
  const t = Math.max(0, Math.min(1, (x - s.minX) / (s.maxX - s.minX)));
  // S 型平滑过山车滑道曲线（入口陡降加速，出口平滑抬头衔接英雄坡助跑道）
  const smooth = t * t * (3 - 2 * t);
  return s.hStart + (s.hEnd - s.hStart) * smooth;
}

// ---------------------------------------------------------------------------
// Stage 5 (终极高潮): 弧形瀑布英雄墙 + 22m 黄金巨塔大钟 (-214..-187)
// ---------------------------------------------------------------------------
export const STAGE5_CFG = Object.freeze({
  // 涡轮助跑道 (-214..-205.5)
  approachDeck: Object.freeze({
    minX: -214.0,
    maxX: -205.5,
    h: 1.6,
    halfW: 4.4,
    boostMinX: -212.5,
    boostMaxX: -205.8,
    carryX: 4.2,
  }),
  // 终极弧形瀑布英雄墙（Warped Wall：+1.6m 一路陡峭弧面直冲 +9.2m 顶峰！）
  ramp: Object.freeze({
    minX: -205.5,
    maxX: -191.5,
    hStart: 1.6,
    hEnd: 9.2,
    halfW: 4.3, // 8.6m 超宽英雄壁，多好友同时拼死攀顶！
    gripStripHalfW: 1.15, // 中央黄金防滑助攀条
    floodPeriodSec: 6.0,
    floodDurationSec: 2.1,
    floodSlideX: -5.4,
    drySlideX: -1.1,
    wetFriction: 4.6,
    gripFriction: 9.6,
    // 两侧阶梯安全防滑辅助边带（让任何水平玩家都能找到节奏爬上去）
    sideStepWidth: 0.95,
  }),
  // 坡顶 2.2m 凌空飞跃断崖正上方的巨型铸铜大钟（22m 黄金胜利塔悬吊）
  bell: Object.freeze({
    x: -189.2,
    z: Z_CENTER,
    h: 10.6, // 世界 y = +6.25m（江面上方 11.25m！）
    y: DECK_Y + 10.6,
    strikeRadius: 2.35, // 宽大巨钟 + 飞扑判定，凌空一拍手感超爽！
    gantryTopH: 15.8, // 塔顶直冲水面以上 16.5m（含顶冠灯光塔直逼 22m！）
  }),
});

export function sampleStage5RampH(x) {
  const r = STAGE5_CFG.ramp;
  const t = Math.max(0, Math.min(1, (x - r.minX) / (r.maxX - r.minX)));
  // 经典 Warped Wall 指数上翘曲线：前缓后陡，极具仰望压迫感！
  const curve = Math.pow(t, 1.48);
  return r.hStart + (r.hEnd - r.hStart) * curve;
}

// ---------------------------------------------------------------------------
// 终点荣耀双层主舞台 & 巨无霸冠军大冰箱 (-187.0..-168.0)
//   - 上层拍钟落地平台 (-187.0..-182.8, h=+8.8m) → 红毯荣耀滑道/大台阶 →
//   - 下层广播级大冰箱冠军广场 (-182.8..-168.0, h=+5.2m, y=+0.85m)
//   - 冠军大冰箱精确落位 (-175.0, 615.0)，底座 y=0.85..5.15m 完美覆盖 verify-collision.mjs 探针 y=1.27！
// ---------------------------------------------------------------------------
export const FINISH_PODIUM = Object.freeze({
  bellLandingMinX: -187.4,
  bellLandingMaxX: -183.2,
  bellLandingH: 8.6,
  // 胜利红毯滑梯/阶梯连接上层拍钟台(+8.6m)与下层冠军大冰箱主舞台(+5.2m)
  victoryDropMinX: -183.2,
  victoryDropMaxX: -180.4,
  // 主舞台（兼容旧坐标）
  minX: -180.4,
  maxX: -168.0,
  minZ: 601.0,
  maxZ: 629.0,
  h: 5.2,
  y: DECK_Y + 5.2, // +0.85m
  podiumStepsPos: Object.freeze({ x: -178.4, z: Z_CENTER }),
  fridge: Object.freeze({
    x: -175.0,
    z: Z_CENTER,
    plinthRadius: 1.45,
    plinthH: 0.42,           // y: 0.85 -> 1.27m
    bodyW: 1.85,             // 宏大双开门豪礼冰箱！
    bodyH: 3.45,             // y: 1.27 -> 4.72m
    bodyD: 1.28,
    colliderRadius: 1.05,
    colliderYMin: DECK_Y + 5.2,          // 0.85
    colliderYMax: DECK_Y + 5.2 + 0.42 + 3.45, // 4.72
    probeY: DECK_Y + 5.2 + 0.42,         // 1.27（严格对齐 verify-collision.mjs）
  }),
  // 南侧螺旋回程水上大滑梯（自由玩耍 & 赛后直接滑回水面！）
  returnSlide: Object.freeze({
    entryX: -173.5,
    entryZ: 629.0,
    entryH: 5.2,
    centerX: -175.5,
    centerZ: 634.5,
    radius: 5.5,
    exitX: -179.0,
    exitZ: 639.0,
    exitH: 0.15,
  }),
});

export function sampleVictoryDropH(x) {
  const fp = FINISH_PODIUM;
  const t = Math.max(0, Math.min(1, (x - fp.victoryDropMinX) / (fp.victoryDropMaxX - fp.victoryDropMinX)));
  return fp.bellLandingH + (fp.h - fp.bellLandingH) * t;
}

// ---------------------------------------------------------------------------
// 4 对大型 5 阶环抱式观众看台 + 2 颗高空巨型彩绘热气球
// ---------------------------------------------------------------------------
export const GRANDSTAND_ANCHORS = Object.freeze([
  // 北侧起点看台东移至 x∈[-415.5, -399.5]，彻底让开风情港木栈桥通道 x∈[-424.9, -419.1]（净留 2.85m 宽水距）
  Object.freeze({ id: 'start', x: -414.0, width: 22.0, northX: -407.5, northWidth: 16.0, hBase: 0.0 }),
  Object.freeze({ id: 'cp1', x: -312.5, width: 19.0, hBase: 0.0 }),
  Object.freeze({ id: 'cp2', x: -263.5, width: 19.0, hBase: 0.0 }),
  Object.freeze({ id: 'finish', x: -176.0, width: 22.0, hBase: 0.0 }),
]);

export const BALLOON_ANCHORS = Object.freeze([
  Object.freeze({ x: -412.0, y: DECK_Y + 23.5, z: 591.5, primary: PALETTE.bauhiniaPink, stripe: PALETTE.sunYellow }),
  Object.freeze({ x: -174.0, y: DECK_Y + 26.0, z: 638.5, primary: PALETTE.skyBlue, stripe: PALETTE.wulingLime }),
]);

// ---------------------------------------------------------------------------
// 专属水上冲关“街机流体手感”配置（仅进入赛场激活，绝不污染大世界步行）
// ---------------------------------------------------------------------------
export const COURSE_PHYSICS_PROFILE = Object.freeze({
  jogSpeed: 8.6,          // 默认即疾跑爽快速度，无需死扣 Shift！
  sprintSpeed: 9.8,       // Shift 冲刺极限爆发
  jumpV: 8.2,             // 1.56m 高跳，0.76s 丝滑滞空
  gravity: 21.5,
  airAccel: 8.8,          // 强空中微调，跳起来想落哪就落哪！
  coyoteTime: 0.17,
  jumpBufferTime: 0.17,
  airDiveBurst: 4.8,
  airDiveSpeedCap: 12.2,
  airDiveMinVy: 3.1,
  noForcedHang: true,     // 冲关期间禁止强制贴墙停顿
});

// ---------------------------------------------------------------------------
// CityLightField 12 处高亮夜景舞台锚点（全部 kind: 'lamp'）
// ---------------------------------------------------------------------------
export const ARENA_LIGHT_ANCHORS = Object.freeze([
  Object.freeze({ x: -422.0, y: DECK_Y + 4.5, z: 560.0, radius: 26, color: 0xffd28a, kind: 'lamp' }),
  Object.freeze({ x: -412.0, y: DECK_Y + 9.5, z: Z_CENTER, radius: 44, color: 0xffe4a0, kind: 'lamp' }),
  Object.freeze({ x: -386.0, y: DECK_Y + 6.5, z: Z_CENTER, radius: 36, color: 0xff7eb6, kind: 'lamp' }),
  Object.freeze({ x: -364.0, y: DECK_Y + 7.2, z: Z_CENTER, radius: 34, color: 0xccf73a, kind: 'lamp' }),
  Object.freeze({ x: -342.0, y: DECK_Y + 7.5, z: Z_CENTER, radius: 38, color: 0xff9a44, kind: 'lamp' }),
  Object.freeze({ x: -324.0, y: DECK_Y + 7.0, z: Z_CENTER, radius: 36, color: 0xff5a6e, kind: 'lamp' }),
  Object.freeze({ x: -312.5, y: DECK_Y + 7.2, z: Z_CENTER, radius: 34, color: 0x38f2c2, kind: 'lamp' }),
  Object.freeze({ x: -295.0, y: DECK_Y + 7.5, z: Z_CENTER, radius: 38, color: 0x60a5fa, kind: 'lamp' }),
  Object.freeze({ x: -274.0, y: DECK_Y + 7.5, z: Z_CENTER, radius: 36, color: 0xfde047, kind: 'lamp' }),
  Object.freeze({ x: -242.0, y: DECK_Y + 13.5, z: Z_CENTER, radius: 42, color: 0x38bdf8, kind: 'lamp' }),
  Object.freeze({ x: -198.0, y: DECK_Y + 12.5, z: Z_CENTER, radius: 44, color: 0x7dd3fc, kind: 'lamp' }),
  Object.freeze({ x: -176.0, y: DECK_Y + 13.0, z: Z_CENTER, radius: 52, color: 0xffd77a, kind: 'lamp' }),
]);

// ---------------------------------------------------------------------------
// 奖励与持久化
// ---------------------------------------------------------------------------
export const REWARDS = Object.freeze({
  consolationMinStage: 2,
  consolationCoins: 45,
  bronzeCoins: 75,
  silverCoins: 115,
  goldCoins: 175,
  recordBonusCoins: 280,
  firstDailyBonus: 160,
  partyRespawnPenaltySec: 1.5,
  bellTrophyClears: 3,
});

export const STORAGE_KEYS = Object.freeze({
  best: 'lz_river_rush_best_v3',
  ghost: 'lz_river_rush_ghost_v3',
  stats: 'lz_river_rush_stats_v3',
});
