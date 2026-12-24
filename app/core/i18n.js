// 中英双语运行时：界面文字全部先按中文写死，这里在渲染后做一次对照替换。
// 为什么不去改每个模块的字符串：13 个页面、上万条文案，逐条包 t() 既容易漏，
// 也会把业务代码搅乱。这里统一按「文本节点 + 可翻译属性」翻译，模块不用感知语言。
//
// 规则优先级：精确词条 → 模板规则（带数字/变量的句子）→ 分隔符分段替换。
// 任何一步失败就保留原文，绝不产出半中半英的残句。
import { PLANTS, STAGE_NAMES, SEASONS, GARDEN_KINDS } from '../data/plants.js';
import { UI_DICT } from '../i18n/dict.ui.js';
import { MODULE_DICT } from '../i18n/dict.modules.js';
import { PAGE_DICT } from '../i18n/dict.pages.js';
import { PLANT_DESC } from '../i18n/data.plants.js';
import { TAROT_CARDS, RANKS } from '../data/tarot.js';
import { TAROT_MAJOR_EN, TAROT_SUIT_EN, TAROT_RANK_EN } from '../i18n/data.tarot.js';
import { CHALLENGE_CONTENT } from '../data/challenges.js';
import { CHALLENGE_EN } from '../i18n/data.challenges.js';
import { BANKS } from '../data/corpus.js';
import { CORPUS_EN } from '../i18n/data.corpus.js';

export const LANGS = ['zh', 'en'];
const LANG_KEY = 'yantu.lang';

let currentLang = 'zh';
let observer = null;
const scheduled = new Set();
let rafId = 0;

// 精确词条：多份字典合并，后写的覆盖先写的（方便分模块维护）
const MAP = Object.assign({}, UI_DICT, MODULE_DICT, PAGE_DICT);

// 数据层自带的英文名：植物名、季节、生长阶段、花园类型
const DATA_MAP = (() => {
  const m = Object.create(null);
  for (const p of PLANTS) {
    if (p && p.name && p.en) m[p.name] = p.en;
  }
  for (const s of SEASONS) {
    if (s && s.name) m[s.name] = { 春: 'Spring', 夏: 'Summer', 秋: 'Autumn', 冬: 'Winter', 特殊: 'Special' }[s.name] || s.name;
  }
  const stageEn = { 种子: 'Seed', 发芽: 'Sprout', 幼苗: 'Seedling', 展叶: 'Leafing', 抽枝: 'Branching', 花苞: 'Bud', 开花: 'Bloom' };
  for (const s of STAGE_NAMES) if (stageEn[s]) m[s] = stageEn[s];
  for (const k of Object.values(GARDEN_KINDS)) {
    const en = { 花草花园: 'Flower Garden', 溪畔花圃: 'Creekside Bed', 树木花园: 'Tree Garden', 树林花园: 'Grove' }[k.name];
    if (en) m[k.name] = en;
  }
  // 186 条植物简介：单独维护在 data.plants.js，键与 desc 原文逐字一致
  Object.assign(m, PLANT_DESC);
  // 塔罗：大阿卡纳走词条；小阿卡纳按 tarot.js 同一套规则拼英文，键仍是拼出来的中文原句
  m['大阿卡纳'] = 'Major Arcana';
  m['小阿卡纳'] = 'Minor Arcana';
  Object.assign(m, { 火: 'Fire', 水: 'Water', 风: 'Air', 土: 'Earth' });
  for (const card of TAROT_CARDS) {
    if (card.suit === 'major') {
      const en = TAROT_MAJOR_EN[card.name];
      if (!en) continue;
      m[card.name] = en.name;
      m[card.keywords] = en.keywords;
      m[card.upright] = en.upright;
      m[card.reversed] = en.reversed;
      m[card.advice] = en.advice;
      continue;
    }
    const suit = TAROT_SUIT_EN[card.suitName];
    const rankZh = (RANKS.find(r => r.mark === card.symbol) || {}).name;
    const rank = TAROT_RANK_EN[rankZh];
    if (!suit || !rank) continue;
    m[card.suitName] = suit.name;
    m[card.name] = rank.name + ' of ' + suit.name;
    // 小阿卡纳读法：先讲这一阶的处境，再用牌组的语气补一句，比「A；B；C」顺
    const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
    m[card.keywords] = rank.keywords + ' · ' + suit.keywords;
    m[card.upright] = cap(rank.upright) + ' — ' + suit.upright + '.';
    m[card.reversed] = cap(rank.reversed) + ' — ' + suit.reversed + '.';
    m[card.advice] = cap(rank.advice) + ' — ' + suit.advice + '.';
  }
  // 挑战中心：段位名、七色、14 类挑战的名称与 summary/content
  Object.assign(m, CHALLENGE_EN.ranks, CHALLENGE_EN.colors, CHALLENGE_EN.names);
  for (const id of Object.keys(CHALLENGE_CONTENT)) {
    const zh = CHALLENGE_CONTENT[id];
    const en = CHALLENGE_EN.content[id];
    if (!zh || !en) continue;
    m[zh.summary] = en.summary;
    m[zh.content] = en.content;
  }
  // 语料库：按 group + 下标对齐取中文原句做键（多出来的英文自动忽略）
  for (const group of Object.keys(CORPUS_EN)) {
    for (const slot of Object.keys(CORPUS_EN[group])) {
      const zhList = (BANKS[group] || {})[slot] || [];
      CORPUS_EN[group][slot].forEach((en, i) => {
        if (typeof en === 'string' && zhList[i]) m[zhList[i]] = en;
      });
    }
  }
  return m;
})();

