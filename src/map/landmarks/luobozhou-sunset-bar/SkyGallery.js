import * as THREE from 'three';
import { boxPart, cylPart, mergePartsWithColors } from './LuobozhouBarKit.js';
import { TAU, PAINT as P, along, polar, beam, band, strip, createTerraceKit } from './TerraceKit.js';
import { createGalleryRail, CLUB, RIVER } from './GalleryRail.js';
import { alloyGate } from './AlloyGate.js';
import { createClubDeck } from './ClubDeck.js';
import { BOWL, GALLERY } from './ClubPlan.js';

const { x: cx, z: cz } = BOWL;
const { height: H, inner: ri, outer: ro } = GALLERY;
const half = Math.PI / 2;
const at = (r, a) => polar(cx, cz, r, a);

function carveBowl(kit, mats) {
  const tread = (BOWL.radius - BOWL.inner) / BOWL.steps,
    rise = BOWL.depth / BOWL.steps;
  const tiers = createClubDeck(kit, mats.club.terrace, 'ZijingGallery_Tiers');
  for (let j = 0; j <= BOWL.steps; j++) {
    const r = BOWL.inner + j * tread;
    const top = j === BOWL.steps;
    const y = top ? 0.265 : BOWL.floor + (j + 0.5) * rise;
    const outside = top ? ri + 0.1 : r + tread;
    const sections = Array.from({ length: 65 }, (_, n) => {
      const a = (TAU * n) / 64;
      return [at(r, a), at(outside, a), n / 64, j, 0];
    });
    tiers.run(sections, y, 0.32, j % 2 ? 0x2f486d : 0x293454);
    // Lens recessed in the riser and an intentional light break at every
    // second step. Keep the horizontal treads free of overlaid metal strips.
    if (j % 2 === 0)
      kit.glow.push(
        band(cx, cz, r - 0.016, r + 0.009, y - 0.041, 0.032, j % 4 === 0 ? 0x8978ff : 0x4cd4ff, 0, TAU, 64)
      );
  }
  tiers.finish();
}

// Twin flexure rings with five thin, folded bauhinia petals and an open hub.
// Only these two batched meshes move. All light comes from the venue materials.
function hangFlower(kit, mats) {
  const truss = [],
    petals = [],
    rim = [],
    lamps = [];
  for (const r of [5.25, 5.72]) {
    truss.push(band(0, 0, r - 0.07, r + 0.07, 0.12, 0.29, 0x536493, 0, TAU, 64));
    rim.push(band(0, 0, r - 0.09, r + 0.09, -0.15, 0.095, r > 5.5 ? 0xff459d : 0x5debff, 0, TAU, 64));
  }
  for (let i = 0; i < 40; i++) {
    const a = (i * TAU) / 40;
    const [x, z] = polar(0, 0, 5.5, a);
    truss.push(boxPart(0.65, 0.09, 0.105, x, 0.105, z, 0x27335e, [0, -a, 0]));
    if (i % 2 === 0) {
      truss.push(cylPart(0.105, 0.2, 0.39, 8, x, -0.13, z, 0x27335e));
      rim.push(cylPart(0.165, 0.155, 0.04, 8, x, -0.34, z, i % 4 ? 0x93eaff : 0xe096fa));
    }
  }
  for (let k = 0; k < 5; k++) {
    const a = ((k + 0.25) * TAU) / 5;
    const p = [],
      q = [],
      spine = [],
      y = [];
    for (let j = 0; j <= 16; j++) {
      const t = j / 16,
        r = 0.52 + 3.92 * t;
      const d = Math.pow(Math.sin(Math.PI * t), 0.59) * 0.48 + 0.013;
      p.push(polar(0, 0, r, a - d));
      q.push(polar(0, 0, r, a + d));
      spine.push(polar(0, 0, r, a));
      y.push(0.22 + 0.87 * t - 0.97 * Math.sin(t * Math.PI));
    }
    const ridge = y.map((h, j) => h + 0.51 * Math.sin((j * Math.PI) / 16));
    const fabricA = strip(p, spine, y, 0.085, 0xbf59ce, { outerTop: ridge }),
      fabricB = strip(spine, q, ridge, 0.085, 0x8368ff, { outerTop: y });
    // Folded frame with edge filaments.
    petals.push(fabricA, fabricB);
    for (let j = 0; j < 16; j++) {
      const join = (line, h, r, col, bucket) => {
        const A = line[j],
          B = line[j + 1];
        bucket.push(beam([A[0], h[j], A[1]], [B[0], h[j + 1], B[1]], r, col, 5));
      };
      join(p, y, 0.047, 0xf895f5, lamps);
      join(q, y, 0.047, 0x8bf8ff, lamps);
      join(spine, ridge, 0.038, 0xffdffc, lamps);
    }
  }
  for (const [r, h, col] of [
    [0.88, 0.26, 0x536493],
    [0.65, 0.11, 0xdc6ce5],
    [0.48, -0.03, 0xb4faff],
  ]) {
    (r > 0.5 ? petals : lamps).push(cylPart(r, r - 0.09, 0.18, 24, 0, h, 0, col));
  }
  const assemble = (name, parts, lights) => {
    const node = new THREE.Group();
    node.name = name;
    kit.group.add(node);
    for (const [arr, mat] of [
      [parts, mats.club.crown],
      [lights, mats.glowVertexBasic],
    ]) {
      const mesh = new THREE.Mesh(mergePartsWithColors(arr, name), mat);
      mesh.name = name + (arr === lights ? '_Neon' : '_Body');
      mesh.userData.obstacle = false; // collision-allow-passthrough: suspended theatrical fixture above all reachable decks
      mesh.userData.skipAnimeOutline = true;
      node.add(mesh);
    }
    return node;
  };
  const halo = assemble('LiujiangHalo', truss, rim),
    flower = assemble('ZijingBloom', petals, lamps);
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) * TAU) / 4,
      [x, z] = at(BOWL.mast * Math.SQRT2, a);
    for (const offset of [-0.29, 0.29]) {
      const [u, v] = at(5.7, a + offset);
      kit.details.push(beam([x, 9.48, z], [u, 7.69, v], 0.034, 0x27335e));
    }
    const [u, v] = at(5.25, a);
    kit.details.push(beam([cx, 7.55, cz], [u, 7.57, v], 0.042, 0x536493));
  }
  const update = (_dt, t, _night, beat) => {
    mats.club.update(_dt, t, beat);
    const pulse = beat?.kickPulse || 0,
      drop = beat?.dropIntensity || 0;
    halo.position.set(cx, 7.56, cz);
    halo.rotation.y = t * 0.057;
    flower.position.set(cx, 7.14 + 0.16 * Math.sin(t * 0.7) - 0.13 * pulse - 0.25 * drop, cz);
    flower.rotation.y = -t * 0.132;
    flower.rotation.x = 0.092 * Math.sin(t * 0.43);
    flower.rotation.z = 0.13 * Math.cos(t * 0.55);
  };
  update(0, 0);
  return update;
}

