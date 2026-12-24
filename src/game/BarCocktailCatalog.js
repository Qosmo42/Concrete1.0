import { getMinValidDiceCount, isValidDiceBid } from './TableRules.js';
/**
 * 萝卜洲 · 巴厘落日俱乐部 Club 2.0 单一数据源（BarCocktailCatalog.js）
 *
 * - 纯零 DOM / 零 Three.js ESM 模块，浏览器客户端与 Node.js 服务端共用。
 * - 包含：
 *   1) 8 款快饮 & 火焰一口闷（BAR_FAST_DRINKS）+ 免费神龙香槟（shenlong_gold_flute）
 *   2) 3 档神龙套全场巡游排面套餐（SHENLONG_PACKAGES）
 *   3) 4 首电音派对曲风（CLUB_MUSIC_TRACKS）
 *   4) 20 条爆笑醉酒胡话（DRUNK_BANTER_LINES）+ 5 阶段醉酒物理曲线（TIPSY_STAGES）
 *   5) 3 位毒舌/豪爽柳州吹牛骰盅 NPC（BAR_DICE_NPCS）+ 完整正宗「斋/飞」规则引擎与 AI 策略
 * - 严格 0 系统 Emoji，兼容所有 Phase 1 别名导出。
 */

export const BAR_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'fast', label: '快饮 & 火焰一口闷', shortLabel: '快饮/火焰', count: 8 }),
  Object.freeze({ id: 'shenlong', label: '神龙套 · 全场排面', shortLabel: '神龙套', count: 3 }),
]);

/**
 * 8 款快饮 & 火焰一口闷（主菜单 Tab 1）
 */
