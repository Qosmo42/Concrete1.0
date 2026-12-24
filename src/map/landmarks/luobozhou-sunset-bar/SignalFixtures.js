import * as THREE from 'three';
import { boxPart, cylPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { beam } from './TerraceKit.js';
import { CLUB, RIVER } from './GalleryRail.js';

const steel = 0x385274,
  edge = 0x84a3c5,
  ink = 0x18233f,
  lilac = 0xb27aff;

// Solid housings and separate diffusers share the island batches. The same
// parts can also go directly into a room's existing trim and LED buffers.
function fixture(name, mats, build) {
  const group = new THREE.Group();
  group.name = name;
  const details = [],
    glow = [];
  build({ details, glow });
  for (const [parts, material] of [
    [details, mats.club.metal],
    [glow, mats.glowVertexBasic],
  ]) {
    if (!parts.length) continue;
    const mesh = new THREE.Mesh(mergePartsWithColors(parts, name), material);
    mesh.userData.obstacle = false; // collision-allow-passthrough: lights and high soffits fixed to existing venue frames
    mesh.userData.skipAnimeOutline = true;
    group.add(mesh);
  }
  return group;
}

// The mounting stem starts on the ceiling, never at the lens centre.
export function signalLamp({ details, glow }, x, h, z, color = RIVER, r = 0.23, drop = 0.34) {
  const y = h - drop;
  details.push(
    cylPart(0.022, 0.022, drop + 0.014, 6, x, h - drop / 2, z, edge),
    cylPart(r * 0.41, r * 1.13, r * 0.51, 8, x, y - r * 0.245, z, steel),
    cylPart(r * 1.13, r * 1.13, r * 0.34, 8, x, y - r * 0.66, z, ink),
    cylPart(r * 1.14, r * 0.93, r * 0.19, 8, x, y - r * 0.95, z, edge)
  );
  glow.push(
    cylPart(r * 1.15, r * 1.15, r * 0.14, 8, x, y - r * 0.756, z, color),
    cylPart(r * 0.82, r * 0.75, r * 0.111, 8, x, y - r * 1.064, z, color)
  );
}

export function createSpot({ radius, height, cordLength, color = RIVER, mats }) {
  return fixture('SignalSpot', mats, (kit) => {
    const h = height / 2 + cordLength;
    signalLamp(kit, 0, h, 0, color, radius, h - radius * 0.55);
  });
}

export function createBeacon({ height: h, mats, tint = 0xbba6ff }) {
  return fixture('TableBeacon', mats, ({ details, glow }) => {
    details.push(
      cylPart(0.24 * h, 0.29 * h, 0.19 * h, 8, 0, 0.095 * h, 0, ink),
      cylPart(0.09 * h, 0.15 * h, 0.7 * h, 8, 0, 0.51 * h, 0, steel),
      cylPart(0.19 * h, 0.36 * h, 0.139 * h, 8, 0, 0.93 * h, 0, edge)
    );
    glow.push(
      cylPart(0.34 * h, 0.29 * h, 0.13 * h, 8, 0, 0.814 * h, 0, tint),
      cylPart(0.24 * h, 0.245 * h, 0.042 * h, 8, 0, 0.2 * h, 0, RIVER)
    );
  });
}

// A straight tension rail with groups of short lenses, riveted at both ends.
// The bay count controls spacing, independent of the direction of the span.
function lightTrack({ details, glow }, a, b, count, tint, r) {
  details.push(beam(a, b, r, ink));
  const p = (t) => a.map((v, j) => v + (b[j] - v) * t - (j === 1 ? r * 0.84 : 0));
  for (let i = 0; i < count; i++) {
    const length = i === 0 || i === count - 1 ? 0.79 : i % 2 ? 0.28 : 0.48;
    glow.push(
      beam(
        p((i + 0.5 - length / 2) / count),
        p((i + 0.5 + length / 2) / count),
        r * 0.58,
        i % 3 === 1 ? lilac : tint
      )
    );
  }
}

export function createLightRail(a, b, { bays = 5, color = RIVER, mats }) {
  return fixture('SignalTrack', mats, (kit) =>
    lightTrack(kit, a.isVector3 ? a.toArray() : a, b.isVector3 ? b.toArray() : b, bays, color, 0.057)
  );
}

export function createLightRig({ width, depth, spans = 3, mats }) {
  return fixture('SignalRig', mats, (kit) => {
    const w = width / 2,
      d = depth / 2;
    for (const x of [-w, w]) kit.details.push(beam([x, 0, -d], [x, 0, d], 0.042, steel));
    for (let i = 0; i < spans; i++) {
      const z = -d + (depth * i) / (spans - 1);
      lightTrack(kit, [-w, 0, z], [w, 0, z], Math.max(3, Math.round(width / 1.71)), i % 2 ? CLUB : RIVER, 0.033);
    }
  });
}

// The upper solid is carried on the existing corner columns. There is no
// walk surface here. Roof terraces have their own floor and glass returns.
export function createPanelRoof({ width, depth, height: y, cantilever, mats }) {
  return fixture('SignalRoof', mats, ({ details, glow }) => {
    const w = width + 2 * cantilever,
      d = depth + 2 * cantilever;
    details.push(boxPart(w, 0.27, d, 0, y, 0, ink), boxPart(w - 0.38, 0.162, d - 0.38, 0, y + 0.18, 0, steel));
    for (const s of [-1, 1]) {
      const tint = s < 0 ? CLUB : RIVER;
      details.push(
        boxPart(w, 0.104, 0.19, 0, y + 0.024, (s * d) / 2, steel),
        boxPart(0.19, 0.104, d, (s * w) / 2, y + 0.024, 0, steel)
      );
      glow.push(
        boxPart(w - 0.34, 0.052, 0.046, 0, y - 0.068, (s * d) / 2, tint),
        boxPart(0.046, 0.052, d - 0.34, (s * w) / 2, y - 0.068, 0, tint)
      );
      details.push(boxPart(width + 0.32, 0.16, 0.172, 0, y - 0.17, (s * depth) / 2, steel));
      glow.push(boxPart(width - 0.42, 0.047, 0.131, 0, y - 0.252, (s * depth) / 2, tint));
      for (const x of [-width / 2, width / 2])
        details.push(boxPart(0.243, 0.32, 0.258, x, y - 0.146, (s * depth) / 2, edge));
    }
    const n = Math.max(4, Math.ceil(width / 1.45));
    for (let i = 0; i < n; i++) {
      const x = ((i - (n - 1) / 2) * width) / n;
      details.push(boxPart(0.371, 0.102, depth - 0.16, x, y - 0.155, 0, steel));
      glow.push(boxPart(0.077, 0.03, depth * 0.64, x, y - 0.212, 0, i % 2 ? lilac : 0x85cdff));
    }
  });
}
