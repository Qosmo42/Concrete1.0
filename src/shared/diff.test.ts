import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLineDiff, summarizeDiff } from './diff.ts';

test('computeLineDiff marks identical code as unchanged', () => {
  const code = 'x = 5\ny = 10\nprint(x + y)';
  const diff = computeLineDiff(code, code);
  assert.equal(diff.length, 3);
  assert.ok(diff.every((line) => line.type === 'unchanged'));
  assert.deepEqual(summarizeDiff(diff), { added: 0, removed: 0, unchanged: 3 });
});

test('computeLineDiff detects added and removed lines accurately', () => {
  const original = 'if score >= 80\nprint("Great")';
  const fixed = 'if score >= 80:\n    print("Great")';
  const diff = computeLineDiff(original, fixed);
  const summary = summarizeDiff(diff);
  assert.equal(summary.removed, 2);
  assert.equal(summary.added, 2);
  assert.equal(diff.some((d) => d.type === 'added' && d.content.includes('if score >= 80:')), true);
});