export const BAR_FAST_DRINKS = Object.freeze([
  Object.freeze({
    id: 'b52_flaming_shot',
    name: '蓝焰B-52深水炸弹',
    enName: 'Flaming B-52 Bomb',
    category: 'fast',
    tag: '火焰一口闷',
    price: 88,
    abv: 42,
    drunkDelta: 34,
    tipsyDelta: 34,
    sips: 1,
    isFlaming: true,
    flameColor: 0x38d9ff,
    glassType: 'shot',
    layers: Object.freeze([
      Object.freeze({ color: '#2b1208', ratio: 0.34 }),
      Object.freeze({ color: '#edd6b4', ratio: 0.34 }),
      Object.freeze({ color: '#ff8a2b', ratio: 0.32, emissive: '#6e2c05' }),
    ]),
    iceType: 'none',
    garnish: 'none',
    flavor: Object.freeze({ sweet: 4, sour: 1, strong: 5, fresh: 2 }),
    tastingNote: '咖啡利口、百利甜与橙酒三层点火，一吸管见底，3 秒冰火直冲天灵盖！',
    kickLabel: '一口上头 +34%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'flaming_tequila',
    name: '烈焰龙舌兰一口闷',
    enName: 'Flaming Tequila Slammer',
    category: 'fast',
    tag: '烈焰一口闷',
    price: 98,
    abv: 45,
    drunkDelta: 36,
    tipsyDelta: 36,
    sips: 1,
    isFlaming: true,
    flameColor: 0xff7b29,
    glassType: 'shot',
    layers: Object.freeze([
      Object.freeze({ color: '#c96a16', ratio: 0.45, emissive: '#592804' }),
      Object.freeze({ color: '#ffdf66', ratio: 0.55, emissive: '#5e4608' }),
    ]),
    iceType: 'none',
    garnish: 'salt_rim',
    flavor: Object.freeze({ sweet: 2, sour: 3, strong: 5, fresh: 3 }),
    tastingNote: '海盐雪花杯边配烈焰龙舌兰，碰杯直接干，瞬间点燃全场舞池荷尔蒙！',
    kickLabel: '一口封神 +36%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'long_island',
    name: '长岛冰茶·断片王',
    enName: 'Long Island Blackout',
    category: 'fast',
    tag: '断片神器',
    price: 118,
    abv: 34,
    drunkDelta: 32,
    tipsyDelta: 32,
    sips: 3,
    isFlaming: false,
    glassType: 'highball',
    layers: Object.freeze([
      Object.freeze({ color: '#582810', ratio: 0.48 }),
      Object.freeze({ color: '#be7230', ratio: 0.52 }),
    ]),
    iceType: 'cubed',
    garnish: 'lime',
    flavor: Object.freeze({ sweet: 3, sour: 3, strong: 5, fresh: 3 }),
    tastingNote: '五大烈酒伪装成冰柠檬可乐，喝完三口直接走路画 S 线，蹦迪神器！',
    kickLabel: '断片警告 +32%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'bali_sapphire',
    name: '巴厘蓝宝石',
    enName: 'Bali Sapphire Lagoon',
    category: 'fast',
    tag: '荧光海岛',
    price: 128,
    abv: 22,
    drunkDelta: 24,
    tipsyDelta: 24,
    sips: 3,
    isFlaming: false,
    glassType: 'hurricane',
    layers: Object.freeze([
      Object.freeze({ color: '#0d7cc4', ratio: 0.42, emissive: '#104a78' }),
      Object.freeze({ color: '#2fe0ea', ratio: 0.40, emissive: '#136b75' }),
      Object.freeze({ color: '#dcfbff', ratio: 0.18 }),
    ]),
    iceType: 'crushed',
    garnish: 'umbrella',
    flavor: Object.freeze({ sweet: 4, sour: 3, strong: 3, fresh: 5 }),
    tastingNote: '无边泳池同款蒂芙尼微光酒体，海盐蓝橙配碎冰，举杯拍照全岛最靓！',
    kickLabel: '海岛微醺 +24%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'liuzhou_suanye_gt',
    name: '柳州酸嘢金汤力',
    enName: 'Liuzhou Suanye G&T',
    category: 'fast',
    tag: '龙城灵魂',
    price: 98,
    abv: 20,
    drunkDelta: 22,
    tipsyDelta: 22,
    sips: 3,
    isFlaming: false,
    glassType: 'highball',
    layers: Object.freeze([
      Object.freeze({ color: '#e57c2d', ratio: 0.36 }),
      Object.freeze({ color: '#f7c552', ratio: 0.38 }),
      Object.freeze({ color: '#fff3c4', ratio: 0.26 }),
    ]),
    iceType: 'cubed',
    garnish: 'salt_rim',
    flavor: Object.freeze({ sweet: 3, sour: 5, strong: 3, fresh: 5 }),
    tastingNote: '非遗柳州酸嘢梅子露撞上干金酒与梅粉盐边，酸爽解腻，越喝越上头！',
    kickLabel: '龙城特调 +22%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'classic_mojito',
    name: '经典莫吉托',
    enName: 'Classic Mojito',
    category: 'fast',
    tag: '清爽蹦迪',
    price: 68,
    abv: 12,
    drunkDelta: 16,
    tipsyDelta: 16,
    sips: 3,
    isFlaming: false,
    glassType: 'highball',
    layers: Object.freeze([
      Object.freeze({ color: '#58d48e', ratio: 0.38 }),
      Object.freeze({ color: '#cef7df', ratio: 0.62 }),
    ]),
    iceType: 'crushed',
    garnish: 'mint',
    flavor: Object.freeze({ sweet: 3, sour: 4, strong: 2, fresh: 5 }),
    tastingNote: '手拍薄荷与青柠碎冰配白朗姆，清爽轻盈，一边吹柳江晚风一边热舞！',
    kickLabel: '轻盈微醺 +16%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'pina_colada',
    name: '巴厘青椰林飘香',
    enName: 'Bali Pina Colada',
    category: 'fast',
    tag: '天然椰壳杯',
    price: 78,
    abv: 11,
    drunkDelta: 15,
    tipsyDelta: 15,
    sips: 3,
    isFlaming: false,
    glassType: 'coconut',
    layers: Object.freeze([
      Object.freeze({ color: '#ffe585', ratio: 0.35 }),
      Object.freeze({ color: '#fff8e0', ratio: 0.65 }),
    ]),
    iceType: 'crushed',
    garnish: 'pineapple',
    flavor: Object.freeze({ sweet: 5, sour: 2, strong: 2, fresh: 4 }),
    tastingNote: '鲜椰乳与黄金凤梨在手工椰壳杯中绵密融合，泳池漂浮必拿度假单品！',
    kickLabel: '椰风微醺 +15%',
    unlockLevel: 1,
  }),
  Object.freeze({
    id: 'honey_lemon_sober',
    name: '冰镇蜂蜜醒酒水',
    enName: 'Chilled Honey Sober Shot',
    category: 'fast',
    tag: '一口秒醒',
    price: 38,
    abv: 0,
    drunkDelta: -65,
    tipsyDelta: -65,
    sips: 1,
    isFlaming: false,
    glassType: 'highball',
    layers: Object.freeze([
      Object.freeze({ color: '#f2b830', ratio: 0.35 }),
      Object.freeze({ color: '#fff4ad', ratio: 0.65 }),
    ]),
    iceType: 'cubed',
    garnish: 'lime',
    flavor: Object.freeze({ sweet: 4, sour: 4, strong: 1, fresh: 5 }),
    tastingNote: '冰透山花蜂蜜配鲜榨青柠，一口灌下去瞬间驱散天旋地转，再战三百回合！',
    kickLabel: '一口秒醒 -65%',
    unlockLevel: 1,
  }),
]);

