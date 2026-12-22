import assert from "node:assert/strict";
import { test } from "node:test";
import { ringsOf, toWorld } from "./regions.ts";

test("toWorld menempatkan titik di peta Mercator", () => {
  assert.deepEqual(toWorld([0, 0]), [0.5, 0.5]);
  assert.equal(toWorld([-180, 0])[0], 0);
  assert(Math.abs(toWorld([0, 85.0511287798])[1]) < 1e-9);
});

test("ringsOf mengambil semua cincin dan mengabaikan titik", () => {
  const ring = [[0, 0], [0, 1], [1, 1], [0, 0]];
  assert.deepEqual(ringsOf({ type: "Polygon", coordinates: [ring, ring] }), [ring, ring]);
  assert.deepEqual(ringsOf({ type: "MultiPolygon", coordinates: [[ring], [ring, ring]] }), [ring, ring, ring]);
  assert.deepEqual(ringsOf({ type: "Point", coordinates: [0, 0] }), []);
});
