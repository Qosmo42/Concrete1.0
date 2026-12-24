import { createLightRail, signalLamp } from './SignalFixtures.js';
import * as THREE from 'three';
import { cylPart } from './LuobozhouBarKit.js';
import { JETTY_Y } from './InfinityPoolAndWaterVillas.js';
import { VILLA_SPECS, OUTER_SPINE, MOON_SPINE, houseAxis } from './RiverPlan.js';
import { PAINT as P, beam, strip, polar, band, segment, along, mix, createTerraceKit } from './TerraceKit.js';
import { sofa } from './StreetFitout.js';

const eastY = -0.28;
const half = Math.PI / 2;

function pier(k, x, z, h) {
  k.details.push(
    cylPart(0.156, 0.205, h + 4.1, 8, x, (h - 4.1) / 2, z, P.dark),
    cylPart(0.209, 0.211, 0.11, 8, x, h - 0.475, z, 0x6f87ad)
  );
}

// Sweep the entire deck as a closed volume so inside mitres never reveal the
// river. Short, slightly overlapped floor probes cover all the bends.
function boardwalk(k, curve, stations, halfWidth, height, light, open = () => false) {
  const { plates, ramp, glow, rail, details } = k;
  const points = [],
    left = [],
    right = [],
    y = [];
  for (let j = 0; j < stations.length; j++) {
    const t = stations[j],
      p = curve.getPoint(t),
      d = curve.getTangent(t);
    points.push([p.x, p.z]);
    left.push([p.x + halfWidth * d.z, p.z - halfWidth * d.x]);
    right.push([p.x - halfWidth * d.z, p.z + halfWidth * d.x]);
    y.push(height(t));
  }
  plates.push(strip(left, right, y, 0.255, P.steel));
  for (let j = 0; j + 1 < points.length; j++) {
    const a = points[j],
      b = points[j + 1];
    const rp = ramp(a, b, y[j], y[j + 1], halfWidth * 2 + 0.045, 'stone_terrace');
    const slope = (y[j + 1] - y[j]) / (rp.halfL * 2);
    rp.halfL += 0.24;
    rp.yStart -= slope * 0.24;
    rp.yEnd += slope * 0.24;
    for (const line of [left, right]) {
      if (!open(j, line === left)) {
        rail(line[j], line[j + 1], y[j], y[j + 1], { gap: 2.05, light, deck: false, height: 1.02 });
      }
      const [x, z] = line[j],
        [u, v] = line[j + 1];
      glow.push(beam([x, y[j] - 0.18, z], [u, y[j + 1] - 0.18, v], 0.038, light));
      details.push(beam([x, y[j] - 0.074, z], [u, y[j + 1] - 0.074, v], 0.078, P.limestone));
    }
    if (j % 2 === 0) {
      for (const v of [left, right]) {
        const [x, z] = along(v[j], points[j], 0.16);
        pier(k, x, z, y[j] - 0.18);
      }
      details.push(
        beam([left[j][0], y[j] - 0.29, left[j][1]], [right[j][0], y[j] - 0.29, right[j][1]], 0.12, P.steel)
      );
    }
    // The deck shader owns the panel seams. Keep only the two inset
    // navigation markers at each joint, clear of the walkable centre.
    for (const s of [0.12, 0.88]) {
      const [x, z] = along(left[j], right[j], s);
      glow.push(cylPart(0.052, 0.052, 0.025, 7, x, y[j] + 0.007, z, light));
    }
  }
  return { left, right, y, points };
}

function moonArch(k, a, b, h, size, light) {
  const { details, glow, column } = k;
  const gap = segment(a, b).length;
  for (const p of [a, b]) column(p[0], p[1], h, h + 1.07, 0.136, P.steel);
  // The two radii are offset at the apex, making a crescent in silhouette.
  for (let n = 0; n < 2; n++) {
    let prev;
    for (let i = 0; i <= 20; i++) {
      const t = (i * Math.PI) / 20;
      const [x, z] = along(a, b, 0.5 - (0.5 + n * 0.13) * Math.cos(t) - 0.05 * n * Math.sin(t));
      const y = h + 0.92 + Math.sin(t) * (size + n * 0.64);
      if (prev) {
        details.push(beam(prev, [x, y, z], n ? 0.102 : 0.14, 0x334b71, 7));
        glow.push(beam([prev[0], prev[1] - 0.115, prev[2]], [x, y - 0.115, z], 0.055, light));
      }
      prev = [x, y, z];
      if (n && i % 2 === 0) {
        const inner = along(a, b, 0.5 - 0.5 * Math.cos(t));
        details.push(beam([x, y, z], [inner[0], h + 0.92 + size * Math.sin(t), inner[1]], 0.041, 0x6f87ad));
      }
    }
  }
  const m = along(a, b, 0.5);
  signalLamp(k, m[0], h + size + 0.79, m[1], light, Math.min(0.24, gap * 0.054), 0.18);
}

