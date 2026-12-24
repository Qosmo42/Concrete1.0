import * as THREE from 'three';
import { cylPart, lathePart, torusPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { TAU, beam } from './TerraceKit.js';
import { ISLAND_FRAME } from './IslandFrame.js';
import { createSweepMaterial } from './NorthLights.js';

const { lampY, sweepRate, dip } = ISLAND_FRAME.ZONES.northLighthouse;
const ink = 0x192745,
  steel = 0x36517f,
  alloy = 0x839fc6;
const cyan = 0x57eaff,
  iris = 0x9770ff,
  pink = 0xff469a,
  ice = 0xb4fbff;
const ring = (r, t, y, color, segments = 32) => torusPart(r, t, 4, segments, 0, y, 0, color, [Math.PI / 2, 0, 0]);
const point = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];

// Everything above the rotunda is within its existing tower footprint.
// The warning light, lens and lower collars all stay clear of the public deck.
function high(group, name, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.userData.obstacle = false; // collision-allow-passthrough: sealed shaft and optics above the solid lighthouse drum
  mesh.userData.skipAnimeOutline = true;
  group.add(mesh);
  return mesh;
}

function cladding(group, mats, metal, leds) {
  const profile = [
    [3.44, 4.47],
    [3.38, 5.27],
    [2.12, 16.44],
    [2.16, 17.15],
  ];
  const shell = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    48,
    -Math.PI / 8
  );
  const { position, uv } = shell.attributes;
  for (let i = 0; i < position.count; i++) uv.setY(i, position.getY(i));
  const shaft = high(group, 'LighthouseCladding', shell, mats.club.shaft);
  shaft.castShadow = true;
  shaft.receiveShadow = true;

  // Eight external ribs lock into the flared foot and underside of the balcony.
  // A short second shoe at each end leaves the middle of the panel exposed.
  metal.push(
    cylPart(3.66, 3.94, 0.41, 32, 0, 4.7, 0, ink),
    cylPart(3.48, 3.67, 0.31, 32, 0, 5.04, 0, steel),
    cylPart(2.35, 2.21, 0.39, 32, 0, 16.49, 0, steel)
  );
  leds.push(ring(3.66, 0.056, 4.92, iris), ring(2.29, 0.056, 16.47, pink));
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * TAU) / 8;
    const p = (r, y) => point(a, r, y);
    metal.push(
      beam(p(3.46, 5.04), p(2.128, 16.49), 0.117, ink, 6, true),
      beam(p(3.74, 4.95), p(3.052, 9.04), 0.195, steel, 5),
      beam(p(2.42, 13.93), p(2.52, 16.98), 0.155, steel, 5)
    );
    leds.push(
      beam(p(3.93, 4.99), p(3.37, 8.25), 0.041, i % 2 ? iris : cyan, 5),
      beam(p(2.593, 14.56), p(2.659, 16.92), 0.036, cyan, 5)
    );
  }
}

function gallery(metal, leds) {
  // Bevelled circular sunshade, 16 radial gussets and an open guard ring.
  metal.push(
    cylPart(3.45, 2.26, 0.78, 32, 0, 17.04, 0, ink),
    cylPart(3.57, 3.47, 0.24, 32, 0, 17.53, 0, steel),
    cylPart(3.46, 3.53, 0.28, 32, 0, 17.78, 0, ink),
    cylPart(2.04, 2.34, 0.66, 16, 0, 18.23, 0, steel),
    cylPart(2.21, 2.07, 0.32, 16, 0, 18.7, 0, ink),
    ring(3.25, 0.068, 18.98, alloy, 16)
  );
  leds.push(
    ring(3.02, 0.064, 17.12, iris),
    ring(3.54, 0.08, 17.6, cyan),
    ring(2.19, 0.056, 18.81, ice),
    ring(3.25, 0.035, 18.51, iris, 16)
  );
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16;
    metal.push(
      beam(point(a, 2.202, 16.48), point(a, 3.46, 17.496), 0.107, alloy, 6, true),
      beam(point(a, 3.33, 17.89), point(a, 3.25, 18.98), 0.045, steel, 6, true)
    );
    if (i % 2 === 0) leds.push(beam(point(a, 2.48, 16.56), point(a, 3.52, 17.27), 0.047, pink, 5));
  }
  // Eight slim mullions, a louvred cap and a short lightning conductor.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * TAU) / 8;
    metal.push(beam(point(a, 2.04, 18.81), point(a, 2.04, 21.19), 0.095, steel, 6, true));
  }
  metal.push(
    cylPart(2.45, 2.08, 0.26, 16, 0, 21.24, 0, ink),
    cylPart(2.48, 2.49, 0.27, 16, 0, 21.48, 0, steel),
    lathePart(
      [
        [2.39, 21.58],
        [2.27, 21.82],
        [1.16, 22.49],
        [0.74, 22.56],
        [0.44, 22.86],
        [0.02, 22.91],
      ],
      16,
      0,
      0,
      0,
      ink
    ),
    cylPart(0.074, 0.181, 1.4, 8, 0, 23.47, 0, alloy)
  );
  leds.push(
    ring(2.47, 0.07, 21.47, iris, 16),
    ring(1.19, 0.069, 22.5, cyan, 16),
    cylPart(0.067, 0.109, 0.38, 8, 0, 24.17, 0, pink)
  );
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8;
    metal.push(beam(point(a, 2.186, 21.819), point(a, 0.528, 22.672), 0.072, steel, 6, true));
  }
}

