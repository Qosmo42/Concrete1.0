import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const parent = '..';
const projectModule = (...segments) => new URL([parent, ...segments].join('/'), import.meta.url);
const { analyzeText } = await import(projectModule('scripts', 'analyze.mjs'));
const { fixFiles, planFixes, protectedRanges } = await import(projectModule('scripts', 'fix.mjs'));
const enPack = JSON.parse(await readFile(path.join(root, 'rules', 'en-slop.json'), 'utf8'));
const idPack = JSON.parse(await readFile(path.join(root, 'rules', 'id-slop.json'), 'utf8'));
const rulesFor = (report) => (report.language === 'id' ? idPack : enPack);
const analyzeEn = (text) => analyzeText(text, { language: 'en' });
const analyzeId = (text) => analyzeText(text, { language: 'id' });

const report = (score, violations, suppressed = []) => ({ score, status: 'FAIL', violations, suppressed });
const finding = (text, match, replacement, extra = {}) => {
  const start = text.indexOf(match);
  assert.ok(start >= 0, `fixture text must contain ${match}`);
  return { type: 'SLOP_PHRASE', ruleId: 'T001', severity: 'error', match, charOffset: { start, end: start + match.length }, sourceScope: 'match', ...(replacement === null ? {} : { suggestedReplacement: replacement }), ...extra };
};