function northConnection(k, mats) {
  const nodes = MOON_SPINE;
  const path = new THREE.CatmullRomCurve3(nodes.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const stations = Array.from({ length: 19 }, (_, j) => j / 18);
  const height = (t) =>
    t < 2 / 3 ? mix(JETTY_Y + 0.017, 0.324, t * 1.5) + 1.71 * Math.sin(t * 1.5 * Math.PI) : 0.324;
  const { left, right, y } = boardwalk(k, path, stations, 1.865, height, 0x68daff);
  for (const j of [1, 4, 7, 10, 13, 17]) moonArch(k, left[j], right[j], y[j], 3.35, j % 2 ? 0x68e7ff : 0xff6aba);
  for (const line of [left, right]) {
    for (const j of [1, 4, 7, 10, 13]) {
      const u = j === 13 ? 17 : j + 3;
      k.group.add(
        createLightRail([line[j][0], y[j] + 2.76, line[j][1]], [line[u][0], y[u] + 2.76, line[u][1]], {
          bays: 9,
          mats,
        })
      );
    }
  }
  const gate = (i, heading, name, sub) => {
    const a = left[i],
      b = right[i];
    k.sign((a[0] + b[0]) / 2, y[i] + 3.09, (a[1] + b[1]) / 2, heading, name, sub, 3.06, 0.83, 'sky');
  };
  gate(1, 0.69, '月弯桥', '回北岸   /   灯塔');
  gate(17, -half, '月弯桥', '水屋六号   /   观星台');
}

function photoDeck(k, mats) {
  const x = 83.75,
    z = -27.5,
    h = eastY + 0.035;
  const { plates, walkableRects, rail, glow, details } = k;
  plates.push(cylPart(4.39, 4.48, 0.3, 36, x, h - 0.15, z, 0x334b71));
  walkableRects.push({ id: 'moon_view', lx: x, lz: z, radius: 4.38, y: h, surfaceType: 'stone_terrace' });
  glow.push(band(x, z, 3.83, 3.89, h + 0.012, 0.03, P.mint));
  details.push(band(x, z, 3.78, 3.82, h + 0.014, 0.034, P.steel));
  for (let i = -9; i < 9; i++) {
    const a = (i * Math.PI) / 12,
      b = ((i + 1) * Math.PI) / 12;
    rail(polar(x, z, 4.29, a), polar(x, z, 4.29, b), h, h, { height: 1.01, light: 0xb790ff, deck: false });
    if (i % 3 === 0) {
      const [u, v] = polar(x, z, 3.99, a);
      pier(k, u, v, h - 0.24);
    }
  }
  moonArch(k, [84.6, -30.01], [84.6, -24.99], h, 3.98, 0x82d9ff);
  sofa(k, 86.08, -27.49, h, -half, 3.04, 0x99d4d3);
  for (const n of [-1, 1]) {
    const p = [82.53, z + 3.23 * n];
    k.column(...p, h, 3.48, 0.104, P.steel);
    k.group.add(createLightRail([p[0], 3.46, p[1]], [84.62, 2.78, z + n * 2.76], { bays: 5, mats }));
  }
}

// The old hammock nets become doors to a second quay. Leave breaks in the
// inner guardrail at every house, and in the outer rail at the moon terrace.
function outerConnection(k, mats) {
  const anchors = OUTER_SPINE;
  const path = new THREE.CatmullRomCurve3(anchors.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const stations = [],
    openings = new Set();
  for (let i = 0; i < anchors.length - 1; i++) {
    const count = Math.ceil(segment(anchors[i], anchors[i + 1]).length / 2.62);
    openings.add(stations.length);
    for (let j = 0; j < count; j++) stations.push((i + j / count) / (anchors.length - 1));
  }
  openings.add(stations.length);
  stations.push(1);
  const moonIndex = [...openings][2];
  const { right } = boardwalk(
    k,
    path,
    stations,
    1.49,
    () => eastY,
    P.mint,
    (j, inner) => (inner ? openings.has(j) || openings.has(j + 1) : j === moonIndex - 1 || j === moonIndex)
  );
  for (const [j, spec] of VILLA_SPECS.entries()) {
    const start = houseAxis(spec, 6.26),
      end = anchors[j],
      mid = along(start, end, 0.5);
    k.floor(mid[0], mid[1], 3.45, 2.53, eastY + 0.013, 0.21, P.steel, spec.yaw, 'stone_terrace');
    for (const dir of [-1, 1]) {
      const a = [start[0] + dir * 1.21 * Math.sin(spec.yaw), start[1] + dir * 1.21 * Math.cos(spec.yaw)];
      k.rail(a, along(a, [end[0] + a[0] - start[0], end[1] + a[1] - start[1]], 0.53), eastY);
    }
    const lamp = right[[...openings][j]];
    if (j !== 2) {
      k.column(lamp[0], lamp[1], eastY, 3.21, 0.098, P.steel);
      k.details.push(beam([lamp[0] - 0.71, 3.13, lamp[1]], [lamp[0] + 0.26, 3.13, lamp[1]], 0.066, P.steel));
      signalLamp(k, lamp[0] - 0.56, 3.1, lamp[1], j % 2 ? 0xb790ff : P.mint, 0.195, 0.23);
    }
    if (j === 0 || j === 5) {
      // Square turning landings let a player take the transverse route even
      // on the first and last house, where the spline is angled away.
      k.floor(end[0], end[1], 3.08, 3.08, eastY + 0.022, 0.21, P.steel, spec.yaw, 'stone_terrace');
    }
  }
  photoDeck(k, mats);
}

export function createRiverwalk({ mats }) {
  const kit = createTerraceKit('Riverwalk', mats, 'sky');
  northConnection(kit, mats);
  outerConnection(kit, mats);
  return kit.finish(mats.club.bridges, mats.club.metal);
}
