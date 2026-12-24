import { ARCADE } from './arcade/ArcadePlan.js';
/**
 * 网上柳州（LIUZHOU ONLINE）· 全周期消费生态单一真源目录（EconomyCatalog）
 *
 * 严格纯 JS 零 DOM / 零 Three.js 依赖：
 * - 浏览器端（PlayerProgressStore / 各 Phase 系统与 UI）与 Node.js 服务端（SqliteStore / MultiplayerServer / AdminService）
 *   共享同一份价格、配额、坐标、8 档身价 2.0 核算公式与段位表，彻底保证前后端 1:1 对齐。
 * - 全文件 0 系统 Emoji。
 */

// =========================================================================
// 1. 总身价 2.0 · 8 档市民头衔 & 基础载具 / 非消耗品价格表
// =========================================================================

// 新居民默认档案与通行证预览共用。只在建档时赋值，领取证件不会二次发放。
export const STARTING_COINS = 600;

export const NET_WORTH_TIERS_V2 = Object.freeze([
  Object.freeze({ tier: 1, min: 0, title: '柳州新市民', badge: 'T1', color: '#64748b' }),
  Object.freeze({ tier: 2, min: 5000, title: '街头主理人', badge: 'T2', color: '#0ea5e9' }),
  Object.freeze({ tier: 3, min: 18000, title: '龙城潮玩客', badge: 'T3', color: '#00b894' }),
  Object.freeze({ tier: 4, min: 45000, title: '柳江合伙人', badge: 'T4', color: '#84cc16' }),
  Object.freeze({ tier: 5, min: 100000, title: '百里柳江大亨', badge: 'T5', color: '#f59e0b' }),
  Object.freeze({ tier: 6, min: 250000, title: '龙城置业领袖', badge: 'T6', color: '#f97316' }),
  Object.freeze({ tier: 7, min: 500000, title: '紫荆商业巨擘', badge: 'T7', color: '#ec4899' }),
  Object.freeze({ tier: 8, min: 1000000, title: '龙城首席传奇', badge: 'MAX', color: '#14181f' }),
]);

export const VEHICLE_BASE_PRICES = Object.freeze({
  ninebot: 0,
  supercub: 1200,
  vespa: 1800,
  nightvan: 2400,
  flowertruck: 3000,
  e100: 3800,
  miniev: 4500,
  yepcamp: 6200,
  citymoto: 6800,
  cb400: 7800,
  fatboy: 10800,
  silvershuttle: 15800,
  ae86: 18800,
  rx7: 22800,
  r34: 26800,
  ninjah2: 29800,
  kaneda: 36800,
  nvision74: 46800,
  countach: 68000,
});

export const NINEBOT_MOD_PRICES = Object.freeze({
  'paint:cloud_white': 0,
  'paint:matte_black': 120,
  'paint:bauhinia_pink': 160,
  'paint:liuzhou_red': 160,
  'paint:cyber_jade': 180,
  'underglow:none': 0,
  'underglow:lime': 180,
  'underglow:cyan': 180,
  'underglow:pink': 200,
  'part:windscreen': 140,
  'part:spoiler': 180,
  'part:speedUnlock': 380,
});

export const LIMITED_DECOR_CATALOG = Object.freeze([
  Object.freeze({
    id: 'decor_firework_globe',
    name: '千人庆典烟花水晶球',
    price: 1000,
    exclusiveTag: '千人限定',
    desc: '收录开服破千之夜百里柳江金色烟花的微缩流光水晶球，陈列于 1802 窗台。',
  }),
  Object.freeze({
    id: 'decor_wenhui_lamp',
    name: '文惠双红拱流光台灯',
    price: 1888,
    exclusiveTag: '城市典藏',
    desc: '按 1:200 复刻文惠桥双红钢拱与熔金江波的桌面艺术氛围灯。',
  }),
  Object.freeze({
    id: 'decor_countach_gold_statue',
    name: '鎏金剪刀门超跑雕塑',
    price: 2888,
    exclusiveTag: '车迷限定',
    desc: '整块黄铜拉丝工艺打造的 Countach 楔形雕塑，车库收藏家的桌面勋章。',
  }),
  Object.freeze({
    id: 'decor_longcheng_dragon',
    name: '龙城阁飞檐铜雕摆件',
    price: 3888,
    exclusiveTag: '季度限定',
    desc: '窑埠古镇龙城阁微缩铜雕，附刻专属柳州居民编号铭牌。',
  }),
  Object.freeze({
    id: 'decor_bauhinia_crystal',
    name: '四月洋紫荆永恒晶簇',
    price: 5888,
    exclusiveTag: '臻藏绝版',
    desc: '以透明矿晶封存五瓣盛放洋紫荆的高定纪念艺术品，大幅提升室内身价估值。',
  }),
]);

export const NON_CONSUMABLE_SHOP_PRICES = Object.freeze({
  boombox: 85,
  river_camp: 110,
  decor_wuling_model: 120,
  decor_bauhinia_vase: 90,
  decor_vinyl_player: 180,
  decor_firework_globe: 1000,
  decor_wenhui_lamp: 1888,
  decor_countach_gold_statue: 2888,
  decor_longcheng_dragon: 3888,
  decor_bauhinia_crystal: 5888,
});

export const NON_CONSUMABLE_PREFIXES = Object.freeze([
  'decor_',
  'trophy_',
  'ornament_',
  'furniture_',
  'figure_',
  'plush_',
  'model_',
]);

// =========================================================================
// 2. Phase 1 · 全城排面持续消耗（高空烟花 / 16 屏霸屏 / 红包雨 / 星海加场）
// =========================================================================

export const FIREWORK_TOTEMS = Object.freeze([
  Object.freeze({ id: 'luosifen_bowl', name: '冒热气螺蛳粉碗', shortLabel: '螺蛳粉碗', color: '#ffe48f', accentColor: '#ff3660' }),
  Object.freeze({ id: 'bauhinia', name: '五瓣洋紫荆', shortLabel: '洋紫荆', color: '#ff3698', accentColor: '#00f59b' }),
  Object.freeze({ id: 'double_heart', name: '浪漫双爱心', shortLabel: '双爱心', color: '#ff4d8d', accentColor: '#ffe48f' }),
  Object.freeze({ id: 'star_ring', name: '璀璨星环', shortLabel: '星环', color: '#ccf73a', accentColor: '#22e8ff' }),
]);

export const FIREWORK_ANCHORS = Object.freeze([
  Object.freeze({ id: 'fengqing_river', name: '风情港江心主阵地', x: -420, y: -4.4, z: 650 }),
  Object.freeze({ id: 'wenhui_bay', name: '文惠桥柳江湾阵地', x: -90, y: -4.4, z: 640 }),
  Object.freeze({ id: 'yaobu_bend', name: '窑埠江湾远景阵地', x: 760, y: -4.4, z: 150 }),
]);

export const FIREWORK_PACKAGES = Object.freeze([
  Object.freeze({
    id: 'fw_totem',
    name: '柳州图腾礼花弹',
    shortLabel: '图腾礼花',
    price: 388,
    kind: 'totem',
    durationSec: 12,
    personalCooldownSec: 30,
    globalCooldownSec: 0,
    requiresText: false,
    supportsTotem: true,
    waterfall: false,
    redPacketCount: 0,
    desc: '在风情港/文惠桥高空绽放 1 枚定制矢量图腾（螺蛳粉碗 / 洋紫荆 / 双爱心 / 星环）。',
  }),
  Object.freeze({
    id: 'fw_sky_text',
    name: '高空定制文字烟花',
    shortLabel: '高空字阵',
    price: 888,
    kind: 'sky_text',
    durationSec: 16,
    personalCooldownSec: 20,
    globalCooldownSec: 20,
    requiresText: true,
    minTextLen: 2,
    maxTextLen: 8,
    supportsTotem: true,
    waterfall: false,
    redPacketCount: 0,
    desc: '输入 2~8 字合规文字，在 142m 柳江高空以 3D 丝带点阵云绽放并附全服署名胶囊。',
  }),
  Object.freeze({
    id: 'fw_single_show',
    name: '单阵地 45s 定制烟花秀',
    shortLabel: '45s 烟花秀',
    price: 2288,
    kind: 'single_show',
    durationSec: 45,
    personalCooldownSec: 60,
    globalCooldownSec: 300,
    requiresText: true,
    minTextLen: 2,
    maxTextLen: 8,
    supportsTotem: true,
    supportsAnchor: true,
    waterfall: false,
    redPacketCount: 0,
    desc: '选定 1 处江心阵地连放 45 秒大师礼花组合 + 1 句高空定制文字 + 全服顶部播报。',
  }),
  Object.freeze({
    id: 'fw_wenhui_gala',
    name: '文惠桥熔金瀑布 + 三阵地庆典 + 红包雨',
    shortLabel: '文惠瀑布庆典',
    price: 6888,
    kind: 'wenhui_gala',
    durationSec: 60,
    personalCooldownSec: 120,
    globalCooldownSec: 900,
    requiresText: true,
    minTextLen: 2,
    maxTextLen: 8,
    supportsTotem: true,
    waterfall: true,
    redPacketCount: 20,
    redPacketMin: 30,
    redPacketMax: 120,
    desc: '60 秒三阵地联动大秀 + 文惠桥 450m 连续熔金瀑布倾泻入江 + 风情港/东门江边掉落 20 枚烟花红包。',
  }),
]);

export const ALL_CITY_AD_SLOT_IDS = Object.freeze([
  'mixc_west_led',
  'mixc_ne_led',
  'mixc_east_posters',
  'bus_shelter_global',
  'monorail_station_0',
  'monorail_station_1',
  'monorail_station_2',
  'monorail_station_3',
  'monorail_station_4',
  'monorail_station_5',
  'monorail_station_6',
  'monorail_station_7',
  'river_rush_led',
  'bubugao_south_led',
  'bubugao_east_led',
  'wuxing_main_led',
]);

