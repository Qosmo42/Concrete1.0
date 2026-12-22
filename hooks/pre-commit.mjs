#!/usr/bin/env node
// Logic of the opt-in pre-commit hook; hooks/pre-commit is the shell entry point.
// Install once per repository: git config core.hooksPath hooks
// Checks the staged .md, .mdx and .txt files and blocks the commit on FAIL,
// on a score below HUMANIZER_MIN_SCORE (when set), or on error-severity findings.
import { spawnSync } from 'node:child_process';
import { analyzeText } from 'humanizer-lint';

const extensions = /\.(?:md|mdx|txt)$/iu;
const minScore = Number(process.env.HUMANIZER_MIN_SCORE ?? 0);

const staged = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM', '-z'], { encoding: 'utf8' });
if (staged.error || staged.status !== 0) process.exit(0);
const files = staged.stdout.split('\0').filter((name) => name && extensions.test(name));
if (!files.length) process.exit(0);

let failed = false;
for (const file of files) {
  const show = spawnSync('git', ['show', `:${file}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (show.status !== 0) continue;
  const result = analyzeText(show.stdout, { language: 'auto', sourcePath: file });
  const weighted = result.violations.filter((violation) => violation.severity === 'error');
  const reasons = [];
  if (result.status === 'FAIL') reasons.push('status FAIL');
  if (Number.isFinite(minScore) && minScore > 0 && result.score < minScore) reasons.push(`score ${result.score} < ${minScore}`);
  if (weighted.length) reasons.push(`${weighted.length} weighted finding(s)`);
  if (!reasons.length) continue;
  failed = true;
  process.stderr.write(`humanizer-lint: ${file}: ${reasons.join(', ')}\n`);
  for (const violation of weighted.length ? weighted : result.violations) process.stderr.write(`  ${violation.type} | ${violation.location} | ${violation.fixInstruction}\n`);
}
process.exit(failed ? 1 : 0);
