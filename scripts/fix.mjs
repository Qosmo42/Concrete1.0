import { promises as fs } from 'node:fs';
import { DEFAULT_FALLBACK_REPLACEMENTS } from './core/editorial-fallbacks.mjs';
import { compareTokens } from './preserve-check.mjs';

export const MAX_LOOP_ITERATIONS = 3;

const findingSummary = (finding) => ({
  ruleId: finding.ruleId ?? finding.type,
  type: finding.type,
  ...(finding.charOffset ? { charOffset: finding.charOffset } : {}),
  ...(finding.match ? { match: finding.match } : {}),
});

const preview = (before, after) => {
  const line = `- ${before} + ${after}`.replace(/\s+/gu, ' ');
  return line.length > 140 ? `${line.slice(0, 137)}...` : line;
};

// Conservative protected regions: fenced code, inline code, blockquote lines and quoted spans.
// ponytail: a quote-aware Markdown parser would be needed for nested or multiline quotations.
export function protectedRanges(text) {
  const ranges = [];
  const lines = text.split(/\r\n|\r|\n/u);
  let offset = 0;
  let fence = null;
  let fenceStart = 0;
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
    if (fence === null && marker) {
      fence = marker[1];
      fenceStart = offset;
    } else if (fence !== null && marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !line.slice(marker[0].length).trim()) {
      ranges.push({ start: fenceStart, end: offset + line.length });
      fence = null;
    } else if (fence === null && /^ {0,3}>/u.test(line)) {
      ranges.push({ start: offset, end: offset + line.length });
    }
    offset += line.length + 1;
  }
  if (fence !== null) ranges.push({ start: fenceStart, end: text.length });
  for (const match of text.matchAll(/`[^`\n]+`/gu)) ranges.push({ start: match.index, end: match.index + match[0].length });
  for (const match of text.matchAll(/[“"][^”"\n]{2,}[”"]/gu)) ranges.push({ start: match.index, end: match.index + match[0].length });
  return ranges;
}

export function hintReplacements(rules) {
  const values = new Set(Object.values(DEFAULT_FALLBACK_REPLACEMENTS));
  for (const value of Object.values(rules?.editorial?.fallbackReplacements ?? {})) values.add(value);
  return values;
}

function sentenceBounds(text, offset) {
  let start = 0;
  for (const match of text.matchAll(/[.!?](?=\s)|\n\n/gu)) {
    if (match.index + match[0].length <= offset) start = match.index + match[0].length;
    else break;
  }
  const rest = text.slice(offset).search(/[.!?](?:\s|$)|\n\n/u);
  return { start, end: rest < 0 ? text.length : offset + rest + 1 };
}

function locateSplit(text, finding) {
  const anchor = finding.splitSuggestion?.match(/“([^”]+)”/u)?.[1];
  if (!anchor) return null;
  const { start, end } = sentenceBounds(text, finding.charOffset?.start ?? 0);
  const sentence = text.slice(start, end);
  const middle = sentence.length / 2;
  const occurrences = [];
  if (/^[;,]$/u.test(anchor)) {
    for (let index = sentence.indexOf(anchor); index >= 0; index = sentence.indexOf(anchor, index + 1)) occurrences.push(index);
  } else {
    const escaped = anchor.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    for (const match of sentence.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu'))) occurrences.push(match.index);
  }
  if (!occurrences.length) return null;
  const index = occurrences.sort((left, right) => Math.abs(left - middle) - Math.abs(right - middle))[0];
  if (anchor === ',') return { reason: 'split-comma' };
  const absolute = start + index;
  if (/^[;,]$/u.test(anchor)) {
    const end = /\s/u.test(text[absolute + 1] ?? '') ? absolute + 2 : absolute + 1;
    return { start: absolute, end, anchor, replacement: '. ', kind: 'split' };
  }
  const splitStart = /\s/u.test(text[absolute - 1] ?? '') ? absolute - 1 : absolute;
  return { start: splitStart, end: absolute + anchor.length, anchor, replacement: `. ${anchor[0].toUpperCase()}${anchor.slice(1)}`, kind: 'split' };
}

export function planFixes(text, result, { rules } = {}) {
  const hints = hintReplacements(rules);
  const ranges = protectedRanges(text);
  const skipped = [];
  const changes = [];
  const proposed = new Set();
  for (const finding of result.suppressed ?? []) skipped.push({ ...findingSummary(finding), reason: 'exempt' });
  for (const finding of result.violations ?? []) {
    const summary = findingSummary(finding);
    if (finding.sourceScope !== 'match') { skipped.push({ ...summary, reason: `scope-${finding.sourceScope ?? 'unknown'}` }); continue; }
    if (!finding.suggestedReplacement) { skipped.push({ ...summary, reason: 'missing-replacement' }); continue; }
    if (hints.has(finding.suggestedReplacement)) { skipped.push({ ...summary, reason: 'replacement-hint' }); continue; }
    const start = finding.charOffset?.start;
    const end = finding.charOffset?.end;
    if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start || text.slice(start, end) !== finding.match) { skipped.push({ ...summary, reason: 'stale-offset' }); continue; }
    if (ranges.some((range) => start < range.end && end > range.start)) { skipped.push({ ...summary, reason: 'protected-region' }); continue; }
    proposed.add(`${summary.ruleId}:${start}`);
    changes.push({ ...summary, start, end, replacement: finding.suggestedReplacement, kind: 'replacement' });
  }
  for (const finding of result.violations ?? []) {
    if (!finding.splitSuggestion) continue;
    const summary = findingSummary(finding);
    if (finding.sourceScope !== 'match') continue;
    if (proposed.has(`${summary.ruleId}:${finding.charOffset?.start}`)) continue;
    if (finding.charOffset && text.slice(finding.charOffset.start, finding.charOffset.end) !== finding.match) { skipped.push({ ...summary, reason: 'stale-offset' }); continue; }
    const split = locateSplit(text, finding);
    if (!split) { skipped.push({ ...summary, reason: 'split-anchor-missing' }); continue; }
    if (split.reason) { skipped.push({ ...summary, reason: split.reason }); continue; }
    if (ranges.some((range) => split.start < range.end && split.end > range.start)) { skipped.push({ ...summary, reason: 'protected-region' }); continue; }
    changes.push({ ...summary, ...split });
  }
  changes.sort((left, right) => right.start - left.start || right.end - left.end);
  const accepted = [];
  for (const change of changes) {
    if (accepted.some((other) => change.start < other.end && change.end > other.start)) { skipped.push({ ...change, reason: 'overlap' }); continue; }
    accepted.push(change);
  }
  let fixed = text;
  for (const change of accepted) fixed = fixed.slice(0, change.start) + change.replacement + fixed.slice(change.end);
  const order = (left, right) => (left.start ?? 0) - (right.start ?? 0);
  return {
    applied: accepted.map((change) => ({ ...change, preview: preview(change.kind === 'split' ? change.anchor : change.match, change.replacement) })).sort(order),
    skipped: skipped.sort((left, right) => (left.charOffset?.start ?? -1) - (right.charOffset?.start ?? -1)),
    text: fixed,
    changed: accepted.length > 0,
  };
}

async function writeAtomic(file, text) {
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
  try {
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
}

const remainingFindings = (result) => (result.violations ?? []).map((finding) => ({ ruleId: finding.ruleId ?? finding.type, type: finding.type, severity: finding.severity, charOffset: finding.charOffset, match: finding.match }));

function runLoop(original, analyze, rulesFor) {
  const initial = analyze(original);
  const iterations = [];
  let text = original;
  let report = initial;
  let best = { score: initial.score, text: original, report: initial };
  let collected = [];
  for (let index = 1; index <= MAX_LOOP_ITERATIONS; index += 1) {
    const plan = planFixes(text, report, { rules: rulesFor(report) });
    if (!plan.changed) { iterations.push({ iteration: index, score: report.score, applied: 0, note: 'no-safe-fixes' }); break; }
    const nextReport = analyze(plan.text);
    const improved = nextReport.score > report.score;
    iterations.push({ iteration: index, scoreBefore: report.score, scoreAfter: nextReport.score, applied: plan.applied.length, skipped: plan.skipped.length, ...(improved ? {} : { note: 'oscillation-stop' }) });
    collected = collected.concat(plan.applied);
    if (!improved) break;
    text = plan.text;
    report = nextReport;
    best = { score: report.score, text, report };
  }
  return { initialScore: initial.score, iterations, best, applied: collected };
}

export async function fixFiles(files, { analyze, rulesFor, write = false, loop = false, stdinText = null } = {}) {
  const summary = { mode: loop ? 'loop' : 'fix', write, applied: 0, skipped: 0, files: [] };
  let hasRemaining = false;
  let hasError = false;
  const entries = [...(stdinText === null ? [] : [{ file: null, original: stdinText }])];
  for (const file of files) {
    try { entries.push({ file, original: await fs.readFile(file, 'utf8') }); } catch (error) { hasError = true; summary.files.push({ file, error: error.message }); }
  }
  for (const { file, original } of entries) {
    try {
      const entry = { file };
      if (loop) {
        const outcome = runLoop(original, (text) => analyze(text, file), rulesFor);
        entry.iterations = outcome.iterations;
        entry.scoreBefore = outcome.initialScore;
        entry.bestScore = outcome.best.score;
        entry.finalScore = outcome.best.score;
        entry.applied = outcome.applied;
        entry.remaining = remainingFindings(outcome.best.report);
        entry.write = 'simulated';
        if (write && file && outcome.best.text !== original && outcome.applied.length) {
          const preserved = compareTokens(original, outcome.best.text);
          entry.preserve = preserved;
          if (preserved.missing.length || preserved.added.length) entry.write = 'aborted';
          else { await writeAtomic(file, outcome.best.text); entry.write = 'written'; }
        }
        summary.applied += outcome.applied.length;
      } else {
        const before = analyze(original, file);
        const plan = planFixes(original, before, { rules: rulesFor(before) });
        const after = analyze(plan.text, file);
        Object.assign(entry, { scoreBefore: before.score, scoreAfter: after.score, applied: plan.applied, skipped: plan.skipped, remaining: remainingFindings(after), write: plan.changed ? 'dry-run' : 'untouched' });
        if (write && file && plan.changed) {
          const preserved = compareTokens(original, plan.text);
          entry.preserve = preserved;
          if (preserved.missing.length || preserved.added.length) {
            entry.write = 'aborted';
            entry.suspects = plan.applied.map((change) => change.ruleId);
          } else {
            await writeAtomic(file, plan.text);
            entry.write = 'written';
          }
        }
        summary.applied += plan.applied.length;
        summary.skipped += plan.skipped.length;
      }
      if (entry.remaining.length) hasRemaining = true;
      summary.files.push(entry);
    } catch (error) {
      hasError = true;
      summary.files.push({ file, error: error.message });
    }
  }
  summary.exitCode = hasError ? 2 : hasRemaining ? 1 : 0;
  return summary;
}