export const CITY_SCREEN_PACKAGES = Object.freeze([
  Object.freeze({
    id: 'screen_wuxing',
    name: '五星街头快闪屏',
    shortLabel: '五星快闪',
    price: 680,
    durationMin: 10,
    slots: Object.freeze(['wuxing_main_led']),
    selectableSlots: null,
    marquee: false,
    desc: '包下五星步行街中心 LED 屏 10 分钟，自动生成 Neo-Pop 市民宣言海报。',
  }),
  Object.freeze({
    id: 'screen_cbd_giant',
    name: '商圈巨幕霸屏',
    shortLabel: '商圈巨幕',
    price: 1680,
    durationMin: 15,
    slots: null,
    selectableSlots: Object.freeze([
      Object.freeze({ id: 'bubugao_south_led', name: '步步高广场南侧大屏' }),
      Object.freeze({ id: 'bubugao_east_led', name: '步步高广场东侧大屏' }),
      Object.freeze({ id: 'mixc_west_led', name: '万象城西侧主 LED' }),
    ]),
    marquee: false,
    desc: '任选步步高广场南/东巨屏或万象城西侧主 LED，霸屏 15 分钟。',
  }),
  Object.freeze({
    id: 'screen_transit_net',
    name: '云轨全线 + 候车亭联播',
    shortLabel: '云轨全线联播',
    price: 2888,
    durationMin: 20,
    slots: Object.freeze([
      'monorail_station_0',
      'monorail_station_1',
      'monorail_station_2',
      'monorail_station_3',
      'monorail_station_4',
      'monorail_station_5',
      'monorail_station_6',
      'monorail_station_7',
      'bus_shelter_global',
    ]),
    selectableSlots: null,
    marquee: false,
    desc: '覆盖 8 座龙城云轨站台大屏与全城公交候车亭灯箱联播 20 分钟。',
  }),
  Object.freeze({
    id: 'screen_city_all',
    name: '全城 16 屏全包 + 全服跑马灯贺电',
    shortLabel: '全城 16 屏全包',
    price: 6888,
    durationMin: 20,
    slots: ALL_CITY_AD_SLOT_IDS,
    selectableSlots: null,
    marquee: true,
    desc: '同步点亮全城全部 16 块空闲 3D LED 大屏 20 分钟，并触发全服顶部贺电跑马灯。',
  }),
]);

export const CITY_SCREEN_THEMES = Object.freeze([
  Object.freeze({ id: 'lime_pop', name: '电光青柠潮玩', accentColor: '#ccf73a', bgColor: '#14181f', textColor: '#14181f' }),
  Object.freeze({ id: 'bauhinia_rose', name: '洋紫荆告白粉', accentColor: '#ff4d94', bgColor: '#fff0f6', textColor: '#14181f' }),
  Object.freeze({ id: 'liujiang_jade', name: '百里柳江翡翠', accentColor: '#00b894', bgColor: '#e6faf4', textColor: '#14181f' }),
  Object.freeze({ id: 'golden_gala', name: '龙城盛典鎏金', accentColor: '#f59e0b', bgColor: '#fff8e6', textColor: '#14181f' }),
  Object.freeze({ id: 'coral_street', name: '五星街头赤焰', accentColor: '#ff4d5a', bgColor: '#fff1f2', textColor: '#14181f' }),
]);

export const RED_PACKET_TIERS = Object.freeze([
  Object.freeze({
    id: 'rp_luosifen',
    name: '请全街嗦粉红包',
    shortLabel: '请嗦粉',
    price: 300,
    packetCount: 8,
    minPerPacket: 15,
    maxPerPacket: 75,
    buffSec: 180,
    buffLabel: '嗦粉好运 · 收益 +15%',
    desc: '在当前位置抛撒 8 枚拼手气红包，全街市民可抢随机柳币并获 3 分钟幸运 Buff。',
  }),
  Object.freeze({
    id: 'rp_tea',
    name: '请全街喝糖水 / 油茶',
    shortLabel: '请喝糖水',
    price: 1000,
    packetCount: 15,
    minPerPacket: 30,
    maxPerPacket: 150,
    buffSec: 180,
    buffLabel: '糖水好运 · 收益 +20%',
    desc: '派发 15 枚高额拼手气红包，1:1 计入「龙城豪气榜」并全城广播。',
  }),
  Object.freeze({
    id: 'rp_feast',
    name: '龙城豪门满街红包雨',
    shortLabel: '满街红包雨',
    price: 3000,
    packetCount: 25,
    minPerPacket: 60,
    maxPerPacket: 280,
    buffSec: 240,
    buffLabel: '龙城鸿运 · 收益 +25%',
    desc: '空降 25 枚重磅红包雨，自带全服贺电与 4 分钟全员幸运光环。',
  }),
]);

export const OTHERWORLD_SUMMON_PACKAGE = Object.freeze({
  id: 'otherworld_summon',
  name: '星海观测令 · 午夜里世界加场',
  shortLabel: '星海观测令',
  price: 3888,
  durationSec: 300,
  globalCooldownSec: 1800,
  desc: '在非整点唤醒 5 分钟星海巨鲸 + 极光苍穹 + 600 盏孔明灯奇观，全服署名公告（全服 30 分钟冷却）。',
});

// =========================================================================
// 3. Phase 2 · 全 18 车载具潮改 + 桂B靓号周拍 + 摆摊车 Lv.1~5 升级
// =========================================================================

export const VEHICLE_MOD_PAINTS = Object.freeze([
  Object.freeze({ id: 'stock', name: '原厂经典漆', shortLabel: '原厂', price: 0, hex: '#f4f6f9', finish: 'gloss', roughness: 0.35, metalness: 0.15 }),
  Object.freeze({ id: 'matte_obsidian', name: '哑光曜石黑', shortLabel: '曜石黑', price: 600, hex: '#1b1f28', finish: 'matte', roughness: 0.78, metalness: 0.12 }),
  Object.freeze({ id: 'pearl_bauhinia', name: '珠光洋紫荆粉', shortLabel: '洋紫荆粉', price: 1200, hex: '#f472b6', finish: 'pearl', roughness: 0.24, metalness: 0.32 }),
  Object.freeze({ id: 'liujiang_emerald', name: '柳江翡翠金属', shortLabel: '柳江翡翠', price: 1600, hex: '#00b894', finish: 'metallic', roughness: 0.22, metalness: 0.62 }),
  Object.freeze({ id: 'cyber_lime', name: '龙城电光青柠', shortLabel: '电光青柠', price: 1800, hex: '#ccf73a', finish: 'metallic', roughness: 0.24, metalness: 0.45 }),
  Object.freeze({ id: 'gubu_crimson', name: '赤焰红宝石', shortLabel: '赤焰红', price: 2400, hex: '#e11d48', finish: 'pearl', roughness: 0.20, metalness: 0.42 }),
  Object.freeze({ id: 'liquid_chrome', name: '电镀流银镜面', shortLabel: '电镀流银', price: 4200, hex: '#dce6f2', finish: 'chrome', roughness: 0.08, metalness: 0.92 }),
  Object.freeze({ id: 'champagne_gold', name: '流金香槟电镀', shortLabel: '香槟金', price: 5200, hex: '#f5c451', finish: 'chrome', roughness: 0.10, metalness: 0.90 }),
  Object.freeze({ id: 'chameleon_laser', name: '变色龙激光幻彩', shortLabel: '激光幻彩', price: 6800, hex: '#38bdf8', accentHex: '#f472b6', finish: 'chameleon', roughness: 0.14, metalness: 0.82 }),
]);

export const VEHICLE_MOD_DECALS = Object.freeze([
  Object.freeze({ id: 'none', name: '素车无拉花', shortLabel: '无拉花', price: 0, text: '', accent: '#14181f' }),
  Object.freeze({ id: 'fujiwara_luosifen', name: '藤原螺蛳粉店（自家用）', shortLabel: '藤原螺蛳粉', price: 1200, text: '藤原螺蛳粉店', accent: '#14181f' }),
  Object.freeze({ id: 'neon_lime_stripe', name: '荧光青柠赛道拉线', shortLabel: '青柠拉线', price: 1600, text: 'LIUZHOU GT', accent: '#ccf73a' }),
  Object.freeze({ id: 'industrial_gear', name: '柳州工业齿轮赛道涂装', shortLabel: '工业齿轮', price: 2400, text: 'MADE IN LZ', accent: '#f59e0b' }),
  Object.freeze({ id: 'bauhinia_petals', name: '四月洋紫荆花雨痛车', shortLabel: '紫荆花雨', price: 3600, text: '洋紫荆限定', accent: '#f472b6' }),
  Object.freeze({ id: 'longcheng_dragon', name: '百里柳江鎏金龙纹', shortLabel: '鎏金龙纹', price: 4800, text: '龙城传奇', accent: '#fbbf24' }),
]);

export const VEHICLE_MOD_UNDERGLOW = Object.freeze([
  Object.freeze({ id: 'none', name: '关闭底盘灯', shortLabel: '关闭', price: 0, hex: '#000000', animated: false }),
  Object.freeze({ id: 'lime', name: '荧光青柠氛围灯', shortLabel: '荧光青柠', price: 800, hex: '#ccf73a', animated: false }),
  Object.freeze({ id: 'ice_cyan', name: '柳江冰蓝氛围灯', shortLabel: '柳江冰蓝', price: 900, hex: '#22d3ee', animated: false }),
  Object.freeze({ id: 'bauhinia_pink', name: '洋紫荆粉氛围灯', shortLabel: '洋紫荆粉', price: 1100, hex: '#f472b6', animated: false }),
  Object.freeze({ id: 'amber_gold', name: '文惠流金氛围灯', shortLabel: '文惠流金', price: 1500, hex: '#f59e0b', animated: false }),
  Object.freeze({ id: 'breath_neon', name: '呼吸渐变霓虹底盘灯', shortLabel: '呼吸渐变', price: 2800, hex: '#ccf73a', secondaryHex: '#f472b6', animated: true }),
]);

