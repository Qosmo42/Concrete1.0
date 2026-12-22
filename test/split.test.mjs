import { test } from "node:test";
import assert from "node:assert/strict";
import { splitAtomic, parseUnits, formatUnits, validateSplitBps } from "../src/split.js";

test("reference split: 49.99 USDC at 8500/1000/500 bps", () => {
  const total = parseUnits("49.99");
  assert.equal(total, 49_990_000n);
  const s = splitAtomic(total, { merchantBps: 8500, affiliateBps: 1000, reserveBps: 500 });
  assert.equal(s.affiliate, 4_999_000n); // 4.999
  assert.equal(s.reserve, 2_499_500n); // 2.4995
  assert.equal(s.merchant, 42_491_500n); // 42.4915
  assert.equal(s.merchant + s.affiliate + s.reserve, total);
});

test("dust total: 1 base unit goes entirely to merchant", () => {
  const s = splitAtomic(1n, { merchantBps: 8500, affiliateBps: 1000, reserveBps: 500 });
  assert.deepEqual(s, { merchant: 1n, affiliate: 0n, reserve: 0n });
});

test("awkward total: 3 base units, remainder deterministic", () => {
  const s = splitAtomic(3n, { merchantBps: 3334, affiliateBps: 3333, reserveBps: 3333 });
  assert.equal(s.merchant + s.affiliate + s.reserve, 3n);
  assert.equal(s.merchant, 3n); // both floored shares are 0
});

test("zero affiliate/reserve: merchant gets everything", () => {
  const s = splitAtomic(123_456_789n, { merchantBps: 10000, affiliateBps: 0, reserveBps: 0 });
  assert.deepEqual(s, { merchant: 123_456_789n, affiliate: 0n, reserve: 0n });
});

test("property: shares always sum to total (2000 random cases)", () => {
  let seed = 20261220;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let i = 0; i < 2000; i++) {
    const total = BigInt(Math.floor(rnd() * 10_000_000_000) + 1);
    const a = Math.floor(rnd() * 9000);
    const r = Math.floor(rnd() * (10000 - a));
    const bps = { merchantBps: 10000 - a - r, affiliateBps: a, reserveBps: r };
    if (bps.merchantBps === 0) continue;
    const s = splitAtomic(total, bps);
    assert.equal(s.merchant + s.affiliate + s.reserve, total, `case ${i}`);
    assert.ok(s.merchant >= 0n && s.affiliate >= 0n && s.reserve >= 0n);
    // floored shares never exceed their exact pro-rata value
    assert.ok(s.affiliate * 10000n <= total * BigInt(a));
    assert.ok(s.reserve * 10000n <= total * BigInt(r));
  }
});

test("invalid bps rejected", () => {
  assert.throws(() => validateSplitBps({ merchantBps: 8000, affiliateBps: 1000, reserveBps: 500 }), /sum to 10000/);
  assert.throws(() => validateSplitBps({ merchantBps: 0, affiliateBps: 5000, reserveBps: 5000 }), /merchantBps/);
  assert.throws(() => validateSplitBps({ merchantBps: 10001, affiliateBps: 0, reserveBps: -1 }), /between 0/);
  assert.throws(() => splitAtomic(0n, { merchantBps: 10000, affiliateBps: 0, reserveBps: 0 }), /positive/);
  assert.throws(() => splitAtomic(100, { merchantBps: 10000, affiliateBps: 0, reserveBps: 0 }), /bigint/);
});

test("parse/format round-trip", () => {
  for (const s of ["0.000001", "1", "49.99", "1000000.5"]) {
    assert.equal(formatUnits(parseUnits(s)), s);
  }
  assert.throws(() => parseUnits("1.0000001"), /decimal places/);
  assert.throws(() => parseUnits("-5"), /invalid amount/);
  assert.throws(() => parseUnits("abc"), /invalid amount/);
});
