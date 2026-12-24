// 把 plants.js 里静态的 challenge 字段与 challenges.js 的实际奖励来源对齐（只改不一致的行）
import fs from 'node:fs';
import path from 'node:path';
import { PLANTS } from '../app/data/plants.js';
import { CHALLENGE_DEFINITIONS } from '../app/data/challenges.js';

const root = path.resolve(import.meta.dirname, '..');
const file = path.join(root, 'app', 'data', 'plants.js');
const src = fs.readFileSync(file, 'utf8');

const sources = new Map();
for (const def of CHALLENGE_DEFINITIONS) {
  const tiers = [];
  if (Array.isArray(def.seasons)) for (const s of def.seasons) if (Array.isArray(s.tiers)) tiers.push(...s.tiers);
  if (Array.isArray(def.tiers)) tiers.push(...def.tiers);
  for (const t of tiers) {
    if (!t.reward || t.reward.type !== 'plant' || !t.reward.speciesId) continue;
    const list = sources.get(t.reward.speciesId) || [];
    if (!list.includes(def.name)) list.push(def.name);
    sources.set(t.reward.speciesId, list);
  }
}

const lines = src.split('\n');
const changes = [];
for (const plant of PLANTS) {
  const srcNames = sources.get(plant.id);
  const want = srcNames && srcNames.length ? srcNames.join(' / ') : null;
  const have = plant.challenge || null;
  if (want === have) continue;
  const idx = lines.findIndex((l) => l.includes('{ id: "' + plant.id + '"'));
  if (idx < 0) { console.log('LINE_NOT_FOUND', plant.id); continue; }
  let line = lines[idx];
  if (have) {
    line = line.replace(', challenge: ' + JSON.stringify(have), want ? ', challenge: ' + JSON.stringify(want) : '');
  } else if (want) {
    line = line.replace(', desc:', ', challenge: ' + JSON.stringify(want) + ', desc:');
  }
  if (line === lines[idx]) { console.log('NO_PATCH', plant.id, have, '->', want); continue; }
  lines[idx] = line;
  changes.push(plant.id + ': ' + (have || '无') + ' -> ' + (want || '无'));
}

if (changes.length) fs.writeFileSync(file, lines.join('\n'), 'utf8');
console.log('changed', changes.length);
for (const c of changes) console.log('  ' + c);