export const VEHICLE_MOD_SMOKE = Object.freeze([
  Object.freeze({ id: 'stock', name: '原厂白胎烟', shortLabel: '原厂白烟', price: 0, hex: '#e5e7eb', sparkle: false }),
  Object.freeze({ id: 'bauhinia_pink', name: '樱粉紫荆胎烟', shortLabel: '樱粉烟', price: 1000, hex: '#f472b6', sparkle: false }),
  Object.freeze({ id: 'electric_lime', name: '电光青柠胎烟', shortLabel: '青柠烟', price: 1500, hex: '#ccf73a', sparkle: false }),
  Object.freeze({ id: 'ice_cyan', name: '柳江冰蓝胎烟', shortLabel: '冰蓝烟', price: 2200, hex: '#22d3ee', sparkle: false }),
  Object.freeze({ id: 'golden_stardust', name: '金粉星尘限定胎烟', shortLabel: '金粉星尘', price: 3800, hex: '#fbbf24', sparkle: true }),
]);

export const VEHICLE_MOD_HORNS = Object.freeze([
  Object.freeze({ id: 'stock', name: '原厂喇叭', shortLabel: '原厂', price: 0 }),
  Object.freeze({ id: 'retro_dual', name: '复古双音气笛', shortLabel: '双音气笛', price: 500 }),
  Object.freeze({ id: 'cyber_synth', name: '赛博电音脉冲', shortLabel: '赛博电音', price: 980 }),
  Object.freeze({ id: 'v12_backfire', name: 'V12 爆震回火声浪', shortLabel: 'V12 声浪', price: 1680 }),
  Object.freeze({ id: 'liuzhou_melody', name: '龙城山歌彩蛋短旋律', shortLabel: '龙城短旋律', price: 2200 }),
]);

export const VEHICLE_MOD_PERF = Object.freeze([
  Object.freeze({ id: 'stock', name: '原厂标定', shortLabel: '原厂', price: 0, maxSpeedMult: 1.0, boostMult: 1.0, accelMult: 1.0, gripMult: 1.0, hasSpoiler: false }),
  Object.freeze({ id: 'ecu_stage1', name: '一阶 ECU 街跑调校', shortLabel: '一阶 ECU', price: 1500, maxSpeedMult: 1.04, boostMult: 1.05, accelMult: 1.06, gripMult: 1.03, hasSpoiler: false }),
  Object.freeze({ id: 'wide_grip', name: '宽体半热熔抓地胎', shortLabel: '宽体抓地', price: 3200, maxSpeedMult: 1.05, boostMult: 1.06, accelMult: 1.08, gripMult: 1.12, hasSpoiler: false }),
  Object.freeze({ id: 'aero_caliper', name: '碳纤尾翼 + 竞技卡钳', shortLabel: '尾翼卡钳', price: 5800, maxSpeedMult: 1.08, boostMult: 1.09, accelMult: 1.11, gripMult: 1.14, hasSpoiler: true }),
  Object.freeze({ id: 'ecu_stage2_pro', name: '二阶赛道满血套件', shortLabel: '二阶满血', price: 8800, maxSpeedMult: 1.12, boostMult: 1.13, accelMult: 1.16, gripMult: 1.16, hasSpoiler: true }),
]);

export const LICENSE_PLATE_PLANS = Object.freeze({
  standard: Object.freeze({
    id: 'standard',
    name: '桂B 自选蓝牌',
    price: 600,
    style: 'blue',
    desc: '自选 5 位数字/字母组合（桂B·XXXXX），合规校验后挂于名下爱车并全服同步。',
  }),
  vanity: Object.freeze({
    id: 'vanity',
    name: '桂B 个性绿牌 / 鎏黑特牌',
    price: 2400,
    style: 'emerald_gold',
    desc: '支持 4~6 位个性词缀与新能源渐变绿/黑金边框样式，全服高辨识度。',
  }),
});

export const UNIQUE_PLATE_SEEDS = Object.freeze([
  Object.freeze({ plateText: '桂B·88888', startPrice: 28888, minIncrement: 1000, style: 'gold', tier: '神话靓号' }),
  Object.freeze({ plateText: '桂B·66666', startPrice: 22888, minIncrement: 1000, style: 'gold', tier: '神话靓号' }),
  Object.freeze({ plateText: '桂B·00001', startPrice: 18888, minIncrement: 800, style: 'gold', tier: '尊享首号' }),
  Object.freeze({ plateText: '桂B·AE86', startPrice: 16888, minIncrement: 800, style: 'panda', tier: '秋名神车' }),
  Object.freeze({ plateText: '桂B·99999', startPrice: 15888, minIncrement: 800, style: 'gold', tier: '九五至尊' }),
  Object.freeze({ plateText: '桂B·77777', startPrice: 12888, minIncrement: 500, style: 'lime', tier: '幸运连号' }),
  Object.freeze({ plateText: '桂B·520LZ', startPrice: 8888, minIncrement: 500, style: 'bauhinia', tier: '浪漫纪念' }),
  Object.freeze({ plateText: '桂B·1802V', startPrice: 8888, minIncrement: 500, style: 'lime', tier: '湾景限定' }),
]);

export const STALL_VEHICLE_BASE_RATES = Object.freeze({
  nightvan: 35,
  flowertruck: 48,
  yepcamp: 65,
});

export const STALL_UPGRADE_TIERS = Object.freeze([
  Object.freeze({ level: 1, name: 'Lv.1 原厂基础摊位', price: 0, incomeMult: 1.0, stockMult: 1.0, stockMinutes: 16, visualDesc: '基础折叠出餐台/花斗/露营天幕' }),
  Object.freeze({ level: 2, name: 'Lv.2 霓虹发光灯箱招牌', price: 1500, incomeMult: 1.25, stockMult: 1.20, stockMinutes: 19, visualDesc: '车顶加装霓虹自发光灯箱招牌' }),
  Object.freeze({ level: 3, name: 'Lv.3 外摆客座与氛围灯串', price: 3500, incomeMult: 1.55, stockMult: 1.40, stockMinutes: 21, visualDesc: '外摆折叠桌椅 / 鲜花阶梯架 / 露营暖光灯串' }),
  Object.freeze({ level: 4, name: 'Lv.4 双锅猛火 / 意式手冲台', price: 6800, incomeMult: 1.95, stockMult: 1.65, stockMinutes: 23, visualDesc: '双锅猛火灶 / 手冲意式咖啡机 / 保鲜冷雾系统' }),
  Object.freeze({ level: 5, name: 'Lv.5 五星主理人旗舰摊', price: 12000, incomeMult: 2.40, stockMult: 2.00, stockMinutes: 25, visualDesc: '五星主理人金字招牌 + 招客音乐光环' }),
]);

export const STALL_RESTOCK_FEE_RATIO = 0.12;
export const STALL_SHOUT_BOOST_MULT = 1.8;
export const STALL_SHOUT_BOOST_SEC = 60;
export const STALL_DAILY_PEAK_ROUNDS = 4;

// =========================================================================
// 4. Phase 2 · 万象城 / 五星街高定潮牌、动作特效 & 联机皮肤
// =========================================================================