// Forked columns at a 5 m rhythm enclose the ground lane beneath the stands.
function colonnade(kit, points) {
  for (let j = 0; j < points.length; j++) {
    const [x, z] = points[j];
    kit.column(x, z, 0.18, H - 0.22, 0.235, P.steel);
    kit.details.push(cylPart(0.249, 0.261, 2.18, 10, x, 1.921, z, 0x283553));
    for (let i = 0; i < 5; i++) {
      const [u, v] = polar(x, z, 0.25, (i * TAU) / 5);
      kit.glow.push(cylPart(0.016, 0.016, 1.44, 5, u, 1.83, v, i % 2 === 0 ? 0x7e8aff : 0x50caed));
    }
    for (const next of [points[j - 1], points[j + 1]]) {
      if (!next) continue;
      const end = along(points[j], next, 0.46),
        knee = along(points[j], next, 0.15);
      kit.details.push(
        beam([x, 2.47, z], [knee[0], 3.44, knee[1]], 0.145, 0x5273a6),
        beam([knee[0], 3.44, knee[1]], [end[0], H - 0.25, end[1]], 0.145, 0x5273a6)
      );
    }
    if (j > 0) {
      const [mx, mz] = along(points[j - 1], points[j], 0.5);
      kit.details.push(cylPart(0.1, 0.15, 0.34, 8, mx, H - 0.43, mz, 0x304062));
      kit.glow.push(cylPart(0.16, 0.2, 0.35, 10, mx, H - 0.73, mz, 0x70ceff));
    }
  }
}

