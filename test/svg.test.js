import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSvg, WIDTH, HEIGHT } from '../src/svg/render.js';
import { buildWorld } from '../src/mapping.js';
import { sampleWorld } from '../src/data/sample.js';
import { normalize } from '../src/data/normalize.js';
import { THEMES } from '../src/themes.js';
import { describeWorld, formatDate } from '../src/svg/describe.js';

const sample = buildWorld(sampleWorld());

test('SVG is 1200x630 with role=img and an aria-label carrying the stats', () => {
  const svg = renderSvg(sample);
  assert.equal(WIDTH, 1200); assert.equal(HEIGHT, 630);
  assert.match(svg, /^<svg [^>]*width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.match(svg, /role="img"/);
  const label = svg.match(/aria-label="([^"]*)"/)[1];
  assert.match(label, /699 contributions/);
  assert.match(label, /longest streak 21 days/);
  assert.match(label, /current streak 20 days/);
  assert.match(label, /Sample data/);
});

test('SVG contains no script and honours prefers-reduced-motion', () => {
  for (const theme of Object.keys(THEMES)) {
    const svg = renderSvg(sample, { theme });
    assert.ok(!/<script|javascript:|on\w+=/i.test(svg), theme);
    assert.match(svg, /@media \(prefers-reduced-motion:reduce\)\{\*\{animation:none!important\}\}/);
  }
});

test('sample data is labelled SAMPLE DATA in the image; real data is not', () => {
  assert.match(renderSvg(sample), /SAMPLE DATA/);
  const real = buildWorld(normalize({ user: 'octo', from: '2026-01-04', to: '2026-01-10', days: [{ date: '2026-01-05', count: 2 }] }));
  assert.doesNotMatch(renderSvg(real), /SAMPLE DATA/);
});

test('hostile strings in the username are escaped everywhere', () => {
  const evil = `x"><script>alert('1')</script>&`;
  const w = buildWorld(normalize({ user: evil, from: '2026-01-04', to: '2026-01-10', days: [{ date: '2026-01-05', count: 3 }] }));
  const svg = renderSvg(w);
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes(evil));
  assert.ok(svg.includes('x&quot;&gt;&lt;script&gt;alert(&#39;1&#39;)&lt;/script&gt;&amp;'));
});

test('rendering is deterministic', () => {
  assert.equal(renderSvg(buildWorld(sampleWorld())), renderSvg(buildWorld(sampleWorld())));
});

test('an all-quiet world still renders a valid image', () => {
  const w = buildWorld(normalize({ user: 'calm', from: '2026-01-04', to: '2026-02-28', days: [] }));
  const svg = renderSvg(w);
  assert.match(svg, /<\/svg>$/);
  assert.match(svg, /0 contributions/);
  assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
});

test('sample SVG never contains NaN/undefined', () => {
  for (const theme of Object.keys(THEMES)) assert.doesNotMatch(renderSvg(sample, { theme }), /NaN|undefined|Infinity/);
});

test('formatDate is locale independent and rejects junk', () => {
  assert.equal(formatDate('2026-04-16'), 'Apr 16, 2026');
  assert.equal(formatDate('2026-04-16', true), 'Apr 16');
  assert.equal(formatDate('<b>'), '');
  assert.match(describeWorld(sample), /^Isleforge world for Sample data/);
});