export const WARDROBE_CATALOG = Object.freeze([
  // 高定套装 (outfit)
  Object.freeze({ id: 'outfit_school_retro', slot: 'outfit', name: '柳州母校复古定制校服', price: 1280, rarity: 3, accent: '#2563eb', desc: '自动印制你在居民档案中选定的 29 所柳州母校徽章。' }),
  Object.freeze({ id: 'outfit_carbon_biker', slot: 'outfit', name: '碳黑机车皮衣 + 全盔', price: 2800, rarity: 4, accent: '#14181f', desc: '哑光碳黑皮衣配荧光青柠护肩条纹，机车巡游必入。' }),
  Object.freeze({ id: 'outfit_yaobu_hanfu', slot: 'outfit', name: '窑埠新中式刺绣长衫', price: 3600, rarity: 4, accent: '#00b894', desc: '立领盘扣青绿织锦配现代阔腿裁剪，夜游窑埠古镇绝配。' }),
  Object.freeze({ id: 'outfit_bauhinia_mamian', slot: 'outfit', name: '紫荆花影马面裙礼服', price: 4200, rarity: 4, accent: '#f472b6', desc: '樱粉洋紫荆暗纹织金马面裙，步履生风。' }),
  Object.freeze({ id: 'outfit_mixc_street', slot: 'outfit', name: '万象城高定机能潮服', price: 5800, rarity: 5, accent: '#ccf73a', desc: '多袋战术廓形冲锋衣 + 撞色机能工装裤，广场高定焦距。' }),
  Object.freeze({ id: 'outfit_cyber_trench', slot: 'outfit', name: '龙城赛博流光风衣', price: 8800, rarity: 5, accent: '#22d3ee', desc: '立领高定长风衣配青柠/冰蓝 HDR 导光边条（0 动态灯）。' }),

  // 背饰 (backpack)
  Object.freeze({ id: 'back_skateboard', slot: 'backpack', name: '荧光青柠街头滑板', price: 680, rarity: 3, accent: '#ccf73a', desc: '斜背涂鸦双翘滑板，瞬间拉满街头少年感。' }),
  Object.freeze({ id: 'back_luosifen_pack', slot: 'backpack', name: '螺蛳粉联名潮玩双肩包', price: 980, rarity: 3, accent: '#ff5c35', desc: '硬壳漫画风柳州限定联名包，背上就是本地土著认证。' }),
  Object.freeze({ id: 'back_electric_guitar', slot: 'backpack', name: '霓虹舞台电吉他', price: 1680, rarity: 4, accent: '#f59e0b', desc: '斜背双拾音器电吉他，搭配街头卖艺气场翻倍。' }),
  Object.freeze({ id: 'back_pixel_wings', slot: 'backpack', name: '星海像素流光翼', price: 4800, rarity: 5, accent: '#22d3ee', desc: '轻量化低多边形几何光翼，夜游百里柳江自带焦点。' }),

  // 手持件 (handheld)
  Object.freeze({ id: 'hand_lemon_tea', slot: 'handheld', name: '紫荆爆打柠檬茶', price: 300, rarity: 2, accent: '#ccf73a', desc: '手持大杯冰爽柠檬茶，逛五星步行街标配。' }),
  Object.freeze({ id: 'hand_oil_tea', slot: 'handheld', name: '三江古法热油茶', price: 420, rarity: 2, accent: '#b45309', desc: '青花瓷碗盛装香浓炒米油茶，冬夜逛街暖手神器。' }),
  Object.freeze({ id: 'hand_film_camera', slot: 'handheld', name: '复古旁轴胶片相机', price: 1280, rarity: 4, accent: '#14181f', desc: '银黑复古机械相机，随手定格柳州街头烟火。' }),
  Object.freeze({ id: 'hand_neon_mic', slot: 'handheld', name: '霓虹巡演无线麦', price: 1880, rarity: 4, accent: '#ec4899', desc: '荧光青柠环饰演艺手麦，派对气氛担当。' }),

  // 进阶/双人动作 (emote)
  Object.freeze({ id: 'emote_street_highfive', slot: 'emote', name: '街头击掌碰拳（双人）', price: 580, rarity: 3, dual: true, desc: '与身旁在线市民默契击掌碰拳。' }),
  Object.freeze({ id: 'emote_dual_heart', slot: 'emote', name: '浪漫双人比心（双人）', price: 680, rarity: 3, dual: true, desc: '与好友共绘爱心手势，滨江打卡出片利器。' }),
  Object.freeze({ id: 'emote_bball_spin', slot: 'emote', name: '指尖转球炫技', price: 880, rarity: 3, dual: false, desc: '街头篮球炫技动作，单指高速旋球。' }),
  Object.freeze({ id: 'emote_skate_trick', slot: 'emote', name: '滑板 Ollie 翻板秀', price: 980, rarity: 4, dual: false, desc: '广场原地炫酷滑板腾空翻板。' }),
  Object.freeze({ id: 'emote_partner_dance', slot: 'emote', name: '滨江霓虹双人合舞（双人）', price: 1280, rarity: 4, dual: true, desc: '邀请好友同步起舞，点亮风情港夜色。' }),
  Object.freeze({ id: 'emote_guitar_riff', slot: 'emote', name: '摇滚电吉他 Solo', price: 1480, rarity: 4, dual: false, desc: '高燃摇滚滑弦扫弦姿势。' }),

  // 载具召唤登场特效 (summonVfx)
  Object.freeze({ id: 'vfx_bauhinia_whirl', slot: 'summonVfx', name: '紫荆花瓣旋风登场', price: 2200, rarity: 4, hex: '#f472b6', desc: '召车瞬间卷起洋紫荆粉花瓣旋风。' }),
  Object.freeze({ id: 'vfx_lime_beam', slot: 'summonVfx', name: '电光青柠天降光柱', price: 3200, rarity: 4, hex: '#ccf73a', desc: '召车瞬间亮起 Neo-Pop 荧光青柠光环阵列。' }),
  Object.freeze({ id: 'vfx_golden_spark', slot: 'summonVfx', name: '文惠流金星雨登场', price: 5200, rarity: 5, hex: '#f59e0b', desc: '召车伴随璀璨流金星火倾泻。' }),

  // 头顶称号框 (titleFrame)
  Object.freeze({ id: 'frame_lime_pop', slot: 'titleFrame', name: '荧光青柠漫画框', price: 880, rarity: 3, accent: '#ccf73a', desc: '炭黑硬轮廓配电光青柠底的醒目头顶铭牌。' }),
  Object.freeze({ id: 'frame_bauhinia_silk', slot: 'titleFrame', name: '洋紫荆鎏粉铭牌', price: 1880, rarity: 4, accent: '#f472b6', desc: '浪漫洋紫荆花饰镶边动态铭牌。' }),
  Object.freeze({ id: 'frame_milestone_1000', slot: 'titleFrame', name: '千人庆典星环框', price: 2888, rarity: 5, accent: '#22d3ee', desc: '刻有破千星环纹理的荣耀限定头衔框。' }),
  Object.freeze({ id: 'frame_gold_crest', slot: 'titleFrame', name: '鎏金皇冠尊享框', price: 4600, rarity: 5, accent: '#f59e0b', desc: '龙城顶级身价专属黑金鎏光头衔框。' }),

  // 聊天气泡皮肤 (chatBubble)
  Object.freeze({ id: 'bubble_lime_comic', slot: 'chatBubble', name: '青柠漫画气泡', price: 680, rarity: 3, accent: '#ccf73a', desc: '高辨识度荧光青柠对话气泡。' }),
  Object.freeze({ id: 'bubble_bauhinia', slot: 'chatBubble', name: '紫荆花影气泡', price: 1280, rarity: 4, accent: '#f472b6', desc: '樱粉硬轮廓漫画气泡，公屏一眼锁定。' }),
  Object.freeze({ id: 'bubble_gold_vip', slot: 'chatBubble', name: '黑金尊享气泡', price: 2880, rarity: 5, accent: '#f59e0b', desc: '深曜石底配流金描边的顶级聊天气泡。' }),

  // 好友列表/私聊卡片皮肤 (friendCard)
  Object.freeze({ id: 'card_liujiang_wave', slot: 'friendCard', name: '百里柳江翡翠名片', price: 880, rarity: 3, accent: '#00b894', desc: '好友列表与私聊顶栏呈现柳江碧波渐变纹饰。' }),
  Object.freeze({ id: 'card_mixc_neon', slot: 'friendCard', name: '万象潮流青柠名片', price: 1880, rarity: 4, accent: '#ccf73a', desc: '高对比潮玩网格名片边框。' }),
  Object.freeze({ id: 'card_diwang_gold', slot: 'friendCard', name: '地王云端黑金名片', price: 3880, rarity: 5, accent: '#f59e0b', desc: '303m 天际线轮廓黑金名片框。' }),
]);

// =========================================================================
// 5. Phase 3 · 柳州 5 大地标房产、1802 精装主题/巨缸/家具、萌宠 & 无人机
// =========================================================================

export const PROPERTIES_CATALOG = Object.freeze([
  Object.freeze({
    id: 'apt_1802',
    name: '柳江湾景公寓 1802 室',
    shortLabel: '1802 江景公寓',
    district: '东门滨江',
    price: 0,
    defaultOwned: true,
    portal: Object.freeze({ x: -56, y: -2.18, z: 348 }),
    elevY: 55.9,
    areaSqm: 82,
    maxGuests: 16,
    luxuryBase: 100,
    desc: '55.9m 东门江景视野，零房租默认赠送，支持精装主题切换、24 槽水族壁与车模展墙。',
  }),
  Object.freeze({
    id: 'qingyun_studio',
    name: '青云老街 · 骑楼复古 Studio',
    shortLabel: '青云骑楼 Studio',
    district: '青云早市',
    price: 18800,
    defaultOwned: false,
    portal: Object.freeze({ x: -855.4, y: -2.18, z: 225.2 }),
    elevY: 12.5,
    areaSqm: 96,
    maxGuests: 16,
    luxuryBase: 320,
    desc: '青云早市旁红砖拱券骑楼露台，推窗闻到老牌螺蛳粉与露水汤圆香气。',
  }),
  Object.freeze({
    id: 'yaobu_duplex',
    name: '窑埠古镇 · 临江双层复式民宿',
    shortLabel: '窑埠临江复式',
    district: '窑埠古镇',
    price: 38800,
    defaultOwned: false,
    portal: Object.freeze({ x: 1045.0, y: -2.18, z: -502.0 }),
    elevY: 16.0,
    areaSqm: 165,
    maxGuests: 16,
    luxuryBase: 680,
    desc: '窑埠古建群挑空双层木构复式，飞檐露台直望龙城阁与文昌桥霓虹夜景。',
  }),
  Object.freeze({
    id: 'diwang_72f',
    name: '地王 303m · 云端 72F 天际大平层',
    shortLabel: '地王 72F 云端',
    district: '人民广场 · 地王',
    price: 78000,
    defaultOwned: false,
    portal: Object.freeze({ x: -501.0, y: -2.18, z: -784.5 }),
    elevY: 266.0,
    areaSqm: 280,
    maxGuests: 16,
    luxuryBase: 1450,
    desc: '270° 环幕落地窗俯瞰全城 303m 最高天际线与百里柳江九桥盛景。',
  }),
  Object.freeze({
    id: 'fengqing_yacht_cabin',
    name: '百里柳江 · 泊岸私家游艇舱',
    shortLabel: '风情港游艇舱',
    district: '风情港游艇码头',
    price: 128000,
    defaultOwned: false,
    portal: Object.freeze({ x: -365.0, y: -1.99, z: 498.5 }),
    elevY: -1.2,
    areaSqm: 320,
    maxGuests: 16,
    luxuryBase: 2400,
    desc: '风情港水上浮动江景客厅 + 露天甲板，近距离 VIP 独享音乐喷泉与烟花大秀。',
  }),
]);

export const HOME_THEMES = Object.freeze([
  Object.freeze({ id: 'native_oak', name: '原木清新江景', price: 0, wallHex: '#f6f2ea', floorHex: '#cfa77b', accentHex: '#00b894' }),
  Object.freeze({ id: 'cream_french', name: '奶油法式江景', price: 2800, wallHex: '#fbf6ee', floorHex: '#e3cdb3', accentHex: '#f472b6' }),
  Object.freeze({ id: 'industrial_loft', name: '重工复古 Loft', price: 4800, wallHex: '#3f4550', floorHex: '#5a524c', accentHex: '#f59e0b' }),
  Object.freeze({ id: 'bamboo_tea', name: '柳州竹木禅意茶室', price: 7800, wallHex: '#efe9dc', floorHex: '#8c6d46', accentHex: '#65a30d' }),
  Object.freeze({ id: 'cyber_esports', name: '龙城赛博电竞房', price: 12800, wallHex: '#1b202b', floorHex: '#242b38', accentHex: '#ccf73a' }),
]);

export const AQUARIUM_TIERS = Object.freeze([
  Object.freeze({ id: 'tank_8', name: '8 槽标准江景缸', slots: 8, price: 0 }),
  Object.freeze({ id: 'tank_12', name: '12 槽宽幅生态缸', slots: 12, price: 2200 }),
  Object.freeze({ id: 'tank_18', name: '18 槽全景鱼王缸', slots: 18, price: 6800 }),
  Object.freeze({ id: 'tank_24', name: '24 槽整墙柳江水族壁', slots: 24, price: 16800 }),
]);

