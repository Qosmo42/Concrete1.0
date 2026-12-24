// 挑战中心的数据定义：只描述规则，不直接依赖 UI 或 store。
// 第一轮先把 10 类挑战的门槛、奖励和周期定义下来，后续面板直接读这里。
// 段位奖励按赛季 A/B/C/D 分别配置；其余挑战按文档规则固定。

export const RANK_SEASON_IDS = Object.freeze(['A', 'B', 'C', 'D']);

const RANK_NAMES = Object.freeze({
  '0': '专注菜鸟',
  I: '专注小白',
  II: '专注新人',
  III: '专注能手',
  IV: '专注管家',
  V: '专注老手',
  VI: '专注专家',
  VII: '专注冠军',
  VIII: '专注之王',
});

// 门槛按小时配置，这里统一换成分钟：0 / 45 / 90 / 135 / 180 / 225 / 270 / 337.5 / 405 小时。
// 段位不再设保底保护：换季统一下调 5 个段位等级，最低回到段位 0。
const RANK_THRESHOLDS = Object.freeze({
  '0': 0,
  I: 2700,
  II: 5400,
  III: 8100,
  IV: 10800,
  V: 13500,
  VI: 16200,
  VII: 20250,
  VIII: 24300,
});

const giftReward = (count, bonusGift = 0) => Object.freeze({
  type: 'gift',
  count: Math.max(0, Math.round(count)),
  bonusGift: Math.max(0, Math.round(bonusGift)),
});
const plantReward = (speciesId, bonusGift = 0) => Object.freeze({
  type: 'plant',
  speciesId,
  bonusGift: Math.max(0, Math.round(bonusGift)),
});

// A/B 的 I/IV/VI 是礼物；C 的 VI 改发圣代树；D 的 VI 是木制玩具国。
const RANK_REWARDS = Object.freeze({
  A: Object.freeze({
    I: giftReward(3),
    II: plantReward('special_黑森林蛋糕', 3),
    III: plantReward('special_巧克力草莓蛋糕', 3),
    IV: giftReward(7),
    V: plantReward('special_巧克力棉花糖', 5),
    VI: plantReward('fairy_蓝花楹精灵', 5),
    VII: plantReward('special_独角兽树', 7),
    VIII: plantReward('special_仙树', 7),
  }),
  B: Object.freeze({
    I: giftReward(3),
    II: plantReward('special_提拉米苏', 3),
    III: plantReward('special_女巫菇', 3),
    IV: giftReward(7),
    V: plantReward('fairy_天竺葵精灵', 5),
    VI: giftReward(12, 5),
    VII: plantReward('special_星珊瑚', 7),
    VIII: plantReward('special_凤凰木', 7),
  }),
  C: Object.freeze({
    I: giftReward(3),
    II: plantReward('special_抹茶红豆蛋糕', 3),
    III: plantReward('special_蓝莓蛋糕', 3),
    IV: giftReward(7),
    V: plantReward('special_石蒜', 5),
    VI: plantReward('special_圣代树', 5),
    VII: plantReward('special_圣光树', 7),
    VIII: plantReward('special_太空树', 7),
  }),
  D: Object.freeze({
    I: giftReward(3),
    II: plantReward('special_樱桃芝士蛋糕', 3),
    III: plantReward('special_柠檬蛋糕', 3),
    IV: giftReward(7),
    V: plantReward('special_草莓戚风蛋糕', 5),
    VI: plantReward('special_木制玩具国', 5),
    VII: plantReward('special_夜影树', 7),
    VIII: plantReward('special_许愿树', 7),
  }),
});

function rankTiers(seasonId) {
  const rewards = RANK_REWARDS[seasonId];
  return Object.freeze(Object.keys(RANK_THRESHOLDS).map((id) => Object.freeze({
    id,
    label: id === '0' ? '段位 0' : '段位 ' + id,
    name: RANK_NAMES[id],
    threshold: RANK_THRESHOLDS[id],
    unit: 'minutes',
    // 段位门槛按小时展示（337.5 这种半小时门槛要原样显示成 337.5 小时）
    display: 'hours',
    reward: id === '0' ? null : rewards[id],
  })));
}