/**
 * 神龙套免费领香槟（不在主 Tab 1 购买，通过全岛巡游香槟塔 [F] 免费领！）
 */
export const SHENLONG_FREE_FLUTE = Object.freeze({
  id: 'shenlong_gold_flute',
  name: '神龙套·流金香槟',
  enName: 'Shenlong Ace Gold Champagne',
  category: 'shenlong_reward',
  tag: '全员免费蹭酒',
  price: 0,
  abv: 14,
  drunkDelta: 22,
  tipsyDelta: 22,
  sips: 2,
  isFlaming: false,
  isChampagne: true,
  glassType: 'flute',
  layers: Object.freeze([
    Object.freeze({ color: '#f2be38', ratio: 0.45, emissive: '#6e4e08' }),
    Object.freeze({ color: '#fff0a8', ratio: 0.55, emissive: '#5c490c' }),
  ]),
  iceType: 'none',
  garnish: 'glow_stir',
  flavor: Object.freeze({ sweet: 3, sour: 2, strong: 3, fresh: 5 }),
  tastingNote: '神龙套大哥请客的顶级流金香槟，气泡细密如星河，举杯自带大佬排面！',
  kickLabel: '免费蹭酒 +22%',
  unlockLevel: 1,
});

export const BAR_COCKTAILS = Object.freeze([...BAR_FAST_DRINKS, SHENLONG_FREE_FLUTE]);

export const BAR_COCKTAIL_MAP = Object.freeze(
  BAR_COCKTAILS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, Object.create(null))
);

/**
 * 3 档神龙套全场 VIP 排面巡游套餐（主菜单 Tab 2）
 */
export const SHENLONG_PACKAGES = Object.freeze([
  Object.freeze({
    id: 'gold_champagne_6',
    tier: 1,
    name: '流金香槟6瓶套',
    enName: 'Gold Champagne 6-Bottle Suite',
    badge: 'VIP 排面',
    price: 1800,
    bottleCount: 6,
    paradeDurationSec: 18,
    freeFlutes: 12,
    towerTtlSec: 45,
    accentColor: '#f5c451',
    bannerSubtitle: '6 瓶金箔香槟冰皇托盘进场 · 仙女棒冷烟花巡游',
    perks: Object.freeze([
      '6 瓶金箔黑桃香槟冰皇托盘 3D 巡游 (18s)',
      '巡游队手持冷焰火仙女棒护送至卡座',
      '生成 45s 免费香槟塔 · 全员可领 12 杯流金香槟',
    ]),
  }),
  Object.freeze({
    id: 'bali_tower_18',
    tier: 2,
    name: '巴厘星海香槟塔·18瓶',
    enName: 'Bali Starlight 18-Bottle Pyramid',
    badge: '全场聚焦',
    price: 6800,
    bottleCount: 18,
    paradeDurationSec: 24,
    freeFlutes: 24,
    towerTtlSec: 45,
    accentColor: '#38e8df',
    bannerSubtitle: '3 层流光香槟金字塔 + 18 瓶黑桃金箔 · 全岛追光与主舞台喷火',
    perks: Object.freeze([
      '3 层发光水晶香槟塔 + 18 瓶金箔香槟花车巡游 (24s)',
      '全岛激光追光锁定 + 主舞台同步喷火冷烟花',
      '生成 45s 星海香槟塔 · 全员可领 24 杯流金香槟',
    ]),
  }),
  Object.freeze({
    id: 'liujiang_dragon_36',
    tier: 3,
    name: '百里柳江·至尊神龙套·36瓶',
    enName: 'Liujiang Supreme Golden Dragon 36',
    badge: '全岛至尊',
    price: 18800,
    bottleCount: 36,
    paradeDurationSec: 45,
    freeFlutes: 40,
    towerTtlSec: 45,
    accentColor: '#ccf73a',
    bannerSubtitle: '36 瓶至尊黑桃神龙金车降临萝卜洲 · 全岛激光爆闪 + 全员免费畅饮！',
    perks: Object.freeze([
      '36 瓶发光黑桃香槟 + 雕塑级金龙 LED 战车盛大巡游',
      '触发全岛超级激光矩阵 + 6 管主舞台烈焰喷射 + 顶栏全服播报',
      '45s 至尊金龙展台 · 全岛玩家免费抢 40 杯流金香槟',
    ]),
  }),
]);

