import { ORIGIN_LAT, ORIGIN_LON } from "../config/landmarks";
import type { SeismicEvent } from "../types";

const WOLFX_CENC_URL = "https://api.wolfx.jp/cenc_eqlist.json";
const USGS_URL =
  `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${ORIGIN_LAT}&longitude=${ORIGIN_LON}&maxradiuskm=350&minmagnitude=2.5&limit=12&orderby=time`;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

export function azimuthToZhDirection(deg: number): string {
  const dirs = ["正北", "东北", "正东", "东南", "正南", "西南", "正西", "西北"];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function parseWolfxResponse(data: Record<string, unknown>): SeismicEvent[] {
  const events: SeismicEvent[] = [];
  for (const [key, val] of Object.entries(data)) {
    if (key === "md5" || !val || typeof val !== "object") continue;
    const row = val as Record<string, unknown>;
    const lat = Number(row.latitude);
    const lon = Number(row.longitude);
    const mag = Number(row.magnitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(mag)) continue;

    const distKm = haversineDistanceKm(ORIGIN_LON, ORIGIN_LAT, lon, lat);
    if (distKm > 350) continue;

    const az = bearingDeg(ORIGIN_LON, ORIGIN_LAT, lon, lat);
    events.push({
      id: String(row.EventID || key),
      place: String(row.location || "四川盆地周边"),
      magnitude: Math.round(mag * 10) / 10,
      depthKm: Math.round((Number(row.depth) || 10) * 10) / 10,
      time: String(row.time || ""),
      distKm: Math.round(distKm),
      azimuthDeg: Math.round(az),
      directionLabel: azimuthToZhDirection(az),
      lon,
      lat
    });
  }
  events.sort((a, b) => (a.time < b.time ? 1 : -1));
  return events.slice(0, 8);
}

function parseUsgsResponse(data: {
  features?: Array<{
    id: string;
    properties: { place?: string; mag?: number; time?: number };
    geometry: { coordinates: [number, number, number] };
  }>;
}): SeismicEvent[] {
  if (!Array.isArray(data?.features)) return [];
  const events: SeismicEvent[] = [];
  for (const feat of data.features) {
    const coords = feat.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    const depthKm = Math.round((Number(coords[2]) || 10) * 10) / 10;
    const mag = Number(feat.properties?.mag ?? 0);
    const distKm = haversineDistanceKm(ORIGIN_LON, ORIGIN_LAT, lon, lat);
    if (distKm > 350) continue;
    const az = bearingDeg(ORIGIN_LON, ORIGIN_LAT, lon, lat);
    const ts = feat.properties?.time ? new Date(feat.properties.time).toISOString().slice(0, 16).replace("T", " ") : "";
    events.push({
      id: feat.id,
      place: feat.properties?.place || "Sichuan Basin",
      magnitude: Math.round(mag * 10) / 10,
      depthKm,
      time: ts,
      distKm: Math.round(distKm),
      azimuthDeg: Math.round(az),
      directionLabel: azimuthToZhDirection(az),
      lon,
      lat
    });
  }
  return events.slice(0, 8);
}

export async function fetchRecentSichuanSeismic(): Promise<{
  source: "cenc" | "usgs" | "fallback";
  events: SeismicEvent[];
}> {
  try {
    const res = await fetch(WOLFX_CENC_URL, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json = (await res.json()) as Record<string, unknown>;
      const parsed = parseWolfxResponse(json);
      if (parsed.length > 0) {
        return { source: "cenc", events: parsed };
      }
    }
  } catch {
    // Fallback to USGS
  }

  try {
    const res = await fetch(USGS_URL, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json = await res.json();
      const parsed = parseUsgsResponse(json);
      if (parsed.length > 0) {
        return { source: "usgs", events: parsed };
      }
    }
  } catch {
    // Fallback static seismic context
  }

  return {
    source: "fallback",
    events: [
      {
        id: "ref-longmenshan",
        place: "龙门山断裂带中段参考方位（实时接口暂不可达）",
        magnitude: 3.2,
        depthKm: 12,
        time: "参考记录",
        distKm: 78,
        azimuthDeg: 308,
        directionLabel: "西北",
        lon: 103.42,
        lat: 31.1
      }
    ]
  };
}
