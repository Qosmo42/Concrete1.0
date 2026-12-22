import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSeries, lossRatio, niceCeiling, seriesStats } from "./forest-stats.ts";

const series = (from: number, ...values: number[]) => values.map((ha, i) => ({ year: from + i, ha }));

test("seriesStats menghitung total, puncak, dan tren", () => {
  const stats = seriesStats(series(2018, 10, 20, 30, 40));
  assert.equal(stats.total, 100);
  assert.equal(stats.mean, 25);
  assert.deepEqual([stats.max.year, stats.min.year], [2021, 2018]);
  assert.equal(stats.slope, 10);
  assert.equal(stats.trendAt(2018), 10);
});

test("perubahan bersih hanya memakai tahun yang dimiliki kedua deret", () => {
  const loss = series(2016, 1000, 1000, 5, 6);
  const gain = series(2018, 4, 1, 100);
  assert.deepEqual(compareSeries(loss, gain, { from: 2018, to: 2019 }), { lossHa: 11, gainHa: 5, netHa: -6 });
});

test("rasio tanpa pertumbuhan tidak menjadi tak hingga", () => {
  assert.equal(lossRatio(5, 2), 2.5);
  assert.equal(lossRatio(5, 0), null);
});

test("niceCeiling memberi batas sumbu yang bulat", () => {
  assert.deepEqual([0, 37, 100, 101, 612, 950].map(niceCeiling), [1, 40, 100, 200, 800, 1000]);
});