export const SHENLONG_PACKAGE_MAP = Object.freeze(
  SHENLONG_PACKAGES.reduce((acc, p) => {
    acc[p.id] = p;
    return acc;
  }, Object.create(null))
);

/**
 * 6 首俱乐部实时电音派对曲风（Dual-Deck Pioneer DJ Simulator & BarClubMusicEngine 共用）
 */
export const CLUB_MUSIC_TRACKS = Object.freeze([
  Object.freeze({
    id: 'sunset_tropical',
    name: '巴厘落日 Tropical',
    title: '巴厘落日 Tropical House',
    shortTitle: '巴厘落日',
    enName: 'Bali Sunset Tropical House',
    genre: 'Tropical House',
    bpm: 118,
    musicalKey: 'Am',
    accentColor: '#ff9642',
    accentHex: '#ff9642',
    energy: 3,
    vibe: '海风马林巴 + 暖阳合成器，傍晚微醺最治愈',
    description: '海风马林巴与温暖热带拨弦，落日时分最丝滑的开场律动',
  }),
  Object.freeze({
    id: 'savaya_edm',
    name: 'Savaya 主舞台电音',
    title: 'Savaya 主舞台 Big Room',
    shortTitle: 'Savaya 电音',
    enName: 'Savaya Mainstage Big Room EDM',
    genre: 'Big Room EDM',
    bpm: 128,
    musicalKey: 'Fm',
    accentColor: '#38f2e6',
    accentHex: '#38f2e6',
    energy: 5,
    vibe: '重低音底鼓 + 炸裂 Supersaw，蓄力 DROP 全岛起飞',
    description: '重低音四拍底鼓与高能 Supersaw 主旋律，炸裂主舞台必备',
  }),
  Object.freeze({
    id: 'midnight_afro',
    name: '深夜律动 Afro House',
    title: '深夜律动 Afro House',
    shortTitle: '深夜 Afro',
    enName: 'Midnight Island Afro House',
    genre: 'Afro House',
    bpm: 122,
    musicalKey: 'Cm',
    accentColor: '#ccf73a',
    accentHex: '#ccf73a',
    energy: 4,
    vibe: '部落鼓点 + 迷幻深低音，无边泳池午夜灵魂摇摆',
    description: '深沉部落原木鼓点与迷幻低音线，无边泳池午夜灵魂摇摆',
  }),
  Object.freeze({
    id: 'cantopop_funk',
    name: '复古港乐 Funk Remix',
    title: '复古港乐 Funk Remix',
    shortTitle: '港乐 Funk',
    enName: 'Retro Cantopop Funk Club',
    genre: 'Cantopop Funk',
    bpm: 115,
    musicalKey: 'Gm',
    accentColor: '#ff6ca8',
    accentHex: '#ff6ca8',
    energy: 3,
    vibe: '霓虹电贝斯 + 复古合成铜管，龙城老铁全员跟唱',
    description: '弹性 Slap 贝斯与霓虹合成铜管，复古派对全场跟唱神曲',
  }),
  Object.freeze({
    id: 'cyber_acid',
    name: '百里柳江 Acid Rave',
    title: '百里柳江 Acid Rave',
    shortTitle: '柳江 Acid',
    enName: 'Liujiang Cyber Acid Rave',
    genre: 'Acid Rave',
    bpm: 132,
    musicalKey: 'Dm',
    accentColor: '#a855f7',
    accentHex: '#a855f7',
    energy: 5,
    vibe: '303 酸性滤波器嘶鸣 + 132 BPM 硬核推进，深夜狂欢核弹',
    description: '经典 TB-303 酸性滤波器扫频配 132 BPM 高速节拍，直接拉爆全场尖叫',
  }),
  Object.freeze({
    id: 'future_bass',
    name: '落日星海 Future Bass',
    title: '落日星海 Future Bass',
    shortTitle: '星海 Bass',
    enName: 'Sunset Starlight Future Bass',
    genre: 'Future Bass',
    bpm: 125,
    musicalKey: 'Em',
    accentColor: '#38bdf8',
    accentHex: '#38bdf8',
    energy: 4,
    vibe: '律动抖动和弦 + 璀璨钟琴分解，浪漫与炸场兼得',
    description: '宽广情绪化颤音和弦与璀璨高频钟琴，跨江夜景下的星海狂想',
  }),
]);

