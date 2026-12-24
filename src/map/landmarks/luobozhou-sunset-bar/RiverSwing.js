import * as THREE from 'three';
import { ISLAND_FRAME as F } from './IslandFrame.js';
import { createClubDeck } from './ClubDeck.js';
import { beam, createTerraceKit } from './TerraceKit.js';
import { RIVER, CLUB } from './GalleryRail.js';
import { boxPart, cylPart, torusPart, mergePartsWithColors } from './LuobozhouBarKit.js';

const { cz, jettyY: low } = F.ZONES.northSwing;
const mount = -36.5,
  top = low + 3.65;
const frame = 0x3b5375,
  trim = 0x89a7ce,
  seat = 0x544c8d;

function seatAssembly(mats) {
  const pivot = new THREE.Group();
  pivot.position.set(mount, top, cz);
  // Both suspension cables and their returned seat move about the top bar.
  const y = -2.74;
  const pieces = [boxPart(0.594, 0.11, 1.926, 0, y, 0, frame), boxPart(0.5, 0.09, 1.76, -0.02, y + 0.095, 0, seat)];
  const lights = [boxPart(0.04, 0.051, 1.76, 0.292, y, 0, 0xb47fff)];
  for (const s of [-1, 1]) {
    const tint = s < 0 ? RIVER : CLUB;
    pieces.push(
      cylPart(0.023, 0.023, -y, 8, 0, y / 2, s * 0.85, trim),
      boxPart(0.086, 0.421, 0.905, 0.258, y + 0.256, s * 0.464, seat, [0, 0, -0.16]),
      cylPart(0.086, 0.086, 0.12, 8, 0, y + 0.019, s * 0.85, trim)
    );
    lights.push(
      boxPart(0.036, 0.056, 0.788, 0.307, y + 0.36, s * 0.464, tint, [0, 0, -0.16]),
      cylPart(0.03, 0.03, 0.45, 6, 0, y + 0.502, 0.85 * s, tint)
    );
  }
  for (const [parts, material] of [
    [pieces, mats.club.metal],
    [lights, mats.glowVertexBasic],
  ]) {
    const mesh = new THREE.Mesh(mergePartsWithColors(parts, 'SwingSeat'), material);
    mesh.castShadow = material === mats.club.metal;
    mesh.userData.obstacle = false; // collision-allow-passthrough: animated seat inside the swing frame above the river
    mesh.userData.skipAnimeOutline = true;
    pivot.add(mesh);
  }
  return pivot;
}

export function buildOverWaterSunsetSwing(mats, rects, ramps, boxes) {
  const k = createTerraceKit('RiverSwing', mats, 'sky');
  const { group, solids, details, glow } = k;
  const deck = createClubDeck(k, mats.club.deck, 'RiverSwing_Alloy');
  const row = (x, w, v) => [[x, cz - w], [x, cz + w], v];
  // Use one section at each joint. Sloped top and sides share the exact lip.
  deck.run([row(-27.2, 1.5, 0), row(-30.6, 1.5, 1), row(-33.2, 1.5, 5 / 3)], [0.28, 0.28, low], 0.183, frame);
  deck.run([row(-33.2, 2.4, 5 / 3), row(-36.2, 2.4, 8 / 3)], low, 0.183, frame);
  deck.finish();
  k.registerFloor(-28.9, cz, 3.4, 3, 0.28);
  k.ramp([-30.6, cz], [-33.2, cz], 0.28, low, 3, 'stone_terrace');
  k.registerFloor(-34.7, cz, 3, 4.8, low);

  for (const s of [-1, 1]) {
    const tint = s < 0 ? RIVER : CLUB;
    for (const [x, d, y] of [
      [-28, 1.3, 0.28],
      [-31.2, 1.3, 0.28 + ((low - 0.28) * 0.6) / 2.6],
      [-33.6, 2.1, low],
      [-36, 2.1, low],
    ]) {
      const z = cz + s * d;
      details.push(
        cylPart(0.138, 0.156, y + 4.12, 8, x, (y - 4.28) / 2, z, frame),
        cylPart(0.081, 0.137, 0.71, 8, x, y + 0.338, z, frame),
        cylPart(0.098, 0.096, 0.092, 8, x, y + 0.74, z, trim)
      );
      glow.push(cylPart(0.092, 0.099, 0.135, 8, x, y + 0.61, z, tint));
      k.blocker(x, z, 0.18, 0.18, y, y + 0.79, 0, 'pier_post');
    }
    const z = cz + s * 2.15;
    for (const turn of [-1, 1]) {
      const heel = [mount + turn * 1.12, F.WATER_LOCAL_Y - 1.25, z + s * 0.22];
      const hub = [mount, top, z];
      solids.push(beam(heel, hub, 0.135, frame, 8));
      const node = (t) => heel.map((v, j) => v + (hub[j] - v) * t + (j === 0 ? 0.126 : 0));
      glow.push(beam(node(0.44), node(0.91), 0.046, tint));
    }
    k.blocker(mount, z, 1.44, 0.72, low - 0.5, top, 0, 'swing_frame');
    details.push(
      torusPart(0.217, 0.06, 6, 14, mount + 0.124, top - 0.08, z, trim, [0, Math.PI / 2, 0]),
      boxPart(1.65, 0.12, 0.12, mount, low + 0.95, z + s * 0.12, frame)
    );
    glow.push(torusPart(0.178, 0.034, 6, 14, mount + 0.189, top - 0.08, z, tint, [0, Math.PI / 2, 0]));
    details.push(beam([mount, top - 0.56, z], [mount, top, z - 0.56 * s], 0.115, trim));
    glow.push(beam([mount + 0.12, top - 0.55, z], [mount + 0.12, top, z - 0.55 * s], 0.039, tint));
    glow.push(boxPart(0.056, 0.064, 1.99, mount + 0.13, top + 0.023, cz + s * 1.11, tint));
  }
  solids.push(boxPart(0.258, 0.202, 4.72, mount, top, cz, frame));
  const signX = -27.8,
    signZ = cz - 2.35,
    yaw = 0.55;
  k.wall(signX, signZ, 0.251, 0.226, F.RESORT_SAND_Y, 1.54, frame, yaw, 'signpost');
  k.sign(signX, 1.59, signZ, yaw, '江畔秋千', '北岸   /   柳江夜景', 1.94, 0.632, 'mint');
  const pivot = seatAssembly(mats);
  group.add(pivot);
  const plan = k.finish(mats.club.metal, mats.club.metal);
  rects.push(...plan.walkableRects);
  ramps.push(...plan.walkableRamps);
  boxes.push(...plan.obstacleBoxes);
  return { group, swingPivot: pivot };
}
