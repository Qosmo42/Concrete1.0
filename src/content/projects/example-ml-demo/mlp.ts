// A tiny multilayer perceptron: forward pass only, in plain TypeScript.
export type Layer = { weights: number[][]; biases: number[] }; // weights[out][in]
export type Model = { layers: Layer[] };

function softmax(z: number[]): number[] {
  const max = Math.max(...z);
  const exps = z.map((v) => Math.exp(v - max));
  const sum = exps.reduce((s, v) => s + v, 0);
  return exps.map((v) => v / sum);
}

/** Class probabilities: ReLU on hidden layers, softmax on the last. */
export function predict(model: Model, input: number[]): number[] {
  let a = input;
  model.layers.forEach((layer, i) => {
    const z = layer.weights.map((row, j) => row.reduce((s, w, k) => s + w * a[k], layer.biases[j]));
    a = i === model.layers.length - 1 ? softmax(z) : z.map((v) => Math.max(0, v));
  });
  return a;
}