export const CLUB_MUSIC_TRACK_MAP = Object.freeze(
  CLUB_MUSIC_TRACKS.reduce((acc, t) => {
    acc[t.id] = t;
    return acc;
  }, Object.create(null))
);

/**
 * 8 枚 Pioneer 风格 RGB 实机采样打击垫（热键 1–8，0 系统 Emoji）
 */
export const DJ_SAMPLER_PADS = Object.freeze([
  Object.freeze({ id: 'airhorn', key: '1', label: '电音气喇叭', shortLabel: '气喇叭', color: '#ff5252', hypeGain: 10 }),
  Object.freeze({ id: 'laser_zap', key: '2', label: '激光扫射', shortLabel: '激光', color: '#38f2e6', hypeGain: 12 }),
  Object.freeze({ id: 'vinyl_scratch', key: '3', label: '黑胶搓盘', shortLabel: '搓盘', color: '#ccf73a', hypeGain: 9 }),
  Object.freeze({ id: 'snare_roll', key: '4', label: '军鼓滚奏', shortLabel: '滚鼓', color: '#ff9e42', hypeGain: 14 }),
  Object.freeze({ id: 'pyro_boom', key: '5', label: '舞台烈焰', shortLabel: '喷火', color: '#ff6b2c', hypeGain: 16 }),
  Object.freeze({ id: 'hands_up', key: '6', label: '举手齐跳', shortLabel: '举手', color: '#f472b6', hypeGain: 13 }),
  Object.freeze({ id: 'crowd_clap', key: '7', label: '全场齐拍', shortLabel: '齐拍', color: '#fbbf24', hypeGain: 11 }),
  Object.freeze({ id: 'mega_drop', key: '8', label: '蓄力核爆 DROP', shortLabel: '核爆DROP', color: '#a855f7', hypeGain: 24 }),
]);

export const DJ_SAMPLER_PAD_MAP = Object.freeze(
  DJ_SAMPLER_PADS.reduce((acc, p) => {
    acc[p.id] = p;
    return acc;
  }, Object.create(null))
);

/**
 * 4 档主控 Beat FX 效果器模式
 */
export const DJ_FX_MODES = Object.freeze([
  Object.freeze({ id: 'echo', label: '节拍回声 Echo', shortLabel: 'ECHO', color: '#38f2e6', desc: '按当前 BPM 同步延时的空间回声尾音' }),
  Object.freeze({ id: 'stutter', label: '切片断音 Stutter', shortLabel: 'STUTTER', color: '#ccf73a', desc: '高速门控切拍制造电音机械跳动感' }),
  Object.freeze({ id: 'reverb', label: '宏大混响 Reverb', shortLabel: 'REVERB', color: '#38bdf8', desc: '海岛露天体育场级宽广空气混响' }),
  Object.freeze({ id: 'riser', label: '蓄力扫频 Riser', shortLabel: 'RISER', color: '#ff6b2c', desc: '高通共鸣拉升 + 噪音爬坡，为 DROP 攒满张力' }),
]);

export const DJ_FX_MODE_MAP = Object.freeze(
  DJ_FX_MODES.reduce((acc, m) => {
    acc[m.id] = m;
    return acc;
  }, Object.create(null))
);

/**
 * 5 阶段爆笑醉酒物理曲线（0..100）
 */
export const TIPSY_STAGES = Object.freeze([
  Object.freeze({ stage: 0, min: 0, max: 24, label: '清醒', subLabel: '步履稳健，随时准备上头', color: '#38d2cf', vignetteAlpha: 0 }),
  Object.freeze({ stage: 1, min: 25, max: 54, label: '上头微醺', subLabel: '晚风有点甜，节奏刚刚好', color: '#ccf73a', vignetteAlpha: 0.16 }),
  Object.freeze({ stage: 2, min: 55, max: 84, label: '彻底喝嗨', subLabel: '走路自带 S 形飘移 + 自动飙醉话', color: '#ff9e42', vignetteAlpha: 0.34 }),
  Object.freeze({ stage: 3, min: 85, max: 99, label: '断片边缘', subLabel: '天旋地转！再来一口就泳池火烈鸟见', color: '#ff4d6d', vignetteAlpha: 0.52 }),
  Object.freeze({ stage: 4, min: 100, max: 100, label: '泳池火烈鸟醒来', subLabel: '昨晚断片太嗨，已被好友抬进无边泳池', color: '#f484a6', vignetteAlpha: 0.65 }),
]);

/**
 * 20 条爆笑柳州×巴厘醉酒头顶胡话（0 系统 Emoji）
 */
