import type { MultiLineString, MultiPolygon, Polygon, Position } from "geojson";
import type { LatLng } from "./geo.ts";

export type KmzResult = {
  name: string;
  point: LatLng;
  area?: Polygon | MultiPolygon;
  roads?: MultiLineString;
};

const coordinates = (positions: Position[]) =>
  `<coordinates>${positions.map(([lng, lat]) => `${lng},${lat}`).join(" ")}</coordinates>`;

const ring = (tag: string, positions: Position[]) => `<${tag}><LinearRing>${coordinates(positions)}</LinearRing></${tag}>`;

const polygon = ([outer, ...holes]: Position[][]) =>
  `<Polygon>${ring("outerBoundaryIs", outer)}${holes.map((hole) => ring("innerBoundaryIs", hole)).join("")}</Polygon>`;

const placemark = (name: string, geometry: string) =>
  `<Placemark><name>${name}</name><styleUrl>#result</styleUrl>${geometry}</Placemark>`;

function toFolder({ name, point, area, roads }: KmzResult) {
  const parts = [placemark(name, `<Point>${coordinates([[point.lng, point.lat]])}</Point>`)];
  if (area) {
    const polygons = area.type === "Polygon" ? [area.coordinates] : area.coordinates;
    parts.push(placemark("Area", `<MultiGeometry>${polygons.map(polygon).join("")}</MultiGeometry>`));
  }
  if (roads) {
    const lines = roads.coordinates.map((line) => `<LineString>${coordinates(line)}</LineString>`);
    parts.push(placemark("Roads", `<MultiGeometry>${lines.join("")}</MultiGeometry>`));
  }
  return `<Folder><name>${name}</name>${parts.join("")}</Folder>`;
}

/** `color` berbentuk "#rrggbb". `results[].name` tidak boleh berisi karakter khusus XML. */
export function toKml(title: string, color: string, results: KmzResult[]) {
  // KML menulis warna terbalik: alfa, biru, hijau, merah.
  const bgr = color.slice(5, 7) + color.slice(3, 5) + color.slice(1, 3);
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${title}</name><Style id="result"><LineStyle><color>ff${bgr}</color><width>2</width></LineStyle><PolyStyle><color>40${bgr}</color></PolyStyle></Style>${results.map(toFolder).join("")}</Document></kml>`;
}

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

/** KMZ adalah ZIP berisi satu berkas doc.kml. */
export async function toKmz(kml: string) {
  const name = new TextEncoder().encode("doc.kml");
  const data = new TextEncoder().encode(kml);
  const packed = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();

  // Bagian yang sama pada kepala berkas dan daftar isi ZIP. Tanggalnya 1 Januari 1980.
  const entry = new DataView(new ArrayBuffer(26));
  entry.setUint16(0, 20, true);
  entry.setUint16(4, 8, true);
  entry.setUint16(8, 0x21, true);
  entry.setUint32(10, crc32(data), true);
  entry.setUint32(14, packed.byteLength, true);
  entry.setUint32(18, data.length, true);
  entry.setUint16(22, name.length, true);

  const directorySize = 46 + name.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, 30 + name.length + packed.byteLength, true);

  return new Blob(
    ["PK\x03\x04", entry, name, packed, "PK\x01\x02\x14\x00", entry, new Uint8Array(14), name, end],
    { type: "application/vnd.google-earth.kmz" },
  );
}
