import { defaultData, normalizeData } from '../app/core/model.js';
import { bestFocusStreak } from '../app/core/selectors.js';
import { CHALLENGE_DEFINITIONS, RANK_SEASONS } from '../app/data/challenges.js';
import { plantById } from '../app/data/plants.js';
import {
  beginRewardPlant, challengeCenterOverview, claimTier, currentRankSeason, enqueueReward,
  evaluateChallenge, startWeeklySequence, takePendingReward,
} from '../app/core/challenge-core.js';

const checks = [];
const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail });

const at = (year, month, day, hour = 10) => new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
const sessions = (count, start, min = 25) => Array.from({ length: count }, (_, i) => ({
  kind: 'focus', start: start + i * 86400000, end: start + i * 86400000 + min * 60000, min, completed: true,
}));

check('defs-10', CHALLENGE_DEFINITIONS.length === 10, CHALLENGE_DEFINITIONS.length);
check('rank-seasons-4', RANK_SEASONS.length === 4);
check('rank-tiers-9', RANK_SEASONS.every((s) => s.tiers.length === 9));
check('rank-a-22-gifts', ['A', 'B', 'C'].every((id) => {
  const s = RANK_SEASONS.find((x) => x.id === id);
  return s.tiers.filter((t) => t.reward && t.reward.type === 'gift').reduce((n, t) => n + t.reward.count, 0) === 22;
}));
check('rank-d-10-gifts', RANK_SEASONS.find((s) => s.id === 'D').tiers
  .filter((t) => t.reward && t.reward.type === 'gift').reduce((n, t) => n + t.reward.count, 0) === 10);
check('all-reward-plants-exist', CHALLENGE_DEFINITIONS.every((def) => (def.tiers || []).every((t) => {
  if (!t.reward || t.reward.type !== 'plant') return true;
  return !!plantById(t.reward.speciesId);
})));

const streakData = { sessions: sessions(31, at(2026, 9, 1), 30) };
check('best-streak-31', bestFocusStreak(streakData) === 31, bestFocusStreak(streakData));

const rankNow = at(2026, 11, 22, 12);
const season = currentRankSeason(rankNow);
check('current-season-c', season && season.id === 'C' && season.key === '2026-C', season);

const rankData = defaultData();
rankData.sessions = Array.from({ length: 40 }, (_, i) => ({
  kind: 'focus', start: at(2026, 9, 1, 10) + i * 1000, end: at(2026, 9, 1, 10) + i * 1000 + 50 * 60000, min: 50, completed: true,
}));
const rank = evaluateChallenge('rank', rankData, rankNow);
check('rank-2000', rank.value === 2000, rank.value);
check('rank-i-claimable', rank.tiers.find((t) => t.id === 'I').claimable === true);
check('rank-0-no-reward', rank.tiers.find((t) => t.id === '0').reward === null
  && rank.tiers.find((t) => t.id === '0').claimable === false);
check('rank-ii-locked', rank.tiers.find((t) => t.id === 'II').achieved === false);

// 跨赛季边界的 session 只算落在窗口内的分钟，不能被整段吞掉或整段丢掉
const boundaryData = defaultData();
boundaryData.sessions = [
  { kind: 'focus', start: at(2026, 8, 31, 23), end: at(2026, 9, 1, 1), min: 120, completed: true },
  { kind: 'focus', start: at(2026, 9, 1, 9), end: at(2026, 9, 1, 11), min: 120, completed: true },
];
check('rank-boundary-clipping', evaluateChallenge('rank', boundaryData, rankNow).value === 180,
  evaluateChallenge('rank', boundaryData, rankNow).value);

// 时钟窗口活动：既只算 19:00–05:00 / 05:00–12:00，也只算活动月份
const nightData = defaultData();
nightData.sessions = [
  { kind: 'focus', start: at(2026, 7, 1, 20), end: at(2026, 7, 1, 21), min: 60, completed: true },
  { kind: 'focus', start: at(2026, 6, 30, 20), end: at(2026, 6, 30, 21), min: 60, completed: true },
  { kind: 'focus', start: at(2026, 7, 5, 4), end: at(2026, 7, 5, 6), min: 120, completed: true },
];
check('night-window-clipping', evaluateChallenge('night-owl', nightData, at(2026, 7, 15, 12)).value === 120,
  evaluateChallenge('night-owl', nightData, at(2026, 7, 15, 12)).value);

const earlyData = defaultData();
earlyData.sessions = [
  { kind: 'focus', start: at(2026, 4, 10, 6), end: at(2026, 4, 10, 8), min: 120, completed: true },
  { kind: 'focus', start: at(2026, 5, 5, 4), end: at(2026, 5, 5, 6), min: 120, completed: true },
];
check('early-window-clipping', evaluateChallenge('early-bird', earlyData, at(2026, 5, 15, 12)).value === 180,
  evaluateChallenge('early-bird', earlyData, at(2026, 5, 15, 12)).value);