export const DRUNK_BANTER_LINES = Object.freeze([
  '我没醉！是萝卜洲这座岛自己在晃！',
  '老板！再开一打神龙套，记在柳江大桥账上！',
  '谁把无边泳池的水换成莫吉托了，好香啊！',
  'DJ 兄弟别停！这首 Drop 我能原地蹦到明天！',
  '刚才那杯蓝焰 B-52，把我螺蛳粉的魂都烧醒了！',
  '老铁别扶我，我走直线呢——你看这个 S 弯多标准！',
  '今晚萝卜洲的风，都是 42 度龙舌兰味的！',
  '谁再说我吹牛，待会骰盅局我直接叫八个六！',
  '这盏激光灯怎么长了两个头，还在跟我眨眼？',
  '干了这杯酸嘢金汤力，明早我们一起去嗦头汤粉！',
  '兄弟！你这杯神龙香槟真甜，我替你再蹭一杯！',
  '我跟你说，我醒着的时候从来不跳这么野的舞！',
  '灯塔怎么转起来了？哦，原来是我自己在转圈！',
  '不要叫代驾，待会我游泳横渡百里柳江回去！',
  '再来一口火焰龙舌兰，今晚我就是百里柳江舞王！',
  '刚才那个叫斋的别跑，把那杯 B-52 罚酒干了！',
  '我觉得粉红火烈鸟泳圈一直在对我招手……',
  '谁偷喝了我半杯长岛冰茶？哦，是我自己三秒炫完的！',
  '全场目光向我看齐！今晚消费由我隔壁这位大哥买单！',
  '巴厘岛算什么，我们柳州萝卜洲才是世界夜店中心！',
]);

/**
 * 3 位毒舌/豪爽摇骰盅吹牛拼酒 NPC
 */
export const BAR_DICE_NPCS = Object.freeze([
  Object.freeze({
    id: 'alin',
    name: '豪爽柳州妹·阿琳',
    shortName: '阿琳',
    title: '五星街骰王',
    accentColor: '#ff6ca8',
    bluffBias: 0.34,
    challengeThreshold: 0.24,
    openingLine: '来都来了别怂啊，今晚谁输谁一口闷蓝焰 B-52！',
    bidLines: Object.freeze([
      '我直接加码，怂什么！',
      '少跟我装深沉，这把肯定有！',
      '姐闭着眼睛摇都比你大！',
    ]),
    challengeLines: Object.freeze([
      '吹过头了吧你！给我开盅！',
      '我不信！全场开他，准备喝火焰酒！',
    ]),
    winLines: Object.freeze([
      '哈哈抓个正着！这杯蓝焰 B-52 赶紧一口闷！',
      '小样还跟我装，柳州妹的直觉从来不骗人！',
    ]),
    loseLines: Object.freeze([
      '嘶……算你狠！这杯蓝焰我一口干了，下把赢回来！',
      '哎呀叫高了一丢丢，罚酒我认！再来！',
    ]),
  }),
  Object.freeze({
    id: 'laochen',
    name: '冷面算牌手·老陈',
    shortName: '老陈',
    title: '概率猎手',
    accentColor: '#38e8df',
    bluffBias: 0.12,
    challengeThreshold: 0.34,
    openingLine: '桌面二十颗骰子，你的微表情已经暴露你的点数了。',
    bidLines: Object.freeze([
      '按数学期望，这个数刚刚好。',
      '稳健加注，压力交给你。',
      '叫斋破飞，别想靠 1 点混过去。',
    ]),
    challengeLines: Object.freeze([
      '概率低于三成，逻辑不成立——开盅。',
      '你在虚张声势。开他。',
    ]),
    winLines: Object.freeze([
      '精确命中期望值。请享用你的烈焰罚酒。',
      '概率从不说谎，干杯。',
    ]),
    loseLines: Object.freeze([
      '小概率事件发生了……这杯罚酒我喝。',
      '有意思，居然真被你凑齐了。',
    ]),
  }),
  Object.freeze({
    id: 'ahao',
    name: '微醺喜剧人·阿豪',
    shortName: '阿豪',
    title: '气氛组之神',
    accentColor: '#ccf73a',
    bluffBias: 0.48,
    challengeThreshold: 0.18,
    openingLine: '兄弟别看我眼睛红了，我摇骰盅全靠玄学第六感！',
    bidLines: Object.freeze([
      '全桌肯定遍地都是这个点，信我！',
      '喝嗨了不管那么多，直接往上怼！',
      '这一盅我感觉能出豹子，跟不跟？',
    ]),
    challengeLines: Object.freeze([
      '兄弟你吹得比柳江风还大！开你！',
      '我不信我不信！揭盖见真章！',
    ]),
    winLines: Object.freeze([
      '哈哈哈玄学显灵！来来来，帮他点上蓝焰！',
      '我就说吧，今晚运气全在我阿豪这边！',
    ]),
    loseLines: Object.freeze([
      '完了完了真喝上头了！干了这杯我就去抱火烈鸟！',
      '哇这都能有这么多？我服了，先干为敬！',
    ]),
  }),
]);

