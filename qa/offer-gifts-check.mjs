// 段位额外礼物 / 七色花瓣逐周礼物 的纯数据层回归。
import { RANK_SEASONS, CHALLENGE_BY_ID } from '../app/data/challenges.js';
import { claimTier, evaluateChallenge } from '../app/core/challenge-core.js';

const WEEK_MS = 7 * 86400000;
const ok = [];
const fail = [];
const check = (name, cond, detail = '') => (cond ? ok : fail).push(name + (detail ? ' :: ' + detail : ''));

function blankData() {
  return {
    sessions: [],
    tasks: [],
    garden: {
      collection: [],
      challenges: { completed: {}, records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 },
    },
  };
}
function addSession(data, start, min, id) {
  data.sessions.push({
    id: id || ('s' + data.sessions.length), start, end: start + min * 60000,
    min, kind: 'focus', taskId: null, taskTitle: '', taskTag: '',
  });
}

// ---- 1. 段位奖励数据：II/III +3、V/VI +5、VII/VIII +7，I/IV 不变 ----
const expectBonus = { I: 0, II: 3, III: 3, IV: 0, V: 5, VI: 5, VII: 7, VIII: 7 };
for (const season of RANK_SEASONS) {
  for (const [tierId, bonus] of Object.entries(expectBonus)) {
    if (tierId === '0') continue;
    const reward = season.tiers.find(t => t.id === tierId)?.reward;
    check('rank ' + season.id + ' ' + tierId + ' bonus=' + bonus,
      reward && Number(reward.bonusGift || 0) === bonus,
      JSON.stringify(reward));
  }
}

// ---- 2. 段位 claim：植物附带礼物、礼物档直接合并 ----
{
  const now = new Date(2026, 8, 25, 12, 0, 0).getTime(); // C 赛季内
  const data = blankData();
  const start = new Date(2026, 8, 2, 8, 0, 0).getTime();
  let left = 25000;
  for (let i = 0; left > 0; i += 1) {
    const min = Math.min(1440, left);
    addSession(data, start + i * 86400000, min, 'rank' + i);
    left -= min;
  }
  const season = evaluateChallenge('rank', data, now).season;
  check('rank current season C', season && season.id === 'C', season && season.id);

  const results = {};
  for (const id of ['II', 'V', 'VI', 'VII', 'VIII']) {
    results[id] = claimTier(data, 'rank', id, now);
  }
  check('rank claim all ok', Object.values(results).every(r => r.ok), JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.reason || 'ok']))));
  const pending = data.garden.challenges.pending;
  const plants = pending.filter(p => p.kind === 'plant');
  const gifts = pending.filter(p => p.kind === 'gift');
  check('rank plant rewards 4', plants.length === 4, String(plants.length));
  check('rank bonus gifts 3+5+17+7+7', gifts.map(g => g.giftCount).sort((a, b) => a - b).join(',') === '3,5,7,7,17', gifts.map(g => g.giftCount).join(','));
  check('rank VI gift 12+5=17', gifts.some(g => g.giftCount === 17), gifts.map(g => g.giftCount).join(','));
  check('rank record VI giftCount 17', data.garden.challenges.records['rank:2026-C:VI'].giftCount === 17,
    String(data.garden.challenges.records['rank:2026-C:VI'].giftCount));
}

