import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { handle, retrieve, factSheet } from "../api/ask.js";
import { pca, kmeans, silhouette, tfidf } from "../js/ml.js";
import { buildGalaxy } from "../js/galaxy.js";
import { buildGraph } from "../js/graph.js";
import { salaryCurve } from "../js/salary.js";
import { CAREER_BY_ID, CAREERS } from "../js/data.js";

// A fake API client: records the request and returns a canned response. No network, no cost.
const fake = (reply, stop = "end_turn") => {
  const calls = [];
  return { calls, client: { beta: { messages: { create: async (req) => { calls.push(req); return { stop_reason: stop, model: req.model, content: [{ type: "text", text: reply }] }; } } } } };
};

test("PCA finds the main direction and k-means separates obvious groups", () => {
  const rows = [[0, 0], [0.1, 0.1], [0.2, 0], [5, 5], [5.1, 5.2], [4.9, 5]];
  const p = pca(rows, 1);
  assert.ok(p.explained[0] > 0.95);
  const km = kmeans(rows, 2);
  assert.equal(new Set(km.labels.slice(0, 3)).size, 1);
  assert.notEqual(km.labels[0], km.labels[3]);
  assert.ok(silhouette(rows, km.labels) > 0.9);
  assert.ok(tfidf(["doctor hospital", "doctor clinic", "code software", "code app", "art paint", "art draw"]).vocab.includes("doctor"));
});

test("Career Galaxy groups related careers together and is deterministic", () => {
  const g = buildGalaxy(buildGraph());
  const fam = Object.fromEntries(g.points.map((p) => [p.id, p.cluster]));
  assert.equal(fam.doctor, fam.nurse, "doctor and nurse share a family");
  assert.equal(fam.software, fam.datasci);
  assert.notEqual(fam.doctor, fam.software);
  assert.ok(g.k >= 5 && g.k <= 9);
  assert.equal(g.points.length, CAREERS.length);
});

test("salary curve starts and passes through the sourced anchors", () => {
  const c = CAREER_BY_ID.software;
  const s = salaryCurve(c);
  assert.ok(Math.abs(s[0].lo - c.start[0]) < 1e-9 && Math.abs(s[5].hi - c.five[1]) < 1e-9);
  assert.ok(s[10].hi > s[5].hi && s[10].hi - s[5].hi < s[5].hi - s[0].hi, "growth slows after year 5");
});

test("retrieval finds the right careers for a question", () => {
  assert.ok(retrieve("how much does MBBS cost and is NEET needed?").includes("doctor"));
  assert.ok(retrieve("I want to design clothes, what about NIFT").includes("fashion"));
  assert.match(factSheet("doctor"), /NEET/);
});

test("profile mode: AI output becomes a quiz profile; unknown fields stay unset", async () => {
  const { client, calls } = fake(JSON.stringify({
    interests: { R: 0.2, I: 0.9, A: 0.3, S: 0.8, E: 0.4, C: 0.5 },
    stage: "12", stream: "PCB", budget: null, years: null, govt: "yes", location: null, exams: null,
    summary: "ਤੁਹਾਨੂੰ ਲੋਕਾਂ ਦੀ ਮਦਦ ਕਰਨਾ ਪਸੰਦ ਹੈ।",
  }));
  const [status, body] = await handle({ mode: "profile", text: "ਮੈਨੂੰ ਬਾਇਓਲੋਜੀ ਅਤੇ ਲੋਕਾਂ ਦੀ ਮਦਦ ਕਰਨਾ ਪਸੰਦ ਹੈ" }, { client, Anthropic, ip: "t1" });
  assert.equal(status, 200);
  assert.equal(body.profile.stream, "PCB");
  assert.equal(body.profile.interests.length, 12);
  assert.equal(body.profile.budget, undefined);
  assert.equal(calls[0].output_config.format.type, "json_schema");
  assert.equal(calls[0].fallbacks, "default");
});

test("chat mode: question is answered from retrieved facts only", async () => {
  const { client, calls } = fake("MBBS takes about 5.5 years.");
  const [status, body] = await handle({ mode: "chat", text: "How long is MBBS?", careerIds: ["nurse"] }, { client, Anthropic, ip: "t2" });
  assert.equal(status, 200);
  assert.ok(body.careers.includes("doctor") && body.careers.includes("nurse"));
  const sent = calls[0].messages.at(-1).content;
  assert.match(sent, /<facts>[\s\S]*Doctor \(MBBS\)[\s\S]*<\/facts>/);
});

test("bad input, refusals and the per-person limit are handled", async () => {
  const { client } = fake("x", "refusal");
  assert.equal((await handle({ mode: "chat", text: "" }, { client, Anthropic }))[0], 400);
  assert.equal((await handle({ mode: "chat", text: "x".repeat(700) }, { client, Anthropic }))[0], 400);
  assert.deepEqual((await handle({ mode: "chat", text: "hi" }, { client, Anthropic, ip: "t3" }))[1], { refused: true });
  let last;
  for (let i = 0; i < 30; i++) last = await handle({ mode: "chat", text: "hi" }, { client, Anthropic, ip: "t4" });
  assert.equal(last[0], 429);
});

// Keep this test last: it pauses the AI for the rest of this process.
test("no credit on the account → calm 'ai_paused', and later requests skip the API", async () => {
  const body = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } };
  let calls = 0;
  const client = { beta: { messages: { create: async () => { calls++; throw new Anthropic.BadRequestError(400, body, undefined, new Headers()); } } } };
  const first = await handle({ mode: "chat", text: "How long is MBBS?" }, { client, Anthropic, ip: "t9" });
  assert.deepEqual(first, [503, { error: "ai_paused", reason: "account" }]);
  const second = await handle({ mode: "chat", text: "And BDS?" }, { client, Anthropic, ip: "t9" });
  assert.deepEqual(second, [503, { error: "ai_paused" }]);
  assert.equal(calls, 1);
});
