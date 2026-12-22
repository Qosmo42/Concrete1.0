import type { Geometry, Position } from "geojson";

/** Daerah di peta. Cincinnya berisi [bujur, lintang]; cincin di dalam cincin berarti lubang. */
export type Region = { name: string; detail?: string; rings: Position[][] };

// Pencarian nama OpenStreetMap: gratis tanpa API key, untuk pemakaian wajar (dikirim hanya saat tombol Cari ditekan).
const NOMINATIM_URL = "https://nominatim.openstreetmap.org";
const TIMEOUT_MS = 20_000;

type Place = { name: string; display_name: string; geojson: Geometry };

export function ringsOf(geometry: Geometry): Position[][] {
  if (geometry.type === "Polygon") return geometry.coordinates;
  if (geometry.type === "MultiPolygon") return geometry.coordinates.flat();
  return [];
}

async function nominatim<T>(endpoint: string, query: Record<string, string>, signal: AbortSignal): Promise<T> {
  const params = new URLSearchParams({ ...query, format: "jsonv2", polygon_geojson: "1", "accept-language": "en" });
  const res = await fetch(`${NOMINATIM_URL}/${endpoint}?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!res.ok) throw new Error(`Nominatim error ${res.status}`);
  return res.json();
}

/** Daerah yang cocok dengan sebuah nama dan punya batas wilayah. */
export async function searchRegions(name: string, signal: AbortSignal): Promise<Region[]> {
  const places = await nominatim<Place[]>("search", { q: name, polygon_threshold: "0.002", limit: "10" }, signal);
  return places
    .map((place) => ({
      name: place.name,
      detail: place.display_name.split(", ").slice(1).join(", "),
      rings: ringsOf(place.geojson),
    }))
    .filter(({ rings }) => rings.length > 0);
}

/** Provinsi tempat sebuah titik berada, atau null bila titiknya di luar semua provinsi. */
export async function findProvince([lng, lat]: Position, signal: AbortSignal): Promise<Region | null> {
  const place = await nominatim<Partial<Place>>(
    "reverse",
    { lat: String(lat), lon: String(lng), zoom: "5", polygon_threshold: "0.005" },
    signal,
  );
  const rings = place.geojson ? ringsOf(place.geojson) : [];
  return rings.length ? { name: place.name!, rings } : null;
}

/** Posisi di peta Mercator, dari 0 sampai 1 di kedua arah. */
export function toWorld([lng, lat]: Position): Position {
  return [(lng + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2];
}
