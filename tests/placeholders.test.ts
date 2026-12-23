import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMissing, findPlaceholders, REQUIRED_FIELDS } from '../src/lib/placeholders.ts';

test('finds keys whose value starts with TODO', () => {
  assert.deepEqual(findPlaceholders({ name: 'TODO: Your Name', url: 'https://x.dev' }), ['name']);
});

test('returns nothing when filled in', () => {
  assert.deepEqual(findPlaceholders({ name: 'Ada' }), []);
});

test('only a leading TODO counts', () => {
  assert.deepEqual(findPlaceholders({ intro: 'I wrote TODO lists' }), []);
});

test('findMissing lists required keys that are absent or blank', () => {
  const required = ['name', 'intro', 'bio'] as const;
  assert.deepEqual(findMissing({ name: 'Ada', bio: '   ' }, required), ['intro', 'bio']);
});

test('findMissing returns nothing when every required key is filled', () => {
  assert.deepEqual(findMissing({ name: 'Ada', intro: 'Hi', bio: 'Bio' }, ['name', 'intro', 'bio']), []);
});

test('every field the site uses is required', () => {
  assert.deepEqual(
    [...REQUIRED_FIELDS].sort(),
    ['cvPath', 'description', 'email', 'githubUrl', 'headline', 'intro', 'linkedinUrl', 'name', 'url'],
  );
});
