import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph } from "../js/graph.js";
import { computeGalaxy, galaxyFrom, FEATURE_WEIGHTS } from "../js/galaxy.js";
import { GALAXY_DATA } from "../js/galaxy-data.js";
import { pca } from "../js/ml.js";
import { careerFeatures } from "../js/galaxy.js";

test("saved galaxy matches a fresh computation (run `npm run build:galaxy` if this fails)", () => {
  assert.deepEqual(computeGalaxy(buildGraph()), GALAXY_DATA);
});

test("placing a student with the saved 6-number axes equals the full PCA projection", () => {
  const graph = buildGraph();
  const { rows } = careerFeatures(graph);
  const map = pca(rows, 2);
  const gx = galaxyFrom(GALAXY_DATA);
  for (const vec of [[1, 0, 0.5, 0.5, 0, 1], [0.2, 0.9, 0.1, 0.8, 0.3, 0.4]]) {
    const full = map.project(map.mean.map((m, j) => (j < 6 ? vec[j] * FEATURE_WEIGHTS.interests : m)));
    gx.projectStudent(vec).forEach((v, i) => assert.ok(Math.abs(v - full[i]) < 1e-4));
  }
});
