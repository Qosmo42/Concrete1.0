import assert from "node:assert/strict";
import { test } from "node:test";
import { COVER_COLOR, coverColor, GAIN_COLOR, gainColor, lossColor, paintTile, type ColorOf } from "./forest.ts";

/** Kode yang tampil dari semua kode yang mungkin ada. */
const shown = (colorOf: ColorOf) => Array.from({ length: 256 }, (_, code) => code).filter((code) => colorOf(code));

test("lossColor hanya menampilkan tahun di dalam rentang, termasuk kedua ujungnya", () => {
  assert.equal(shown(lossColor({ from: 2001, to: 2025 })).length, 25);
  assert.deepEqual(shown(lossColor({ from: 2003, to: 2005 })), [3, 4, 5]);
  assert.deepEqual(lossColor({ from: 2001, to: 2025 })(1), [255, 200, 40]);
  assert.deepEqual(lossColor({ from: 2001, to: 2025 })(25), [110, 10, 110]);
});

test("gainColor menampilkan periode sejak tahun awal", () => {
  const periods = (from: number) => [0, 1, 2, 3, 4].filter((code) => gainColor(from)(code));
  assert.deepEqual(periods(2000), [1, 2, 3, 4]);
  assert.deepEqual(periods(2010), [3, 4]);
  assert.deepEqual(periods(2015), [4]);
});

test("paintTile mewarnai piksel berkode dan mengosongkan sisanya", () => {
  const source = new Uint8ClampedArray([255, 0, 4, 255, 255, 0, 0, 255, 0, 0, 0, 0]);
  assert.deepEqual([...paintTile(source, 12, gainColor(2000))], [...GAIN_COLOR, 255, 0, 0, 0, 0, 0, 0, 0, 0]);
  const gray = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
  assert.deepEqual([...paintTile(gray, 12, coverColor)], [...COVER_COLOR, 255, 0, 0, 0, 0]);
});

test("paintTile mengabaikan kepadatan bila solid", () => {
  const cover2000 = new Uint8ClampedArray([152, 189, 61, 255, 0, 0, 0, 0]);
  assert.deepEqual([...paintTile(cover2000, 12, coverColor, true)], [...COVER_COLOR, 255, 0, 0, 0, 0]);
});

test("paintTile menebalkan kepadatan rendah saat peta diperkecil", () => {
  const faint = new Uint8ClampedArray([40, 0, 1, 255]);
  assert.equal(paintTile(faint, 12, gainColor(2000))[3], 40);
  assert(paintTile(faint, 5, gainColor(2000))[3] > 80);
});