export const HOME_FURNITURE_CATALOG = Object.freeze([
  Object.freeze({ id: 'furn_beanbag', name: '奶油云朵豆袋沙发', price: 480, luxury: 40, desc: '客厅临窗软萌休憩区。' }),
  Object.freeze({ id: 'furn_photo_wall', name: '柳州实景明信片展墙', price: 1280, luxury: 90, desc: '自动装裱展示你用航拍无人机拍下的柳州实景大片。' }),
  Object.freeze({ id: 'furn_coffee_bar', name: '手冲意式咖啡角', price: 1680, luxury: 110, desc: '江景窗边手冲吧台与胶囊咖啡机。' }),
  Object.freeze({ id: 'furn_esports_desk', name: '双屏霓虹电竞桌', price: 2800, luxury: 160, desc: '全景双屏主机与人体工学电竞椅。' }),
  Object.freeze({ id: 'furn_trophy_cabinet', name: '全城排行榜奖杯柜', price: 3200, luxury: 200, desc: '陈列你在柳江冲冲冲、钓鱼与测速中赢得的荣耀奖杯。' }),
  Object.freeze({ id: 'furn_car_model_wall', name: '1:18 超跑车模展墙', price: 6500, luxury: 360, desc: '自动联动展示你车库中已拥有的全部载具微缩车模。' }),
]);

export const PETS_CATALOG = Object.freeze([
  Object.freeze({ id: 'pet_orange_cat', name: '柳州街巷大橘猫', shortLabel: '大橘猫', price: 2800, primaryHex: '#f59e0b', secondaryHex: '#fff7ed', desc: '圆滚滚爱蹭腿的东门老街橘座，走哪跟哪。' }),
  Object.freeze({ id: 'pet_corgi', name: '滨江短腿柯基', shortLabel: '小柯基', price: 4800, primaryHex: '#e08b3e', secondaryHex: '#ffffff', desc: '小短腿电臀高频摇摆，风情港回头率冠军。' }),
  Object.freeze({ id: 'pet_shiba', name: '五星潮牌柴犬', shortLabel: '潮牌柴犬', price: 6800, primaryHex: '#d97706', secondaryHex: '#fef3c7', desc: '自带笑眼的旺财柴柴，摆摊招客好运加持。' }),
  Object.freeze({ id: 'pet_luosi_sprite', name: '迷你螺蛳小怪', shortLabel: '螺蛳小怪', price: 9800, primaryHex: '#00b894', secondaryHex: '#ccf73a', desc: '网上柳州独家原创萌宠，背着旋纹螺壳一路蹦跳。' }),
]);

export const PET_ACCESSORIES = Object.freeze([
  Object.freeze({ id: 'none', name: '无配饰', price: 0 }),
  Object.freeze({ id: 'lime_shades', name: '荧光青柠墨镜', price: 480 }),
  Object.freeze({ id: 'bauhinia_bow', name: '洋紫荆蝴蝶结', price: 680 }),
  Object.freeze({ id: 'mini_helmet', name: '复古机车小头盔', price: 980 }),
]);

export const DRONES_CATALOG = Object.freeze([
  Object.freeze({
    id: 'drone_mini',
    name: '灵眸 Mini 航拍机',
    shortLabel: '灵眸 Mini',
    price: 6800,
    maxAltitudeM: 60,
    maxRangeM: 130,
    desc: '轻量折叠四旋翼，按 P 随时起飞航拍，解锁 60m 高空自由镜头 + 一键导出高清无 HUD 柳州明信片 PNG。',
  }),
  Object.freeze({
    id: 'drone_pro',
    name: '龙城御影 Pro 航拍机',
    shortLabel: '御影 Pro',
    price: 18800,
    maxAltitudeM: 140,
    maxRangeM: 320,
    desc: '旗舰双轴云台航拍机，解锁 140m 俯瞰全景九桥航拍 + 电影滤镜与明信片直接上墙。',
  }),
]);

// =========================================================================
// 6. Phase 4 · 水上私家载具、垂钓/卖艺高阶装备 & 24 间实体旺铺
// =========================================================================

export const WATERCRAFT_CATALOG = Object.freeze([
  Object.freeze({
    id: 'efoil_board',
    name: '电动水翼冲浪板',
    shortLabel: '水翼冲浪板',
    price: 3800,
    seats: 1,
    maxSpeedKmh: 48,
    accel: 9.5,
    turnRate: 2.3,
    deepFishing: false,
    bossBonusPct: 0,
    onboardFirework: false,
    desc: '轻盈贴水飞驰的电动水翼板，单人劈浪穿行文惠桥底。',
  }),
  Object.freeze({
    id: 'jet_ski',
    name: '柳江竞速摩托艇',
    shortLabel: '竞速摩托艇',
    price: 12800,
    seats: 2,
    maxSpeedKmh: 76,
    accel: 13.0,
    turnRate: 2.6,
    deepFishing: false,
    bossBonusPct: 0,
    onboardFirework: false,
    desc: '双座高速水上摩托艇，浪花拖尾 + 水面甩尾漂移。',
  }),
  Object.freeze({
    id: 'yaobu_huafang',
    name: '窑埠复古画舫船',
    shortLabel: '窑埠画舫',
    price: 36800,
    seats: 4,
    maxSpeedKmh: 38,
    accel: 6.2,
    turnRate: 1.4,
    deepFishing: true,
    bossBonusPct: 15,
    onboardFirework: false,
    desc: '红柱宫灯飞檐画舫，可载 4 人夜游柳江并解锁江心垂钓（鱼王 +15%）。',
  }),
  Object.freeze({
    id: 'party_yacht',
    name: '百里柳江双层派对游艇',
    shortLabel: '8人派对游艇',
    price: 88000,
    seats: 8,
    maxSpeedKmh: 46,
    accel: 7.4,
    turnRate: 1.25,
    deepFishing: true,
    bossBonusPct: 30,
    onboardFirework: true,
    desc: '8 人双层豪华派对游艇，支持好友一键登船、甲板点放烟花与船尾江心深水鱼王专属钓位（+30%）。',
  }),
]);

export const BOAT_DOCKS = Object.freeze([
  Object.freeze({ id: 'dock_fengqing', name: '风情港私家游艇码头', district: '风情港', x: -418, y: -2.18, z: 536, spawnX: -412, spawnZ: 562, spawnYaw: 0.2 }),
  Object.freeze({ id: 'dock_dongmen', name: '东门古渡亲水码头', district: '东门城楼', x: 28, y: -2.18, z: 368, spawnX: 38, spawnZ: 396, spawnYaw: -0.4 }),
  Object.freeze({ id: 'dock_yaobu', name: '窑埠古镇画舫码头', district: '窑埠古镇', x: 1022, y: -2.18, z: -618, spawnX: 982, spawnZ: -614, spawnYaw: -1.6 }),
]);

export const FISHING_GEAR_CATALOG = Object.freeze([
  Object.freeze({ id: 'rod_master_carbon', slot: 'rod', name: '大师碳素路亚竿', price: 2800, rareBonusPct: 18, bossBonusPct: 12, speedBonus: 0.15, desc: '超轻高模量碳布竿身，珍稀爆率 +18%、鱼王 +12%。' }),
  Object.freeze({ id: 'rod_bauhinia_legend', slot: 'rod', name: '紫荆金纹传说竿', price: 8800, rareBonusPct: 35, bossBonusPct: 28, speedBonus: 0.25, desc: '柳江钓王典藏传说竿，珍稀 +35%、鱼王 +28%、提竿判定更稳。' }),
  Object.freeze({ id: 'sonar_portable', slot: 'sonar', name: '便携声呐探鱼器', price: 4500, rareBonusPct: 15, bossBonusPct: 10, highlightsHotspots: true, desc: '在鱼情页标记当前鱼潮热点，等鱼时间缩短 15%，珍稀权重 +15%、鱼王 +10%。' }),
  Object.freeze({ id: 'bait_river_shrimp', slot: 'bait', consumable: true, packQty: 10, name: '鲜活柳江河虾窝料 (×10)', price: 80, rareBonusPct: 12, bossBonusPct: 6, desc: '上鱼后消耗 1 份，珍稀鱼获率 +12%。' }),
  Object.freeze({ id: 'bait_secret_snail', slot: 'bait', consumable: true, packQty: 10, name: '秘制田螺发酵窝料 (×10)', price: 140, rareBonusPct: 20, bossBonusPct: 14, desc: '上鱼后消耗 1 份，珍稀 +20%、鱼王 +14%。' }),
  Object.freeze({ id: 'bait_golden_tide', slot: 'bait', consumable: true, packQty: 10, name: '黄金鱼王诱饵窝料 (×10)', price: 200, rareBonusPct: 30, bossBonusPct: 25, desc: '上鱼后消耗 1 份，大幅提升传说鱼王上钩率。' }),
]);

export const BUSKING_GEAR_CATALOG = Object.freeze([
  Object.freeze({ id: 'busk_electric_guitar', slot: 'instrument', name: '霓虹电吉他音箱组', price: 1800, tipMult: 1.35, soundStyle: 'electric_guitar', desc: '解锁电吉他音色与音箱道具，街头打赏上限与收益 +35%。' }),
  Object.freeze({ id: 'busk_jazz_sax', slot: 'instrument', name: '滨江爵士萨克斯', price: 3600, tipMult: 1.65, soundStyle: 'jazz_sax', desc: '解锁慵懒爵士萨克斯音色，打赏收益 +65%。' }),
  Object.freeze({ id: 'busk_holo_stage', slot: 'stage', name: '全息霓虹 Live 舞台毯', price: 8800, tipMult: 2.10, soundStyle: 'holo_stage', desc: '展开自带频谱光环的 Live 演艺舞台毯，打赏翻倍（×2.1）！' }),
]);

// =========================================================================
// 7. 快速查找索引 & 1:1 前后端统一总身价 2.0 计算引擎
// =========================================================================