// ---- 3. 七色花瓣：7 个累计周档，前 6 周礼物 2/2/4/4/6/6，第 7 周彩虹花 ----
{
  const def = CHALLENGE_BY_ID.get('seven-petals');
  check('seven tiers 7', def.tiers.length === 7, String(def.tiers.length));
  check('seven rewards gifts',
    def.tiers.slice(0, 6).map(t => t.reward.type + ':' + t.reward.count).join(',') === 'gift:2,gift:2,gift:4,gift:4,gift:6,gift:6',
    def.tiers.slice(0, 6).map(t => t.reward.type + ':' + t.reward.count).join(','));
  check('seven last rainbow', def.tiers[6].reward.type === 'plant' && def.tiers[6].reward.speciesId === 'special_彩虹花');

  const now = Date.now();
  const currentWeek = new Date(now);
  currentWeek.setHours(0, 0, 0, 0);
  const day = currentWeek.getDay();
  currentWeek.setDate(currentWeek.getDate() + (day === 0 ? -6 : 1 - day));
  const base = currentWeek.getTime() - 7 * WEEK_MS;
  const data = blankData();
  data.garden.challenges.records['seven-petals:once:state'] = { startedAt: base };
  for (let i = 0; i < 7; i += 1) {
    const w = def.weeks[i];
    addSession(data, base + i * WEEK_MS + 12 * 3600000, Math.round(w.hours * 60), 'w' + i);
  }
  const evalNow = base + 7 * WEEK_MS - 3600000;
  const overview = evaluateChallenge('seven-petals', data, evalNow);
  check('seven completed 7', overview.value === 7, String(overview.value));

  const claimed = {};
  for (let i = 1; i <= 6; i += 1) claimed['W' + i] = claimTier(data, 'seven-petals', 'W' + i, evalNow);
  check('seven W1-6 claim ok', Object.values(claimed).every(r => r.ok), JSON.stringify(Object.fromEntries(Object.entries(claimed).map(([k, v]) => [k, v.reason || 'ok']))));
  const giftCounts = data.garden.challenges.pending.filter(p => p.kind === 'gift').map(p => p.giftCount);
  check('seven weekly gifts 2,2,4,4,6,6', giftCounts.join(',') === '2,2,4,4,6,6', giftCounts.join(','));
  const w7 = claimTier(data, 'seven-petals', 'W7', evalNow);
  check('seven W7 plant ok', w7.ok && w7.tier.reward.type === 'plant' && w7.tier.reward.speciesId === 'special_彩虹花');
  check('seven W7 no extra gift', data.garden.challenges.pending.filter(p => p.kind === 'gift').length === 6,
    String(data.garden.challenges.pending.filter(p => p.kind === 'gift').length));
}

// ---- 4. 旧存档迁移：旧总档 I 已领，则 W7 视作已领，不重复发彩虹花 ----
{
  const def = CHALLENGE_BY_ID.get('seven-petals');
  const now = Date.now();
  const currentWeek = new Date(now);
  currentWeek.setHours(0, 0, 0, 0);
  const day = currentWeek.getDay();
  currentWeek.setDate(currentWeek.getDate() + (day === 0 ? -6 : 1 - day));
  const base = currentWeek.getTime() - 7 * WEEK_MS;
  const data = blankData();
  data.garden.challenges.records['seven-petals:once:state'] = { startedAt: base };
  data.garden.challenges.records['seven-petals:once:I'] = { status: 'claimed', tierId: 'I', speciesId: 'special_彩虹花' };
  for (let i = 0; i < 7; i += 1) addSession(data, base + i * WEEK_MS + 12 * 3600000, Math.round(def.weeks[i].hours * 60), 'L' + i);
  const overview = evaluateChallenge('seven-petals', data, base + 7 * WEEK_MS - 3600000);
  const w7 = overview.tiers.find(t => t.id === 'W7');
  check('legacy seven W7 claimed', w7 && w7.claimed === true && w7.claimable === false, JSON.stringify({ claimed: w7 && w7.claimed, claimable: w7 && w7.claimable }));
  const retry = claimTier(data, 'seven-petals', 'W7', base + 7 * WEEK_MS - 3600000);
  check('legacy seven no duplicate', retry.ok === false && retry.reason === 'already', retry.reason);
}

const total = ok.length + fail.length;
console.log(JSON.stringify({ ok: fail.length === 0, passed: ok.length, total, failures: fail }, null, 2));
if (fail.length) process.exitCode = 1;
