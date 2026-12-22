export type LatLng = { lat: number; lng: number };

/** Angka dengan pemisah bahasa Inggris, misalnya 1,261,957.8. */
export const formatNumber = (value: number, digits = 0) => value.toLocaleString("en-US", { maximumFractionDigits: digits });

export function formatDistance(meters: number) {
  return meters >= 1000 ? `${formatNumber(meters / 1000, 2)} km` : `${Math.round(meters)} m`;
}

export function formatArea(squareMeters: number) {
  if (squareMeters >= 1e6) return `${formatNumber(squareMeters / 1e6, 2)} km²`;
  if (squareMeters >= 1e4) return `${formatNumber(squareMeters / 1e4, 2)} ha`;
  return `${Math.round(squareMeters)} m²`;
}

export function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} hr ${minutes % 60} min` : `${minutes} min`;
}

const EQUATOR_RADIUS = 6378137;
const ECCENTRICITY_SQUARED = 0.00669437999;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Luas bumi yang pipih dibanding bola berjari-jari khatulistiwa, di sebuah lintang. */
const flatness = (sinLat: number) => (1 - ECCENTRICITY_SQUARED) / (1 - ECCENTRICITY_SQUARED * sinLat ** 2) ** 2;

/** Luas satu piksel peta Mercator dalam hektare. `v` adalah posisi tegaknya dan `size` sisinya, dari lebar dunia 0–1. */
export function pixelHectares(v: number, size: number) {
  const sinLat = Math.tanh(Math.PI * (1 - 2 * v));
  return ((2 * Math.PI * EQUATOR_RADIUS * size) ** 2 * (1 - sinLat ** 2) * flatness(sinLat)) / 1e4;
}

/** Luas bumi dari khatulistiwa sampai sebuah lintang, per radian bujur, dibagi kuadrat jari-jari khatulistiwa. */
function bandArea(lat: number) {
  const e = Math.sqrt(ECCENTRICITY_SQUARED);
  const sinLat = Math.sin(toRadians(lat));
  return ((1 - ECCENTRICITY_SQUARED) / 2) * (sinLat / (1 - ECCENTRICITY_SQUARED * sinLat ** 2) + Math.atanh(e * sinLat) / e);
}

/** Luas poligon di permukaan bumi dalam meter persegi. */
export function polygonArea(points: LatLng[]) {
  const sum = points.reduce((total, point, index) => {
    const next = points[(index + 1) % points.length];
    return total + (toRadians(next.lng - point.lng) * (bandArea(point.lat) + bandArea(next.lat))) / 2;
  }, 0);
  return Math.abs(sum) * EQUATOR_RADIUS ** 2;
}

/** Jarak terpendek di permukaan bumi dalam meter, dengan rumus Lambert untuk elipsoid. */
export function distance(from: LatLng, to: LatLng) {
  const flattening = 1 - Math.sqrt(1 - ECCENTRICITY_SQUARED);
  const reduced = ({ lat }: LatLng) => Math.atan((1 - flattening) * Math.tan(toRadians(lat)));
  const middle = (reduced(from) + reduced(to)) / 2;
  const half = (reduced(to) - reduced(from)) / 2;
  const chord =
    Math.sin(half) ** 2 + Math.cos(reduced(from)) * Math.cos(reduced(to)) * Math.sin(toRadians(to.lng - from.lng) / 2) ** 2;
  if (chord === 0) return 0;
  const angle = 2 * Math.asin(Math.sqrt(chord));
  const x = ((angle - Math.sin(angle)) * (Math.sin(middle) * Math.cos(half)) ** 2) / (1 - chord);
  const y = ((angle + Math.sin(angle)) * (Math.cos(middle) * Math.sin(half)) ** 2) / chord;
  return EQUATOR_RADIUS * (angle - (flattening / 2) * (x + y));
}

/** Titik-titik lingkaran beradius beberapa kilometer di sekeliling sebuah titik. */
export function circleAround({ lat, lng }: LatLng, radius: number): LatLng[] {
  const curve = 1 - ECCENTRICITY_SQUARED * Math.sin(toRadians(lat)) ** 2;
  const northRadius = (EQUATOR_RADIUS * (1 - ECCENTRICITY_SQUARED)) / curve ** 1.5;
  const eastRadius = (EQUATOR_RADIUS / Math.sqrt(curve)) * Math.cos(toRadians(lat));
  return Array.from({ length: 120 }, (_, i) => {
    const bearing = (i / 60) * Math.PI;
    return {
      lat: lat + ((radius * Math.cos(bearing)) / northRadius) * (180 / Math.PI),
      lng: lng + ((radius * Math.sin(bearing)) / eastRadius) * (180 / Math.PI),
    };
  });
}

/** Membuka garis rute Valhalla: selisih koordinat yang disandikan, dengan enam angka desimal. */
export function decodePolyline(text: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const readDelta = () => {
    let value = 0;
    let shift = 0;
    let chunk: number;
    do {
      chunk = text.charCodeAt(index++) - 63;
      value |= (chunk & 0x1f) << shift;
      shift += 5;
    } while (chunk >= 0x20);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (index < text.length) {
    lat += readDelta();
    lng += readDelta();
    points.push({ lat: lat / 1e6, lng: lng / 1e6 });
  }
  return points;
}
