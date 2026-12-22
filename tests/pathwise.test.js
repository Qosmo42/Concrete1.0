import { test } from "node:test";
import assert from "node:assert/strict";
import { CAREERS, STEPS, STREAMS, SOURCES, FAMILIES } from "../js/data.js";
import { buildGraph, shortestPath, bestPath, reachableCareers } from "../js/graph.js";
import { recommend, planB, similarity, interestVector, QUIZ } from "../js/recommend.js";

const g = buildGraph();
const yes = (letters) => QUIZ.interests.map((q) => (letters.includes(q.t) ? 1 : 0));
const base = { stage: "12", budget: "any", years: "long", govt: "any", location: "india", exams: "yes" };

test("dataset is complete and consistent", () => {
  assert.equal(CAREERS.length, 46);
  assert.equal(new Set(CAREERS.map((c) => c.id)).size, 46, "ids are unique");
  for (const c of CAREERS) {
    assert.equal(c.riasec.length, 6, c.id);
    assert.ok(FAMILIES[c.family], `${c.id} family`);
    assert.ok(c.start[0] <= c.start[1] && c.five[0] <= c.five[1], `${c.id} salary ranges`);
    assert.ok(c.competition >= 1 && c.competition <= 5, c.id);
    for (const s of c.src) assert.ok(SOURCES[s], `${c.id} source ${s}`);
    for (const r of c.routes) for (const s of r) assert.ok(STEPS[s], `${c.id} step ${s}`);
    assert.ok(Object.keys(STREAMS).some((s) => bestPath(g, [s], c.id)), `${c.id} reachable from some stream`);
  }
});

test("Dijkstra picks the cheapest route: government MBBS, not private", () => {
  const p = shortestPath(g, "stream:PCB", "career:doctor", "cost");
  assert.deepEqual(p.steps.map((s) => s.id), ["mbbs_govt"]);
  assert.deepEqual(p.exams, ["NEET"]);
});

test("cost vs years metrics can choose different routes", () => {
  const cheap = shortestPath(g, "stream:PCM", "career:mech", "cost");
  assert.deepEqual(cheap.steps.map((s) => s.id), ["diploma_eng"]);
  const sw = shortestPath(g, "stream:PCM", "career:software", "years");
  assert.equal(sw.years, 3, "BCA is the fastest route to software");
});

test("eligibility follows streams", () => {
  assert.equal(shortestPath(g, "stream:PCM", "career:doctor"), null, "PCM cannot do MBBS");
  assert.ok(shortestPath(g, "stream:PCMB", "career:doctor"), "PCMB can");
  assert.ok(shortestPath(g, "stream:ARTS", "career:lawyer"));
  assert.equal(shortestPath(g, "stream:ARTS", "career:pilot"), null);
});

test("Plan B: with JEE off the table, a PCM student can still become a software engineer via BCA", () => {
  const blocked = new Set(["JEE"]);
  const p = shortestPath(g, "stream:PCM", "career:software", "cost", blocked);
  assert.ok(p && !p.exams.includes("JEE"));
  assert.equal(shortestPath(g, "stream:PCM", "career:civil", "cost", blocked).steps[0].id, "diploma_eng");
  const alts = planB(g, { ...base, stream: "PCB" }, "doctor", "NEET").map((a) => a.career.id);
  assert.ok(!alts.includes("doctor") && !alts.includes("dentist") && !alts.includes("vet"));
  assert.ok(alts.some((id) => ["nurse", "physio", "pharmacist", "lab", "nutrition"].includes(id)), alts.join());
});

test("BFS: more careers open up after B.Tech CSE than after B.Arch", () => {
  assert.ok(reachableCareers(g, "step:btech_cse").length > reachableCareers(g, "step:barch").length);
});

test("similarity compares the shape of interests", () => {
  assert.ok(similarity([1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]) > 0.99);
  assert.ok(similarity([1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 1]) < 0.5);
  assert.deepEqual(interestVector([]), [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
});

test("recommender: creative arts student gets design careers on top", () => {
  const top = recommend(g, { ...base, stream: "ARTS", interests: yes(["A"]) }, 5).map((r) => r.career.id);
  assert.ok(top.some((id) => ["uxdesign", "fashion", "animator", "interior", "creator"].includes(id)), top.join());
  assert.ok(!top.includes("doctor"), "not eligible from Arts");
});

test("recommender: tight budget pushes expensive careers down", () => {
  const p = { ...base, stream: "PCM", interests: yes(["R", "C"]) };
  const rank = (prof) => recommend(g, prof, 46).findIndex((r) => r.career.id === "pilot");
  assert.ok(rank({ ...p, budget: "low" }) > rank(p));
});

test("score breakdown adds up and stays in 0..1", () => {
  for (const r of recommend(g, { ...base, stream: "PCMB", interests: yes(["I", "S"]) }, 46)) {
    const sum = r.breakdown.reduce((s, b) => s + b.points, 0);
    assert.ok(Math.abs(sum - r.score) < 1e-9);
    assert.ok(r.score >= 0 && r.score <= 1);
  }
});
