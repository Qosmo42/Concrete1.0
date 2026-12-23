import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { predict, type Model } from '../src/content/projects/example-ml-demo/mlp.ts';
import { makeSpirals, mulberry32 } from '../src/content/projects/example-ml-demo/data.ts';

const modelUrl = new URL('../src/content/projects/example-ml-demo/model.json', import.meta.url);

test('a one-layer model gives the expected softmax', () => {
  const model: Model = { layers: [{ weights: [[1, 0], [0, 1]], biases: [0, 0] }] };
  const [a, b] = predict(model, [2, 0]);
  assert.ok(Math.abs(a - 0.8808) < 1e-4);
  assert.ok(Math.abs(b - 0.1192) < 1e-4);
});

test('outputs of a 2-16-16-2 model sum to 1', () => {
  const rng = mulberry32(7);
  const layer = (inp: number, out: number) => ({
    weights: Array.from({ length: out }, () => Array.from({ length: inp }, () => rng() * 2 - 1)),
    biases: Array.from({ length: out }, () => rng() * 2 - 1),
  });
  const model: Model = { layers: [layer(2, 16), layer(16, 16), layer(16, 2)] };
  const sum = predict(model, [0.3, -0.7]).reduce((s, p) => s + p, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('makeSpirals is sized, bounded and deterministic', () => {
  const data = makeSpirals(50, 1);
  assert.equal(data.length, 100);
  for (const { x } of data) for (const v of x) assert.ok(v >= -1 && v <= 1);
  assert.deepEqual(makeSpirals(50, 1), data);
});

test('the shipped model classifies fresh spiral data well', () => {
  const model: Model = JSON.parse(readFileSync(modelUrl, 'utf8'));
  const data = makeSpirals(200, 2);
  const correct = data.filter(({ x, y }) => {
    const p = predict(model, x);
    return (p[1] > p[0] ? 1 : 0) === y;
  }).length;
  assert.ok(correct / data.length >= 0.9, `accuracy ${correct / data.length}`);
});

test('the shipped model file is under 100 KB', () => {
  assert.ok(statSync(modelUrl).size < 100 * 1024);
});