const CJK = /[\u4e00-\u9fa5]/;

// ---------- 模板规则 ----------
// 每条：[正则, 替换串或函数]。只处理「带变量的一句话」，纯静态词条走 MAP。
const RULES = [
  // 时长 / 数量
  [/^(\d+)\s*分钟$/, '$1 min'],
  [/^(\d+)\s*小时$/, '$1 h'],
  [/^(\d+)\s*小时\s*(\d+)\s*分$/, '$1 h $2 min'],
  [/^(\d+)\s*秒$/, '$1 s'],
  [/^(\d+)\s*个$/, '$1'],
  [/^(\d+)\s*条$/, '$1'],
  [/^(\d+)\s*次$/, '$1'],
  [/^(\d+)\s*种$/, '$1'],
  [/^(\d+)\s*天$/, '$1 d'],
  [/^(\d+)\s*页$/, '$1 pages'],
  [/^(\d+)\s*格$/, '$1 plots'],
  [/^(\d+)\s*株$/, '$1 plants'],
  [/^共\s*(\d+)\s*个$/, '$1 total'],
  [/^还有\s*(\d+)\s*天$/, 'in $1 days'],
  [/^已过\s*(\d+)\s*天$/, '$1 days ago'],
  [/^第\s*(\d+)\s*[周轮次天]$/, 'No. $1'],
  [/^(\d+)\s*\/\s*(\d+)\s*[天日]$/, '$1/$2'],
  // 日期时间
  [/^(\d{1,2})\s*月\s*(\d{1,2})\s*日$/, (m) => MONTH_EN[Number(m[1]) - 1] + ' ' + m[2]],
  [/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日$/, (m) => MONTH_EN[Number(m[2]) - 1] + ' ' + m[3] + ', ' + m[1]],
  [/^星期([一二三四五六日天])$/, (m) => ({ 一: 'Mon', 二: 'Tue', 三: 'Wed', 四: 'Thu', 五: 'Fri', 六: 'Sat', 日: 'Sun', 天: 'Sun' })[m[1]] || m[0]],
  [/^周([一二三四五六日天])$/, (m) => ({ 一: 'Mon', 二: 'Tue', 三: 'Wed', 四: 'Thu', 五: 'Fri', 六: 'Sat', 日: 'Sun', 天: 'Sun' })[m[1]] || m[0]],
  // 英文下 weekdayCN() 直接返回 Mon…Sun，调用处的「周」前缀在这里去掉
  [/^周\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/, '$1'],
  // 计时块与记录里的组合句
  [/^暂停\s*(\d+)\s*分钟$/, 'paused $1 min'],
  [/^暂停\s*(\d+)\s*次$/, 'paused $1×'],
  [/^中途暂停$/, 'Paused'],
  [/^中途$/, 'Paused'],
  // 标签 + 数字的统计句（例：进行中 2 / 进行中 2 个）
  [/^(进行中|未完成|今天|明天|已完成|今日完成|本周|本月|累计|待办)\s*(\d+)\s*个?$/, (m) => (MAP[m[1]] || m[1]) + ' ' + m[2]],
  // 数字 + 量词 + 名词（例：4 个番茄 / 3 株植物 / 12 条任务）
  [/^(\d+)\s*个番茄$/, '$1 pomodoros'],
  [/^(\d+)\s*个任务$/, '$1 tasks'],
  [/^(\d+)\s*条任务$/, '$1 tasks'],
  [/^(\d+)\s*条记录$/, '$1 records'],
  [/^(\d+)\s*株植物$/, '$1 plants'],
  [/^(\d+)\s*种植物$/, '$1 species'],
  [/^(\d+)\s*张卡片$/, '$1 cards'],
  [/^(\d+)\s*条连线$/, '$1 connectors'],
  [/^(\d+)\s*个页面$/, '$1 pages'],
  [/^(\d+)\s*个档位可领$/, '$1 tiers claimable'],
  [/^(\d+)\s*个番茄 \/ 目标$/, '$1 pomodoros / goal'],
  // 计时 / 图鉴 / 花园里的短句
  [/^(\d+)\s*分$/, '$1 min'],
  [/^(\d+)\s*张$/, '$1 cards'],
  [/^限时\s*(\d+)\s*天$/, '$1 days to finish'],
  [/^已摆\s*(\d+)\s*\/\s*(\d+)\s*株$/, 'Placed $1 / $2'],
  [/^(\d+)\s*个 \/ (\d+)\s*个 · 上下滚动选择$/, '$1 / $2 · scroll to pick'],
  [/^(\d+)\s*个 · 上下滚动选择$/, '$1 · scroll to pick'],
  [/^共\s*(\d+)\s*座(花草花园|溪畔花圃|树木花园|树林花园)，共用这一间仓库；拖到花园里种植，拖回这里收回$/,
    (m) => '$1 ' + (DATA_MAP[m[2]] || m[2]) + ' share this one warehouse; drag a plant in to plant it, drag it back to take it out.'],
  [/^共\s*(\d+)\s*株\s*·\s*已摆\s*(\d+)$/, (m) => 'Have ' + m[1] + ' · placed ' + m[2]],
  [/^(.+?)还空着$/, (m) => { const n = lookup(m[1]); return n ? n + ' is still empty' : null; }],
  [/^还没有收进图鉴的(花草|树木)。$/, (m) => 'No ' + (m[1] === '花草' ? 'plants' : 'trees') + ' from the catalog in here yet.'],
  // 图鉴汇总（例：共 186 种植物（含 58 种挑战奖励），已收集 0 种 · 累计 0 株。…）
  [/^共\s*(\d+)\s*种植物（含\s*(\d+)\s*种挑战奖励），已收集\s*(\d+)\s*种\s*·\s*累计\s*(\d+)\s*株。小森林里长成一棵，这里就多一格；仙子\s*(\d+)\s*株已并入特殊树木，不再单独成栏。$/,
    (m) => m[1] + ' species (incl. ' + m[2] + ' challenge rewards), ' + m[3] + ' collected · ' + m[4] + ' grown in total. Every plant raised in the forest fills another cell here; the ' + m[5] + ' pixie plants are merged into special trees.'],
  // 花园种植说明（两行，列/排数随花园变化）
  [/^种植格：(\d+)\s*列\s*×\s*(\d+)\s*排\s*=\s*(\d+)\s*格，六边形中间有 \+ 的是可种植位置；背景里的花丛和树林不铺格子。$/,
    (m) => 'Grid: ' + m[1] + ' columns × ' + m[2] + ' rows = ' + m[3] + ' cells. Hexes with a + can be planted; the bushes and trees in the background carry no grid.'],
  [/^操作：专注长成后植物先进仓库，再把仓库卡片拖到带 \+ 的格子里。$/,
    () => 'How: a grown plant goes to the warehouse first — then drag its card onto a cell with a +.'],
  // 日期区间（例：2026年12月21日 – 27日 / 2026 年 12 月 21 日 – 2027 年 1 月 3 日）
  [/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[–—-]\s*(\d{1,2})\s*日$/,
    (m) => MONTH_EN[Number(m[2]) - 1] + ' ' + m[3] + ' – ' + m[4] + ', ' + m[1]],
  [/^(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[–—-]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日$/,
    (m) => MONTH_EN[Number(m[2]) - 1] + ' ' + m[3] + ', ' + m[1] + ' – ' + MONTH_EN[Number(m[5]) - 1] + ' ' + m[6] + ', ' + m[4]],
  // 只有月份的坐标轴标签（例：7月 / 12月）
  [/^(\d{1,2})\s*月$/, (m) => MONTH_EN[Number(m[1]) - 1]],
  // 年份与半年（例：2026 年 / 下半年）
  [/^(\d{4})\s*年$/, '$1'],
  [/^上半年$/, 'H1'],
  [/^下半年$/, 'H2'],
  [/^(\d+)\s*天有记录$/, (m) => (Number(m[1]) === 1 ? '1 day tracked' : m[1] + ' days tracked')],
  [/^共\s*(\d+)\s*天$/, '$1 days total'],
  [/^共\s*([\d.]+)\s*h$/, '$1 h total'],
  [/^共\s*([\d.]+)\s*分钟$/, '$1 min total'],
  // 相对日期与序号（例：2 天前 / 第 1 株）
  [/^(\d+)\s*天前$/, '$1 days ago'],
  [/^第\s*(\d+)\s*株$/, 'No. $1'],
  [/^(\d+)\s*种 · 本花园\s*(\d+)\s*\/\s*(\d+)\s*株$/, (m) => m[1] + ' species · ' + m[2] + ' / ' + m[3] + ' in this garden'],
  // 花园页的动态汇总句（数字与仓库类型都在句子里，按模板替换）
  [/^共\s*(\d+)\s*种\s*·\s*(\d+)\s*株\s*·\s*长成会收进图鉴$/,
    (m) => m[1] + ' species · ' + m[2] + ' plants · grown ones join your Catalog'],
  [/^全图鉴共\s*(\d+)\s*种，已种\s*(\d+)\s*株。种下后按卡上的限时天数完成，超时会回到土里；收下这株后土地立刻空出来，可以接着种下一株。$/,
    (m) => 'The Catalog holds ' + m[1] + ' species, ' + m[2] + ' planted so far. Each card has its own deadline — miss it and the plant returns to the soil; once harvested the plot frees up for the next seed.'],
  [/^已摆\s*(\d+)\s*\/\s*(\d+)\s*株\s*·\s*(花草|树木)仓库共\s*(\d+)\s*株$/,
    (m) => 'Placed ' + m[1] + ' / ' + m[2] + ' · ' + (m[3] === '花草' ? 'plants' : 'trees') + ' warehouse: ' + m[4]],
  [/^已经收进图鉴，共\s*(\d+)\s*株。土地空出来了，可以接着种下一株。$/,
    (m) => 'Added to the Catalog — ' + m[1] + ' in total. The plot is free for the next seed.'],
  [/^挑战奖励已经长成，图鉴株数 \+1。今天的日常种子不受影响。$/,
    () => 'The challenge reward has grown — Catalog +1 plant. Today’s daily seed is unaffected.'],
  [/^在种\s*·\s*(.+)$/, (m) => { const s = trAny(m[1]); return s ? 'Growing · ' + s : null; }],
  [/^挑战奖励\s*·\s*在种$/, () => 'Challenge reward · growing'],
  [/^(\d{4})\s*年\s*(\d{1,2})\s*月$/, (m) => MONTH_EN[Number(m[2]) - 1] + ' ' + m[1]],
  // 风级（例：北风 2级）
  [/^(北|东北|东|东南|南|西南|西|西北)风\s*(\d+)\s*级$/, (m) => (MAP[m[1] + '风'] || m[1] + ' wind') + ' ' + m[2]],
  // 空气质量 / 紫外线等级（例：28 · 优 由分隔符分段处理，这里兜「空气优 28」）
  [/^空气(优|良|轻度污染|中度污染|重度污染|严重污染)\s*(\d+)$/, (m) => (MAP[m[1]] || m[1]) + ' ' + m[2]],
  // 更新于 + 时间（例：更新于 12月21日 10:10）
  [/^更新于\s*(.+)$/, (m) => { const r = lookup(m[1]); return r ? 'Updated at ' + r : null; }],
  // 设置页与任务页里带变量/引号的句子
  [/^当前在「(.+?)」$/, (m) => { const n = lookup(m[1]); return n ? 'In “' + n + '”' : null; }],
  [/^有\s*(\d+)\s*个过期任务已归档到「未完成」，可以切过去补做或删除$/,
    (m) => m[1] + ' overdue tasks moved to Unfinished — switch over to catch up or delete them.'],
  [/^今天已完成\s*(\d+)\s*个；重复任务可在上方撤销勾选，切到「已完成」也能撤销$/,
    (m) => m[1] + ' done today; uncheck repeating tasks above, or use Completed to undo.'],
  [/^「(.+?)」今天已完成，可在重复任务里撤销$/, (m) => '“' + m[1] + '” is done for today — undo it from repeating tasks.'],
  [/^目标\s*(\d+)\s*个番茄，已完成\s*(\d+)\s*个$/, (m) => 'Goal ' + m[1] + ' pomodoros, ' + m[2] + ' done'],
  // 设置页：分组编辑器与标签的带名字提示（名字本身是用户数据，译不出就整句留中文）
  [/^重命名分组「(.+?)」$/, (m) => { const n = lookup(m[1]); return n ? 'Rename group “' + n + '”' : null; }],
  [/^修改「(.+?)」的分组$/, (m) => { const n = lookup(m[1]); return n ? 'Change group of “' + n + '”' : null; }],
  [/^删掉「(.+?)」$/, (m) => { const n = lookup(m[1]); return n ? 'Delete “' + n + '”' : null; }],
  [/^上次备份：(.+?) · 共 (\d+) 份(?:（保留 (\d+) 天）)?$/,
    (m) => {
      const when = fmtStamp(m[1]);
      if (!when) return null;
      return 'Last backup: ' + when + ' · ' + m[2] + (Number(m[2]) === 1 ? ' file' : ' files') + (m[3] ? ' (kept ' + m[3] + ' days)' : '');
    }],
  [/^最近一份：(.+)$/, (m) => 'Latest: ' + m[1]],
  [/^共\s*(\d+)\s*个版本\s*·\s*在框内上下滚动查看更早的记录$/, (m) => m[1] + ' versions · scroll inside the box for older ones'],
  // 挑战档位（例：累计专注 VIII / 图鉴收集家 III / 第 1 周 · 红色 / 赛季 A）
  [/^第\s*(\d+)\s*周\s*·\s*(.+)$/, (m) => { const c = lookup(m[2]); return c ? 'Week ' + m[1] + ' · ' + c : null; }],
  [/^(.+?)\s+(VIII|VII|VI|IV|V|III|II|I)$/, (m) => { const b = lookup(m[1]); return b ? b + ' ' + m[2] : null; }],
  [/^赛季\s*([A-D])$/, 'Season $1'],
  [/^第\s*(\d+)\s*步$/, 'Step $1'],
  [/^(\d+(?:\.\d+)?)\s*小时$/, '$1 h'],
  // 挑战中心：按档位 / 抽奖 / 礼物队列拼出来的句子
  // 句子里的变量本身可能是组合串（如「段位 I · 专注小白」「1 周」），
  // 所以统一走 trAny：先查词条，再走分段，都没有且不含中文就原样保留（"0 min"）。
  [/^每日礼物\s*×\s*(\d+)$/, '$1 daily gifts'],
  [/^(.+?)\s+种子包\s*\+\s*每日礼物\s*×\s*(\d+)$/, (m) => {
    const who = trAny(m[1]);
    return who ? who + ' seed pack + ' + m[2] + ' daily gifts' : null;
  }],
  [/^每\s*(\d+)\s*小时\s*(\d+)\s*份每日礼物$/, (m) => m[2] + (Number(m[2]) === 1 ? ' daily gift' : ' daily gifts') + ' per ' + m[1] + ' h'],
  [/^种子包\s*\+\s*每日礼物\s*×\s*(\d+)$/, 'seed pack + $1 daily gifts'],
  [/^下一档\s*(.+)$/, (m) => { const v = trAny(m[1]); return v ? 'Next: ' + v : null; }],
  [/^距离「(.+?)」还差\s*(.+)$/, (m) => {
    const t = trAny(m[1]); const d = trAny(m[2]);
    return t && d ? d + ' to go to “' + t + '”' : null;
  }],
  [/^本赛季实际专注\s*(.+?)，达到\s*(.+?)\s*后开启$/, (m) => {
    const a = trAny(m[1]); const b = trAny(m[2]);
    return a && b ? a + ' of focus this season; opens at ' + b : null;
  }],
  [/^本期已结束 · 最终\s*(.+)$/, (m) => { const v = trAny(m[1]); return v ? 'Ended · final ' + v : null; }],
  [/^本期已结束 · 有\s*(\d+)\s*个档位可以领取$/, 'Ended · $1 tiers to claim'],
  [/^本期已结束 · 最终\s*(\d+)\s*个档位可领$/, 'Ended · $1 tiers to claim'],
  [/^本期已结束，明年\s*(\d+)\s*月\s*(\d+)\s*日再来$/, (m) => 'Ended — back on ' + MONTH_EN[Number(m[1]) - 1] + ' ' + m[2]],
  [/^已收\s*(\d+)\s*\/\s*(\d+)\s*档$/, '$1 / $2 claimed'],
  [/^(\d+)\s*份可领$/, '$1 claimable'],
  [/^(\d+)\s*项待处理$/, '$1 pending'],
  [/^空\s*([\d.]+)%$/, 'Empty $1%'],
  [/^当季已拥有花草\s*([\d.]+)%$/, 'Seasonal flowers $1%'],
  [/^当季已拥有树木\s*([\d.]+)%$/, 'Seasonal trees $1%'],
  [/^当日仙子\s*([\d.]+)%$/, 'Pixie of the day $1%'],
  [/^本期累计已抽\s*(\d+)\s*次$/, '$1 draws this event'],
  [/^已解锁仙子\s*(\d+)\s*\/\s*(\d+)$/, '$1 / $2 pixies unlocked'],
  [/^当前段位\s*(.+)$/, (m) => { const v = trAny(m[1]); return v ? 'Rank ' + v : null; }],
  [/^起始\s*(\d+)（上季未入段）$/, 'start $1 (no rank last season)'],
  [/^起始\s*(.+?)（上季\s*(.+?)掉 5 段，最低 0）$/, (m) => 'start ' + m[1] + ' (was ' + m[2] + ', down 5, floor 0)'],
  [/^已到段位 VIII，再专注\s*(.+?)\s*获得第 1 份$/, (m) => { const v = trAny(m[1]); return v ? 'At rank VIII; another ' + v + ' of focus earns the next' : null; }],
  [/^下一份还差\s*(.+)$/, (m) => { const v = trAny(m[1]); return v ? 'Next in ' + v : null; }],
  [/^已获\s*(\d+)\s*份$/, '$1 earned'],
  [/^已领\s*(\d+)\s*份$/, '$1 claimed'],
  [/^待领\s*(\d+)\s*份$/, '$1 pending'],
  [/^第\s*(\d+)\/(\d+)\s*份$/, '$1 / $2'],
  [/^打开第\s*(\d+)\/(\d+)\s*份$/, 'Open $1 / $2'],
  [/^第\s*(\d+)\s*份$/, '#$1'],
  [/^已领取「(.+?)」，种子包已存好$/, (m) => { const v = trAny(m[1]); return v ? 'Claimed “' + v + '” — the seed pack is stored' : null; }],
  [/^「(.+?)」种子包已经种下，开始浇水吧$/, (m) => { const v = trAny(m[1]); return v ? '“' + v + '” seed planted — time to water it' : null; }],
  // 天气建议句：变量是气温区间或天气描述（描述本身走词条，翻不出就整句留中文）
  [/^今天\s*(-?\d+)\s*[–—\-]\s*(-?\d+)\s*°，按体感增减衣物，早晚出门带件薄外套。$/,
    (m) => 'Today ' + m[1] + '–' + m[2] + '° — dress for how it feels, and take a light jacket for morning and evening.'],
  [/^当前(.+?)，出门前再看一眼实时天气就好。$/,
    (m) => { const c = lookup(m[1]); return c ? 'Currently ' + c + ' — check live weather before heading out.' : null; }],
  [/^当前(.+?)，路上留意天气变化，别让自己赶得太急。$/,
    (m) => { const c = lookup(m[1]); return c ? 'Currently ' + c + ' — watch the weather on the way; no need to rush.' : null; }],
  // 通用兜底：已词条化的前缀 + 数字（例：连续 12 → Streak 12）
  [/^([\u4e00-\u9fa5]{2,12})\s*(\d+)$/, (m) => (MAP[m[1]] ? MAP[m[1]] + ' ' + m[2] : null)],
];
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 「12月21日 10:39」这种带时刻的日期，给备份状态这类句子用 */
function fmtStamp(s) {
  const m = /^(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(\d{1,2}:\d{2})$/.exec(String(s).trim());
  if (!m) return null;
  return MONTH_EN[Number(m[1]) - 1] + ' ' + m[2] + ', ' + m[3];
}

// 分段替换用的键：只取 2 字以上的词条，长键优先，避免「专注」先吃掉「专注模式」
const PHRASE_KEYS = Object.keys(MAP).filter(k => k.length >= 2).sort((a, b) => b.length - a.length);
const SEP = /([：:·・，,；;、\-\u2014\u2013\/|｜（）()\[\]【】「」“”"''\s]+)/;

function lookup(core) {
  if (Object.prototype.hasOwnProperty.call(MAP, core)) return MAP[core];
  if (Object.prototype.hasOwnProperty.call(DATA_MAP, core)) return DATA_MAP[core];
  for (const [re, rep] of RULES) {
    const m = re.exec(core);
    if (!m) continue;
    const v = typeof rep === 'function' ? rep(m) : core.replace(re, rep);
    if (v != null) return v;
  }
  return null;
}

/**
 * 模板规则里套变量时用：变量本身可能还是「组合串」或纯英文数字。
 * 依次试 词条 → 分段 → 宽分段；都不行且不含中文就当已经是英文，原样返回。
 */
function trAny(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return '';
  const hit = lookup(s) || compose(s) || composeWide(s);
  if (hit) return hit;
  return CJK.test(s) ? null : s;
}

/**
 * 分段替换：把一句话按标点切成若干段，每段单独查词条；
 * 只有当「所有含中文的段都译出来了」才接受结果，否则整句保持原样。
 * 这样既能翻译「已开启：专注」，又不会把用户自己写的任务名翻成夹生英文。
 */
function compose(core) {
  const parts = core.split(SEP);
  let hit = 0;
  let waiting = 0;
  const out = [];
  for (const part of parts) {
    if (!CJK.test(part)) { out.push(part); continue; }
    const seg = lookup(part.trim());
    if (seg == null) {
      // 允许「数字 + 中文量词」这种半段，交给规则再试一次
      const rough = lookup(part.replace(/^\s+|\s+$/g, ''));
      if (rough == null) { waiting++; out.push(part); continue; }
      out.push(rough); hit++;
      continue;
    }
    out.push(seg);
    hit++;
  }
  if (!hit || waiting) return null;
  return out.join('');
}

/* 第二次分段：只按「·」这类强分隔符切，保留段内的空格。
   「2026 年 · 下半年 · 1 天有记录 · 共 410 h」这种表头，第一遍会被空格切碎成
   年/天/有记录 三个词，规则再也没机会命中；这里按强分隔符切，规则就能整段生效。 */
function composeWide(core) {
  const parts = core.split(/([·・|｜])/);
  if (parts.length < 3) return null;
  const out = [];
  let hit = 0;
  for (const part of parts) {
    const key = part.trim();
    if (!key || !CJK.test(key)) { out.push(part); continue; }
    const seg = lookup(key);
    if (seg == null) return null;
    // 保留原片段两端的空格，否则「a · b」会被粘成「a·b」
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(part);
    out.push(m[1] + seg + m[3]);
    hit++;
  }
  return hit ? out.join('') : null;
}


// 短语替换用的正则：把所有 2 字以上的词条拼成一条 alternation，按长度降序保证长词优先
const PHRASE_RE = PHRASE_KEYS.length
  ? new RegExp('(' + PHRASE_KEYS.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g')
  : null;

/** 兜底：句子是拼接出来的（例：已专注 3 小时 · 4 个番茄），逐词替换再收拾标点。
 *  只接受「一个中文字都不剩」的结果——半中半英比整句中文更像坏了。 */
function phraseReplace(core) {
  if (!PHRASE_RE) return null;
  let hit = 0;
  const out = core.replace(PHRASE_RE, (m) => {
    hit++;
    return MAP[m] != null ? MAP[m] : m;
  });
  if (!hit || out === core || CJK.test(out)) return null;
  return out;
}

/** 英文排版：全角标点转半角、去掉中文量词残留、压缩空格 */
function polish(s) {
  let out = String(s)
    .replace(/（/g, ' (').replace(/）/g, ') ')
    .replace(/：/g, ': ')
    .replace(/，/g, ', ')
    .replace(/；/g, '; ')
    .replace(/、/g, ', ')
    .replace(/「/g, '“').replace(/」/g, '”')
    .replace(/【/g, '[').replace(/】/g, ']')
    .replace(/～/g, '~')
    .replace(/(\d)\s*个(?=[\u4e00-\u9fa5]|\s|$)/g, '$1')
    .replace(/(\d)\s*条(?=[\u4e00-\u9fa5]|\s|$)/g, '$1')
    .replace(/\s+([,.;:!?)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+·\s+/g, ' · ')
    // 分段替换后常出现「NewRepeatTasks」这种黏在一起的词：英文里两个词的分界就是大小写交界
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  // “3 h 30 min”这种单位前后多余的逗号；只收拾千分位，别把「27, 2026」吃掉
  out = out.replace(/(\d)\s*,\s*(?=\d{3}\b)/g, '$1,');
  return out;
}

function translateCore(core) {
  if (!CJK.test(core)) return null;
  // 出口统一把关：结果里还剩中文就当作没翻成。
  // 以前出现过「进行中 0 个 · 今日完成 0 个」被规则拼成「Ongoing 0 · 今日完成 0」——
  // 半中半英比整句不翻更像 bug，宁可保留原文。
  const accept = (s) => (s == null || CJK.test(s)) ? null : polish(s);
  const exact = accept(lookup(core));
  if (exact != null) return exact;
  const comp = accept(compose(core));
  if (comp != null) return comp;
  const wide = accept(composeWide(core));
  if (wide != null) return wide;
  const ph = phraseReplace(core);
  if (ph != null && ph !== core) return accept(ph);
  return null;
}

/* 原文台账：翻译是就地改 DOM，切回中文时没有中文源码可再取一次，
   所以第一次改某个文本节点/属性时把原值记下来，切回中文按台账还原。
   Set 只用来遍历，WeakMap 存值——节点被模块回收后，下次还原会跳过并自然释放。 */
const TOUCHED_TEXT = new Set();
const ORIGINAL_TEXT = new WeakMap();
const TOUCHED_ATTR = new Set();
const ORIGINAL_ATTR = new WeakMap();

function translateTextNode(node) {
  const value = node.nodeValue;
  if (!value || !CJK.test(value)) return;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  if (!m) return;
  const out = translateCore(m[2]);
  if (out == null || out === m[2]) return;
  // 台账要每次翻译都重新登记：还原过一次的节点，原文还留在 WeakMap 里，
  // 但 Set 已清空——只按 has() 判断会导致第二次切英文后还原不回来。
  if (!ORIGINAL_TEXT.has(node)) ORIGINAL_TEXT.set(node, value);
  TOUCHED_TEXT.add(node);
  node.nodeValue = m[1] + out + m[3];
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'aria-description'];

function translateElement(el) {
  for (const name of ATTRS) {
    const v = el.getAttribute && el.getAttribute(name);
    if (!v || !CJK.test(v)) continue;
    const out = translateCore(v);
    if (out == null || out === v) continue;
    let map = ORIGINAL_ATTR.get(el);
    if (!map) {
      map = Object.create(null);
      ORIGINAL_ATTR.set(el, map);
    }
    if (map[name] == null) map[name] = v;
    TOUCHED_ATTR.add(el);
    el.setAttribute(name, out);
  }
}

/** 切回中文：按台账把改过的文本与属性还原成中文原文 */
function restoreOriginals() {
  for (const node of TOUCHED_TEXT) {
    if (!node.isConnected) continue;
    const orig = ORIGINAL_TEXT.get(node);
    if (orig != null && node.nodeValue !== orig) node.nodeValue = orig;
  }
  TOUCHED_TEXT.clear();
  for (const el of TOUCHED_ATTR) {
    if (!el.isConnected) continue;
    const map = ORIGINAL_ATTR.get(el);
    if (!map) continue;
    for (const name of Object.keys(map)) el.setAttribute(name, map[name]);
  }
  TOUCHED_ATTR.clear();
}

function skipped(node) {
  let p = node.nodeType === 1 ? node : node.parentElement;
  while (p && p !== document.body) {
    if (p.dataset && (p.dataset.i18nSkip === '1' || p.dataset.i18nSkip === '')) return true;
    if (p.getAttribute && p.getAttribute('data-i18n-skip') != null) return true;
    const tag = p.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return true;
    p = p.parentElement;
  }
  return false;
}

export function translateIn(root) {
  if (!root) return;
  if (root.nodeType === 3) {
    if (!skipped(root)) translateTextNode(root);
    return;
  }
  if (root.nodeType !== 1) return;
  if (skipped(root)) return;
  if (root.hasAttribute && ATTRS.some(a => root.hasAttribute(a))) translateElement(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 3) return skipped(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      if (n.nodeType === 1) {
        const tag = n.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return NodeFilter.FILTER_REJECT;
        if (n.hasAttribute('data-i18n-skip')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
      return NodeFilter.FILTER_REJECT;
    },
  });
  const batch = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) batch.push(n);
    else if (ATTRS.some(a => n.hasAttribute(a))) translateElement(n);
  }
  for (const t of batch) translateTextNode(t);
}

function flush() {
  rafId = 0;
  const roots = Array.from(scheduled);
  scheduled.clear();
  for (const r of roots) {
    if (!r || !r.isConnected) continue;
    try { translateIn(r); } catch (e) { /* 单点失败不影响其他节点 */ }
  }
}

function schedule(root) {
  if (currentLang !== 'en' || !root) return;
  scheduled.add(root.nodeType === 3 ? root.parentElement : root);
  if (rafId) return;
  rafId = requestAnimationFrame(flush);
}

/** 开始监听：动态渲染出来的文字也自动翻译 */
export function startTranslation() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    if (currentLang !== 'en') return;
    for (const rec of records) {
      if (rec.type === 'characterData') schedule(rec.target);
      else if (rec.type === 'attributes') schedule(rec.target);
      else for (const n of rec.addedNodes) if (n.nodeType === 1 || n.nodeType === 3) schedule(n);
    }
  });
  observer.observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ATTRS,
  });
}

export function normalizeLang(value) {
  return LANGS.includes(value) ? value : 'zh';
}

export function currentLangValue() {
  return currentLang;
}

export function isEnglish() {
  return currentLang === 'en';
}

/** 应用语言：写 html 属性，英文整页重译一次，中文按台账还原 */
export function applyLang(value) {
  const lang = normalizeLang(value);
  const prev = currentLang;
  currentLang = lang;
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.documentElement.dataset.lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* 忽略 */ }
  if (lang === 'en') {
    startTranslation();
    translateIn(document.body);
  } else if (prev === 'en') {
    // 只有「英文 → 中文」才需要还原：启动时本来就没有译文可撤
    restoreOriginals();
  }
  return lang;
}

/** 启动时读缓存语言：首屏就先按上次的语言上色 */
export function cachedLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (LANGS.includes(v)) return v;
  } catch (e) { /* 忽略 */ }
  return 'zh';
}

/** 供直接取词：t('专注')。模块里需要参与拼接的短词可以调它 */
export function t(zh) {
  const out = translateCore(String(zh == null ? '' : zh));
  return out == null ? zh : out;
}