export const RANK_SEASONS = Object.freeze([
  Object.freeze({ id: 'A', label: '赛季 A', start: [3, 2], end: [5, 31], crossYear: false, tiers: rankTiers('A') }),
  Object.freeze({ id: 'B', label: '赛季 B', start: [6, 1], end: [8, 31], crossYear: false, tiers: rankTiers('B') }),
  Object.freeze({ id: 'C', label: '赛季 C', start: [9, 1], end: [11, 30], crossYear: false, tiers: rankTiers('C') }),
  Object.freeze({ id: 'D', label: '赛季 D', start: [12, 1], end: [3, 1], crossYear: true, tiers: rankTiers('D') }),
]);

const SEVEN_PETAL_WEEKS = Object.freeze([
  Object.freeze({ color: '红色', hours: 7, gift: 2 }),
  Object.freeze({ color: '橙色', hours: 10.5, gift: 2 }),
  Object.freeze({ color: '黄色', hours: 14, gift: 4 }),
  Object.freeze({ color: '绿色', hours: 17.5, gift: 4 }),
  Object.freeze({ color: '青色', hours: 21, gift: 6 }),
  Object.freeze({ color: '蓝色', hours: 24.5, gift: 6 }),
  Object.freeze({ color: '紫色', hours: 28, gift: 0 }),
]);

const tier = (id, label, threshold, unit, reward, extra = {}) => Object.freeze({
  id, label, threshold, unit, reward, ...extra,
});

