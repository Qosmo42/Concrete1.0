#!/usr/bin/env node
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeText } from './analyze.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const directory = path.join(root, 'benchmark', 'fp-corpus');

export async function measureCorpus(base = directory) {
  const manifest = JSON.parse(await fs.readFile(path.join(base, 'manifest.json'), 'utf8'));
  if (!Array.isArray(manifest) || !manifest.length) throw new Error('FP corpus manifest must be a non-empty array');
  const rows = [];
  for (const entry of manifest) {
    for (const field of ['repo', 'url', 'commit', 'license', 'file', 'lang']) if (typeof entry[field] !== 'string' || !entry[field].trim()) throw new Error(`FP manifest entry missing ${field}: ${JSON.stringify(entry)}`);
    if (!/^[0-9a-f]{40}$/u.test(entry.commit)) throw new Error(`FP manifest commit must be a full SHA: ${entry.repo}`);
    if (!['en', 'id'].includes(entry.lang)) throw new Error(`FP manifest lang must be en or id: ${entry.repo}`);
    const text = await fs.readFile(path.join(base, entry.file), 'utf8');
    const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
    if (entry.wordCount !== words) throw new Error(`FP corpus wordCount mismatch: ${entry.file} manifest ${entry.wordCount}, file ${words}`);
    const report = analyzeText(text, { language: entry.lang });
    rows.push({ ...entry, status: report.status, score: report.score, violations: report.violations.map((violation) => violation.ruleId ?? violation.type) });
  }
  const languages = {};
  for (const lang of ['en', 'id']) {
    const subset = rows.filter((row) => row.lang === lang);
    const flagged = subset.filter((row) => row.status === 'FAIL');
    languages[lang] = {
      documents: subset.length,
      flagged: flagged.length,
      falsePositiveRate: subset.length ? Number((flagged.length / subset.length).toFixed(6)) : null,
      scores: subset.length ? { min: Math.min(...subset.map((row) => row.score)), median: [...subset.map((row) => row.score)].sort((a, b) => a - b)[Math.floor(subset.length / 2)], max: Math.max(...subset.map((row) => row.score)) } : null,
    };
  }
  const ruleCounts = new Map();
  for (const row of rows) for (const ruleId of row.violations) ruleCounts.set(ruleId, (ruleCounts.get(ruleId) ?? 0) + 1);
  const rules = [...ruleCounts].map(([ruleId, count]) => ({ ruleId, count, documents: rows.filter((row) => row.violations.includes(ruleId)).length })).sort((left, right) => right.documents - left.documents || (left.ruleId < right.ruleId ? -1 : 1));
  return {
    corpus: { documents: rows.length, repositories: new Set(rows.map((row) => row.repo)).size, languages },
    rules,
    rows: rows.map(({ repo, url, commit, license, file, lang, status, score, violations }) => ({ repo, url, commit, license, file, lang, status, score, violations })),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await measureCorpus();
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`False-positive corpus: ${report.corpus.documents} README documents from ${report.corpus.repositories} repositories\n\n`);
    process.stdout.write('| Language | Documents | Flagged FAIL | FP rate | Min | Median | Max |\n|---|---:|---:|---:|---:|---:|---:|\n');
    for (const [lang, values] of Object.entries(report.corpus.languages)) process.stdout.write(`| ${lang} | ${values.documents} | ${values.flagged} | ${(values.falsePositiveRate * 100).toFixed(1)}% | ${values.scores?.min ?? '-'} | ${values.scores?.median ?? '-'} | ${values.scores?.max ?? '-'} |\n`);
    process.stdout.write('\nTop rules by flagged documents:\n\n| Rule | Documents | Findings |\n|---|---:|---:|\n');
    for (const rule of report.rules.slice(0, 15)) process.stdout.write(`| ${rule.ruleId} | ${rule.documents} | ${rule.count} |\n`);
    process.stdout.write('\nRe-measured from the pinned manifest; not a population estimate.\n');
  }
}