function revolvingLens(tower, mats) {
  const rotor = new THREE.Group();
  rotor.name = 'NorthBeaconRotor';
  rotor.position.y = lampY;
  tower.add(rotor);
  const halo = high(rotor, 'NorthBeaconHalo', new THREE.SphereGeometry(1, 12, 8), mats.signalMist);
  halo.scale.set(3.56, 2.17, 3.56);
  halo.userData.skipPlanarReflection = true;
  halo.renderOrder = 6;
  const rim = [cylPart(0.72, 0.72, 2.28, 12, 0, 0, 0, steel)];
  const lamp = [cylPart(0.78, 0.78, 1.66, 16, 0, 0, 0, ice)];
  for (let i = -2; i <= 2; i++) lamp.push(ring(0.87 - 0.047 * Math.abs(i), 0.096, i * 0.345, cyan, 16));
  // Two actual opposed Fresnel faces. Tilt each barrel down independently
  // so that the two fields of light stay the same height above the river.
  const fog = createSweepMaterial();
  const cone = new THREE.CylinderGeometry(0.67, 6.24, 76, 32, 1, true);
  cone.translate(0, -39.5, 0);
  cone.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const z = side * 1.35;
    rim.push(cylPart(0.97, 0.9, 0.86, 16, 0, 0, side * 0.91, ink, [(side * Math.PI) / 2, 0, 0]));
    lamp.push(
      torusPart(0.9, 0.066, 5, 20, 0, 0, z, cyan),
      torusPart(0.67, 0.079, 5, 20, 0, 0, z + side * 0.053, ice),
      cylPart(0.54, 0.57, 0.16, 16, 0, 0, z, 0xf1ffff, [(side * Math.PI) / 2, 0, 0])
    );
    const beamMesh = high(rotor, 'NorthBeaconRay', cone, fog);
    beamMesh.rotation.set(dip, side > 0 ? 0 : Math.PI, 0, 'YXZ');
    beamMesh.renderOrder = 5;
    beamMesh.userData.skipPlanarReflection = true;
  }
  high(rotor, 'BeaconOptic', mergePartsWithColors(rim), mats.club.metal);
  high(rotor, 'BeaconFlutes', mergePartsWithColors(lamp), mats.glowVertexBasic);
  return {
    update(t) {
      rotor.rotation.y = t * sweepRate;
    },
    setNightMix(n) {
      fog.uniforms.uNight.value = n;
    },
    setClayMode(clay) {
      fog.visible = !clay;
    },
  };
}

export function createNorthBeacon(tower, mats) {
  const metal = [],
    leds = [];
  cladding(tower, mats, metal, leds);
  gallery(metal, leds);
  high(tower, 'NorthLighthouseFrame', mergePartsWithColors(metal), mats.club.metal);
  high(tower, 'NorthLighthouseGuides', mergePartsWithColors(leds), mats.glowVertexBasic);
  const glass = high(
    tower,
    'NorthLanternGlass',
    new THREE.CylinderGeometry(2.013, 2.013, 2.32, 8, 1, true, Math.PI / 8),
    mats.club.booth
  );
  glass.position.y = lampY;
  glass.renderOrder = 3;
  return revolvingLens(tower, mats);
}
