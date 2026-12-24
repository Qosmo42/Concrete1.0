import * as THREE from 'three';
import { ISLAND_FRAME } from './IslandFrame.js';
import { cylPart, lathePart, torusPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { beam, TAU } from './TerraceKit.js';
import { GORES } from './NorthLights.js';

const ink = 0x17213d,
  steel = 0x435887,
  edge = 0x88ace0;
const blue = 0x51e1ff,
  pearl = 0xd8fcff,
  iris = 0x9676ff,
  rose = 0xff5aaf;
const north = ISLAND_FRAME.ZONES.northLighthouse;
const ring = (r, t, y, color, steps = 16) => torusPart(r, t, 5, steps, 0, y, 0, color, [Math.PI / 2, 0, 0]);
const swivelY = -3.69;

function fixture(group, name, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.userData.obstacle = false; // collision-allow-passthrough: overhead mooring lines and fittings within the existing cliff rail
  mesh.userData.skipAnimeOutline = true;
  group.add(mesh);
  return mesh;
}

// Shared vertices at the seams keep all fifteen inflated gores watertight.
// UV height is in metres; redistributing the profile will not move the print.
function envelope() {
  const profile = [
    [1.16, 0],
    [1.34, 0.64],
    [1.74, 1.51],
    [2.36, 2.54],
    [3.16, 3.81],
    [3.84, 4.94],
    [4.48, 6.12],
    [4.94, 7.25],
    [5.19, 8.45],
    [5.21, 9.29],
    [5.08, 10.18],
    [4.82, 10.99],
    [4.4, 11.78],
    [3.85, 12.51],
    [3.19, 13.12],
    [2.46, 13.61],
    [1.65, 13.98],
    [0.89, 14.21],
    [0.52, 14.26],
  ];
  const sections = GORES * 4;
  const geo = new THREE.LatheGeometry(
    profile.map(([r, h]) => new THREE.Vector2(r, h)),
    sections
  );
  const { position, normal, uv } = geo.attributes;
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const angle = uv.getX(i) * TAU;
    const fold = angle * GORES;
    const f = 0.981 + 0.019 * Math.cos(fold);
    const slope = (-0.019 * GORES * Math.sin(fold)) / f;
    const s = Math.sin(angle),
      c = Math.cos(angle);
    const r = profile[i % profile.length][0] * f;
    const y = position.getY(i);
    position.setXYZ(i, r * s, y, r * c);
    uv.setY(i, y);
    const radial = normal.getX(i) * s + normal.getZ(i) * c;
    n.set((s - c * slope) * radial, normal.getY(i) * f, (c + s * slope) * radial).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

function gondola(aerostat, mats) {
  // Vented crown, lower load ring, octagonal passenger cage and burner cradle.
  const shell = [
    cylPart(0.67, 0.9, 0.21, 16, 0, 14.28, 0, ink),
    cylPart(0.38, 0.47, 0.08, 12, 0, 14.42, 0, steel),
    lathePart(
      [
        [0.94, 0.12],
        [0.97, -0.21],
        [1.19, -0.13],
        [1.26, 0.31],
      ],
      20,
      0,
      0,
      0,
      ink
    ),
    cylPart(1.31, 0.93, 0.33, 8, 0, -3.31, 0, edge),
    cylPart(1.27, 1.29, 0.32, 8, 0, -3.03, 0, steel),
    lathePart(
      [
        [1.27, -2.92],
        [1.25, -2.26],
        [1.16, -2.25],
        [1.135, -2.91],
      ],
      8,
      0,
      0,
      0,
      ink
    ),
    cylPart(0.26, 0.18, 0.28, 8, 0, swivelY + 0.105, 0, steel),
    ring(1.26, 0.094, -2.24, steel, 8),
    ring(1.28, 0.061, -1.84, edge, 8),
    cylPart(0.32, 0.22, 0.36, 8, 0, -1.41, 0, ink),
    cylPart(0.36, 0.37, 0.13, 12, 0, -1.21, 0, edge),
  ];
  const leds = [
    ring(0.65, 0.059, 14.38, blue),
    ring(1.209, 0.066, 0.055, rose, 20),
    ring(1.065, 0.05, -0.19, iris),
    ring(1.28, 0.055, -3.13, blue, 8),
    ring(1.285, 0.043, -2.23, iris, 8),
    ring(0.711, 0.048, -3.47, rose, 8),
    cylPart(0.345, 0.326, 0.08, 8, 0, -1.13, 0, blue),
  ];
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8;
    const p = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    shell.push(beam(p(1.275, -3.1), p(1.28, -1.82), 0.067, edge, 5));
    const across = [Math.sin(a + Math.PI / 4) * 1.23, -2.61, Math.cos(a + Math.PI / 4) * 1.23];
    const from = p(1.23, -2.61);
    const windowAt = (t) => from.map((v, j) => v + (across[j] - v) * t);
    leds.push(beam(windowAt(0.22), windowAt(0.78), 0.087, i % 2 ? blue : rose, 6));
    if (i % 2) {
      shell.push(
        beam(p(1.28, -1.86), p(1.07, -0.09), 0.036, edge, 5),
        beam(p(1.28, -1.86), p(0.26, -1.49), 0.051, steel, 5)
      );
    }
  }
  fixture(aerostat, 'BalloonGondola', mergePartsWithColors(shell), mats.club.metal);
  fixture(aerostat, 'BalloonGuides', mergePartsWithColors(leds), mats.glowVertexBasic);
  const mist = fixture(aerostat, 'BalloonBurnerHaze', new THREE.SphereGeometry(1, 12, 8), mats.signalMist);
  mist.position.y = -0.55;
  mist.scale.set(1.49, 1.34, 1.49);
  mist.renderOrder = 6;
  mist.userData.skipPlanarReflection = true;
  const flame = fixture(
    aerostat,
    'BalloonBurner',
    mergePartsWithColors([
      lathePart(
        [
          [0.188, -0.022],
          [0.264, 0.21],
          [0.303, 0.48],
          [0.218, 0.81],
          [0.242, 0.94],
          [0.046, 1.78],
        ],
        10,
        0,
        0,
        0,
        pearl
      ),
      ...[0, 1, 2, 3, 4].map((i) =>
        lathePart(
          [
            [0.066, 0.05],
            [0.123, 0.43],
            [0.082, 0.75],
            [0.004, 1.25 + 0.23 * Math.cos(i * 2.5)],
          ],
          6,
          0.234 * Math.sin((TAU * i) / 5),
          0,
          0.234 * Math.cos((TAU * i) / 5),
          i % 2 ? iris : blue
        )
      ),
    ]),
    mats.glowVertexBasic
  );
  flame.position.y = -1.11;
  return flame;
}

// Previous ropes inherited the turning basket's transform. Each new line
// starts in a fixed fairlead. Only its length and direction change, and its
// small parabolic sag is built into the unit mesh once.
function moorings(group, mats) {
  const rope = new THREE.CylinderGeometry(0.037, 0.037, 1, 5, 8, true);
  const pos = rope.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getY(i) + 0.5;
    pos.setY(i, u);
    pos.setZ(i, pos.getZ(i) + 1.32 * u * (1 - u));
  }
  const metal = [],
    leds = [],
    lines = [];
  for (const j of [-5, 1]) {
    const a = (TAU * j) / north.sides;
    const x = north.cx + Math.cos(a) * north.railR;
    const z = north.cz + Math.sin(a) * north.railR;
    const y = north.deckY + 1.175;
    metal.push(
      cylPart(0.156, 0.142, 0.8, 8, x, y - 0.4, z, steel),
      cylPart(0.164, 0.164, 0.194, 8, x, y - 0.014, z, ink),
      torusPart(0.098, 0.04, 6, 10, x, y, z, edge, [0, Math.PI * 0.5 - a, 0])
    );
    leds.push(cylPart(0.166, 0.166, 0.059, 8, x, y - 0.135, z, j > 0 ? blue : rose));
    const line = fixture(group, 'BalloonMooring_' + j, rope, mats.wireDark);
    line.position.set(x, y, z);
    lines.push(line);
  }
  fixture(group, 'CliffWinches', mergePartsWithColors(metal), mats.club.metal);
  fixture(group, 'CliffReelLamps', mergePartsWithColors(leds), mats.glowVertexBasic);
  const top = new THREE.Vector3(),
    span = new THREE.Vector3();
  return (body) => {
    top.set(0, swivelY, 0).applyQuaternion(body.quaternion).add(body.position);
    for (const line of lines) {
      span.subVectors(top, line.position);
      line.rotation.set(Math.atan2(Math.hypot(span.x, span.z), span.y), Math.atan2(span.x, span.z), 0, 'YXZ');
      line.scale.y = span.length();
    }
  };
}

export function createBauhiniaBalloon(group, mats) {
  const body = new THREE.Group();
  body.name = 'BauhiniaHotAirBalloon';
  group.add(body);
  fixture(body, 'BauhiniaEnvelope', envelope(), mats.club.fabric);
  const flame = gondola(body, mats);
  const tension = moorings(group, mats);
  function update(t) {
    // Restricted yaw keeps the basket from winding the cables around itself.
    body.position.set(
      24 + 0.44 * Math.sin(0.31 * t),
      20 + 1.15 * Math.sin(0.65 * t),
      -148 + 0.32 * Math.cos(0.43 * t)
    );
    body.rotation.set(
      0.021 * Math.cos(t * 0.39),
      -0.756 + 0.116 * Math.sin(0.19 * t),
      0.034 * Math.sin(0.48 * t),
      'YXZ'
    );
    flame.scale.y = 0.96 + 0.09 * Math.sin(6.2 * t) + 0.12 * Math.cos(0.65 * t);
    tension(body);
  }
  update(0);
  return { update };
}
