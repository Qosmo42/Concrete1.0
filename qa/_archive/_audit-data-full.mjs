// 全量数据审计（只读）：图鉴/挑战/花园/素材一致性
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.argv[2] || 'app';
const P = await import(pathToFileURL(path.resolve(root, 'data/plants.js')).href);
const C = await import(pathToFileURL(path.resolve(root, 'data/challenges.js')).href);

const out = { ok: true, stats: {}, issues: [] };
const add = (level, code, detail) => {
  out.issues.push({ level, code, detail });
  if (level === 'error') out.ok = false;
};

const ids = new Set();
const byId = new Map();
for (const p of P.PLANTS) {
  if (ids.has(p.id)) add('error', 'dup-id', p.id);
  ids.add(p.id);
  byId.set(p.id, p);
}

const types = { flower: 0, tree: 0 };
const seasons = {};
const stageDist = {};
const mismatch = [];
for (const p of P.PLANTS) {
  types[p.type] = (types[p.type] || 0) + 1;
  seasons[p.season] = (seasons[p.season] || 0) + 1;
  stageDist[p.stages.length] = (stageDist[p.stages.length] || 0) + 1;
  if (!['flower', 'tree'].includes(p.type)) add('error', 'bad-type', p.id + ':' + p.type);
  if (!P.SEASONS.some((s) => s.id === p.season)) add('error', 'bad-season', p.id + ':' + p.season);
  if (!(p.growMin > 0) || !(p.days >= 1)) add('error', 'bad-time', p.id);
  for (const rel of [...p.stages, p.withered, p.art]) {
    const f = path.resolve(root, rel);
    if (!fs.existsSync(f)) add('error', 'missing-art', rel);
  }
  if (p.art !== p.stages[p.stages.length - 1]) add('warn', 'art-not-last-stage', p.id);
  if (!p.en) add('warn', 'no-en', p.id);
  if (/树$/.test(p.name) && p.type === 'flower') mismatch.push(p.id);
}
out.stats.plants = { total: P.PLANTS.length, types, special: P.PLANTS.filter((p) => p.season === 'special').length, seasons, stageDist };
if (mismatch.length) add('warn', 'name-type-mismatch', mismatch.join(', '));

// 别名：允许 A→B→植物 的多跳链，按 plantById 的解析规则判断
let aliasBad = 0;
for (const [k, v] of Object.entries(P.PLANT_ID_ALIASES || {})) {
  let cur = v;
  let hit = byId.has(cur);
  for (let i = 0; i < 6 && !hit; i += 1) {
    const next = P.PLANT_ID_ALIASES[cur];
    if (!next || next === cur) break;
    cur = next;
    hit = byId.has(cur);
  }
  if (!hit) { aliasBad += 1; add('error', 'alias-target-missing', k + '->' + v); }
}
out.stats.aliases = { count: Object.keys(P.PLANT_ID_ALIASES || {}).length, bad: aliasBad };

// 2.5.11 口径：独角兽树必须是树木
const unicorn = byId.get('special_独角兽树');
if (!unicorn) add('error', 'unicorn-missing', 'special_独角兽树');
else if (unicorn.type !== 'tree') add('error', 'unicorn-not-tree', unicorn.type);

// 挑战奖励
const defs = C.CHALLENGE_DEFINITIONS || [];
const rewardIds = new Set();
let rewardCount = 0;
let giftRewards = 0;
const nonSpecial = [];
for (const d of defs) {
  const tiers = [...(d.tiers || []), ...((d.seasons || []).flatMap((s) => s.tiers || []))];
  for (const t of tiers) {
    if (!t || t.reward == null) continue; // 段位 0 之类只有门槛、没有奖励
    const sid = t.reward.speciesId;
    if (!sid) { giftRewards += 1; continue; } // 礼物类奖励，不是植物
    rewardCount += 1;
    rewardIds.add(sid);
    const pl = byId.get(sid);
    if (!pl) add('error', 'reward-plant-missing', d.id + '->' + sid);
    else if (!P.isSpecialSeason(pl.season)) nonSpecial.push(d.id + '->' + sid);
  }
}
out.stats.challenges = {
  cards: defs.filter((d) => d.period !== 'season').length,
  defs: defs.length,
  rewardEntries: rewardCount,
  uniqueRewards: rewardIds.size,
  nonSpecialRewards: nonSpecial.length,
  giftRewards,
};
if (nonSpecial.length) add('error', 'reward-not-special', nonSpecial.join(', '));
if (rewardCount !== rewardIds.size) add('warn', 'reward-duplicates', String(rewardCount - rewardIds.size));

// 花园额度
out.stats.gardens = {
  flowerCells: P.GARDEN_KINDS.flower.cells,
  treeCells: P.GARDEN_KINDS.tree.cells,
  groveCells: P.GARDEN_KINDS.grove.cells,
};
if (P.GARDEN_KINDS.flower.cells !== 160) add('error', 'flower-cells', String(P.GARDEN_KINDS.flower.cells));
if (P.GARDEN_KINDS.tree.cells !== 60 || P.GARDEN_KINDS.grove.cells !== 60) add('error', 'tree-cells', '60/60');
if (P.PLANTS.filter((p) => p.type === 'tree').length > P.GARDEN_KINDS.tree.cells + P.GARDEN_KINDS.grove.cells) {
  add('warn', 'trees-exceed-two-gardens', '树比两座树园格子多，属正常（仓库不限量）');
}

// 每株段数是否与素材目录一致
let stageFileMismatch = 0;
for (const p of P.PLANTS) {
  const dir = path.dirname(path.resolve(root, p.stages[0]));
  if (!fs.existsSync(dir)) continue;
  const n = fs.readdirSync(dir).filter((f) => /^stage\d+\.(webp|png)$/.test(f)).length;
  if (n !== p.stages.length) {
    stageFileMismatch += 1;
    add('warn', 'stage-file-count', p.id + ' data=' + p.stages.length + ' files=' + n);
  }
}
out.stats.stageFileMismatch = stageFileMismatch;

console.log(JSON.stringify(out, null, 2));



