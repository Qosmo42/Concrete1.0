// 审计：13 类挑战发放的植物，逐个看它是不是「特殊类」
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'app');
const P = await import(new URL('file://' + path.join(root, 'data/plants.js').replace(/\\/g, '/')).href);
const C = await import(new URL('file://' + path.join(root, 'data/challenges.js').replace(/\\/g, '/')).href);

const SEASON_CN = Object.fromEntries(P.SEASONS.map((s) => [s.id, s.name]));
const SPECIAL = new Set(['special', 'fairy']); // 仙子并入特殊类统计

const rows = [];
const push = (challenge, tierName, speciesId) => {
  const plant = P.plantById(speciesId);
  rows.push({
    challenge,
    tier: tierName,
    id: speciesId,
    name: plant ? plant.name : '(未找到)',
    season: plant ? plant.season : '?',
    seasonCn: plant ? SEASON_CN[plant.season] : '?',
    isSpecial: plant ? SPECIAL.has(plant.season) : false,
    type: plant ? plant.type : '?',
  });
};

for (const def of C.CHALLENGE_DEFINITIONS) {
  if (def.id === 'rank') {
    for (const season of C.RANK_SEASONS) {
      for (const t of season.tiers) {
        if (t.reward && t.reward.type === 'plant') push('段位赛 · 赛季 ' + season.id, t.name, t.reward.speciesId);
      }
    }
  } else if (def.tiers) {
    for (const t of def.tiers) {
      if (t.reward && t.reward.type === 'plant') push(def.name, t.name, t.reward.speciesId);
    }
  }
}

const bad = rows.filter((r) => !r.isSpecial);
const byChallenge = new Map();
for (const r of rows) {
  if (!byChallenge.has(r.challenge)) byChallenge.set(r.challenge, []);
  byChallenge.get(r.challenge).push(r);
}

console.log('奖励植物条目总数', rows.length, '| 唯一植物', new Set(rows.map((r) => r.id)).size);
console.log('非特殊类奖励:', bad.length);
for (const b of bad) console.log('  ✗', b.challenge, '|', b.tier, '|', b.name, '(' + b.seasonCn + '·' + b.type + ')');
console.log('\n按挑战：');
for (const [k, list] of byChallenge) {
  const nonSpecial = list.filter((r) => !r.isSpecial);
  console.log(
    '  ' + k + ': ' + list.length + ' 项，特殊 ' + (list.length - nonSpecial.length) +
    (nonSpecial.length ? '，非特殊 ' + nonSpecial.map((r) => r.name + '(' + r.seasonCn + ')').join('、') : ''),
  );
}
globalThis.__audit = { rows, bad };
export default { rows, bad };