export const BAR_DICE_NPC_MAP = Object.freeze(
  BAR_DICE_NPCS.reduce((acc, n) => {
    acc[n.id] = n;
    return acc;
  }, Object.create(null))
);

export const DICE_TAUNT_PRESETS = Object.freeze([
  '别装了，你盅里全是散点！',
  '敢不敢再加两个？我等你开！',
  '这把稳得很，准备一口闷 B-52 吧！',
  '叫斋破飞，看你还怎么吹！',
  '手抖了吧，今晚谁也别想清醒走出去！',
]);

// ---------------------------------------------------------------------------
// 公共查询与辅助函数
// ---------------------------------------------------------------------------

export function getCocktailById(id) {
  if (!id) return null;
  const key = String(id).trim();
  if (BAR_COCKTAIL_MAP[key]) return BAR_COCKTAIL_MAP[key];
  // 兼容旧版 Phase 1 酒单 ID 映射到最接近快饮
  if (key === 'bali_lime_soda' || key === 'virgin_pina_mojito') return BAR_COCKTAIL_MAP.classic_mojito;
  if (key === 'liujiang_sunset_fizz' || key === 'aperol_spritz' || key === 'tequila_sunrise' || key === 'sunset_starburst') {
    return BAR_COCKTAIL_MAP.flaming_tequila;
  }
  if (key === 'gin_tonic' || key === 'dry_martini') return BAR_COCKTAIL_MAP.liuzhou_suanye_gt;
  if (key === 'old_fashioned' || key === 'negroni' || key === 'whiskey_sour' || key === 'espresso_martini') {
    return BAR_COCKTAIL_MAP.b52_flaming_shot;
  }
  if (key === 'bauhinia_lychee_tea' || key === 'pink_lady') return BAR_COCKTAIL_MAP.bali_sapphire;
  return null;
}

export function getCocktailsByCategory(category = 'fast') {
  if (category === 'all' || category === 'fast') return BAR_FAST_DRINKS;
  return BAR_COCKTAILS.filter((c) => c.category === category);
}

export function getShenlongPackageById(id) {
  if (!id) return null;
  return SHENLONG_PACKAGE_MAP[String(id).trim()] || null;
}

export function getClubMusicTrackById(id) {
  if (!id) return CLUB_MUSIC_TRACKS[0];
  return CLUB_MUSIC_TRACK_MAP[String(id).trim()] || CLUB_MUSIC_TRACKS[0];
}

export function getDjSamplerPadById(id) {
  if (!id) return null;
  return DJ_SAMPLER_PAD_MAP[String(id).trim()] || null;
}

export function getDjFxModeById(id) {
  if (!id) return null;
  return DJ_FX_MODE_MAP[String(id).trim()] || null;
}

export function getTipsyStage(drunkLevel = 0) {
  const val = Math.max(0, Math.min(100, Number(drunkLevel) || 0));
  for (let i = TIPSY_STAGES.length - 1; i >= 0; i--) {
    if (val >= TIPSY_STAGES[i].min) return TIPSY_STAGES[i];
  }
  return TIPSY_STAGES[0];
}