// 14 类挑战。rank 不直接列 tiers，评估时按当前赛季取 RANK_SEASONS 里对应的一套。
export const CHALLENGE_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: 'rank',
    name: '段位赛',
    short: '段位',
    period: 'season',
    metric: { kind: 'rank-minutes' },
    seasons: RANK_SEASONS,
  }),
  Object.freeze({
    id: 'seven-petals',
    name: '集齐七色花瓣',
    short: '七色花瓣',
    period: 'once',
    metric: { kind: 'weekly-sequence' },
    weeks: SEVEN_PETAL_WEEKS,
    tiers: Object.freeze(SEVEN_PETAL_WEEKS.map((w, i) => {
      const last = i === SEVEN_PETAL_WEEKS.length - 1;
      return tier(
        'W' + (i + 1),
        '第 ' + (i + 1) + ' 周 · ' + w.color,
        i + 1,
        'weeks',
        last ? plantReward('special_彩虹花') : giftReward(w.gift),
        { weeks: SEVEN_PETAL_WEEKS, weekIndex: i + 1, weekColor: w.color },
      );
    })),
  }),
  Object.freeze({
    id: 'catalog',
    name: '图鉴收集家',
    short: '图鉴',
    period: 'once',
    metric: { kind: 'catalog' },
    tiers: Object.freeze([
      tier('I', '图鉴收集家 I', 50, 'species', plantReward('special_达达雕像')),
      tier('II', '图鉴收集家 II', 100, 'species', plantReward('special_森林精灵')),
      tier('III', '图鉴收集家 III', 150, 'species', plantReward('special_绿球')),
    ]),
  }),
  Object.freeze({
    id: 'four-oaks',
    name: '收集四色橡树',
    short: '四色橡树',
    period: 'once',
    metric: Object.freeze({
      kind: 'catalog-subset',
      speciesIds: Object.freeze(['spring_粉橡树', 'summer_橡树', 'autumn_黄橡树', 'winter_蓝橡树']),
    }),
    tiers: Object.freeze([
      tier('I', '四色橡树', 4, 'species', plantReward('special_紫橡树')),
    ]),
  }),
  Object.freeze({
    id: 'night-owl',
    name: '夜猫子学习',
    short: '夜猫子',
    period: 'year',
    window: Object.freeze({ months: [7, 8], startHour: 18, endHour: 5 }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '夜猫子学习 I', 60 * 60, 'minutes', plantReward('special_水精灵')),
      tier('II', '夜猫子学习 II', 120 * 60, 'minutes', plantReward('special_幽灵树')),
      tier('III', '夜猫子学习 III', 180 * 60, 'minutes', plantReward('special_水珍珠')),
    ]),
  }),
  Object.freeze({
    id: 'money',
    name: '钱多多',
    short: '钱多多',
    period: 'year',
    window: Object.freeze({ months: [1, 2] }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '钱多多 I', 3888, 'minutes', plantReward('special_金元宝盆')),
      tier('II', '钱多多 II', 5888, 'minutes', plantReward('special_中华竹')),
      tier('III', '钱多多 III', 8888, 'minutes', plantReward('special_发财树')),
    ]),
  }),
  Object.freeze({
    id: 'cumulative',
    name: '累计专注',
    short: '累计专注',
    period: 'once',
    metric: { kind: 'focus-days' },
    tiers: Object.freeze([
      tier('I', '累计专注 I', 5 * 31, 'days', plantReward('special_五月蛋糕树')),
      tier('II', '累计专注 II', 6 * 31, 'days', plantReward('special_六月蛋糕树')),
      tier('III', '累计专注 III', 7 * 31, 'days', plantReward('special_七月蛋糕树')),
      tier('IV', '累计专注 IV', 8 * 31, 'days', plantReward('special_八月蛋糕树')),
      tier('V', '累计专注 V', 9 * 31, 'days', plantReward('special_九月蛋糕树')),
      tier('VI', '累计专注 VI', 10 * 31, 'days', plantReward('special_十月蛋糕树')),
      tier('VII', '累计专注 VII', 11 * 31, 'days', plantReward('special_十一月蛋糕树')),
      tier('VIII', '累计专注 VIII', 12 * 31, 'days', plantReward('special_十二月蛋糕树')),
    ]),
  }),
  Object.freeze({
    id: 'early-bird',
    name: '早起之鸟',
    short: '早起之鸟',
    period: 'year',
    window: Object.freeze({ months: [4, 5], startHour: 5, endHour: 12 }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '早起之鸟 I', 60 * 60, 'minutes', plantReward('special_许愿花')),
      tier('II', '早起之鸟 II', 90 * 60, 'minutes', plantReward('special_星空树')),
      tier('III', '早起之鸟 III', 150 * 60, 'minutes', plantReward('special_金翅膀')),
    ]),
  }),
  Object.freeze({
    id: 'halloween',
    name: '万圣节',
    short: '万圣节',
    period: 'year',
    window: Object.freeze({ start: [10, 21], end: [11, 3] }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '万圣节', 21 * 60, 'minutes', plantReward('special_幽灵菇')),
    ]),
  }),
  Object.freeze({
    id: 'earth-day',
    name: '地球日',
    short: '地球日',
    period: 'year',
    window: Object.freeze({ start: [4, 11], end: [4, 24] }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '地球日 I', 17.5 * 60, 'minutes', plantReward('special_地球日树')),
      tier('II', '地球日 II', 31.5 * 60, 'minutes', plantReward('special_星球守护者')),
    ]),
  }),
  Object.freeze({
    id: 'mid-autumn',
    name: '中秋节',
    short: '中秋节',
    period: 'year',
    window: Object.freeze({ start: [9, 14], end: [9, 27] }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '中秋节 I', 15 * 60, 'minutes', plantReward('special_月饼树')),
      tier('II', '中秋节 II', 30 * 60, 'minutes', plantReward('special_云月树')),
    ]),
  }),
  Object.freeze({
    id: 'christmas',
    name: '圣诞节',
    short: '圣诞节',
    period: 'year',
    window: Object.freeze({ start: [12, 15], end: [12, 28] }),
    metric: { kind: 'window-minutes' },
    tiers: Object.freeze([
      tier('I', '圣诞节 I', 12 * 60, 'minutes', plantReward('special_冬日香料')),
      tier('II', '圣诞节 II', 20 * 60, 'minutes', plantReward('special_巧克力雪境')),
      tier('III', '圣诞节 III', 30 * 60, 'minutes', plantReward('special_霜愿树')),
    ]),
  }),
  Object.freeze({
    id: 'monthly-lucky',
    name: '月专注，月幸运',
    short: '月幸运',
    period: 'year',
    window: Object.freeze({ months: [10, 11] }),
    metric: { kind: 'window-sessions' },
    tiers: Object.freeze([
      tier('I', '月专注', 90, 'sessions', plantReward('special_灯笼花')),
      tier('II', '月幸运', 180, 'sessions', plantReward('special_姜饼乐园')),
    ]),
  }),
  Object.freeze({
    id: 'streak',
    name: '朝朝暮暮 周而复始',
    short: '朝朝暮暮',
    period: 'once',
    metric: { kind: 'best-streak' },
    tiers: Object.freeze([
      tier('I', '朝朝暮暮 I', 31, 'days', giftReward(5)),
      tier('II', '朝朝暮暮 II', 62, 'days', plantReward('special_糖果树')),
      tier('III', '朝朝暮暮 III', 93, 'days', giftReward(8)),
      tier('IV', '朝朝暮暮 IV', 124, 'days', plantReward('special_布谷鸟钟')),
      tier('V', '朝朝暮暮 V', 155, 'days', giftReward(12)),
      tier('VI', '朝朝暮暮 VI', 186, 'days', plantReward('special_Lumine')),
    ]),
  }),
]);

