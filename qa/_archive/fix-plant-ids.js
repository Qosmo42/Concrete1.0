// 把 app 里硬编码的旧植物 id 统一改写为新 id；别名解析不到的单独列出
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'app');
const write = process.argv.includes('--write');
const plantsSrc = fs.readFileSync(path.join(root, 'data/plants.js'), 'utf8');

const idBlock = plantsSrc.slice(0, plantsSrc.indexOf('export const PLANT_ID_ALIASES'));
const ids = new Set([...idBlock.matchAll(/id:\s*['"]([a-z]+_[^'"]+)['"]/g)].map((m) => m[1]));
const aliasSrc = plantsSrc.slice(plantsSrc.indexOf('export const PLANT_ID_ALIASES'));
const aliases = new Map(
  [...aliasSrc.matchAll(/["']([a-z]+_[^"']+)["']\s*:\s*["']([a-z]+_[^"']+)["']/g)].map((m) => [m[1], m[2]]),
);

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js') && !p.endsWith('plants.js')) files.push(p);
  }
})(root);

const re = /["']((?:spring|summer|autumn|winter|special|tnt)_[^"'\n]+)["']/g;
const missing = new Set();
const changed = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  let touched = 0;
  const out = src.replace(re, (whole, id) => {
    if (ids.has(id)) return whole;
    const target = aliases.get(id);
    if (!target || !ids.has(target)) {
      missing.add(`${path.relative(root, f)} :: ${id}`);
      return whole;
    }
    touched++;
    changed.push(`${path.relative(root, f)}: ${id} -> ${target}`);
    return whole.replace(id, target);
  });
  if (touched && write) fs.writeFileSync(f, out, 'utf8');
}
console.log(`已改写 ${changed.length} 处${write ? '' : '（演练，未落盘）'}`);
for (const c of changed.slice(0, 80)) console.log('  ' + c);
if (changed.length > 80) console.log(`  ... 其余 ${changed.length - 80} 处省略`);
console.log('\n仍无对应植物：');
if (!missing.size) console.log('  （无）');
for (const m of missing) console.log('  ' + m);
