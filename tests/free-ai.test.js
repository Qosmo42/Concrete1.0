import { test } from "node:test";
import assert from "node:assert/strict";
import { understand, keywordSignal, readSlots, clauses } from "../js/understand.js";
import { answer, intentOf, mentionedCareers } from "../js/answer.js";
import { buildGraph } from "../js/graph.js";
import { recommend } from "../js/recommend.js";

const graph = buildGraph();

test("Hinglish: stream, budget, exam fear and interests are all read", () => {
  const u = understand("Main PCB mein hoon, biology aur logon ki help karna pasand hai, par NEET se dar lagta hai. Budget around 5 lakh.");
  assert.equal(u.profile.stream, "PCB");
  assert.equal(u.profile.budget, "mid");
  assert.equal(u.profile.exams, "avoid");
  assert.ok(u.scores.S > 0.6 && u.scores.I > 0.6);
  const top = recommend(graph, u.profile, 5).map((r) => r.career.id);
  assert.ok(!top.slice(0, 2).includes("doctor"), "fear of NEET should push MBBS down");
});

test("Punjabi (Gurmukhi): non-medical, computers, government job", () => {
  const u = understand("ਮੈਂ ਨਾਨ ਮੈਡੀਕਲ ਵਿੱਚ ਹਾਂ, ਮੈਨੂੰ ਕੰਪਿਊਟਰ ਅਤੇ ਗਣਿਤ ਪਸੰਦ ਹੈ, ਸਰਕਾਰੀ ਨੌਕਰੀ ਚਾਹੀਦੀ ਹੈ");
  assert.equal(u.profile.stream, "PCM");
  assert.equal(u.profile.govt, "yes");
  assert.ok(u.scores.I > 0.7);
});

test("negation counts against an interest, and stays inside its clause", () => {
  assert.deepEqual(clauses("I love drawing but maths is boring"), ["i love drawing", "maths is boring"]);
  const kw = keywordSignal("I love drawing but maths is boring");
  assert.ok(kw.A > 0 && kw.I < 0);
  assert.equal(readSlots("I don't want a government job").govt, "private");
});

test("nothing is guessed: no stream or budget unless the student says so", () => {
  const u = understand("I like helping people");
  assert.equal(u.profile.stream, undefined);
  assert.equal(u.profile.budget, undefined);
  assert.equal(u.profile.stage, "10");
});

test("meaning (embedding similarities) shifts interests even without keywords", () => {
  const sem = { R: 0.62, I: 0.3, A: 0.28, S: 0.25, E: 0.3, C: 0.27 };
  const u = understand("I keep taking apart old radios to see what is inside", sem);
  assert.ok(u.scores.R > u.scores.A + 0.1);
});

test("free chat: intents and career names in 3 languages", () => {
  assert.equal(intentOf("MBBS ki fees kitni hai?"), "cost");
  assert.equal(intentOf("nurse salary"), "salary");
  assert.equal(intentOf("NEET ke bina doctor jaisa kya?"), "planb");
  assert.deepEqual(mentionedCareers("ਵਕੀਲ ਕਿਵੇਂ ਬਣੀਏ"), ["lawyer"]);
  assert.deepEqual(mentionedCareers("CA vs bank po"), ["ca", "bankpo"]);
});

test("free chat answers come only from the data, and admit what isn't covered", () => {
  const fees = answer(graph, "MBBS ki fees kitni hai?");
  assert.match(fees.text, /₹0\.1–10 lakh/);
  const plan = answer(graph, "NEET ke bina doctor jaisa kya kar sakte hain?");
  assert.match(plan.text, /If NEET doesn't work out/);
  assert.ok(!/MBBS/.test(plan.text.split("\n").slice(1).join(" ")));
  assert.match(answer(graph, "best colleges for law?").text, /doesn't track colleges/);
  assert.match(answer(graph, "what is quantum gardening").text, /couldn't match/);
  assert.equal(answer(graph, "and the salary?", { contextIds: ["nurse"] }).careers[0], "nurse");
});