export function pickRandomDrunkBanter(excludeText = '') {
  if (DRUNK_BANTER_LINES.length === 0) return '今晚萝卜洲太嗨了！';
  const candidates = DRUNK_BANTER_LINES.filter((t) => t !== excludeText);
  const pool = candidates.length > 0 ? candidates : DRUNK_BANTER_LINES;
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---------------------------------------------------------------------------
// 正宗中式酒吧摇骰盅吹牛（「飞 / 叫斋破飞」1 点万能）纯规则引擎
// ---------------------------------------------------------------------------

/**
 * 统计全场所有骰盅中符合目标点数的总颗数：
 * - 非斋局（zhaiMode === false 且 face !== 1）：点数 1 作为万能「飞」点数计入！
 * - 斋局（zhaiMode === true 或 face === 1）：1 不再万能，仅统计精确等于 face 的颗数！
 */
export function evaluateLiarDiceCount(allDice, face, zhaiMode = false) {
  const target = Math.max(1, Math.min(6, Math.floor(Number(face) || 1)));
  const isZhai = Boolean(zhaiMode || target === 1);
  let total = 0;
  const list = Array.isArray(allDice) ? allDice : [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (Array.isArray(item)) {
      for (let j = 0; j < item.length; j++) {
        const d = Math.floor(Number(item[j]) || 0);
        if (d === target || (!isZhai && d === 1)) total++;
      }
    } else {
      const d = Math.floor(Number(item) || 0);
      if (d === target || (!isZhai && d === 1)) total++;
    }
  }
  return total;
}

export { getMinValidDiceCount, isValidDiceBid };

/**
 * 骰盅 NPC 性格化博弈决策器（真实计算自己盅内手牌 + 剩余未知骰子期望，混合豪爽/算牌/喜剧性格！）
 */
export function computeNpcDiceAction({
  npcId = 'alin',
  ownDice = [2, 3, 4, 5, 6],
  totalDice = 20,
  currentBid = null,
} = {}) {
  const npc = BAR_DICE_NPC_MAP[npcId] || BAR_DICE_NPCS[0];
  const myDice = Array.isArray(ownDice) ? ownDice : [];
  const unknownDice = Math.max(0, totalDice - myDice.length);

  const countOwn = (face, isZhai) => evaluateLiarDiceCount(myDice, face, isZhai);

  // 估算某叫点成立的真实概率（正态近似，零重计算）
  const estimateProb = (count, face, isZhai) => {
    const mine = countOwn(face, isZhai);
    const need = count - mine;
    if (need <= 0) return 0.99;
    if (need > unknownDice) return 0.01;
    const p = isZhai || face === 1 ? 1 / 6 : 2 / 6;
    const mean = unknownDice * p;
    const std = Math.max(0.65, Math.sqrt(unknownDice * p * (1 - p)));
    const z = (need - 0.5 - mean) / std;
    // Logistic 近似 Phi(-z)
    return 1 / (1 + Math.exp(1.7 * z));
  };

  // 1) 若已有上家叫点，先判断是否抓包「开他！」
  if (currentBid && currentBid.count) {
    const curZhai = currentBid.zhai;
    const probTrue = estimateProb(currentBid.count, currentBid.face, curZhai);
    const mustChallenge = currentBid.count >= totalDice;
    const jitter = (Math.random() - 0.5) * 0.08;
    if (mustChallenge || probTrue < npc.challengeThreshold + jitter) {
      const line = npc.challengeLines[Math.floor(Math.random() * npc.challengeLines.length)];
      return { action: 'challenge', line };
    }
  }

  // 2) 从所有合法候选叫点中挑出最优（实牌 + 性格适度虚张声势）
  const candidates = [];

  for (let face = 1; face <= 6; face++) {
    const zhaiOptions = face === 1 ? [true] : [false, true];
    for (let zi = 0; zi < zhaiOptions.length; zi++) {
      const z = zhaiOptions[zi];
      // A dry bid needs a stronger hand when a flight is also available.
      if (currentBid && !currentBid.zhai && z && face !== 1 && countOwn(face, true) < 2) continue;
      const minC = getMinValidDiceCount(currentBid, totalDice, face, z);
      for (let extra = 0; extra <= 1; extra++) {
        const c = minC + extra;
        if (c > totalDice) continue;
        const cand = { count: c, face, zhai: z };
        if (!isValidDiceBid(currentBid, cand, totalDice)) continue;
        const prob = estimateProb(c, face, z);
        // 性格加权：bluffBias 高的 NPC 敢喊更高或跳 1 颗施压
        const bluffBonus = extra === 1 ? npc.bluffBias * 0.22 : 0;
        const ownBoost = countOwn(face, z) * 0.06;
        const score = prob + ownBoost + bluffBonus + (Math.random() - 0.5) * 0.14;
        candidates.push({ cand, prob, score });
      }
    }
  }

  if (candidates.length === 0) {
    const line = npc.challengeLines[Math.floor(Math.random() * npc.challengeLines.length)];
    return { action: 'challenge', line };
  }

  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0];
  // 若最优候选的成立率实在低到离谱且当前已有叫点，果断改开他！
  if (currentBid && chosen.prob < 0.14 && Math.random() > npc.bluffBias) {
    const line = npc.challengeLines[Math.floor(Math.random() * npc.challengeLines.length)];
    return { action: 'challenge', line };
  }

  const line = npc.bidLines[Math.floor(Math.random() * npc.bidLines.length)];
  return {
    action: 'bid',
    bid: chosen.cand,
    line,
  };
}
