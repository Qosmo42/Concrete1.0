import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph } from "../js/graph.js";
import { recommend, WEIGHTS } from "../js/recommend.js";
import { tune, rocchio, lmsStep } from "../js/feedback.js";

const graph = buildGraph();
const base = { interests: [0.5, 0.5, 1, 1, 0.5, 0.5, 1, 1, 0.5, 0.5, 0.5, 0.5], stage: "12", stream: "PCB", budget: "mid" };

test("no ratings → the profile is unchanged", () => assert.equal(tune(graph, base, []), base));

test("Rocchio moves the interest vector towards liked careers", () => {
  const v = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
  const out = rocchio(v, ["nurse"], []); // nurse is strongly Social
  assert.ok(out[3] > v[3]);
});

test("LMS keeps weights positive and summing to 1", () => {
  const w = lmsStep(WEIGHTS, { interest: 1, budget: 0, exams: 0, time: 0, govt: 0, location: 0 }, 1, 0.3);
  assert.ok(Math.abs(Object.values(w).reduce((s, x) => s + x, 0) - 1) < 1e-9);
  assert.ok(w.interest > WEIGHTS.interest && Object.values(w).every((x) => x > 0));
});

test("👍 on a career pulls similar careers up; 👎 pushes it down", () => {
  const before = recommend(graph, base, 46).map((r) => r.career.id);
  const liked = before[8];
  const up = recommend(graph, tune(graph, base, [{ id: liked, like: true }]), 46).map((r) => r.career.id);
  assert.ok(up.indexOf(liked) < before.indexOf(liked), `${liked} should rise`);
  const top = before[0];
  const down = recommend(graph, tune(graph, base, [{ id: top, like: false }]), 46).map((r) => r.career.id);
  assert.ok(down.indexOf(top) > 0, `${top} should fall from first place`);
});
