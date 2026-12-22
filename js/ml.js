// Small, dependency-free ML toolkit used by the Career Galaxy:
//   TF-IDF text vectors → feature matrix → PCA (2-D map) + k-means (career families).
// Everything is deterministic (seeded), so the map looks the same on every load and in tests.

const STOP = new Set("a an and the of to in on for with or as at by from your you is are be it its this that into about after more most work working people other their them they who what when then than help".split(" "));

export function tokenize(text) {
  return text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
}

// TF-IDF: words that are common in one career's text but rare across careers get high weight.
export function tfidf(docs) {
  const tokens = docs.map(tokenize);
  const df = new Map();
  tokens.forEach((t) => new Set(t).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const vocab = [...df.keys()].filter((w) => df.get(w) >= 2 && df.get(w) < docs.length * 0.5).sort();
  const index = new Map(vocab.map((w, i) => [w, i]));
  const n = docs.length;
  const vectors = tokens.map((t) => {
    const v = new Array(vocab.length).fill(0);
    t.forEach((w) => { if (index.has(w)) v[index.get(w)] += 1; });
    for (let i = 0; i < v.length; i++) if (v[i]) v[i] = (v[i] / t.length) * Math.log(n / df.get(vocab[i]));
    return normalize(v);
  });
  return { vocab, vectors };
}

export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const norm = (a) => Math.sqrt(dot(a, a));
export function normalize(a) { const n = norm(a); return n ? a.map((x) => x / n) : a; }
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dist2 = (a, b) => a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0);
const mean = (rows) => rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);

export function zscore(values) {
  const m = values.reduce((s, x) => s + x, 0) / values.length;
  const sd = Math.sqrt(values.reduce((s, x) => s + (x - m) ** 2, 0) / values.length) || 1;
  return values.map((x) => (x - m) / sd);
}

// Seeded random numbers (mulberry32) so results are reproducible.
export function rng(seed = 42) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// PCA via power iteration with deflation on the covariance matrix.
// Returns the mean, the top-k principal directions, and how much variance each one explains.
export function pca(rows, k = 2, iters = 300) {
  const mu = mean(rows);
  const X = rows.map((r) => sub(r, mu));
  const d = mu.length;
  const cov = Array.from({ length: d }, () => new Array(d).fill(0));
  for (const r of X) for (let i = 0; i < d; i++) { if (!r[i]) continue; for (let j = 0; j < d; j++) cov[i][j] += r[i] * r[j]; }
  for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) cov[i][j] /= X.length;
  const total = cov.reduce((s, row, i) => s + row[i], 0);
  const components = [], variances = [];
  const rand = rng(7);
  for (let c = 0; c < k; c++) {
    let v = normalize(Array.from({ length: d }, () => rand() - 0.5));
    let lambda = 0;
    for (let it = 0; it < iters; it++) {
      const w = cov.map((row) => dot(row, v));
      lambda = norm(w);
      if (!lambda) break;
      v = w.map((x) => x / lambda);
    }
    // Fix the sign so the map doesn't flip between runs.
    const big = v.reduce((m, x, i) => (Math.abs(x) > Math.abs(v[m]) ? i : m), 0);
    if (v[big] < 0) v = v.map((x) => -x);
    components.push(v);
    variances.push(lambda);
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) cov[i][j] -= lambda * v[i] * v[j];
  }
  return { mean: mu, components, explained: variances.map((x) => x / total), project: (r) => components.map((v) => dot(sub(r, mu), v)) };
}

// k-means with k-means++ seeding; restarts keep the best (lowest inertia) result.
export function kmeans(rows, k, { restarts = 8, iters = 100, seed = 1 } = {}) {
  const rand = rng(seed);
  let best = null;
  for (let r = 0; r < restarts; r++) {
    const centers = [rows[Math.floor(rand() * rows.length)]];
    while (centers.length < k) {
      const d = rows.map((p) => Math.min(...centers.map((c) => dist2(p, c))));
      let t = rand() * d.reduce((s, x) => s + x, 0);
      let i = 0;
      while ((t -= d[i]) > 0 && i < rows.length - 1) i++;
      centers.push(rows[i]);
    }
    let labels = new Array(rows.length).fill(-1);
    for (let it = 0; it < iters; it++) {
      const next = rows.map((p) => centers.reduce((bi, c, ci) => (dist2(p, c) < dist2(p, centers[bi]) ? ci : bi), 0));
      const changed = next.some((l, i) => l !== labels[i]);
      labels = next;
      for (let c = 0; c < k; c++) {
        const members = rows.filter((_, i) => labels[i] === c);
        if (members.length) centers[c] = mean(members);
      }
      if (!changed) break;
    }
    const inertia = rows.reduce((s, p, i) => s + dist2(p, centers[labels[i]]), 0);
    if (!best || inertia < best.inertia) best = { labels, centers: centers.map((c) => [...c]), inertia };
  }
  return best;
}

// Silhouette score (-1..1): how well each point fits its own cluster vs the nearest other one.
export function silhouette(rows, labels) {
  const k = Math.max(...labels) + 1;
  const scores = rows.map((p, i) => {
    const avg = (c) => {
      const m = rows.filter((_, j) => labels[j] === c && j !== i);
      return m.length ? m.reduce((s, q) => s + Math.sqrt(dist2(p, q)), 0) / m.length : 0;
    };
    const a = avg(labels[i]);
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== labels[i]) b = Math.min(b, avg(c));
    return b === Infinity ? 0 : (b - a) / Math.max(a, b);
  });
  return scores.reduce((s, x) => s + x, 0) / scores.length;
}
