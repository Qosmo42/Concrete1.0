import assert from "node:assert/strict";
import { test } from "node:test";
import { circleAround, decodePolyline, distance, formatArea, formatDuration, pixelHectares, polygonArea } from "./geo.ts";

test("decodePolyline membaca jawaban Valhalla", () => {
  // Awal rute sungguhan dari -7.25, 112.75.
  assert.deepEqual(decodePolyline("tdoyLo|u`vE"), [{ lat: -7.250011, lng: 112.75004 }]);
  assert.equal(decodePolyline("tdoyLo|u`vExMdCzPdD").length, 3);
});

test("polygonArea sama untuk arah titik mana pun", () => {
  const square = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }, { lat: 0.01, lng: 0.01 }, { lat: 0.01, lng: 0 }];
  // 0,01 derajat di khatulistiwa: 1.113 m ke timur dan 1.106 m ke utara.
  assert.ok(Math.abs(polygonArea(square) - 1113.19 * 1105.74) < 100);
  assert.ok(Math.abs(polygonArea(square) - polygonArea(square.toReversed())) < 1e-3);
});

test("luas dan durasi ditulis dalam satuan yang sesuai", () => {
  assert.equal(formatArea(950), "950 m²");
  assert.equal(formatArea(25000), "2.5 ha");
  assert.equal(formatArea(3.2e6), "3.2 km²");
  assert.equal(formatDuration(20), "1 min");
  assert.equal(formatDuration(3599), "1 hr 0 min");
});

test("pixelHectares sesuai luas elipsoid bumi", () => {
  // Seluruh permukaan bumi 510,07 juta km²; peta Mercator tidak memuat 0,37% di dekat kedua kutub.
  const rows = 4096;
  let total = 0;
  for (let row = 0; row < rows; row++) total += pixelHectares((row + 0.5) / rows, 1 / rows) * rows;
  assert.ok(Math.abs(total / 100 / (510.07e6 * 0.9963) - 1) < 0.001, String(total));
});

test("jarak dan lingkaran sesuai geodesi WGS84", () => {
  // Acuan dari pyproj.
  const near = (value: number, expected: number) => assert.ok(Math.abs(value / expected - 1) < 1e-5, `${value} bukan ${expected}`);
  near(distance({ lat: 0, lng: 101 }, { lat: 1, lng: 101 }), 110574.4);
  near(distance({ lat: 0, lng: 101 }, { lat: 0, lng: 102 }), 111319.5);
  near(distance({ lat: -7, lng: 106 }, { lat: -8, lng: 114 }), 889862.6);
  assert.equal(distance({ lat: -7, lng: 106 }, { lat: -7, lng: 106 }), 0);
  const center = { lat: -7.25, lng: 112.75 };
  for (const point of circleAround(center, 10_000)) assert.ok(Math.abs(distance(center, point) - 10_000) < 5);
});