export const CHALLENGE_BY_ID = new Map(CHALLENGE_DEFINITIONS.map((def) => [def.id, def]));

// 挑战内容说明：卡面用 summary 一行说清目标，详情页用 content 展开统计口径与玩法。
export const CHALLENGE_CONTENT = Object.freeze({
  rank: Object.freeze({
    summary: '按赛季累计专注分钟晋级；换季统一下调 5 个段位等级，最低段位 0；达到 VIII 后每再专注 9 小时加 1 份每日礼物，无上限。',
    content: '只统计当前赛季内的有效专注分钟；达到门槛后回到挑战中心领取对应档位奖励。新赛季开始时，按上赛季最终段位统一下调 5 个段位等级，最低回到段位 0；段位 0 和新玩家不参与继承。例如上季 VIII → 本季 III、上季 V → 本季 0。继承段位视为已达成，可领取对应档位奖励，再继续向上累计。达到段位 VIII 后，本赛季每再累计 9 小时专注，就额外获得 1 份每日礼物，不占每日礼物次数，也没有份数上限。',
  }),
  'seven-petals': Object.freeze({
    summary: '每周完成一种颜色的专注目标，连续 7 周集齐花瓣。',
    content: '从开始的那一周起，每周一刷新目标：红 7 小时、橙 10.5 小时、黄 14 小时、绿 17.5 小时、青 21 小时、蓝 24.5 小时、紫 28 小时。某色没完成就把同一色顺延到下一周重试，已完成颜色保留，不回到第一色；连续完成 7 色即可领取七彩花。',
  }),
  catalog: Object.freeze({
    summary: '收集图鉴里的植物，达到 50 / 100 / 150 种。',
    content: '按已解锁的植物种类计数，同一物种种多株只算 1 种。达到 50 / 100 / 150 种后，分别在挑战中心领取达达雕像、森林精灵、绿球。紫橡树不在这里，改由「收集四色橡树」发放。',
  }),
  'four-oaks': Object.freeze({
    summary: '集齐粉、绿、黄、蓝四色橡树，解锁紫橡树。不限时间。',
    content: '把春日粉橡树、夏日橡树、秋日黄橡树、冬日蓝橡树都种成一次即可，按图鉴里已解锁的物种判断；不限时间，凑齐那天回挑战中心领取紫橡树。四色橡树本身仍按各自季节的种子概率抽。',
  }),
  'night-owl': Object.freeze({
    summary: '每年 7–8 月，18:00 到次日 5:00 的专注时长累计，共三档 60 / 120 / 180 小时。',
    content: '只统计 7 月 1 日–8 月 31 日之间的专注：在 18:00–次日 05:00 这个时段内开始的，或者在这个时段内结束的，整段专注都算有效，不再按落在窗口里的分钟切。三档分别累计 60 / 120 / 180 小时，依次领取水精灵、幽灵树、水珍珠。',
  }),
  money: Object.freeze({
    summary: '每年 1–2 月累计专注，最高档 8888 分钟。',
    content: '只统计 1 月 1 日–2 月 28 日（闰年 29 日）的专注分钟，不要求连续。累计达到 3888 / 5888 / 8888 分钟，依次领取金元宝盆、中华竹、发财树。',
  }),
  cumulative: Object.freeze({
    summary: '累计有专注记录的天数，每 31 天折算一个月。',
    content: '当天至少有 1 条专注记录就算 1 天，不要求连续；每 31 天折算为 1 个月。达到 155 / 186 / 217 / 248 / 279 / 310 / 341 / 372 天，依次领取五月到十二月的蛋糕树。',
  }),
  'early-bird': Object.freeze({
    summary: '每年 4–5 月，5:00–12:00 的专注时长累计，共三档 60 / 90 / 150 小时。',
    content: '只统计 4 月 1 日–5 月 31 日之间的专注：在 05:00–12:00 这个时段内开始的，或者在这个时段内结束的，整段专注都算有效。三档分别累计 60 / 90 / 150 小时，依次领取许愿花、星空树、金翅膀。',
  }),
  halloween: Object.freeze({
    summary: '10 月 21 日–11 月 3 日累计 21 小时专注。',
    content: '活动窗口（10 月 21 日–11 月 3 日，共两周）内累计满 21 小时即可领取幽灵菇；窗口结束前没完成不保留进度，明年活动重新开始。',
  }),
  'earth-day': Object.freeze({
    summary: '4 月 11 日–24 日累计 17.5 / 31.5 小时。',
    content: '地球日窗口（4 月 11 日–24 日，共两周）内累计专注 17.5 小时可领取地球日树，累计 31.5 小时可再领取星球守护者；两档都按窗口内的有效专注分钟计算。',
  }),
  'mid-autumn': Object.freeze({
    summary: '9 月 14 日–27 日累计 15 / 30 小时专注。',
    content: '中秋窗口（9 月 14 日–27 日，共两周）内累计满 15 小时领取月饼树，累计 30 小时再领取云月树；窗口结束后未达成的进度不结转到下一年。',
  }),
  christmas: Object.freeze({
    summary: '12 月 15 日–28 日累计 12 / 20 / 30 小时专注。',
    content: '圣诞窗口（12 月 15 日–28 日，共两周）内累计满 12 / 20 / 30 小时，依次领取冬日香料、巧克力雪境、霜愿树；未开放时卡片会置灰，开放后才开始累计。',
  }),
  'monthly-lucky': Object.freeze({
    summary: '10–11 月完成 90 / 180 次专注，抽月幸运。',
    content: '只统计 10 月 1 日–11 月 30 日之间完成的专注次数，按次数不按分钟。完成 90 次领取灯笼花，完成 180 次再领取姜饼乐园。',
  }),
  streak: Object.freeze({
    summary: '历史最高连续专注天数，六档，最高档连续六个月（186 天）。',
    content: '每天至少有 1 条专注记录就算连续；断一天后从 1 重新累计，但历史最高纪录会保留。达到 31 / 62 / 93 / 124 / 155 / 186 天，依次领取 5 份礼物、糖果树、8 份礼物、布谷鸟钟、12 份礼物、Lumine。',
  }),
});

