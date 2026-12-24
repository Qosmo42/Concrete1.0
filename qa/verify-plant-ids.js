// 校验：所有挑战奖励/固定引用的植物 id 都能被 plantById 解析到真实植物
import path from 'node:path';
import fs from 'node:fs';

const root = path.resolve(process.argv[2] || 'app');
const { plantById, PLANTS, SEASONS, PLANT_ID_ALIASES } = await import(
  new URL('file://' + path.join(root, 'data/plants.js').replace(/\\/g, '/')).href
);
const challenges = await import(new URL('file://' + path.join(root, 'data/challenges.js').replace(/\\/g, '/')).href);

const ids = new Set(PLANTS.map((p) => p.id));
const found = new Set();
const bad = [];
const walk = (v, keyPath) => {
  if (v == null) return;
  if (Array.isArray(v)) return v.forEach((x, i) => walk(x, keyPath + '[' + i + ']'));
  if (typeof v === 'object') {
    if (typeof v.speciesId === 'string') {
      found.add(v.speciesId);
      if (!plantById(v.speciesId)) bad.push(keyPath + ' -> ' + v.speciesId);
    }
    for (const [k, x] of Object.entries(v)) walk(x, keyPath + '.' + k);
  }
};

for (const [name, mod] of Object.entries(challenges)) {
  if (typeof mod === 'function' || name === 'default') continue;
  walk(mod, name);
}

console.log('plants:', PLANTS.length, '| ids:', ids.size, '| aliases:', Object.keys(PLANT_ID_ALIASES).length);
console.log('seasons:', SEASONS.map((s) => s.id + ':' + PLANTS.filter((p) => p.season === s.id).length).join(' '));
console.log('challenge reward species 引用:', found.size, '| 解析失败:', bad.length);
for (const b of bad) console.log('  ✗', b);
console.log('抽查:', ['summer_辣椒', 'autumn_辣椒丛', 'special_仙云鹤来'].map((i) => i + '=' + (plantById(i)?.name || 'null')).join(' | '));
