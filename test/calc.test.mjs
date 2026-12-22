import { test } from "node:test";
import assert from "node:assert/strict";
import { goldHedge, inr, pct, qty, parseAmount, readParams, DEFAULTS } from "../src/calc.js";

// 10 kg at ₹13,000/g, 70% hedged with short futures. Worked by hand.
const base = { quantityKg: 10, pricePerGram: 13000, hedgePct: 70 };

test("+10%: inventory up ₹1.3 crore, hedge down ₹91 lakh, net +₹39 lakh", () => {
  assert.deepEqual(goldHedge({ ...base, movePct: 10 }), {
    grams: 10000, hedgedGrams: 7000, unhedgedGrams: 3000,
    newPricePerGram: 14300,
    originalValue: 13_00_00_000,
    updatedValue: 14_30_00_000,
    inventoryChange: 1_30_00_000,
    hedgeChange: -91_00_000,
    netChange: 39_00_000,
    unhedgedValue: 4_29_00_000, // 3 kg × ₹14,300/g
  });
});

test("−20%: the hedge gains what 70% of the inventory loses", () => {
  const r = goldHedge({ ...base, movePct: -20 });
  assert.equal(r.inventoryChange, -2_60_00_000);
  assert.equal(r.hedgeChange, 1_82_00_000);
  assert.equal(r.netChange, -78_00_000);
  assert.equal(r.updatedValue, 10_40_00_000);
});

test("0% hedged: net = inventory change; 100% hedged: net is exactly zero", () => {
  assert.equal(goldHedge({ ...base, hedgePct: 0, movePct: 5 }).netChange, 65_00_000);
  const full = goldHedge({ ...base, hedgePct: 100, movePct: 5 });
  assert.ok(Object.is(full.netChange, 0));
  assert.equal(full.unhedgedValue, 0);
});

test("no price move: nothing changes, and no −0", () => {
  const r = goldHedge({ ...base, movePct: 0 });
  for (const k of ["inventoryChange", "hedgeChange", "netChange"]) assert.ok(Object.is(r[k], 0), k);
});

test("odd inputs come out exact to the paisa, without floating-point noise", () => {
  const r = goldHedge({ quantityKg: 2.345, pricePerGram: 12345.67, hedgePct: 33, movePct: 7.5 });
  assert.equal(r.originalValue, 28950596.15); // 2,345 g × ₹12,345.67
  for (const v of [r.originalValue, r.updatedValue, r.inventoryChange, r.hedgeChange, r.netChange, r.unhedgedValue]) {
    assert.equal(Math.round(v * 100) / 100, v);
    assert.doesNotMatch(String(v), /e|\.\d{3,}/);
  }
});

test("Indian formatting, exact and signed", () => {
  assert.equal(inr(130000000), "₹13,00,00,000");
  assert.equal(inr(1500000), "₹15,00,000");
  assert.equal(inr(-9100000, { signed: true }), "−₹91,00,000");
  assert.equal(inr(3900000, { signed: true }), "+₹39,00,000");
  assert.equal(inr(28950596.15), "₹2,89,50,596.15");
  assert.equal(pct(7.5, { signed: true }), "+7.5%");
  assert.equal(qty(10000), "10 kg");
  assert.equal(qty(2345), "2.345 kg");
  assert.equal(qty(500), "500 g");
});

test("input parsing and address parameters", () => {
  assert.equal(parseAmount("13,000"), 13000);
  assert.equal(parseAmount("₹12,345.50"), 12345.5);
  assert.ok(Number.isNaN(parseAmount("abc")));
  assert.deepEqual(readParams("?kg=5&price=15000&hedge=50&move=-12.5&title=Hi&theme=dark"),
    { quantityKg: 5, pricePerGram: 15000, hedgePct: 50, movePct: -12.5, title: "Hi", theme: "dark" });
  // Out-of-range or junk values fall back to the defaults.
  const bad = readParams("?kg=0&price=x&hedge=150&move=30&theme=pink");
  assert.deepEqual({ ...bad, title: undefined, theme: undefined }, { ...DEFAULTS, title: undefined, theme: undefined });
  assert.equal(bad.theme, "auto");
});
