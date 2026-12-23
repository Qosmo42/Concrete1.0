// Direct-sun study: sun position (astronomy-engine), real mountain skyline, and ray tests against the house model.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import * as Astronomy from 'astronomy-engine';
import { SITE, ROOMS, OUTDOOR, H, mergeGeoms, planToLatLon } from './model.js';

const D2R = Math.PI / 180;
export const TZ = 'Pacific/Auckland';
export const GEO = (() => { const [lat, lon] = planToLatLon(11.25, 5.14); return { lat, lon, height: SITE.fgl }; })();

// --- time helpers: NZ local wall-clock -> UTC Date (handles NZST/NZDT) ---
const fmt = new Intl.DateTimeFormat('en-NZ', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export function tzOffsetMinutes(utcDate) {
  const p = Object.fromEntries(fmt.formatToParts(utcDate).map(x => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUTC - utcDate.getTime()) / 60000);
}
export function localToUTC(y, m, d, hours) {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) + hours * 3600e3);
  let off = tzOffsetMinutes(guess);
  let t = new Date(guess.getTime() - off * 60e3);
  const off2 = tzOffsetMinutes(t);
  if (off2 !== off) t = new Date(guess.getTime() - off2 * 60e3);
  return t;
}

// --- sun & moon ---
const observer = new Astronomy.Observer(GEO.lat, GEO.lon, GEO.height);
export function sunAltAz(date) {
  const eq = Astronomy.Equator(Astronomy.Body.Sun, date, observer, true, true);
  const hz = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  return { alt: hz.altitude, az: hz.azimuth, dist: eq.dist };
}
export function moonInfo(date) {
  const eq = Astronomy.Equator(Astronomy.Body.Moon, date, observer, true, true);
  const hz = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  const illum = Astronomy.Illumination(Astronomy.Body.Moon, date);
  const phase = Astronomy.MoonPhase(date);
  return { alt: hz.altitude, az: hz.azimuth, frac: illum.phase_fraction, phase };
}
export function siderealDeg(date) { return Astronomy.SiderealTime(date) * 15; } // Greenwich apparent sidereal time
export { Astronomy };

// --- skyline ---
let HORIZON = null;
export function setHorizon(h) { HORIZON = h; }
export function horizonAlt(az) {
  if (!HORIZON) return 0;
  const a = HORIZON.altitude, step = HORIZON.step_deg, n = a.length;
  const f = ((az % 360) + 360) % 360 / step, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
  return a[i] * (1 - t) + a[j] * t;
}

// direction to an (alt, az) in the plan frame (x toward bearing 201.8, z toward 291.8)
const ux = [Math.sin(SITE.bearingX * D2R), Math.cos(SITE.bearingX * D2R)];
const uz = [Math.sin(SITE.bearingZ * D2R), Math.cos(SITE.bearingZ * D2R)];
export function dirPlan(alt, az, out = new THREE.Vector3()) {
  const ca = Math.cos(alt * D2R), e = ca * Math.sin(az * D2R), n = ca * Math.cos(az * D2R);
  return out.set(e * ux[0] + n * ux[1], Math.sin(alt * D2R), e * uz[0] + n * uz[1]);
}
// direction in three.js world (x=E, y=up, z=S)
export function dirWorld(alt, az, out = new THREE.Vector3()) {
  const ca = Math.cos(alt * D2R);
  return out.set(ca * Math.sin(az * D2R), Math.sin(alt * D2R), -ca * Math.cos(az * D2R));
}

// --- occlusion ---
export function buildBVH(geoms) {
  const g = mergeGeoms(geoms.map(x => x.index ? x.toNonIndexed() : x));
  g.boundsTree = new MeshBVH(g);
  return g.boundsTree;
}

export function samplePoints(spaces, step = 0.4) {
  return spaces.map(sp => {
    const pts = [];
    for (const r of sp.rects) {
      const [x0, z0, x1, z1] = r;
      const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        const x = x0 + (i + 0.5) * (x1 - x0) / nx, z = z0 + (k + 0.5) * (z1 - z0) / nz;
        pts.push(new THREE.Vector3(x, 0, z));
      }
    }
    return { ...sp, pts };
  });
}

const ray = new THREE.Ray(), tmpD = new THREE.Vector3();
// Analyse one local date. Returns per-space: sunHours (any part of the floor sunlit), meanHours (area-weighted),
// peak sunlit fraction, and a per-step sunlit fraction profile.
export function analyseDay(bvh, spaces, y, m, d, { stepMin = 6, floorY = H.ffl + 0.02, useTerrain = true } = {}) {
  const out = spaces.map(s => ({ id: s.id, name: s.name, any: 0, mean: 0, peak: 0, profile: [] }));
  let sunUpTerrain = 0, sunUpFlat = 0; const times = [];
  for (let min = 0; min < 1440; min += stepMin) {
    const t = localToUTC(y, m, d, (min + stepMin / 2) / 60);
    const s = sunAltAz(t);
    const hours = stepMin / 60;
    if (s.alt > 0) sunUpFlat += hours;
    const hz = useTerrain ? horizonAlt(s.az) : 0;
    const visible = s.alt > Math.max(hz, -0.5);
    if (visible) sunUpTerrain += hours;
    times.push({ min, alt: s.alt, az: s.az, visible });
    dirPlan(s.alt, s.az, tmpD);
    spaces.forEach((sp, i) => {
      let lit = 0;
      if (visible) {
        const yy = sp.floorY ?? floorY;
        for (const p of sp.pts) {
          ray.origin.set(p.x, yy, p.z); ray.direction.copy(tmpD);
          ray.origin.addScaledVector(tmpD, 0.02);
          const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
          if (!hit) lit++;
        }
      }
      const frac = sp.pts.length ? lit / sp.pts.length : 0;
      out[i].profile.push(+frac.toFixed(3));
      if (lit > 0) out[i].any += hours;
      out[i].mean += frac * hours;
      out[i].peak = Math.max(out[i].peak, frac);
    });
  }
  return { spaces: out, sunUpTerrain, sunUpFlat, times, stepMin };
}

export function studySpaces(step = 0.4) {
  const indoor = ROOMS.map(r => ({ ...r, floorY: (r.floor ?? H.ffl) + 0.02, kind: 'indoor' }));
  const outdoor = OUTDOOR.map(r => ({ ...r, floorY: r.id === 'deck' ? 0.22 : 0.05, kind: 'outdoor' }));
  return samplePoints([...indoor, ...outdoor], step);
}
