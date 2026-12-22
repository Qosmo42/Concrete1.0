import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, decide, pasted, ruleFor, budgetCheck, search, tokens } from "../src/engine.ts";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), "utf8"));
const corpus = read("corpus.json"), desk = read("desk.json");
const ix = buildIndex(corpus);
const P = (id: string) => ix.byId.get(id)!;
const item = (id: string) => desk.items.find((i: any) => i.id === id);

test("every pinned quote sits inside its pinned sentences, word for word", () => {
  for (const it of desk.items) for (const pin of [...it.feature, ...it.chapter]) {
    const text = pin.sentences.map((i: number) => P(pin.passage).sentences[i].text).join(" ").replace(/’/g, "'");
    assert.ok(pin.sentences.length > 0, pin.quote);
    assert.ok(text.includes(pin.quote.replace(/’/g, "'")), `${pin.passage}: ${pin.quote}`);
  }
});

test("the headline: $3,000 on page 202, $7,500 on page 12, no chapter page mentions Budget 2026", () => {
  const ins = item("instalments");
  assert.equal(ins.chapter[0].page, 202);
  assert.match(ins.chapter[0].quote, /\$3,000/);
  assert.equal(ins.feature[0].page, 12);
  assert.match(ins.feature[0].quote, /\$7,500/);
  assert.equal(ins.from, 2028);
  assert.deepEqual(corpus.source.chapter_pages_mentioning_budget_2026, []);
});

test("tax year picks the rule", () => {
  assert.equal(ruleFor(item("instalments"), 2027), "chapter");
  assert.equal(ruleFor(item("instalments"), 2028), "budget");
  assert.equal(ruleFor(item("deadline"), 2027), "budget");
  assert.equal(ruleFor(item("objections"), 2028), "unknown");
});

test("the gym and lottery questions are declined at the default bar", () => {
  assert.equal(decide(ix, desk, "Can I deduct my gym membership?", 0.4).kind, "decline");
  assert.equal(decide(ix, desk, "Do I owe tax on lottery winnings?", 0.4).kind, "decline");
  assert.equal(decide(ix, desk, "", 0.4).kind, "decline");
});

test("a fair question is cited and the budget check finds its item", () => {
  const v = decide(ix, desk, "How much is the adoption credit?", 0.4);
  assert.equal(v.kind, "cite");
  if (v.kind === "cite") {
    assert.equal(v.hit.p.page, 101);
    assert.ok(v.budget.some((b) => b.item.id === "flat"));
  }
});

test("search skips footnotes and headings", () => {
  for (const q of desk.questions) for (const h of search(ix, q.q, 8)) assert.ok(!["footnote", "heading"].includes(h.p.kind));
});

test("budget check finds the right item in the top 3 for every recorded question", () => {
  for (const q of desk.questions.filter((q: any) => q.item)) {
    const r = pasted(ix, desk, q, 3);
    const found = r.top.some((h) => budgetCheck(desk, h.p).some((b) => b.item.id === q.item));
    assert.ok(found, q.id);
  }
});

test("budget terms match whole words only", () => {
  const fake = { ...P(item("instalments").chapter[0].passage), section: "", text: "recommissioned" };
  assert.equal(budgetCheck(desk, fake).length, 0);
});

test("tokens drop stop words and plurals", () => {
  assert.deepEqual(tokens("Do I have to pay tax instalments?"), ["pay", "tax", "instalment"]);
});
