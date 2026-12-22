import type { FeatureCollection, LineString, MultiLineString, MultiPolygon, Polygon } from "geojson";
import { decodePolyline, type LatLng } from "@/lib/geo";

// Server Valhalla publik FOSSGIS: gratis tanpa API key, untuk pemakaian wajar.
const VALHALLA_URL = "https://valhalla1.openstreetmap.de";

export type TravelMode = "pedestrian" | "bicycle" | "auto";

// Jalan per ruas hanya diminta untuk durasi pendek; di atas ini datanya bisa puluhan MB.
export const MAX_ROAD_MINUTES = 15;

// Server publik kadang menggantung; tanpa batas ini tombol akan "Menghitung…" selamanya.
const TIMEOUT_MS = 30_000;

const valhalla = async <T>(endpoint: string, request: object, signal: AbortSignal): Promise<T> => {
  const params = new URLSearchParams({ json: JSON.stringify(request) });
  const res = await fetch(`${VALHALLA_URL}/${endpoint}?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!res.ok) throw new Error(`Valhalla ${endpoint} error ${res.status}`);
  return res.json();
};

const toLocation = (point: LatLng) => ({ lat: point.lat, lon: point.lng });

export async function fetchIsochrone(origin: LatLng, mode: TravelMode, minutes: number, signal: AbortSignal) {
  const result = await valhalla<FeatureCollection<Polygon | MultiPolygon>>(
    "isochrone",
    {
      locations: [toLocation(origin)],
      costing: mode,
      contours: [{ time: minutes }],
      polygons: true,
      generalize: 20,
    },
    signal,
  );
  return result.features[0].geometry;
}

// Ruas jalan yang terjangkau dalam `minutes`, digabung menjadi satu MultiLineString
// agar ribuan ruas tetap ringan digambar.
export async function fetchReachableRoads(origin: LatLng, mode: TravelMode, minutes: number, signal: AbortSignal) {
  const expansion = await valhalla<FeatureCollection<LineString, { duration: number }>>(
    "expansion",
    {
      locations: [toLocation(origin)],
      costing: mode,
      contours: [{ time: minutes }],
      action: "isochrone",
      skip_opposites: true,
      expansion_properties: ["duration"],
    },
    signal,
  );
  const roads: MultiLineString = {
    type: "MultiLineString",
    coordinates: expansion.features
      .filter((edge) => edge.properties.duration <= minutes * 60)
      .map((edge) => edge.geometry.coordinates),
  };
  return roads;
}

export type Route = { line: LatLng[]; meters: number; seconds: number };

/** Rute yang melewati semua titik sesuai urutannya. */
export async function fetchRoute(points: LatLng[], mode: TravelMode, signal: AbortSignal): Promise<Route> {
  const { trip } = await valhalla<{ trip: { legs: { shape: string }[]; summary: { length: number; time: number } } }>(
    "route",
    { locations: points.map(toLocation), costing: mode, directions_type: "none" },
    signal,
  );
  return {
    line: trip.legs.flatMap((leg) => decodePolyline(leg.shape)),
    meters: trip.summary.length * 1000,
    seconds: trip.summary.time,
  };
}
