import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const projectRoot = '..';
const projectModule = (...segments) => new URL([projectRoot, ...segments].join('/'), import.meta.url);
const { analyzeText } = await import(projectModule('scripts', 'analyze.mjs'));
const { measureCorpus } = await import(projectModule('scripts', 'fp-eval.mjs'));

let root = decodeURIComponent(projectModule().pathname);
if (/^\/[A-Za-z]:/u.test(root)) root = root.slice(1);
root = path.resolve(root);
const calibration = JSON.parse(await readFile(path.join(root, 'benchmark', 'calibration.json'), 'utf8'));
const rerun = 're-run the sweep, update benchmark/calibration.json and get owner approval before changing a threshold';

test('published calibration matches the thresholds in the code', async () => {
  const profile = JSON.parse(await readFile(path.join(root, 'profiles', 'default-human.json'), 'utf8'));
  assert.equal(profile.thresholds.compressionRatio, calibration.operatingPoint.compressionRatio, `compressionRatio changed: ${rerun}`);
  assert.equal(profile.thresholds.shortSentenceRatio, calibration.operatingPoint.shortSentenceRatio, `shortSentenceRatio changed: ${rerun}`);
  const core = await readFile(path.join(root, 'scripts', 'core', 'analyzer-core.mjs'), 'utf8');
  const cutoff = /maxSentenceWords < (\d+)/u.exec(core);
  assert.ok(cutoff, 'maxSentenceWords cutoff not found in scripts/core/analyzer-core.mjs');
  assert.equal(Number(cutoff[1]), calibration.operatingPoint.maxSentenceWordsCutoff, `maxSentenceWords cutoff changed: ${rerun}`);
});

test('the false-positive corpus still measures the published rates', async () => {
  const report = await measureCorpus();
  assert.equal(report.corpus.documents, calibration.corpus.documents);
  for (const lang of ['en', 'id']) {
    assert.equal(report.corpus.languages[lang].documents, calibration.corpus.languages[lang]);
    assert.equal(report.corpus.languages[lang].falsePositiveRate, calibration.operatingPoint.falsePositiveRate[lang], `FP rate for ${lang} moved: re-measure, then update benchmark/calibration.json with owner approval`);
  }
});

test('the AI corpus is still detected at the published rate', async () => {
  const manifest = JSON.parse(await readFile(path.join(root, 'benchmark', 'corpus', 'manifest.json'), 'utf8'));
  const ai = manifest.filter((entry) => entry.label === 'ai');
  assert.equal(ai.length, calibration.aiDetection.cases);
  let detected = 0;
  for (const entry of ai) {
    const text = await readFile(path.join(root, 'benchmark', 'corpus', entry.file), 'utf8');
    if (analyzeText(text, { language: entry.lang }).status === 'FAIL') detected += 1;
  }
  assert.equal(detected, Math.round(calibration.aiDetection.detected * ai.length), 'AI detection moved: update benchmark/calibration.json with owner approval');
});
