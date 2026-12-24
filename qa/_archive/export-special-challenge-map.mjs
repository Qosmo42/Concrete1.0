import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PLANTS } from '../app/data/plants.js';
import { CHALLENGE_DEFINITIONS, RANK_SEASONS } from '../app/data/challenges.js';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'r83-special-challenge-map.json');

const mapping = new Map();
const add = (id, challenge) => {
  if (!mapping.has(id)) mapping.set(id, []);
  if (!mapping.get(id).includes(challenge)) mapping.get(id).push(challenge);
};

for (const season of RANK_SEASONS) {
  for (const tier of season.tiers) {
    if (tier.reward?.type === 'plant') add(tier.reward.speciesId, '段位赛');
  }
}
for (const def of CHALLENGE_DEFINITIONS) {
  if (def.id === 'rank') continue;
  for (const tier of def.tiers || []) {
    if (tier.reward?.type === 'plant') add(tier.reward.speciesId, def.name);
  }
}

const rows = PLANTS
  .filter((plant) => plant.season === 'special')
  .map((plant) => ({
    id: plant.id,
    name: plant.name,
    type: plant.type,
    challenges: mapping.get(plant.id) || [],
  }));

if (!rows.every((row) => row.challenges.length > 0)) {
  throw new Error('存在没有挑战来源的特殊植物');
}

writeFileSync(OUT, JSON.stringify(rows, null, 2), 'utf8');
console.log(JSON.stringify({ total: rows.length, mapped: rows.filter((r) => r.challenges.length).length }, null, 2));
