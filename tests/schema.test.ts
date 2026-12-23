import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectSchema } from '../src/lib/schema.ts';

const valid = {
  title: 'A project',
  summary: 'One line.',
  date: '2026-12-01',
  types: ['writeup'],
  problem: 'p',
  stack: 's',
  result: 'r',
};

test('a valid header parses, with defaults', () => {
  const parsed = projectSchema.safeParse(valid);
  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.draft, false);
  assert.deepEqual(parsed.data?.tags, []);
});

test('missing summary fails and names the field', () => {
  const { summary, ...rest } = valid;
  const parsed = projectSchema.safeParse(rest);
  assert.equal(parsed.success, false);
  assert.ok(parsed.error?.issues.some((i) => i.path.includes('summary')));
});

test('empty types fails', () => {
  assert.equal(projectSchema.safeParse({ ...valid, types: [] }).success, false);
});

test('unknown type fails', () => {
  assert.equal(projectSchema.safeParse({ ...valid, types: ['rl'] }).success, false);
});

test('repo must be a URL', () => {
  assert.equal(projectSchema.safeParse({ ...valid, repo: 'not a url' }).success, false);
});
