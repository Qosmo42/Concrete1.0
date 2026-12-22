import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parent = '..';
const projectModule = (...segments) => new URL([parent, ...segments].join('/'), import.meta.url);
const { analyzeText } = await import(projectModule('scripts', 'analyze.mjs'));

test('every pack fixture triggers the rule it names', async () => {
  const directory = path.join(root, 'evals', 'cases');
  const fixtures = (await readdir(directory)).filter((name) => /^pack-(?:id|en)-(?:ID|EN)\d{3}\.md$/u.test(name)).sort();
  assert.ok(fixtures.length >= 20, `expected the curated pack fixtures, found ${fixtures.length}`);
  const packs = {};
  for (const name of fixtures) {
    const [, language, ruleId] = name.match(/^pack-(id|en)-((?:ID|EN)\d{3})\.md$/u);
    packs[language] ??= JSON.parse(await readFile(path.join(root, 'rules', `${language}-slop.json`), 'utf8'));
    assert.ok(packs[language].patterns.some((rule) => rule.id === ruleId), `${ruleId} is missing from the ${language} pack`);
    const report = analyzeText(await readFile(path.join(directory, name), 'utf8'), { language });
    assert.ok(report.violations.some((violation) => violation.ruleId === ruleId), `${ruleId} is not triggered by ${name}: ${JSON.stringify(report.violations.map((violation) => violation.ruleId))}`);
  }
});