const claimData = defaultData();
claimData.sessions = rankData.sessions;
const claimed = claimTier(claimData, 'rank', 'I', rankNow);
check('claim-rank-i', claimed.ok === true && claimed.queued && claimed.queued.kind === 'gift'
  && claimed.queued.giftCount === 3, claimed);
check('claim-twice-blocked', claimTier(claimData, 'rank', 'I', rankNow).reason === 'already');
check('pending-queue', Array.isArray(claimData.garden.challenges.pending)
  && claimData.garden.challenges.pending.length === 1);
const gift = takePendingReward(claimData, 'gift');
const plantOnly = takePendingReward(claimData, 'plant');
check('take-gift', gift && gift.kind === 'gift' && gift.giftCount === 3);
check('take-plant-empty', plantOnly === null);

const rewardRaw = defaultData();
rewardRaw.garden.current = {
  speciesId: 'special_天使树', plantedAt: at(2026, 11, 22), minutes: 0, growMin: 720,
  deadlineAt: at(2026, 11, 26), taskTitle: '', taskTag: '', sessions: 0,
  lastAt: at(2026, 11, 22), mode: 'reward', rewardId: 'rank:2026-C:VII',
  challengeId: 'rank', periodKey: '2026-C', tierId: 'VII',
};
rewardRaw.garden.challenges = {
  completed: {},
  records: {
    'rank:2026-C:VII': { status: 'claimed', challengeId: 'rank', tierId: 'VII', periodKey: '2026-C', speciesId: 'special_独角兽', giftCount: 0 },
  },
  pending: [{ id: 'p1', kind: 'plant', speciesId: 'special_天使树', giftCount: 0, challengeId: 'rank', tierId: 'VII', periodKey: '2026-C', recordKey: 'rank:2026-C:VII', createdAt: at(2026, 11, 22) }],
  bestStreak: 31,
  bestStreakAt: at(2026, 10, 1),
};
const normalized = normalizeData(rewardRaw).data;
check('normalize-reward-mode', normalized.garden.current && normalized.garden.current.mode === 'reward', normalized.garden.current);
check('normalize-reward-record', normalized.garden.challenges.records['rank:2026-C:VII']?.speciesId === 'special_独角兽');
check('normalize-pending', normalized.garden.challenges.pending.length === 1
  && normalized.garden.challenges.pending[0].speciesId === 'special_天使树');
check('normalize-best-streak', normalized.garden.challenges.bestStreak === 31);

const overview = challengeCenterOverview(defaultData(), rankNow);
check('overview-10', overview.length === 10, overview.length);
check('overview-rank-c', overview.find((x) => x.id === 'rank')?.season?.id === 'C');

const streakDeadlineData = defaultData();
streakDeadlineData.sessions = sessions(31, at(2026, 9, 1), 30);
streakDeadlineData.garden.challenges.bestStreak = 31;
streakDeadlineData.garden.challenges.bestStreakAt = at(2026, 10, 1);
const streakEval = evaluateChallenge('streak', streakDeadlineData, at(2026, 11, 15));
check('streak-gift-expired-30d', streakEval.tiers.find((t) => t.id === 'I').expired === true
  && streakEval.tiers.find((t) => t.id === 'I').claimable === false);
const streakFresh = evaluateChallenge('streak', streakDeadlineData, at(2026, 10, 20));
check('streak-gift-open-within-30d', streakFresh.tiers.find((t) => t.id === 'I').expired === false
  && streakFresh.tiers.find((t) => t.id === 'I').claimable === true);

const seven = defaultData();
const started = startWeeklySequence(seven, 'seven-petals', at(2026, 9, 7));
check('seven-start', started && started.startedAt === at(2026, 9, 7));
const sevenEval = evaluateChallenge('seven-petals', seven, at(2026, 9, 7));
check('seven-eval', sevenEval.value === 0 && sevenEval.metric.weekly.started === true);

const giftQueue = defaultData();
const q = enqueueReward(giftQueue, { challengeId: 'rank', tierId: 'I', periodKey: '2026-C', reward: { type: 'gift', count: 7 } });
check('enqueue-gift', q && q.kind === 'gift' && q.giftCount === 7);

const growData = defaultData();
const pendingPlant = enqueueReward(growData, {
  challengeId: 'rank', tierId: 'II', periodKey: '2026-C', recordKey: 'rank:2026-C:II',
  reward: { type: 'plant', speciesId: 'special_抹茶蛋糕花' },
});
growData.garden.current = { speciesId: 'spring_雏菊', plantedAt: 1, minutes: 0, growMin: 1, deadlineAt: 2, lastAt: 1 };
const blocked = beginRewardPlant(growData, pendingPlant.id);
growData.garden.current = null;
const begun = beginRewardPlant(growData, pendingPlant.id);
check('begin-reward-busy', begun.ok === true && blocked.reason === 'busy', { blocked, begun });
check('begin-reward-clears-pending', growData.garden.current.mode === 'reward'
  && growData.garden.current.rewardId === 'rank:2026-C:II'
  && growData.garden.challenges.pending.length === 0);

console.log(JSON.stringify({ ok: checks.every((c) => c.pass), checks }, null, 2));
