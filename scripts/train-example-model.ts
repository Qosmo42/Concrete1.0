// Trains the example ML demo's model with no libraries: a 2-16-16-2 network,
// SGD with momentum and cross-entropy loss. Writes the weights to model.json.
// Run: node scripts/train-example-model.ts
import { writeFileSync } from 'node:fs';
import { makeSpirals, mulberry32 } from '../src/content/projects/example-ml-demo/data.ts';
import { predict, type Model } from '../src/content/projects/example-ml-demo/mlp.ts';

const SIZES = [2, 16, 16, 2];
const EPOCHS = 3000;
const LR = 0.05;
const MOMENTUM = 0.9;
const BATCH = 32;

const rng = mulberry32(42);
const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng());

const model: Model = {
  layers: SIZES.slice(1).map((out, i) => ({
    weights: Array.from({ length: out }, () => Array.from({ length: SIZES[i] }, () => gauss() * Math.sqrt(2 / SIZES[i]))),
    biases: Array(out).fill(0),
  })),
};
const velocity = model.layers.map((l) => ({ w: l.weights.map((r) => r.map(() => 0)), b: l.biases.map(() => 0) }));

const data = makeSpirals(200, 1);

function forward(x: number[]) {
  const acts: number[][] = [x];
  model.layers.forEach((layer, i) => {
    const prev = acts[acts.length - 1];
    const z = layer.weights.map((row, j) => row.reduce((s, w, k) => s + w * prev[k], layer.biases[j]));
    if (i < model.layers.length - 1) acts.push(z.map((v) => Math.max(0, v)));
    else {
      const m = Math.max(...z);
      const e = z.map((v) => Math.exp(v - m));
      const s = e.reduce((a, b) => a + b, 0);
      acts.push(e.map((v) => v / s));
    }
  });
  return acts;
}

for (let epoch = 0; epoch < EPOCHS; epoch++) {
  const order = data.map((_, i) => i).sort(() => rng() - 0.5);
  for (let start = 0; start < order.length; start += BATCH) {
    const batch = order.slice(start, start + BATCH);
    const grads = model.layers.map((l) => ({ w: l.weights.map((r) => r.map(() => 0)), b: l.biases.map(() => 0) }));
    for (const idx of batch) {
      const { x, y } = data[idx];
      const acts = forward(x);
      // Softmax + cross-entropy gradient: p - onehot.
      let delta = acts[acts.length - 1].map((p, j) => p - (j === y ? 1 : 0));
      for (let li = model.layers.length - 1; li >= 0; li--) {
        const prev = acts[li];
        delta.forEach((d, j) => {
          grads[li].b[j] += d;
          prev.forEach((a, k) => (grads[li].w[j][k] += d * a));
        });
        if (li > 0) {
          const layer = model.layers[li];
          delta = prev.map((a, k) => (a > 0 ? delta.reduce((s, d, j) => s + d * layer.weights[j][k], 0) : 0));
        }
      }
    }
    model.layers.forEach((layer, li) => {
      layer.weights.forEach((row, j) =>
        row.forEach((_, k) => {
          velocity[li].w[j][k] = MOMENTUM * velocity[li].w[j][k] - (LR * grads[li].w[j][k]) / batch.length;
          row[k] += velocity[li].w[j][k];
        }),
      );
      layer.biases.forEach((_, j) => {
        velocity[li].b[j] = MOMENTUM * velocity[li].b[j] - (LR * grads[li].b[j]) / batch.length;
        layer.biases[j] += velocity[li].b[j];
      });
    });
  }
}

const accuracy = data.filter(({ x, y }) => {
  const p = predict(model, x);
  return (p[1] > p[0] ? 1 : 0) === y;
}).length / data.length;

const round = (v: number) => Math.round(v * 1e4) / 1e4;
const rounded: Model = { layers: model.layers.map((l) => ({ weights: l.weights.map((r) => r.map(round)), biases: l.biases.map(round) })) };
writeFileSync(new URL('../src/content/projects/example-ml-demo/model.json', import.meta.url), JSON.stringify(rounded));
console.log(`training accuracy: ${(accuracy * 100).toFixed(1)}%`);
