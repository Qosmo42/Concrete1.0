import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scorePresentation, pickLowViewed, parseInsightsPayload,
  normalizeConnector, connectorConnected, isLocalUrl,
  recutPlan, mergeRecutFields, mergeRecutBrief,
} from '../tools/network-review.mjs';

test('NR-01 dark open and missing thumb are watch-risk, not invented views', () => {
  const r = scorePresentation({
    caption: 'Good morning Palatine',
    hasVideo: true,
    hasThumb: false,
    darkOpen: true,
    durationSec: 12,
  });
  assert.equal(r.watchRisk, true);
  assert.ok(r.issues.includes('dark_open'));
  assert.ok(r.issues.includes('no_thumbnail'));
  assert.ok(r.score < 55);
});

test('NR-02 a TPO hook with thumb and license scores clean', () => {
  const r = scorePresentation({
    caption: 'TPO drain before freeze-thaw. IL #104.018326',
    voiceover: 'Clear the TPO drains this week.',
    hasVideo: true,
    hasThumb: true,
    darkOpen: false,
    durationSec: 18,
  });
  assert.equal(r.watchRisk, false);
  assert.ok(r.score >= 70);
});

test('NR-03 low viewed only ranks pieces that actually have counts', () => {
  const none = pickLowViewed([{ assetId: 'A', views: null }, { assetId: 'B' }]);
  assert.equal(none.low.length, 0);
  assert.match(none.note, /unknown/i);
  const ranked = pickLowViewed([
    { assetId: 'A', views: 12 },
    { assetId: 'B', views: 400 },
    { assetId: 'C', views: 380 },
  ]);
  assert.deepEqual(ranked.low, ['A']);
});

test('NR-04 local connector may have no key', () => {
  const row = normalizeConnector({
    name: 'Ollama',
    kind: 'openai_compatible',
    url: 'http://127.0.0.1:11434/v1',
    auth: 'none',
  });
  assert.equal(isLocalUrl(row.url), true);
  assert.equal(connectorConnected(row), true);
  const locked = normalizeConnector({ name: 'Cloud', url: 'https://api.example.com/v1', auth: 'bearer' });
  assert.equal(connectorConnected(locked), false);
});

test('NR-05 insights JSON is parsed, never filled in', () => {
  const rows = parseInsightsPayload({ posts: [{ assetId: 'AST-1', views: 90, comments: [{ text: 'nice roof' }] }] });
  assert.equal(rows[0].views, 90);
  assert.equal(rows[0].comments[0], 'nice roof');
  assert.deepEqual(parseInsightsPayload({ hello: true }), []);
});

test('NR-06 recut maps dark open into lighting and a brief, no invented views', () => {
  const plan = recutPlan({ issues: ['dark_open', 'no_thumbnail'] });
  assert.equal(plan.canRecut, true);
  assert.ok(plan.fields.lighting);
  assert.ok(plan.fields.composition);
  assert.match(plan.brief, /dark/i);
  assert.equal(/[0-9]{3,} views/.test(plan.brief), false);
  const merged = mergeRecutFields({ lighting: 'Dusk on TPO' }, plan);
  assert.match(merged.lighting, /Recut:/);
  assert.match(mergeRecutBrief('TPO drain reel', plan), /RECUT FROM REVIEWER/);
});

test('NR-07 clean piece with no low-views flag is not recut', () => {
  const plan = recutPlan({ issues: [] });
  assert.equal(plan.canRecut, false);
  const low = recutPlan({ issues: [] }, { lowViewed: true });
  assert.equal(low.canRecut, true);
  assert.match(low.brief, /first second/i);
});