async function withTempDir(run) {
  const directory = await mkdtemp(path.join(tmpdir(), 'humanizer-fix-'));
  try {
    return await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('planFixes applies only literal match-scope replacements', () => {
  const text = 'We delve into it. This is not only a test but also a demo.';
  const analyzed = analyzeEn(text);
  const result = { ...analyzed, violations: [...analyzed.violations, { type: 'RHYTHM', ruleId: 'T999', match: 'We delve into it.', charOffset: { start: 0, end: 16 }, sourceScope: 'sentence-range' }] };
  const plan = planFixes(text, result, { rules: enPack });
  const reasons = Object.fromEntries(plan.skipped.map((entry) => [entry.ruleId, entry.reason]));
  assert.equal(reasons.EN042, 'missing-replacement');
  assert.ok(plan.skipped.some((entry) => entry.reason.startsWith('scope-')));
  assert.deepEqual(plan.applied.map((entry) => entry.ruleId), ['EN001']);
  assert.match(plan.text, /examine \/ explore/u);
});

test('fallback instruction replacements are never applied as literal text', () => {
  const text = 'It is important to note that the team measured the latency twice.';
  const plan = planFixes(text, analyzeEn(text), { rules: enPack });
  assert.equal(plan.changed, false);
  assert.equal(plan.text, text);
  assert.ok(plan.skipped.some((entry) => entry.ruleId === 'EN020' && entry.reason === 'replacement-hint'));
});

test('fenced code, inline code and quoted spans are outside automatic patching', () => {
  const text = 'We delve into it.\n\n```js\nconst delve = 1;\n```\n\nUse `delve` here and "a quoted delve span" too.';
  const ranges = protectedRanges(text);
  assert.ok(ranges.length >= 3);
  const result = analyzeEn(text);
  const plan = planFixes(text, result, { rules: enPack });
  assert.equal(plan.applied.length, 1);
  assert.equal(plan.applied[0].charOffset.start, 3);
  assert.match(plan.text, /const delve = 1;/u);
  assert.match(plan.text, /`delve`/u);
  assert.match(plan.text, /"a quoted delve span"/u);
  assert.ok(plan.skipped.some((entry) => entry.reason === 'protected-region'));
});

test('two fixes in one sentence apply from the largest offset and keep the text intact', () => {
  const text = 'Alpha slop and beta slop.';
  const first = finding(text, 'slop', 'clean');
  const second = { ...finding(text, 'slop', 'nice'), charOffset: { start: text.lastIndexOf('slop'), end: text.lastIndexOf('slop') + 4 } };
  const plan = planFixes(text, report(50, [first, second]), { rules: enPack });
  assert.equal(plan.text, 'Alpha clean and beta nice.');
  assert.equal(plan.applied.length, 2);
});

test('overlapping ranges yield one applied and one skipped, never both', () => {
  const text = 'abcdef';
  const plan = planFixes(text, report(50, [
    { ...finding(text, 'abcd', 'X') },
    { ...finding(text, 'cdef', 'Y') },
  ]), { rules: enPack });
  assert.equal(plan.applied.length, 1);
  assert.equal(plan.skipped.filter((entry) => entry.reason === 'overlap').length, 1);
});

test('a stale offset is skipped before any character changes', () => {
  const text = 'The real text.';
  const wrong = { type: 'SLOP_PHRASE', ruleId: 'T001', match: 'fake', charOffset: { start: 4, end: 8 }, sourceScope: 'match', suggestedReplacement: 'X' };
  const plan = planFixes(text, report(50, [wrong]), { rules: enPack });
  assert.equal(plan.changed, false);
  assert.equal(plan.text, text);
  assert.equal(plan.skipped[0].reason, 'stale-offset');
});

test('suppressed findings are reported as exempt, never fixed', () => {
  const text = 'We delve into it.';
  const suppressed = finding(text, 'delve', 'examine');
  const plan = planFixes(text, report(50, [], [suppressed]), { rules: enPack });
  assert.equal(plan.changed, false);
  assert.equal(plan.skipped[0].reason, 'exempt');
});

test('fix-write aborts when preserve-check loses a protected token', async () => {
  await withTempDir(async (directory) => {
    const file = path.join(directory, 'draft.md');
    const original = 'Version 2 costs 10 dollars.\n';
    await writeFile(file, original);
    const fakeAnalyze = (text) => text.includes('Version 2')
      ? report(50, [finding(text, 'Version 2', 'Version')])
      : report(100, []);
    const summary = await fixFiles([file], { analyze: fakeAnalyze, rulesFor, write: true });
    assert.equal(summary.files[0].write, 'aborted');
    assert.ok(summary.files[0].preserve.missing.some((entry) => entry.token === '2'));
    assert.equal(await readFile(file, 'utf8'), original);
  });
});

test('loop stops at the best score when a fix makes the next report worse', async () => {
  const analyze = (text) => text.includes('FIXED2')
    ? report(40, [])
    : text.includes('FIXED1')
      ? report(60, [finding(text, 'FIXED1', 'FIXED2')])
      : report(50, [finding(text, 'fixme', 'FIXED1')]);
  const summary = await fixFiles([], { analyze, rulesFor, loop: true, stdinText: 'AAA fixme' });
  const entry = summary.files[0];
  assert.equal(entry.iterations.length, 2);
  assert.equal(entry.iterations[1].note, 'oscillation-stop');
  assert.equal(entry.bestScore, 60);
  assert.equal(entry.finalScore, 60);
});

test('loop converges deterministically in two rounds', async () => {
  const analyze = (text) => text.includes('fixme') ? report(50, [finding(text, 'fixme', 'FIXED')]) : report(90, []);
  const options = { analyze, rulesFor, loop: true, stdinText: 'AAA fixme' };
  const first = await fixFiles([], options);
  const second = await fixFiles([], options);
  assert.deepEqual(second, first);
  assert.equal(first.files[0].bestScore, 90);
});

test('fix-write keeps CRLF and leaves a clean file untouched with its mtime', async () => {
  await withTempDir(async (directory) => {
    const dirty = path.join(directory, 'dirty.txt');
    const clean = path.join(directory, 'clean.txt');
    await writeFile(dirty, 'We delve into the details. The team measured twice.\r\n');
    await writeFile(clean, 'The team measured the latency twice.\r\n');
    const cleanStat = await stat(clean);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const dirtySummary = await fixFiles([dirty], { analyze: analyzeEn, rulesFor, write: true });
    assert.equal(dirtySummary.files[0].write, 'written');
    const bytes = await readFile(dirty);
    assert.ok(bytes.includes(0x0d) && bytes.includes(0x0a));
    const cleanSummary = await fixFiles([clean], { analyze: analyzeEn, rulesFor, write: true });
    assert.equal(cleanSummary.files[0].write, 'untouched');
    assert.equal(await readFile(clean, 'utf8'), 'The team measured the latency twice.\r\n');
    assert.equal((await stat(clean)).mtimeMs, cleanStat.mtimeMs);
  });
});

test('one failing file does not stop the others', async () => {
  await withTempDir(async (directory) => {
    const missing = path.join(directory, 'missing.txt');
    const valid = path.join(directory, 'valid.txt');
    await writeFile(valid, 'We delve into the details. The team measured twice.\n');
    const summary = await fixFiles([missing, valid], { analyze: analyzeEn, rulesFor, write: true });
    assert.ok(summary.files[0].error);
    assert.equal(summary.files[1].write, 'written');
  });
});

test('split suggestions apply as a second safe action', () => {
  const text = 'The robust system handles retries, however the team still reviews every failure because silent recovery hides the real cause.';
  const plan = planFixes(text, analyzeEn(text), { rules: enPack });
  const split = plan.applied.find((change) => change.kind === 'split');
  assert.ok(split, JSON.stringify(plan.applied));
  assert.equal(split.anchor, 'because');
  assert.match(plan.text, /failure\. Because silent recovery/u);
});

test('a short sentence without a split suggestion is untouched', () => {
  const text = 'The robust cache is fast.';
  const plan = planFixes(text, analyzeEn(text), { rules: enPack });
  assert.equal(plan.changed, false);
  assert.equal(plan.text, text);
});

test('two splits and one replacement keep offsets consistent', () => {
  const text = 'We delve into it. The robust system handles retries, however the team still reviews every failure because silent recovery hides the cause. Another robust path keeps logs, however the queue drains slowly because retries pile up during outages.';
  const plan = planFixes(text, analyzeEn(text), { rules: enPack });
  assert.deepEqual(plan.applied.map((change) => change.kind), ['replacement', 'split', 'split']);
  assert.match(plan.text, /examine \/ explore/u);
  assert.equal((plan.text.match(/\. (?:Because|However)/gu) ?? []).length, 2);
});

test('a comma split suggestion is skipped conservatively', () => {
  const text = 'A widget, b c d e f g h i j k l m n o p q r s t u v.';
  const hint = 'Replace the stock phrase with the specific fact or action.';
  const synthetic = { type: 'SLOP_PHRASE', ruleId: 'T001', match: 'widget', charOffset: { start: 2, end: 8 }, sourceScope: 'match', suggestedReplacement: hint, splitSuggestion: 'Consider splitting near “,” if both resulting sentences remain complete.' };
  const plan = planFixes(text, report(50, [synthetic]), { rules: enPack });
  assert.equal(plan.changed, false);
  assert.ok(plan.skipped.some((entry) => entry.reason === 'split-comma'));
});

test('one --loop process matches three manual analyze processes and runs faster', async () => {
  await withTempDir(async (directory) => {
    const file = path.join(directory, 'draft.txt');
    const text = 'Pengimplementasian konfigurasi dilakukan. Dalam konteks ini, tim meninjau hasil.';
    await writeFile(file, text);
    const cli = path.join(root, 'scripts', 'analyze.mjs');
    const run = (...extra) => {
      const started = performance.now();
      const result = spawnSync(process.execPath, [cli, '--file', file, '--lang', 'id', '--json', ...extra], { encoding: 'utf8' });
      const ms = performance.now() - started;
      assert.ok([0, 1].includes(result.status), result.stderr);
      return { ms, json: JSON.parse(result.stdout) };
    };

    run(); // warm the module cache before timing
    const loop = run('--loop');
    const manualRuns = [run(), run(), run()];
    const manualMs = manualRuns.reduce((sum, entry) => sum + entry.ms, 0);

    const looped = loop.json.files[0];
    assert.ok(looped.applied.length > 0, 'loop applied no fixes');
    const loopText = [...looped.applied]
      .sort((left, right) => right.start - left.start)
      .reduce((value, change) => value.slice(0, change.start) + change.replacement + value.slice(change.end), text);
    let manualText = text;
    for (let pass = 0; pass < 3; pass += 1) manualText = planFixes(manualText, analyzeId(manualText), { rules: idPack }).text;

    console.log(`--loop one process: ${loop.ms.toFixed(1)} ms; three analyze processes: ${manualMs.toFixed(1)} ms`);
    assert.equal(loopText, manualText);
    assert.ok(loop.ms < manualMs, `loop ${loop.ms.toFixed(1)} ms was not faster than ${manualMs.toFixed(1)} ms`);
  });
});