const FIREWORK_PKG_MAP = new Map(FIREWORK_PACKAGES.map((x) => [x.id, x]));
const SCREEN_PKG_MAP = new Map(CITY_SCREEN_PACKAGES.map((x) => [x.id, x]));
const RED_PACKET_MAP = new Map(RED_PACKET_TIERS.map((x) => [x.id, x]));
const PAINT_MAP = new Map(VEHICLE_MOD_PAINTS.map((x) => [x.id, x]));
const DECAL_MAP = new Map(VEHICLE_MOD_DECALS.map((x) => [x.id, x]));
const UNDERGLOW_MAP = new Map(VEHICLE_MOD_UNDERGLOW.map((x) => [x.id, x]));
const SMOKE_MAP = new Map(VEHICLE_MOD_SMOKE.map((x) => [x.id, x]));
const HORN_MAP = new Map(VEHICLE_MOD_HORNS.map((x) => [x.id, x]));
const PERF_MAP = new Map(VEHICLE_MOD_PERF.map((x) => [x.id, x]));
const STALL_TIER_MAP = new Map(STALL_UPGRADE_TIERS.map((x) => [x.level, x]));
const WARDROBE_MAP = new Map(WARDROBE_CATALOG.map((x) => [x.id, x]));
const PROPERTY_MAP = new Map(PROPERTIES_CATALOG.map((x) => [x.id, x]));
const THEME_MAP = new Map(HOME_THEMES.map((x) => [x.id, x]));
const AQUARIUM_MAP = new Map(AQUARIUM_TIERS.map((x) => [x.id, x]));
const FURNITURE_MAP = new Map(HOME_FURNITURE_CATALOG.map((x) => [x.id, x]));
const PET_MAP = new Map(PETS_CATALOG.map((x) => [x.id, x]));
const PET_ACC_MAP = new Map(PET_ACCESSORIES.map((x) => [x.id, x]));
const DRONE_MAP = new Map(DRONES_CATALOG.map((x) => [x.id, x]));
const WATERCRAFT_MAP = new Map(WATERCRAFT_CATALOG.map((x) => [x.id, x]));
const FISHING_GEAR_MAP = new Map(FISHING_GEAR_CATALOG.map((x) => [x.id, x]));
const BUSKING_GEAR_MAP = new Map(BUSKING_GEAR_CATALOG.map((x) => [x.id, x]));

export function getFireworkPackage(id) { return FIREWORK_PKG_MAP.get(id) || null; }
export function getCityScreenPackage(id) { return SCREEN_PKG_MAP.get(id) || null; }
export function getRedPacketTier(id) { return RED_PACKET_MAP.get(id) || null; }
export function getVehicleModItem(slot, id) {
  if (slot === 'paint') return PAINT_MAP.get(id) || null;
  if (slot === 'decal') return DECAL_MAP.get(id) || null;
  if (slot === 'underglow') return UNDERGLOW_MAP.get(id) || null;
  if (slot === 'smoke') return SMOKE_MAP.get(id) || null;
  if (slot === 'horn') return HORN_MAP.get(id) || null;
  if (slot === 'perf') return PERF_MAP.get(id) || null;
  return null;
}
export function getStallUpgradeTier(level) { return STALL_TIER_MAP.get(Number(level)) || STALL_UPGRADE_TIERS[0]; }
export function getWardrobeItem(id) { return WARDROBE_MAP.get(id) || null; }
export function getPropertyDef(id) { return PROPERTY_MAP.get(id) || null; }
export function getHomeThemeDef(id) { return THEME_MAP.get(id) || null; }
export function getAquariumTierDef(id) { return AQUARIUM_MAP.get(id) || null; }
export function getHomeFurnitureDef(id) { return FURNITURE_MAP.get(id) || null; }
export function getPetDef(id) { return PET_MAP.get(id) || null; }
export function getPetAccessoryDef(id) { return PET_ACC_MAP.get(id) || null; }
export function getDroneDef(id) { return DRONE_MAP.get(id) || null; }
export function getWatercraftDef(id) { return WATERCRAFT_MAP.get(id) || null; }
export function getFishingGearDef(id) { return FISHING_GEAR_MAP.get(id) || null; }
export function getBuskingGearDef(id) { return BUSKING_GEAR_MAP.get(id) || null; }

export function getAquariumMaxSlots(aquariumTierId = 'tank_8') {
  return (AQUARIUM_MAP.get(aquariumTierId)?.slots) || 8;
}

export function getNetWorthTier(totalNetWorth) {
  const val = Math.max(0, Math.round(Number(totalNetWorth) || 0));
  let idx = 0;
  for (let i = 0; i < NET_WORTH_TIERS_V2.length; i++) {
    if (val >= NET_WORTH_TIERS_V2[i].min) idx = i;
  }
  const tier = NET_WORTH_TIERS_V2[idx];
  const nextTier = idx < NET_WORTH_TIERS_V2.length - 1 ? NET_WORTH_TIERS_V2[idx + 1] : null;
  const nextTierPct = nextTier
    ? Math.max(0, Math.min(100, Math.round(((val - tier.min) / Math.max(1, nextTier.min - tier.min)) * 100)))
    : 100;
  return {
    tier: tier.tier,
    tierTitle: tier.title,
    tierBadge: tier.badge,
    tierColor: tier.color,
    nextTierName: nextTier ? nextTier.title : null,
    nextTierTarget: nextTier ? nextTier.min : tier.min,
    nextTierPct,
  };
}

/**
 * 1:1 前后端统一总身价 2.0 核算公式（§4.4）：
 * TotalNetWorth = Coins + GarageValue + VehicleModsAndPlatesValue
 *               + RealEstateAndDecorValue + WardrobeAndPetValue
 *               + WatercraftAndGearValue
 *
 * @param {object} profile
 * @param {object} [opts]
 * @param {number} [opts.overrideCoins]
 * @param {Set<string>} [opts.removedVehicleSet]
 * @param {function} [opts.resolveVehiclePrice]
 */
