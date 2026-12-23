// The Home Assistant page: every text it can show has a Dutch translation.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const folder = new URL('../custom_components/dustbunny/frontend/', import.meta.url);
const read = (file) => readFileSync(new URL(file, folder), 'utf8');
const files = [...readdirSync(folder).filter((f) => f.endsWith('.js') && f !== 'nl.js'), ...readdirSync(new URL('views/', folder)).map((f) => `views/${f}`)];
const STRING = /'((?:[^'\\]|\\.)*)'|`([^`]*)`/g;

/** The first argument of a call, from its opening bracket. */
function firstArgument(source, start) {
  let depth = 0, quote = null;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (--depth < 0) return source.slice(start, i); }
    else if (c === ',' && depth === 0) return source.slice(start, i);
  }
  return '';
}
const literals = (code) => [...code.replace(/[!=]== '[^']*'/g, '').matchAll(STRING)].map((m) => (m[1] ?? m[2]).replace(/\\(.)/g, '$1'));

export function keys() {
  const found = new Set(['adult', 'child', 'first', 'second', 'third', 'fourth', 'last']);
  const units = ['day', 'week', 'month', 'year'];
  for (const file of files) {
    const source = read(file);
    for (const m of source.matchAll(/(?<![\w.$])tr\(/g)) {
      for (const text of literals(firstArgument(source, m.index + m[0].length))) {
        if (!text.includes('${')) found.add(text);
        else for (const unit of units) found.add(text.replace('${unit}', unit).replace('${u}', unit));
      }
    }
    for (const m of source.matchAll(/plural\([^']*?, '([^']+)'\)/g)) { found.add(`{n} ${m[1]}`); found.add(`{n} ${m[1]}s`); }
    for (const m of source.matchAll(/^const (?:TABS|SORTS|DIRT|PERIODS|EFFORTS|CONDITIONS|LEVEL_TEXT|UNITS|REPEATS) = [\s\S]*?[\]}];$/gm)) literals(m[0]).filter((t) => /^[A-Z]/.test(t)).forEach((t) => found.add(t));
  }
  for (const unit of units) found.add(unit);
  [...found].filter((t) => /\{n\} \$/.test(t)).forEach((t) => found.delete(t));
  return found;
}

test('every text has a Dutch translation with the same gaps', async () => {
  const { NL } = await import(new URL('nl.js', folder));
  const { essentials, roomKinds } = await import(new URL('suggestions.js', folder));
  const wanted = keys();
  roomKinds().forEach((k) => [k.name, ...k.tasks.map((t) => t.name), ...essentials(k, 0).flatMap((t) => [t.name, t.notes]).filter(Boolean)].forEach((t) => wanted.add(t)));
  if (process.env.SHOW_KEYS) console.log([...wanted].join('\n'));
  const gaps = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  assert.deepEqual([...wanted].filter((t) => !NL[t]), [], 'no translation');
  assert.deepEqual(Object.keys(NL).filter((t) => !wanted.has(t)), [], 'translated, but not used');
  assert.deepEqual(Object.entries(NL).filter(([en, nl]) => gaps(en) !== gaps(nl)), [], 'other gaps');
});

const LEFT = /^(Dustbunny|[^A-Za-z]*)$|\$\{/;
test('no text in a view bypasses the translation', () => {
  const missed = [];
  for (const file of files) {
    const source = read(file).replace(/^\s*(\/\/|\/\*\*).*$/gm, '');
    for (const m of source.matchAll(/(?<![=-])>([^<>`$={}()]*[A-Za-z]{2,}[^<>`$={}()]*)(?=<\/|\$\{)|\b(?:label|title|hint|placeholder|aria-label|sub|confirm)="([^"]+)"|toast\(['`]([^'`]+)/g)) {
      const text = m[1] ?? m[2] ?? m[3];
      if (!LEFT.test(text.trim())) missed.push(`${file}: ${text}`);
    }
  }
  assert.deepEqual(missed, []);
});
