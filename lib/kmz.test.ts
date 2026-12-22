import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, inflateRawSync } from "node:zlib";
import { toKml, toKmz } from "./kmz.ts";

test("toKml menulis titik, lubang poligon, dan jalan dengan urutan bujur lalu lintang", () => {
  const kml = toKml("Uji", "#1f5fc4", [
    {
      name: "Titik 1",
      point: { lat: -7, lng: 112 },
      area: { type: "Polygon", coordinates: [[[1, 2], [3, 4], [5, 6], [1, 2]], [[7, 8], [9, 10], [11, 12], [7, 8]]] },
      roads: { type: "MultiLineString", coordinates: [[[1, 2], [3, 4]]] },
    },
    { name: "Titik 2", point: { lat: -8, lng: 113 } },
  ]);
  assert.match(kml, /<Point><coordinates>112,-7<\/coordinates>/);
  assert.match(kml, /<innerBoundaryIs><LinearRing><coordinates>7,8 9,10 11,12 7,8</);
  assert.match(kml, /<LineString><coordinates>1,2 3,4</);
  assert.match(kml, /<color>ffc45f1f<\/color>/);
  assert.equal(kml.match(/<Folder>/g)?.length, 2);
  assert.equal(kml.match(/<Polygon>/g)?.length, 1);
});

test("toKmz membuat ZIP yang isinya bisa dibaca kembali", async () => {
  const kml = `<kml>${"é".repeat(5000)}</kml>`;
  const zip = Buffer.from(await (await toKmz(kml)).arrayBuffer());
  const packedSize = zip.readUInt32LE(18);
  const data = inflateRawSync(zip.subarray(37, 37 + packedSize));
  assert.equal(data.toString(), kml);
  assert.equal(zip.readUInt32LE(14), crc32(data));
  assert.equal(zip.toString("latin1", 30, 37), "doc.kml");
  const directory = zip.readUInt32LE(zip.length - 6);
  assert.equal(zip.readUInt32LE(directory), 0x02014b50);
  assert.equal(directory + zip.readUInt32LE(zip.length - 10), zip.length - 22);
});
