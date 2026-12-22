// Career Galaxy: every career becomes a feature vector, PCA squashes it onto a 2-D map,
// and k-means groups careers into families. Similar careers end up close together.
import { CAREERS, STEPS, RIASEC, RIASEC_NAMES } from "./data.js";
import { bestPath } from "./graph.js";
import { tfidf, zscore, pca, kmeans, silhouette } from "./ml.js";

export const FEATURE_WEIGHTS = { interests: 1.6, text: 1.0, numbers: 0.35 };

export function careerFeatures(graph, careers = CAREERS) {
  const allStreams = ["PCM", "PCB", "PCMB", "COM", "ARTS"];
  const docs = careers.map((c) => [c.name, c.day, ...c.routes.flat().map((s) => STEPS[s].name)].join(" "));
  const text = tfidf(docs);
  const paths = careers.map((c) => bestPath(graph, allStreams, c.id, "cost"));
  const numeric = [
    zscore(paths.map((p) => Math.log1p(p.years))),
    zscore(paths.map((p) => Math.log1p((p.cost[0] + p.cost[1]) / 2))),
    zscore(careers.map((c) => Math.log((c.start[0] + c.start[1]) / 2))),
    zscore(careers.map((c) => c.competition)),
    zscore(careers.map((c) => (c.govt === true ? 1 : c.govt === "mixed" ? 0.5 : 0))),
  ];
  const rows = careers.map((c, i) => [
    ...c.riasec.map((x) => x * FEATURE_WEIGHTS.interests),
    ...text.vectors[i].map((x) => x * FEATURE_WEIGHTS.text),
    ...numeric.map((col) => col[i] * FEATURE_WEIGHTS.numbers),
  ]);
  return { rows, vocabSize: text.vocab.length };
}

// The heavy maths (PCA + k-means for 5 values of k) takes ~175 ms on a laptop and much longer on a phone,
// so scripts/build-galaxy.js runs it once and saves the result in js/galaxy-data.js. The app just loads that.
// A test checks the saved file still matches a fresh computation, so it can't silently go stale.
export function computeGalaxy(graph, { kRange = [5, 6, 7, 8, 9] } = {}) {
  const { rows, vocabSize } = careerFeatures(graph);
  const map = pca(rows, 2);
  const points = rows.map((r) => map.project(r));

  // Pick the number of families with the best silhouette score.
  let best = null;
  for (const k of kRange) {
    const km = kmeans(rows, k, { seed: 11 });
    const s = silhouette(rows, km.labels);
    if (!best || s > best.silhouette) best = { k, silhouette: s, ...km };
  }

  const clusters = Array.from({ length: best.k }, (_, c) => {
    const members = CAREERS.filter((_, i) => best.labels[i] === c);
    const r = RIASEC.map((_, j) => members.reduce((s, m) => s + m.riasec[j], 0) / members.length);
    const top = RIASEC.map((t, j) => [t, r[j]]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => RIASEC_NAMES[t]);
    const xy = [0, 1].map((d) => members.reduce((s, m) => s + points[CAREERS.indexOf(m)][d], 0) / members.length);
    return { id: c, name: top.join(" & "), members: members.map((m) => m.id), xy: xy.map((v) => Math.round(v * 1e6) / 1e6) };
  });
  // Two families can share the same top interests; make the names unique.
  const seen = {};
  clusters.forEach((c) => { seen[c.name] = (seen[c.name] || 0) + 1; if (seen[c.name] > 1) c.name += ` ${["", "", "II", "III", "IV"][seen[c.name]]}`; });

  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return {
    points: CAREERS.map((c, i) => ({ id: c.id, x: r6(points[i][0]), y: r6(points[i][1]), cluster: best.labels[i] })),
    clusters,
    k: best.k,
    silhouette: r6(best.silhouette),
    explained: map.explained.map(r6),
    dims: rows[0].length,
    vocabSize,
    // Only the interest part of PCA is needed to place a student (their text and numbers sit at the average,
    // which contributes zero after centring), so only those 6 numbers per axis are kept.
    student: { mean: map.mean.slice(0, RIASEC.length).map(r6), axes: map.components.map((v) => v.slice(0, RIASEC.length).map(r6)) },
  };
}

// Turn saved galaxy data into something the app can use, including placing a student on the map.
export function galaxyFrom(data) {
  const { mean, axes } = data.student;
  return {
    ...data,
    projectStudent: (vec) => axes.map((ax) => ax.reduce((s, a, j) => s + a * (vec[j] * FEATURE_WEIGHTS.interests - mean[j]), 0)),
  };
}

let cache = null;
export function buildGalaxy(graph, opts) {
  return (cache ??= galaxyFrom(computeGalaxy(graph, opts)));
}