export function computeNetWorthBreakdown(profile, opts = {}) {
  const p = profile && typeof profile === 'object' ? profile : {};
  const removedSet = opts.removedVehicleSet || new Set(['ebike', 'taxi', 'liujiangbus', 'chenglongt7']);
  const resolveVehiclePrice = typeof opts.resolveVehiclePrice === 'function'
    ? opts.resolveVehiclePrice
    : (vid) => (Object.hasOwn(VEHICLE_BASE_PRICES, vid) ? VEHICLE_BASE_PRICES[vid] : 0);

  const coins = Number.isFinite(Number(opts.overrideCoins))
    ? Math.max(0, Math.round(Number(opts.overrideCoins)))
    : Math.max(0, Math.round(Number(p.coins) || 0));

  // 1) GarageValue
  let garageValue = 0;
  const unlocked = Array.isArray(p.unlockedVehicles) ? p.unlockedVehicles : [];
  const seenVehicles = new Set();
  for (let i = 0; i < unlocked.length; i++) {
    const vid = typeof unlocked[i] === 'string' ? unlocked[i].trim() : '';
    if (!vid || removedSet.has(vid) || seenVehicles.has(vid)) continue;
    seenVehicles.add(vid);
    const price = Number(resolveVehiclePrice(vid));
    if (Number.isFinite(price) && price > 0) garageValue += Math.round(price);
  }

  // 2) VehicleModsAndPlatesValue (ninebotMods + universal vehicleMods + stall levels + ownedPlates)
  let vehicleModsAndPlatesValue = 0;
  const nbOwned = Array.isArray(p.ninebotMods?.owned) ? p.ninebotMods.owned : [];
  const seenNb = new Set();
  for (const k of nbOwned) {
    if (typeof k !== 'string' || seenNb.has(k)) continue;
    seenNb.add(k);
    if (Object.hasOwn(NINEBOT_MOD_PRICES, k)) {
      vehicleModsAndPlatesValue += NINEBOT_MOD_PRICES[k];
    }
  }
  const vMods = p.vehicleMods && typeof p.vehicleMods === 'object' ? p.vehicleMods : {};
  for (const [, modRec] of Object.entries(vMods)) {
    if (!modRec || typeof modRec !== 'object') continue;
    const ownedList = Array.isArray(modRec.owned) ? modRec.owned : [];
    const seenModKeys = new Set();
    for (const mk of ownedList) {
      if (typeof mk !== 'string' || seenModKeys.has(mk)) continue;
      seenModKeys.add(mk);
      const sep = mk.indexOf(':');
      if (sep <= 0) continue;
      const slot = mk.slice(0, sep);
      const itemId = mk.slice(sep + 1);
      const def = getVehicleModItem(slot, itemId);
      if (def && def.price > 0) vehicleModsAndPlatesValue += def.price;
    }
    const stallLv = Math.max(1, Math.min(5, Math.floor(Number(modRec.stallLevel) || 1)));
    for (let lv = 2; lv <= stallLv; lv++) {
      vehicleModsAndPlatesValue += getStallUpgradeTier(lv).price;
    }
  }
  const plates = Array.isArray(p.ownedPlates) ? p.ownedPlates : [];
  const seenPlates = new Set();
  for (const pl of plates) {
    if (!pl) continue;
    const plateText = typeof pl === 'string' ? pl.trim() : String(pl.plateText || '').trim();
    if (!plateText || seenPlates.has(plateText)) continue;
    seenPlates.add(plateText);
    if (typeof pl === 'object' && Number.isFinite(Number(pl.purchasePrice)) && Number(pl.purchasePrice) > 0) {
      vehicleModsAndPlatesValue += Math.min(5000000, Math.round(Number(pl.purchasePrice)));
    } else if (typeof pl === 'object' && pl.planId === 'vanity') {
      vehicleModsAndPlatesValue += LICENSE_PLATE_PLANS.vanity.price;
    } else {
      vehicleModsAndPlatesValue += LICENSE_PLATE_PLANS.standard.price;
    }
  }

  // 3) RealEstateAndDecorValue (inventory non-consumables + owned properties + themes + aquarium + furniture)
  let decorValue = 0;
  const inv = p.inventory && typeof p.inventory === 'object' ? p.inventory : {};
  for (const [itemId, qty] of Object.entries(inv)) {
    if (!(Number(qty) > 0)) continue;
    if (Object.hasOwn(NON_CONSUMABLE_SHOP_PRICES, itemId)) {
      decorValue += NON_CONSUMABLE_SHOP_PRICES[itemId];
    } else if (NON_CONSUMABLE_PREFIXES.some((pref) => itemId.startsWith(pref))) {
      decorValue += 120;
    }
  }
  let realEstateValue = 0;
  const propsObj = p.properties && typeof p.properties === 'object' ? p.properties : {};
  const ownedProps = Array.isArray(propsObj.owned) ? propsObj.owned : [];
  const seenProps = new Set();
  for (const pid of ownedProps) {
    if (typeof pid !== 'string' || seenProps.has(pid)) continue;
    seenProps.add(pid);
    const def = PROPERTY_MAP.get(pid);
    if (def && def.price > 0) realEstateValue += def.price;
  }
  const ownedThemes = Array.isArray(propsObj.ownedThemes) ? propsObj.ownedThemes : [];
  for (const tid of new Set(ownedThemes)) {
    const tdef = THEME_MAP.get(tid);
    if (tdef && tdef.price > 0) realEstateValue += tdef.price;
  }
  const ownedAquariums = Array.isArray(propsObj.ownedAquariums) ? propsObj.ownedAquariums : [];
  const activeAq = typeof propsObj.aquariumTier === 'string' ? propsObj.aquariumTier : '';
  const aqSet = new Set(ownedAquariums);
  if (activeAq) aqSet.add(activeAq);
  let maxAqPrice = 0;
  for (const aid of aqSet) {
    const adef = AQUARIUM_MAP.get(aid);
    if (adef && adef.price > maxAqPrice) maxAqPrice = adef.price;
  }
  realEstateValue += maxAqPrice;
  const ownedFurn = Array.isArray(propsObj.ownedFurniture) ? propsObj.ownedFurniture : [];
  for (const fid of new Set(ownedFurn)) {
    const fdef = FURNITURE_MAP.get(fid);
    if (fdef && fdef.price > 0) realEstateValue += fdef.price;
  }
  const realEstateAndDecorValue = decorValue + realEstateValue;

  // 4) WardrobeAndPetValue (wardrobeOwned + pets + pet accessories + drones)
  let wardrobeAndPetValue = 0;
  const wardrobeOwned = Array.isArray(p.wardrobeOwned) ? p.wardrobeOwned : [];
  for (const wid of new Set(wardrobeOwned)) {
    const wdef = WARDROBE_MAP.get(wid);
    if (wdef && wdef.price > 0) wardrobeAndPetValue += wdef.price;
  }
  const petsObj = p.pets && typeof p.pets === 'object' ? p.pets : {};
  const ownedPets = Array.isArray(petsObj.owned) ? petsObj.owned : [];
  for (const petId of new Set(ownedPets)) {
    const pdef = PET_MAP.get(petId);
    if (pdef && pdef.price > 0) wardrobeAndPetValue += pdef.price;
  }
  const ownedPetAcc = Array.isArray(petsObj.ownedAccessories) ? petsObj.ownedAccessories : [];
  for (const accId of new Set(ownedPetAcc)) {
    const accDef = PET_ACC_MAP.get(accId);
    if (accDef && accDef.price > 0) wardrobeAndPetValue += accDef.price;
  }
  const droneObj = p.drone && typeof p.drone === 'object' ? p.drone : {};
  const ownedDrones = Array.isArray(droneObj.owned) ? droneObj.owned : [];
  for (const did of new Set(ownedDrones)) {
    const ddef = DRONE_MAP.get(did);
    if (ddef && ddef.price > 0) wardrobeAndPetValue += ddef.price;
  }

  // 5) WatercraftAndGearValue (watercraft + permanent fishing gear + busking gear)
  let watercraftAndGearValue = 0;
  const wcObj = p.watercraft && typeof p.watercraft === 'object' ? p.watercraft : {};
  const ownedWc = Array.isArray(wcObj.owned) ? wcObj.owned : [];
  for (const wid of new Set(ownedWc)) {
    const wdef = WATERCRAFT_MAP.get(wid);
    if (wdef && wdef.price > 0) watercraftAndGearValue += wdef.price;
  }
  const fGear = p.fishingGear && typeof p.fishingGear === 'object' ? p.fishingGear : {};
  const ownedRods = Array.isArray(fGear.ownedRods) ? fGear.ownedRods : [];
  for (const rid of new Set(ownedRods)) {
    const rdef = FISHING_GEAR_MAP.get(rid);
    if (rdef && !rdef.consumable && rdef.price > 0) watercraftAndGearValue += rdef.price;
  }
  if (fGear.hasSonar) {
    watercraftAndGearValue += FISHING_GEAR_MAP.get('sonar_portable')?.price || 4500;
  }
  const bGear = p.buskingGear && typeof p.buskingGear === 'object' ? p.buskingGear : {};
  const ownedBusk = Array.isArray(bGear.owned) ? bGear.owned : [];
  for (const bid of new Set(ownedBusk)) {
    const bdef = BUSKING_GEAR_MAP.get(bid);
    if (bdef && bdef.price > 0) watercraftAndGearValue += bdef.price;
  }

  // 商圈实体旺铺已下线，shopEquityValue 固定为 0（不计入总身价）
  const shopEquityValue = 0;

  const totalNetWorth =
    coins +
    garageValue +
    vehicleModsAndPlatesValue +
    realEstateAndDecorValue +
    wardrobeAndPetValue +
    watercraftAndGearValue;

  const tierInfo = getNetWorthTier(totalNetWorth);
  return {
    coins,
    garageValue,
    decorValue,
    realEstateValue,
    vehicleModsAndPlatesValue,
    realEstateAndDecorValue,
    wardrobeAndPetValue,
    watercraftAndGearValue,
    shopEquityValue,
    totalNetWorth,
    ...tierInfo,
  };
}

// =========================================================================
// 11) 每日龙城悬赏（Daily Bounties）、等级里程碑（Level Milestones）、
//     萌宠羁绊（Pet Bond）、航拍任务（Drone Photo Missions）与好友亲密度
// =========================================================================

export const DAILY_BOUNTY_POOL = Object.freeze([
  Object.freeze({
    id: 'bounty_fish_3',
    category: 'fishing',
    title: '百里柳江精钓手',
    desc: '在柳江亲水钓台成功钓起 3 条鱼获',
    target: 3,
    rewardCoins: 240,
    rewardXp: 70,
    guideKey: 'bounty_fishing',
    navTarget: Object.freeze({ x: -444.5, y: -2.0, z: 518.0, name: '龙城大钓场' }),
  }),
  Object.freeze({
    id: 'bounty_fish_5',
    category: 'fishing',
    title: '江岸丰收达人',
    desc: '单日累计钓起 5 条鱼获',
    target: 5,
    rewardCoins: 340,
    rewardXp: 95,
    guideKey: 'bounty_fishing',
    navTarget: Object.freeze({ x: -444.5, y: -2.0, z: 518.0, name: '龙城大钓场' }),
  }),
  Object.freeze({
    id: 'bounty_speed_2',
    category: 'speed_trap',
    title: '沿江贴地飞行',
    desc: '骑车或驾车达成 2 次一星或以上测速成绩',
    target: 2,
    rewardCoins: 220,
    rewardXp: 65,
    guideKey: 'bounty_speed_trap',
    navTarget: Object.freeze({ x: -136.0, y: -2.0, z: 434.2, name: '东门滨江测速门' }),
  }),
  Object.freeze({
    id: 'bounty_speed_4',
    category: 'speed_trap',
    title: '龙城极速巡航',
    desc: '累计 4 次以一星或以上成绩通过测速门',
    target: 4,
    rewardCoins: 320,
    rewardXp: 90,
    guideKey: 'bounty_speed_trap',
    navTarget: Object.freeze({ x: 126.0, y: -2.0, z: 282.0, name: '文惠桥北测速门' }),
  }),
  Object.freeze({
    id: 'bounty_minigame_2',
    category: 'minigame',
    title: '龙城电玩城玩家',
    desc: '游玩 2 局套圈/投篮/街头演出或桌游',
    target: 2,
    rewardCoins: 240,
    rewardXp: 75,
    guideKey: 'bounty_minigame',
    navTarget: Object.freeze({ ...ARCADE.street, name: ARCADE.name }),
  }),
  Object.freeze({
    id: 'bounty_minigame_3',
    category: 'minigame',
    title: '全城玩乐打卡王',
    desc: '完成 3 局电玩、对弈或弹唱',
    target: 3,
    rewardCoins: 330,
    rewardXp: 95,
    guideKey: 'bounty_minigame',
    navTarget: Object.freeze({ ...ARCADE.street, name: ARCADE.name }),
  }),
  Object.freeze({
    id: 'bounty_drone_1',
    category: 'drone_photo',
    title: '云端明信片摄影师',
    desc: '完成 1 次地标航拍，或首拍一张马鞍山明信片',
    target: 1,
    rewardCoins: 260,
    rewardXp: 80,
    guideKey: 'bounty_drone_photo',
    navTarget: Object.freeze({ x: 34.0, y: -2.0, z: 244.0, name: '东门城楼航拍点' }),
  }),
  Object.freeze({
    id: 'bounty_drone_2',
    category: 'drone_photo',
    title: '百里柳江航拍采风',
    desc: '完成地标航拍或马鞍山机位首拍，累计 2 次',
    target: 2,
    rewardCoins: 360,
    rewardXp: 105,
    guideKey: 'bounty_drone_photo',
    navTarget: Object.freeze({ x: 1056.0, y: -2.0, z: -326.0, name: '窑埠古镇航拍点' }),
  }),
  Object.freeze({
    id: 'bounty_water_1',
    category: 'water_race',
    title: '柳江破浪竞速赛',
    desc: '完成 1 轮柳江环圈竞速或冲冲冲冲关',
    target: 1,
    rewardCoins: 280,
    rewardXp: 85,
    guideKey: 'bounty_water_race',
    navTarget: Object.freeze({ x: -432.0, y: -2.0, z: 516.0, name: '风情港游艇码头' }),
  }),
  Object.freeze({
    id: 'bounty_water_2',
    category: 'water_race',
    title: '江面浪尖挑战者',
    desc: '完成 2 轮水上环圈竞速或冲冲冲冲关',
    target: 2,
    rewardCoins: 380,
    rewardXp: 110,
    guideKey: 'bounty_water_race',
    navTarget: Object.freeze({ x: -432.0, y: -2.0, z: 516.0, name: '风情港游艇码头' }),
  }),
  Object.freeze({
    id: 'bounty_stall_3',
    category: 'stall',
    title: '街头主理人热卖',
    desc: '展开流动摆摊车服务 3 位市民顾客',
    target: 3,
    rewardCoins: 250,
    rewardXp: 75,
    guideKey: 'bounty_stall',
    navTarget: Object.freeze({ x: -304.0, y: -2.0, z: 126.0, name: '五星商圈热门摊位' }),
  }),
  Object.freeze({
    id: 'bounty_stall_6',
    category: 'stall',
    title: '龙城夜市爆单王',
    desc: '流动摆摊单日累计服务 6 位顾客',
    target: 6,
    rewardCoins: 360,
    rewardXp: 100,
    guideKey: 'bounty_stall',
    navTarget: Object.freeze({ x: 1056.0, y: -2.0, z: -326.0, name: '窑埠古镇夜市' }),
  }),
]);