function buildViewerWalk(kit, mats) {
  const { details, glow, registerFloor, rail, stairs, sign } = kit;
  const skin = createGalleryRail(kit, mats.club.guard);
  const deck = createClubDeck(kit, mats.club.deck, 'ZijingGallery_Alloy');
  const steel = 0x334661;
  // The straight runs and the sweep have shared end edges. The lamp channels
  // stop at the three openings so the light doesn't cross a stair mouth.
  const north = (x, cold = 1) => [[x, -51.8], [x, -47.8], (x - 0.5) / 3.5, cold, 1];
  deck.run([north(-17), north(-4.04), north(-3.73, 0), north(-0.27, 0), north(0.05), north(0.5)], H, 0.33, steel);
  deck.run(
    Array.from({ length: 49 }, (_, i) => {
      const a = -half + (i * Math.PI) / 48;
      return [at(ro, a), at(ri, a), i / 4];
    }),
    H,
    0.33,
    steel
  );
  const south = (x, cold = 1) => [[x, -20.2], [x, -24.2], 12 + (0.5 - x) / 3.55, cold, 1];
  deck.run(
    [south(0.5, 0), south(-3, 0), south(-3.3), south(-20.55), south(-20.82, 0), south(-24.4, 0)],
    H,
    0.33,
    steel
  );
  deck.run(
    [
      [[-24.4, -20.2], [-20.8, -20.2], 0],
      [[-24.4, 14.5], [-20.8, 14.5], 10],
    ],
    H,
    0.28,
    steel
  );
  registerFloor(-11.95, -22.2, 24.9, 4, H);
  registerFloor(-8.25, -49.8, 17.5, 4, H);
  registerFloor(GALLERY.west, -2.85, GALLERY.width, 34.7, H, 0, 'wood_deck');
  for (const r of [ri, ro]) {
    const radius = r + (r === ri ? 0.06 : -0.06);
    for (let i = 0; i < 24; i++) {
      rail(at(radius, -half + (i * Math.PI) / 24), at(radius, -half + ((i + 1) * Math.PI) / 24), H, H, {
        deck: false,
        skin,
        light: r === ri ? CLUB : RIVER,
        gap: 2.2,
      });
    }
  }
  const edges = [
    [[-24.34, -24.14], [0.5, -24.14], CLUB],
    [[-20.86, -20.26], [-3.0, -20.26], RIVER],
    [[-24.34, -24.14], [-24.34, 14.58], RIVER],
    [[-20.86, -20.26], [-20.86, 14.58], CLUB],
    [[-17, -47.86], [0.5, -47.86], CLUB],
    [[-17, -51.74], [-3.74, -51.74], RIVER],
    [[-0.26, -51.74], [0.5, -51.74], RIVER],
    [[-16.94, -51.74], [-16.94, -51.42], RIVER],
    [[-16.94, -48.18], [-16.94, -47.86], CLUB],
  ];
  for (const [a, b, light] of edges) rail(a, b, H, H, { skin, light });
  colonnade(
    kit,
    Array.from({ length: 9 }, (_, j) => at(14.22, -half + (Math.PI * j) / 8))
  );
  colonnade(
    kit,
    [-22.54, -17.1, -11.7, -6.3].map((x) => [x, -22.1])
  );
  colonnade(
    kit,
    [-15.8, -10.8, -5.8].map((x) => [x, -49.7])
  );
  colonnade(
    kit,
    [-16.6, -11, -5.4, 0.2, 5.8, 11.4].map((z) => [-23.8, z])
  );

  // Mirror the west flight to keep cyan on the river side on all three stairs.
  stairs([-1.26, -9.6], [-1.26, -20.2], 0.265, H, 3.6, deck.flight(skin));
  stairs([-2, -62.4], [-2, -51.8], 0.265, H, 3.6, deck.flight(skin));
  stairs([-27.5, -49.8], [-17, -49.8], 0.245, H, 3.36, deck.flight(skin, -1));
  deck.finish();
  skin.finish();
  // The north approach forks at the stair. Mark both the ascent and
  // the level passage, which runs under the gallery right into the bowl.
  alloyGate(kit, -2, -62.17, 0.26, 3.95, 3.38, { width: 0.23, header: 1.22 });
  sign(-2, 3.29, -62.372, Math.PI, '环廊北梯', '← 平路进舞池    ·    上楼看全场', 3.11, 0.89, 'sky');
  for (let j = 0; j < 9; j++) {
    const z = -62.46 + j * 1.36;
    for (const d of [-1, 1]) glow.push(beam([2.1 + 0.37 * d, 0.278, z], [2.1, 0.278, z + 0.28], 0.046, P.mint, 6));
  }
  sign(-11.5, 3.35, -20.03, 0, '紫荆舞池', '← 西翼跳台     ·     环廊看台 →', 4.55, 1.12);
  sign(-10.22, 3.28, -51.96, Math.PI, '舞台后巷', '灯塔   /   环廊北梯', 4, 1.06);
  alloyGate(kit, -22.6, 11.3, H, H + 3.51, 3.06, { width: 0.248, header: 1.08 });
  sign(-22.6, H + 2.92, 11.502, 0, '紫荆环廊', '舞池   /   北岸', 2.97, 0.79);
}

export function createSkyGallery({ mats }) {
  const kit = createTerraceKit('ZijingGallery', mats, 'rose');
  carveBowl(kit, mats);
  buildViewerWalk(kit, mats);
  const update = hangFlower(kit, mats);
  return { ...kit.finish(), update };
}
