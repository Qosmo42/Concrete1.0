// 扫描 app 下除 plants.js 外所有 js 中硬编码的植物 id 字面量，统计未命中的（即重建后已不存在、也无别名的）
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'app');
const plantsSrc = fs.readFileSync(path.join(root, 'data/plants.js'), 'utf8');

// 从 plants.js 抽取现有 id 与别名
const ids = new Set([...plantsSrc.matchAll(/id:\s*'([a-z]+_[^']+)'/g)].map((m) => m[1]));
const aliasBlock = plantsSrc.slice(plantsSrc.indexOf('PLANT_ID_ALIASES'));
const aliases = new Set([...aliasBlock.matchAll(/'([a-z]+_[^']+)'\s*:/g)].map((m) => m[1]));

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js')) files.push(p);
  }
})(root);

const re = /['"]((?:spring|summer|autumn|winter|special|tnt)_[^'"\n]+)['"]/g;
const missing = new Map();
const total = new Map();
for (const f of files) {
  if (f.endsWith('plants.js')) continue;
  const src = fs.readFileSync(f, 'utf8');
  let n = 0;
  for (const m of src.matchAll(re)) {
    n++;
    const id = m[1];
    if (!ids.has(id) && !aliases.has(id)) {
      if (!missing.has(f)) missing.set(f, new Set());
      missing.get(f).add(id);
    }
  }
  if (n) total.set(path.relative(root, f), n);
}
console.log('id 字面量文件统计：');
for (const [f, n] of [...total].sort((a, b) => b[1] - a[1])) console.log(`  ${n.toString().padStart(3)}  ${f}`);
console.log('\n无对应植物且无别名的 id：');
if (!missing.size) console.log('  （无）');
for (const [f, set] of missing) console.log(`  ${path.relative(root, f)} -> ${[...set].join(', ')}`);