export function getShanghaiDateKey(nowMs = Date.now()) {
  const ts = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const cst = new Date(ts + 8 * 3600 * 1000);
  const y = cst.getUTCFullYear();
  const m = String(cst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashSeedStr(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function selectDailyBountiesForDate(dateKey = getShanghaiDateKey(), count = 3) {
  const cleanDate = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())
    ? dateKey.trim()
    : getShanghaiDateKey();
  const want = Math.max(1, Math.min(6, Math.floor(Number(count) || 3)));
  const categories = ['fishing', 'speed_trap', 'minigame', 'drone_photo', 'water_race', 'stall'];
  let seed = hashSeedStr(`lz_daily_bounties_v1:${cleanDate}`);
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const shuffledCats = [...categories];
  for (let i = shuffledCats.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = shuffledCats[i];
    shuffledCats[i] = shuffledCats[j];
    shuffledCats[j] = tmp;
  }
  const picked = [];
  for (const cat of shuffledCats) {
    if (picked.length >= want) break;
    const pool = DAILY_BOUNTY_POOL.filter((b) => b.category === cat);
    if (!pool.length) continue;
    const idx = Math.floor(nextRand() * pool.length);
    picked.push(pool[idx]);
  }
  return picked;
}

export const LEVEL_MILESTONES = Object.freeze([
  Object.freeze({ level: 5, rewardCoins: 300, title: '柳江新锐玩家', badge: 'LV.5 新锐', desc: '解锁市民头衔「柳江新锐玩家」与起步奖金' }),
  Object.freeze({ level: 10, rewardCoins: 450, title: '东门夜潮达人', badge: 'LV.10 夜潮', desc: '解锁市民头衔「东门夜潮达人」与成长礼包' }),
  Object.freeze({ level: 15, rewardCoins: 600, title: '风情港主理人', badge: 'LV.15 主理', desc: '解锁市民头衔「风情港主理人」与资产红利' }),
  Object.freeze({ level: 20, rewardCoins: 750, title: '百里柳江领航员', badge: 'LV.20 领航', desc: '解锁市民头衔「百里柳江领航员」与荣耀奖励' }),
  Object.freeze({ level: 25, rewardCoins: 900, title: '窑埠华灯掌柜', badge: 'LV.25 华灯', desc: '解锁市民头衔「窑埠华灯掌柜」与珍藏金礼' }),
  Object.freeze({ level: 30, rewardCoins: 1100, title: '龙城名流典范', badge: 'LV.30 名流', desc: '解锁市民头衔「龙城名流典范」与尊享回馈' }),
  Object.freeze({ level: 40, rewardCoins: 1300, title: '紫荆荣耀巨子', badge: 'LV.40 巨子', desc: '解锁市民头衔「紫荆荣耀巨子」与巅峰贺礼' }),
  Object.freeze({ level: 50, rewardCoins: 1500, title: '柳州传奇大亨', badge: 'LV.50 传奇', desc: '解锁最高市民头衔「柳州传奇大亨」与传奇勋章' }),
]);

const LEVEL_MILESTONE_MAP = new Map(LEVEL_MILESTONES.map((m) => [m.level, m]));

export function getLevelMilestone(level) {
  const lv = Math.floor(Number(level) || 0);
  return LEVEL_MILESTONE_MAP.get(lv) || null;
}

export const PET_BOND_LEVELS = Object.freeze([
  Object.freeze({ level: 1, minAffection: 0, tierName: '初遇伙伴', luckBonusPct: 0, discoveryRadiusBonus: 0 }),
  Object.freeze({ level: 2, minAffection: 60, tierName: '贴心跟班', luckBonusPct: 5, discoveryRadiusBonus: 10 }),
  Object.freeze({ level: 3, minAffection: 160, tierName: '默契搭档', luckBonusPct: 8, discoveryRadiusBonus: 18 }),
  Object.freeze({ level: 4, minAffection: 320, tierName: '寻宝灵宠', luckBonusPct: 12, discoveryRadiusBonus: 28 }),
  Object.freeze({ level: 5, minAffection: 560, tierName: '灵魂挚宠', luckBonusPct: 15, discoveryRadiusBonus: 40 }),
]);

export function getPetBondTier(affection = 0) {
  const val = Math.max(0, Math.floor(Number(affection) || 0));
  let cur = PET_BOND_LEVELS[0];
  let next = PET_BOND_LEVELS[1] || null;
  for (let i = 0; i < PET_BOND_LEVELS.length; i++) {
    if (val >= PET_BOND_LEVELS[i].minAffection) {
      cur = PET_BOND_LEVELS[i];
      next = PET_BOND_LEVELS[i + 1] || null;
    }
  }
  return {
    ...cur,
    affection: val,
    nextLevel: next ? next.level : null,
    nextMinAffection: next ? next.minAffection : null,
    luckMult: Number((1 + cur.luckBonusPct / 100).toFixed(2)),
  };
}

export const DRONE_PHOTO_MISSIONS = Object.freeze([
  Object.freeze({
    id: 'drone_dongmen',
    title: '东门城楼飞檐',
    district: '东门城楼',
    desc: '升空俯拍明代东门城楼与柳江北岸',
    x: 34,
    z: 244,
    minAlt: 18,
    maxAlt: 68,
    radiusM: 75,
    rewardCoins: 200,
    rewardXp: 60,
  }),
  Object.freeze({
    id: 'drone_wenhui',
    title: '文惠双虹江景',
    district: '文惠大桥',
    desc: '捕捉文惠桥双红拱跨江倒影与江面船影',
    x: 126,
    z: 282,
    minAlt: 24,
    maxAlt: 85,
    radiusM: 90,
    rewardCoins: 220,
    rewardXp: 65,
  }),
  Object.freeze({
    id: 'drone_fengqing',
    title: '风情港水舞全景',
    district: '风情港',
    desc: '航拍风情港喷泉广场、游艇码头与江畔夜景',
    x: -446,
    z: 486,
    minAlt: 22,
    maxAlt: 80,
    radiusM: 90,
    rewardCoins: 220,
    rewardXp: 65,
  }),
  Object.freeze({
    id: 'drone_wuxing',
    title: '五星商圈霓虹夜',
    district: '五星商业街',
    desc: '定格五星步步高十字路口与立体霓虹灯牌',
    x: -304,
    z: 126,
    minAlt: 25,
    maxAlt: 90,
    radiusM: 85,
    rewardCoins: 240,
    rewardXp: 70,
  }),
  Object.freeze({
    id: 'drone_diwang',
    title: '地王云端天际线',
    district: '人民广场',
    desc: '高空平拍 303m 地王国际财富中心云端剪影',
    x: -551,
    z: -474,
    minAlt: 55,
    maxAlt: 160,
    radiusM: 110,
    rewardCoins: 300,
    rewardXp: 85,
  }),
  Object.freeze({
    id: 'drone_jinshajiao',
    title: '金沙角江湾弧线',
    district: '金沙角',
    desc: '俯瞰金沙角金色江滩与柳江 S 形大回环',
    x: 342,
    z: 30,
    minAlt: 20,
    maxAlt: 75,
    radiusM: 90,
    rewardCoins: 240,
    rewardXp: 70,
  }),
  Object.freeze({
    id: 'drone_yaobu',
    title: '窑埠古镇灯海',
    district: '窑埠古镇',
    desc: '航拍窑埠古镇青瓦飞檐与百里柳江东岸华灯',
    x: 1056,
    z: -326,
    minAlt: 24,
    maxAlt: 85,
    radiusM: 95,
    rewardCoins: 280,
    rewardXp: 80,
  }),
  Object.freeze({
    id: 'drone_wenmiao',
    title: '文庙蟠龙山双塔',
    district: '柳州文庙',
    desc: '远摄柳州文庙琉璃红墙与蟠龙山崖双塔',
    x: 626,
    z: 546,
    minAlt: 28,
    maxAlt: 95,
    radiusM: 100,
    rewardCoins: 320,
    rewardXp: 90,
  }),
]);

const DRONE_MISSION_MAP = new Map(DRONE_PHOTO_MISSIONS.map((m) => [m.id, m]));

export function getDroneMissionDef(missionId) {
  return DRONE_MISSION_MAP.get(String(missionId || '').trim()) || null;
}

export const FRIEND_INTIMACY_TIERS = Object.freeze([
  Object.freeze({ level: 1, minPoints: 0, tierName: '初识街坊' }),
  Object.freeze({ level: 2, minPoints: 30, tierName: '同城搭子' }),
  Object.freeze({ level: 3, minPoints: 90, tierName: '江畔挚友' }),
  Object.freeze({ level: 4, minPoints: 200, tierName: '龙城死党' }),
  Object.freeze({ level: 5, minPoints: 380, tierName: '灵魂拍档' }),
]);

export function getFriendIntimacyTier(points = 0) {
  const val = Math.max(0, Math.floor(Number(points) || 0));
  let cur = FRIEND_INTIMACY_TIERS[0];
  let next = FRIEND_INTIMACY_TIERS[1] || null;
  for (let i = 0; i < FRIEND_INTIMACY_TIERS.length; i++) {
    if (val >= FRIEND_INTIMACY_TIERS[i].minPoints) {
      cur = FRIEND_INTIMACY_TIERS[i];
      next = FRIEND_INTIMACY_TIERS[i + 1] || null;
    }
  }
  return {
    ...cur,
    points: val,
    nextLevel: next ? next.level : null,
    nextMinPoints: next ? next.minPoints : null,
  };
}

